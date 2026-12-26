import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';
import { actionClockView, updateClocks } from '../../shared/action-clock';

export const TILE_COLORS = ['red', 'blue', 'black', 'orange'];

export function remainingScore(hand) {
  return (Array.isArray(hand) ? hand : []).reduce(
    (total, tile) => total + (tile?.joker ? 30 : Number(tile?.num) || 0),
    0,
  );
}

function finishOnEmptyPool(G) {
  const scores = Object.fromEntries(
    G.players.map((player) => [player.id, remainingScore(player.hand)]),
  );
  const lowest = Math.min(...Object.values(scores));
  G.scores = scores;
  G.winners = Object.keys(scores).filter((id) => scores[id] === lowest);
  G.finished = true;
  G.endReason = '牌库耗尽后全员连续跳过，按剩余点数最低结算';
  G.lastAction = `牌库已空，连续跳过后结算。最低剩余 ${lowest} 分的玩家获胜`;
}

function createTiles(random) {
  const tiles = [];
  let id = 1;
  for (let copy = 0; copy < 2; copy++) {
    for (const color of TILE_COLORS) {
      for (let num = 1; num <= 13; num++) {
        tiles.push({ id: id++, color, num, joker: false });
      }
    }
  }
  tiles.push({ id: id++, color: 'joker', num: 0, joker: true });
  tiles.push({ id: id++, color: 'joker', num: 0, joker: true });
  return random.Shuffle(tiles);
}

/** 校验一组牌是否为合法群组或合法顺子，并返回 { score, sorted } */
export function analyzeMeld(tiles) {
  if (!Array.isArray(tiles) || tiles.length < 3) return null;
  const normals = tiles.filter((t) => !t.joker);
  if (normals.length === 0) return null;

  if (tiles.length <= 4) {
    const num = normals[0].num;
    const sameNum = normals.every((t) => t.num === num);
    const uniqueColors =
      new Set(normals.map((t) => t.color)).size === normals.length;
    if (sameNum && uniqueColors) {
      const order = { red: 0, blue: 1, black: 2, orange: 3, joker: 4 };
      const sorted = [...tiles].sort((a, b) => order[a.color] - order[b.color]);
      return { score: num * tiles.length, sorted, kind: 'group' };
    }
  }

  if (tiles.length <= 13) {
    const color = normals[0].color;
    const sameColor = normals.every((t) => t.color === color);
    if (sameColor) {
      const sortedNormals = [...normals].sort((a, b) => a.num - b.num);
      const hasDup = sortedNormals.some(
        (t, i) => i > 0 && t.num === sortedNormals[i - 1].num,
      );
      if (!hasDup) {
        const minN = sortedNormals[0].num;
        const maxN = sortedNormals[sortedNormals.length - 1].num;
        const span = maxN - minN + 1;
        if (span <= tiles.length) {
          const extraJokers = tiles.length - span;
          const start = Math.max(1, minN - extraJokers);
          if (start + tiles.length - 1 <= 13) {
            const jokers = tiles.filter((t) => t.joker);
            const normalByNum = new Map(sortedNormals.map((t) => [t.num, t]));
            const sorted = [];
            let sum = 0;
            let jIdx = 0;
            for (let k = 0; k < tiles.length; k++) {
              const val = start + k;
              sum += val;
              if (normalByNum.has(val)) sorted.push(normalByNum.get(val));
              else if (jIdx < jokers.length) sorted.push(jokers[jIdx++]);
            }
            return { score: sum, sorted, kind: 'run' };
          }
        }
      }
    }
  }

  return null;
}

export function evaluateMeld(tiles) {
  return analyzeMeld(tiles)?.score ?? null;
}

export function sortHand(hand, mode = 'color') {
  const order = { red: 0, blue: 1, black: 2, orange: 3, joker: 4 };
  if (mode === 'num') {
    return [...hand].sort((a, b) => {
      if (a.joker !== b.joker) return a.joker ? 1 : -1;
      return a.num - b.num || order[a.color] - order[b.color] || a.id - b.id;
    });
  }
  return [...hand].sort(
    (a, b) => order[a.color] - order[b.color] || a.num - b.num || a.id - b.id,
  );
}

