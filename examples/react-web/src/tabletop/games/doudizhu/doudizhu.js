import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';
import { actionClockView, updateClocks } from '../../shared/action-clock';
import { chooseDdzDouble } from './bot';
import { classifyDdzHand } from './hands';

export {
  canBeatDdz,
  classifyDdzHand,
  findAllDdzHints,
  findDdzHint,
  smartPickDdzFromSelection,
} from './hands';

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

function createDeck(random, noShuffle) {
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

function dealRound(G, random) {
  G.dealSeq = (G.dealSeq ?? 0) + 1;
  const deck = createDeck(random, G.options?.noShuffle);
  G.wildRank = G.options?.laizi ? random.Die(13) + 2 : null;
  G.playHistory = [];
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
  G.highestBid = 0;
  G.highestBidder = null;
  G.bidCount = 0;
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
  G.lastAction = '发牌完成，请依次叫分抢地主';
}

function updateDdzActionClocks({ G, ctx }) {
  const finished = Boolean(G.winners);
  const unlimited = (G.actionSeconds ?? 60) === 0;
  const seats =
    finished || unlimited
      ? []
      : G.stage === 'double'
        ? G.players
            .filter((p) => p.doubleChoice == null && !G.bots?.includes(p.id))
            .map((p) => p.id)
        : ctx.currentPlayer == null
          ? []
          : [ctx.currentPlayer];
  return updateClocks(G, {
    label: finished || unlimited ? null : '回合操作',
    seats,
    key: [ctx.turn, ctx.currentPlayer, G.stage, finished].join(':'),
  });
}

export function roundPoints(G, id) {
  const stake = id === G.landlord ? 2 : 1;
  return (G.winners.includes(id) ? 1 : -1) * stake * G.multiplier;
}

export const Doudizhu = {
  name: 'doudizhu',
  minPlayers: 3,
  maxPlayers: 3,
  disableUndo: true,
  setup({ ctx }, options) {
    const laizi = options?.laizi === true;
    return {
      options: {
        laizi,
        noShuffle: options?.noShuffle === true,
        botLevel:
          !laizi && options?.botLevel === 'douzero' ? 'douzero' : 'normal',
      },
      wildRank: null,
      playHistory: [],
      started: false,
      ready: Array.from({ length: ctx.numPlayers }, () => false),
      actionSeconds: 60,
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
      highestBid: 0,
      highestBidder: null,
      bidCount: 0,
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
          move({ G, playerID }, sec) {
            if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
            if (![0, 30, 60, 90].includes(sec)) return INVALID_MOVE;
            G.actionSeconds = sec;
          },
        },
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
      turn: {
        order: TurnOrder.RESET,
        onBegin: updateDdzActionClocks,
        onMove: updateDdzActionClocks,
      },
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
                dealRound(G, random);
                G.lastAction = '无人叫地主，已重新发牌';
                events.endTurn({ next: '0' });
                return;
              }
              const landlordId = G.highestBidder;
              G.landlord = landlordId;
              const bonus = getKittyBonus(G.kitty);
              G.kittyBonus = bonus;
              G.multiplier = G.highestBid * (bonus?.factor ?? 1);
              G.stage = 'double';
              G.players[Number(landlordId)].hand = sortPokerHand([
                ...G.players[Number(landlordId)].hand,
                ...G.kitty,
              ]);
              for (const p of G.players) {
                p.doubleChoice = G.bots?.includes(p.id)
                  ? chooseDdzDouble(G, p.id)
                  : null;
                G.multiplier *= p.doubleChoice ?? 1;
              }
              G.actionSeq = (G.actionSeq ?? 0) + 1;
              G.lastVoice = `bid_${score}`;
              G.lastAction =
                `座位${Number(landlordId) + 1} 以 ${G.highestBid} 分成为地主` +
                (bonus
                  ? ` · 底牌${bonus.label} ×${bonus.factor}`
                  : '，进入加倍阶段');
              if (G.players.every((p) => p.doubleChoice != null)) {
                G.stage = 'play';
                events.endTurn({ next: landlordId });
              } else {
                events.setActivePlayers(ActivePlayers.ALL);
              }
              return;
            }
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastVoice = `bid_${score}`;
            G.lastAction =
              score === 0
                ? `座位${Number(pid) + 1} 不叫`
                : `座位${Number(pid) + 1} 叫 ${score} 分`;
            events.endTurn();
          },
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

            player.hand = player.hand.filter((c) => !idSet.has(c.id));
            player.playCount += 1;
            for (const p of G.players) {
              p.passed = false;
              if (p.id === pid) p.tableCards = sortedSel;
              else if (G.lastPlayer === pid) p.tableCards = [];
            }
            G.playedCards.push(...sortedSel);
            G.playHistory?.push(sortedSel.map((c) => c.rank));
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
            G.playHistory?.push([]);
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
      reason: `${G.winners.includes(G.landlord) ? '地主胜出' : '农民胜出'}${G.spring ? '（🌸春天 ×2）' : ''}`,
    };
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
      kitty: G.stage !== 'bid' || G.winners ? G.kitty : [],
      players: G.players.map((p) => ({
        ...p,
        hand: p.id === id || G.winners ? p.hand : [],
        handCount: p.hand.length,
      })),
      ...(G.winners ? { actionClock: null } : actionClockView(G, playerID)),
    };
  },
};
