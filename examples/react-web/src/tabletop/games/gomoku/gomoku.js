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

export const Gomoku = {
  name: 'gomoku',
  minPlayers: 2,
  maxPlayers: 2,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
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
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        ...buildLobbyMoves(),
        startGame: {
          client: false,
          move({ G, playerID, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            G.started = true;
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: { order: TurnOrder.RESET },
      moves: {
        placeStone: {
          client: false,
          move({ G, ctx, playerID, events }, row, col) {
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
          move({ G, playerID }) {
            if (G.winner || G.draw) return INVALID_MOVE;
            const loser = String(playerID);
            G.resignedBy = loser;
            G.winner = loser === '0' ? '1' : '0';
          },
        },
        requestUndo: {
          client: false,
          noLimit: true,
          move({ G, playerID }) {
            if (G.winner || G.draw || !G.history.length || G.undoRequest)
              return INVALID_MOVE;
            G.undoRequest = String(playerID);
          },
        },
        respondUndo: {
          client: false,
          noLimit: true,
          move({ G, playerID, events }, accept) {
            if (!G.undoRequest || G.undoRequest === String(playerID))
              return INVALID_MOVE;
            const requester = G.undoRequest;
            G.undoRequest = null;
            if (!accept) return;
            // 回退到请求方上一手之前
            while (G.history.length > 0) {
              const last = G.history.pop();
              G.board[last.row][last.col] = null;
              if (last.playerID === requester) break;
            }
            const prev = G.history.at(-1) ?? null;
            G.lastMove = prev;
            if (String(requester) !== String(G.winner)) {
              // 若原本不是当前回合，将回合交还给请求悔棋方
              events.endTurn({ next: requester });
            }
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, playerID, events }) {
            if (!G.winner && !G.draw) return INVALID_MOVE;
            if (String(playerID) !== '0') return INVALID_MOVE;
            G.board = createBoard();
            G.history = [];
            G.lastMove = null;
            G.winLine = null;
            G.winner = null;
            G.draw = false;
            G.resignedBy = null;
            G.undoRequest = null;
            events.endTurn({ next: '0' });
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (G.winner) {
      return {
        winners: [G.winner],
        reason: G.resignedBy ? '对方认输' : '五子连珠',
      };
    }
    if (G.draw) {
      return { winners: [], draw: true, reason: '棋盘已满，和棋' };
    }
  },
};
