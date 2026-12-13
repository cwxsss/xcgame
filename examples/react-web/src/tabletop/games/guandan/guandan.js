import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';
import { actionClockView, updateClocks } from '../../shared/action-clock';

const SUITS = ['♠', '♥', '♣', '♦'];
const LEVEL_LABELS = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

export const GD_TYPE_LABEL = {
  single: '单张',
  pair: '对子',
  triple: '三同张',
  full_house: '三带二',
  straight: '顺子',
  tube: '木板',
  plate: '钢板',
  bomb: '炸弹',
  straight_flush: '同花顺',
  king_bomb: '天王炸',
};

const GD_COUNTER_RANKS = [
  { rank: 17, label: '大王', total: 2 },
  { rank: 16, label: '小王', total: 2 },
  { rank: 14, label: 'A', total: 8 },
  { rank: 13, label: 'K', total: 8 },
  { rank: 12, label: 'Q', total: 8 },
  { rank: 11, label: 'J', total: 8 },
  { rank: 10, label: '10', total: 8 },
  { rank: 9, label: '9', total: 8 },
  { rank: 8, label: '8', total: 8 },
  { rank: 7, label: '7', total: 8 },
  { rank: 6, label: '6', total: 8 },
  { rank: 5, label: '5', total: 8 },
  { rank: 4, label: '4', total: 8 },
  { rank: 3, label: '3', total: 8 },
  { rank: 2, label: '2', total: 8 },
];

// 逢人配单独计数，普通级牌只剩三种花色、共六张。
export function guandanCounter(level, hand, playedRanks = [], playedWilds = 0) {
  const counts = new Map(
    GD_COUNTER_RANKS.map(({ rank, total }) => [rank, total]),
  );
  let stars = 2 - playedWilds;
  for (const rank of playedRanks) counts.set(rank, counts.get(rank) - 1);
  for (const card of hand) {
    counts.set(card.rank, counts.get(card.rank) - 1);
    if (isWildCard(card, level)) stars--;
  }
  const regular = GD_COUNTER_RANKS.map(({ rank, label }) => ({
    rank,
    label: label.replace('王', ''),
    left: counts.get(rank) - (rank === level ? stars : 0),
  }));
  return [
    { rank: 'wild', label: '★', left: stars },
    ...regular.filter(({ rank }) => rank >= 16 || rank === level),
    ...regular.filter(({ rank }) => rank < 16 && rank !== level),
  ];
}

function createGuandanDeck(random) {
  const deck = [];
  let id = 1;
  for (let copy = 0; copy < 2; copy++) {
    for (let r = 2; r <= 14; r++) {
      for (const s of SUITS) {
        deck.push({
          id: id++,
          rank: r,
          label: LEVEL_LABELS[r],
          suit: s,
          red: s === '♥' || s === '♦',
        });
      }
    }
    deck.push({ id: id++, rank: 16, label: '小王', suit: '🃏', red: false });
    deck.push({ id: id++, rank: 17, label: '大王', suit: '👑', red: true });
  }
  return random.Shuffle(deck);
}

export function cardWeight(card, levelRank) {
  if (card.rank >= 16) return card.rank;
  if (card.rank === levelRank) return 15;
  return card.rank;
}

export function isWildCard(card, levelRank) {
  return card.suit === '♥' && card.rank === levelRank;
}

export function sortGuandanHand(hand, levelRank) {
  return [...hand].sort(
    (a, b) =>
      cardWeight(b, levelRank) - cardWeight(a, levelRank) ||
      (isWildCard(b, levelRank) ? 1 : 0) - (isWildCard(a, levelRank) ? 1 : 0) ||
      a.id - b.id,
  );
}

