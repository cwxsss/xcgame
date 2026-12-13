import { ActivePlayers, INVALID_MOVE } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';

// 跑得快采用 48 张牌。去掉黑桃 A 和红桃、方块、梅花 2，只保留黑桃 2。
const SUITS = ['♠', '♥', '♣', '♦'];
const RANKS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

export function createPaodekuaiDeck() {
  const deck = [];
  let id = 0;
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      if ((rank === 14 && suit === '♠') || (rank === 15 && suit !== '♠'))
        continue;
      deck.push({
        id: id++,
        rank,
        label:
          rank === 11
            ? 'J'
            : rank === 12
              ? 'Q'
              : rank === 13
                ? 'K'
                : rank === 14
                  ? 'A'
                  : rank === 15
                    ? '2'
                    : String(rank),
        suit,
        red: suit === '♥' || suit === '♦',
      });
    }
  }
  return deck;
}

export function sortPaodekuaiHand(hand) {
  return [...hand].sort((a, b) => a.rank - b.rank || a.id - b.id);
}

export const TYPE_LABEL = {
  single: '单张',
  pair: '对子',
  pairs: '连对',
  straight: '顺子',
  triple: '三带二',
  plane: '飞机',
  bomb: '炸弹',
};

/** Return a compact pattern, or null for an illegal hand. */
export function classifyPaodekuai(cards, finalHand = false) {
  if (!Array.isArray(cards) || !cards.length) return null;
  const counts = new Map();
  for (const card of cards)
    counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  const ranks = [...counts.keys()].sort((a, b) => a - b);
  const high = ranks.at(-1);
  const consecutive =
    ranks.every((r, i) => i === 0 || r === ranks[i - 1] + 1) && high < 15;
  const all = (n) => ranks.every((r) => counts.get(r) === n);
  if (cards.length === 1) return { type: 'single', high, length: 1, groups: 1 };
  if (ranks.length === 1 && cards.length === 2)
    return { type: 'pair', high, length: 2, groups: 1 };
  if (ranks.length === 1 && cards.length === 4)
    return { type: 'bomb', high, length: 4, groups: 1 };
  if (consecutive && cards.length >= 5 && all(1))
    return {
      type: 'straight',
      high,
      length: cards.length,
      groups: ranks.length,
    };
  if (consecutive && cards.length >= 4 && cards.length % 2 === 0 && all(2))
    return { type: 'pairs', high, length: cards.length, groups: ranks.length };
  const n = cards.length;
  if (high !== 15) {
    for (
      let groups = Math.max(2, Math.ceil(n / 5));
      groups * 3 <= n;
      groups++
    ) {
      if (!finalHand && n !== groups * 5) continue;
      for (let end = 14; end >= groups + 2; end--) {
        if (
          Array.from({ length: groups }, (_, i) => counts.get(end - i)).every(
            (count) => count === 3,
          )
        )
          return { type: 'plane', high: end, length: n, groups };
      }
    }
  }
  const triple = ranks.find((r) => counts.get(r) === 3);
  if (triple && (n === 5 || (finalHand && n < 5)))
    return { type: 'triple', high: triple, length: n, groups: 1 };
  return null;
}

export function canBeatPaodekuai(cards, previous, finalHand = false) {
  const next = classifyPaodekuai(cards, finalHand);
  if (!next) return false;
  if (!previous) return true;
  const target = previous.shape ?? previous;
  if (next.type === 'bomb' && target.type !== 'bomb') return true;
  return (
    next.type === target.type &&
    next.length === target.length &&
    next.groups === target.groups &&
    next.high > target.high
  );
}

function deal(G, random) {
  const deck = random.Shuffle(createPaodekuaiDeck());
  for (let i = 0; i < 3; i++) {
    G.players[i].hand = sortPaodekuaiHand(deck.slice(i * 16, i * 16 + 16));
    G.players[i].passed = false;
    G.players[i].tableCards = [];
  }
  G.startingPlayer = G.players.findIndex((p) =>
    p.hand.some((card) => card.id === 0),
  );
  if (G.startingPlayer < 0) G.startingPlayer = 0;

  G.lastPlay = null;
  G.lastPlayer = null;
  G.passCount = 0;
  G.played = [];
  G.actionSeq = 1;
  G.bombScore = [0, 0, 0];
  G.winner = null;
  G.lastAction = '发牌完成，持有黑桃 3 的玩家先出牌';
}

