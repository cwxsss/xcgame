import { readdirSync } from 'node:fs';
import path from 'node:path';
import { DDZ_DEAL_STEP_MS } from '../../examples/react-web/src/tabletop/games/doudizhu/doudizhu';
import {
  actionCue,
  createTableAudio,
} from '../../examples/react-web/src/tabletop/games/doudizhu/feedback';
import { pokerVoiceUrl } from '../../examples/react-web/src/tabletop/shared/pokerAudio';
import { voiceGroups } from '../../examples/react-web/src/tabletop/games/doudizhu/voicePack';

const before = {
  started: true,
  stage: 'play',
  playedCards: [],
  passCount: 0,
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
  ['straight', 'straight'],
  ['double_straight', 'double_straight'],
  ['airplane', 'airplane'],
  ['airplane_1', 'airplane'],
  ['airplane_2', 'airplane'],
  ['bomb', 'bomb'],
  ['rocket', 'rocket'],
])('%s 使用对应的人声和动效', (type, kind) => {
  const state = after(type);
  const cue = actionCue(before, state, '0');
  expect(cue.url).toBe('/audio/poker/default/female/' + kind + '.ogg');
  expect(cue.effect).toMatchObject({
    kind,
    id: 7,
    seat: '1',
    play: state.lastPlay,
  });
  expect(actionCue(state, { ...state }, '0')).toBeNull();
});

test.each([
  ['1', 'male'],
  ['2', 'female'],
])('座位 1 出牌，在玩家 %s 视角使用完整的 %s 默认语音', (myId, voice) => {
  const files = new Set();
  const check = (state, name) => {
    const cue = actionCue(before, state, myId);
    expect(cue.url).toBe(`/audio/poker/default/${voice}/${name}.ogg`);
    files.add(name + '.ogg');
  };
  for (const type of ['single', 'pair', 'triple']) {
    for (let rank = 3; rank <= (type === 'single' ? 17 : 15); rank++) {
      check(after(type, { lastPlay: { type, rank } }), `${type}-${rank}`);
    }
  }
  for (const type of [
    'triple_1',
    'triple_2',
    'four_2_single',
    'four_2_pair',
    'straight',
    'double_straight',
    'airplane',
    'bomb',
    'rocket',
  ])
    check(after(type), type);
  for (const name of [
    'Order',
    'NoOrder',
    'Rob1',
    'Rob2',
    'Rob3',
    'NoRob',
    'double_1',
    'double_2',
    'double_4',
    'pass_1',
    'pass_2',
    'pass_3',
    'pass_4',
  ])
    files.add(name + '.ogg');
  const folder = path.resolve(
    __dirname,
    '../../examples/react-web/src/tabletop/games/doudizhu/assets/audio/default',
    voice,
  );
  const groups = voiceGroups(voice);
  const catalog = Object.values(groups)
    .flat()
    .map(([file]) => file + '.ogg');
  expect(catalog).toHaveLength(voice === 'male' ? 211 : 226);
  expect(groups.对局语音).toContainEqual(['NoOrder', '不叫地主']);
  expect(groups.对局语音).toContainEqual(['NoRob', '不抢']);
  expect(catalog.some((file) => file.startsWith('bid_'))).toBe(false);
  expect(catalog).toEqual(expect.arrayContaining([...files]));
  expect(readdirSync(folder).sort()).toEqual(catalog.sort());
});

test('初次加载、跨动作同步、过牌均不重播旧炸弹', () => {
  const bomb = after('bomb');
  expect(actionCue(null, bomb, '0')).toBeNull();
  expect(actionCue(before, { ...bomb, actionSeq: 8 }, '0')).toBeNull();
  const pass = { ...bomb, passCount: 1, actionSeq: 8 };
  const reset = { ...pass, passCount: 0, lastPlay: null, actionSeq: 9 };
  expect(actionCue(bomb, pass, '0')).toMatchObject({
    pass: true,
    url: expect.stringMatching(/female\/pass_[1-4]\.ogg$/),
  });
  expect(actionCue(pass, reset, '0')).toMatchObject({
    pass: true,
    url: expect.stringMatching(/male\/pass_[1-4]\.ogg$/),
  });
});

