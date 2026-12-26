import { classifyDdzHand, findAllDdzHints } from './hands';

function countRanks(hand) {
  const counts = new Uint8Array(18);
  for (const card of hand) counts[card.rank]++;
  return counts;
}

// 粗估余牌手数。先保留炸弹，再按飞机、连对、顺子拆牌，三张可带散牌。
// 仅用于排序，合法性由 hands 模块统一判断，不递归枚举每一手的后续走法。
function estimateTurns(counts) {
  const rest = new Uint8Array(counts);
  let turns = 0;
  let wings = 0;
  if (rest[16] && rest[17]) {
    rest[16] = rest[17] = 0;
    turns++;
  }
  for (let r = 3; r <= 15; r++) {
    if (rest[r] === 4) {
      rest[r] = 0;
      turns++;
    }
  }
  for (const [size, min] of [
    [3, 2],
    [2, 3],
    [1, 5],
  ]) {
    for (let start = 3; start <= 14; start++) {
      let end = start;
      while (end <= 14 && rest[end] >= size) end++;
      if (end - start >= min) {
        for (let r = start; r < end; r++) rest[r] -= size;
        if (size === 3) wings += end - start;
        turns++;
      }
      start = end;
    }
  }
  let loose = 0;
  for (const n of rest) {
    if (n === 3) {
      turns++;
      wings++;
    } else if (n) loose++;
  }
  return turns + Math.max(0, loose - wings);
}

function handStrength(hand, wildRank) {
  const n = countRanks(hand);
  const controls = 4 * n[17] + 3 * n[16] + 2 * n[15] + n[14] * 0.75;
  const bombs = n.filter((count) => count === 4).length + n[16] * n[17];
  const wilds = wildRank && wildRank < 15 ? n[wildRank] : 0;
  return controls + 5 * bombs + 2 * wilds + (8 - estimateTurns(n)) * 0.75;
}

function chooseLandlordBid(G, hand) {
  const strength = handStrength(hand, G.wildRank);
  if (G.caller == null) return strength >= 5 ? 'call' : 'pass';
  // 每抢一次都会翻倍。已有对手抢过时，提高继续争抢的牌力门槛。
  const robs = G.bids.filter((bid) => bid.action === 'rob').length;
  return strength >= 8 + robs * 2 ? 'rob' : 'decline';
}

export function chooseDdzDouble(G, pid) {
  // 地主比农民多三张底牌，且要独自对抗两家。
  const score =
    handStrength(G.players[pid].hand, G.wildRank) -
    (pid === G.landlord ? 2 : 0);
  return score >= 16 ? 4 : score >= 10 ? 2 : 1;
}

// 只用已出牌和自己的手牌推算外面最大的单张或对子，不猜具体座位。
function maxUnseenRank(G, counts, size) {
  const seen = countRanks(G.playedCards ?? []);
  const outside = (r) => (r >= 16 ? 1 : 4) - counts[r] - seen[r];
  const wilds = G.wildRank ? outside(G.wildRank) : 0;
  for (let r = size === 1 ? 17 : 15; r >= 3; r--) {
    const n = outside(r);
    if (n >= size || (size === 2 && n > 0 && wilds && r !== G.wildRank))
      return r;
  }
  return 0;
}

