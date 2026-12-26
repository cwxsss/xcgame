import { cardEngines } from './card-engines';
import { NO_REPLY_SECONDS } from './card-series';
import { chooseMiniGameBotMove } from './mini-games-bots';
import { chooseDoudizhuMove } from '../games/doudizhu/bot';
import { INVALID_MOVE } from 'boardgame.io/core';

// Both controls are server-only. Count only a successfully applied timeout
// move, in the same transaction so there is no extra turn or stale snapshot.
export function withTimeoutControls(game) {
  const play = game.phases.play;
  if (!play?.moves) return game;
  const moves = {
    ...play.moves,
    resolveTimeout: {
      client: false,
      noLimit: true,
      redact: true,
      move(context, name, args) {
        const { G, playerID } = context;
        const action = play.moves[name];
        if (!action) return INVALID_MOVE;
        const pid = String(playerID);
        if (!G.bots?.includes(pid) && !G.autoPlayPlayers?.includes(pid)) {
          G.autoTimeouts ??= {};
          G.autoTimeouts[pid] = (G.autoTimeouts[pid] ?? 0) + 1;
          if (G.autoTimeouts[pid] >= 4) (G.autoPlayPlayers ??= []).push(pid);
        }
        return (action.move ?? action)(context, ...args);
      },
    },
    cancelAutoPlay: {
      client: false,
      noLimit: true,
      move({ G, ctx }, pid) {
        if (!G.autoPlayPlayers?.includes(pid)) return INVALID_MOVE;
        G.autoPlayPlayers = G.autoPlayPlayers.filter((id) => id !== pid);
        G.autoTimeouts[pid] = 0;
        if (G.timeoutCounts) G.timeoutCounts[pid] = 0;
        if (G.timeouts) G.timeouts[pid] = 0;
        if (G.actionClocks?.deadlines?.[pid]) {
          const seconds =
            G.actionClocks.seconds ??
            G.actionSeconds ??
            G.stepSeconds ??
            (G.timer?.durationMs ?? 60000) / 1000;
          G.actionClocks.deadlines[pid] = Date.now() + seconds * 1000;
        }
        const active = String(G.currentPlayer ?? G.turn ?? ctx.currentPlayer);
        if (G.cardDeadline && !G.bankerV2 && active === pid) {
          const seconds =
            G.cardDeadlinePlayer === pid
              ? NO_REPLY_SECONDS
              : G.settings.seconds;
          G.cardDeadline = Date.now() + seconds * 1000;
        }
      },
    },
    enableAutoPlay: {
      client: false,
      noLimit: true,
      move({ G, ctx }, pid) {
        const target = String(pid);
        if (
          !/^\d+$/.test(target) ||
          Number(target) >= ctx.numPlayers ||
          G.bots?.includes(target)
        )
          return INVALID_MOVE;
        G.autoPlayPlayers ??= [];
        if (!G.autoPlayPlayers.includes(target)) G.autoPlayPlayers.push(target);
        G.autoTimeouts ??= {};
      },
    },
  };
  return {
    ...game,
    phases: { ...game.phases, play: { ...play, moves } },
    playerView(state) {
      const view = game.playerView ? game.playerView(state) : state.G;
      return { ...view, autoPlayPlayers: state.G.autoPlayPlayers ?? [] };
    },
  };
}

export function nextDeadline(gameName, G) {
  if (gameName === 'xiangqi' && G.clocks) {
    const { turnStartedAt, stepDeadlineAt, totalMs } = G.clocks;
    const left = totalMs[G.fen.split(' ')[1] === 'r' ? '0' : '1'];
    return Math.min(
      stepDeadlineAt ?? Infinity,
      left == null ? Infinity : turnStartedAt + left,
    );
  }
  if (Object.hasOwn(cardEngines, gameName)) return G.cardDeadline ?? Infinity;
  if (gameName === 'splendor' && G.pause?.status === 'paused') return Infinity;
  const legacySplendor = gameName === 'splendor' && G.afkPlayers == null;
  const clocks = G.actionClocks;
  // 同时超时会一起标记，每个未表态的座位仍需单独处理。
  if (
    (gameName === 'doudizhu' && G.stage === 'double') ||
    (gameName === 'mahjong' && G.stage === 'claim')
  ) {
    return Math.min(...Object.values(clocks?.deadlines ?? {}));
  }
  return Math.min(
    ...Object.entries(clocks?.deadlines ?? {})
      .filter(([id]) => legacySplendor || !clocks.marked?.includes(id))
      .map(([, deadline]) => deadline),
  );
}

export function timeoutMove(gameName, state) {
  const { G, ctx } = state;
  if (gameName === 'doudizhu') {
    if (G.stage === 'bid') {
      return {
        playerID: ctx.currentPlayer,
        name: 'bidLandlord',
        args: [G.caller == null ? 'pass' : 'decline'],
      };
    }
    if (G.stage === 'double') {
      const playerID = Object.keys(G.actionClocks.deadlines).find(
        (id) => G.actionClocks.deadlines[id] <= Date.now(),
      );
      return { playerID, name: 'chooseDouble', args: [1] };
    }
    const playerID = String(ctx.currentPlayer);
    return (
      chooseDoudizhuMove(G, playerID) ?? {
        playerID,
        name: 'passTurn',
        args: [],
      }
    );
  }
  if (gameName === 'xiangqi')
    return { playerID: ctx.currentPlayer, name: 'claimTimeout' };
  if (gameName === 'mahjong' || gameName === 'guandan') {
    const expired = Object.keys(G.actionClocks.deadlines).filter(
      (id) => G.actionClocks.deadlines[id] <= Date.now(),
    );
    return chooseMiniGameBotMove(gameName, {
      ...state,
      G: { ...G, bots: expired },
    });
  }
  if (Object.hasOwn(cardEngines, gameName)) {
    return cardEngines[gameName].bot({
      ...state,
      G: {
        ...G,
        bots: ctx.playOrder,
        settings: { ...G.settings, difficulty: 'normal' },
      },
    });
  }
  return {
    playerID: ctx.currentPlayer,
    name: 'markActionTimeouts',
  };
}
