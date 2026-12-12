import { findDdzHint } from './doudizhu';

export function chooseDoudizhuMove(G, pid) {
  const me = G.players[Number(pid)];
  if (!me) return null;
  if (G.stage === 'bid') {
    const highCards = me.hand.filter((c) => c.rank >= 15).length;
    let bid = 0;
    if (highCards >= 3 && G.highestBid < 3) bid = 3;
    else if (highCards >= 2 && G.highestBid < 2) bid = 2;
    else if (highCards >= 1 && G.highestBid < 1) bid = 1;
    return { playerID: pid, name: 'bidScore', args: [bid] };
  }
  if (G.stage === 'double') {
    if (me.doubleChoice == null) {
      return { playerID: pid, name: 'chooseDouble', args: [1] };
    }
    return null;
  }
  const activePrev = G.lastPlayer === pid ? null : G.lastPlay;
  const hint = findDdzHint(me.hand, activePrev);
  if (hint) {
    return { playerID: pid, name: 'playCards', args: [hint] };
  }
  return { playerID: pid, name: 'passTurn', args: [] };
}