function choosePlay(G, pid, prev, hints) {
  const hand = G.players[pid].hand;
  const finish = hints.find((ids) => ids.length === hand.length);
  if (finish || hints.length === 0) return finish;

  if (G.settings?.difficulty === 'easy') return hints[0];
  const next = String((Number(pid) + 1) % 3);
  const ally = (id) => pid !== G.landlord && id !== G.landlord;
  // 服务端保留完整手牌，客户端视图只公开其他座位的 handCount。
  const remaining = (p) => p.handCount ?? p.hand.length;
  const nextCount = remaining(G.players[next]);
  const threats = G.players
    .filter((p) => p.id !== pid && !ally(p.id))
    .map((p) => remaining(p));
  const urgent = threats.some((count) => count <= 2);
  const feed = ally(next) && nextCount <= 2;
  const counts = countRanks(hand);
  // 下家有机会接完时，给队友让牌，替队友挡地主。地主已过牌时不压队友。
  if (prev) {
    const canFinish =
      nextCount <= 2 &&
      prev.len === nextCount &&
      prev.rank < maxUnseenRank(G, counts, nextCount);
    if (ally(G.lastPlayer) && (ally(next) || !canFinish)) return null;
    if (feed && canFinish) return null;
  }

  const byId = new Map(hand.map((card) => [card.id, card]));
  let best;
  let bestCost = Infinity;
  for (const ids of hints) {
    const cards = ids.map((id) => byId.get(id));
    const play = classifyDdzHand(cards, G.wildRank, prev);
    if (!play) continue;
    const bomb = play.type === 'bomb' || play.type === 'rocket';
    const left = new Uint8Array(counts);
    for (const card of cards) left[card.rank]--;
    const turns = estimateTurns(left);
    let split = 0;
    const breaksRocket = counts[16] && counts[17] && !(left[16] && left[17]);
    for (let r = 3; r <= 15; r++) {
      if (counts[r] === 4 && !left[r] && !bomb && turns > 1) split += 40;
      if (!left[r] || left[r] === counts[r]) continue;
      split += counts[r] === 4 ? 120 : counts[r] === 3 ? 10 : 5;
    }
    if (breaksRocket && play.type !== 'rocket') split += 120;
    // 非残局不为取得一次普通牌权消耗或拆开炸弹。
    if (prev && !urgent && turns > 1 && (bomb || split >= 120)) continue;
    let cost = 18 * turns + split + play.rank - ids.length;
    // 非拦截、送牌场景，单出拆对或拆三张要付出额外一手的代价。
    if (play.type === 'single' && !urgent && !feed && counts[cards[0].rank] > 1)
      cost += 24;
    if (G.wildRank) cost += 4 * (counts[G.wildRank] - left[G.wildRank]);
    if (bomb) cost += turns === 1 ? -25 : 40;
    if (!prev && feed && ids.length === nextCount && !bomb) {
      cost -= 80 - play.rank * 2;
    } else if (!bomb && ids.length <= 2 && threats.includes(ids.length)) {
      // 报单不喂小单，报双不喂小对。无法换牌型时优先顶大牌。
      cost += 12 * (17 - play.rank) + 20;
    }
    if (G.settings?.difficulty === 'hard' && !bomb && !feed && !urgent) {
      // 保留收尾牌型和抢回出牌权的高牌，仅评估自己的余牌。
      const rest = hand.filter((c) => !ids.includes(c.id));
      if (rest.length <= 10 && classifyDdzHand(rest, G.wildRank, null))
        cost -= 45;
      else if (play.rank >= 15) cost += 9;
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = ids;
    }
  }
  return best;
}

export function chooseDoudizhuMove(G, pid, hints) {
  const me = G.players[pid];
  if (!me?.hand.length || G.winners) return null;
  if (G.stage === 'bid') {
    return {
      playerID: pid,
      name: 'bidLandlord',
      args: [chooseLandlordBid(G, me.hand)],
    };
  }
  if (G.stage === 'double') {
    if (me.doubleChoice != null) return null;
    return {
      playerID: pid,
      name: 'chooseDouble',
      args: [chooseDdzDouble(G, pid)],
    };
  }
  const prev = G.lastPlayer === pid ? null : G.lastPlay;
  const moves = hints ?? findAllDdzHints(me.hand, prev, G.wildRank);
  const ids = choosePlay(G, pid, prev, moves);
  if (ids) return { playerID: pid, name: 'playCards', args: [ids] };
  return prev ? { playerID: pid, name: 'passTurn', args: [] } : null;
}
