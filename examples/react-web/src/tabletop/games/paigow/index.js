import { bankerGame } from '../../shared/banker-game';
const PIPS = [
  [6, 6],
  [6, 6],
  [1, 1],
  [1, 1],
  [4, 4],
  [4, 4],
  [3, 1],
  [3, 1],
  [5, 5],
  [5, 5],
  [3, 3],
  [3, 3],
  [2, 2],
  [2, 2],
  [6, 5],
  [6, 5],
  [6, 4],
  [6, 4],
  [6, 1],
  [6, 1],
  [5, 1],
  [5, 1],
  [5, 4],
  [6, 3],
  [5, 3],
  [6, 2],
  [4, 3],
  [5, 2],
  [4, 1],
  [3, 2],
  [4, 2],
  [2, 1],
];
const group = (id) =>
  id < 22 ? Math.floor(id / 2) : 11 + Math.floor((id - 22) / 2);
const pips = (id) => PIPS[id][0] + PIPS[id][1];
const value = (hand) => {
  if (!Array.isArray(hand) || hand.length !== 2) return null;
  const [a, b] = hand,
    ga = group(a),
    gb = group(b),
    total = (pips(a) + pips(b)) % 10,
    hi = 15 - group(a) >= 15 - group(b) ? a : b;
  let kind = 'points';
  const g = group(hi);
  if (ga === gb) {
    kind = ga === 15 ? 'supreme' : 'pair';
  } else if (
    (group(hi) === 0 || group(hi) === 1) &&
    pips(a === hi ? b : a) === 9
  ) {
    kind = 'wang';
  } else if (
    (group(hi) === 0 || group(hi) === 1) &&
    pips(a === hi ? b : a) === 8
  ) {
    kind = 'gang';
  }
  const rank =
    kind === 'supreme'
      ? [4, 0]
      : kind === 'pair'
        ? [3, 15 - g]
        : kind === 'wang'
          ? [2, 1 - g]
          : kind === 'gang'
            ? [1, 1 - g]
            : [0, total * 16 + 15 - g];
  return {
    kind,
    points: total,
    group: g,
    multiplier:
      kind === 'supreme' ? 4 : kind === 'pair' ? 3 : kind === 'points' ? 1 : 2,
    rank,
  };
};
export function evaluatePaiGow(hand) {
  const v = value(hand);
  const label = {
    supreme: '至尊',
    pair: '对子',
    wang: v.group === 0 ? '天王' : '地王',
    gang: v.group === 0 ? '天杠' : '地杠',
    points: v.points + ' 点',
  }[v.kind];
  return { ...v, label };
}

export const { Game, bot, view } = bankerGame({
  name: 'paigow',
  size: 32,
  width: 2,
  card: (id) => ({ id, pips: PIPS[id] }),
  evaluate: evaluatePaiGow,
  beats: (a, b) =>
    !(a.kind === 'points' && a.points === 0) &&
    (a.rank[0] > b.rank[0] ||
      (a.rank[0] === b.rank[0] && a.rank[1] > b.rank[1])),
  rules: [
    '32 张骨牌，每人两张。至尊 4 倍 > 对子 3 倍 > 天王、地王 2 倍 > 天杠、地杠 2 倍 > 普通点数 1 倍。',
    '丁三配二四为至尊，天或地配九为王、配八为杠。普通牌取总点数个位，同点比最大单牌。普通零点和完全相同均庄赢。',
  ],
});
