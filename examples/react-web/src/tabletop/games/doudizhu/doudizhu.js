import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';
import { actionClockView, updateClocks } from '../../shared/action-clock';
import { chooseDdzDouble } from './bot';
import { classifyDdzHand, findAllDdzHints } from './hands';
import {
  createSeriesState,
  recordSeriesRound,
  finishSeries,
  NO_REPLY_SECONDS,
  PUBLIC_REPLY_SECONDS,
  publicReplyDeadline,
  STEP_SECONDS,
  SERIES_TARGETS,
} from '../../shared/card-series';

export {
  canBeatDdz,
  classifyDdzHand,
  findAllDdzHints,
  findDdzHint,
  smartPickDdzFromSelection,
} from './hands';

// 手牌动画、发牌音效和 AI 首叫共用同一节拍。
export const DDZ_DEAL_STEP_MS = 180;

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

export const DDZ_COUNTER_RANKS = [
  { rank: 17, label: '大王', total: 1 },
  { rank: 16, label: '小王', total: 1 },
  { rank: 15, label: '2', total: 4 },
  { rank: 14, label: 'A', total: 4 },
  { rank: 13, label: 'K', total: 4 },
  { rank: 12, label: 'Q', total: 4 },
  { rank: 11, label: 'J', total: 4 },
  { rank: 10, label: '10', total: 4 },
  { rank: 9, label: '9', total: 4 },
  { rank: 8, label: '8', total: 4 },
  { rank: 7, label: '7', total: 4 },
  { rank: 6, label: '6', total: 4 },
  { rank: 5, label: '5', total: 4 },
  { rank: 4, label: '4', total: 4 },
  { rank: 3, label: '3', total: 4 },
];

function orderedDeck() {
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
  deck.push(
    { id: id++, rank: 16, label: '小王', suit: '🃏', red: false },
    { id, rank: 17, label: '大王', suit: '👑', red: true },
  );
  return deck;
}

function createDeck(random, noShuffle) {
  const deck = orderedDeck();
  if (!noShuffle) return random.Shuffle(deck);

  // 模拟收牌后整叠切牌。每个点数随机留一叠，其余拆成散牌，最后随机切一次。
  const piles = [];
  for (let i = 0; i < 52; i += 4) {
    const sameRank = random.Shuffle(deck.slice(i, i + 4));
    piles.push(sameRank.splice(0, random.Die(4)), ...sameRank);
  }
  piles.push(...deck.slice(52));
  const packed = random.Shuffle(piles).flat();
  const cut = random.Die(54) - 1;
  return [...packed.slice(cut), ...packed.slice(0, cut)];
}

export function sortPokerHand(hand) {
  return [...hand].sort((a, b) => b.rank - a.rank || a.id - b.id);
}

// 底牌按原牌面判定，癞子不替牌。每副底牌只取一个加成。
function getKittyBonus(kitty) {
  const [high, mid, low] = sortPokerHand(kitty);
  if (mid.rank >= 16) return { label: '双王', factor: 4 };
  if (high.rank >= 16) return { label: '单王', factor: 2 };
  if (high.rank === low.rank) return { label: '三条', factor: 4 };
  if (high.rank === mid.rank || mid.rank === low.rank) {
    return { label: '对子', factor: 2 };
  }
  const straight = high.rank <= 14 && high.rank - low.rank === 2;
  const flush = high.suit === mid.suit && mid.suit === low.suit;
  if (straight && flush) return { label: '同花顺', factor: 4 };
  if (straight) return { label: '顺子', factor: 3 };
  if (flush) return { label: '同花', factor: 3 };
  return null;
}

export const DDZ_TYPE_LABEL = {
  single: '单张',
  pair: '对子',
  triple: '三张',
  triple_1: '三带一',
  triple_2: '三带二',
  straight: '顺子',
  double_straight: '连对',
  airplane: '飞机',
  airplane_1: '飞机带翅膀',
  airplane_2: '飞机带对',
  four_2_single: '四带二',
  four_2_pair: '四带两对',
  bomb: '炸弹',
  rocket: '王炸',
};

export const bidLabels = {
  call: '叫地主',
  pass: '不叫',
  rob: '抢地主',
  decline: '不抢',
};

export function bidOptions(G) {
  return G.caller == null ? ['call', 'pass'] : ['rob', 'decline'];
}