/** 识别无百搭的固定牌型：返回 { type, power, mainRank, len } */
function classifyPlainGuandan(cards, levelRank) {
  const n = cards.length;
  if (n === 0) return null;

  // 天王炸（4张王）
  if (n === 4 && cards.every((c) => c.rank >= 16)) {
    return { type: 'king_bomb', power: 100, mainRank: 17, len: 4 };
  }

  const wCounts = new Map();
  for (const c of cards) {
    const w = cardWeight(c, levelRank);
    wCounts.set(w, (wCounts.get(w) ?? 0) + 1);
  }
  const entries = [...wCounts.entries()].sort(
    (a, b) => b[1] - a[1] || b[0] - a[0],
  );

  if (n === 1)
    return { type: 'single', power: 1, mainRank: entries[0][0], len: 1 };
  if (n === 2 && entries[0][1] === 2) {
    return { type: 'pair', power: 1, mainRank: entries[0][0], len: 2 };
  }
  if (n === 3 && entries[0][1] === 3) {
    return { type: 'triple', power: 1, mainRank: entries[0][0], len: 3 };
  }
  if (n === 5 && entries[0][1] === 3 && entries[1]?.[1] === 2) {
    return { type: 'full_house', power: 1, mainRank: entries[0][0], len: 5 };
  }

  // 炸弹（4~8张同点数，不含王）
  if (n >= 4 && entries.length === 1 && entries[0][0] < 16) {
    // 4炸 power=10, 5炸 power=20, 同花顺 power=30, 6炸 power=40, 7炸=50, 8炸=60
    const power =
      n === 4 ? 10 : n === 5 ? 20 : n === 6 ? 40 : n === 7 ? 50 : 60;
    return { type: 'bomb', power, mainRank: entries[0][0], len: n };
  }

  // 5张顺子 / 同花顺（按自然点数 2..14，且 A 可作 1 构成 A2345）
  if (n === 5 && cards.every((c) => c.rank <= 14)) {
    const ranks = cards.map((c) => c.rank).sort((a, b) => a - b);
    const unique = new Set(ranks).size === 5;
    if (unique) {
      let straightStart = null;
      if (ranks[4] - ranks[0] === 4) straightStart = ranks[0];
      else if (ranks.join(',') === '2,3,4,5,14') straightStart = 1;
      if (straightStart !== null) {
        const sameSuit = new Set(cards.map((c) => c.suit)).size === 1;
        if (sameSuit) {
          return {
            type: 'straight_flush',
            power: 30,
            mainRank: straightStart,
            len: 5,
          };
        }
        return { type: 'straight', power: 1, mainRank: straightStart, len: 5 };
      }
    }
  }

  // 三连对（木板：固定 6 张，3 个连续对子）
  if (n === 6 && cards.every((c) => c.rank <= 14)) {
    const rCounts = new Map();
    for (const c of cards) rCounts.set(c.rank, (rCounts.get(c.rank) ?? 0) + 1);
    const rEntries = [...rCounts.entries()];
    if (rEntries.length === 3 && rEntries.every(([, cnt]) => cnt === 2)) {
      const rs = rEntries.map(([r]) => r).sort((a, b) => a - b);
      if (rs[2] - rs[0] === 2) {
        return { type: 'tube', power: 1, mainRank: rs[0], len: 6 };
      }
      if (rs.join(',') === '2,3,14') {
        return { type: 'tube', power: 1, mainRank: 1, len: 6 };
      }
    }
    // 钢板（二连三：固定 6 张，2 个连续三张）
    if (rEntries.length === 2 && rEntries.every(([, cnt]) => cnt === 3)) {
      const rs = rEntries.map(([r]) => r).sort((a, b) => a - b);
      if (rs[1] - rs[0] === 1) {
        return { type: 'plate', power: 1, mainRank: rs[0], len: 6 };
      }
      if (rs.join(',') === '2,14') {
        return { type: 'plate', power: 1, mainRank: 1, len: 6 };
      }
    }
  }

  return null;
}

