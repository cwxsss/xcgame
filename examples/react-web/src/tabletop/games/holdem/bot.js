export function chooseHoldemMove(G, pid) {
  if (!G.bots?.includes(String(pid))) return null;
  const current = G;
  const player = current.players[pid];
  const due = current.currentBet - player.roundBet;
  const strong =
    player.cards[0].rank === player.cards[1].rank ||
    player.cards.every((c) => c.rank >= 11);
  let args = [due ? 'call' : 'check'];
  if (!strong && due > 100 && Math.random() < 0.62) args = ['fold'];
  if (
    strong &&
    !player.acted &&
    current.currentBet <= 20 &&
    player.chips >= due + current.minRaise &&
    current.players.some((q) => q.id !== pid && !q.folded && !q.allIn)
  )
    args = ['raise', current.currentBet + current.minRaise];
  return { playerID: String(pid), name: 'act', args };
}
