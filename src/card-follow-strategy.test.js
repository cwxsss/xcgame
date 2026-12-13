import { guandanPlayOptions } from '../examples/react-web/src/tabletop/games/guandan/arrange';
import { chooseGuandanMove } from '../examples/react-web/src/tabletop/games/guandan/bot';
import {
  classifyGuandanHand,
  findGuandanHint,
  findAllGuandanHints,
} from '../examples/react-web/src/tabletop/games/guandan/guandan';
import { choosePaodekuaiMove } from '../examples/react-web/src/tabletop/games/paodekuai/bot';
import { paodekuaiHints } from '../examples/react-web/src/tabletop/games/paodekuai/paodekuai';

const cards = (...ranks) =>
  ranks.map((rank, id) => ({ rank, id, suit: ['♣', '♦', '♠'][id % 3] }));
const state = (hand) => ({
  started: true,
  levelRank: 2,
  bots: ['0'],
  played: [{}],
  players: [
    { id: '0', hand },
    { id: '1', handCount: 6 },
    { id: '2', handCount: 6 },
    { id: '3', handCount: 6 },
  ],
});

test('掼蛋领出保留对子，优先顺子，超时也不单出拆对', () => {
  const G = state(cards(3, 3, 6, 7, 8, 9, 10, 14));
  expect(chooseGuandanMove(G, '0').args[0]).toHaveLength(5);
  expect(findGuandanHint(G.players[0].hand, null, 2)).toHaveLength(5);
});
test('掼蛋优先完整钢板，队友能接风时让牌，能走完可接队友', () => {
  const G = state(cards(5, 5, 5, 6, 6, 6, 14));
  expect(chooseGuandanMove(G, '0').args[0]).toHaveLength(6);
  G.lastPlayer = '2';
  G.lastPlay = classifyGuandanHand(cards(4), 2);
  expect(chooseGuandanMove(G, '0').name).toBe('passTurn');
  G.players[0].hand = cards(14);
  expect(chooseGuandanMove(G, '0').name).toBe('playCards');
});
test('掼蛋和跑得快有散牌时不拆对子、三张和炸弹', () => {
  const hand = cards(5, 5, 5, 7, 7, 11, 13, 13, 13, 13);
  const G = {
    ...state(hand),
    lastPlayer: '1',
    lastPlay: classifyGuandanHand(cards(4), 2),
  };
  expect(findAllGuandanHints(hand, G.lastPlay, 2)[0]).toEqual([5]);
  expect(chooseGuandanMove(G, '0').args[0]).toEqual([5]);
  G.lastPlay = { shape: { type: 'single', high: 4, length: 1, groups: 1 } };
  expect(paodekuaiHints(G, '0')[0]).toEqual([5]);
  expect(choosePaodekuaiMove(G, '0').args[0]).toEqual([5]);
  G.players[2].handCount = 1;
  hand.push({ rank: 14, id: 11, suit: '♣' });
  expect(paodekuaiHints(G, '0')[0]).toEqual([11]);
});
test('钢板可以压住时不因为手里另有炸弹就跳过钢板', () => {
  const hand = cards(5, 5, 5, 6, 6, 6, 9, 9, 9, 9);
  const prev = classifyGuandanHand(cards(3, 3, 3, 4, 4, 4), 2);
  const { hints } = guandanPlayOptions(hand, prev, 2, []);
  expect(hints[0]).toHaveLength(6);
  expect(hints[1]).toHaveLength(4);
});
test('跑得快用两张散牌作三带二的带牌，保留小对子', () => {
  const G = state(cards(3, 3, 7, 7, 7, 9, 11));
  const move = choosePaodekuaiMove(G, '0');
  expect(move.args[0]).toEqual([2, 3, 4, 5, 6]);
});