/** 含逢人配（最多2张）的掼蛋牌型识别，取最大压制力 */
export function classifyGuandanHand(cards, levelRank) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  const wilds = cards.filter((c) => isWildCard(c, levelRank));
  const normals = cards.filter((c) => !isWildCard(c, levelRank));

  if (wilds.length === 0 || cards.length === 1) {
    return classifyPlainGuandan(cards, levelRank);
  }

  // 生成候选替代牌（普通牌中出现过的点数 + 同花顺可能用到的相邻点数）
  const candidateRanks = new Set(
    normals.filter((c) => c.rank <= 14).map((c) => c.rank),
  );
  for (const c of normals) {
    if (c.rank <= 14) {
      for (let d = -2; d <= 2; d++) {
        const nr = c.rank + d;
        if (nr >= 2 && nr <= 14) candidateRanks.add(nr);
      }
    }
  }
  if (candidateRanks.size === 0) candidateRanks.add(levelRank);
  const candidateSuits = normals.length
    ? [...new Set(normals.map((c) => c.suit).filter((s) => SUITS.includes(s)))]
    : ['♠'];
  if (candidateSuits.length === 0) candidateSuits.push('♠');

  const subs = [];
  for (const r of candidateRanks) {
    for (const s of candidateSuits) {
      subs.push({
        rank: r,
        suit: s,
        label: LEVEL_LABELS[r],
        red: s === '♥' || s === '♦',
      });
    }
  }

  let best = null;
  function pickBetter(a, b) {
    if (!a) return b;
    if (b.power !== a.power) return b.power > a.power ? b : a;
    return b.mainRank > a.mainRank ? b : a;
  }

  if (wilds.length === 1) {
    for (const s1 of subs) {
      const res = classifyPlainGuandan([...normals, s1], levelRank);
      if (res) best = pickBetter(best, res);
    }
  } else {
    for (let i = 0; i < subs.length; i++) {
      for (let j = i; j < subs.length; j++) {
        const res = classifyPlainGuandan(
          [...normals, subs[i], subs[j]],
          levelRank,
        );
        if (res) best = pickBetter(best, res);
      }
    }
  }
  return best;
}

export function canBeatGuandan(nextCards, prevPlay, levelRank) {
  const next = classifyGuandanHand(nextCards, levelRank);
  if (!next) return false;
  if (!prevPlay) return true;
  if (next.power > prevPlay.power) return true;
  if (next.power < prevPlay.power) return false;
  // 同为普通牌型时需同类型同长度
  if (next.power === 1) {
    return (
      next.type === prevPlay.type &&
      next.len === prevPlay.len &&
      next.mainRank > prevPlay.mainRank
    );
  }
  // 同等级炸弹比点数
  return next.mainRank > prevPlay.mainRank;
}

export function findGuandanHint(hand, prevPlay, levelRank) {
  if (!hand.length) return null;
  const asc = [...hand].sort(
    (a, b) => cardWeight(a, levelRank) - cardWeight(b, levelRank),
  );
  if (!prevPlay) return [asc[0].id];

  const byWeight = new Map();
  for (const c of asc) {
    const w = cardWeight(c, levelRank);
    if (!byWeight.has(w)) byWeight.set(w, []);
    byWeight.get(w).push(c);
  }
  const weightsAsc = [...byWeight.keys()].sort((a, b) => a - b);

  if (prevPlay.power === 1) {
    if (prevPlay.type === 'single') {
      const found = asc.find(
        (c) => cardWeight(c, levelRank) > prevPlay.mainRank,
      );
      if (found) return [found.id];
    } else if (prevPlay.type === 'pair') {
      for (const w of weightsAsc) {
        if (w > prevPlay.mainRank && byWeight.get(w).length >= 2) {
          return byWeight
            .get(w)
            .slice(0, 2)
            .map((c) => c.id);
        }
      }
    } else if (prevPlay.type === 'triple') {
      for (const w of weightsAsc) {
        if (w > prevPlay.mainRank && byWeight.get(w).length >= 3) {
          return byWeight
            .get(w)
            .slice(0, 3)
            .map((c) => c.id);
        }
      }
    }
  }

  // 尝试炸弹
  for (const w of weightsAsc) {
    if (w >= 16) continue;
    const len = byWeight.get(w).length;
    if (len >= 4) {
      const candidate = byWeight.get(w);
      if (canBeatGuandan(candidate, prevPlay, levelRank)) {
        return candidate.map((c) => c.id);
      }
    }
  }
  // 天王炸
  const kings = asc.filter((c) => c.rank >= 16);
  if (kings.length === 4) return kings.map((c) => c.id);
  return null;
}

