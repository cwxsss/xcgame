const suits = { '♠': 'S', '♥': 'H', '♣': 'C', '♦': 'D' };
const base = '/images/doudizhu/gilded/';

// 只加载牌背和 J、Q、K 的插画，数字牌和双王直接绘制。
export function cardImage(card) {
  if (!card) return base + 'B.svg';
  if (card.rank < 11 || card.rank > 13) return null;
  return base + suits[card.suit] + card.label + '.webp';
}