function dealRound(G, random) {
  const deck = createDeck(random, G.options?.noShuffle);
  G.wildRank = G.options?.laizi ? random.Die(13) + 2 : null;
  for (let i = 0; i < 3; i++) {
    G.players[i].hand = sortPokerHand(deck.splice(0, 17));
    G.players[i].passed = false;
    G.players[i].tableCards = [];
    G.players[i].doubleChoice = null;
    G.players[i].playCount = 0;
  }
  G.kitty = deck.splice(0, 3);
  G.kittyBonus = null;
  G.playedCards = [];
  G.stage = 'bid';
  G.firstBidder = random.Die(3) - 1;
  G.caller = null;
  G.bids = [];
  G.landlord = null;
  G.multiplier = 1;
  G.lastVoice = null;
  G.lastPlay = null;
  G.lastPlayCards = [];
  G.lastPlayer = null;
  G.passCount = 0;
  G.spring = false;
  G.winners = null;
  G.actionSeq = (G.actionSeq ?? 0) + 1;
  G.lastAction = '发牌完成，请叫地主';
}

function confirmLandlord(G, events, landlord) {
  G.landlord = landlord;
  G.kittyBonus = getKittyBonus(G.kitty);
  G.multiplier *= G.kittyBonus?.factor ?? 1;
  G.stage = 'double';
  const player = G.players[landlord];
  player.hand = sortPokerHand([...player.hand, ...G.kitty]);
  for (const p of G.players) {
    p.doubleChoice = G.bots?.includes(p.id) ? chooseDdzDouble(G, p.id) : null;
    G.multiplier *= p.doubleChoice ?? 1;
  }
  G.lastAction =
    `座位${Number(landlord) + 1} 成为地主` +
    (G.kittyBonus
      ? ` · 底牌${G.kittyBonus.label} ×${G.kittyBonus.factor}`
      : '，进入加倍阶段');
  if (G.players.every((p) => p.doubleChoice != null)) {
    G.stage = 'play';
    events.endTurn({ next: landlord });
  } else {
    events.setActivePlayers(ActivePlayers.ALL);
  }
}

function bidLandlord({ G, playerID, random, events }, action) {
  if (G.stage !== 'bid' || G.winners) return INVALID_MOVE;
  if (!bidOptions(G).includes(action)) return INVALID_MOVE;

  const pid = String(playerID);
  // Older saved rooms can enter the new auction at the current seat.
  G.bids ??= [];
  G.bids.push({ playerID: pid, action });
  if (action === 'call') G.caller = pid;
  if (G.bids.length === 3 && G.caller == null) {
    dealRound(G, random);
    G.lastAction = '无人叫地主，已重新发牌';
    events.endTurn({ next: String(G.firstBidder) });
    return;
  }

  const robs = G.bids.filter((bid) => bid.action === 'rob');
  if (action === 'rob') G.multiplier *= 2;
  G.actionSeq += 1;
  G.lastVoice = {
    call: 'Order',
    pass: 'NoOrder',
    rob: `Rob${robs.length}`,
    decline: 'NoRob',
  }[action];
  G.lastAction = `座位${Number(pid) + 1} ${bidLabels[action]}`;

  // 首圈每人行动一次。不叫者出局，只有首叫者能在被抢后再抢一次。
  if (G.bids.length < 3) {
    events.endTurn();
  } else if (G.bids.length === 3 && robs.length) {
    events.endTurn({ next: G.caller });
  } else {
    confirmLandlord(G, events, robs.at(-1)?.playerID ?? G.caller);
  }
}

const ROCKET_REPLY_SECONDS = 3;

function ddzClockView(G, playerID) {
  const view = actionClockView(G, playerID);
  // 只有行动人收到无法压牌的短时限。按同一起始时间投影，刷新也不能重置。
  if (G.actionClocks?.seconds !== NO_REPLY_SECONDS || view.actionClock)
    return view;
  return {
    ...view,
    actionSeconds: PUBLIC_REPLY_SECONDS,
    actionDeadlines: Object.fromEntries(
      Object.entries(view.actionDeadlines).map(([seat, deadline]) => [
        seat,
        publicReplyDeadline(deadline),
      ]),
    ),
  };
}

function updateDdzActionClocks({ G, ctx }) {
  const finished = Boolean(G.winners);
  const unlimited = (G.actionSeconds ?? 60) === 0;
  const currentID =
    ctx.currentPlayer == null ? null : String(ctx.currentPlayer);
  const currentPlayer = currentID == null ? null : G.players[Number(currentID)];
  const activeLastPlay =
    G.stage === 'play' && G.lastPlayer !== currentID ? G.lastPlay : null;
  let replySeconds;
  if (!finished && !G.isPaodekuai && currentPlayer && activeLastPlay) {
    if (activeLastPlay.type === 'rocket') replySeconds = ROCKET_REPLY_SECONDS;
    else if (
      findAllDdzHints(currentPlayer.hand, activeLastPlay, G.wildRank).length ===
      0
    )
      replySeconds = NO_REPLY_SECONDS;
  }
  const inactive = finished || (unlimited && replySeconds == null);
  const seats = inactive
    ? []
    : G.stage === 'double'
      ? G.players
          .filter((p) => p.doubleChoice == null && !G.bots?.includes(p.id))
          .map((p) => p.id)
      : ctx.currentPlayer == null
        ? []
        : [ctx.currentPlayer];
  return updateClocks(G, {
    seconds: replySeconds,
    label: inactive ? null : '回合操作',
    seats,
    key: [ctx.turn, ctx.currentPlayer, G.stage, finished].join(':'),
  });
}

