import { evaluateHoldem, compareHoldem } from '../games/holdem/holdem';

// The strategy module only reads the hand and cards visible to the bot. It
// deliberately never inspects another player's hidden cards.
const difficultyOf = (state) =>
  state?.G?.settings?.difficulty ?? state?.settings?.difficulty ?? 'normal';

export function chooseStrategy(key, state, defaultBot) {
  const G = state?.G ?? state;
  const base = defaultBot(state);
  if (!base) return null;
  const playerID = String(base.playerID ?? state?.playerID ?? '');
  // The bot scheduler may temporarily put a timed-out player in bots. This
  // guard is also what keeps this helper from ever making a human move.
  if (!G || !G.bots?.map(String).includes(playerID)) return null;
  const difficulty = difficultyOf(state);
  if (difficulty === 'normal') return base;
  const hard = difficulty === 'hard';
  if (key === 'holdem') {
    if (hard) return hardHoldem(G, playerID) ?? base;
    return {
      ...base,
      args: [G.currentBet > G.players[playerID].roundBet ? 'call' : 'check'],
    };
  }
  if (key === 'niuniu' || key === 'paigow') {
    const stage = base.args[0];
    if (stage === 'reveal') return base;
    const behind =
      G.series?.totals[playerID] < Math.max(...(G.series?.totals ?? [0]));
    const bid = stage === 'bid';
    return {
      ...base,
      args: [
        stage,
        hard ? (behind ? (bid ? 4 : 5) : bid ? 1 : 2) : bid ? 0 : 1,
      ],
    };
  }
  return base;
}

function holdemDeck() {
  return ['♠', '♥', '♦', '♣'].flatMap((suit) =>
    Array.from({ length: 13 }, (_, i) => ({ suit, rank: i + 2 })),
  );
}

function sameCard(a, b) {
  return a?.rank === b?.rank && a?.suit === b?.suit;
}

/** Estimate showdown equity with a bounded Monte Carlo sample.
 * Opponent count is used only to sample random opponent hands. Hidden hands
 * are never read from G. The return value is between 0 and 1.
 */
export function estimateEquity(cards = [], board = [], opponents = 1) {
  const hand = cards.filter(Boolean);
  const community = board.filter(Boolean);
  if (hand.length < 2) return 0;
  const deck = holdemDeck().filter(
    (card) => ![...hand, ...community].some((used) => sameCard(card, used)),
  );
  const need = Math.max(0, 5 - community.length);
  const opponentCount = Math.max(1, Number(opponents) || 1);
  let share = 0;
  const limit = 240;
  let seed = hand.reduce((n, c) => n + c.rank * 17 + c.suit.charCodeAt(0), 11);
  community.forEach((c) => {
    seed = (seed * 33 + c.rank * 7 + c.suit.charCodeAt(0)) >>> 0;
  });
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < limit; i++) {
    const pool = [...deck];
    const draw = (n) => {
      const result = [];
      for (let j = 0; j < n; j++)
        result.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
      return result;
    };
    const runout = draw(need);
    const finalBoard = [...community, ...runout];
    let tied = 1;
    const own = evaluateHoldem([...hand, ...finalBoard]);
    if (!own) continue;
    for (let o = 0; o < opponentCount; o++) {
      const other = draw(2);
      const value = evaluateHoldem([...other, ...finalBoard]);
      if (!value) continue;
      const comparison = compareHoldem(own.score, value.score);
      if (comparison < 0) {
        tied = 0;
        break;
      }
      if (comparison === 0) tied++;
    }
    if (tied) share += 1 / tied;
  }
  return share / limit;
}

function hardHoldem(G, pid) {
  const p = G.players[pid];
  if (!p) return null;
  const due = G.currentBet - p.roundBet;
  const active = G.players.filter((q) => !q.folded && q.id !== pid).length;
  const equity = estimateEquity(p.cards, G.community, active);
  const strong = equity >= 0.62;
  const weak = equity < 0.28;
  if (weak && due > Math.max(40, G.pot * 0.35))
    return { playerID: pid, name: 'act', args: ['fold'] };
  if (
    strong &&
    G.currentBet < 100 &&
    G.players.some((q) => q.id !== pid && !q.folded && !q.allIn) &&
    p.chips >= due + G.minRaise &&
    !p.acted
  )
    return {
      playerID: pid,
      name: 'act',
      args: ['raise', G.currentBet + G.minRaise],
    };
  return { playerID: pid, name: 'act', args: [due ? 'call' : 'check'] };
}

export function countPlayed(game, G = {}) {
  const seen = [];
  const add = (cards) =>
    (cards ?? []).forEach((card) => card != null && seen.push(card));
  if (game === 'holdem') {
    add(G.community);
    (G.players ?? []).filter((p) => p.open).forEach((p) => add(p.cards));
  } else if (game === 'zjh') {
    (G.players ?? []).filter((p) => p.open).forEach((p) => add(p.cards));
  } else if (game === 'paodekuai') {
    (G.played ?? []).forEach((play) => add(play.cards));
  } else if (game === 'colorcards') {
    add(G.discard);
    if (G.top != null) add([G.top]);
  } else if (game === 'niuniu' || game === 'paigow') {
    if (G.result) (G.players ?? []).forEach((p) => add(p.hand));
  }
  const byRank = {};
  const bySuit = {};
  seen.forEach((card) => {
    let rank = card.rank;
    if (game === 'colorcards')
      rank =
        card >= 104
          ? '+4'
          : card >= 100
            ? '换色'
            : ['红', '黄', '绿', '蓝'][Math.floor(card / 25)];
    if (game === 'niuniu') rank = Math.floor(card / 4) + 1;
    if (game === 'paigow') rank = undefined;
    if (rank != null) byRank[rank] = (byRank[rank] ?? 0) + 1;
    if (card.suit) bySuit[card.suit] = (bySuit[card.suit] ?? 0) + 1;
  });
  return { seen, total: seen.length, byRank, bySuit };
}

export { hardHoldem };
