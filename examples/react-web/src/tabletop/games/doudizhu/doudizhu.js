import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';
import { actionClockView, updateClocks } from '../../shared/action-clock';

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

  if (n === 2 && counts.has(16) && counts.has(17)) {
    return { type: 'rocket', rank: 17, len: 2 };
  }
  if (n === 1) return { type: 'single', rank: entries[0][0], len: 1 };
  if (n === 2 && entries[0][1] === 2) {
    return { type: 'pair', rank: entries[0][0], len: 2 };
  }
  if (n === 3 && entries[0][1] === 3) {
    return { type: 'triple', rank: entries[0][0], len: 3 };
  }
  if (n === 4 && entries[0][1] === 4) {
    return { type: 'bomb', rank: entries[0][0], len: 4 };
  }
  if (n === 4 && entries[0][1] === 3 && entries[1]?.[1] === 1) {
    return { type: 'triple_1', rank: entries[0][0], len: 4 };
  }
  if (n === 5 && entries[0][1] === 3 && entries[1]?.[1] === 2) {
    return { type: 'triple_2', rank: entries[0][0], len: 5 };
  }
  if (n === 6 && entries[0][1] === 4) {
    return { type: 'four_2_single', rank: entries[0][0], len: 6 };
  }
  if (
    n === 8 &&
    entries[0][1] === 4 &&
    entries[1]?.[1] === 2 &&
    entries[2]?.[1] === 2
  ) {
    return { type: 'four_2_pair', rank: entries[0][0], len: 8 };
  }

  if (n >= 5 && entries.every(([r, cnt]) => cnt === 1 && r <= 14)) {
    const ranks = entries.map(([r]) => r).sort((a, b) => a - b);
    if (ranks[ranks.length - 1] - ranks[0] === n - 1) {
      return { type: 'straight', rank: ranks[0], len: n };
    }
  }

  if (
    n >= 6 &&
    n % 2 === 0 &&
    entries.every(([r, cnt]) => cnt === 2 && r <= 14)
  ) {
    const ranks = entries.map(([r]) => r).sort((a, b) => a - b);
    const pairCount = n / 2;
    if (
      ranks.length === pairCount &&
      ranks[ranks.length - 1] - ranks[0] === pairCount - 1
    ) {
      return { type: 'double_straight', rank: ranks[0], len: n };
    }
  }

  const triples = entries
    .filter(([r, cnt]) => cnt >= 3 && r <= 14)
    .map(([r]) => r)
    .sort((a, b) => a - b);
  if (triples.length >= 2) {
    for (let k = triples.length; k >= 2; k--) {
      for (let startIdx = 0; startIdx <= triples.length - k; startIdx++) {
        if (triples[startIdx + k - 1] - triples[startIdx] !== k - 1) continue;
        if (n === k * 3) {
          return { type: 'airplane', rank: triples[startIdx], len: n, wing: 0 };
        }
        if (n === k * 4) {
          return {
            type: 'airplane_1',
            rank: triples[startIdx],
            len: n,
            wing: k,
          };
        }
        if (n === k * 5) {
          const used = new Set(triples.slice(startIdx, startIdx + k));
          const remOk = entries
            .filter(([r]) => !used.has(r))
            .every(([, cnt]) => cnt === 2 || cnt === 4);
          if (remOk) {
            return {
              type: 'airplane_2',
              rank: triples[startIdx],
              len: n,
              wing: k,
            };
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

/** 全面升级版提示：支持单、对、三、三带、顺子、连对、炸弹、王炸 */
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
        return byRank
          .get(r)
          .slice(0, 2)
          .map((c) => c.id);
      }
    }
  } else if (prevPlay.type === 'triple') {
    for (const r of ranksAsc) {
      if (r > prevPlay.rank && byRank.get(r).length >= 3) {
        return byRank
          .get(r)
          .slice(0, 3)
          .map((c) => c.id);
      }
    }
  } else if (prevPlay.type === 'triple_1') {
    for (const r of ranksAsc) {
      if (r > prevPlay.rank && byRank.get(r).length >= 3) {
        const kicker = sortedAsc.find((c) => c.rank !== r);
        if (kicker) {
          return [
            ...byRank
              .get(r)
              .slice(0, 3)
              .map((c) => c.id),
            kicker.id,
          ];
        }
      }
    }
  } else if (prevPlay.type === 'triple_2') {
    for (const r of ranksAsc) {
      if (r > prevPlay.rank && byRank.get(r).length >= 3) {
        const pairRank = ranksAsc.find(
          (pr) => pr !== r && byRank.get(pr).length >= 2,
        );
        if (pairRank !== undefined) {
          return [
            ...byRank
              .get(r)
              .slice(0, 3)
              .map((c) => c.id),
            ...byRank
              .get(pairRank)
              .slice(0, 2)
              .map((c) => c.id),
          ];
        }
      }
    }
  } else if (prevPlay.type === 'straight') {
    const len = prevPlay.len;
    for (let start = prevPlay.rank + 1; start + len - 1 <= 14; start++) {
      let ok = true;
      const ids = [];
      for (let r = start; r < start + len; r++) {
        if (!byRank.get(r)?.length) {
          ok = false;
          break;
        }
        ids.push(byRank.get(r)[0].id);
      }
      if (ok) return ids;
    }
  } else if (prevPlay.type === 'double_straight') {
    const pairLen = prevPlay.len / 2;
    for (let start = prevPlay.rank + 1; start + pairLen - 1 <= 14; start++) {
      let ok = true;
      const ids = [];
      for (let r = start; r < start + pairLen; r++) {
        if ((byRank.get(r)?.length ?? 0) < 2) {
          ok = false;
          break;
        }
        ids.push(byRank.get(r)[0].id, byRank.get(r)[1].id);
      }
      if (ok) return ids;
    }
  }

  for (const r of ranksAsc) {
    if (byRank.get(r).length === 4) {
      if (prevPlay.type !== 'bomb' || r > prevPlay.rank) {
        return byRank.get(r).map((c) => c.id);
      }
    }
  }
  if (byRank.has(16) && byRank.has(17)) {
    return [byRank.get(16)[0].id, byRank.get(17)[0].id];
  }
  return null;
}

/** 找出斗地主所有可出的合法提示方案，支持连续点击切换 */
export function findAllDdzHints(hand, prevPlay) {
  const asc = [...hand].sort((a, b) => a.rank - b.rank || a.id - b.id);
  const byRank = new Map();
  for (const c of asc) {
    if (!byRank.has(c.rank)) byRank.set(c.rank, []);
    byRank.get(c.rank).push(c);
  }
  const ranksAsc = [...byRank.keys()].sort((a, b) => a - b);
  const hints = [];
  const seen = new Set();
  const pushIds = (ids) => {
    if (!ids || !ids.length) return;
    const key = [...ids].sort((a, b) => a - b).join(',');
    if (!seen.has(key)) {
      seen.add(key);
      hints.push(ids);
    }
  };

  if (!prevPlay) {
    const first = findDdzHint(hand, null);
    if (first) pushIds(first);
  }
  const type = prevPlay?.type;

  if (!prevPlay || type === 'single') {
    for (const r of ranksAsc) {
      if (!prevPlay || r > prevPlay.rank) pushIds([byRank.get(r)[0].id]);
    }
  }
  if (!prevPlay || type === 'pair') {
    for (const r of ranksAsc) {
      if (byRank.get(r).length >= 2 && (!prevPlay || r > prevPlay.rank)) {
        pushIds([byRank.get(r)[0].id, byRank.get(r)[1].id]);
      }
    }
  }
  if (
    !prevPlay ||
    type === 'triple' ||
    type === 'triple_1' ||
    type === 'triple_2'
  ) {
    for (const r of ranksAsc) {
      if (byRank.get(r).length >= 3 && (!prevPlay || r > prevPlay.rank)) {
        const tri = byRank
          .get(r)
          .slice(0, 3)
          .map((c) => c.id);
        if (type === 'triple' || !prevPlay) pushIds(tri);
        if (type === 'triple_1' || !prevPlay) {
          const single = asc.find((c) => c.rank !== r && c.rank < 16);
          if (single) pushIds([...tri, single.id]);
        }
        if (type === 'triple_2' || !prevPlay) {
          const pairRank = ranksAsc.find(
            (pr) => pr !== r && byRank.get(pr).length >= 2,
          );
          if (pairRank != null) {
            pushIds([
              ...tri,
              byRank.get(pairRank)[0].id,
              byRank.get(pairRank)[1].id,
            ]);
          }
        }
      }
    }
  }
  if (type === 'straight') {
    const len = prevPlay.len;
    for (let start = prevPlay.rank + 1; start + len - 1 <= 14; start++) {
      const ids = [];
      let ok = true;
      for (let r = start; r < start + len; r++) {
        if (!byRank.has(r)) {
          ok = false;
          break;
        }
        ids.push(byRank.get(r)[0].id);
      }
      if (ok) pushIds(ids);
    }
  }
  if (type === 'double_straight') {
    const pairLen = prevPlay.len / 2;
    for (let start = prevPlay.rank + 1; start + pairLen - 1 <= 14; start++) {
      const ids = [];
      let ok = true;
      for (let r = start; r < start + pairLen; r++) {
        if ((byRank.get(r)?.length ?? 0) < 2) {
          ok = false;
          break;
        }
        ids.push(byRank.get(r)[0].id, byRank.get(r)[1].id);
      }
      if (ok) pushIds(ids);
    }
  }
  for (const r of ranksAsc) {
    if (
      byRank.get(r).length === 4 &&
      (!prevPlay || prevPlay.type !== 'bomb' || r > prevPlay.rank)
    ) {
      pushIds(byRank.get(r).map((c) => c.id));
    }
  }
  if (byRank.has(16) && byRank.has(17)) {
    pushIds([byRank.get(16)[0].id, byRank.get(17)[0].id]);
  }
  return hints;
}

/**
 * 智能划牌：从用户滑选的散乱牌中自动提取最匹配的合法牌型
 * 优先顺序：跟牌直接匹配最优压牌 > 飞机(含翅膀) > 连对 > 顺子 > 三带 > 炸弹/王炸
 */
export function smartPickDdzFromSelection(selectedCards, prevPlay = null) {
  if (!Array.isArray(selectedCards) || selectedCards.length < 3) return null;
  if (canBeatDdz(selectedCards, prevPlay)) return null;

  if (prevPlay) {
    const hints = findAllDdzHints(selectedCards, prevPlay);
    if (hints.length > 0) {
      return hints[0];
    }
    return null;
  }

  const asc = [...selectedCards].sort((a, b) => a.rank - b.rank || a.id - b.id);
  const byRank = new Map();
  for (const c of asc) {
    if (!byRank.has(c.rank)) byRank.set(c.rank, []);
    byRank.get(c.rank).push(c);
  }
  const seqRanks = [...byRank.keys()]
    .filter((r) => r >= 3 && r <= 14)
    .sort((a, b) => a - b);

  // 辅助：在候选列表里找最长连续子段
  function findLongestRun(ranks, minCount, minLen) {
    let best = null;
    let cur = [];
    for (const r of ranks) {
      if ((byRank.get(r)?.length ?? 0) >= minCount) {
        if (cur.length === 0 || cur[cur.length - 1] + 1 === r) {
          cur.push(r);
        } else {
          if (cur.length >= minLen && (!best || cur.length > best.length))
            best = [...cur];
          cur = [r];
        }
      } else {
        if (cur.length >= minLen && (!best || cur.length > best.length))
          best = [...cur];
        cur = [];
      }
    }
    if (cur.length >= minLen && (!best || cur.length > best.length))
      best = [...cur];
    return best;
  }

  // 1. 飞机（>= 2 个连续三张）
  const planeRun = findLongestRun(seqRanks, 3, 2);
  if (planeRun) {
    const ids = [];
    const used = new Set();
    for (const r of planeRun) {
      byRank
        .get(r)
        .slice(0, 3)
        .forEach((c) => {
          ids.push(c.id);
          used.add(c.id);
        });
    }
    const remPairs = [];
    const remSingles = [];
    for (const [r, arr] of byRank.entries()) {
      if (planeRun.includes(r)) continue;
      const avail = arr.filter((c) => !used.has(c.id));
      if (avail.length >= 2) remPairs.push(avail.slice(0, 2));
      avail.forEach((c) => remSingles.push(c));
    }
    if (remPairs.length >= planeRun.length) {
      for (let i = 0; i < planeRun.length; i++) {
        remPairs[i].forEach((c) => ids.push(c.id));
      }
      return ids;
    }
    if (remSingles.length >= planeRun.length) {
      for (let i = 0; i < planeRun.length; i++) {
        ids.push(remSingles[i].id);
      }
      return ids;
    }
    return ids;
  }

  // 2. 连对（>= 3 连对）
  const dblRun = findLongestRun(seqRanks, 2, 3);
  if (dblRun) {
    const ids = [];
    for (const r of dblRun) {
      byRank
        .get(r)
        .slice(0, 2)
        .forEach((c) => ids.push(c.id));
    }
    return ids;
  }

  // 3. 顺子（>= 5 张连续单牌）
  const strRun = findLongestRun(seqRanks, 1, 5);
  if (strRun) {
    return strRun.map((r) => byRank.get(r)[0].id);
  }

  // 4. 三带二 / 三带一 / 三张
  const tripleRanks = [...byRank.keys()]
    .filter((r) => byRank.get(r).length >= 3)
    .sort((a, b) => a - b);
  if (tripleRanks.length > 0) {
    const tr = tripleRanks[0];
    const ids = byRank
      .get(tr)
      .slice(0, 3)
      .map((c) => c.id);
    const otherPairs = [...byRank.entries()].filter(
      ([r, arr]) => r !== tr && arr.length >= 2,
    );
    if (otherPairs.length > 0) {
      otherPairs[0][1].slice(0, 2).forEach((c) => ids.push(c.id));
      return ids;
    }
    const otherSingles = asc.filter((c) => c.rank !== tr);
    if (otherSingles.length > 0) {
      ids.push(otherSingles[0].id);
    }
    return ids;
  }

  // 5. 炸弹 / 王炸
  for (const [, arr] of byRank.entries()) {
    if (arr.length === 4) return arr.map((c) => c.id);
  }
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
    G.players[i].tableCards = [];
    G.players[i].doubleChoice = null;
    G.players[i].playCount = 0;
  }
  G.kitty = deck.splice(0, 3);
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
        : ctx.currentPlayer != null
          ? [ctx.currentPlayer]
          : [];
  return updateClocks(G, {
    label: finished || unlimited ? null : '回合操作',
    seats,
    key: [ctx.turn, ctx.currentPlayer, G.stage, finished].join(':'),
  });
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
      actionSeconds: 60,
      stage: 'bid',
      kitty: [],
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
              G.multiplier = G.highestBid;
              G.stage = 'double';
              G.players[Number(landlordId)].hand = sortPokerHand([
                ...G.players[Number(landlordId)].hand,
                ...G.kitty,
              ]);
              for (const p of G.players) {
                p.doubleChoice = G.bots?.includes(p.id) ? 1 : null;
              }
              G.actionSeq = (G.actionSeq ?? 0) + 1;
              G.lastVoice = `bid_${score}`;
              G.lastAction = `座位${Number(landlordId) + 1} 以 ${G.highestBid} 分成为地主，进入加倍阶段`;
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
            if (!canBeatDdz(selected, activeLastPlay)) return INVALID_MOVE;
            const pattern = classifyDdzHand(selected);
            const sortedSel = sortPokerHand(selected);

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
                if (p.id === G.landlord) {
                  p.score += (landlordWon ? 2 : -2) * G.multiplier;
                } else {
                  p.score += (landlordWon ? -1 : 1) * G.multiplier;
                }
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