/** 查找手中所有 5 张同花顺（支持红心逢人配） */
export function findStraightFlushes(hand, levelRank) {
  const wilds = hand.filter((c) => isWildCard(c, levelRank));
  const normals = hand.filter((c) => !isWildCard(c, levelRank) && c.rank <= 14);
  const results = [];
  const seen = new Set();

  for (const suit of SUITS) {
    const suitCards = normals.filter((c) => c.suit === suit);
    const byRank = new Map();
    for (const c of suitCards) {
      if (!byRank.has(c.rank)) byRank.set(c.rank, c);
    }
    for (let start = 1; start <= 10; start++) {
      const picked = [];
      let missing = 0;
      for (let i = 0; i < 5; i++) {
        const r = start + i === 1 ? 14 : start + i;
        if (byRank.has(r)) {
          picked.push(byRank.get(r));
        } else {
          missing++;
        }
      }
      if (missing <= wilds.length && picked.length >= 3) {
        const full = [...picked, ...wilds.slice(0, missing)];
        const ids = full.map((c) => c.id).sort((a, b) => a - b);
        const key = ids.join(',');
        if (!seen.has(key)) {
          seen.add(key);
          results.push(ids);
        }
      }
    }
  }
  return results;
}

/** 找出所有能压过 prevPlay 的合法出牌提示列表，支持循环点击切换 */
export function findAllGuandanHints(hand, prevPlay, levelRank) {
  const asc = [...hand].sort(
    (a, b) =>
      cardWeight(a, levelRank) - cardWeight(b, levelRank) || a.id - b.id,
  );
  if (asc.length === 0) return [];
  const hints = [];
  const seen = new Set();
  const pushHint = (cards) => {
    if (!cards || !cards.length) return;
    const ids = cards.map((c) => c.id);
    const key = [...ids].sort((a, b) => a - b).join(',');
    if (!seen.has(key)) {
      seen.add(key);
      hints.push(ids);
    }
  };

  if (!prevPlay) {
    // 领出时优先推荐单张、对子、三同张、三带二、同花顺
    const first = findGuandanHint(hand, null, levelRank);
    if (first) pushHint(hand.filter((c) => first.includes(c.id)));
  }

  const byWeight = new Map();
  for (const c of asc) {
    const w = cardWeight(c, levelRank);
    if (!byWeight.has(w)) byWeight.set(w, []);
    byWeight.get(w).push(c);
  }
  const weightsAsc = [...byWeight.keys()].sort((a, b) => a - b);

  const targetType = prevPlay?.type;
  if (!prevPlay || targetType === 'single') {
    for (const c of asc) {
      if (canBeatGuandan([c], prevPlay, levelRank)) pushHint([c]);
    }
  }
  if (!prevPlay || targetType === 'pair') {
    for (const w of weightsAsc) {
      const group = byWeight.get(w);
      if (group.length >= 2) {
        const cand = group.slice(0, 2);
        if (canBeatGuandan(cand, prevPlay, levelRank)) pushHint(cand);
      }
    }
  }
  if (!prevPlay || targetType === 'triple') {
    for (const w of weightsAsc) {
      const group = byWeight.get(w);
      if (group.length >= 3) {
        const cand = group.slice(0, 3);
        if (canBeatGuandan(cand, prevPlay, levelRank)) pushHint(cand);
      }
    }
  }
  if (!prevPlay || targetType === 'full_house') {
    for (const w of weightsAsc) {
      if (w >= 16) continue;
      const g3 = byWeight.get(w);
      if (g3.length >= 3) {
        for (const pw of weightsAsc) {
          if (pw === w || pw >= 16) continue;
          const g2 = byWeight.get(pw);
          if (g2.length >= 2) {
            const cand = [...g3.slice(0, 3), ...g2.slice(0, 2)];
            if (canBeatGuandan(cand, prevPlay, levelRank)) {
              pushHint(cand);
              break;
            }
          }
        }
      }
    }
  }
  if (!prevPlay || targetType === 'straight') {
    const normals = asc.filter((c) => c.rank <= 14);
    const byRank = new Map();
    for (const c of normals) {
      if (!byRank.has(c.rank)) byRank.set(c.rank, c);
    }
    for (let s = 1; s <= 10; s++) {
      const cand = [];
      let ok = true;
      for (let i = 0; i < 5; i++) {
        const r = s + i === 1 ? 14 : s + i;
        if (!byRank.has(r)) {
          ok = false;
          break;
        }
        cand.push(byRank.get(r));
      }
      if (ok && canBeatGuandan(cand, prevPlay, levelRank)) pushHint(cand);
    }
  }
  // 同花顺候选
  for (const sfIds of findStraightFlushes(hand, levelRank)) {
    const cand = hand.filter((c) => sfIds.includes(c.id));
    if (canBeatGuandan(cand, prevPlay, levelRank)) pushHint(cand);
  }
  // 炸弹候选（按张数和大小递增）
  for (let bombLen = 4; bombLen <= 8; bombLen++) {
    for (const w of weightsAsc) {
      if (w >= 16) continue;
      const g = byWeight.get(w);
      if (g.length === bombLen) {
        if (canBeatGuandan(g, prevPlay, levelRank)) pushHint(g);
      }
    }
  }
  // 天王炸
  const kings = asc.filter((c) => c.rank >= 16);
  if (kings.length === 4 && canBeatGuandan(kings, prevPlay, levelRank)) {
    pushHint(kings);
  }
  return hints;
}

