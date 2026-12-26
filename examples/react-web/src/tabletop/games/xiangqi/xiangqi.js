import { chooseXiangqiMove } from './bot';
import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';
import { Xiangqi as XiangqiEngine } from './xiangqi-engine';

const INITIAL_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR r - - 0 1';

function initClocks(totalSeconds, stepSeconds, now = Date.now()) {
  const totalMs = totalSeconds > 0 ? totalSeconds * 1000 : null;
  const stepMs = stepSeconds > 0 ? stepSeconds * 1000 : null;
  return {
    totalMs: { 0: totalMs, 1: totalMs },
    stepMs,
    turnStartedAt: now,
    stepDeadlineAt: stepMs ? now + stepMs : null,
  };
}

function settleElapsed(G, pid, now = Date.now()) {
  if (!G.clocks) return { timedOut: false };
  const elapsed = Math.max(0, now - (G.clocks.turnStartedAt ?? now));
  const curTotal = G.clocks.totalMs?.[pid];
  if (curTotal != null) {
    const nextTotal = Math.max(0, curTotal - elapsed);
    G.clocks.totalMs[pid] = nextTotal;
    if (nextTotal === 0) return { timedOut: true, kind: '局时耗尽' };
  }
  if (G.clocks.stepDeadlineAt != null && now >= G.clocks.stepDeadlineAt) {
    return { timedOut: true, kind: '单步超时' };
  }
  return { timedOut: false };
}

function advanceClock(G, now = Date.now()) {
  if (!G.clocks) return;
  G.clocks.turnStartedAt = now;
  G.clocks.stepDeadlineAt = G.clocks.stepMs ? now + G.clocks.stepMs : null;
}

export const Xiangqi = {
  name: 'xiangqi',
  minPlayers: 2,
  maxPlayers: 2,
  disableUndo: true,
  setup({ ctx }, options) {
    return {
      difficulty: ['easy', 'hard'].includes(options?.difficulty)
        ? options.difficulty
        : 'normal',
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      totalSeconds: 600,
      stepSeconds: 60,
      clocks: null,
      fen: INITIAL_FEN,
      history: [],
      captured: { 0: [], 1: [] },
      lastMove: null,
      inCheck: false,
      winner: null,
      draw: false,
      reason: '',
      resignedBy: null,
      undoRequest: null,
      drawOffer: null,
    };
  },
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        ...buildLobbyMoves(),
        setTimeControl: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, totalSeconds, stepSeconds) {
            if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
            if ([0, 300, 600, 900, 1200].includes(totalSeconds)) {
              G.totalSeconds = totalSeconds;
            }
            if ([0, 30, 60, 90].includes(stepSeconds)) {
              G.stepSeconds = stepSeconds;
            }
          },
        },
        startGame: {
          client: false,
          move({ G, playerID, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            G.started = true;
            G.clocks = initClocks(G.totalSeconds ?? 600, G.stepSeconds ?? 60);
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
            const pid = String(playerID);
            const now = Date.now();
            const timeout = settleElapsed(G, pid, now);
            if (timeout.timedOut && timeout.kind === '单步超时')
              return INVALID_MOVE;
            if (timeout.timedOut) {
              G.winner = pid === '0' ? '1' : '0';
              G.reason = `对方${timeout.kind}`;
              return;
            }

            const engine = new XiangqiEngine(G.fen);
            const expectedTurn = pid === '0' ? 'r' : 'b';
            if (engine.turn() !== expectedTurn) return INVALID_MOVE;
            const result = engine.move({ from, to });
            if (!result) return INVALID_MOVE;

            if (result.captured) {
              G.captured ??= { 0: [], 1: [] };
              G.captured[pid].push(result.captured);
            }
            G.history.push({
              fen: G.fen,
              from,
              to,
              playerID: pid,
              captured: result.captured ?? null,
            });
            G.fen = engine.fen();
            G.lastMove = { from, to, playerID: pid };
            G.inCheck = engine.in_check();
            G.undoRequest = null;
            G.drawOffer = null;

            if (engine.in_checkmate()) {
              G.winner = pid;
              G.reason = '绝杀';
              return;
            }
            if (engine.in_stalemate()) {
              G.winner = pid;
              G.reason = '困毙';
              return;
            }
            if (engine.in_draw()) {
              G.draw = true;
              G.reason = '双方和棋';
              return;
            }
            advanceClock(G, now);
            events.endTurn();
          },
        },
        claimTimeout: {
          client: false,
          noLimit: true,
          move(context) {
            const { G, ctx } = context;
            if (G.winner || G.draw || !G.clocks) return INVALID_MOVE;
            const pid = String(ctx.currentPlayer);
            const { stepDeadlineAt, totalMs, turnStartedAt } = G.clocks;
            const now = Date.now();
            if (totalMs[pid] != null && now >= turnStartedAt + totalMs[pid]) {
              G.clocks.totalMs[pid] = 0;
              G.winner = pid === '0' ? '1' : '0';
              G.reason = '对方局时耗尽';
              return;
            }
            if (stepDeadlineAt == null || now < stepDeadlineAt)
              return INVALID_MOVE;
            const move = chooseXiangqiMove(G, pid);
            if (!move) return INVALID_MOVE;
            G.clocks.stepDeadlineAt = null;
            return Xiangqi.phases.play.moves.makeMove.move(
              context,
              ...move.args,
            );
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
        requestDraw: {
          client: false,
          noLimit: true,
          move({ G, playerID }) {
            if (G.winner || G.draw || G.drawOffer) return INVALID_MOVE;
            G.drawOffer = String(playerID);
          },
        },
        respondDraw: {
          client: false,
          noLimit: true,
          move({ G, playerID }, accept) {
            if (!G.drawOffer || G.drawOffer === String(playerID))
              return INVALID_MOVE;
            G.drawOffer = null;
            if (accept) {
              G.draw = true;
              G.reason = '双方协议和棋';
            }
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
              if (last.captured && G.captured?.[last.playerID]?.length) {
                G.captured[last.playerID].pop();
              }
              target = last;
              if (last.playerID === requester) break;
            }
            if (!target) return;
            G.fen = target.fen;
            const engine = new XiangqiEngine(G.fen);
            G.inCheck = engine.in_check();
            const prev = G.history.at(-1);
            G.lastMove = prev
              ? { from: prev.from, to: prev.to, playerID: prev.playerID }
              : null;
            advanceClock(G, Date.now());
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
            G.captured = { 0: [], 1: [] };
            G.lastMove = null;
            G.inCheck = false;
            G.winner = null;
            G.draw = false;
            G.reason = '';
            G.resignedBy = null;
            G.undoRequest = null;
            G.drawOffer = null;
            G.clocks = initClocks(G.totalSeconds ?? 600, G.stepSeconds ?? 60);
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
