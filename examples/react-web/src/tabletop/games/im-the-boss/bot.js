export function chooseImTheBossMove(G) {
  const bots = G.bots ?? [];
  if (G.proposal) {
    for (const pid of Object.keys(G.proposal.sharesMap)) {
      if (bots.includes(pid) && !G.proposal.acceptedBy.includes(pid)) {
        return { playerID: pid, name: 'respondProposal', args: [true] };
      }
    }
    return null;
  }
  if (bots.includes(G.bossId)) {
    const deal = G.deals?.[G.currentDealIdx];
    if (!deal) return null;
    const sharesMap = {};
    const n = G.players.length;
    for (let i = 0; i < deal.shares; i++) {
      const targetId = String((Number(G.bossId) + i) % n);
      sharesMap[targetId] = (sharesMap[targetId] ?? 0) + 1;
    }
    return { playerID: G.bossId, name: 'proposeDeal', args: [sharesMap] };
  }
  return null;
}
