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
  io.mockReturnValue(socket);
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
  fireEvent.click(screen.getByText('取消连接'));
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
