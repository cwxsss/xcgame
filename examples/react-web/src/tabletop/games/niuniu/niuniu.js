import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';
import { actionClockView, updateClocks } from '../../shared/action-clock';

const SUITS = ['♠', '♥', '♣', '♦'];
const RANKS = [
  { rank: 1, label: 'A', point: 1 },
  { rank: 2, label: '2', point: 2 },
  { rank: 3, label: '3', point: 3 },
  { rank: 4, label: '4', point: 4 },
  { rank: 5, label: '5', point: 5 },
  { rank: 6, label: '6', point: 6 },
  { rank: 7, label: '7', point: 7 },
  { rank: 8, label: '8', point: 8 },
  { rank: 9, label: '9', point: 9 },
  { rank: 10, label: '10', point: 10 },
  { rank: 11, label: 'J', point: 10 },
  { rank: 12, label: 'Q', point: 10 },
  { rank: 13, label: 'K', point: 10 },
];

function createNiuDeck(random) {
  const deck = [];
  let id = 1;
  for (const r of RANKS) {
    for (const s of SUITS) {
      deck.push({
        id: id++,
        rank: r.rank,
        label: r.label,
        point: r.point,
        suit: s,
        suitWeight: s === '♠' ? 4 : s === '♥' ? 3 : s === '♣' ? 2 : 1,
        red: s === '♥' || s === '♦',
      });
    }
  }
  return random.Shuffle(deck);
}

/**
 * 评估 5 张牌的牛牛牌型（移植自 NiuNiuRule）
 * 返回 { code, name, mult, power, maxRank, maxSuit, groupIds }
 */
export function evaluateNiuNiu(cards, rules = {}) {
  if (!Array.isArray(cards) || cards.length !== 5) return null;
  const { multMode = 'classic', specialTypes = true } = rules || {};
  const sortedDesc = [...cards].sort(
    (a, b) => b.rank - a.rank || b.suitWeight - a.suitWeight,
  );
  const maxCard = sortedDesc[0];
  const totalPoint = cards.reduce((sum, c) => sum + c.point, 0);

  if (specialTypes) {
    // 五小牛：每张点数 < 5 且总点数 <= 10
    if (cards.every((c) => c.rank < 5) && totalPoint <= 10) {
      return {
        code: 'five_small',
        name: '五小牛',
        mult: multMode === 'high' ? 8 : 5,
        power: 14,
        maxRank: maxCard.rank,
        maxSuit: maxCard.suitWeight,
        groupIds: cards.slice(0, 3).map((c) => c.id),
      };
    }

    // 炸弹牛：4 张同点数
    const rankCounts = new Map();
    for (const c of cards)
      rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
    for (const [r, cnt] of rankCounts.entries()) {
      if (cnt === 4) {
        return {
          code: 'bomb_niu',
          name: '炸弹牛',
          mult: multMode === 'high' ? 6 : 4,
          power: 13,
          maxRank: r,
          maxSuit: 4,
          groupIds: cards
            .filter((c) => c.rank === r)
            .slice(0, 3)
            .map((c) => c.id),
        };
      }
    }

    // 五花牛：全为 J/Q/K
    if (cards.every((c) => c.rank >= 11)) {
      return {
        code: 'five_flower',
        name: '五花牛',
        mult: multMode === 'high' ? 6 : 4,
        power: 12,
        maxRank: maxCard.rank,
        maxSuit: maxCard.suitWeight,
        groupIds: cards.slice(0, 3).map((c) => c.id),
      };
    }
  }

  // 枚举任意 3 张凑成 10 的倍数
  let bestNiu = -1;
  let bestGroup = [];
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 4; j++) {
      for (let k = j + 1; k < 5; k++) {
        const s3 = cards[i].point + cards[j].point + cards[k].point;
        if (s3 % 10 === 0) {
          const rest = (totalPoint - s3) % 10;
          const niuVal = rest === 0 ? 10 : rest;
          if (niuVal > bestNiu) {
            bestNiu = niuVal;
            bestGroup = [cards[i].id, cards[j].id, cards[k].id];
          }
        }
      }
    }
  }

  if (bestNiu === -1) {
    return {
      code: 'no_niu',
      name: '没牛',
      mult: 1,
      power: 0,
      maxRank: maxCard.rank,
      maxSuit: maxCard.suitWeight,
      groupIds: [],
    };
  }
  if (bestNiu === 10) {
    return {
      code: 'niu_niu',
      name: '牛牛',
      mult: multMode === 'high' ? 5 : 4,
      power: 10,
      maxRank: maxCard.rank,
      maxSuit: maxCard.suitWeight,
      groupIds: bestGroup,
    };
  }
  const mult =
    multMode === 'high'
      ? bestNiu === 9
        ? 4
        : bestNiu === 8
          ? 3
          : bestNiu === 7
            ? 2
            : 1
      : bestNiu === 9
        ? 3
        : bestNiu >= 7
          ? 2
          : 1;
  const cn = [
    '',
    '牛一',
    '牛二',
    '牛三',
    '牛四',
    '牛五',
    '牛六',
    '牛七',
    '牛八',
    '牛九',
  ][bestNiu];
  return {
    code: `niu_${bestNiu}`,
    name: cn,
    mult,
    power: bestNiu,
    maxRank: maxCard.rank,
    maxSuit: maxCard.suitWeight,
    groupIds: bestGroup,
  };
}

