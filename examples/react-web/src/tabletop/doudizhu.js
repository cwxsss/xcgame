import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from './lobby-moves';

const SUITS = ['♠', '♥', '♣', '♦'];
const RANKS = [
  { rank: 3, label: '3' },
  { rank: 4, label: '4' },
  { rank: 5, label: '5' },
  { rank: 6, label: '6' },
  { rank: 7, label: '7' },
  { rank: 8, label: '8' },
  { rank: 9, label: '9' },
  { rank: 10, label: '10' },
  { rank: 11, label: 'J' },
  { rank: 12, label: 'Q' },
  { rank: 13, label: 'K' },
  { rank: 14, label: 'A' },
  { rank: 15, label: '2' },
];

function createDeck(random) {
  const deck = [];
  let id = 1;
  for (const r of RANKS) {
    for (const s of SUITS) {
      deck.push({
        id: id++,
        rank: r.rank,
        label: r.label,
        suit: s,
        red: s === '♥' || s === '♦',
      });
    }
  }
  deck.push({ id: id++, rank: 16, label: '小王', suit: '🃏', red: false });
  deck.push({ id: id++, rank: 17, label: '大王', suit: '👑', red: true });
  return random.Shuffle(deck);
}

export function sortPokerHand(hand) {
  return [...hand].sort((a, b) => b.rank - a.rank || a.id - b.id);
}

/** 识别斗地主牌型：返回 { type, rank, len } 或 null */
export function classifyDdzHand(cards) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  const n = cards.length;
  const counts = new Map();
  for (const c of cards) {
    counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
  }
  const entries = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || b[0] - a[0],
  );

  // 王炸
  if (n === 2 && counts.has(16) && counts.has(17)) {
    return { type: 'rocket', rank: 17, len: 2 };
  }
  // 单张
  if (n === 1) {
    return { type: 'single', rank: entries[0][0], len: 1 };
  }
  // 对子
  if (n === 2 && entries[0][1] === 2) {
    return { type: 'pair', rank: entries[0][0], len: 2 };
  }
  // 三不带
  if (n === 3 && entries[0][1] === 3) {
    return { type: 'triple', rank: entries[0][0], len: 3 };
  }
  // 炸弹
  if (n === 4 && entries[0][1] === 4) {
    return { type: 'bomb', rank: entries[0][0], len: 4 };
  }
  // 三带一
  if (n === 4 && entries[0][1] === 3 && entries[1][1] === 1) {
    return { type: 'triple_1', rank: entries[0][0], len: 4 };
  }
  // 三带二
  if (n === 5 && entries[0][1] === 3 && entries[1][1] === 2) {
    return { type: 'triple_2', rank: entries[0][0], len: 5 };
  }
  // 四带二单
  if (n === 6 && entries[0][1] === 4) {
    return { type: 'four_2_single', rank: entries[0][0], len: 6 };
  }
  // 四带二对
  if (
    n === 8 &&
    entries[0][1] === 4 &&
    entries[1]?.[1] === 2 &&
    entries[2]?.[1] === 2
  ) {
    return { type: 'four_2_pair', rank: entries[0][0], len: 8 };
  }

  // 顺子 (>=5张，不能含2或王)
  if (
    n >= 5 &&
    entries.every(([r, cnt]) => cnt === 1 && r <= 14)
  ) {
    const ranks = entries.map(([r]) => r).sort((a, b) => a - b);
    if (ranks[ranks.length - 1] - ranks[0] === n - 1) {
      return { type: 'straight', rank: ranks[0], len: n };
    }
  }

  // 连对 (>=3对，不能含2或王)
  if (
    n >= 6 &&
    n % 2 === 0 &&
    entries.every(([r, cnt]) => cnt === 2 && r <= 14)
  ) {
    const ranks = entries.map(([r]) => r).sort((a, b) => a - b);
    const pairCount = n / 2;
    if (ranks.length === pairCount && ranks[ranks.length - 1] - ranks[0] === pairCount - 1) {
      return { type: 'double_straight', rank: ranks[0], len: n };
    }
  }

  // 飞机（不带 / 带单 / 带对）
  const triples = entries
    .filter(([r, cnt]) => cnt >= 3 && r <= 14)
    .map(([r]) => r)
    .sort((a, b) => a - b);
  if (triples.length >= 2) {
    // 找最长连续三张
    for (let k = triples.length; k >= 2; k--) {
      for (let startIdx = 0; startIdx <= triples.length - k; startIdx++) {
        if (triples[startIdx + k - 1] - triples[startIdx] !== k - 1) continue;
        if (n === k * 3) {
          return { type: 'airplane', rank: triples[startIdx], len: n, wing: 0 };
        }
        if (n === k * 4) {
          return { type: 'airplane_1', rank: triples[startIdx], len: n, wing: k };
        }
        if (n === k * 5) {
          // 剩下的牌必须全部是对子
          const used = new Set(triples.slice(startIdx, startIdx + k));
          const remOk = entries
            .filter(([r]) => !used.has(r))
            .every(([, cnt]) => cnt === 2 || cnt === 4);
          if (remOk) {
            return { type: 'airplane_2', rank: triples[startIdx], len: n, wing: k };
          }
        }
      }
    }
  }

  return null;
}

