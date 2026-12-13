import {
  canBeatGuandan,
  classifyGuandanHand,
  findAllGuandanHints,
  findStraightFlushes,
  isWildCard,
  sortGuandanHand,
} from './guandan';

// 同等组数时优先同花顺，再保留天然炸弹和未使用的逢人配。
function bombs(cards, level) {
  const wilds = [];
  const ranks = new Map();
  for (const c of cards) {
    if (isWildCard(c, level)) {
      wilds.push(c);
      continue;
    }
    const key = c.rank >= 16 ? 16 : c.rank;
    if (!ranks.has(key)) ranks.set(key, []);
    ranks.get(key).push(c);
  }
  // 先保同点数较多的牌。每组基础分 1000，天然炸弹加 100，五炸另加 8。
  const groups = [...ranks.values()].sort((a, b) => b.length - a.length);
  const result = [];
  let score = 0;
  for (const group of groups) {
    const missing = Math.max(0, 4 - group.length);
    if (missing > wilds.length || (missing && group[0].rank >= 16)) continue;
    result.push([...group, ...wilds.splice(0, missing)].map((c) => c.id));
    score += 1000 + (missing ? -missing : 100) + (group.length === 5 ? 8 : 0);
  }
  return { groups: result, score };
}

// 只生成可以单独锁定的组合。A 在 A2345、AA2233、AAA222 中记为 1。
const runs = [];
for (const [type, copies, length] of [
  ['plate', 3, 2],
  ['tube', 2, 3],
  ['straight', 1, 5],
]) {
  for (let high = 14; high >= length; high--) {
    const ranks = Array.from({ length }, (_, i) =>
      high - i === 1 ? 14 : high - i,
    );
    runs.push({
      type,
      ranks: ranks.flatMap((rank) => Array(copies).fill(rank)),
    });
  }
}

function takePattern(pattern, buckets, wilds) {
  const used = new Map();
  const ids = [];
  let wildIndex = 0;
  for (const rank of pattern.ranks) {
    const index = used.get(rank) ?? 0;
    const card =
      buckets.get(rank)?.[index] ?? (rank <= 14 ? wilds[wildIndex++] : null);
    if (!card) return null;
    ids.push(card.id);
    used.set(rank, index + 1);
  }
  return ids;
}

// 常规提示未命中时，补查钢板、木板、低 A、王对带牌和逢人配，避免误判为只能过牌。
function responseHints(hand, prev, level) {
  const hints = findAllGuandanHints(hand, prev, level);
  // 有炸弹时也要先搜同牌型，例如钢板、三连对和百搭补成的对子。
  if (
    !prev ||
    prev.type === 'king_bomb' ||
    (prev.type === 'single' && hints.length)
  )
    return hints;
  if (
    hints.some(
      (ids) =>
        ids.length === prev.len &&
        classifyGuandanHand(
          hand.filter((card) => ids.includes(card.id)),
          level,
        )?.type === prev.type,
    )
  )
    return hints;
  const buckets = new Map();
  const wilds = [];
  for (const card of hand) {
    if (isWildCard(card, level)) wilds.push(card);
    else {
      if (!buckets.has(card.rank)) buckets.set(card.rank, []);
      buckets.get(card.rank).push(card);
    }
  }
  const patterns = runs.filter((p) => p.type === prev.type);
  for (const [rank, cards] of buckets) {
    if (rank > 14) continue;
    const count = cards.length + wilds.length;
    if (prev.type === 'pair' || prev.type === 'triple') {
      patterns.push({ ranks: Array(prev.len).fill(rank) });
    }
    if (prev.type === 'full_house' && count >= 3) {
      for (const pair of buckets.keys()) {
        if (pair !== rank)
          patterns.push({ ranks: [rank, rank, rank, pair, pair] });
      }
    }
  }
  for (const [rank, cards] of buckets) {
    if (!hints.length && rank <= 14 && cards.length + wilds.length >= 4) {
      patterns.push({ ranks: Array(cards.length + wilds.length).fill(rank) });
    }
  }
  for (const pattern of patterns) {
    const ids = takePattern(pattern, buckets, wilds);
    if (
      ids &&
      canBeatGuandan(
        hand.filter((c) => ids.includes(c.id)),
        prev,
        level,
      )
    ) {
      if (
        hints.some(
          (hint) =>
            hint.length === ids.length && hint.every((id) => ids.includes(id)),
        )
      )
        return hints;
      return [ids, ...hints];
    }
  }
  return hints;
}

export function guandanPlayOptions(hand, prev, level, lockedCols) {
  const protect =
    ['single', 'pair', 'triple'].includes(prev?.type) && lockedCols.length;
  const locked = new Set(protect ? lockedCols.flat() : []);
  const free = locked.size ? hand.filter((c) => !locked.has(c.id)) : hand;
  const hints = responseHints(free, prev, level);
  // 锁牌仅限制推荐。玩家仍可手动拆牌，提示也不能代替玩家过牌。
  const passOnly =
    Boolean(prev) &&
    !hints.length &&
    (!locked.size || !responseHints(hand, prev, level).length);
  return { hints, passOnly };
}

