import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from './SharedGameLobby';
import { Xiangqi as XiangqiEngine } from './xiangqi-engine';

const INITIAL_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR r - - 0 1';

export const Xiangqi = {
  name: 'xiangqi',
  minPlayers: 2,
  maxPlayers: 2,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      fen: INITIAL_FEN,
      history: [],
      lastMove: null,
      inCheck: false,
      winner: null,
      draw: false,
      reason: '',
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
        makeMove: {
          client: false,
          move({ G, playerID, events }, from, to) {
            if (G.winner || G.draw) return INVALID_MOVE;
            const engine = new XiangqiEngine(G.fen);
            const expectedTurn = String(playerID) === '0' ? 'r' : 'b';
            if (engine.turn() !== expectedTurn) return INVALID_MOVE;
            const result = engine.move({ from, to });
            if (!result) return INVALID_MOVE;

            G.history.push({
              fen: G.fen,
              from,
              to,
              playerID: String(playerID),
            });
            G.fen = engine.fen();
            G.lastMove = { from, to, playerID: String(playerID) };
            G.inCheck = engine.inCheck();
            G.undoRequest = null;

            if (engine.isCheckmate()) {
              G.winner = String(playerID);
              G.reason = '绝杀';
              return;
            }
            if (engine.isStalemate()) {
              G.winner = String(playerID);
              G.reason = '困毙';
              return;
            }
            if (engine.isDraw()) {
              G.draw = true;
              G.reason = '双方和棋';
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
            G.reason = '对方认输';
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

            let target = null;
            while (G.history.length > 0) {
              const last = G.history.pop();
              target = last;
              if (last.playerID === requester) break;
            }
            if (!target) return;
            G.fen = target.fen;
            const engine = new XiangqiEngine(G.fen);
            G.inCheck = engine.inCheck();
            const prev = G.history.at(-1);
            G.lastMove = prev
              ? { from: prev.from, to: prev.to, playerID: prev.playerID }
              : null;
            events.endTurn({ next: requester });
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, playerID, events }) {
            if ((!G.winner && !G.draw) || String(playerID) !== '0')
              return INVALID_MOVE;
            G.fen = INITIAL_FEN;
            G.history = [];
            G.lastMove = null;
            G.inCheck = false;
            G.winner = null;
            G.draw = false;
            G.reason = '';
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
      return { winners: [G.winner], reason: G.reason || '获胜' };
    }
    if (G.draw) {
      return { winners: [], draw: true, reason: G.reason || '和棋' };
    }
  },
};
