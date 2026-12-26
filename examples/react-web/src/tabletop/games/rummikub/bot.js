import { smartArrangePlay } from './rummikub';

function findRummikubStarterMelds(hand) {
  const melds = [];
  const used = new Set();

  // 1. 找同花顺子 (至少3张连续)
  for (const color of ['red', 'blue', 'black', 'orange']) {
    const tiles = hand
      .filter((t) => !t.joker && t.color === color && !used.has(t.id))
      .sort((a, b) => a.num - b.num);
    let run = [];
    for (const t of tiles) {
      if (!run.length) {
        run = [t];
      } else if (t.num === run[run.length - 1].num + 1) {
        run.push(t);
      } else if (t.num !== run[run.length - 1].num) {
        if (run.length >= 3) {
          melds.push(run);
          run.forEach((x) => used.add(x.id));
        }
        run = [t];
      }
    }
    if (run.length >= 3) {
      melds.push(run);
      run.forEach((x) => used.add(x.id));
    }
  }

  // 2. 找同数字群组 (至少3张不同色)
  for (let num = 1; num <= 13; num++) {
    const group = [];
    const seenColor = new Set();
    for (const t of hand) {
      if (
        !t.joker &&
        t.num === num &&
        !used.has(t.id) &&
        !seenColor.has(t.color)
      ) {
        seenColor.add(t.color);
        group.push(t);
      }
    }
    if (group.length >= 3) {
      melds.push(group);
      group.forEach((x) => used.add(x.id));
    }
  }
  return { melds, used };
}

export function chooseRummikubMove(G, pid) {
  const me = G.players[Number(pid)];
  if (!me || !me.hand.length) return null;
  const arranged = smartArrangePlay(me.hand, G.table, me.brokenIce);
  if (arranged.playedCount > 0) {
    return {
      playerID: pid,
      name: 'commitPlay',
      args: [arranged.nextTable, arranged.remainingHand.map((tile) => tile.id)],
    };
  }
  const { melds, used } = findRummikubStarterMelds(me.hand);
  const totalScore = melds.reduce(
    (s, g) => s + g.reduce((sum, tile) => sum + tile.num, 0),
    0,
  );
  if (melds.length > 0 && (me.brokenIce || totalScore >= 30)) {
    const nextTable = [...G.table, ...melds];
    const nextHandIds = me.hand.filter((t) => !used.has(t.id)).map((t) => t.id);
    return {
      playerID: pid,
      name: 'commitPlay',
      args: [nextTable, nextHandIds],
    };
  }
  return { playerID: pid, name: 'drawTile', args: [] };
}