test.each([
  ['call', 'Order'],
  ['pass', 'NoOrder'],
  ['rob', 'Rob1'],
  ['rob', 'Rob2'],
  ['rob', 'Rob3'],
  ['decline', 'NoRob'],
])(
  '按最后一位叫抢玩家播报 %s（%s），不请求不存在的 MP3',
  (action, lastVoice) => {
    const prev = { ...before, stage: 'bid' };
    const next = {
      ...prev,
      actionSeq: 7,
      lastVoice,
      bids: [{ playerID: '2', action }],
    };
    const cue = actionCue(prev, next, '2');
    expect(cue).toMatchObject({
      call: true,
      url: `/audio/poker/default/male/${lastVoice}.ogg`,
    });
    expect(cue.fallback).toBeFalsy();
    expect(actionCue(prev, next, '0').url).toBe(
      `/audio/poker/default/female/${lastVoice}.ogg`,
    );
  },
);

test('叫地主者回抢进入加倍时按回抢者播报，随后按实际加倍者播报', () => {
  const players = [
    { doubleChoice: null },
    { doubleChoice: null },
    { doubleChoice: 1 },
  ];
  const bid = {
    ...before,
    stage: 'bid',
    bids: [
      { playerID: '1', action: 'call' },
      { playerID: '2', action: 'rob' },
      { playerID: '0', action: 'decline' },
    ],
  };
  const double = {
    ...bid,
    actionSeq: 7,
    stage: 'double',
    bids: [...bid.bids, { playerID: '1', action: 'rob' }],
    lastVoice: 'Rob2',
    players,
  };
  const choice = {
    ...double,
    actionSeq: 8,
    lastVoice: 'double_2',
    players: [{ doubleChoice: 2 }, ...players.slice(1)],
  };
  expect(actionCue(bid, double, '1').url).toMatch(/default\/male\/Rob2\.ogg$/);
  expect(actionCue(bid, double, '0').url).toMatch(/female\/Rob2\.ogg$/);
  expect(actionCue(double, choice, '0')).toMatchObject({
    url: '/audio/poker/default/male/double_2.ogg',
    fallback: '/audio/poker/Female/double_2.mp3',
  });
  expect(actionCue(double, choice, '1').url).toMatch(/female\/double_2\.ogg$/);
});

test('续局动作编号从头开始时只在新一局发牌一次', () => {
  const previous = { started: true, series: { round: 1 }, actionSeq: 64 };
  const next = {
    started: true,
    series: { round: 2 },
    stage: 'bid',
    bids: [],
    actionSeq: 1,
    playedCards: [],
  };
  expect(actionCue(previous, next, '0')).toMatchObject({ deal: true });
  expect(actionCue(next, { ...next }, '0')).toBeNull();
  expect(actionCue(null, next, '0')).toBeNull();
});

test('三家都不叫时，最后一家的不叫地主和重新发牌同时触发', () => {
  const bid = {
    ...before,
    stage: 'bid',
    actionSeq: 7,
    bids: [
      { playerID: '2', action: 'pass' },
      { playerID: '0', action: 'pass' },
    ],
    lastVoice: 'NoOrder',
  };
  expect(actionCue(before, bid, '0').url).toMatch(
    /default\/male\/NoOrder\.ogg$/,
  );
  const redeal = { ...bid, actionSeq: 8, bids: [], lastVoice: null };
  expect(actionCue(bid, redeal, '0')).toMatchObject({
    deal: true,
    lastPass: { call: true, url: '/audio/poker/default/female/NoOrder.ogg' },
  });
  expect(actionCue(bid, redeal, '1').lastPass.url).toBe(
    '/audio/poker/default/male/NoOrder.ogg',
  );
  expect(actionCue(before, redeal, '1')).toBeNull();
  const start = { ...bid, started: false, bids: [] };
  expect(actionCue(start, redeal, '1').lastPass).toBeUndefined();
});

