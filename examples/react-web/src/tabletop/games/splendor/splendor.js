import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { COLORS, RESOURCES, DECKS, NOBLES } from './splendor-data';
import { actionClockView, updateClocks } from '../../shared/action-clock';

const tokens = (count = 0) => ({
  ...Object.fromEntries(COLORS.map((color) => [color, count])),
  gold: 0,
});

export const totalTokens = (pouch) =>
  RESOURCES.reduce((sum, color) => sum + pouch[color], 0);

export function paymentFor(player, card) {
  const payment = tokens();
  for (const color of COLORS) {
    const cost = Math.max(
      0,
      (card.requirements[color] ?? 0) - player.bonuses[color],
    );
    payment[color] = Math.min(cost, player.tokens[color]);
    payment.gold += cost - payment[color];
  }
  return payment.gold <= player.tokens.gold ? payment : null;
}

export const eligibleNobles = (player, nobles) =>
  nobles.filter((noble) =>
    COLORS.every(
      (color) => player.bonuses[color] >= (noble.requirements[color] ?? 0),
    ),
  );

function initialState({ ctx }) {
  const count = ctx.numPlayers;
  return {
    started: false,
    ready: Array(count).fill(false),
    tokens: { ...tokens({ 2: 4, 3: 5, 4: 7 }[count]), gold: 5 },
    decks: [[], [], []],
    tiers: [[], [], []],
    nobles: [],
    players: Array.from({ length: count }, (_, index) => ({
      id: String(index),
      points: 0,
      tokens: tokens(),
      bonuses: tokens(),
      cards: [],
      reserved: [],
      nobles: [],
    })),
    pending: null,
    finalRound: false,
    finished: false,
    targetPoints: 15,
    actionSeconds: 60,
    timeoutCounts: {},
    totalTimeouts: {},
    reserveCounts: {},
    actionLog: [],
    afkPlayers: [],
    pause: null,
  };
}

function pushActionLog(G, entry) {
  G.actionLog = [
    { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, ...entry },
    ...(G.actionLog ?? []),
  ].slice(0, 12);
}

function updateSplendorActionClocks({ G, ctx }) {
  if (G.pause?.status === 'paused') return G;
  const finished = G.finished === true;
  const unlimited = G.actionSeconds === 0;
  const label =
    G.pending === 'return'
      ? '归还宝石'
      : G.pending === 'noble'
        ? '选择贵族'
        : '回合操作';
  const playerID = ctx.currentPlayer;
  return updateClocks(G, {
    label: finished || unlimited ? null : label,
    seats:
      finished ||
      unlimited ||
      playerID == null ||
      G.afkPlayers?.includes(String(playerID))
        ? []
        : [playerID],
    key: [ctx.turn, playerID, G.pending ?? 'action', finished].join(':'),
  });
}

function markSplendorTimeout(G, playerID) {
  const clocks = G.actionClocks;
  const deadline = clocks?.deadlines?.[playerID];
  const legacyRoom = G.afkPlayers == null;
  if (
    !deadline ||
    deadline > Date.now() ||
    (!legacyRoom && clocks.marked?.includes(playerID))
  )
    return false;
  G.timeoutCounts = legacyRoom ? {} : { ...G.timeoutCounts };
  G.totalTimeouts = { ...(G.totalTimeouts ?? {}) };
  G.afkPlayers ??= [];
  G.timeoutCounts[playerID] = Math.min(5, (G.timeoutCounts[playerID] ?? 0) + 1);
  G.totalTimeouts[playerID] = (G.totalTimeouts[playerID] ?? 0) + 1;
  G.actionClocks = {
    ...clocks,
    marked: [...new Set([...(clocks.marked ?? []), playerID])],
  };
  return true;
}

function returnTokensToBank(G, player, count = totalTokens(player.tokens)) {
  let remaining = Math.max(0, count);
  for (const color of RESOURCES) {
    if (!remaining) break;
    const returned = Math.min(remaining, player.tokens[color] ?? 0);
    player.tokens[color] -= returned;
    G.tokens[color] += returned;
    remaining -= returned;
  }
}

