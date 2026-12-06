import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from './SharedGameLobby';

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

/** 校验一组牌是否为合法群组或合法顺子，并返回该组总分（鬼牌按替代值算） */
export function evaluateMeld(tiles) {
  if (!Array.isArray(tiles) || tiles.length < 3) return null;
  const normals = tiles.filter((t) => !t.joker);
  const jokers = tiles.length - normals.length;
  if (normals.length === 0) return null;

  // 1. 尝试群组（3~4张，点数相同，颜色不重复）
  if (tiles.length <= 4) {
    const num = normals[0].num;
    const sameNum = normals.every((t) => t.num === num);
    const uniqueColors = new Set(normals.map((t) => t.color)).size === normals.length;
    if (sameNum && uniqueColors) {
      return num * tiles.length;
    }
  }

  // 2. 尝试顺子（同色，连续数字，3~13张）
  if (tiles.length <= 13) {
    const color = normals[0].color;
    const sameColor = normals.every((t) => t.color === color);
    if (sameColor) {
      const nums = normals.map((t) => t.num).sort((a, b) => a - b);
      // 检查是否有重复数字
      const hasDup = nums.some((n, i) => i > 0 && n === nums[i - 1]);
      if (!hasDup) {
        const minN = nums[0];
        const maxN = nums[nums.length - 1];
        const span = maxN - minN + 1;
        if (span <= tiles.length) {
          // 剩下的鬼牌可以补在开头或结尾，优先尽量往小补只要 >=1，或往大补 <=13
          const extraJokers = tiles.length - span;
          let start = Math.max(1, minN - extraJokers);
          if (start + tiles.length - 1 <= 13) {
            let sum = 0;
            for (let k = 0; k < tiles.length; k++) sum += start + k;
            return sum;
          }
        }
      }
    }
  }

  return null;
}

export function sortHand(hand) {
  const order = { red: 0, blue: 1, black: 2, orange: 3, joker: 4 };
  return [...hand].sort(
    (a, b) => order[a.color] - order[b.color] || a.num - b.num || a.id - b.id,
  );
}

export const Rummikub = {
  name: 'rummikub',
  minPlayers: 2,
  maxPlayers: 4,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      pool: [],
      table: [], // Array<Array<Tile>>
      players: Array.from({ length: ctx.numPlayers }, (_, i) => ({
        id: String(i),
        hand: [],
        brokenIce: false,
      })),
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
        startGame: {
          client: false,
          move({ G, ctx, playerID, random, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            const pool = createTiles(random);
            for (const p of G.players) {
              p.hand = sortHand(pool.splice(0, 14));
              p.brokenIce = false;
            }
            G.pool = pool;
            G.table = [];
            G.started = true;
            G.lastAction = '游戏开始，每人已摸 14 张牌（破冰需 ≥30 分）';
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: { order: TurnOrder.RESET },
      moves: {
        commitPlay: {
          client: false,
          move({ G, playerID, events }, nextTable, nextHandIds) {
            if (G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            const player = G.players[Number(pid)];
            if (!player || !Array.isArray(nextTable) || !Array.isArray(nextHandIds))
              return INVALID_MOVE;

            // 校验所有牌集合与原先一致（防作弊或丢牌）
            const oldAll = [
              ...G.table.flat(),
              ...player.hand,
            ];
            const oldMap = new Map(oldAll.map((t) => [t.id, t]));
            const newTableFlat = nextTable.flat();
            const newIds = [...newTableFlat.map((t) => t.id), ...nextHandIds];
            if (newIds.length !== oldAll.length) return INVALID_MOVE;
            const seen = new Set();
            for (const id of newIds) {
              if (!oldMap.has(id) || seen.has(id)) return INVALID_MOVE;
              seen.add(id);
            }

            // 至少必须打出 1 张手牌
            if (nextHandIds.length >= player.hand.length) return INVALID_MOVE;

            // 校验桌面每一组牌都合法
            const cleanTable = nextTable.filter((g) => g.length > 0);
            let totalTableScore = 0;
            for (const group of cleanTable) {
              const meldScore = evaluateMeld(group);
              if (meldScore === null) return INVALID_MOVE;
              totalTableScore += meldScore;
            }

            // 若尚未破冰：不能改动原有桌面牌组，且新出牌组总分 >= 30
            if (!player.brokenIce) {
              if (cleanTable.length < G.table.length) return INVALID_MOVE;
              for (let i = 0; i < G.table.length; i++) {
                const origIds = G.table[i].map((t) => t.id).join(',');
                const curIds = (cleanTable[i] ?? []).map((t) => t.id).join(',');
                if (origIds !== curIds) return INVALID_MOVE;
              }
              let newMeldsScore = 0;
              for (let i = G.table.length; i < cleanTable.length; i++) {
                const s = evaluateMeld(cleanTable[i]);
                if (s === null) return INVALID_MOVE;
                newMeldsScore += s;
              }
              if (newMeldsScore < 30) return INVALID_MOVE;
              player.brokenIce = true;
            }

            G.table = cleanTable.map((g) => g.map((t) => oldMap.get(t.id)));
            const playedCount = player.hand.length - nextHandIds.length;
            player.hand = sortHand(nextHandIds.map((id) => oldMap.get(id)));
            G.lastAction = `座位${Number(pid) + 1} 打出了 ${playedCount} 张牌`;

            if (player.hand.length === 0) {
              G.winners = [pid];
              G.lastAction = `座位${Number(pid) + 1} 清空手牌获胜！`;
              return;
            }
            events.endTurn();
          },
        },
        drawTile: {
          client: false,
          move({ G, playerID, events }) {
            if (G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            const player = G.players[Number(pid)];
            if (G.pool.length > 0) {
              const drawn = G.pool.pop();
              player.hand = sortHand([...player.hand, drawn]);
              G.lastAction = `座位${Number(pid) + 1} 摸了 1 张牌`;
            } else {
              G.lastAction = `座位${Number(pid) + 1} 跳过（牌堆已空）`;
              // 如果全员都无法出牌且牌堆已空，可判断最小手牌分获胜
              const minLeft = Math.min(
                ...G.players.map((p) =>
                  p.hand.reduce((s, t) => s + (t.joker ? 30 : t.num), 0),
                ),
              );
              // 仅作正常跳过，避免误终局
              void minLeft;
            }
            events.endTurn();
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, playerID, random, events }) {
            if (!G.winners || String(playerID) !== '0') return INVALID_MOVE;
            const pool = createTiles(random);
            for (const p of G.players) {
              p.hand = sortHand(pool.splice(0, 14));
              p.brokenIce = false;
            }
            G.pool = pool;
            G.table = [];
            G.winners = null;
            G.lastAction = '新一局开始，每人已摸 14 张牌';
            events.endTurn({ next: '0' });
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (!G.winners) return;
    return { winners: G.winners, reason: '率先清空手牌' };
  },
  playerView({ G, playerID }) {
    const id = String(playerID);
    return {
      ...G,
      poolCount: G.pool?.length ?? 0,
      pool: [],
      players: G.players.map((p) => ({
        ...p,
        hand: p.id === id || G.winners ? p.hand : [],
        handCount: p.hand.length,
      })),
    };
  },
};