test('普通报牌与掼蛋音频映射保持兼容', () => {
  expect(pokerVoiceUrl({ game: 'guandan', type: 'double_straight' })).toMatch(
    /sanliandui/,
  );
  expect(pokerVoiceUrl({ game: 'guandan', type: 'steel_plate' })).toMatch(
    /feiji/,
  );
  expect(actionCue(before, after('single'), '0').url).toMatch(/single-6/);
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

  test('17 张牌各响一次，动画结束后不再响', () => {
    const clock = { currentTime: 0 };
    sound.preloadDeal();
    expect(clips[0].url).toBe('/audio/poker/deal.ogg');
    expect(clips[0].play).not.toHaveBeenCalled();
    const finish = sound.play(
      { deal: true, url: '/audio/poker/deal.ogg' },
      { clock, step: DDZ_DEAL_STEP_MS, count: 17 },
    );
    for (let i = 0; i < 17; i++) {
      clock.currentTime = i * DDZ_DEAL_STEP_MS;
      jest.advanceTimersByTime(40);
      expect(clips[0].play).toHaveBeenCalledTimes(i + 1);
      expect(clips[0].currentTime ?? 0).toBe(0);
      clips[0].currentTime = 0.08;
      clips[0].dispatchEvent(new Event('ended'));
    }
    clock.currentTime = 17 * DDZ_DEAL_STEP_MS;
    jest.advanceTimersByTime(120);
    expect(clips[0].play).toHaveBeenCalledTimes(17);
    finish();
    expect(clips[0].pause).toHaveBeenCalledTimes(1);
    expect(clips).toHaveLength(1);
  });

  test('发牌掉帧不补播，叫地主立即打断，旧动画结束不影响报牌', () => {
    const clock = { currentTime: 0 };
    const finish = sound.play(
      { deal: true, url: 'deal.ogg' },
      { clock, step: DDZ_DEAL_STEP_MS, count: 17 },
    );
    clock.currentTime = 4 * DDZ_DEAL_STEP_MS;
    jest.advanceTimersByTime(40);
    expect(clips[0].play).toHaveBeenCalledTimes(2);
    sound.play({ url: 'Order.ogg', call: true });
    clock.currentTime = 7 * DDZ_DEAL_STEP_MS;
    jest.advanceTimersByTime(200);
    finish();
    expect(clips[0].play).toHaveBeenCalledTimes(2);
    expect(clips[0].pause).toHaveBeenCalledTimes(1);
    expect(clips[1].pause).not.toHaveBeenCalled();
  });

  test('静音中止重复发牌，恢复时从当前牌位继续', () => {
    const timing = {
      clock: { currentTime: 0 },
      step: DDZ_DEAL_STEP_MS,
      count: 17,
    };
    const cue = { deal: true, url: 'deal.ogg' };
    sound.play(cue, timing);
    sound.stop();
    timing.clock.currentTime = 15 * DDZ_DEAL_STEP_MS;
    jest.advanceTimersByTime(200);
    expect(clips[0].play).toHaveBeenCalledTimes(1);
    expect(clips[0].pause).toHaveBeenCalledTimes(1);
    const finish = sound.play(cue, timing);
    timing.clock.currentTime += DDZ_DEAL_STEP_MS;
    jest.advanceTimersByTime(40);
    finish();
    expect(clips).toHaveLength(1);
    expect(clips[0].play).toHaveBeenCalledTimes(3);
    expect(clips[0].pause).toHaveBeenCalledTimes(2);
  });

  test('重发手牌的音效不打断最后一家的不叫地主', () => {
    sound.play({ call: true, url: 'NoOrder.ogg' });
    const finish = sound.play(
      { deal: true, url: 'deal.ogg' },
      { clock: { currentTime: 0 }, step: DDZ_DEAL_STEP_MS, count: 17 },
    );
    expect(clips[0].pause).not.toHaveBeenCalled();
    expect(clips[1].play).toHaveBeenCalledTimes(1);
    finish();
    expect(clips[1].pause).toHaveBeenCalledTimes(1);
    expect(clips[0].pause).not.toHaveBeenCalled();
  });

  test.each([1, 2])('报完牌再提示剩余 %i 张，跟牌优先', (handCount) => {
    const play = actionCue(
      before,
      after('single', { players: [{}, { handCount }] }),
      '0',
    );
    sound.play(play);
    clips[0].dispatchEvent(new Event('ended'));
    expect(clips[1].url).toBe(
      `/audio/poker/default/female/baojing${handCount}.ogg`,
    );
    sound.play(play);
    expect(clips[1].pause).toHaveBeenCalledTimes(1);
    sound.play(actionCue(before, after('bomb'), '0'));
    clips[2].dispatchEvent(new Event('ended'));
    expect(clips[3].url).toMatch(/bomb/);
  });

  test('试听不打断报牌，关闭面板仅停止试听，静音停止聊天', () => {
    const stopped = jest.fn();
    expect(sound.playExtra('preview.ogg', stopped)).toBe(true);
    sound.stopPreview();
    expect(stopped).toHaveBeenCalledTimes(1);
    sound.play(actionCue(before, after('single'), '0'));
    expect(sound.playExtra('preview.ogg', stopped)).toBe(false);
    clips[1].dispatchEvent(new Event('ended'));
    expect(sound.playExtra('chat.ogg')).toBe(true);
    sound.stopPreview();
    jest.advanceTimersByTime(3000);
    expect(clips[2].pause).not.toHaveBeenCalled();
    sound.stop();
    expect(clips[2].pause).toHaveBeenCalledTimes(1);
  });

  test('浏览器不支持 Ogg 时报牌使用原有 MP3', () => {
    const clip = Object.assign(new EventTarget(), {
      canPlayType: () => '',
      play: jest.fn(),
      pause: jest.fn(),
    });
    globalThis.Audio.mockImplementationOnce(() => clip);
    sound.play(actionCue(before, after('pair'), '0'));
    expect(clip.src).toBe('/audio/poker/Female/2_6.mp3');
    expect(clip.play).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['0', 'win'],
    ['1', 'lose'],
  ])('最后一手先报牌，再播 %s 号玩家的 %s 音效', (winner, result) => {
    sound.play(actionCue(before, after('rocket', { winners: [winner] }), '0'));
    expect(clips).toHaveLength(1);
    expect(clips[0].url).toMatch(/rocket/);
    clips[0].dispatchEvent(new Event('ended'));
    expect(clips[1].url).toBe('/audio/poker/' + result + '.mp3');
    jest.advanceTimersByTime(5000);
    expect(clips[1].pause).not.toHaveBeenCalled();
  });

  test('连续叫抢不会截断第一声，特殊牌型优先于待播叫抢', () => {
    sound.play({ url: 'Order.ogg', call: true });
    sound.play({ url: 'Rob1.ogg', call: true });
    expect(clips).toHaveLength(1);
    expect(clips[0].pause).not.toHaveBeenCalled();
    sound.play(actionCue(before, after('bomb'), '0'));
    expect(clips[1].url).toMatch(/bomb/);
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

  test('普通收尾先报牌再播失败乐，关闭音乐也保留最后一手报牌', () => {
    sound.play(
      actionCue(before, after('single', { winners: ['1'] }), '0', 'classic'),
    );
    expect(clips[0].url).toMatch(/single-6/);
    clips[0].dispatchEvent(new Event('ended'));
    expect(clips[1].url).toBe('/audio/poker/classic/lose.mp3');
    sound.setResultVolume(0);
    sound.play(
      actionCue(before, after('pair', { winners: ['1'] }), '0', 'classic'),
    );
    expect(clips[2].url).toMatch(/pair-6/);
    clips[2].dispatchEvent(new Event('ended'));
    expect(clips).toHaveLength(3);
  });

  test('连续三次特殊牌型优先播放最新一次，其后结算', () => {
    sound.play(actionCue(before, after('straight'), '0'));
    sound.play(actionCue(before, after('bomb'), '0'));
    sound.play(actionCue(before, after('rocket', { winners: ['0'] }), '0'));
    clips[0].dispatchEvent(new Event('ended'));
    expect(clips[1].url).toMatch(/rocket/);
    clips[1].dispatchEvent(new Event('ended'));
    expect(clips[2].url).toMatch(/win/);
  });

  test.each(['airplane_2', 'triple_2', 'four_2_pair'])(
    'AI 过牌和跟牌不打断 %s',
    (type) => {
      sound.play(actionCue(before, after(type), '0'));
      jest.advanceTimersByTime(400);
      sound.play({ pass: true, url: 'pass1.mp3' });
      jest.advanceTimersByTime(400);
      sound.play(actionCue(before, after('bomb'), '0'));
      expect(clips).toHaveLength(1);
      expect(clips[0].pause).not.toHaveBeenCalled();
      clips[0].dispatchEvent(new Event('ended'));
      expect(clips[1].url).toMatch(/bomb/);
      expect(clips).toHaveLength(2);
    },
  );

  test('静音取消语音、排队报牌和延迟结算', () => {
    sound.play(actionCue(before, after('straight'), '0'));
    sound.play(actionCue(before, after('bomb', { winners: ['0'] }), '0'));
    sound.stop();
    jest.runAllTimers();
    expect(clips[0].pause).toHaveBeenCalledTimes(1);
    expect(clips).toHaveLength(1);
  });

  test.each(['airplane', 'single'])(
    '%s 语音加载失败及超时均能继续结算',
    (type) => {
      const final = actionCue(before, after(type, { winners: ['0'] }), '0');
      sound.play(final);
      clips[0].dispatchEvent(new Event('error'));
      expect(clips[1].url).toMatch(/win/);
      sound.play(final);
      jest.advanceTimersByTime(2000);
      expect(clips[3].url).toMatch(/win/);
    },
  );
});
