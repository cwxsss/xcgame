import { InitializeGame, CreateGameReducer } from 'boardgame.io/internal';
import { INVALID_MOVE } from 'boardgame.io/core';
import { makeMove } from '../core/action-creators';
import { Doudizhu } from '../../examples/react-web/src/tabletop/games/doudizhu/doudizhu';
import {
  chooseDdzDouble,
  chooseDoudizhuMove,
} from '../../examples/react-web/src/tabletop/games/doudizhu/bot';
import { seriesRanking } from '../../examples/react-web/src/tabletop/shared/card-series';

const reducer = CreateGameReducer({ game: Doudizhu });
function move(state, { name, playerID, args = [] }) {
  const next = reducer(state, makeMove(name, args, playerID));
  expect(next._stateID).toBe(state._stateID + 1);
  return next;
}

function start(setupData, bots = [], seed = 'ddz') {
  const game = { ...Doudizhu, seed };
  let state = InitializeGame({ game, numPlayers: 3, setupData });
  state = {
    ...state,
    G: { ...state.G, ready: [true, true, true], bots },
  };
  return move(state, { name: 'startGame', playerID: '0' });
}

function bid(state, ...actions) {
  return actions.reduce(
    (s, action) =>
      move(s, {
        name: 'bidLandlord',
        playerID: s.ctx.currentPlayer,
        args: [action],
      }),
    state,
  );
}

test('默认经典，底牌和对手手牌在叫抢时隐藏', () => {
  expect(start().G.options).toEqual({
    counterEnabled: true,
    counterUses: 0,
    laizi: false,
    noShuffle: false,
  });
  const { G } = start({ laizi: true });
  expect(G.wildRank).toBeGreaterThanOrEqual(3);
  expect(G.wildRank).toBeLessThanOrEqual(15);
  const view = Doudizhu.playerView({ G, playerID: '1' });
  expect(view.kitty).toEqual([]);
  expect(view.kittyBonus).toBeNull();
  expect(view.players.map((p) => p.hand.length)).toEqual([0, 17, 0]);
  expect(view).not.toHaveProperty('playHistory');
});

// Select real cards from the deck, keeping the three hands and kitty disjoint.
function withKitty(ranks, suits = '♠♥♣', options = {}) {
  const state = start(options);
  const { G } = state;
  const pool = [...G.players.flatMap((p) => p.hand), ...G.kitty];
  const kitty = ranks.map((rank, i) => {
    const index = pool.findIndex(
      (card) => card.rank === rank && (rank > 15 || card.suit === suits[i]),
    );
    expect(index).toBeGreaterThanOrEqual(0);
    return pool.splice(index, 1)[0];
  });
  const players = G.players.map((p) => ({ ...p, hand: pool.splice(0, 17) }));
  return { ...state, G: { ...G, kitty, players } };
}

test.each([
  [['call', 'decline', 'decline'], '0', 1],
  [['call', 'rob', 'decline', 'decline'], '1', 2],
  [['call', 'decline', 'rob', 'decline'], '2', 2],
  [['call', 'rob', 'rob', 'decline'], '2', 4],
  [['call', 'rob', 'rob', 'rob'], '0', 8],
  [['pass', 'call', 'decline'], '1', 1],
  [['pass', 'call', 'rob', 'decline'], '2', 2],
  [['pass', 'call', 'rob', 'rob'], '1', 4],
  [['pass', 'pass', 'call'], '2', 1],
])(
  '叫抢顺序 %j，最后抢者或无人抢时的首叫者成为地主',
  (actions, landlord, factor) => {
    let state = withKitty([3, 7, 9]);
    for (const action of actions) {
      expect(state.G.stage).toBe('bid');
      expect(state.G.landlord).toBeNull();
      expect(Doudizhu.playerView({ G: state.G, playerID: '1' }).kitty).toEqual(
        [],
      );
      state = bid(state, action);
    }
    expect(state.G.stage).toBe('double');
    expect(state.G.multiplier).toBe(factor);
    expect(state.G.landlord).toBe(landlord);
    expect(state.G.players[landlord].hand).toHaveLength(20);
    expect(state.G.bids.map((b) => b.action)).toEqual(actions);
    for (const playerID of ['0', '1', '2']) {
      state = move(state, { name: 'chooseDouble', playerID, args: [1] });
    }
    expect(state.G.stage).toBe('play');
    expect(state.ctx.currentPlayer).toBe(landlord);
  },
);