export function canBeatDdz(nextCards, prevPlay) {
  const next = classifyDdzHand(nextCards);
  if (!next) return false;
  if (!prevPlay) return true;
  if (next.type === 'rocket') return true;
  if (prevPlay.type === 'rocket') return false;
  if (next.type === 'bomb' && prevPlay.type !== 'bomb') return true;
  if (next.type === prevPlay.type && next.len === prevPlay.len) {
    return next.rank > prevPlay.rank;
  }
  return false;
}

/** 从手牌中寻找一个能压过 prevPlay 的提示组合 */
export function findDdzHint(hand, prevPlay) {
  if (!hand.length) return null;
  const sortedAsc = [...hand].sort((a, b) => a.rank - b.rank || a.id - b.id);
  if (!prevPlay) {
    return [sortedAsc[0].id];
  }
  const byRank = new Map();
  for (const c of sortedAsc) {
    if (!byRank.has(c.rank)) byRank.set(c.rank, []);
    byRank.get(c.rank).push(c);
  }
  const ranksAsc = [...byRank.keys()].sort((a, b) => a - b);

  if (prevPlay.type === 'single') {
    const found = sortedAsc.find((c) => c.rank > prevPlay.rank);
    if (found) return [found.id];
  } else if (prevPlay.type === 'pair') {
    for (const r of ranksAsc) {
      if (r > prevPlay.rank && byRank.get(r).length >= 2) {
        return byRank.get(r).slice(0, 2).map((c) => c.id);
      }
    }
  } else if (prevPlay.type === 'triple') {
    for (const r of ranksAsc) {
      if (r > prevPlay.rank && byRank.get(r).length >= 3) {
        return byRank.get(r).slice(0, 3).map((c) => c.id);
      }
    }
  } else if (prevPlay.type === 'triple_1') {
    for (const r of ranksAsc) {
      if (r > prevPlay.rank && byRank.get(r).length >= 3) {
        const kicker = sortedAsc.find((c) => c.rank !== r);
        if (kicker) {
          return [...byRank.get(r).slice(0, 3).map((c) => c.id), kicker.id];
        }
      }
    }
  } else if (prevPlay.type === 'triple_2') {
    for (const r of ranksAsc) {
      if (r > prevPlay.rank && byRank.get(r).length >= 3) {
        const pairRank = ranksAsc.find((pr) => pr !== r && byRank.get(pr).length >= 2);
        if (pairRank !== undefined) {
          return [
            ...byRank.get(r).slice(0, 3).map((c) => c.id),
            ...byRank.get(pairRank).slice(0, 2).map((c) => c.id),
          ];
        }
      }
    }
  }

  // 尝试炸弹
  for (const r of ranksAsc) {
    if (byRank.get(r).length === 4) {
      if (prevPlay.type !== 'bomb' || r > prevPlay.rank) {
        return byRank.get(r).map((c) => c.id);
      }
    }
  }
  // 尝试王炸
  if (byRank.has(16) && byRank.has(17)) {
    return [byRank.get(16)[0].id, byRank.get(17)[0].id];
  }
  return null;
}

function dealRound(G, random) {
  const deck = createDeck(random);
  for (let i = 0; i < 3; i++) {
    G.players[i].hand = sortPokerHand(deck.splice(0, 17));
    G.players[i].passed = false;
  }
  G.kitty = deck.splice(0, 3);
  G.stage = 'bid';
  G.highestBid = 0;
  G.highestBidder = null;
  G.bidCount = 0;
  G.landlord = null;
  G.multiplier = 1;
  G.lastPlay = null;
  G.lastPlayCards = [];
  G.lastPlayer = null;
  G.passCount = 0;
  G.winners = null;
  G.lastAction = '发牌完成，请依次叫分抢地主';
}

