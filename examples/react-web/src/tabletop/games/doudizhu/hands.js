// 每种牌型只描述一次。裁判匹配整手，提示和电脑从手牌中取出同一组牌型。
const shapes = [];
function add(type, copies, run = 1, wings = 0, width = 1) {
  const len = copies * run + wings * width;
  if (len > 20) return;
  const limit = type === 'single' ? 17 : run > 1 ? 15 - run : 15;
  for (let rank = 3; rank <= limit; rank++) {
    shapes.push({ type, copies, run, wings, width, rank, len });
  }
}
add('single', 1);
add('pair', 2);
add('triple', 3);
add('triple_1', 3, 1, 1);
add('triple_2', 3, 1, 1, 2);
add('four_2_single', 4, 1, 2);
add('four_2_pair', 4, 1, 2, 2);
for (let run = 2; run <= 12; run++) {
  if (run >= 5) add('straight', 1, run);
  if (run >= 3) add('double_straight', 2, run);
  add('airplane', 3, run);
  add('airplane_1', 3, run, run);
  add('airplane_2', 3, run, run, 2);
}
add('bomb', 4);
shapes.push({ type: 'rocket', copies: 1, run: 2, rank: 16, len: 2 });
const byLength = Array.from({ length: 21 }, (_, n) =>
  shapes.filter(({ len }) => len === n),
);

const bombOrder = { soft: 1, hard: 2, pure: 3 };
function beats(next, prev) {
  if (!prev) return true;
  if (prev.type === 'rocket') return false;
  if (next.type === 'rocket') return true;
  if (next.type === 'bomb') {
    if (prev.type !== 'bomb') return true;
    const diff =
      bombOrder[next.bombKind ?? 'hard'] - bombOrder[prev.bombKind ?? 'hard'];
    if (diff) return diff > 0;
  }
  return (
    next.type === prev.type && next.len === prev.len && next.rank > prev.rank
  );
}

function groupCards(cards, wildRank) {
  const byRank = Array.from({ length: 18 }, () => []);
  for (const card of cards) byRank[card.rank].push(card.id);
  const wild = byRank[wildRank] ?? [];
  if (wild.length > 0) byRank[wildRank] = [];
  for (const ids of byRank) ids.sort((a, b) => a - b);
  wild.sort((a, b) => a - b);
  return { byRank, wild, wildRank, size: cards.length };
}

// 单翅可带对子，双翅必须是不同点数的对子。主牌剩下的第四张不能当翅膀。
// 普通提示取一个尽量不拆牌的带法。穷举时遍历所有不同点数的带法。
function attachments(group, shape, wildLeft, exhaustive) {
  const { byRank, wildRank } = group;
  const { rank, run, wings, width } = shape;
  const ranks = [];
  for (let r = 3; r <= (width === 2 ? 15 : 17); r++) {
    if (r >= rank && r < rank + run) continue;
    if (byRank[r].length > 0 || (wildLeft && r <= 15)) ranks.push(r);
  }
  function cost(r) {
    const n = byRank[r].length;
    if (!n) return r === wildRank ? 6 : 7;
    if (n < width) return 5;
    return n - width;
  }
  ranks.sort((a, b) => cost(a) - cost(b) || a - b);
  const results = [];
  function pick(start, left, wild, ids, as) {
    if (!left) {
      results.push({ ids, as });
      return;
    }
    for (let i = start; i < ranks.length; i++) {
      const r = ranks[i];
      const bucket = byRank[r];
      const max = width === 2 ? 1 : Math.min(left, r > 15 ? 1 : 4);
      for (let n = max; n >= 1; n--) {
        const count = n * width;
        const missing = Math.max(0, count - bucket.length);
        if (missing > wild || (missing && r > 15)) continue;
        // 单张带牌优先用原牌，避免把可用的散牌替换为癞子。
        if (width === 1 && missing && bucket.length > 0) continue;
        pick(
          i + 1,
          left - n,
          wild - missing,
          [...ids, ...bucket.slice(0, count)],
          [...as, ...Array.from({ length: missing }, () => r)],
        );
        if (results.length > 0 && !exhaustive) return;
      }
    }
  }
  pick(0, wings, wildLeft, [], []);
  return results;
}

