import { ActivePlayers, INVALID_MOVE } from 'boardgame.io/core';
import { buildLobbyMoves } from './lobby-moves';

export const live = (G) => G.players.filter((p) => !p.folded);
export function nextSeat(G, seat, allowed = (p) => !p.folded && !p.allIn) {
  const n = G.players.length;
  for (let i = 1; i <= n; i++) {
    const p = G.players[(Number(seat) + i) % n];
    if (allowed(p)) return p.id;
  }
  return null;
}
export function pay(G, p, n) {
  p.chips -= n;
  p.totalBet += n;
  p.roundBet += n;
  G.pot += n;
  p.allIn = p.chips === 0;
}
export function split(amount, players) {
  const share = Math.floor(amount / players.length);
  players.forEach((p, i) => {
    p.chips += share + Number(i < amount % players.length);
  });
}
export function complete(G, winners, reason) {
  G.history.push('本局底池 ' + G.pot + ' 分');
  G.pot = 0;
  G.currentPlayer = null;
  G.result = { winners: winners.map((p) => p.id), reason };
}
export function pokerGame({ name, maxPlayers, width, deck, start, act }) {
  return {
    name,
    minPlayers: 2,
    maxPlayers,
    disableUndo: true,
    setup: ({ ctx }) => ({
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      pot: 0,
      history: [],
      players: Array.from({ length: ctx.numPlayers }, (_, i) => ({
        id: String(i),
        chips: 1000,
        roundBet: 0,
        totalBet: 0,
        folded: false,
        allIn: false,
        seen: false,
        cards: [],
      })),
    }),
    phases: {
      lobby: {
        start: true,
        next: 'play',
        turn: { activePlayers: ActivePlayers.ALL },
        moves: {
          ...buildLobbyMoves(),
          startGame: {
            client: false,
            move({ G, playerID, events, random }) {
              if (playerID !== '0' || !G.ready.every(Boolean))
                return INVALID_MOVE;
              G.started = true;
              G.deck = random.Shuffle(deck());
              G.dealer = String(random.Die(G.players.length) - 1);
              for (const p of G.players) p.cards = G.deck.splice(0, width);
              start(G);
              events.endPhase();
            },
          },
        },
      },
      play: {
        turn: { activePlayers: ActivePlayers.ALL },
        moves: {
          act: {
            client: false,
            move({ G, playerID }, action, value) {
              if (G.result || G.currentPlayer !== playerID) return INVALID_MOVE;
              return act(G, G.players[Number(playerID)], action, value);
            },
          },
        },
      },
    },
    endIf: ({ G }) => G.result,
    playerView({ G, playerID }) {
      const { deck, players, ...rest } = G;
      return {
        ...rest,
        players: players.map((p) => ({
          ...p,
          cards:
            (p.id === playerID && p.seen) || p.open
              ? p.cards
              : p.cards.map(() => null),
        })),
      };
    },
  };
}
export function publicSeats(G) {
  return G.players.map((p) => ({
    id: p.id,
    score: p.chips,
    active: p.id === G.currentPlayer,
    cards: p.cards,
    status:
      (p.badge ? p.badge + ' · ' : '') +
      (p.folded
        ? '已弃牌'
        : p.allIn
          ? '全下'
          : G.result
            ? '已结算'
            : p.id === G.currentPlayer
              ? '行动中'
              : '等待') +
      ' · 投入 ' +
      p.totalBet,
    detail: p.detail,
  }));
}
export function button(label, ...args) {
  return { name: 'act', label, args };
}
