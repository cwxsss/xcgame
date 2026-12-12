import { INVALID_MOVE } from 'boardgame.io/core';
import { makeHoldemDeck, compareHoldem } from '../holdem/holdem';
import {
  pokerGame,
  live,
  nextSeat,
  pay,
  split,
  complete,
} from '../../shared/poker-hand';

export function evaluateZjh(cards) {
  const [a, b, c] = cards.map((x) => x.rank).sort((x, y) => y - x);
  const suited = cards.every((x) => x.suit === cards[0].suit);
  const straight =
    a === 14 && b === 3 && c === 2 ? 13.5 : a === b + 1 && b === c + 1 ? a : 0;
  if (a === c) return { name: '豹子', score: [6, a] };
  if (suited && straight) return { name: '顺金', score: [5, straight] };
  if (suited) return { name: '金花', score: [4, a, b, c] };
  if (straight) return { name: '顺子', score: [3, straight] };
  if (a === b || b === c)
    return { name: '对子', score: [2, b, a === b ? c : a] };
  return {
    name: '单张',
    score: [1, a, b, c],
    special: a === 5 && b === 3 && c === 2,
  };
}
export function compareZjh(a, b) {
  if (a.special && b.score[0] === 6) return 1;
  if (b.special && a.score[0] === 6) return -1;
  return compareHoldem(a.score, b.score);
}
function start(G) {
  G.round = 1;
  G.level = 10;
  G.currentPlayer = nextSeat(G, G.dealer);
  for (const p of G.players) {
    pay(G, p, 10);
    p.acted = false;
  }
  G.history.push('每人投入底分 10');
}
function showdown(G) {
  const players = live(G);
  if (players.length === 1) {
    players[0].chips += G.pot;
    complete(G, players, '其余玩家出局');
    return;
  }
  for (const p of players) {
    p.open = true;
    p.value = evaluateZjh(p.cards);
    p.detail = p.value.name;
  }
  let best = players.filter((p) =>
    players.every((q) => compareZjh(p.value, q.value) >= 0),
  );
  // 235、豹子和普通牌可能互相克制，此时回到常规排序。
  if (!best.length)
    best = players.filter((p) =>
      players.every((q) => compareHoldem(p.value.score, q.value.score) >= 0),
    );
  split(G.pot, best);
  complete(G, best, G.round + ' 轮开牌 · ' + best[0].detail);
}
export function prices(G, p) {
  const factor = p.seen ? 2 : 1;
  return {
    call: G.level * factor,
    compare: Math.min(100, G.level * 2) * factor,
    raise: (G.level + 10) * factor,
  };
}
function act(G, p, action, value) {
  const price = prices(G, p);
  const log = (text) => G.history.push(+p.id + 1 + ' 号' + text);
  if (action === 'see' && !p.seen) {
    p.seen = true;
    log('看牌');
    return;
  }
  if (action === 'fold') {
    p.folded = true;
    log('弃牌');
  } else if (action === 'call' || action === 'raise') {
    const amount = price[action];
    if (amount > p.chips || (action === 'raise' && G.level >= 100))
      return INVALID_MOVE;
    pay(G, p, amount);
    if (action === 'raise') G.level += 10;
    log((action === 'raise' ? '加注 ' : p.seen ? '跟注 ' : '闷跟 ') + amount);
  } else if (action === 'compare') {
    const target = G.players.find((q) => q.id === value);
    if (
      G.round < 2 ||
      !target ||
      target.folded ||
      target === p ||
      price.compare > p.chips
    )
      return INVALID_MOVE;
    pay(G, p, price.compare);
    const loser =
      compareZjh(evaluateZjh(p.cards), evaluateZjh(target.cards)) > 0
        ? target
        : p;
    loser.folded = true;
    loser.lost = true;
    log('与 ' + (+target.id + 1) + ' 号比牌，' + (+loser.id + 1) + ' 号出局');
  } else return INVALID_MOVE;
  p.acted = true;
  if (live(G).length === 1) {
    showdown(G);
    return;
  }
  if (live(G).every((q) => q.acted)) {
    if (G.round === (G.settings?.rounds ?? 3)) {
      showdown(G);
      return;
    }
    G.round++;
    G.players.forEach((q) => {
      q.acted = false;
    });
  }
  G.currentPlayer = nextSeat(G, p.id, (q) => !q.acted && !q.folded);
}
export const Zjh = pokerGame({
  name: 'zjh',
  maxPlayers: 6,
  width: 3,
  deck: makeHoldemDeck,
  start,
  act,
});