export function compareNiuNiu(a, b) {
  if (a.power !== b.power) return a.power - b.power;
  if (a.maxRank !== b.maxRank) return a.maxRank - b.maxRank;
  return a.maxSuit - b.maxSuit;
}

function dealNiuRound(G, random) {
  const deck = createNiuDeck(random);
  const dealMode = G.rules?.dealMode ?? 'four';
  for (const p of G.players) {
    p.hand = deck.splice(0, 5);
    p.robMult = null;
    p.betMult = null;
    p.shown = false;
    p.niuResult = null;
    p.roundDelta = 0;
    if (G.round === 1) p.canPush = false;
  }
  if (dealMode === 'rotate') {
    const bIdx = (G.round - 1) % G.players.length;
    G.banker = String(bIdx);
    G.bankerMult = 1;
    G.players[bIdx].betMult = 1;
    G.stage = 'bet';
    G.actionSeq = (G.actionSeq ?? 0) + 1;
    G.lastSoundKind = 'deal';
    G.lastAction = `第 ${G.round}/${G.maxRounds} 局（轮流坐庄：座位${bIdx + 1}），请闲家下注`;
    return;
  }
  G.stage = 'rob';
  G.banker = null;
  G.bankerMult = 1;
  G.actionSeq = (G.actionSeq ?? 0) + 1;
  G.lastSoundKind = 'deal';
  G.lastAction =
    dealMode === 'five_blind'
      ? `第 ${G.round}/${G.maxRounds} 局开始（五张全暗），请盲抢庄家`
      : `第 ${G.round}/${G.maxRounds} 局开始，请看前 4 张牌抢庄`;
}

function settleNiuRound(G) {
  const banker = G.players[Number(G.banker)];
  const bRes = banker.niuResult;
  const baseScore = G.rules?.baseScore ?? 10;
  const allowPush = Boolean(G.rules?.allowPush ?? true);
  let bankerDelta = 0;
  banker.canPush = false;
  for (const p of G.players) {
    if (p.id === G.banker) continue;
    const pRes = p.niuResult;
    const pWin = compareNiuNiu(pRes, bRes) > 0;
    const winMult = pWin ? pRes.mult : bRes.mult;
    const pts = (G.bankerMult || 1) * (p.betMult || 1) * winMult * baseScore;
    if (pWin) {
      p.roundDelta = pts;
      p.score += pts;
      p.canPush = allowPush;
      bankerDelta -= pts;
    } else {
      p.roundDelta = -pts;
      p.score -= pts;
      p.canPush = false;
      bankerDelta += pts;
    }
  }
  banker.roundDelta = bankerDelta;
  banker.score += bankerDelta;
  G.stage = 'settle';
  G.actionSeq = (G.actionSeq ?? 0) + 1;
  G.lastSoundKind = 'win';
  G.lastAction = `第 ${G.round} 局结算完成！`;

  if (G.round >= G.maxRounds) {
    let maxScore = -Infinity;
    for (const p of G.players) {
      if (p.score > maxScore) maxScore = p.score;
    }
    G.winners = G.players.filter((p) => p.score === maxScore).map((p) => p.id);
    G.lastAction = '全部局数结束，总积分结算完成！';
  }
}

