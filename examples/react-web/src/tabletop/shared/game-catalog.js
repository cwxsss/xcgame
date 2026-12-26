import { cardCatalog } from './card-games';

const cardMax = {
  holdem: 8,
  zjh: 6,
  niuniu: 6,
  paigow: 6,
  paodekuai: 3,
  colorcards: 6,
};
const cards = Object.fromEntries(
  Object.entries(cardCatalog).map(([id, meta]) => {
    const min = id === 'paodekuai' ? 3 : 2;
    return [
      id,
      {
        ...meta,
        card: true,
        difficulty: true,
        counts: Array.from(
          { length: cardMax[id] - min + 1 },
          (_, i) => min + i,
        ),
        category:
          id === 'colorcards'
            ? 'strategy'
            : id === 'paigow'
              ? 'tiles'
              : 'poker',
        kind:
          id === 'colorcards'
            ? '休闲接龙'
            : id === 'paigow'
              ? '骨牌竞技'
              : '扑克竞技',
      },
    ];
  }),
);

const landscapeGames = new Set([
  'doudizhu',
  'guandan',
  'holdem',
  'paigow',
  'niuniu',
  'paodekuai',
]);

const catalog = {
  splendor: {
    title: '宝石商人',
    kind: '资源策略',
    symbol: '◆',
    counts: [2, 3, 4],
    description: '收集宝石、购买发展卡，用永久折扣赢得贵族的青睐。',
  },
  avalon: {
    title: '阿瓦隆',
    kind: '阵营推理',
    symbol: '⚔️',
    counts: [5, 6, 7, 8, 9, 10],
    description: '秘密领取身份，组队执行任务，在投票与发言中识别敌友。',
    category: 'strategy',
    externalPath: '/avalon/',
  },
  'silly-killer': {
    title: '笨蛋杀手',
    kind: '线下聚会',
    category: 'strategy',
    symbol: '🕶️',
    counts: [5, 6, 7, 8, 9, 10],
    description:
      '靠动作接头、传目标，找出幕后老板。可用 AI 补空座，一个人也能开局。',
  },
  gomoku: {
    title: '五子棋',
    kind: '经典棋类',
    category: 'board',
    symbol: '●',
    counts: [2],
    description: '黑白双方轮流落子，率先在横、竖或斜向连成五子者获胜。',
  },
  xiangqi: {
    title: '中国象棋',
    kind: '经典棋类',
    category: 'board',
    symbol: '帥',
    counts: [2],
    description: '楚河汉界双雄对弈，完整规则校验，支持将军提示与悔棋认输。',
  },
  codenames: {
    title: '行动代号',
    kind: '组队猜词',
    category: 'strategy',
    symbol: '🕵️',
    counts: [4, 5, 6, 7, 8],
    description: '红蓝双队队长给词提示，队员默契破译所有代号，小心避开刺客。',
  },
  'love-letter': {
    title: '情书',
    kind: '推理卡牌',
    category: 'strategy',
    symbol: '💌',
    counts: [2, 3, 4],
    description:
      '16 张宫廷角色牌快速博弈，猜身份、比大小，把情书送达公主手中。',
  },
  rummikub: {
    title: '拉密（以色列麻将）',
    kind: '数字组合',
    category: 'strategy',
    symbol: '🀄',
    counts: [2, 3, 4],
    description:
      '组合同色顺子与同数群组，破冰后自由拆组桌面，率先出完手牌获胜。',
  },
  'im-the-boss': {
    title: '我是大老板',
    kind: '商业谈判',
    category: 'strategy',
    symbol: '💼',
    counts: [3, 4, 5, 6],
    description:
      '轮流坐庄洽谈商业大单，用否决、抢庄和分红方案谈判赚取最多资产。',
  },
  lifeboat: {
    title: '海浪求生',
    kind: '心理求生',
    category: 'strategy',
    symbol: '⛵',
    counts: [4, 5, 6],
    description: '海上漂流抢夺物资、划桨靠岸，保护你的秘密挚爱并提防宿敌。',
  },
  doudizhu: {
    title: '斗地主',
    kind: '扑克竞技',
    category: 'poker',
    symbol: '🃏',
    counts: [3],
    description: '3 人叫抢地主，支持癞子、不洗牌和智能出牌提示。',
  },
  guandan: {
    title: '掼蛋',
    kind: '扑克竞技',
    category: 'poker',
    symbol: '🂡',
    counts: [4],
    description:
      '4 人 2v2 对家配合，含级牌、红心逢人配百搭、同花顺、接风与升级赛制。',
  },
  ...cards,
  mahjong: {
    title: '经典麻将',
    kind: '麻将棋牌',
    category: 'tiles',
    symbol: '🀅',
    counts: [4],
    description: '136 张经典四人麻将，支持吃/碰/明暗杠/抢杠胡与实时听牌提示。',
  },
};

// 保持数据目录不依赖 React、游戏引擎或素材，网关游戏不进入本地注册表。
export const games = Object.fromEntries(
  Object.entries(catalog).map(([id, meta]) => [
    id,
    {
      category: 'strategy',
      ai: true,
      voice: id !== 'silly-killer',
      landscape: landscapeGames.has(id),
      difficulty: ['gomoku', 'xiangqi', 'doudizhu'].includes(id),
      ...meta,
    },
  ]),
);
export const localGames = Object.keys(games).filter(
  (id) => !games[id].externalPath,
);