function removeMarketCard(G, tier, index) {
  const card = G.tiers[tier - 1][index];
  const replacement = G.decks[tier - 1].pop() ?? null;
  G.tiers[tier - 1][index] = replacement;
  return card;
}

function receiveNoble(G, ctx, player, noble) {
  G.nobles.splice(
    G.nobles.findIndex(({ id }) => id === noble.id),
    1,
  );
  player.nobles.push(noble);
  player.points += noble.points;
  pushActionLog(G, {
    turn: ctx.turn,
    playerID: player.id,
    type: 'noble',
    noble: { id: noble.id, points: noble.points },
  });
}

function finishTurn({
  G,
  ctx,
  events,
  playerID,
  timedOut = false,
  removePlayer = false,
}) {
  G.pending = null;
  const player = G.players[Number(playerID)];
  if (!timedOut) {
    G.timeoutCounts = { ...(G.timeoutCounts ?? {}), [playerID]: 0 };
  }
  if (player.points >= (G.targetPoints ?? 15)) G.finalRound = true;
  if (G.finalRound && playerID === ctx.playOrder.at(-1)) {
    G.finished = true;
  } else if (removePlayer) {
    events.pass({ remove: true });
  } else {
    events.endTurn();
  }
}

function finishAction(context) {
  const { G, ctx, playerID } = context;
  G.timeoutCounts = { ...(G.timeoutCounts ?? {}), [playerID]: 0 };
  const player = G.players[Number(playerID)];
  if (totalTokens(player.tokens) > 10) {
    G.pending = 'return';
    return;
  }
  const nobles = eligibleNobles(player, G.nobles);
  if (nobles.length > 1) {
    G.pending = 'noble';
    return;
  }
  if (nobles.length === 1) receiveNoble(G, ctx, player, nobles[0]);
  finishTurn(context);
}

function timeoutTurn(context) {
  const { G, ctx, playerID } = context;
  if (G.pause?.status === 'paused') return INVALID_MOVE;
  if (String(ctx.currentPlayer) !== String(playerID)) return INVALID_MOVE;
  if (!markSplendorTimeout(G, String(playerID))) return INVALID_MOVE;

  const player = G.players[Number(playerID)];
  const pending = G.pending;
  if (pending === 'return') {
    returnTokensToBank(G, player, totalTokens(player.tokens) - 10);
  }
  if (pending === 'return' || pending === 'noble') {
    const noble = eligibleNobles(player, G.nobles)[0];
    if (noble) receiveNoble(G, ctx, player, noble);
  }
  pushActionLog(G, {
    turn: ctx.turn,
    playerID: String(playerID),
    type: 'timeout',
  });

  const removePlayer = (G.timeoutCounts[String(playerID)] ?? 0) >= 3;
  if (removePlayer) {
    returnTokensToBank(G, player);
    G.afkPlayers = [...new Set([...(G.afkPlayers ?? []), String(playerID)])];
  }
  if (removePlayer && ctx.playOrder.length === 1) {
    G.pending = null;
    G.finished = true;
    return;
  }
  finishTurn({ ...context, timedOut: true, removePlayer });
}

const readyUp = {
  client: false,
  ignoreStaleStateID: true,
  move({ G, playerID }) {
    if (!G.players[Number(playerID)] || G.ready[Number(playerID)])
      return INVALID_MOVE;
    G.ready[Number(playerID)] = true;
  },
};

const unready = {
  client: false,
  ignoreStaleStateID: true,
  move({ G, playerID }) {
    if (G.started || !G.players[Number(playerID)] || !G.ready[Number(playerID)])
      return INVALID_MOVE;
    G.ready[Number(playerID)] = false;
  },
};

const startGame = {
  client: false,
  move({ G, playerID, random, events }) {
    if (playerID !== '0' || !G.ready.every(Boolean)) return INVALID_MOVE;
    G.started = true;
    G.decks = DECKS.map((deck) => random.Shuffle(deck));
    G.tiers = G.decks.map((deck) => deck.splice(0, 4));
    G.nobles = random.Shuffle(NOBLES).slice(0, G.players.length + 1);
    events.endPhase();
  },
};

