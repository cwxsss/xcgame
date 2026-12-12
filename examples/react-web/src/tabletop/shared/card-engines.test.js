import { InitializeGame, CreateGameReducer } from 'boardgame.io/internal';
import { INVALID_MOVE } from 'boardgame.io/core';
import { cardEngines } from './card-engines';
import { cardCatalog } from './card-games';
import { evaluateBull } from '../games/niuniu';
import { NiuNiu as legacy } from '../games/niuniu/niuniu';
import { evaluatePaiGow } from '../games/paigow';
import { evaluateZjh, compareZjh } from '../games/zjh/zjh';
import { evaluateHoldem, settle } from '../games/holdem/holdem';

function apply(reduce, state, { playerID, name, args = [] }) {
  const next = reduce(state, {
    type: 'MAKE_MOVE',
    payload: { playerID, type: name, args },
  });
  expect(next._stateID).toBe(state._stateID + 1);
  return next;
}
test.each(Object.keys(cardCatalog))(
  '%s: all seats through settlement, filtered player and observer views',
  (key) => {
    const { Game, view, bot } = cardEngines[key];
    expect(Game.name).toBe(key);
    for (const numPlayers of new Set([Game.minPlayers, Game.maxPlayers])) {
      const game = { ...Game, seed: 'cards-' + numPlayers };
      const reduce = CreateGameReducer({ game });
      let state = InitializeGame({ game, numPlayers });
      const bots = state.ctx.playOrder;
      state = {
        ...state,
        G: { ...state.G, ready: bots.map(() => true), bots },
      };
      state = apply(reduce, state, { playerID: '0', name: 'startGame' });
      const observer = game.playerView({ ...state, playerID: null });
      expect(observer.deck).toBeUndefined();
      expect(observer.priority).toBeUndefined();
      for (const p of observer.players ?? [])
        expect((p.hand ?? p.cards).filter(Boolean)).toHaveLength(0);
      for (const h of observer.hands ?? [])
        expect(h.filter((x) => x != null)).toHaveLength(0);
      for (let i = 0; !state.ctx.gameover && i < 500; i++) {
        const move = bot(state);
        expect(move).toBeTruthy();
        const filtered = game.playerView({ ...state, playerID: move.playerID });
        const table = view(
          filtered,
          state.ctx,
          move.playerID,
          move.name === 'playCard' ? move.args[1] : [],
        );
        expect(table.actions.some((a) => a.name === move.name)).toBe(true);
        state = apply(reduce, state, move);
      }
      expect(state.ctx.gameover).toBeTruthy();
      const scores = view(
        game.playerView({ ...state, playerID: '0' }),
        state.ctx,
        '0',
      ).players.map((p) => p.score);
      if (key !== 'colorcards')
        expect(scores.reduce((a, b) => a + b, 0)).toBe(
          ['holdem', 'zjh'].includes(key) ? numPlayers * 1000 : 0,
        );
    }
  },
);
test('牛牛旧局仍可开始，重新建房切换玩法', () => {
  const game = cardEngines.niuniu.Game;
  let state = InitializeGame({ game: legacy, numPlayers: 2 });
  state = { ...state, G: { ...state.G, ready: [true, true] } };
  const next = apply(CreateGameReducer({ game }), state, {
    playerID: '0',
    name: 'startGame',
  });
  expect(next.G.stage).toBe('rob');
  expect(next.G.bankerV2).toBeUndefined();
  expect(InitializeGame({ game, numPlayers: 2 }).G.bankerV2).toBe(true);
});
test('暗抢：只在全部提交后公开倍数', () => {
  const game = cardEngines.paigow.Game;
  const state = InitializeGame({ game, numPlayers: 2 });
  const reduce = CreateGameReducer({ game });
  const started = apply(
    reduce,
    { ...state, G: { ...state.G, ready: [true, true] } },
    { playerID: '0', name: 'startGame' },
  );
  const bid = apply(reduce, started, {
    playerID: '0',
    name: 'decide',
    args: ['bid', 4],
  });
  expect(game.playerView({ ...bid, playerID: '1' }).players[0].bid).toBe(
    'sealed',
  );
  expect(game.playerView({ ...bid, playerID: '0' }).players[0].hand).toEqual([
    null,
    null,
  ]);
  const bet = apply(reduce, bid, {
    playerID: '1',
    name: 'decide',
    args: ['bid', 1],
  });
  expect(bet.G.banker).toBe('0');
  expect(bet.G.factor).toBe(4);
});
test('牛牛按五小、五花、炸弹、牛牛排序', () => {
  expect(evaluateBull([0, 1, 4, 5, 8]).bull).toBe(13);
  expect(evaluateBull([40, 41, 42, 43, 51]).bull).toBe(12);
  expect(evaluateBull([8, 9, 10, 11, 51]).bull).toBe(11);
  expect(evaluateBull([36, 40, 44, 4, 28]).bull).toBe(10);
});
test('牌九至尊和王杠不受骨牌顺序影响', () => {
  expect(evaluatePaiGow([30, 31]).kind).toBe('supreme');
  expect(evaluatePaiGow([22, 0]).label).toBe('天王');
  expect(evaluatePaiGow([24, 2]).label).toBe('地杠');
  for (let a = 0; a < 32; a++)
    for (let b = a + 1; b < 32; b++)
      expect(evaluatePaiGow([a, b])).toEqual(evaluatePaiGow([b, a]));
});
const cards = (...ranks) => ranks.map((rank, i) => ({ rank, suit: i % 4 }));
test('炸金花杂色235只克豹子，A23排在QKA之后', () => {
  const hand = (...r) => evaluateZjh(cards(...r));
  expect(compareZjh(hand(2, 3, 5), hand(10, 10, 10))).toBeGreaterThan(0);
  expect(compareZjh(hand(2, 3, 5), hand(2, 3, 6))).toBeLessThan(0);
  expect(compareZjh(hand(14, 2, 3), hand(11, 12, 13))).toBeGreaterThan(0);
  expect(compareZjh(hand(14, 2, 3), hand(14, 13, 12))).toBeLessThan(0);
  expect(hand(8, 8, 10).name).toBe('对子');
});
test('德州低顺、边池和未跟注退回', () => {
  expect(evaluateHoldem(cards(14, 2, 3, 4, 5, 8, 9)).score).toEqual([4, 5]);
  const G = {
    dealer: '0',
    community: cards(2, 4, 6, 9, 11),
    pot: 60,
    history: [],
    players: [14, 13, 12].map((rank, i) => ({
      id: String(i),
      cards: cards(rank, rank),
      chips: 0,
      totalBet: 10 * (i + 1),
    })),
  };
  settle(G);
  expect(G.players.map((p) => p.chips)).toEqual([30, 20, 10]);
});
test('德州平局分池余数按庄家后顺序分配', () => {
  const G = {
    dealer: '0',
    community: cards(10, 11, 12, 13, 14),
    pot: 15,
    history: [],
    players: [2, 3, 4].map((rank, i) => ({
      id: String(i),
      cards: cards(rank, rank),
      chips: 0,
      folded: i === 2,
      totalBet: 5,
    })),
  };
  settle(G);
  expect(G.players.map((p) => p.chips)).toEqual([7, 8, 0]);
});
test('彩色牌有同色禁止+4，末张罚摸后计分，双人反转仍由自己出牌', () => {
  const play = cardEngines.colorcards.Game.phases.play.moves.playCard.move;
  const G = {
    hands: [[104, 1], [25]],
    out: [false, false],
    deck: [1, 2, 3, 4],
    pile: [],
    top: 0,
    color: 0,
    turn: 0,
    direction: 1,
    log: [],
  };
  expect(play({ G, playerID: '0' }, '蓝', [104])).toBe(INVALID_MOVE);
  G.hands[0] = [104, 21];
  play({ G, playerID: '0' }, null, [21]);
  expect(G.turn).toBe(0);
  play({ G, playerID: '0' }, '蓝', [104]);
  expect(G.hands[1]).toHaveLength(5);
  expect(G.points).toBe(6);
});