function finalizeBanker(G, random) {
  let maxRob = 0;
  for (const p of G.players) {
    if ((p.robMult ?? 0) > maxRob) maxRob = p.robMult;
  }
  const candidates = G.players.filter((p) => (p.robMult ?? 0) === maxRob);
  const picked = candidates[Math.floor(random.Number() * candidates.length)];
  G.banker = picked.id;
  G.bankerMult = Math.max(1, maxRob);
  G.players[Number(G.banker)].betMult = 1;
  G.stage = 'bet';
  G.actionSeq = (G.actionSeq ?? 0) + 1;
  G.lastSoundKind = 'rob';
  G.lastAction = `座位${Number(G.banker) + 1} 抢庄成功（${G.bankerMult}倍），请闲家下注`;
}

function updateNiuClocks({ G }) {
  const finished = Boolean(G.winners) || G.stage === 'settle';
  const unlimited = (G.actionSeconds ?? 20) === 0;
  let seats = [];
  if (!finished && !unlimited) {
    if (G.stage === 'rob') {
      seats = G.players
        .filter((p) => p.robMult == null && !G.bots?.includes(p.id))
        .map((p) => p.id);
    } else if (G.stage === 'bet') {
      seats = G.players
        .filter(
          (p) =>
            p.id !== G.banker && p.betMult == null && !G.bots?.includes(p.id),
        )
        .map((p) => p.id);
    } else if (G.stage === 'show') {
      seats = G.players
        .filter((p) => !p.shown && !G.bots?.includes(p.id))
        .map((p) => p.id);
    }
  }
  return updateClocks(G, {
    label: finished || unlimited ? null : '操作',
    seats,
    key: [G.round, G.stage, finished, seats.join(',')].join(':'),
  });
}

