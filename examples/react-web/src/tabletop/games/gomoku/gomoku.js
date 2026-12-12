import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';

const SIZE = 15;

function findWinningLine(board, row, col, stone) {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (const [dr, dc] of dirs) {
    const line = [[row, col]];
    for (const sign of [-1, 1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (
        r >= 0 &&
        r < SIZE &&
        c >= 0 &&
        c < SIZE &&
        board[r][c] === stone
      ) {
        if (sign < 0) line.unshift([r, c]);
        else line.push([r, c]);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (line.length >= 5) return line;
  }
  return null;
}

function createBoard() {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
}

function settle({ G, ctx }, now = Date.now()) {
  if (G.turnStartedAt == null) return;
  const id = ctx.currentPlayer;
  const end = Math.min(now, G.actionClocks?.deadlines?.[id] ?? Infinity);
  G.elapsedMs[id] += Math.max(0, end - G.turnStartedAt);
  G.turnStartedAt = null;
  G.actionClocks = { deadlines: {} };
}

// 定时任务和玩家操作共用判定，避免网络延迟导致超时后仍可落子。
function expire(state) {
  const { G, ctx, events } = state;
  const id = ctx.currentPlayer;
  const deadline = G.actionClocks?.deadlines?.[id];
  if (deadline == null || Date.now() < deadline) return false;
  settle(state, deadline);
  G.undoRequest = null;
  if (++G.timeouts[id] >= 5) {
    G.resignedBy = id;
    G.winner = id === '0' ? '1' : '0';
  } else events.endTurn();
  return true;
}

function undo(state, requester) {
  const { G, events } = state;
  settle(state);
  G.undoRequest = null;
  while (G.history.length) {
    const last = G.history.pop();
    G.board[last.row][last.col] = null;
    if (last.playerID === requester) break;
  }
  G.lastMove = G.history.at(-1) ?? null;
  events.endTurn({ next: requester });
}

export const Gomoku = {
  name: 'gomoku',
  minPlayers: 2,
  maxPlayers: 2,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      stepSeconds: 60,
      ready: Array(ctx.numPlayers).fill(false),
      board: createBoard(),
      history: [],
      lastMove: null,
      winLine: null,
      winner: null,
      draw: false,
      resignedBy: null,
      undoRequest: null,
    };
  },
  phases: {
    lobby: {
      start: true,
      next: 'opening',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        ...buildLobbyMoves(),
        setStepSeconds: {
          client: false,
          ignoreStaleStateID: true,
          move({ G, playerID }, seconds) {
            if (
              playerID !== '0' ||
              !Number.isInteger(seconds) ||
              (seconds !== 0 && (seconds < 5 || seconds > 600))
            )
              return INVALID_MOVE;
            G.stepSeconds = seconds;
          },
        },
        startGame: {
          client: false,
          ignoreStaleStateID: true,
          move({ G, playerID, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            G.started = true;
            G.stepSeconds ??= 60;
            G.choices = {};
            G.blackID = null;
            G.dice = null;
            G.elapsedMs = [0, 0];
            G.timeouts = [0, 0];
            G.turnStartedAt = null;
            events.endPhase();
          },
        },
      },
    },
    opening: {
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        chooseFirst: {
          client: false,
          ignoreStaleStateID: true,
          move({ G, playerID, events, random }, choice) {
            if (!['0', '1', 'dice'].includes(choice)) return INVALID_MOVE;
            const other = playerID === '0' ? '1' : '0';
            G.choices[playerID] = choice;
            if (G.bots?.includes(other)) G.choices[other] = choice;
            if (G.choices[other] !== choice) return;
            if (choice === 'dice') {
              G.dice = random.Shuffle([1, 2, 3, 4, 5, 6]).slice(0, 2);
              G.blackID = G.dice[0] > G.dice[1] ? '0' : '1';
            } else G.blackID = choice;
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: {
        order: {
          ...TurnOrder.RESET,
          first: ({ G }) => Number(G.blackID ?? '0'),
        },
        activePlayers: ActivePlayers.ALL,
        onBegin({ G, ctx }) {
          G.elapsedMs ??= [0, 0];
          G.timeouts ??= [0, 0];
          G.turnStartedAt = Date.now();
          G.actionClocks = {
            deadlines: G.stepSeconds
              ? { [ctx.currentPlayer]: G.turnStartedAt + G.stepSeconds * 1000 }
              : {},
          };
        },
      },
      moves: {
        markActionTimeouts: {
          client: false,
          move(state) {
            if (!expire(state)) return INVALID_MOVE;
          },
        },
        placeStone: {
          client: false,
          move(state, row, col) {
            const { G, ctx, playerID, events } = state;
            if (playerID !== ctx.currentPlayer) return INVALID_MOVE;
            if (expire(state)) return;
            if (
              !Number.isInteger(row) ||
              !Number.isInteger(col) ||
              row < 0 ||
              row >= SIZE ||
              col < 0 ||
              col >= SIZE ||
              G.board[row][col] !== null
            ) {
              return INVALID_MOVE;
            }
            settle(state);
            const stone = String(playerID);
            G.board[row][col] = stone;
            G.lastMove = { row, col, playerID: stone };
            G.history.push({ row, col, playerID: stone });
            G.undoRequest = null;

            const line = findWinningLine(G.board, row, col, stone);
            if (line) {
              G.winLine = line;
              G.winner = stone;
              return;
            }
            if (G.history.length >= SIZE * SIZE) {
              G.draw = true;
              return;
            }
            events.endTurn();
          },
        },
        resign: {
          client: false,
          noLimit: true,
          move(state) {
            if (expire(state)) return;
            settle(state);
            const { G, playerID } = state;
            G.resignedBy = playerID;
            G.winner = playerID === '0' ? '1' : '0';
          },
        },
        requestUndo: {
          client: false,
          noLimit: true,
          move(state) {
            if (expire(state)) return;
            const { G, playerID } = state;
            if (
              G.undoRequest ||
              !G.history.some((m) => m.playerID === playerID)
            )
              return INVALID_MOVE;
            if (G.bots?.length) undo(state, playerID);
            else G.undoRequest = playerID;
          },
        },
        respondUndo: {
          client: false,
          noLimit: true,
          move(state, accept) {
            if (expire(state)) return;
            const { G, playerID } = state;
            if (!G.undoRequest || G.undoRequest === playerID)
              return INVALID_MOVE;
            if (accept === true) undo(state, G.undoRequest);
            else G.undoRequest = null;
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (G.winner) {
      return {
        winners: [G.winner],
        reason: G.timeouts?.some((n) => n >= 5)
          ? '累计超时 5 次，自动认输'
          : G.resignedBy
            ? '对方认输'
            : '五子连珠',
      };
    }
    if (G.draw) {
      return { winners: [], draw: true, reason: '棋盘已满，和棋' };
    }
  },
};
