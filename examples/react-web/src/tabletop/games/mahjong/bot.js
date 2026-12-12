import { evaluateMahjongWin } from './mahjong';

export function chooseMahjongMove(G, ctx) {
  const bots = G.bots ?? [];
  if (G.draw || G.winners) return null;
  if (G.stage === 'claim') {
    for (const pid of bots) {
      const opts = G.claimOptions?.[pid];
      if (!opts || opts.length === 0) continue;
      if (opts.includes('hu'))
        return { playerID: pid, name: 'respondClaim', args: ['hu'] };
      if (opts.includes('gang'))
        return { playerID: pid, name: 'respondClaim', args: ['gang'] };
      if (opts.includes('peng'))
        return { playerID: pid, name: 'respondClaim', args: ['peng'] };
      return { playerID: pid, name: 'respondClaim', args: ['pass'] };
    }
    return null;
  }
  const pid = String(ctx.currentPlayer);
  if (!bots.includes(pid)) return null;
  const p = G.players[Number(pid)];
  if (!p || !p.hand.length) return null;
  if (evaluateMahjongWin(p.hand, null, p.melds, true)) {
    return { playerID: pid, name: 'declareSelfWin', args: [] };
  }
  // 优先打出孤张字牌或边张
  const counts = new Map();
  for (const t of p.hand) counts.set(t.code, (counts.get(t.code) ?? 0) + 1);
  const isolated =
    p.hand.find((t) => t.suit === 'z' && counts.get(t.code) === 1) ??
    p.hand.find((t) => counts.get(t.code) === 1) ??
    p.hand[p.hand.length - 1];
  return { playerID: pid, name: 'discardTile', args: [isolated.id] };
}
