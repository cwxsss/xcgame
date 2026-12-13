const suits = { '♠': 'S', '♥': 'H', '♣': 'C', '♦': 'D' };
const base = '/images/doudizhu/gilded/';

// 只加载牌背和 J、Q、K 的插画，数字牌和双王直接绘制。
export function cardImage(card) {
  if (!card) return base + 'B.svg';
  if (card.rank < 11 || card.rank > 13) return null;
  return base + suits[card.suit] + card.label + '.webp';
}

export const themes = [
  { id: 'forest', name: '森语暮光' },
  { id: 'dragon', name: '游龙惊鸿' },
  { id: 'angel', name: '圣域天使' },
];

export function themeImage(theme, part) {
  return `/images/doudizhu/themes/${theme}/${part}.png`;
}

// 三套使用同一副角标和牌底，主题只决定大花色和双王插画。
export function themeCard(theme, card, compact = false) {
  if (!card) return { back: themeImage('shared', 'back') };
  if (card.rank >= 16) {
    const joker = card.rank === 17 ? 'big' : 'small';
    return {
      portrait: themeImage(theme, joker),
      mark: themeImage('shared', joker),
    };
  }
  const suit = suits[card.suit];
  const rank = card.rank > 13 ? card.rank - 13 : card.rank;
  const color = suit === 'H' || suit === 'D' ? 'red' : 'black';
  return {
    face: themeImage('shared', 'face'),
    rank: themeImage('shared', `${color}-${rank}`),
    suit: themeImage('shared', suit),
    ...(!compact && { art: themeImage(theme, suit) }),
  };
}