test('首叫随机，不叫者跳过反抢，三次抢地主依次翻倍和报音', () => {
  const order = ['ddz', 'd4', 'desk-turn'].map(
    (seed) => start({}, [], seed).ctx.currentPlayer,
  );
  expect(new Set(order).size).toBe(3);
  const late = bid(start({}, [], 'desk-turn'), 'pass', 'call', 'rob');
  expect(late.G.bids.map((b) => b.playerID)).toEqual(['2', '0', '1']);
  expect(late.ctx.currentPlayer).toBe('0');
  expect(Object.keys(late.G.actionClocks.deadlines)).toEqual(['0']);
  expect(bid(late, 'decline').G.landlord).toBe('1');
  let state = bid(start(), 'call');
  expect(state.G.lastVoice).toBe('Order');
  for (let i = 1; i <= 3; i++) {
    state = bid(state, 'rob');
    expect(state.G.lastVoice).toBe('Rob' + i);
    expect(state.G.multiplier).toBe(2 ** i);
  }
});

test('拒绝数值叫分、提前抢、重复叫以及加倍阶段再抢', () => {
  const first = start();
  const called = bid(first, 'call');
  const confirmed = bid(called, 'decline', 'decline');
  const invalid = (state, action) =>
    Doudizhu.phases.play.moves.bidLandlord.move(
      { G: state.G, playerID: state.ctx.currentPlayer },
      action,
    );
  for (const action of [0, 1, 2, 3, 'rob', 'decline']) {
    expect(invalid(first, action)).toBe('INVALID_MOVE');
  }
  for (const action of ['call', 'pass', 3]) {
    expect(invalid(called, action)).toBe('INVALID_MOVE');
  }
  expect(invalid(confirmed, 'rob')).toBe('INVALID_MOVE');
});

test.each([
  [[3, 7, 9], '♣♥♠', null, 1],
  [[15, 14, 13], '♠♥♣', null, 1],
  [[16, 3, 9], '♣♥♠', '单王', 2],
  [[15, 17, 14], '♥♣♥', '单王', 2],
  [[8, 9, 8], '♠♥♣', '对子', 2],
  [[9, 17, 9], '♠♥♣', '单王', 2],
  [[5, 3, 4], '♠♥♣', '顺子', 3],
  [[13, 14, 12], '♠♥♣', '顺子', 3],
  [[15, 4, 13], '♦♦♦', '同花', 3],
  [[7, 7, 7], '♠♥♣', '三条', 4],
  [[9, 7, 8], '♣♣♣', '同花顺', 4],
  [[17, 15, 16], '♠♥♣', '双王', 4],
])('底牌 %j %s 仅在确认地主时结算一次', (ranks, suits, label, factor) => {
  let state = withKitty(ranks, suits);
  state = bid(state, 'call', 'decline');
  expect(state.G.kittyBonus).toBeNull();
  expect(state.G.multiplier).toBe(1);
  state = bid(state, 'decline');
  const { G } = state;
  expect(G.multiplier).toBe(factor);
  expect(G.players[0].hand).toHaveLength(20);
  expect(G.kittyBonus).toEqual(label ? { label, factor } : null);
  expect(Doudizhu.playerView({ G, playerID: '1' }).kittyBonus).toEqual(
    G.kittyBonus,
  );
});

