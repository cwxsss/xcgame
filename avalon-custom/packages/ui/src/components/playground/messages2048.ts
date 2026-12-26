const zhCN = {
  title: '回合之间的一点魔法',
  score: '得分',
  best: '最高分',
  newGame: '新游戏',
  close: '返回阿瓦隆',
  hint: '滑动移动，合并相同方块，达到2048。',
  keys: '方向键或 WASD',
  saved: '进度已保存在此设备',
  unsaved: '浏览器存储不可用，关闭面板后进度将丢失。',
  board: '2048棋盘。使用方向键移动方块。',
  won: '小小的传奇。',
  wonText: '你达到了2048！继续挑战？',
  keep: '继续',
  over: '每段旅程都有终点。',
  overText: '没有可用的移动了，开始新一局吧。',
  again: '再试一次',
  reset: '开始新游戏？',
  resetText: '当前棋盘将被清除，最高分将保留。',
  cancel: '继续本局',
  resetYes: '重新开始',
  left: '向左',
  right: '向右',
  up: '向上',
  down: '向下',
};

type Copy = typeof zhCN;

export const copy2048 = (_locale: string): Copy => zhCN;
