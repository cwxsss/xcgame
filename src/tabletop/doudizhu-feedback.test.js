import {
  actionCue,
  createTableAudio,
} from '../../examples/react-web/src/tabletop/games/doudizhu/feedback';
import { pokerVoiceUrl } from '../../examples/react-web/src/tabletop/shared/pokerAudio';

const before = {
  started: true,
  stage: 'play',
  playedCards: [],
  actionSeq: 6,
};
function after(type, extra) {
  return {
    ...before,
    actionSeq: 7,
    lastPlayer: '1',
    lastPlay: { type, rank: 6 },
    playedCards: [{ rank: 6 }],
    ...extra,
  };
}

test.each([
  ['straight', 'straight', 'shunzi'],
  ['double_straight', 'double_straight', 'liandui'],
  ['airplane', 'airplane', 'feiji'],
  ['airplane_1', 'airplane', 'feiji'],
  ['airplane_2', 'airplane', 'feiji'],
  ['bomb', 'bomb', 'zhadan'],
  ['rocket', 'rocket', 'wangzha'],
])('%s 使用对应的人声和动效', (type, kind, file) => {
  const state = after(type);
  const cue = actionCue(before, state, '0');
  expect(cue.url).toBe('/audio/poker/Female/' + file + '.mp3');
  expect(cue.effect).toMatchObject({
    kind,
    id: 7,
    seat: '1',
    play: state.lastPlay,
  });
  expect(actionCue(state, { ...state }, '0')).toBeNull();
});

test('初次加载、跨动作同步、过牌均不重播旧炸弹', () => {
  const bomb = after('bomb');
  expect(actionCue(null, bomb, '0')).toBeNull();
  expect(actionCue(before, { ...bomb, actionSeq: 8 }, '0')).toBeNull();
  const pass = { ...bomb, passCount: 1, actionSeq: 8 };
  const reset = { ...pass, passCount: 0, lastPlay: null, actionSeq: 9 };
  expect(actionCue(bomb, pass, '0')).toMatchObject({ pass: true });
  expect(actionCue(pass, reset, '0')).toMatchObject({ pass: true });
});

test('不叫先报语音，无人叫分重发时才播放发牌音效', () => {
  const bid = { ...before, stage: 'bid', actionSeq: 7, lastVoice: 'bid_0' };
  expect(actionCue(before, bid, '0')).toMatchObject({ call: true });
  const redeal = { ...bid, actionSeq: 8, lastVoice: null };
  expect(actionCue(bid, redeal, '0')).toMatchObject({ deal: true });
});

test('普通报牌与掼蛋音频映射保持兼容', () => {
  expect(pokerVoiceUrl({ game: 'guandan', type: 'double_straight' })).toMatch(
    /sanliandui/,
  );
  expect(pokerVoiceUrl({ game: 'guandan', type: 'steel_plate' })).toMatch(
    /feiji/,
  );
  expect(actionCue(before, after('single'), '0').url).toMatch(/1_6/);
  expect(actionCue(before, after('single'), '0').effect).toBeNull();
});