function updateGuandanClocks({ G, ctx }) {
  const finished = Boolean(G.winners) || Boolean(G.roundWinners);
  const unlimited = (G.actionSeconds ?? 30) === 0;
  const pid = ctx.currentPlayer;
  const timed = updateClocks(
    { ...G, actionSeconds: G.actionSeconds ?? 30 },
    {
      label: finished || unlimited ? null : '出牌',
      seats: finished || unlimited || pid == null ? [] : [pid],
      key: [G.round, ctx.turn, pid, finished].join(':'),
    },
  );
  // 机器人只展示回合时间，不加入真人超时判罚队列。
  const botTurn = !finished && !unlimited && G.bots?.includes(pid);
  const sameTurn = G.actionClocks?.key === timed.actionClocks.key;
  timed.botTurnEndsAt = botTurn
    ? (sameTurn && G.botTurnEndsAt) || Date.now() + timed.actionSeconds * 1000
    : null;
  return timed;
}

function dealGuandanRound(G, random) {
  const deck = createGuandanDeck(random);
  const lvl = G.levels[G.bankerTeam] ?? 2;
  G.levelRank = lvl;
  for (let i = 0; i < 4; i++) {
    G.players[i].hand = sortGuandanHand(deck.splice(0, 27), lvl);
    G.players[i].passed = false;
  }
  G.tablePlays = {};
  G.playedRanks = [];
  G.playedWilds = 0;
  G.finishOrder = [];
  G.lastPlay = null;
  G.lastPlayCards = [];
  G.lastPlayer = null;
  G.roundWinners = null;
  G.winners = null;
  G.lastAction = `第 ${G.round} 局开始 · 打 ${LEVEL_LABELS[lvl]}（红心${LEVEL_LABELS[lvl]}为逢人配）`;
}

function nextActiveSeat(G, fromId) {
  let idx = (Number(fromId) + 1) % 4;
  for (let i = 0; i < 4; i++) {
    if (G.players[idx].hand.length > 0) return String(idx);
    idx = (idx + 1) % 4;
  }
  return String(fromId);
}