export const NiuNiu = {
  name: 'niuniu',
  minPlayers: 2,
  maxPlayers: 6,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      actionSeconds: 20,
      maxRounds: 8,
      rules: {
        dealMode: 'four', // 'four' | 'five_blind' | 'rotate'
        multMode: 'classic', // 'classic' | 'high'
        specialTypes: true,
        maxRob: 3, // 1 | 3 | 4
        baseScore: 10, // 1 | 5 | 10
        allowPush: true,
      },
      round: 1,
      stage: 'rob', // 'rob' | 'bet' | 'show' | 'settle'
      banker: null,
      bankerMult: 1,
      players: Array.from({ length: ctx.numPlayers }, (_, i) => ({
        id: String(i),
        hand: [],
        score: 0,
        robMult: null,
        betMult: null,
        shown: false,
        niuResult: null,
        roundDelta: 0,
        canPush: false,
      })),
      winners: null,
      actionSeq: 0,
      lastSoundKind: null,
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
        setRounds: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, rounds) {
            if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
            if (![5, 8, 12, 16].includes(rounds)) return INVALID_MOVE;
            G.maxRounds = rounds;
          },
        },
        setStepSeconds: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, sec) {
            if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
            if (![0, 15, 20, 30].includes(sec)) return INVALID_MOVE;
            G.actionSeconds = sec;
          },
        },
        setRules: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, patch) {
            if (
              String(playerID) !== '0' ||
              G.started ||
              !patch ||
              typeof patch !== 'object'
            ) {
              return INVALID_MOVE;
            }
            const next = {
              dealMode: G.rules?.dealMode ?? 'four',
              multMode: G.rules?.multMode ?? 'classic',
              specialTypes: G.rules?.specialTypes ?? true,
              maxRob: G.rules?.maxRob ?? 3,
              baseScore: G.rules?.baseScore ?? 10,
              allowPush: G.rules?.allowPush ?? true,
            };
            if (['four', 'five_blind', 'rotate'].includes(patch.dealMode)) {
              next.dealMode = patch.dealMode;
            }
            if (['classic', 'high'].includes(patch.multMode)) {
              next.multMode = patch.multMode;
            }
            if (typeof patch.specialTypes === 'boolean')
              next.specialTypes = patch.specialTypes;
            if ([1, 3, 4].includes(patch.maxRob)) next.maxRob = patch.maxRob;
            if ([1, 5, 10].includes(patch.baseScore))
              next.baseScore = patch.baseScore;
            if (typeof patch.allowPush === 'boolean')
              next.allowPush = patch.allowPush;
            G.rules = next;
          },
        },
        startGame: {
          client: false,
          move({ G, playerID, random, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            G.round = 1;
            dealNiuRound(G, random);
            G.started = true;
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: {
        activePlayers: ActivePlayers.ALL,
        order: TurnOrder.DEFAULT,
        onBegin: updateNiuClocks,
        onMove: updateNiuClocks,
      },
      moves: {
        chooseRob: {
          client: false,
          noLimit: true,
          move({ G, playerID, random }, mult) {
            if (G.stage !== 'rob' || G.winners) return INVALID_MOVE;
            const maxRob = G.rules?.maxRob ?? 3;
            if (!Number.isInteger(mult) || mult < 0 || mult > maxRob)
              return INVALID_MOVE;
            const p = G.players[Number(playerID)];
            if (!p || p.robMult != null) return INVALID_MOVE;
            p.robMult = mult;
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastSoundKind = 'rob';
            G.lastAction = `座位${Number(playerID) + 1} ${mult === 0 ? '不抢' : `抢庄 ×${mult}`}`;
            if (G.players.every((pl) => pl.robMult != null)) {
              finalizeBanker(G, random);
            }
          },
        },
        chooseBet: {
          client: false,
          noLimit: true,
          move({ G, playerID }, mult) {
            if (G.stage !== 'bet' || G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            if (pid === G.banker) return INVALID_MOVE;
            const p = G.players[Number(pid)];
            if (!p || p.betMult != null) return INVALID_MOVE;
            const allowPush = Boolean(
              (G.rules?.allowPush ?? true) && p.canPush,
            );
            if (![1, 2, 3, 5].includes(mult) && !(allowPush && mult === 8)) {
              return INVALID_MOVE;
            }
            p.betMult = mult;
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastSoundKind = 'bet';
            G.lastAction = `座位${Number(pid) + 1} ${mult === 8 ? '推注 ×8' : `下注 ×${mult}`}`;
            if (
              G.players.every((pl) => pl.id === G.banker || pl.betMult != null)
            ) {
              G.stage = 'show';
              G.lastSoundKind = 'deal';
              G.lastAction =
                (G.rules?.dealMode ?? 'four') === 'five_blind'
                  ? '请点击暗牌翻看或直接亮牌'
                  : '第 5 张牌已发，请亮牌比大小';
            }
          },
        },
        showCards: {
          client: false,
          noLimit: true,
          move({ G, playerID }) {
            if (G.stage !== 'show' || G.winners) return INVALID_MOVE;
            const p = G.players[Number(playerID)];
            if (!p || p.shown) return INVALID_MOVE;
            p.shown = true;
            p.niuResult = evaluateNiuNiu(p.hand, G.rules);
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastSoundKind = p.niuResult.power >= 10 ? 'niuniu' : 'show';
            G.lastAction = `座位${Number(playerID) + 1} 亮牌：${p.niuResult.name}`;
            if (G.players.every((pl) => pl.shown)) {
              settleNiuRound(G);
            }
          },
        },
        nextRound: {
          client: false,
          noLimit: true,
          move({ G, playerID, random }) {
            if (G.stage !== 'settle' || G.winners || String(playerID) !== '0')
              return INVALID_MOVE;
            G.round += 1;
            dealNiuRound(G, random);
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (!G.winners) return;
    return {
      winners: G.winners,
      reason: '抢庄牛牛全部局数结算完毕',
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
      players: G.players.map((p) => {
        const dealMode = G.rules?.dealMode ?? 'four';
        const canSeeAll = p.shown || G.stage === 'settle' || Boolean(G.winners);
        const visibleHand = canSeeAll
          ? p.hand
          : p.id === id
            ? G.stage === 'show'
              ? p.hand
              : dealMode === 'five_blind'
                ? []
                : p.hand.slice(0, 4)
            : [];
        return {
          ...p,
          hand: visibleHand,
          handCount:
            dealMode === 'five_blind' ||
            (G.stage !== 'rob' && G.stage !== 'bet')
              ? 5
              : 4,
        };
      }),
      ...(G.winners || G.stage === 'settle'
        ? { actionClock: null }
        : actionClockView(G, playerID)),
    };
  },
};
