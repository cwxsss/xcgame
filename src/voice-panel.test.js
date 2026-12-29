import React from 'react';
import { EventEmitter } from 'node:events';
import { render, act, fireEvent, screen } from '@testing-library/react';
import { io } from 'socket.io-client';
// The standalone hall installs its own React. Use the test renderer's instance.
const panelPath =
  require.resolve('../examples/react-web/src/tabletop/VoicePanel');
for (const name of ['react', 'react-dom', 'socket.io-client']) {
  const dependency = require.resolve(name, { paths: [panelPath] });
  const instance = require(name);
  jest.doMock(dependency, () => instance);
}
const { VoicePanel } = require(panelPath);

jest.mock('../examples/react-web/src/tabletop/voice.css', () => ({}));
jest.mock('socket.io-client', () => ({ io: jest.fn() }));
jest.mock('../examples/react-web/src/tabletop/voice-relay', () => ({
  createVoiceRelay: () => ({
    enable() {},
    close() {},
    remove() {},
    setMix() {},
    resume: async () => {},
    attach: async () => {},
  }),
}));

let socket, track;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  globalThis.RTCPeerConnection = class {
    addTrack() {}
    addTransceiver() {}
    close() {}
  };
  track = { enabled: true, stop: jest.fn() };
  navigator.mediaDevices = {
    getUserMedia: jest.fn(async () => ({
      getTracks: () => [track],
      getAudioTracks: () => [track],
    })),
  };
  socket = Object.assign(new EventEmitter(), {
    id: 'z',
    connect: jest.fn(),
    disconnect: jest.fn(),
  });
  io.mockReset().mockImplementation((_, options) => {
    socket.auth = options.auth;
    return socket;
  });
});
async function open(button = '加入开麦') {
  render(
    React.createElement(VoicePanel, {
      playerID: '0',
      matchID: 'test',
      gameName: 'guandan',
    }),
  );
  fireEvent.click(screen.getByLabelText('打开房间语音控制'));
  await act(async () => {
    fireEvent.click(screen.getByText(button));
  });
}
function ready() {
  act(() => {
    socket.emit('voice-ready', { capacity: 8 });
    socket.emit('voice-peers', []);
  });
}
test('取消连接后迟到的入座事件不能打开麦克风', async () => {
  await open();
  expect(track.enabled).toBe(false);
  fireEvent.click(screen.getByText('关闭语音'));
  ready();
  expect(track.stop).toHaveBeenCalled();
  expect(track.enabled).toBe(false);
});
test('仅收听不申请麦克风，多人房按实际容量显示', async () => {
  await open('仅收听');
  ready();
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  expect(screen.getByText('语音成员 1/8')).toBeInTheDocument();
});
test('满员不会提示已加入并释放麦克风', async () => {
  await open();
  act(() => {
    socket.emit('connect');
    socket.emit('voice-error', { code: 'ROOM_FULL' });
  });
  expect(screen.queryByText('已加入语音')).toBeNull();
  expect(track.stop).toHaveBeenCalled();
});
test('拒绝连接后释放麦克风并允许再次加入', async () => {
  await open();
  act(() => {
    socket.emit('connect_error', {});
  });
  expect(track.stop).toHaveBeenCalled();
  expect(screen.getByText('加入开麦')).toBeInTheDocument();
});
test('收起时显示真实开麦状态，重连不会自动开麦', async () => {
  await open();
  ready();
  fireEvent.click(screen.getByLabelText('收起语音面板'));
  expect(screen.getByText(/开麦中/)).toBeInTheDocument();
  act(() => {
    socket.emit('disconnect', 'transport close');
  });
  ready();
  expect(track.enabled).toBe(false);
});

function panel(waiting, matchID = 'room') {
  return React.createElement(VoicePanel, {
    playerID: '0',
    gameName: 'guandan',
    credentials: 'seat',
    matchID,
    waiting,
  });
}

test('只有待准备时自动加入，认证前不发声，关闭后开局和同桌续局不重开', async () => {
  const view = render(panel(false));
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  await act(async () => view.rerender(panel(true)));
  expect(track.enabled).toBe(false);
  ready();
  expect(track.enabled).toBe(true);
  fireEvent.click(screen.getByLabelText('打开房间语音控制'));
  fireEvent.click(screen.getByText('关闭语音'));
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(socket.disconnect).toHaveBeenCalledTimes(1);
  view.rerender(panel(false));
  view.rerender(panel(true, 'next'));
  view.unmount();
  render(panel(true, 'next'));
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
  expect(io).toHaveBeenCalledTimes(1);
});

test('按住说话立即闭麦，松开、失焦或触控取消都停止发送', async () => {
  await act(async () => render(panel(true)));
  ready();
  fireEvent.click(screen.getByLabelText('打开房间语音控制'));
  fireEvent.click(screen.getByText('开启按住说话'));
  expect(track.enabled).toBe(false);
  fireEvent.click(screen.getByLabelText('收起语音面板'));
  const hold = screen.getByLabelText('按住说话，松开结束');
  for (const release of [fireEvent.pointerUp, fireEvent.pointerCancel]) {
    fireEvent.pointerDown(hold);
    expect(track.enabled).toBe(true);
    release(hold);
    expect(track.enabled).toBe(false);
  }
  fireEvent.keyDown(hold, { key: ' ' });
  expect(track.enabled).toBe(true);
  fireEvent.blur(globalThis);
  expect(track.enabled).toBe(false);
  fireEvent.click(screen.getByLabelText('打开房间语音控制'));
  fireEvent.click(screen.getByText('开启自由说话'));
  expect(track.enabled).toBe(true);
});

test('已经选用按住说话的玩家进房不自动开麦', async () => {
  localStorage.setItem(
    'tt.voice.settings.v1',
    JSON.stringify({ mode: 'push' }),
  );
  await act(async () => render(panel(true)));
  ready();
  expect(track.enabled).toBe(false);
  expect(screen.getByLabelText('按住说话，松开结束')).toBeInTheDocument();
});

test('自动开麦被拒时仅收听，准备状态变化不重复索要权限', async () => {
  navigator.mediaDevices.getUserMedia.mockRejectedValue({
    name: 'NotAllowedError',
  });
  const view = render(panel(true));
  await act(async () => {});
  ready();
  expect(screen.getByText('仅收听')).toBeInTheDocument();
  view.rerender(panel(false));
  view.rerender(panel(true));
  expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
  expect(io).toHaveBeenCalledTimes(1);
});

test('申请权限期间关闭语音，迟到的音轨立即释放且不会连接', async () => {
  let allow;
  navigator.mediaDevices.getUserMedia.mockImplementation(
    () =>
      new Promise((resolve) => {
        allow = resolve;
      }),
  );
  render(panel(true));
  fireEvent.click(screen.getByLabelText('打开房间语音控制'));
  fireEvent.click(screen.getByText('关闭语音'));
  await act(async () => allow({ getTracks: () => [track] }));
  expect(track.stop).toHaveBeenCalledTimes(1);
  expect(io).not.toHaveBeenCalled();
});