export function playerCanPlay(G, playerID, cards) {
  const me = G.players[Number(playerID)];
  if (!me || !Array.isArray(cards) || !cards.length) return null;
  const selected = cards.map((id) => me.hand.find((card) => card.id === id));
  if (selected.some((card) => !card) || new Set(cards).size !== cards.length)
    return null;
  if (!G.played.length && !selected.some((card) => card.id === 0)) return null;
  const shape = classifyPaodekuai(selected, selected.length === me.hand.length);
  if (!shape) return null;
  const counts = new Map();
  for (const card of me.hand)
    counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  if (
    shape.type !== 'bomb' &&
    selected.some((card) => counts.get(card.rank) === 4)
  )
    return null;
  const neighbor = G.players[(Number(playerID) + 2) % 3];
  if (
    shape.type === 'single' &&
    (neighbor.handCount ?? neighbor.hand.length) === 1 &&
    shape.high !==
      Math.max(
        ...me.hand.filter((c) => counts.get(c.rank) !== 4).map((c) => c.rank),
      )
  )
    return null;
  if (
    !canBeatPaodekuai(selected, G.lastPlay, selected.length === me.hand.length)
  )
    return null;
  return selected;
}

export function findPaodekuaiHint(G, id, difficulty = 'normal') {
  return paodekuaiHints(G, id, difficulty)[0] ?? null;
}
export function paodekuaiHints(G, id, difficulty = 'normal') {
  const hand = sortPaodekuaiHand(G.players[id].hand);
  const groups = Array.from({ length: 16 }, (_, r) =>
    hand.filter((c) => c.rank === r),
  );
  // 三带二和飞机优先带散张，其次带完整小对，保留大牌和炸弹。
  const pool = hand
    .filter((c) => groups[c.rank].length < 4)
    .sort(
      (a, b) =>
        groups[a.rank].length - groups[b.rank].length || a.rank - b.rank,
    );
  const options = [hand];
  for (let i = 3; i <= 15; i++) {
    const group = groups[i];
    if (group.length === 4) {
      options.push(group);
      continue;
    }
    if (group.length) options.push(group.slice(0, 1));
    if (group.length >= 2) options.push(group.slice(0, 2));
    if (group.length === 3)
      options.push([...group, ...pool.filter((c) => c.rank !== i).slice(0, 2)]);
    for (let width = 1; width <= 3; width++) {
      const body = [];
      for (let j = i; j <= 14; j++) {
        if (groups[j].length < width || groups[j].length === 4) break;
        body.push(...groups[j].slice(0, width));
        const count = j - i + 1;
        if (count < (width === 1 ? 5 : 2)) continue;
        const wings =
          width === 3
            ? pool
                .filter((c) => c.rank < 15 && (c.rank < i || c.rank > j))
                .slice(0, count * 2)
            : [];
        options.push([...body, ...wings]);
      }
    }
  }
  const candidates = options
    .map((cards) => cards.map((c) => c.id))
    .filter((ids) => playerCanPlay(G, id, ids));
  if (difficulty === 'easy' && G.lastPlay?.shape?.type !== 'single')
    return candidates;
  const urgent = G.players.some(
    (p) => p.id !== id && (p.handCount ?? p.hand.length) <= 2,
  );
  const tactical = (ids) => {
    if (difficulty !== 'hard') return 0;
    const high = Math.max(...ids.map((i) => hand.find((c) => c.id === i).rank));
    const split = groups.filter(
      (g) =>
        g.some((c) => ids.includes(c.id)) && g.some((c) => !ids.includes(c.id)),
    ).length;
    return (urgent && G.lastPlay ? -high : high) * 0.3 + split * 1.5;
  };
  const cost = (ids) => {
    const target = G.lastPlay?.shape ?? G.lastPlay;
    if (target?.type === 'single') {
      const selected = hand.filter((card) => ids.includes(card.id));
      const shape = classifyPaodekuai(selected);
      if (shape?.type === 'single') {
        const count = groups[shape.high]?.length ?? 0;
        // 散牌优先，避免提示拆开对子或三张。排序只改变提示顺序。
        return -1000 + count * 20 + shape.high;
      }
      if (shape?.type === 'bomb') return 100;
    }
    return ids.length === hand.length
      ? -100
      : (ids.length === 4 &&
        hand
          .filter((c) => ids.includes(c.id))
          .every((c) => groups[c.rank].length === 4)
          ? 50
          : 0) -
          ids.length +
          tactical(ids);
  };
  const unique = new Map(
    candidates.map((ids) => [[...ids].sort().join(','), ids]),
  );
  return [...unique.values()].sort((a, b) => cost(a) - cost(b));
}

