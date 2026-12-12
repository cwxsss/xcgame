import { findGuandanHint } from './guandan';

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
  const hint = findGuandanHint(me.hand, activePrev, G.levelRank);
  if (hint) {
    return { playerID: pid, name: 'playCards', args: [hint] };
  }
  return { playerID: pid, name: 'passTurn', args: [] };
}
