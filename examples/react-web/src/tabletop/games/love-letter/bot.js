export function chooseLoveLetterMove(G, pid) {
  const me = G.players[Number(pid)];
  if (!me || me.eliminated || !me.hand.length) return null;
  let cardIndex = 0;
  if (me.hand.length === 2) {
    if (me.hand[0] === 7 && (me.hand[1] === 5 || me.hand[1] === 6))
      cardIndex = 0;
    else if (me.hand[1] === 7 && (me.hand[0] === 5 || me.hand[0] === 6))
      cardIndex = 1;
    else cardIndex = me.hand[0] <= me.hand[1] ? 0 : 1;
  }
  const card = me.hand[cardIndex];
  const validTargets = G.players.filter((p) => {
    if (p.eliminated) return false;
    if (card === 5) return p.id === pid || !p.handmaid;
    return p.id !== pid && !p.handmaid;
  });
  const target =
    validTargets.find((p) => p.id !== pid) ?? validTargets[0] ?? me;
  const guess = 2 + Math.floor(Math.random() * 6);
  return {
    playerID: pid,
    name: 'playCard',
    args: [cardIndex, target.id, guess],
  };
}