function playGuandanCards({ G, playerID, events }, cardIds) {
  if (G.roundWinners || G.winners || !Array.isArray(cardIds))
    return INVALID_MOVE;
  const pid = String(playerID);
  const player = G.players[Number(pid)];
  if (!player) return INVALID_MOVE;
  const idSet = new Set(cardIds);
  if (idSet.size !== cardIds.length || cardIds.length === 0)
    return INVALID_MOVE;
  const selected = player.hand.filter((c) => idSet.has(c.id));
  if (selected.length !== cardIds.length) return INVALID_MOVE;

  const activeLast = G.lastPlayer === pid ? null : G.lastPlay;
  if (!canBeatGuandan(selected, activeLast, G.levelRank)) return INVALID_MOVE;

  player.hand = player.hand.filter((c) => !idSet.has(c.id));
  for (const p of G.players) p.passed = false;
  G.lastPlay = classifyGuandanHand(selected, G.levelRank);
  G.lastPlayCards = sortGuandanHand(selected, G.levelRank);
  if (!G.tablePlays) G.tablePlays = {};
  G.tablePlays[pid] = G.lastPlayCards;
  if (!G.playedRanks) G.playedRanks = [];
  G.playedRanks.push(...selected.map((card) => card.rank));
  G.playedWilds =
    (G.playedWilds ?? 0) +
    selected.filter((card) => isWildCard(card, G.levelRank)).length;
  G.lastPlayer = pid;
  G.lastPlayKind = G.lastPlay?.type ?? 'play';
  G.actionSeq = (G.actionSeq ?? 0) + 1;
  G.lastAction = `座位${Number(pid) + 1} 出牌`;

  if (player.hand.length === 0) {
    G.finishOrder.push(pid);
    const myTeam = player.team;
    const partnerId = String((Number(pid) + 2) % 4);
    const partnerFinished = G.players[Number(partnerId)].hand.length === 0;

    if (partnerFinished) {
      const remaining = G.players
        .filter((p) => p.hand.length > 0)
        .map((p) => p.id);
      G.finishOrder.push(...remaining);
      const secondId = G.finishOrder[1];
      const thirdId = G.finishOrder[2];
      const upgrade =
        G.players[Number(secondId)].team === myTeam
          ? 3
          : G.players[Number(thirdId)].team === myTeam
            ? 2
            : 1;
      G.bankerTeam = myTeam;
      const nextLevel = G.levels[myTeam] + upgrade;
      G.roundWinners = G.players
        .filter((p) => p.team === myTeam)
        .map((p) => p.id);

      if (G.mode === 'quick' || nextLevel > 14) {
        G.levels[myTeam] = Math.min(14, nextLevel);
        G.winners = G.roundWinners;
        G.lastAction = `${myTeam === 'red' ? '红队' : '蓝队'} 升 ${upgrade} 级并夺得最终胜利！`;
      } else {
        G.levels[myTeam] = nextLevel;
        G.lastAction = `本局 ${myTeam === 'red' ? '红队' : '蓝队'} 胜出，升 ${upgrade} 级至打 ${LEVEL_LABELS[nextLevel]}！`;
      }
      return;
    }
    G.lastAction = `座位${Number(pid) + 1} 已出完（第 ${G.finishOrder.length} 游）`;
  }

  events.endTurn({ next: nextActiveSeat(G, pid) });
}

function passGuandanTurn({ G, playerID, events }) {
  if (G.roundWinners || G.winners) return INVALID_MOVE;
  const pid = String(playerID);
  if (!G.players[Number(pid)] || !G.lastPlay || G.lastPlayer === pid)
    return INVALID_MOVE;
  G.players[Number(pid)].passed = true;
  if (!G.tablePlays) G.tablePlays = {};
  G.tablePlays[pid] = [];
  G.lastPlayKind = 'pass';
  G.actionSeq = (G.actionSeq ?? 0) + 1;
  G.lastAction = `座位${Number(pid) + 1} 不要`;

  const nextId = nextActiveSeat(G, pid);
  if (nextId === G.lastPlayer) {
    G.lastPlay = null;
    G.tablePlays = {};
    G.lastPlayCards = [];
    events.endTurn({ next: nextId });
    return;
  }
  const lastFinisher = G.players[Number(G.lastPlayer)];
  const alivePlayers = G.players.filter((p) => p.hand.length > 0);
  if (lastFinisher.hand.length === 0 && alivePlayers.every((p) => p.passed)) {
    const partnerId = String((Number(G.lastPlayer) + 2) % 4);
    const target =
      G.players[Number(partnerId)].hand.length > 0 ? partnerId : nextId;
    G.lastPlay = null;
    G.tablePlays = {};
    G.lastPlayCards = [];
    for (const p of G.players) p.passed = false;
    G.lastAction = `座位${Number(target) + 1} 接风领出！`;
    events.endTurn({ next: target });
    return;
  }
  events.endTurn({ next: nextId });
}

