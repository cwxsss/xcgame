import { view } from './index';
import {
  canBeatPaodekuai,
  classifyPaodekuai,
  createPaodekuaiDeck,
} from './paodekuai';

const c = (rank, n = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: rank * 4 + i, rank, suit: '♠' }));

test('uses the 48-card deck and removes three twos plus ace of spades', () => {
  const deck = createPaodekuaiDeck();
  expect(deck).toHaveLength(48);
  expect(deck.filter((x) => x.rank === 15)).toHaveLength(1);
  expect(deck.some((x) => x.rank === 14 && x.suit === '♠')).toBe(false);
});

test('recognizes standard Paodekuai patterns', () => {
  expect(classifyPaodekuai(c(3))).toMatchObject({ type: 'single' });
  expect(classifyPaodekuai(c(4, 2))).toMatchObject({ type: 'pair' });
  expect(
    classifyPaodekuai([3, 4, 5, 6, 7].map((rank, i) => ({ id: i, rank }))),
  ).toMatchObject({ type: 'straight' });
  expect(
    classifyPaodekuai([...c(5, 3), ...c(6, 3), ...c(9, 2), ...c(10, 2)]),
  ).toMatchObject({ type: 'plane' });
});

test('bomb beats a non-bomb and same pattern compares high card', () => {
  expect(
    canBeatPaodekuai(c(8), { type: 'single', high: 7, length: 1, groups: 1 }),
  ).toBe(true);
  expect(
    canBeatPaodekuai(c(8, 4), { type: 'pair', high: 9, length: 2, groups: 1 }),
  ).toBe(true);
  expect(
    canBeatPaodekuai(c(10, 4), {
      type: 'single',
      high: 14,
      length: 1,
      groups: 1,
    }),
  ).toBe(true);
});

test('提示轮换合法的压牌方案，没牌可压时可直接不出', () => {
  const G = {
    started: true,
    players: [
      { id: '0', hand: [...c(5), ...c(7), ...c(9)] },
      { id: '1', handCount: 3 },
      { id: '2', handCount: 2 },
    ],
    played: [{ playerID: '1' }],
    lastPlay: { type: 'single', high: 6, length: 1, groups: 1 },
    lastPlayer: '1',
  };
  const actions = (picked = []) =>
    view(G, { currentPlayer: '0' }, '0', picked).actions;
  const hint = (picked) =>
    actions(picked).find((a) => a.name === 'hint')?.suggest;
  const first = hint(),
    second = hint(first);
  expect([first, second]).toEqual([[28], [36]]);
  expect(hint(second)).toEqual(first);
  G.lastPlay.high = 10;
  expect(hint()).toBeUndefined();
  expect(actions().map((a) => a.name)).toEqual(['passTurn']);
  G.players[0].hand.push(...c(3, 4));
  expect(actions().map((a) => a.name)).toEqual([
    'playCards',
    'passTurn',
    'hint',
  ]);
});

test('跟单张优先使用散牌，不拆对子', () => {
  const G = {
    started: true,
    players: [
      { id: '0', hand: [...c(5, 2), ...c(7), ...c(9)] },
      { id: '1', handCount: 3 },
      { id: '2', handCount: 3 },
    ],
    played: [{ playerID: '1' }],
    lastPlay: { type: 'single', high: 4, length: 1, groups: 1 },
    lastPlayer: '1',
  };
  expect(
    view(G, { currentPlayer: '0' }, '0').actions.find((a) => a.name === 'hint')
      .suggest,
  ).toEqual([28]);
});
