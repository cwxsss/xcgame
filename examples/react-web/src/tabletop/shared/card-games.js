// 只包含大厅和访问控制所需的资料，服务端无需加载 React。
export const cardCatalog = {
  holdem: {
    title: '德州扑克',
    symbol: '♠',
    description: '两张底牌，五张公共牌。经过四轮行动，用最佳五张牌决胜。',
    art: ['A♠', 'K♥'],
  },
  zjh: {
    title: '炸金花',
    symbol: '♦',
    description: '三张手牌，选择闷牌、看牌或比牌。看准时机，挑战对手。',
    art: ['7♣', '7♦', '7♠'],
    alias: '扎金花',
  },
  niuniu: {
    title: '牛牛',
    symbol: '♣',
    description: '五张凑牛，与庄家比牌。五小牛、五花牛与炸弹可获得额外倍数。',
    art: ['J♥', 'Q♠', 'K♦'],
    alias: '抢庄牛牛',
  },
  paigow: {
    title: '牌九',
    symbol: '⚅',
    description: '两张骨牌配成一手，比至尊、对子、王杠与点数。',
    art: [
      [6, 6],
      [1, 1],
    ],
  },
  paodekuai: {
    title: '跑得快',
    symbol: '♥',
    description: '三人各持十六张。用顺子、连对和炸弹抢先出完手牌。',
    art: ['3♠', '4♥', '5♣'],
  },
  colorcards: {
    title: 'UNO(彩色牌)',
    symbol: '↻',
    description: '跟颜色或数字出牌，巧用跳过、反转和换色，先出完手牌获胜。',
    art: ['7', '↻', '+2'],
    alias: 'UNO 乌诺 优诺',
  },
};
