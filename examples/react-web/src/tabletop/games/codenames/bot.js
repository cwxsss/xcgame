export function chooseCodenamesMove(G) {
  if (G.winnerTeam) return null;
  const bots = G.bots ?? [];
  const team = G.turnTeam;
  if (G.stage === 'clue') {
    const spyId = G.spymasters?.[team];
    if (!bots.includes(spyId)) return null;
    const targetCard = G.cards.find((c) => !c.revealed && c.role === team);
    const clueWord = targetCard ? `${targetCard.word[0]}系` : '联合';
    return { playerID: spyId, name: 'giveClue', args: [clueWord, 1] };
  }
  if (G.stage === 'guess') {
    const operative = Object.keys(G.teams ?? {}).find(
      (id) =>
        G.teams[id] === team &&
        G.spymasters?.[team] !== id &&
        bots.includes(id),
    );
    if (!operative) return null;
    const unrevealed = G.cards
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) => !c.revealed);
    const friendly = unrevealed.find(({ c }) => c.role === team);
    const pick = friendly ?? unrevealed[0];
    if (!pick) return { playerID: operative, name: 'endGuess', args: [] };
    return { playerID: operative, name: 'guessCard', args: [pick.idx] };
  }
  return null;
}
