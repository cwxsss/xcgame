import { STEP_SECONDS, SERIES_TARGETS } from './card-series';

const banker = [
  '坐庄方式',
  'banker',
  ['bid', 'host', 'random'],
  ['暗抢', '房主坐庄', '随机庄家'],
];
const options = {
  holdem: ['大小盲', 'blind', [20, 10, 40], ['10 / 20', '5 / 10', '20 / 40']],
  zjh: ['开牌轮数', 'rounds', [3, 2, 4]],
  niuniu: banker,
  paigow: banker,
  paodekuai: ['炸弹每家付分', 'bomb', [5, 0, 10]],
  colorcards: ['起手张数', 'initial', [7, 5, 9]],
};
export const seriesSettings = [
  [
    '对局局数',
    'seriesTarget',
    SERIES_TARGETS,
    ['1 局', '5 局', '10 局', '不限'],
  ],
  [
    '每步时限',
    'seconds',
    STEP_SECONDS,
    ['60 秒', '15 秒', '30 秒', '90 秒', '不限'],
  ],
];

// 斗地主的记牌器在开局前决定。0 表示不限次数，正数按每次展开扣除一次。
const counterSettings = [
  ['记牌器', 'counterEnabled', [true, false], ['开启', '关闭']],
  ['每人每局记牌次数', 'counterUses', Array.from({ length: 100 }, (_, i) => i)],
];
const difficultySetting = [
  'AI 难度',
  'difficulty',
  ['normal', 'easy', 'hard'],
  ['普通', '简单', '困难'],
];

export const doudizhuSettings = [...seriesSettings, ...counterSettings];

export const paodekuaiSettings = [
  ...seriesSettings,
  ...counterSettings,
  difficultySetting,
  options.paodekuai,
];

export const settingsFor = (game) => {
  // 斗地主的附加玩法单独配置。
  if (game === 'doudizhu') return doudizhuSettings;
  if (game === 'paodekuai') return paodekuaiSettings;
  return [...seriesSettings, difficultySetting, options[game]];
};