describe('斗地主连续报牌', () => {
  let sound;
  let clips;
  beforeEach(() => {
    jest.useFakeTimers();
    clips = [];
    jest.spyOn(globalThis, 'Audio').mockImplementation((url) => {
      const clip = Object.assign(new EventTarget(), {
        url,
        play: jest.fn(),
        pause: jest.fn(),
      });
      clips.push(clip);
      return clip;
    });
    sound = createTableAudio();
  });
  afterEach(() => {
    sound.stop();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test.each([
    ['0', 'win'],
    ['1', 'lose'],
  ])('最后一手先报牌，再播 %s 号玩家的 %s 音效', (winner, result) => {
    sound.play(actionCue(before, after('rocket', { winners: [winner] }), '0'));
    expect(clips).toHaveLength(1);
    expect(clips[0].url).toMatch(/wangzha/);
    clips[0].dispatchEvent(new Event('ended'));
    expect(clips[1].url).toBe('/audio/poker/' + result + '.mp3');
    jest.advanceTimersByTime(5000);
    expect(clips[1].pause).not.toHaveBeenCalled();
  });

  test('连续叫分不会截断第一声，特殊牌型优先于待播叫分', () => {
    for (const lastVoice of ['bid_1', 'bid_2']) {
      sound.play(actionCue(before, after('single', { lastVoice }), '0'));
    }
    expect(clips).toHaveLength(1);
    expect(clips[0].pause).not.toHaveBeenCalled();
    sound.play(actionCue(before, after('bomb'), '0'));
    expect(clips[1].url).toMatch(/zhadan/);
    clips[1].dispatchEvent(new Event('ended'));
    expect(clips).toHaveLength(2);
  });

  test('主题胜利乐在王炸报牌之后只播一次，播放期间可调音量或关闭', () => {
    sound.setResultVolume(0.38);
    sound.play(
      actionCue(before, after('rocket', { winners: ['0'] }), '0', 'classic'),
    );
    expect(clips).toHaveLength(1);
    clips[0].dispatchEvent(new Event('ended'));
    expect(clips[1]).toMatchObject({
      url: '/audio/poker/classic/win.mp3',
      volume: 0.38,
    });
    sound.setResultVolume(0.64);
    expect(clips[1].volume).toBe(0.64);
    sound.setResultVolume(0);
    expect(clips[1].pause).toHaveBeenCalledTimes(1);
    jest.runAllTimers();
    expect(clips).toHaveLength(2);
  });

  test('普通收尾播放对应的失败乐，关闭音乐不影响特殊牌型报牌', () => {
    sound.play(
      actionCue(before, after('single', { winners: ['1'] }), '0', 'classic'),
    );
    expect(clips[0].url).toBe('/audio/poker/classic/lose.mp3');
    sound.setResultVolume(0);
    sound.play(
      actionCue(before, after('bomb', { winners: ['1'] }), '0', 'classic'),
    );
    expect(clips[1].url).toMatch(/zhadan/);
    clips[1].dispatchEvent(new Event('ended'));
    expect(clips).toHaveLength(2);
  });

  test('连续三次特殊牌型优先播放最新一次，其后结算', () => {
    sound.play(actionCue(before, after('straight'), '0'));
    sound.play(actionCue(before, after('bomb'), '0'));
    sound.play(actionCue(before, after('rocket', { winners: ['0'] }), '0'));
    clips[0].dispatchEvent(new Event('ended'));
    expect(clips[1].url).toMatch(/wangzha/);
    clips[1].dispatchEvent(new Event('ended'));
    expect(clips[2].url).toMatch(/win/);
  });

  test('AI 连续出牌时不叠声，过牌不打断特殊牌型', () => {
    sound.play(actionCue(before, after('airplane_2'), '0'));
    sound.play({ pass: true, url: 'pass1.mp3' });
    sound.play(actionCue(before, after('bomb'), '0'));
    expect(clips).toHaveLength(1);
    expect(clips[0].pause).not.toHaveBeenCalled();
    clips[0].dispatchEvent(new Event('ended'));
    expect(clips[1].url).toMatch(/zhadan/);
    expect(clips).toHaveLength(2);
  });

  test('静音取消语音、排队报牌和延迟结算', () => {
    sound.play(actionCue(before, after('straight'), '0'));
    sound.play(actionCue(before, after('bomb', { winners: ['0'] }), '0'));
    sound.stop();
    jest.runAllTimers();
    expect(clips[0].pause).toHaveBeenCalledTimes(1);
    expect(clips).toHaveLength(1);
  });

  test('语音加载失败及超时均能继续结算', () => {
    const final = actionCue(before, after('airplane', { winners: ['0'] }), '0');
    sound.play(final);
    clips[0].dispatchEvent(new Event('error'));
    expect(clips[1].url).toMatch(/win/);
    sound.play(final);
    jest.advanceTimersByTime(2000);
    expect(clips[3].url).toMatch(/win/);
  });
});