function candidates(group, prev, exact, exhaustive = false) {
  const { byRank, wild, wildRank, size } = group;
  const out = [];
  if (prev?.type === 'rocket') return out;
  nextShape: for (const shape of exact ? byLength[size] : shapes) {
    const { type, copies, run, rank, len, wings } = shape;
    if (len > size) continue;
    if (prev && type !== 'rocket' && type !== 'bomb' && !beats(shape, prev))
      continue;
    // 单独打出的全癞子按自身点数算，不允许变成大小王。
    if (run === 1 && byRank[rank].length === 0 && rank !== wildRank) continue;
    const ids = [];
    const as = [];
    for (let r = rank; r < rank + run; r++) {
      const bucket = byRank[r];
      const need = copies - bucket.length;
      if (need > 0 && (r > 15 || need + as.length > wild.length))
        continue nextShape;
      ids.push(...bucket.slice(0, copies));
      for (let i = 0; i < need; i++) as.push(r);
    }
    const pattern = { type, rank: type === 'rocket' ? 17 : rank, len };
    if (type.startsWith('airplane')) pattern.wing = wings;
    if (type === 'bomb' && wildRank != null) {
      pattern.bombKind =
        as.length === 4 ? 'pure' : as.length > 0 ? 'soft' : 'hard';
    }
    if (!beats(pattern, prev)) continue;
    // 两张癞子可令三带一的主牌和带牌互换，跟牌时保留不同主值的选择。
    const ambiguous = !exact && prev && wings === 1 && as.length >= 2;
    const tails = wings
      ? attachments(
          group,
          shape,
          wild.length - as.length,
          exhaustive || ambiguous,
        )
      : [{ ids: [], as: [] }];
    for (const tail of tails) {
      const wildAs = [...as, ...tail.as];
      // 四张纯癞始终是炸弹，不能为了跟三带一而降格。
      if (wings && wildAs.length === len) continue;
      const play = wildAs.length > 0 ? { ...pattern, wildAs } : pattern;
      out.push({
        ids: [...ids, ...tail.ids, ...wild.slice(0, wildAs.length)],
        play,
      });
    }
  }
  return out;
}

// 同一组牌能有多种解释。跟牌先按目标牌型，首出优先炸弹，再尽量保留原点数。
export function classifyDdzHand(cards, wildRank = null, prevPlay = null) {
  if (!Array.isArray(cards) || cards.length === 0 || cards.length > 20)
    return null;
  const group = groupCards(cards, wildRank);
  const matches = candidates(group, prevPlay, true);
  function priority({ play }) {
    const changes = play.wildAs?.filter((r) => r !== wildRank).length ?? 0;
    if (play.type === 'bomb')
      return prevPlay && prevPlay.type !== 'bomb' ? -1000 : 1000;
    return (play.type === 'airplane' ? 100 : 0) - changes * 20 + play.rank;
  }
  matches.sort((a, b) => priority(b) - priority(a));
  return matches[0]?.play ?? null;
}

export function canBeatDdz(cards, prevPlay, wildRank = null) {
  return classifyDdzHand(cards, wildRank, prevPlay) !== null;
}

export function findAllDdzHints(
  hand,
  prevPlay,
  wildRank = null,
  exhaustive = false,
) {
  if (hand.length === 0) return [];
  const group = groupCards(hand, wildRank);
  const matches = candidates(
    group,
    prevPlay,
    false,
    exhaustive && wildRank == null,
  );
  const seen = new Set();
  const unique = [];
  for (const match of matches) {
    const key = match.ids.sort((a, b) => a - b).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    // 癞子实际解释以服务端最终判型为准，例如三带一也可能是软炸。
    if (match.play.wildAs) {
      match.play = classifyDdzHand(
        hand.filter((c) => match.ids.includes(c.id)),
        wildRank,
        prevPlay,
      );
    }
    unique.push(match);
  }
  function cost({ play }) {
    // 跟单张时优先使用真正的散牌，避免为了打出一张牌拆开对子或三张。
    // 炸弹仍保留为后续提示，只有没有普通单张时才会轮到它。
    if (prevPlay?.type === 'single' && play.type === 'single') {
      const count =
        play.rank === wildRank
          ? group.wild.length
          : group.byRank[play.rank].length;
      const rocket =
        play.rank >= 16 && group.byRank[16].length && group.byRank[17].length;
      return -1000 + (rocket ? 5 : count) * 30 + play.rank;
    }
    if (play.len === hand.length) return -1000;
    if (play.type === 'rocket') return 500;
    if (play.type === 'bomb')
      return 100 + bombOrder[play.bombKind ?? 'hard'] * 20 + play.rank;
    return play.rank - play.len * 20;
  }
  unique.sort((a, b) => cost(a) - cost(b));
  return unique.map(({ ids }) => ids);
}

export function findDdzHint(hand, prevPlay, wildRank = null) {
  return findAllDdzHints(hand, prevPlay, wildRank)[0] ?? null;
}

export function smartPickDdzFromSelection(
  cards,
  prevPlay = null,
  wildRank = null,
) {
  if (
    !Array.isArray(cards) ||
    cards.length < 3 ||
    canBeatDdz(cards, prevPlay, wildRank)
  ) {
    return null;
  }
  const hints = findAllDdzHints(cards, prevPlay, wildRank);
  if (prevPlay) return hints[0] ?? null;
  return (
    hints.find((ids) => ids.length >= 3) ??
    hints.find(
      (ids) =>
        ids.length === 2 &&
        cards.filter((c) => ids.includes(c.id)).every((c) => c.rank >= 16),
    ) ??
    null
  );
}
