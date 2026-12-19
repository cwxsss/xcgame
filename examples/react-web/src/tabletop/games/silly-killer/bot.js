// The room scheduler calls this between moves, including after a reconnect.
// Leave time to look at a card before two computer partners start shooting.
export function sillyKillerDelay(G) {
  if (!G.started) return 0;
  if (G.voters.length) return 650;
  if (!G.secret.signal || G.secret.cueSent) return 1400;
  return G.shots.length ? 3500 : 7000;
}

export function nextSillyKillerBot(G) {
  const { bots, secret, voters } = G;
  if (!G.started || G.result || !bots?.length) return null;
  if (voters.length) {
    return (
      voters.find(
        (id) => bots.includes(id) && !Object.hasOwn(secret.votes, id),
      ) ?? null
    );
  }
  const { boss, killer, signal, cueSent } = secret;
  if (!signal) return bots.includes(boss) ? boss : null;
  if (!bots.includes(killer) || (!bots.includes(boss) && !cueSent)) return null;
  return killer;
}

export function chooseSillyKillerMove(G, random = Math.random) {
  const playerID = nextSillyKillerBot(G);
  if (playerID === null) return null;
  const pick = (items) => items[Math.floor(random() * items.length)];
  if (G.voters.length) {
    // Vote solely from the public shortlist, without consulting identities.
    const target = pick(G.candidates.filter((id) => id !== playerID));
    return { playerID, name: 'vote', args: [target, G.tallies.length] };
  }

  const { boss, choices, signal, targets } = G.secret;
  if (!signal) {
    return {
      playerID,
      name: 'chooseSignal',
      args: [Math.floor(random() * choices.length)],
    };
  }

  // A human's explicit cue is unambiguous. Two bots can misread a gesture
  // and guess another live seat instead.
  const guess = G.bots.includes(boss) && random() < 0.2;
  const target = guess
    ? pick(G.seats.filter((id) => id !== playerID && !G.out.includes(id)))
    : targets[G.out.length];
  return { playerID, name: 'callTarget', args: [target] };
}
