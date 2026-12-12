import { InitializeGame, CreateGameReducer } from 'boardgame.io/internal';
import { makeMove } from '../core/action-creators';
import { Doudizhu } from '../../examples/react-web/src/tabletop/games/doudizhu/doudizhu';
import {
  chooseDdzDouble,
  chooseDoudizhuMove,
} from '../../examples/react-web/src/tabletop/games/doudizhu/bot';
import { chooseDdzServerMove } from '../../examples/react-web/tabletop-douzero';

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

test('默认经典，癞子禁用模型，底牌和对手手牌在叫分时隐藏', () => {
  expect(start().G.options).toEqual({
    laizi: false,
    noShuffle: false,
    botLevel: 'normal',
  });
  const { G } = start({ laizi: true, botLevel: 'douzero' });
  expect(G.options.botLevel).toBe('normal');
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
  state = move(state, { name: 'bidScore', playerID: '0', args: [2] });
  state = move(state, { name: 'bidScore', playerID: '1', args: [0] });
  expect(state.G.kittyBonus).toBeNull();
  expect(state.G.multiplier).toBe(1);
  state = move(state, { name: 'bidScore', playerID: '2', args: [0] });
  const { G } = state;
  expect(G.multiplier).toBe(2 * factor);
  expect(G.players[0].hand).toHaveLength(20);
  expect(G.kittyBonus).toEqual(label ? { label, factor } : null);
  expect(Doudizhu.playerView({ G, playerID: '1' }).kittyBonus).toEqual(
    G.kittyBonus,
  );
});

test('底牌双王与主动加倍、王炸、春天分别计倍，积分零和', () => {
  let state = withKitty([16, 17, 9]);
  state = move(state, { name: 'bidScore', playerID: '0', args: [3] });
  expect(state.G.multiplier).toBe(12);
  for (const playerID of ['0', '1', '2']) {
    const factor = playerID === '0' ? 2 : 1;
    state = move(state, { name: 'chooseDouble', playerID, args: [factor] });
  }
  expect(state.G.multiplier).toBe(24);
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
  expect(state.G.multiplier).toBe(96);
  expect(state.G.players.map((p) => p.score)).toEqual([192, -96, -96]);
});

test('癞子只按原点数判底牌，不补对子或顺子', () => {
  let state = withKitty([3, 7, 8], '♠♥♣', { laizi: true });
  state = { ...state, G: { ...state.G, wildRank: 3 } };
  state = move(state, { name: 'bidScore', playerID: '0', args: [3] });
  expect(state.G.kittyBonus).toBeNull();
  expect(state.G.multiplier).toBe(3);
});

test('无人叫分重发，机器人按牌力自动加倍，真人选择只计一次', () => {
  let state = start({ noShuffle: true }, ['1', '2']);
  const initial = state.G.players[0].hand;
  for (const playerID of ['0', '1', '2']) {
    const prev = state.G;
    state = move(state, { name: 'bidScore', playerID, args: [0] });
    // 前两家不叫只报语音，第三家不叫才触发重新发牌。
    expect(state.G.actionSeq).toBe(prev.actionSeq + 1);
    expect(state.G.lastVoice).toBe(playerID === '2' ? null : 'bid_0');
  }
  expect(state.G.players[0].hand).not.toEqual(initial);
  expect(state.G.options.noShuffle).toBe(true);
  expect(state.G.kittyBonus).toBeNull();
  state = move(state, { name: 'bidScore', playerID: '0', args: [3] });
  const { G } = state;
  expect(G.stage).toBe('double');
  expect(G.kittyBonus).toEqual({ label: '对子', factor: 2 });
  const factors = ['1', '2'].map((id) => chooseDdzDouble(G, id));
  expect(G.players.map((p) => p.doubleChoice)).toEqual([null, ...factors]);
  state = move(state, { name: 'chooseDouble', playerID: '0', args: [2] });
  expect(state.G.multiplier).toBe(3 * 2 * 2 * factors[0] * factors[1]);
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
    expect(G.playHistory.flat()).toEqual(G.playedCards.map((c) => c.rank));
    expect(G.players.reduce((sum, p) => sum + p.score, 0)).toBe(0);
  }
});

test('DouZero 只接收当前座位手牌、公开记录和合法候选，过牌也写入历史', async () => {
  let state = start({ botLevel: 'douzero' }, ['0', '1', '2']);
  state = move(state, { playerID: '0', name: 'bidScore', args: [0] });
  state = move(state, { playerID: '1', name: 'bidScore', args: [3] });
  for (const role of ['landlord', 'landlord_down', 'landlord_up']) {
    const { G, ctx } = state;
    const pid = ctx.currentPlayer;
    const score = jest.fn(({ legalActions }) =>
      role === 'landlord' ? 0 : legalActions.findIndex((a) => a.length === 0),
    );
    const action = await chooseDdzServerMove(G, pid, score);
    expect(score).toHaveBeenCalledWith({
      role,
      hand: G.players[pid].hand.map((c) => c.rank),
      bottom: G.kitty.map((c) => c.rank),
      history: G.playHistory,
      legalActions: expect.any(Array),
    });
    state = move(state, action);
  }
  expect(state.G.playHistory.slice(1)).toEqual([[], []]);
  expect(state.G.lastPlay).toBeNull();
  expect(state.ctx.currentPlayer).toBe('1');
  const fallback = chooseDoudizhuMove(state.G, '1');
  for (const index of [null, -1, 1.5, 100_000]) {
    expect(await chooseDdzServerMove(state.G, '1', () => index)).toEqual(
      fallback,
    );
  }
});
