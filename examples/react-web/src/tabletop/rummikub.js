import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from './lobby-moves';
import { actionClockView, updateClocks } from './action-clock';

export const TILE_COLORS = ['red', 'blue', 'black', 'orange'];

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

  const player = G.players[Number(pid)];
  if (player && G.pool.length > 0) {
    const drawn = G.pool.pop();
    player.hand = sortHand([...player.hand, drawn], 'color');
  }
  const removePlayer = (G.timeoutCounts[pid] ?? 0) >= 3;
  if (removePlayer) {
    G.afkPlayers = [...new Set([...(G.afkPlayers ?? []), pid])];
    G.lastAction = `座位${Number(pid) + 1} 连续超时 3 次，已移出对局`;
  } else {
    G.lastAction = `座位${Number(pid) + 1} 操作超时，自动摸 1 张牌`;
  }
  G.actionSeq = (G.actionSeq ?? 0) + 1;

  if (removePlayer && ctx.playOrder.length <= 2) {
    const remaining = G.players.filter((p) => !G.afkPlayers.includes(p.id));
    G.winners = remaining.map((p) => p.id);
    G.finished = true;
    return;
  }
  if (removePlayer) {
    events.pass({ remove: true });
  } else {
    events.endTurn();
  }
}

const playMoves = {
  commitPlay({ G, playerID, events }, nextTable, nextHandIds) {
    if (G.winners || G.finished) return INVALID_MOVE;
    const pid = String(playerID);
    const player = G.players[Number(pid)];
    if (!player || !Array.isArray(nextTable) || !Array.isArray(nextHandIds))
      return INVALID_MOVE;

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
    const player = G.players[Number(pid)];
    G.timeoutCounts = { ...(G.timeoutCounts ?? {}), [pid]: 0 };
    if (G.pool.length > 0) {
      const drawn = G.pool.pop();
      player.hand = sortHand([...player.hand, drawn], 'color');
      G.lastAction = `座位${Number(pid) + 1} 摸了 1 张牌`;
    } else {
      G.lastAction = `座位${Number(pid) + 1} 跳过（牌堆已空）`;
    }
    G.actionSeq = (G.actionSeq ?? 0) + 1;
    events.endTurn();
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
      timeoutCounts: {},
      totalTimeouts: {},
      afkPlayers: [],
      finished: false,
      pool: [],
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
      reason: G.afkPlayers?.length ? '其他玩家超时移出或率先出完手牌' : '率先清空手牌',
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
      ...(G.finished || G.winners ? { actionClock: null } : actionClockView(G, playerID)),
    };
  },
};