const playMoves = {
  takeGems(context, chosen) {
    const { G, ctx, playerID } = context;
    if (
      G.pending ||
      !Array.isArray(chosen) ||
      !chosen.length ||
      chosen.length > 3 ||
      chosen.some((color) => !COLORS.includes(color))
    )
      return INVALID_MOVE;
    const unique = [...new Set(chosen)];
    const available = COLORS.filter((color) => G.tokens[color] > 0).length;
    const singleColor = chosen.length === 2 && unique.length === 1;
    const distinct =
      chosen.length === unique.length &&
      chosen.length === Math.min(available, 3);
    if (!distinct && !singleColor) return INVALID_MOVE;
    if (unique.some((color) => G.tokens[color] < (singleColor ? 4 : 1)))
      return INVALID_MOVE;
    const player = G.players[Number(playerID)];
    for (const color of chosen) {
      G.tokens[color]--;
      player.tokens[color]++;
    }
    pushActionLog(G, {
      turn: ctx.turn,
      playerID: String(playerID),
      type: 'take',
      gems: [...chosen],
    });
    finishAction(context);
  },

  returnGems(context, chosen) {
    const { G, ctx, playerID } = context;
    const player = G.players[Number(playerID)];
    if (
      G.pending !== 'return' ||
      !Array.isArray(chosen) ||
      chosen.length !== totalTokens(player.tokens) - 10 ||
      chosen.some((color) => !RESOURCES.includes(color))
    )
      return INVALID_MOVE;
    const returned = tokens();
    for (const color of chosen) returned[color]++;
    if (RESOURCES.some((color) => returned[color] > player.tokens[color]))
      return INVALID_MOVE;
    for (const color of RESOURCES) {
      player.tokens[color] -= returned[color];
      G.tokens[color] += returned[color];
    }
    pushActionLog(G, {
      turn: ctx.turn,
      playerID: String(playerID),
      type: 'return',
      gems: [...chosen],
    });
    finishAction(context);
  },

  reserveCard(context, tier, index) {
    const { G, ctx, playerID } = context;
    if (
      G.pending ||
      !Number.isInteger(tier) ||
      !G.decks[tier - 1] ||
      !Number.isInteger(index) ||
      index < -1
    )
      return INVALID_MOVE;
    const player = G.players[Number(playerID)];
    if (player.reserved.length >= 3) return INVALID_MOVE;
    if (index === -1 ? !G.decks[tier - 1].length : !G.tiers[tier - 1][index])
      return INVALID_MOVE;
    const card =
      index === -1 ? G.decks[tier - 1].pop() : removeMarketCard(G, tier, index);
    player.reserved.push(card);
    let gotGold = false;
    if (G.tokens.gold > 0) {
      G.tokens.gold--;
      player.tokens.gold++;
      gotGold = true;
    }
    G.reserveCounts = { ...(G.reserveCounts ?? {}) };
    G.reserveCounts[String(playerID)] =
      (G.reserveCounts[String(playerID)] ?? 0) + 1;
    pushActionLog(G, {
      turn: ctx.turn,
      playerID: String(playerID),
      type: 'reserve',
      tier,
      blind: index === -1,
      card:
        index === -1
          ? null
          : {
              id: card.id,
              points: card.points,
              color: card.color,
              tier: card.tier,
            },
      gotGold,
    });
    finishAction(context);
  },

  buyCard(context, source, tier, index) {
    const { G, ctx, playerID } = context;
    if (G.pending || !Number.isInteger(index) || index < 0) return INVALID_MOVE;
    const player = G.players[Number(playerID)];
    const card =
      source === 'market' && Number.isInteger(tier)
        ? G.tiers[tier - 1]?.[index]
        : source === 'reserved'
          ? player.reserved[index]
          : null;
    if (!card) return INVALID_MOVE;
    const payment = paymentFor(player, card);
    if (!payment) return INVALID_MOVE;
    for (const color of RESOURCES) {
      player.tokens[color] -= payment[color];
      G.tokens[color] += payment[color];
    }
    player.points += card.points;
    player.bonuses[card.color]++;
    player.cards.push(card);
    player.lastPurchase = {
      card: { ...card, requirements: { ...card.requirements } },
      payment,
      turn: ctx.turn,
    };
    pushActionLog(G, {
      turn: ctx.turn,
      playerID: String(playerID),
      type: 'buy',
      source,
      card: {
        id: card.id,
        points: card.points,
        color: card.color,
        tier: card.tier,
      },
      payment,
    });
    if (source === 'reserved') player.reserved.splice(index, 1);
    else removeMarketCard(G, tier, index);
    finishAction(context);
  },

  claimNoble(context, index) {
    const { G, ctx, playerID } = context;
    const player = G.players[Number(playerID)];
    const noble = G.nobles[index];
    if (
      G.pending !== 'noble' ||
      !Number.isInteger(index) ||
      !noble ||
      !eligibleNobles(player, [noble]).length
    )
      return INVALID_MOVE;
    receiveNoble(G, ctx, player, noble);
    finishTurn(context);
  },

  passTurn(context) {
    const { G, playerID } = context;
    const player = G.players[Number(playerID)];
    if (
      G.pending ||
      COLORS.some((color) => G.tokens[color] > 0) ||
      (player.reserved.length < 3 &&
        (G.decks.some((deck) => deck.length) ||
          G.tiers.some((tier) => tier.some(Boolean)))) ||
      [...G.tiers.flat().filter(Boolean), ...player.reserved].some((card) =>
        paymentFor(player, card),
      )
    )
      return INVALID_MOVE;
    finishAction(context);
  },
};

