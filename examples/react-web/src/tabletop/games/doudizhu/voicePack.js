import { hasMaleChat, quickChats } from './quickChats';

export function voiceUrl(voice, name) {
  return `/audio/poker/default/${voice}/${name}.ogg`;
}

// The original suit recordings use 1 for ace. The table's rank clips use 14.
const faces = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];
const ranks = [...faces.slice(2), 'A', '2'];
const ranked = (type, prefix, labels) =>
  labels.map((label, i) => [type + '-' + (i + 3), prefix + label]);

const groups = {
  对局语音: Object.entries({
    Order: '叫地主',
    NoOrder: '不叫地主',
    Rob1: '抢地主',
    Rob2: '抢地主 · 2',
    Rob3: '我抢',
    NoRob: '不抢',
    double_1: '不加倍',
    double_2: '加倍',
    double_4: '超级加倍',
    pass_1: '不要',
    pass_2: '过牌 · 2',
    pass_3: '过牌 · 3',
    pass_4: '要不起',
    baojing1: '只剩一张牌了',
    baojing2: '只剩两张牌了',
    dani1: '大你',
    dani2: '管上',
    dani3: '压死',
    Share: '明牌',
    WoXianChu: '我先出',
  }),
  牌型: Object.entries({
    triple_1: '三带一',
    triple_2: '三带一对',
    sandaier: '三带二',
    four_2_single: '四带二',
    four_2_pair: '四带两对',
    straight: '顺子',
    double_straight: '连对',
    airplane: '飞机',
    bomb: '炸弹',
    rocket: '王炸',
  }),
  单张: ranked('single', '', [...ranks, '小王', '大王']),
  对子: [
    ...ranked('pair', '对', ranks),
    ['dui14', '对小王'],
    ['dui15', '对大王'],
  ],
  三张: ranked('triple', '三个', ranks),
  花色报牌: ['黑桃', '红桃', '梅花', '方片'].flatMap((suit, i) =>
    faces.map((face, j) => [`${i + 1}-${j + 1}`, suit + face]),
  ),
  其他玩法: Object.entries({
    fangpian3xianchu: '方片三先出',
    heitao3xianchu: '黑桃三先出',
    sidaisan: '四带三',
    gangban: '钢板',
    tonghuashun: '同花顺',
    FakeFiveTenK: '五十K',
    RealFiveTenK: '真五十K',
    tianzun: '天尊',
    NoDiscard: '不弃',
    tiepai1: '贴 · 1',
    tiepai2: '贴 · 2',
    tiepai3: '贴牌 · 1',
    tiepai4: '贴牌 · 2',
    shuanglong_chi: '吃',
    shuanglong_peng: '碰',
    shuanglong_gang: '杠',
    shuanglong_hu: '胡',
    shuanglong_zimo: '自摸',
  }),
};

export function voiceGroups(voice) {
  const chats = Object.entries(quickChats)
    .filter(([id]) => voice === 'female' || hasMaleChat(Number(id)))
    .map(([id, label]) => ['chat-' + id, label]);
  return { ...groups, 快捷聊天: chats };
}
