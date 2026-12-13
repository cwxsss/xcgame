import {
  createPaodekuaiDeck,
  Paodekuai,
} from '../../examples/react-web/src/tabletop/games/paodekuai/paodekuai';
import {
  paodekuaiTable,
  counterRanks,
} from '../../examples/react-web/src/tabletop/games/paodekuai/table';
import { actionCue } from '../../examples/react-web/src/tabletop/games/doudizhu/feedback';

const deck = createPaodekuaiDeck();
function game(ids) {
  const G = Paodekuai.setup({ ctx: { numPlayers: 3 } });
  G.started = true;
  G.players[0].hand = ids.map((i) => deck[i]);
  G.players[1].hand = deck.slice(31, 36);
  G.players[2].hand = deck.slice(36, 42);
  return G;
}
test('跑得快记牌器使用实际牌数，保留首出和禁拆限制', () => {
  const state = game([0, 1, 2, 3, 4, 8, 12, 16]);
  const table = paodekuaiTable(state, '0', '0');
  expect(counterRanks.reduce((n, c) => n + c.total, 0)).toBe(48);
  expect(counterRanks.slice(0, 2).map((c) => c.total)).toEqual([1, 3]);
  expect(table.classify([deck[4]])).toBeNull();
  expect(table.classify([deck[0]])).toBeNull();
  expect(table.hints()[0].sort()).toEqual([0, 1, 2, 3]);
  expect(table.G.players[0].hand[0].id).toBe(16);
  expect(state.players[0].hand[0].id).toBe(0);
});
test('四张连对使用跑得快规则和斗地主的动画起点，逆时针报不出', () => {
  const state = game([0, 1, 4, 5, 8]);
  const cards = state.players[0].hand.slice(0, 4);
  const play = paodekuaiTable(state, '0', '0').classify(cards);
  expect(play).toMatchObject({ type: 'double_straight', len: 4, rank: 3 });
  const prev = {
    started: true,
    actionSeq: 1,
    lastPlayer: '0',
    passCount: 0,
    playedCards: cards,
  };
  const next = { ...prev, isPaodekuai: true, actionSeq: 2, passCount: 1 };
  expect(actionCue(prev, next, '2').url).toContain('/male/pass_');
  expect(actionCue(prev, next, '1').url).toContain('/female/pass_');
});
test('系列下一局重新发牌，不因重复同步播放声音', () => {
  const prev = { started: true, actionSeq: 18, series: { round: 1 } };
  const next = {
    started: true,
    isPaodekuai: true,
    actionSeq: 1,
    series: { round: 2 },
    playedCards: [],
  };
  expect(actionCue(prev, next, '0').deal).toBe(true);
  expect(actionCue(next, next, '0')).toBeNull();
});
