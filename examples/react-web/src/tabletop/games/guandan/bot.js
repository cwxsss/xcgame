import { arrangeGuandan, guandanPlayOptions } from './arrange';
import { canBeatGuandan, classifyGuandanHand, isWildCard } from './guandan';

// 只用自己的牌和其他座位公开的余牌数。先保理好的组合，再比较牌力。
function chooseCards(G, pid, hand, prev) {
  const level = G.levelRank;
  if (hand.length <= 10 && canBeatGuandan(hand, prev, level))
    return hand.map((c) => c.id);
  const teammate = String((Number(pid) + 2) % 4);
  if (prev && G.lastPlayer === teammate) return null;
  const threats = G.players
    .filter((p, i) => i % 2 !== Number(pid) % 2)
    .map((p) => p.handCount ?? p.hand?.length)
    .filter((n) => n > 0 && n <= 2);
  const groups = arrangeGuandan(hand, level);
  const reserved = new Set(groups.flat());
  const loose = hand.filter((c) => !reserved.has(c.id));
  const byId = new Map(hand.map((c) => [c.id, c]));
  const choices = [
    ...groups,
    ...guandanPlayOptions(loose, prev, level, []).hints,
  ];
  if (prev) choices.push(...guandanPlayOptions(hand, prev, level, []).hints);
  let best = null;
  let bestCost = Infinity;
  for (const ids of choices) {
    const cards = ids.map((id) => byId.get(id));
    if (!canBeatGuandan(cards, prev, level)) continue;
    const play = classifyGuandanHand(cards, level);
    const bomb = play.power > 1;
    const split = groups.some(
      (group) =>
        group.some((id) => ids.includes(id)) &&
        !group.every((id) => ids.includes(id)),
    );
    const spare = hand.filter((c) => !ids.includes(c.id));
    const breaksSet = cards.some((card) =>
      spare.some((c) => c.rank === card.rank),
    );
    const block = threats.includes(ids.length);
    if (prev && !threats.length && (split || bomb) && spare.length > 2)
      continue;
    let cost = (split ? 100 : 0) + (bomb ? 50 + play.power : 0);
    if (breaksSet && ids.length <= 2) cost += block ? 3 : 30;
    if (!prev) cost -= ids.length * 5;
    cost += block ? 40 - play.mainRank : play.mainRank;
    cost += cards.filter((c) => isWildCard(c, level)).length * 3;
    if (cost < bestCost) {
      best = ids;
      bestCost = cost;
    }
  }
  return best;
}

export function chooseGuandanMove(G, pid) {
  if (G.roundWinners) return null;
  const me = G.players[Number(pid)];
  if (!me || !me.hand.length) return null;
  if (G.stage === 'double') {
    if (me.doubleChoice == null) {
      return { playerID: pid, name: 'chooseDouble', args: [1] };
    }
    return null;
  }
  const activePrev = G.lastPlayer === pid ? null : G.lastPlay;
  const hint = chooseCards(G, pid, me.hand, activePrev);
  if (hint) {
    return { playerID: pid, name: 'playCards', args: [hint] };
  }
  return { playerID: pid, name: 'passTurn', args: [] };
}