export const Guandan = {
  name: 'guandan',
  minPlayers: 4,
  maxPlayers: 4,
  disableUndo: true,
  setup() {
    return {
      started: false,
      ready: [false, false, false, false],
      mode: 'quick', // 'quick' 单局快打 | 'upgrade' 打过A升级
      actionSeconds: 30,
      actionSeq: 0,
      lastPlayKind: null,
      round: 1,
      levels: { red: 2, blue: 2 }, // 0&2=red, 1&3=blue
      bankerTeam: 'red',
      levelRank: 2,
      players: Array.from({ length: 4 }, (_, i) => ({
        id: String(i),
        team: i % 2 === 0 ? 'red' : 'blue',
        hand: [],
        passed: false,
      })),
      finishOrder: [],
      lastPlay: null,
      lastPlayCards: [],
      lastPlayer: null,
      roundWinners: null,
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
        setMode: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, mode) {
            if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
            if (mode !== 'quick' && mode !== 'upgrade') return INVALID_MOVE;
            G.mode = mode;
          },
        },
        setActionSeconds: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, seconds) {
            if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
            if (![0, 15, 30, 60, 90].includes(seconds)) return INVALID_MOVE;
            G.actionSeconds = seconds;
          },
        },
        startGame: {
          client: false,
          move({ G, playerID, random, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            G.round = 1;
            G.levels = { red: 2, blue: 2 };
            G.bankerTeam = 'red';
            dealGuandanRound(G, random);
            G.started = true;
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: {
        order: TurnOrder.RESET,
        onBegin: updateGuandanClocks,
        onMove: updateGuandanClocks,
      },
      moves: {
        playCards: {
          client: false,
          move: playGuandanCards,
        },
        passTurn: {
          client: false,
          move: passGuandanTurn,
        },
        markActionTimeouts: {
          client: false,
          noLimit: true,
          move({ G, ctx, playerID, events }) {
            if (
              ctx.currentPlayer == null ||
              String(playerID) !== String(ctx.currentPlayer) ||
              G.roundWinners ||
              G.winners
            )
              return INVALID_MOVE;
            const pid = String(ctx.currentPlayer);
            const deadline = pid && G.actionClocks?.deadlines?.[pid];
            if (pid == null || !deadline || deadline > Date.now())
              return INVALID_MOVE;
            const player = G.players[Number(pid)];
            if (!player || player.hand.length === 0) return INVALID_MOVE;
            const activeLast = G.lastPlayer === pid ? null : G.lastPlay;
            const hint = findGuandanHint(player.hand, activeLast, G.levelRank);
            if (hint)
              return playGuandanCards({ G, playerID: pid, events }, hint);
            return passGuandanTurn({ G, playerID: pid, events });
          },
        },
        nextRound: {
          client: false,
          noLimit: true,
          move({ G, playerID, random, events }) {
            if (!G.roundWinners || G.winners || String(playerID) !== '0')
              return INVALID_MOVE;
            G.round += 1;
            dealGuandanRound(G, random);
            events.endTurn({ next: '0' });
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, playerID, random, events }) {
            if (!G.winners || String(playerID) !== '0') return INVALID_MOVE;
            G.round = 1;
            G.levels = { red: 2, blue: 2 };
            G.bankerTeam = 'red';
            dealGuandanRound(G, random);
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
      reason:
        G.bankerTeam === 'red' ? '红队（1号&3号）获胜' : '蓝队（2号&4号）获胜',
    };
  },
  playerView({ G, playerID }) {
    const id = String(playerID);
    const viewer = G.players.find((p) => p.id === id);
    const canWatchPartner =
      viewer && G.started && !viewer.hand.length && G.finishOrder.includes(id);
    const {
      actionClocks: _actionClocks,
      resetActionClocks: _resetActionClocks,
      ...publicState
    } = G;
    return {
      ...publicState,
      players: G.players.map((p) => ({
        ...p,
        hand:
          p.id === id ||
          G.winners ||
          G.roundWinners ||
          (canWatchPartner && p.team === viewer.team)
            ? p.hand
            : [],
        handCount: p.hand.length,
      })),
      ...(G.winners || G.roundWinners
        ? { actionClock: null }
        : actionClockView(
            { ...G, actionSeconds: G.actionSeconds ?? 30 },
            playerID,
          )),
    };
  },
};