// 余牌按点数回溯。相同手数优先保留更多完整组合、减少孤张。
function ordinaryGroups(cards, level) {
  const memo = new Map();
  function solve(rest) {
    const key = rest.map((c) => c.id).join(',');
    if (memo.has(key)) return memo.get(key);
    const buckets = new Map();
    const wilds = [];
    for (const card of rest) {
      if (isWildCard(card, level)) wilds.push(card);
      else {
        if (!buckets.has(card.rank)) buckets.set(card.rank, []);
        buckets.get(card.rank).push(card);
      }
    }
    const singles = [...buckets.values()].filter(
      (group) => group.length === 1,
    ).length;
    let best = {
      cost: (buckets.size + Number(wilds.length > 0)) * 100 + singles,
      groups: [],
    };
    if (rest.length >= 5) {
      const patterns = [...runs];
      for (const [three, threeCards] of buckets) {
        if (three > 14 || threeCards.length + wilds.length < 3) continue;
        for (const [pair, pairCards] of buckets) {
          if (pair === three || pairCards.length + wilds.length < 2) continue;
          patterns.push({
            type: 'full_house',
            ranks: [three, three, three, pair, pair],
          });
        }
      }
      for (const pattern of patterns) {
        const ids = takePattern(pattern, buckets, wilds);
        if (!ids) continue;
        const next = solve(rest.filter((c) => !ids.includes(c.id)));
        const cost =
          next.cost +
          100 -
          pattern.ranks.length * 2 +
          (pattern.type === 'straight' ? 1 : 0);
        if (cost < best.cost) best = { cost, groups: [ids, ...next.groups] };
      }
    }
    memo.set(key, best);
    return best;
  }
  return solve(cards).groups;
}

const priorities = [
  'king_bomb',
  'large_bomb',
  'straight_flush',
  'five_bomb',
  'bomb',
  'plate',
  'tube',
  'full_house',
  'straight',
];

function orderGroups(groups, hand, level) {
  const byId = new Map(hand.map((c) => [c.id, c]));
  return groups
    .map((ids) => {
      const play = classifyGuandanHand(
        ids.map((id) => byId.get(id)),
        level,
      );
      const category =
        play.type === 'bomb' && ids.length >= 6
          ? 'large_bomb'
          : play.type === 'bomb' && ids.length === 5
            ? 'five_bomb'
            : play.type;
      return {
        ids,
        priority: priorities.indexOf(category),
        rank: play.mainRank,
      };
    })
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        b.ids.length - a.ids.length ||
        b.rank - a.rank,
    )
    .map((group) => group.ids);
}

// 多组可能共用同一张牌。每取一组就从剩余手牌重新找，兼容双副牌。
export function arrangeGuandan(hand, level) {
  const memo = new Map();
  function solve(cards) {
    const key = cards.map((c) => c.id).join(',');
    if (memo.has(key)) return memo.get(key);
    let best = bombs(cards, level);
    for (const ids of findStraightFlushes(cards, level)) {
      const remaining = cards.filter((c) => !ids.includes(c.id));
      const rest = solve(remaining);
      const picked = cards.filter((c) => ids.includes(c.id));
      const wild = picked.filter((c) => isWildCard(c, level));
      // 同花顺比天然四炸高 8 分，消耗每张百搭扣 1 分。
      const score = rest.score + 1108 - wild.length;
      if (score <= best.score) continue;
      const natural = picked.filter((c) => !isWildCard(c, level));
      // A 可作 1 或 14，按实际顺序把逢人配放入缺口。
      for (let high = 14; high >= 5; high--) {
        const sequence = Array.from({ length: 5 }, (_, i) =>
          high - i === 1 ? 14 : high - i,
        );
        if (!natural.every((c) => sequence.includes(c.rank))) continue;
        const ordered = sequence.map(
          (rank) => (natural.find((c) => c.rank === rank) ?? wild.shift()).id,
        );
        best = { groups: [ordered, ...rest.groups], score };
        break;
      }
    }
    memo.set(key, best);
    return best;
  }
  const ordered = sortGuandanHand(hand, level);
  // 六炸及以上能压同花顺，先保留，避免被多个顺子拆散。
  const protectedBombs = bombs(ordered, level).groups.filter(
    (ids) => ids.length >= 6,
  );
  const reserved = new Set(protectedBombs.flat());
  const strong = solve(ordered.filter((c) => !reserved.has(c.id))).groups;
  const locked = new Set([...reserved, ...strong.flat()]);
  const ordinary = ordinaryGroups(
    ordered.filter((c) => !locked.has(c.id)),
    level,
  );
  return orderGroups([...protectedBombs, ...strong, ...ordinary], hand, level);
}
