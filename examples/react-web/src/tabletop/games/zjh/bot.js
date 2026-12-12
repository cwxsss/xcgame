import { evaluateZjh } from './zjh';
export function chooseZjhMove(G, id) {
  const p = G.players[id];
  const move = (...args) => ({ playerID: String(id), name: 'act', args });
  if (G.settings?.difficulty === 'easy') return move(p.seen ? 'call' : 'see');
  if (G.settings?.difficulty === 'hard') {
    if (!p.seen) return move('see');
    const strength = evaluateZjh(p.cards).score;
    if (strength[0] === 1 && strength[1] < 12 && G.level >= 20)
      return move('fold');
    if (G.round >= 2 && strength[0] >= 2) {
      const target = G.players
        .filter((q) => q.id !== id && !q.folded)
        .sort(
          (a, b) => Number(a.seen) - Number(b.seen) || b.totalBet - a.totalBet,
        )[0];
      if (target) return move('compare', target.id);
    }
    return move(strength[0] >= 3 && G.level < 100 ? 'raise' : 'call');
  }
  if (!p.seen)
    return move(G.round === 1 && Math.random() < 0.45 ? 'call' : 'see');
  const value = evaluateZjh(p.cards);
  if (G.round > 1 && Math.random() < 0.6)
    return move('compare', G.players.find((q) => q.id !== id && !q.folded).id);
  if (value.score[0] >= 2 && G.level < 100) return move('raise');
  return move(G.level > 40 && value.score[1] < 12 ? 'fold' : 'call');
}