export const Paodekuai = {
  name: 'paodekuai',
  minPlayers: 3,
  maxPlayers: 3,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      stage: 'lobby',
      players: Array.from({ length: 3 }, (_, i) => ({
        id: String(i),
        hand: [],
        passed: false,
        score: 0,
      })),
      startingPlayer: 0,
      bombScore: [0, 0, 0],
      roundResults: [],
      lastPlay: null,
      lastPlayer: null,
      passCount: 0,
      played: [],
      winner: null,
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
            deal(G, random);
            G.started = true;
            G.stage = 'play';
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: {
        order: {
          first: ({ G }) => G.startingPlayer,
          next: ({ ctx }) =>
            (ctx.playOrderPos + ctx.playOrder.length - 1) %
            ctx.playOrder.length,
        },
      },
      moves: {
        playCards: {
          client: false,
          move({ G, ctx, playerID, events }, ids) {
            if (G.winner || String(playerID) !== String(ctx.currentPlayer))
              return INVALID_MOVE;
            const cards = playerCanPlay(G, String(playerID), ids);
            if (!cards) return INVALID_MOVE;
            const shape = classifyPaodekuai(
              cards,
              cards.length === G.players[Number(playerID)].hand.length,
            );
            G.players[Number(playerID)].hand = G.players[
              Number(playerID)
            ].hand.filter((card) => !ids.includes(card.id));
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            for (const p of G.players) {
              p.passed = false;
              if (p.id === String(playerID)) p.tableCards = cards;
            }
            G.lastPlay = { playerID: String(playerID), cards, shape };
            G.lastPlayer = String(playerID);
            G.passCount = 0;
            G.played.push(G.lastPlay);
            G.lastAction = `${Number(playerID) + 1}号出了${TYPE_LABEL[shape.type]}`;
            if (shape.type === 'bomb') {
              const bonus = G.settings?.bomb ?? 5;
              G.bombScore = G.bombScore.map(
                (score, index) =>
                  score + (index === Number(playerID) ? 2 * bonus : -bonus),
              );
            }
            if (!G.players[Number(playerID)].hand.length) {
              const remaining = G.players.map((player) => player.hand.length);
              const penalties = remaining.map((left) =>
                left === 16 ? -32 : -left,
              );
              const delta = G.bombScore.map(
                (score, index) => score + penalties[index],
              );
              const gain = -delta.reduce((sum, score) => sum + score, 0);
              delta[Number(playerID)] += gain;
              G.players.forEach((player, index) => {
                player.score += delta[index];
              });
              G.roundResults.push({
                winner: String(playerID),
                remaining,
                delta,
              });
              G.winner = String(playerID);
              return;
            }
            events.endTurn();
          },
        },
        passTurn: {
          client: false,
          move({ G, ctx, playerID, events }) {
            if (
              G.winner ||
              String(playerID) !== String(ctx.currentPlayer) ||
              !G.lastPlay ||
              G.lastPlayer === String(playerID)
            )
              return INVALID_MOVE;
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.players[playerID].passed = true;
            G.players[playerID].tableCards = [];
            G.passCount += 1;
            G.lastAction = `${Number(playerID) + 1}号选择不出`;
            if (G.passCount >= 2) {
              const next = Number(G.lastPlayer ?? ctx.currentPlayer);
              for (const p of G.players) {
                p.passed = false;
                p.tableCards = [];
              }
              G.lastPlay = null;
              G.lastPlayer = null;
              G.passCount = 0;
              G.lastAction = '本轮结束，上一手玩家重新出牌';
              events.endTurn({ next: String(next) });
              return;
            }
            events.endTurn();
          },
        },
      },
    },
  },
  playerView({ G, playerID }) {
    const viewer = playerID == null ? null : String(playerID);
    return {
      ...G,
      players: G.players.map((p) =>
        p.id === viewer || G.winner != null
          ? p
          : { ...p, hand: [], handCount: p.handCount ?? p.hand.length },
      ),
    };
  },
  endIf({ G }) {
    if (G.winner != null)
      return { winners: [G.winner], reason: '跑得快，先出完牌者获胜' };
  },
};