test('底牌双王与主动加倍、王炸、春天分别计倍，积分零和', () => {
  let state = withKitty([16, 17, 9]);
  state = bid(state, 'call', 'rob', 'decline', 'rob');
  expect(state.G.multiplier).toBe(16);
  for (const playerID of ['0', '1', '2']) {
    const factor = playerID === '0' ? 2 : 1;
    state = move(state, { name: 'chooseDouble', playerID, args: [factor] });
  }
  expect(state.G.multiplier).toBe(32);
  // Move straight to the landlord's last two cards.
  const { G } = state;
  const hand = G.players[0].hand.filter((c) => c.rank >= 16);
  const players = G.players.map((p) => (p.id === '0' ? { ...p, hand } : p));
  state = { ...state, G: { ...G, players } };
  state = move(state, {
    name: 'playCards',
    playerID: '0',
    args: [hand.map((c) => c.id)],
  });
  expect(state.G.spring).toBe(true);
  expect(state.G.multiplier).toBe(128);
  expect(state.G.players.map((p) => p.score)).toEqual([256, -128, -128]);
});

test('癞子只按原点数判底牌，不补对子或顺子', () => {
  let state = withKitty([3, 7, 8], '♠♥♣', { laizi: true });
  state = { ...state, G: { ...state.G, wildRank: 3 } };
  state = bid(state, 'call', 'decline', 'decline');
  expect(state.G.kittyBonus).toBeNull();
  expect(state.G.multiplier).toBe(1);
});

test('出牌中只见自己的手牌，农民获胜后三家都能看到地主和另一位农民的余牌', () => {
  let state = start({}, ['0', '1', '2']);
  state = bid(state, 'call', 'decline', 'decline');
  const single = (playerID, card) => ({
    name: 'playCards',
    playerID,
    args: [[card.id]],
  });
  state = move(state, single('0', state.G.players[0].hand.at(-1)));
  const [landlord, farmer, teammate] = state.G.players;
  const last = farmer.hand[0];
  const players = [landlord, { ...farmer, hand: [last] }, teammate];
  const G = { ...state.G, players };
  const end = move({ ...state, G }, single('1', last));
  expect(end.ctx.gameover.winners).toEqual(['1', '2']);
  for (const { id: playerID } of players) {
    const before = Doudizhu.playerView({ G, playerID });
    const after = Doudizhu.playerView({ G: end.G, playerID });
    expect(before.players.map((p) => p.hand)).toEqual(
      players.map((p) => (p.id === playerID ? p.hand : [])),
    );
    expect(after.players.map((p) => p.hand)).toEqual([
      landlord.hand,
      [],
      teammate.hand,
    ]);
  }
});

test('无人叫地主重发，机器人按牌力自动加倍，真人选择只计一次', () => {
  let state = start({ noShuffle: true }, ['1', '2'], 'd0');
  const initial = state.G.players[0].hand;
  for (let i = 0; i < 3; i++) {
    const prev = state.G;
    state = bid(state, 'pass');
    // 前两家不叫只报语音，第三家不叫才触发重新发牌。
    expect(state.G.actionSeq).toBe(prev.actionSeq + 1);
    expect(state.G.lastVoice).toBe(i === 2 ? null : 'NoOrder');
  }
  expect(state.G.bids).toEqual([]);
  expect(state.G.caller).toBeNull();
  expect(state.G.multiplier).toBe(1);
  expect(state.ctx.currentPlayer).toBe(String(state.G.firstBidder));
  expect(state.G.players[0].hand).not.toEqual(initial);
  expect(state.G.options.noShuffle).toBe(true);
  expect(state.G.kittyBonus).toBeNull();
  state = bid(state, 'call', 'decline', 'decline');
  const { G } = state;
  expect(G.stage).toBe('double');
  expect(G.kittyBonus).toEqual({ label: '对子', factor: 2 });
  const factors = ['1', '2'].map((id) => chooseDdzDouble(G, id));
  expect(G.players.map((p) => p.doubleChoice)).toEqual([null, ...factors]);
  state = move(state, { name: 'chooseDouble', playerID: '0', args: [2] });
  expect(state.G.multiplier).toBe(2 * 2 * factors[0] * factors[1]);
  expect(state.G.stage).toBe('play');
  expect(state.ctx.currentPlayer).toBe('0');
});