function updateRummikubActionClocks({ G, ctx }) {
  const finished = G.finished === true || Boolean(G.winners);
  const unlimited = G.actionSeconds === 0;
  const playerID = ctx.currentPlayer;
  return updateClocks(G, {
    label: finished || unlimited ? null : '回合操作',
    seats:
      finished ||
      unlimited ||
      playerID == null ||
      G.afkPlayers?.includes(String(playerID))
        ? []
        : [playerID],
    key: [ctx.turn, playerID, finished].join(':'),
  });
}

function markRummikubTimeout(G, playerID) {
  const clocks = G.actionClocks;
  const deadline = clocks?.deadlines?.[playerID];
  if (!deadline || deadline > Date.now() || clocks.marked?.includes(playerID)) {
    return false;
  }
  G.timeoutCounts = { ...(G.timeoutCounts ?? {}) };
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

function timeoutTurn({ G, ctx, events, playerID }) {
  const pid = String(playerID);
  if (String(ctx.currentPlayer) !== pid) return INVALID_MOVE;
  if (!markRummikubTimeout(G, pid)) return INVALID_MOVE;

  const reason = G.autoPlayPlayers?.includes(pid)
    ? '累计超时 4 次，已进入托管'
    : '操作超时';
  drawOrPass(G, pid, events, reason);
}

function drawOrPass(G, pid, events, reason = '') {
  const player = G.players[Number(pid)];
  const seat = `座位${Number(pid) + 1} ${reason ? reason + '，' : ''}`;
  if (G.pool.length > 0) {
    const drawn = G.pool.pop();
    player.hand = sortHand([...player.hand, drawn], 'color');
    G.emptyPoolPasses = 0;
    G.lastAction = seat + (reason ? '自动摸 1 张牌' : '摸了 1 张牌');
  } else {
    G.emptyPoolPasses = (G.emptyPoolPasses ?? 0) + 1;
    G.lastAction = `${seat}牌库已空，${reason ? '自动' : ''}跳过（${G.emptyPoolPasses}/${G.players.length}）`;
  }
  G.actionSeq = (G.actionSeq ?? 0) + 1;
  if (G.pool.length === 0 && G.emptyPoolPasses >= G.players.length) {
    finishOnEmptyPool(G);
    return;
  }
  events.endTurn();
}

const playMoves = {
  commitPlay({ G, playerID, events }, nextTable, nextHandIds) {
    if (G.winners || G.finished) return INVALID_MOVE;
    const pid = String(playerID);
    const player = G.players[Number(pid)];
    if (!player || !Array.isArray(nextTable) || !Array.isArray(nextHandIds))
      return INVALID_MOVE;

    if (
      nextTable.some(
        (group) => !Array.isArray(group) || group.some((tile) => !tile),
      )
    )
      return INVALID_MOVE;
    const originalHandIds = new Set(player.hand.map((tile) => tile.id));
    if (nextHandIds.some((id) => !originalHandIds.has(id))) return INVALID_MOVE;

    const oldAll = [...G.table.flat(), ...player.hand];
    const oldMap = new Map(oldAll.map((t) => [t.id, t]));
    const newTableFlat = nextTable.flat();
    const newIds = [...newTableFlat.map((t) => t.id), ...nextHandIds];
    if (newIds.length !== oldAll.length) return INVALID_MOVE;
    const seen = new Set();
    for (const id of newIds) {
      if (!oldMap.has(id) || seen.has(id)) return INVALID_MOVE;
      seen.add(id);
    }

    if (nextHandIds.length >= player.hand.length) return INVALID_MOVE;

    const cleanTable = nextTable.filter((g) => g.length > 0);
    const analyzedGroups = [];
    for (const group of cleanTable) {
      const mapped = group.map((t) => oldMap.get(t.id));
      const res = analyzeMeld(mapped);
      if (!res) return INVALID_MOVE;
      analyzedGroups.push(res);
    }

    if (!player.brokenIce) {
      if (cleanTable.length < G.table.length) return INVALID_MOVE;
      for (let i = 0; i < G.table.length; i++) {
        const origIds = G.table[i].map((t) => t.id).join(',');
        const curIds = (cleanTable[i] ?? []).map((t) => t.id).join(',');
        if (origIds !== curIds) return INVALID_MOVE;
      }
      let newMeldsScore = 0;
      for (let i = G.table.length; i < analyzedGroups.length; i++) {
        newMeldsScore += analyzedGroups[i].score;
      }
      if (newMeldsScore < 30) return INVALID_MOVE;
      player.brokenIce = true;
    }

    G.timeoutCounts = { ...(G.timeoutCounts ?? {}), [pid]: 0 };
    G.emptyPoolPasses = 0;
    G.table = analyzedGroups.map((r) => r.sorted);
    const playedCount = player.hand.length - nextHandIds.length;
    player.hand = sortHand(
      nextHandIds.map((id) => oldMap.get(id)),
      'color',
    );
    G.lastAction = `座位${Number(pid) + 1} 打出了 ${playedCount} 张牌`;
    G.actionSeq = (G.actionSeq ?? 0) + 1;

    if (player.hand.length === 0) {
      G.winners = [pid];
      G.finished = true;
      G.lastAction = `座位${Number(pid) + 1} 清空手牌获胜！`;
      return;
    }
    events.endTurn();
  },

  drawTile({ G, playerID, events }) {
    if (G.winners || G.finished) return INVALID_MOVE;
    const pid = String(playerID);
    G.timeoutCounts = { ...(G.timeoutCounts ?? {}), [pid]: 0 };
    drawOrPass(G, pid, events);
  },
};

export const Rummikub = {
  name: 'rummikub',
  minPlayers: 2,
  maxPlayers: 4,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      actionSeconds: 60,
      smartArrangeLimit: 0,
      smartArrangeUsed: {},
      timeoutCounts: {},
      totalTimeouts: {},
      afkPlayers: [],
      finished: false,
      endReason: '',
      pool: [],
      emptyPoolPasses: 0,
      table: [],
      players: Array.from({ length: ctx.numPlayers }, (_, i) => ({
        id: String(i),
        hand: [],
        brokenIce: false,
      })),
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
            G.resetActionClocks = true;
          },
        },
        setSmartArrangeLimit: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, limit) {
            if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
            if (![0, 3, 5, 10, 20].includes(limit)) return INVALID_MOVE;
            G.smartArrangeLimit = limit;
          },
        },
        startGame: {
          client: false,
          move({ G, playerID, random, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            const pool = createTiles(random);
            for (const p of G.players) {
              p.hand = sortHand(pool.splice(0, 14), 'color');
              p.brokenIce = false;
            }
            G.pool = pool;
            G.table = [];
            G.started = true;
            G.finished = false;
            G.timeoutCounts = {};
            G.totalTimeouts = {};
            G.afkPlayers = [];
            G.emptyPoolPasses = 0;
            G.scores = null;
            G.endReason = '';
            G.smartArrangeUsed = {};
            G.lastAction = '游戏开始，每人已摸 14 张牌（破冰需 ≥30 分）';
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: {
        order: TurnOrder.RESET,
        onBegin: updateRummikubActionClocks,
        onMove: updateRummikubActionClocks,
      },
      moves: {
        ...Object.fromEntries(
          Object.entries(playMoves).map(([name, move]) => [
            name,
            {
              client: false,
              move(context, ...args) {
                const { G, playerID } = context;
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
        useSmartArrange: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }) {
            if (!G.started || G.finished) return INVALID_MOVE;
            const pid = String(playerID);
            const limit = G.smartArrangeLimit ?? 0;
            const used = G.smartArrangeUsed?.[pid] ?? 0;
            if (limit > 0 && used >= limit) return INVALID_MOVE;
            G.smartArrangeUsed = {
              ...(G.smartArrangeUsed ?? {}),
              [pid]: used + 1,
            };
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, playerID, random, events }) {
            if (!G.winners || String(playerID) !== '0') return INVALID_MOVE;
            const pool = createTiles(random);
            for (const p of G.players) {
              p.hand = sortHand(pool.splice(0, 14), 'color');
              p.brokenIce = false;
            }
            G.pool = pool;
            G.table = [];
            G.winners = null;
            G.finished = false;
            G.timeoutCounts = {};
            G.totalTimeouts = {};
            G.afkPlayers = [];
            G.emptyPoolPasses = 0;
            G.scores = null;
            G.endReason = '';
            G.smartArrangeUsed = {};
            G.lastAction = '新一局开始，每人已摸 14 张牌';
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            events.endTurn({ next: '0' });
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (!G.winners && !G.finished) return;
    return {
      winners: G.winners ?? [],
      reason: G.afkPlayers?.length
        ? '其他玩家超时移出或率先出完手牌'
        : G.endReason || '率先清空手牌',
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
      poolCount: G.pool?.length ?? 0,
      pool: [],
      players: G.players.map((p) => ({
        ...p,
        hand: p.id === id || G.winners ? p.hand : [],
        handCount: p.hand.length,
      })),
      ...(G.finished || G.winners
        ? { actionClock: null }
        : actionClockView(G, playerID)),
    };
  },
};

/**
 * 智能理牌：从手牌中找出可打出的合法牌组（以及破冰后可拼接到桌面牌组的散牌），
 * 返回 { nextTable, remainingHand, playedCount, newScore, message }
 */
export function smartArrangePlay(hand, currentTable = [], brokenIce = false) {
  const tiles = Array.isArray(hand) ? [...hand] : [];
  const baseTable = Array.isArray(currentTable)
    ? currentTable.map((g) => [...g])
    : [];

  if (tiles.length === 0) {
    return {
      nextTable: baseTable,
      remainingHand: [],
      playedCount: 0,
      newScore: 0,
      message: '手牌为空',
    };
  }

  // 构建可复用的候选生成器（针对当前剩余手牌，最多跑两轮以支持两副相同牌）
  function findBestMelds(poolTiles, preferScoreForIce) {
    const normals = poolTiles.filter((t) => !t.joker);
    const jokers = poolTiles.filter((t) => t.joker);
    const candidates = [];

    // 1. 顺子候选：按颜色分组
    for (const color of TILE_COLORS) {
      const byNum = new Map();
      for (const t of normals) {
        if (t.color === color && !byNum.has(t.num)) {
          byNum.set(t.num, t);
        }
      }
      if (byNum.size === 0) continue;
      for (let start = 1; start <= 11; start++) {
        for (let end = start + 2; end <= 13; end++) {
          const group = [];
          let missing = 0;
          let sum = 0;
          for (let n = start; n <= end; n++) {
            sum += n;
            if (byNum.has(n)) {
              group.push(byNum.get(n));
            } else {
              missing++;
            }
          }
          if (missing <= jokers.length && group.length >= 1) {
            const full = [...group, ...jokers.slice(0, missing)];
            const analyzed = analyzeMeld(full);
            if (analyzed) {
              candidates.push({
                tiles: analyzed.sorted,
                ids: analyzed.sorted.map((t) => t.id),
                score: analyzed.score,
                count: analyzed.sorted.length,
                jokerCount: missing,
              });
            }
          }
        }
      }
    }

    // 2. 群组候选：按数字分组
    for (let num = 1; num <= 13; num++) {
      const byColor = [];
      const seenColor = new Set();
      for (const t of normals) {
        if (t.num === num && !seenColor.has(t.color)) {
          seenColor.add(t.color);
          byColor.push(t);
        }
      }
      if (byColor.length === 0) continue;
      const maxMask = 1 << byColor.length;
      for (let mask = 1; mask < maxMask; mask++) {
        const picked = [];
        for (let i = 0; i < byColor.length; i++) {
          if (mask & (1 << i)) picked.push(byColor[i]);
        }
        const needJoker = Math.max(0, 3 - picked.length);
        if (needJoker <= jokers.length && picked.length + needJoker <= 4) {
          const full = [...picked, ...jokers.slice(0, needJoker)];
          const analyzed = analyzeMeld(full);
          if (analyzed) {
            candidates.push({
              tiles: analyzed.sorted,
              ids: analyzed.sorted.map((t) => t.id),
              score: analyzed.score,
              count: analyzed.sorted.length,
              jokerCount: needJoker,
            });
          }
        }
      }
    }

    // 排序：少用鬼牌优先，张数多/分数高优先
    candidates.sort((a, b) => {
      if (preferScoreForIce) {
        return (
          b.score - a.score || b.count - a.count || a.jokerCount - b.jokerCount
        );
      }
      return (
        a.jokerCount - b.jokerCount || b.count - a.count || b.score - a.score
      );
    });

    let bestMelds = [];
    let bestCount = 0;
    let bestScore = 0;
    let steps = 0;
    const usedIds = new Set();

    function dfs(idx, curMelds, curCount, curScore) {
      if (++steps > 6000) return;
      const better = preferScoreForIce
        ? curScore >= 30 &&
          (bestScore < 30 ||
            curCount > bestCount ||
            (curCount === bestCount && curScore > bestScore))
        : curCount > bestCount ||
          (curCount === bestCount && curScore > bestScore);

      if (better) {
        bestMelds = [...curMelds];
        bestCount = curCount;
        bestScore = curScore;
      }

      for (let i = idx; i < candidates.length; i++) {
        const cand = candidates[i];
        let conflict = false;
        for (const id of cand.ids) {
          if (usedIds.has(id)) {
            conflict = true;
            break;
          }
        }
        if (conflict) continue;

        for (const id of cand.ids) usedIds.add(id);
        curMelds.push(cand.tiles);
        dfs(i + 1, curMelds, curCount + cand.count, curScore + cand.score);
        curMelds.pop();
        for (const id of cand.ids) usedIds.delete(id);
      }
    }

    dfs(0, [], 0, 0);
    return { melds: bestMelds, count: bestCount, score: bestScore };
  }

  let workingHand = [...tiles];
  const addedMelds = [];
  let newScore = 0;

  // 跑两轮以支持两副牌中出现两套相同牌组
  for (let round = 0; round < 2; round++) {
    const res = findBestMelds(workingHand, !brokenIce && newScore < 30);
    if (res.melds.length === 0) break;
    const used = new Set(res.melds.flat().map((t) => t.id));
    addedMelds.push(...res.melds);
    newScore += res.score;
    workingHand = workingHand.filter((t) => !used.has(t.id));
  }

  // 如果未破冰且凑出的独立牌组总分 < 30，说明无法破冰
  if (!brokenIce && newScore < 30) {
    return {
      nextTable: baseTable,
      remainingHand: tiles,
      playedCount: 0,
      newScore,
      message:
        addedMelds.length > 0
          ? `手牌可成组仅 ${newScore} 分，不足 30 分暂无法破冰`
          : '当前手牌暂无可成组的牌型',
    };
  }

  const nextTable = [...baseTable, ...addedMelds];

  // 已破冰时，尝试把剩余单张牌拼接到桌面已有牌组上
  if (brokenIce && workingHand.length > 0) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let hIdx = 0; hIdx < workingHand.length; hIdx++) {
        const tile = workingHand[hIdx];
        if (tile.joker) continue; // 不主动把鬼牌单张乱贴
        let mergedInto = false;
        for (let gIdx = 0; gIdx < nextTable.length; gIdx++) {
          const analyzed = analyzeMeld([...nextTable[gIdx], tile]);
          if (analyzed) {
            nextTable[gIdx] = analyzed.sorted;
            workingHand.splice(hIdx, 1);
            newScore += analyzed.score;
            changed = true;
            mergedInto = true;
            break;
          }
        }
        if (mergedInto) break;
      }
    }
  }

  const playedCount = tiles.length - workingHand.length;
  if (playedCount === 0) {
    return {
      nextTable: baseTable,
      remainingHand: tiles,
      playedCount: 0,
      newScore: 0,
      message: '当前手牌暂无可打出的牌型',
    };
  }

  return {
    nextTable,
    remainingHand: workingHand,
    playedCount,
    newScore,
    message: `已智能预打出 ${playedCount} 张牌（共 ${addedMelds.length} 组），请确认或微调`,
  };
}