const requestSwap = {
  client: false,
  noLimit: true,
  ignoreStaleStateID: true,
  move({ G, playerID }, targetID) {
    const from = String(playerID);
    const to = String(targetID ?? '');
    if (
      G.started ||
      G.bots?.length ||
      from === to ||
      !/^\d+$/.test(to) ||
      !G.players[Number(from)] ||
      !G.players[Number(to)]
    ) {
      return INVALID_MOVE;
    }
    return {
      ...G,
      seatSwap: { from, to },
    };
  },
};

const cancelSwap = {
  client: false,
  noLimit: true,
  ignoreStaleStateID: true,
  move({ G, playerID }) {
    const id = String(playerID);
    if (
      G.started ||
      !G.seatSwap ||
      (G.seatSwap.from !== id && G.seatSwap.to !== id)
    ) {
      return INVALID_MOVE;
    }
    return {
      ...G,
      seatSwap: null,
    };
  },
};

const recordSwap = {
  client: false,
  noLimit: true,
  ignoreStaleStateID: true,
  move({ G, playerID }, from, to, seq) {
    if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
    const ready = [...G.ready];
    ready[Number(from)] = false;
    ready[Number(to)] = false;
    return {
      ...G,
      ready,
      seatSwap: null,
      lastSeatSwap: { a: String(from), b: String(to), seq },
    };
  },
};

const recordShuffle = {
  client: false,
  noLimit: true,
  ignoreStaleStateID: true,
  move({ G, playerID }, seatMap, seq) {
    if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
    return {
      ...G,
      ready: G.ready.map(() => false),
      seatSwap: null,
      lastSeatShuffle: { map: seatMap, seq },
    };
  },
};

const syncSeats = {
  client: false,
  noLimit: true,
  ignoreStaleStateID: true,
  move({ G, playerID }, seats) {
    if (
      String(playerID) !== '0' ||
      G.started ||
      !Array.isArray(seats) ||
      seats.some((id) => !/^\d+$/.test(String(id)))
    )
      return INVALID_MOVE;
    const ready = [...G.ready];
    for (const id of seats) ready[Number(id)] = false;
    return { ...G, ready };
  },
};

const setTargetPoints = {
  client: false,
  noLimit: true,
  ignoreStaleStateID: true,
  move({ G, playerID }, points) {
    if (
      String(playerID) !== '0' ||
      G.started ||
      ![15, 18, 21].includes(points)
    ) {
      return INVALID_MOVE;
    }
    G.targetPoints = points;
  },
};