test.each([
  {},
  { noShuffle: true },
  { laizi: true },
  { noShuffle: true, laizi: true },
])('从发牌到结算，牌数守恒且积分零和 %j', (options) => {
  for (let seed = 1; seed <= 3; seed++) {
    let state = start(options, ['0', '1', '2'], String(seed));
    const { players, kitty } = state.G;
    expect(players.map((p) => p.hand.length)).toEqual([17, 17, 17]);
    expect(kitty).toHaveLength(3);
    for (let turn = 0; !state.ctx.gameover && turn < 175; turn++) {
      const { G, ctx } = state;
      const playerID = ctx.currentPlayer;
      const view = Doudizhu.playerView({ G, playerID });
      state = move(state, chooseDoudizhuMove(view, playerID));
    }
    const { G } = state;
    expect(state.ctx.gameover?.winners).toEqual(G.winners);
    const cards = [...G.playedCards, ...G.players.flatMap((p) => p.hand)];
    expect(cards).toHaveLength(54);
    expect(new Set(cards.map((c) => c.id)).size).toBe(54);
    expect(G.players.reduce((sum, p) => sum + p.score, 0)).toBe(0);
  }
});

test('旧版房间缺少出牌列表和次数时可继续托管到结算', () => {
  let state = bid(start({}, ['0', '1', '2']), 'call', 'decline', 'decline');
  state = move(state, chooseDoudizhuMove(state.G, '0'));
  const { playedCards, ...legacy } = state.G;
  expect(playedCards.length).toBeGreaterThan(0);
  state = {
    ...state,
    G: {
      ...legacy,
      players: legacy.players.map(({ playCount: _count, ...p }) => p),
    },
  };
  for (let n = 0; n < 175 && !state.ctx.gameover; n++) {
    const id = state.ctx.currentPlayer;
    state = move(state, chooseDoudizhuMove(state.G, id));
  }
  expect(state.ctx.gameover).toBeTruthy();
  expect(state.G.players.every((p) => Number.isInteger(p.playCount))).toBe(
    true,
  );
  const cards = [
    ...state.G.playedCards,
    ...state.G.players.flatMap((p) => p.hand),
  ];
  expect(cards).toHaveLength(54);
  expect(new Set(cards.map((c) => c.id)).size).toBe(54);
});

test('旧房间保留的难度和历史记录不影响规则 AI，连续过牌后恢复领出权', () => {
  let state = start({ botLevel: 'legacy' }, ['0', '1', '2']);
  expect(state.G.options).not.toHaveProperty('botLevel');
  state = bid(state, 'pass', 'call', 'decline');
  const G = {
    ...state.G,
    options: { ...state.G.options, botLevel: 'legacy' },
    playHistory: [],
  };
  state = { ...state, G };
  expect(Doudizhu.playerView({ G, playerID: '1' })).not.toHaveProperty(
    'playHistory',
  );
  const lead = chooseDoudizhuMove(G, '1');
  expect(lead.name).toBe('playCards');
  state = move(state, lead);
  for (const playerID of ['2', '0']) {
    state = move(state, { playerID, name: 'passTurn', args: [] });
  }
  expect(state.G.lastPlay).toBeNull();
  expect(state.ctx.currentPlayer).toBe('1');
  expect(chooseDoudizhuMove(state.G, '1').name).toBe('playCards');
});

test('记牌器开关与次数由房主开局前设置，限制为不限或每人每局 1 至 99 次', () => {
  const G = Doudizhu.setup(
    { ctx: { numPlayers: 3 } },
    { counterEnabled: false, counterUses: 4 },
  );
  const change = Doudizhu.phases.lobby.moves.configureTable.move;
  expect(G.settings).toMatchObject({ counterEnabled: false, counterUses: 4 });
  expect(change({ G, playerID: '1' }, 'counterEnabled', true)).toBe(
    INVALID_MOVE,
  );
  for (const value of [-1, 0.5, '1', 100])
    expect(change({ G, playerID: '0' }, 'counterUses', value)).toBe(
      INVALID_MOVE,
    );
  change({ G, playerID: '0' }, 'counterEnabled', true);
  change({ G, playerID: '0' }, 'counterUses', 2);
  for (const source of [G.options, G.settings])
    expect(source).toMatchObject({ counterEnabled: true, counterUses: 2 });
  G.started = true;
  expect(change({ G, playerID: '0' }, 'counterUses', 0)).toBe(INVALID_MOVE);
});

