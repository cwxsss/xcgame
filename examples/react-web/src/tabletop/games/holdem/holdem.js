import { INVALID_MOVE } from 'boardgame.io/core';
import {
  live,
  nextSeat,
  pay,
  split,
  complete,
  pokerGame,
} from '../../shared/poker-hand';
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const labels = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

export function makeHoldemDeck() {
  return SUITS.flatMap((suit) =>
    RANKS.map((rank) => ({
      id: `${suit}${rank}`,
      suit,
      rank,
      label: labels[rank] ?? String(rank),
    })),
  );
}

function combos(cards, n, start = 0, out = [], current = []) {
  if (current.length === n) {
    out.push(current);
    return out;
  }
  for (let i = start; i <= cards.length - (n - current.length); i++)
    combos(cards, n, i + 1, out, [...current, cards[i]]);
  return out;
}

export function evaluateHoldem(cards) {
  if (!cards || cards.length < 5) return null;
  let best = null;
  for (const five of combos(cards, 5)) {
    const counts = Object.entries(
      five.reduce((a, c) => ((a[c.rank] = (a[c.rank] ?? 0) + 1), a), {}),
    )
      .map(([r, n]) => [Number(r), n])
      .sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const byRank = [...new Set(five.map((c) => c.rank))].sort((a, b) => b - a);
    const straight =
      byRank.length === 5 && byRank[0] - byRank[4] === 4
        ? byRank[0]
        : byRank.includes(14) &&
            byRank.includes(2) &&
            byRank.includes(3) &&
            byRank.includes(4) &&
            byRank.includes(5)
          ? 5
          : 0;
    const flush = five.every((c) => c.suit === five[0].suit);
    let score;
    if (flush && straight) score = [8, straight];
    else if (counts[0][1] === 4) score = [7, counts[0][0], counts[1][0]];
    else if (counts[0][1] === 3 && counts[1][1] === 2)
      score = [6, counts[0][0], counts[1][0]];
    else if (flush) score = [5, ...byRank];
    else if (straight) score = [4, straight];
    else if (counts[0][1] === 3)
      score = [3, counts[0][0], ...counts.slice(1).map(([r]) => r)];
    else if (counts[0][1] === 2 && counts[1][1] === 2)
      score = [2, counts[0][0], counts[1][0], counts[2][0]];
    else if (counts[0][1] === 2)
      score = [1, counts[0][0], ...counts.slice(1).map(([r]) => r)];
    else score = [0, ...byRank];
    if (!best || compareHoldem(score, best.score) > 0)
      best = { score, cards: five };
  }
  return best;
}

export function compareHoldem(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
  return 0;
}

const titles = [
  '高牌',
  '一对',
  '两对',
  '三条',
  '顺子',
  '同花',
  '葫芦',
  '四条',
  '同花顺',
];
function start(G) {
  G.community = [];
  G.stage = 'preflop';
  const bigBlind = G.settings?.blind ?? 20;
  G.currentBet = bigBlind;
  G.minRaise = G.settings?.blind ?? 20;
  const small = G.players.length === 2 ? G.dealer : nextSeat(G, G.dealer);
  const big = nextSeat(G, small);
  G.players.forEach((p) => {
    p.seen = true;
    p.acted = false;
    p.badge = p.id === G.dealer ? '庄' : '';
  });
  G.players[small].badge = small === G.dealer ? '庄/小盲' : '小盲';
  G.players[big].badge = '大盲';
  pay(G, G.players[small], bigBlind / 2);
  pay(G, G.players[big], bigBlind);
  G.currentPlayer = nextSeat(G, big);
  G.history.push(
    +small +
      1 +
      ' 号小盲 ' +
      bigBlind / 2 +
      '，' +
      (+big + 1) +
      ' 号大盲 ' +
      bigBlind,
  );
}
export function settle(G) {
  const alive = live(G);
  if (alive.length === 1) {
    alive[0].chips += G.pot;
    complete(G, alive, '其余玩家弃牌');
    return;
  }
  const scores = {};
  for (const p of alive) {
    const { score } = evaluateHoldem([...p.cards, ...G.community]);
    scores[p.id] = score;
    p.open = true;
    p.detail = titles[score[0]];
  }
  const levels = [...new Set(G.players.map((p) => p.totalBet))]
    .filter(Boolean)
    .sort((a, b) => a - b);
  const winners = new Set();
  let previous = 0;
  for (const level of levels) {
    const payers = G.players.filter((p) => p.totalBet >= level);
    const amount = (level - previous) * payers.length;
    previous = level;
    const active = payers.filter((p) => !p.folded);
    if (active.length === 0 || payers.length === 1) {
      split(amount, payers);
      continue;
    }
    const best = active.filter((p) =>
      active.every((q) => compareHoldem(scores[p.id], scores[q.id]) >= 0),
    );
    const pos = (p) =>
      (+p.id - G.dealer - 1 + G.players.length) % G.players.length;
    best.sort((a, b) => pos(a) - pos(b));
    split(amount, best);
    best.forEach((p) => winners.add(p));
  }
  const list = [...winners];
  complete(G, list, list.map((p) => +p.id + 1 + ' 号 ' + p.detail).join('、'));
}
function progress(G, seat) {
  const inHand = live(G);
  if (inHand.length === 1) {
    settle(G);
    return;
  }
  const canAct = inHand.filter((p) => !p.allIn);
  const pending = (p) =>
    !p.folded &&
    !p.allIn &&
    (p.roundBet < G.currentBet || (!p.acted && canAct.length > 1));
  const next = nextSeat(G, seat, pending);
  if (next != null) {
    G.currentPlayer = next;
    return;
  }
  if (canAct.length <= 1 || G.stage === 'river') {
    while (G.community.length < 5) G.community.push(G.deck.shift());
    settle(G);
    return;
  }
  G.stage = { preflop: 'flop', flop: 'turn', turn: 'river' }[G.stage];
  G.community.push(...G.deck.splice(0, G.stage === 'flop' ? 3 : 1));
  G.currentBet = 0;
  G.minRaise = G.settings?.blind ?? 20;
  G.players.forEach((p) => {
    p.acted = false;
    p.roundBet = 0;
  });
  G.currentPlayer = nextSeat(G, G.dealer);
}
function act(G, p, action, n) {
  const due = G.currentBet - p.roundBet;
  let text;
  if (action === 'fold') {
    p.folded = true;
    text = '弃牌';
  } else if (action === 'call' && due > 0) {
    const amount = Math.min(due, p.chips);
    pay(G, p, amount);
    text = '跟注 ' + amount;
  } else if (action === 'check' && !due) text = '过牌';
  else if (action === 'raise') {
    const max = p.chips + p.roundBet,
      delta = n - G.currentBet;
    if (
      !Number.isInteger(n) ||
      delta <= 0 ||
      n > max ||
      (delta < G.minRaise && n !== max) ||
      p.acted ||
      !live(G).some((q) => q !== p && !q.allIn)
    )
      return INVALID_MOVE;
    pay(G, p, n - p.roundBet);
    G.currentBet = n;
    text = (p.allIn ? '全下至 ' : '加注至 ') + n;
    if (delta >= G.minRaise) {
      G.minRaise = delta;
      G.players.forEach((q) => {
        q.acted = false;
      });
    }
  } else return INVALID_MOVE;
  p.acted = true;
  G.history.push(+p.id + 1 + ' 号' + text);
  progress(G, p.id);
}
export const Holdem = pokerGame({
  name: 'holdem',
  maxPlayers: 8,
  width: 2,
  deck: makeHoldemDeck,
  start,
  act,
});
