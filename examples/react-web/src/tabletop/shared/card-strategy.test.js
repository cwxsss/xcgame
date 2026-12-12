import { countPlayed, estimateEquity, chooseStrategy } from './card-strategy';

test('德州胜率估算对口袋 A 给出正值', () => {
  const equity = estimateEquity(
    [
      { rank: 14, suit: '♠' },
      { rank: 14, suit: '♥' },
    ],
    [],
    1,
  );
  expect(equity).toBeGreaterThan(0.5);
  expect(equity).toBeLessThanOrEqual(1);
});

test('记牌只统计公开信息', () => {
  const result = countPlayed('holdem', {
    community: [{ rank: 14, suit: '♠' }],
    players: [
      { open: true, cards: [{ rank: 2, suit: '♣' }] },
      { open: false, cards: [{ rank: 13, suit: '♥' }] },
    ],
  });
  expect(result.total).toBe(2);
  expect(result.byRank[14]).toBe(1);
  expect(result.byRank[13]).toBeUndefined();
});

test('普通策略保持默认 bot 的行为', () => {
  const fallback = () => ({ playerID: '0', name: 'pass', args: [] });
  expect(
    chooseStrategy(
      'paodekuai',
      { G: { settings: { difficulty: 'normal' }, bots: ['0'] }, playerID: '0' },
      fallback,
    ),
  ).toEqual(fallback());
});