export const Doudizhu = {
  name: 'doudizhu',
  minPlayers: 3,
  maxPlayers: 3,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      stage: 'bid',
      kitty: [],
      players: Array.from({ length: 3 }, (_, i) => ({
        id: String(i),
        hand: [],
        score: 0,
        passed: false,
      })),
      highestBid: 0,
      highestBidder: null,
      bidCount: 0,
      landlord: null,
      multiplier: 1,
      lastPlay: null,
      lastPlayCards: [],
      lastPlayer: null,
      passCount: 0,
      winners: null,
      lastAction: '',
    };
  },
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        ...buildLobbyMoves(),
        startGame: {
          client: false,
          move({ G, playerID, random, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            dealRound(G, random);
            G.started = true;
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: { order: TurnOrder.RESET },
      moves: {
        bidScore: {
          client: false,
          move({ G, playerID, random, events }, score) {
            if (G.stage !== 'bid' || G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            if (![0, 1, 2, 3].includes(score)) return INVALID_MOVE;
            if (score > 0 && score <= G.highestBid) return INVALID_MOVE;

            G.bidCount += 1;
            if (score > G.highestBid) {
              G.highestBid = score;
              G.highestBidder = pid;
            }

            if (score === 3 || G.bidCount >= 3) {
              if (!G.highestBidder) {
                // 没人叫分，重新发牌
                dealRound(G, random);
                G.lastAction = '无人叫地主，已重新发牌';
                events.endTurn({ next: '0' });
                return;
              }
              const landlordId = G.highestBidder;
              G.landlord = landlordId;
              G.multiplier = G.highestBid;
              G.stage = 'play';
              G.players[Number(landlordId)].hand = sortPokerHand([
                ...G.players[Number(landlordId)].hand,
                ...G.kitty,
              ]);
              G.lastAction = `座位${Number(landlordId) + 1} 以 ${G.highestBid} 分成为地主！`;
              events.endTurn({ next: landlordId });
              return;
            }
            G.lastAction =
              score === 0
                ? `座位${Number(pid) + 1} 不叫`
                : `座位${Number(pid) + 1} 叫 ${score} 分`;
            events.endTurn();
          },
        },
        playCards: {
          client: false,
          move({ G, playerID, events }, cardIds) {
            if (G.stage !== 'play' || G.winners || !Array.isArray(cardIds))
              return INVALID_MOVE;
            const pid = String(playerID);
            const player = G.players[Number(pid)];
            const idSet = new Set(cardIds);
            if (idSet.size !== cardIds.length || cardIds.length === 0)
              return INVALID_MOVE;
            const selected = player.hand.filter((c) => idSet.has(c.id));
            if (selected.length !== cardIds.length) return INVALID_MOVE;

            const activeLastPlay = G.lastPlayer === pid ? null : G.lastPlay;
            if (!canBeatDdz(selected, activeLastPlay)) return INVALID_MOVE;
            const pattern = classifyDdzHand(selected);

            player.hand = player.hand.filter((c) => !idSet.has(c.id));
            for (const p of G.players) p.passed = false;
            G.lastPlay = pattern;
            G.lastPlayCards = sortPokerHand(selected);
            G.lastPlayer = pid;
            G.passCount = 0;
            if (pattern.type === 'bomb' || pattern.type === 'rocket') {
              G.multiplier *= 2;
            }
            G.lastAction = `座位${Number(pid) + 1} 出牌`;

            if (player.hand.length === 0) {
              const landlordWon = pid === G.landlord;
              G.winners = landlordWon
                ? [G.landlord]
                : G.players.filter((p) => p.id !== G.landlord).map((p) => p.id);
              for (const p of G.players) {
                if (p.id === G.landlord) {
                  p.score += (landlordWon ? 2 : -2) * G.multiplier;
                } else {
                  p.score += (landlordWon ? -1 : 1) * G.multiplier;
                }
              }
              G.lastAction = landlordWon ? '地主获胜！' : '农民合作获胜！';
              return;
            }
            events.endTurn();
          },
        },
        passTurn: {
          client: false,
          move({ G, playerID, events }) {
            if (G.stage !== 'play' || G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            if (!G.lastPlay || G.lastPlayer === pid) return INVALID_MOVE;
            G.players[Number(pid)].passed = true;
            G.passCount += 1;
            G.lastAction = `座位${Number(pid) + 1} 要不起`;
            if (G.passCount >= 2) {
              G.lastPlay = null;
              G.lastPlayCards = [];
              G.passCount = 0;
            }
            events.endTurn();
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, playerID, random, events }) {
            if (!G.winners || String(playerID) !== '0') return INVALID_MOVE;
            dealRound(G, random);
            events.endTurn({ next: '0' });
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (!G.winners) return;
    return {
      winners: G.winners,
      reason: G.winners.includes(G.landlord) ? '地主胜出' : '农民胜出',
    };
  },
  playerView({ G, playerID }) {
    const id = String(playerID);
    return {
      ...G,
      kitty: G.stage === 'play' || G.winners ? G.kitty : [],
      players: G.players.map((p) => ({
        ...p,
        hand: p.id === id || G.winners ? p.hand : [],
        handCount: p.hand.length,
      })),
    };
  },
};