const setActionSeconds = {
  client: false,
  noLimit: true,
  ignoreStaleStateID: true,
  move({ G, playerID }, seconds) {
    if (
      String(playerID) !== '0' ||
      G.started ||
      G.finished ||
      !Number.isInteger(seconds) ||
      seconds < 0 ||
      seconds > 3600
    ) {
      return INVALID_MOVE;
    }
    G.actionSeconds = seconds;
    G.resetActionClocks = true;
  },
};

export const Splendor = {
  name: 'splendor',
  minPlayers: 2,
  maxPlayers: 4,
  disableUndo: true,
  setup: initialState,
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        readyUp,
        unready,
        startGame,
        setTargetPoints,
        setActionSeconds,
        syncSeats,
        requestSwap,
        cancelSwap,
        recordSwap,
        recordShuffle,
      },
    },
    play: {
      turn: {
        order: TurnOrder.RESET,
        onBegin: updateSplendorActionClocks,
        onMove: updateSplendorActionClocks,
      },
      moves: {
        ...Object.fromEntries(
          Object.entries(playMoves).map(([name, move]) => [
            name,
            {
              client: false,
              move(context, ...args) {
                const { G, playerID } = context;
                if (G.pause?.status === 'paused') return INVALID_MOVE;
                const deadline = G.actionClocks?.deadlines?.[playerID];
                if (deadline != null && deadline <= Date.now())
                  return INVALID_MOVE;
                return move(context, ...args);
              },
            },
          ]),
        ),
        markActionTimeouts: {
          client: false,
          noLimit: true,
          move: timeoutTurn,
        },
        setPauseState: {
          client: false,
          noLimit: true,
          move({ G, ctx, playerID }, pause) {
            if (
              String(playerID) !== String(ctx.currentPlayer) ||
              !G.started ||
              G.finished
            )
              return INVALID_MOVE;
            if (
              G.pause?.status === 'paused' &&
              pause == null &&
              G.actionClocks
            ) {
              const pausedDuration = Math.max(0, Date.now() - G.pause.pausedAt);
              G.actionClocks.deadlines = Object.fromEntries(
                Object.entries(G.actionClocks.deadlines ?? {}).map(
                  ([id, deadline]) => [id, deadline + pausedDuration],
                ),
              );
            }
            G.pause = pause;
          },
        },
        setAbandonVotes: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, votes) {
            if (String(playerID) !== '0' || !G.started || G.finished)
              return INVALID_MOVE;
            return {
              ...G,
              abandonVotes: Array.isArray(votes) && votes.length ? votes : null,
            };
          },
        },
        abandonGame: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }) {
            if (String(playerID) !== '0' || !G.started || G.finished)
              return INVALID_MOVE;
            return {
              ...G,
              pending: null,
              abandonVotes: null,
              abandoned: true,
              finished: true,
            };
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (!G.finished) return;
    const scores = G.players
      .map((player) => ({
        playerID: player.id,
        points: player.points,
        cards: player.cards.length,
        nobles: player.nobles.length,
        reserved: G.reserveCounts?.[player.id] ?? 0,
        timeouts: G.totalTimeouts?.[player.id] ?? 0,
      }))
      .sort((a, b) => b.points - a.points || a.cards - b.cards);
    const activeScores = scores.filter(
      ({ playerID }) => !G.afkPlayers?.includes(playerID),
    );
    const winners = activeScores.length
      ? activeScores
          .filter(
            (score) =>
              score.points === activeScores[0].points &&
              score.cards === activeScores[0].cards,
          )
          .map(({ playerID }) => playerID)
      : [];
    return { winners, scores, abandoned: Boolean(G.abandoned) };
  },
  playerView({ G, playerID }) {
    const {
      actionClocks: _actionClocks,
      resetActionClocks: _resetActionClocks,
      ...publicState
    } = G;
    return {
      ...publicState,
      decks: G.decks.map((deck) => ({ count: deck.length })),
      players: G.players.map((player) => ({
        ...player,
        reserved: player.id === playerID ? player.reserved : [],
        reservedCount: player.reserved.length,
      })),
      ...(G.finished ? { actionClock: null } : actionClockView(G, playerID)),
    };
  },
};
