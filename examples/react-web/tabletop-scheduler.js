import { Master } from 'boardgame.io/master';
import { chooseSplendorBotMove } from './src/tabletop/games/splendor/splendor-bots';
import { SillyKiller } from './src/tabletop/games/silly-killer/silly-killer';
import { chooseMiniGameBotMove } from './src/tabletop/shared/mini-games-bots';
import { chooseDoudizhuMove } from './src/tabletop/games/doudizhu/bot';
import {
  chooseSillyKillerMove,
  nextSillyKillerBot,
  sillyKillerDelay,
} from './src/tabletop/games/silly-killer/bot';
import { DDZ_DEAL_STEP_MS } from './src/tabletop/games/doudizhu/doudizhu';
import {
  nextDeadline,
  timeoutMove,
} from './src/tabletop/shared/timeout-controls';

export function createScheduler(server, gameRegistry) {
  const roomTimers = new Map();
  function cancelRoom(matchID) {
    const pending = roomTimers.get(matchID);
    if (pending) clearTimeout(pending.timer);
    roomTimers.delete(matchID);
  }
  function runGameMove(
    gameName,
    matchID,
    state,
    { playerID, name, args = [] },
  ) {
    const master = new Master(
      gameRegistry.get(gameName),
      server.db,
      server.transport.createTransportAPI(matchID),
    );
    return master.onUpdate(
      {
        type: 'MAKE_MOVE',
        payload: { type: name, args, playerID },
      },
      state._stateID,
      matchID,
      playerID,
    );
  }

  function botMove(gameName, state, checkOnly = false) {
    const { G } = state;
    const botPlayers = [
      ...new Set([...(G.bots ?? []), ...(G.autoPlayPlayers ?? [])]),
    ];
    if (!botPlayers.length || state.ctx.gameover || G.handResult) return null;
    const botState = G.autoPlayPlayers?.length
      ? { ...state, G: { ...G, bots: botPlayers } }
      : state;
    const activeG = botState.G;
    if (gameName === 'splendor' && activeG.pause?.status === 'paused')
      return null;
    if (!activeG.started && activeG.ready?.every(Boolean))
      return { playerID: '0', name: 'startGame' };
    if (gameName === SillyKiller.name)
      return checkOnly
        ? nextSillyKillerBot(activeG)
        : chooseSillyKillerMove(activeG);
    if (gameName === 'doudizhu') {
      if (activeG.stage === 'double') {
        const id = botPlayers.find(
          (pid) => activeG.players[pid]?.doubleChoice == null,
        );
        return id == null ? null : chooseDoudizhuMove(activeG, id);
      }
      const pid = String(state.ctx.currentPlayer);
      if (!activeG.started || !botPlayers.includes(pid)) return null;
      return checkOnly || chooseDoudizhuMove(activeG, pid);
    }
    if (checkOnly && ['guandan', 'xiangqi'].includes(gameName))
      return (
        state.ctx.phase === 'play' &&
        !G.roundWinners &&
        botPlayers.includes(state.ctx.currentPlayer)
      );
    if (gameName === 'splendor') return chooseSplendorBotMove(botState);
    return chooseMiniGameBotMove(gameName, botState);
  }

  const botDelay = (gameName) => (gameName === 'holdem' ? 180 : 400);
  function scheduleRoom(gameName, matchID, delay = botDelay(gameName)) {
    const due = Date.now() + delay;
    const previous = roomTimers.get(matchID);
    if (previous?.due <= due) return;
    if (previous) clearTimeout(previous.timer);
    const timer = setTimeout(async () => {
      if (roomTimers.get(matchID)?.timer !== timer) return;
      roomTimers.delete(matchID);
      try {
        await server.transport.getMatchQueue(matchID).add(async () => {
          let { state } = await server.db.fetch(matchID, { state: true });
          if (!state || state.ctx.gameover) return;
          const { G, ctx } = state;
          if (gameName === SillyKiller.name && nextSillyKillerBot(G)) {
            const { metadata } = await server.db.fetch(matchID, {
              metadata: true,
            });
            const wait =
              (metadata?.updatedAt ?? 0) + sillyKillerDelay(G) - Date.now();
            if (wait > 0) {
              scheduleRoom(gameName, matchID, wait);
              return;
            }
          }
          // 首叫或首出会让客户端收齐手牌。按本次发牌的时间等待，重连不重新计时。
          const openingDeal =
            (gameName === 'doudizhu' &&
              G.stage === 'bid' &&
              G.bids?.length === 0) ||
            (gameName === 'paodekuai' &&
              G.stage === 'play' &&
              G.played?.length === 0);
          if (
            openingDeal &&
            G.started &&
            (G.bots?.includes(ctx.currentPlayer) ||
              G.autoPlayPlayers?.includes(ctx.currentPlayer))
          ) {
            const { metadata } = await server.db.fetch(matchID, {
              metadata: true,
            });
            const duration =
              G.players[ctx.currentPlayer].hand.length * DDZ_DEAL_STEP_MS;
            const wait =
              (metadata?.updatedAt ?? 0) +
              duration +
              botDelay(gameName) -
              Date.now();
            if (wait > 0) {
              scheduleRoom(gameName, matchID, wait);
              return;
            }
          }
          const timedOut = nextDeadline(gameName, state.G) <= Date.now();
          const move = timedOut
            ? timeoutMove(gameName, state)
            : await botMove(gameName, state);
          if (move) {
            const before = state._stateID;
            await runGameMove(
              gameName,
              matchID,
              state,
              timedOut
                ? {
                    playerID: move.playerID,
                    name: 'resolveTimeout',
                    args: [move.name, move.args ?? []],
                  }
                : move,
            );
            ({ state } = await server.db.fetch(matchID, { state: true }));
            if (!state || state.ctx.gameover || state._stateID <= before)
              return;
          }
          const delay = Math.min(
            nextDeadline(gameName, state.G) - Date.now(),
            // Scheduling only needs to know whether a bot can move. Avoid
            // running an equity simulation twice for the same poker decision.
            botMove(
              gameName,
              gameName === 'holdem'
                ? {
                    ...state,
                    G: { ...state.G, settings: { difficulty: 'normal' } },
                  }
                : state,
              true,
            )
              ? botDelay(gameName)
              : Infinity,
          );
          if (Number.isFinite(delay))
            scheduleRoom(gameName, matchID, Math.max(1, delay));
        });
      } catch (error) {
        console.error('Could not advance game room:', error);
      }
    }, delay);
    roomTimers.set(matchID, { timer, due });
  }

  return { cancelRoom, scheduleRoom, runGameMove };
}
