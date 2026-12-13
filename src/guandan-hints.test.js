import { guandanPlayOptions } from '../examples/react-web/src/tabletop/games/guandan/arrange';
import { classifyGuandanHand } from '../examples/react-web/src/tabletop/games/guandan/guandan';

const cards = (...ranks) =>
  ranks.map((rank, id) => ({ rank, id, suit: ['♣', '♦', '♠'][id % 3] }));
const play = (...ranks) => classifyGuandanHand(cards(...ranks), 2);

test.each([1, 2, 3])('follow %i cards without splitting locked groups', (n) => {
  const previous = play(...Array.from({ length: n }, () => 5));
  const hand = cards(6, 7, 8, 9, 10, 8, 8, 8);
  const locked = [[0, 1, 2, 3, 4]];
  const { hints, passOnly } = guandanPlayOptions(hand, previous, 2, locked);
  expect(passOnly).toBe(false);
  expect(hints.length).toBeGreaterThan(0);
  for (const ids of hints) {
    expect(ids).toHaveLength(n);
    expect(ids.every((id) => id >= 5)).toBe(true);
  }
  expect(
    guandanPlayOptions(hand, previous, 2, [hand.map((c) => c.id)]),
  ).toEqual({
    hints: [],
    passOnly: false,
  });
  expect(guandanPlayOptions(cards(3, 3, 3), previous, 2, [])).toEqual({
    hints: [],
    passOnly: true,
  });
});

test('no forced pass on lead, wild responses, bombs or consecutive groups', () => {
  const wild = { id: 99, rank: 2, suit: '♥' };
  for (const [hand, previous] of [
    [cards(3), null],
    [[...cards(8), wild], play(7, 7)],
    [[...cards(3, 3, 3), wild], play(17)],
    [cards(4, 4, 4, 5, 5, 5), play(3, 3, 3, 4, 4, 4)],
    [cards(5, 5, 6, 6, 7, 7), play(4, 4, 5, 5, 6, 6)],
    [cards(8, 8, 8, 16, 16), play(7, 7, 7, 6, 6)],
  ]) {
    const result = guandanPlayOptions(hand, previous, 2, []);
    expect(result.passOnly).toBe(false);
    expect(result.hints.length).toBeGreaterThan(0);
  }
});