test('局数和每步限时可配置，非房主不能修改，空 setupData 使用默认值', () => {
  expect(Doudizhu.setup({ ctx: { numPlayers: 3 } }, null).settings).toEqual({
    counterEnabled: true,
    counterUses: 0,
    seriesTarget: 1,
    seconds: 60,
  });
  const state = start({ seriesTarget: 5, seconds: 15 });
  expect(state.G.settings).toMatchObject({ seriesTarget: 5, seconds: 15 });
  expect(state.G.series).toMatchObject({ target: 5, round: 1 });
  expect(state.G.actionSeconds).toBe(15);
  expect(
    Doudizhu.phases.lobby.moves.configureTable.move(
      { playerID: '1', G: state.G },
      'seriesTarget',
      10,
    ),
  ).toBe(INVALID_MOVE);
});

test('结算暂停 AI 和倒计时，房主开启下一局时清理旧状态', () => {
  let state = start({ seriesTarget: 5, seconds: 15 });
  state = {
    ...state,
    G: {
      ...state.G,
      started: true,
      stage: 'play',
      landlord: '0',
      winners: null,
      handResult: undefined,
      finalResult: undefined,
      autoPlayPlayers: ['1'],
      actionClocks: {
        key: 'play',
        label: '回合操作',
        deadlines: { 0: Date.now() + 15_000 },
        marked: [],
      },
      players: [
        {
          ...state.G.players[0],
          hand: [{ id: 1, rank: 3, label: '3', suit: '♠', red: false }],
        },
        { ...state.G.players[1], hand: [] },
        { ...state.G.players[2], hand: [] },
      ],
      series: { ...state.G.series, target: 5, round: 1 },
    },
    ctx: { ...state.ctx, phase: 'play', currentPlayer: '0' },
  };
  state = move(state, { name: 'playCards', playerID: '0', args: [[1]] });
  expect(state.ctx.phase).toBe('between');
  expect(state.G.handResult).toBeTruthy();
  expect(state.G.actionClocks.deadlines).toEqual({});
  expect(state.G.series.history).toHaveLength(1);

  const denied = reducer(state, makeMove('nextHand', [], '1'));
  expect(denied.G).toEqual(state.G);
  expect(denied.ctx).toEqual(state.ctx);

  state = move(state, { name: 'nextHand', playerID: '0' });
  expect(state.ctx.phase).toBe('play');
  expect(state.G.series.round).toBe(2);
  expect(state.G.handResult).toBeUndefined();
  expect(state.G.finalResult).toBeUndefined();
  expect(state.G.autoPlayPlayers).toBeUndefined();
  expect(state.G.actionSeconds).toBe(15);
});

test('第一局后提前结束按 seriesRanking 生成最终排名', () => {
  const state = start({ seriesTarget: 5 });
  const series = {
    ...state.G.series,
    target: 5,
    round: 1,
    totals: [4, 9, 9],
    wins: [1, 2, 1],
    history: [{ round: 1, winners: ['0'], scores: [4, 9, 9] }],
  };
  const G = {
    ...state.G,
    handResult: { winners: ['0'], reason: '地主胜出' },
    series,
  };
  Doudizhu.phases.between.moves.finishSeries.move({ G, playerID: '0' });
  const ranked = seriesRanking(series);
  expect(G.finalResult.winners).toEqual(
    ranked
      .filter(
        (player) =>
          player.score === ranked[0].score && player.wins === ranked[0].wins,
      )
      .map((player) => player.id),
  );
  expect(G.finalResult.winners).toEqual(['1']);
});
