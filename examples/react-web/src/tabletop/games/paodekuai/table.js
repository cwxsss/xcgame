import {
  classifyPaodekuai,
  createPaodekuaiDeck,
  paodekuaiHints,
  playerCanPlay,
} from './paodekuai';

const deck = createPaodekuaiDeck();
export const counterRanks = [...new Set(deck.map((c) => c.rank))]
  .reverse()
  .map((rank) => {
    const cards = deck.filter((c) => c.rank === rank);
    return { rank, label: cards[0].label, total: cards.length };
  });

function pattern(shape) {
  const type =
    {
      pairs: 'double_straight',
      plane: 'airplane',
      triple: ['triple', 'triple_1', 'triple_2'][shape.length - 3],
    }[shape.type] ?? shape.type;
  return {
    ...shape,
    type,
    rank: shape.high - shape.groups + 1,
    len: shape.length,
  };
}

const descending = (cards) =>
  [...cards].sort((a, b) => b.rank - a.rank || a.id - b.id);

// Only project the private player view into the common table. All legality
// checks below run against the original PDK state, including its lastPlay.shape.
export function paodekuaiTable(state, currentPlayer, playerID) {
  const id = String(playerID);
  const last = state.lastPlay;
  const G = {
    ...state,
    isPaodekuai: true,
    actionSeconds: state.cardTurnSeconds ?? state.settings?.seconds ?? 60,
    actionDeadlines: state.cardDeadline
      ? { [currentPlayer]: state.cardDeadline }
      : {},
    actionSeq: state.actionSeq ?? 0,
    winners:
      state.handResult?.winners ??
      (state.winner != null ? [state.winner] : null),
    lastPlay: last ? { ...last, ...pattern(last.shape) } : null,
    playedCards: state.played.flatMap((play) => play.cards),
    players: state.players.map((p) => ({
      ...p,
      hand: descending(p.hand),
      handCount: p.handCount ?? p.hand.length,
      tableCards: descending(
        p.tableCards ?? (last?.playerID === p.id ? last.cards : []),
      ),
      score: state.series?.totals[p.id] ?? p.score,
    })),
  };
  function classify(cards) {
    const valid = playerCanPlay(
      state,
      id,
      cards.map((c) => c.id),
    );
    if (!valid) return null;
    return pattern(
      classifyPaodekuai(valid, valid.length === state.players[id].hand.length),
    );
  }
  function hints() {
    return paodekuaiHints(state, id);
  }
  function smartPick(cards) {
    if (classify(cards)) return null;
    // Rebind suggested ranks to the exact suits touched by the player.
    const hand = state.players[id].hand;
    for (const ids of hints().sort((a, b) => b.length - a.length)) {
      if (ids.length < 3 || ids.length >= cards.length) continue;
      const pool = [...cards];
      const picked = [];
      for (const key of ids) {
        const rank = hand.find((c) => c.id === key).rank;
        const index = pool.findIndex((c) => c.rank === rank);
        if (index < 0) break;
        picked.push(...pool.splice(index, 1));
      }
      if (picked.length === ids.length && classify(picked))
        return picked.map((c) => c.id);
    }
    return null;
  }
  return { G, classify, hints, smartPick, counterRanks };
}