export function roundPoints(G, id) {
  const stake = id === G.landlord ? 2 : 1;
  return (G.winners.includes(id) ? 1 : -1) * stake * G.multiplier;
}

function configureTable({ G, playerID }, key, value) {
  if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
  if (key === 'seconds' && STEP_SECONDS.includes(value)) {
    G.actionSeconds = value;
  } else if (
    (key === 'counterEnabled' && typeof value === 'boolean') ||
    (key === 'counterUses' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 99)
  ) {
    G.options[key] = value;
  } else if (key !== 'seriesTarget' || !SERIES_TARGETS.includes(value)) {
    return INVALID_MOVE;
  }
  G.settings = {
    seriesTarget: 1,
    seconds: G.actionSeconds,
    ...G.settings,
    [key]: value,
  };
}

export const Doudizhu = {
  name: 'doudizhu',
  minPlayers: 3,
  maxPlayers: 3,
  disableUndo: true,
  setup({ ctx }, options = {}) {
    const laizi = options?.laizi === true;
    const counter = {
      counterEnabled: options?.counterEnabled !== false,
      counterUses: Number.isInteger(options?.counterUses)
        ? Math.min(99, Math.max(0, options.counterUses))
        : 0,
    };
    const seconds = STEP_SECONDS.includes(options?.seconds)
      ? options.seconds
      : 60;
    const seriesTarget = SERIES_TARGETS.includes(options?.seriesTarget)
      ? options.seriesTarget
      : 1;
    return {
      options: {
        ...counter,
        laizi,
        noShuffle: options?.noShuffle === true,
      },
      wildRank: null,
      started: false,
      ready: Array.from({ length: ctx.numPlayers }, () => false),
      actionSeconds: seconds,
      settings: {
        ...counter,
        seriesTarget,
        seconds,
        ...(['easy', 'hard'].includes(options?.difficulty)
          ? { difficulty: options.difficulty }
          : {}),
      },
      series: createSeriesState(ctx.numPlayers, seriesTarget),
      stage: 'bid',
      kitty: [],
      kittyBonus: null,
      playedCards: [],
      players: Array.from({ length: 3 }, (_, i) => ({
        id: String(i),
        hand: [],
        score: 0,
        passed: false,
        tableCards: [],
        doubleChoice: null,
        playCount: 0,
      })),
      firstBidder: 0,
      caller: null,
      bids: [],
      landlord: null,
      multiplier: 1,
      lastPlay: null,
      lastPlayCards: [],
      lastPlayer: null,
      passCount: 0,
      spring: false,
      winners: null,
      lastAction: '',
      actionSeq: 0,
    };
  },
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        ...buildLobbyMoves(),
        setStepSeconds: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move(state, sec) {
            return configureTable(state, 'seconds', sec);
          },
        },
        configureTable: {
          client: false,
          ignoreStaleStateID: true,
          move: configureTable,
        },
        startGame: {
          client: false,
          move({ G, playerID, random, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            G.settings ??= { seriesTarget: 1, seconds: G.actionSeconds ?? 60 };
            G.actionSeconds = G.settings.seconds;
            G.series = createSeriesState(3, G.settings.seriesTarget);
            dealRound(G, random);
            G.started = true;
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: {
        order: { ...TurnOrder.RESET, first: ({ G }) => G.firstBidder },
        onBegin: updateDdzActionClocks,
        onMove: updateDdzActionClocks,
      },
      moves: {
        bidLandlord: {
          client: false,
          move: bidLandlord,
        },
        chooseDouble: {
          client: false,
          noLimit: true,
          move({ G, playerID, events }, factor) {
            if (G.stage !== 'double' || G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            const p = G.players[Number(pid)];
            if (!p || p.doubleChoice != null || ![1, 2, 4].includes(factor))
              return INVALID_MOVE;
            p.doubleChoice = factor;
            if (factor > 1) G.multiplier *= factor;
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastVoice = `double_${factor}`;
            G.lastAction = `座位${Number(pid) + 1} ${factor === 4 ? '超级加倍 ×4' : factor === 2 ? '加倍 ×2' : '不加倍'}`;
            if (G.players.every((pl) => pl.doubleChoice != null)) {
              G.stage = 'play';
              events.endTurn({ next: G.landlord });
            }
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
            const pattern = classifyDdzHand(
              selected,
              G.wildRank,
              activeLastPlay,
            );
            if (!pattern) return INVALID_MOVE;
            const sortedSel = sortPokerHand(selected);

            // 早期存档只有剩余手牌。仅在服务端确认有效出牌后，用完整牌组
            // 减去三家手牌补齐已出牌；无历史次数时避免误判反春天。
            if (!Array.isArray(G.playedCards)) {
              const held = new Set(
                G.players.flatMap((p) => p.hand.map((c) => c.id)),
              );
              G.playedCards = orderedDeck().filter((c) => !held.has(c.id));
            }
            for (const p of G.players) {
              if (p.playCount == null) {
                const missing = (p.id === G.landlord ? 20 : 17) - p.hand.length;
                p.playCount = Math.max(0, Math.min(2, missing));
              }
            }
            player.hand = player.hand.filter((c) => !idSet.has(c.id));
            player.playCount += 1;
            for (const p of G.players) {
              p.passed = false;
              if (p.id === pid) p.tableCards = sortedSel;
              else if (G.lastPlayer === pid) p.tableCards = [];
            }
            G.playedCards.push(...sortedSel);
            G.lastPlay = pattern;
            G.lastPlayCards = sortedSel;
            G.lastPlayer = pid;
            G.passCount = 0;
            if (pattern.type === 'bomb' || pattern.type === 'rocket') {
              G.multiplier *= 2;
            }
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastVoice = null;
            G.lastAction = `${DDZ_TYPE_LABEL[pattern.type] ?? '出牌'}`;

            if (player.hand.length === 0) {
              const landlordWon = pid === G.landlord;
              const landlordPlayer = G.players[Number(G.landlord)];
              const farmers = G.players.filter((p) => p.id !== G.landlord);
              const isSpring = landlordWon
                ? farmers.every((f) => f.playCount === 0)
                : landlordPlayer.playCount <= 1;
              if (isSpring) {
                G.spring = true;
                G.multiplier *= 2;
              }
              G.winners = landlordWon ? [G.landlord] : farmers.map((p) => p.id);
              for (const p of G.players) {
                p.score += roundPoints(G, p.id);
              }
              G.lastAction = `${landlordWon ? '地主获胜' : '农民获胜'}${isSpring ? ' · 🌸 春天 ×2' : ''}`;
              G.handResult = {
                winners: G.winners,
                reason: `${landlordWon ? '地主胜出' : '农民胜出'}${isSpring ? '（🌸春天 ×2）' : ''}`,
              };
              G.actionClocks = {
                key: 'between',
                label: null,
                deadlines: {},
                marked: [],
              };
              recordSeriesRound(G, G.handResult, G.players);
              if (G.series.finished) finishSeries(G);
              else events.setPhase('between');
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
            G.players[Number(pid)].tableCards = [];
            G.passCount += 1;
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastVoice = null;
            G.lastAction = `座位${Number(pid) + 1} 不出`;
            if (G.passCount >= 2) {
              G.lastPlay = null;
              G.lastPlayCards = [];
              G.passCount = 0;
              for (const p of G.players) {
                p.passed = false;
                p.tableCards = [];
              }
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
            events.endTurn({ next: String(G.firstBidder) });
          },
        },
      },
    },
    between: {
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        nextHand: {
          client: false,
          move({ G, playerID, random, events, ctx }) {
            if (String(playerID) !== '0' || !G.handResult || G.series.finished)
              return INVALID_MOVE;
            const fresh = Doudizhu.setup({ ctx }, G.options);
            Object.assign(fresh, {
              settings: G.settings,
              series: { ...G.series, round: G.series.round + 1 },
              ready: G.ready,
              started: true,
              actionSeconds: G.settings?.seconds ?? 60,
            });
            if (G.bots) fresh.bots = G.bots;
            dealRound(fresh, random);
            events.setPhase('play');
            return fresh;
          },
        },
        finishSeries: {
          client: false,
          move({ G, playerID }) {
            if (String(playerID) !== '0' || !G.handResult) return INVALID_MOVE;
            finishSeries(G);
          },
        },
      },
    },
  },
  endIf({ G }) {
    return G.finalResult;
  },
  playerView({ G, playerID }) {
    const id = String(playerID);
    const {
      actionClocks: _actionClocks,
      resetActionClocks: _resetActionClocks,
      playHistory: _playHistory,
      ...publicState
    } = G;
    return {
      ...publicState,
      playedCards: G.playedCards ?? [],
      kitty: G.stage !== 'bid' || G.winners ? G.kitty : [],
      players: G.players.map((p) => ({
        ...p,
        hand: p.id === id || G.winners ? p.hand : [],
        handCount: p.hand.length,
      })),
      ...(G.winners ? { actionClock: null } : ddzClockView(G, playerID)),
    };
  },
};
