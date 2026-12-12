export function chooseNiuNiuMove(G) {
  const bots = G.bots ?? [];
  if (G.stage === 'rob') {
    for (const pid of bots) {
      const p = G.players[Number(pid)];
      if (p && p.robMult == null) {
        const maxRob = G.rules?.maxRob ?? 3;
        const isBlind = (G.rules?.dealMode ?? 'four') === 'five_blind';
        const high = p.hand.slice(0, 4).filter((c) => c.rank >= 10).length;
        const rawMult = isBlind
          ? Math.random() < 0.45
            ? 1
            : 0
          : high >= 3
            ? 2
            : high >= 2
              ? 1
              : 0;
        const mult = Math.min(maxRob, rawMult);
        return { playerID: pid, name: 'chooseRob', args: [mult] };
      }
    }
  } else if (G.stage === 'bet') {
    for (const pid of bots) {
      if (pid === G.banker) continue;
      const p = G.players[Number(pid)];
      if (p && p.betMult == null) {
        const high = p.hand.slice(0, 4).filter((c) => c.rank >= 10).length;
        return { playerID: pid, name: 'chooseBet', args: [high >= 2 ? 2 : 1] };
      }
    }
  } else if (G.stage === 'show') {
    for (const pid of bots) {
      const p = G.players[Number(pid)];
      if (p && !p.shown) {
        return { playerID: pid, name: 'showCards', args: [] };
      }
    }
  }
  return null;
}
