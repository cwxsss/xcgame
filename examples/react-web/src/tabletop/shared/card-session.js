import { ActivePlayers, INVALID_MOVE } from 'boardgame.io/core';
import {
  createSeriesState,
  recordSeriesRound,
  finishSeries,
  NO_REPLY_SECONDS,
  PUBLIC_REPLY_SECONDS,
  publicReplyDeadline,
} from './card-series';
import { chooseStrategy } from './card-strategy';
import { sealDeal, filterProof } from './card-proof';

import { settingsFor } from './room-settings';
export { settingsFor, seriesSettings } from './room-settings';
const initial = (game) =>
  Object.fromEntries(settingsFor(game).map(([, k, values]) => [k, values[0]]));
const old = (game, G) => game === 'niuniu' && !G.bankerV2;
function resetClock(G, seconds = G.settings?.seconds, playerID = null) {
  const startedAt = Date.now();
  G.cardDeadline = seconds ? startedAt + seconds * 1000 : null;
  if (playerID != null && seconds === NO_REPLY_SECONDS) {
    G.cardDeadlinePlayer = String(playerID);
  } else if (G.cardDeadlinePlayer != null) {
    delete G.cardDeadlinePlayer;
  }
}

function nextCardPlayer(game, state) {
  if (game !== 'paodekuai' || state.playerID == null) return null;
  const count = state.G.players?.length ?? 3;
  return String((Number(state.playerID) + count - 1) % count);
}

function clockSeconds(engine, G, playerID) {
  return engine.turnSeconds
    ? engine.turnSeconds(G, playerID)
    : G.settings?.seconds;
}
export function withCardSession(engine) {
  const base = engine.Game,
    game = base.name;
  const { lobby, play } = base.phases;
  const start = lobby.moves.startGame;
  function startHand(state, ...args) {
    const { G } = state;
    const result = start.move(state, ...args);
    if (result === INVALID_MOVE || old(game, G)) return result;
    G.settings ??= initial(game);
    G.series ??= createSeriesState(G.ready.length, G.settings.seriesTarget);
    sealDeal(G, game);
    const playerID =
      game === 'paodekuai' ? String(G.startingPlayer ?? 0) : null;
    resetClock(G, clockSeconds(engine, G, playerID), playerID);
  }
  const moves = {};
  for (const [key, original] of Object.entries(play.moves)) {
    const def = typeof original === 'function' ? { move: original } : original;
    moves[key] = {
      ...def,
      move(state, ...args) {
        const { G, events } = state;
        if (old(game, G)) return def.move(state, ...args);
        if (G.handResult) return INVALID_MOVE;
        const previous = G.stage;
        const wasDue = G.cardDeadline && Date.now() >= G.cardDeadline;
        const value = def.move(state, ...args);
        if (value === INVALID_MOVE) return value;
        if (wasDue && !G.bots?.includes(state.playerID))
          G.lastTimeout = state.playerID;
        const result = base.endIf(state);
        if (result) {
          G.handResult = result;
          resetClock(G, 0);
          const roundPlayers =
            game === 'paodekuai' && G.roundResults?.at(-1)?.delta
              ? G.players.map((player, index) => ({
                  score: G.roundResults.at(-1).delta[index] ?? 0,
                }))
              : (G.players ??
                G.hands.map((_, i) => ({
                  score: i === G.winner ? G.points : 0,
                })));
          recordSeriesRound(G, result, roundPlayers);
          if (G.series.finished) finishSeries(G);
          else events.setPhase('between');
        } else if (!G.bankerV2 || previous !== G.stage) {
          const playerID = nextCardPlayer(game, state);
          resetClock(G, clockSeconds(engine, G, playerID), playerID);
        }
        return value;
      },
    };
  }
  const Game = {
    ...base,
    setup(state, setupData = {}) {
      const settings = initial(game);
      for (const [, key, values] of settingsFor(game)) {
        if (values.includes(setupData?.[key])) settings[key] = setupData[key];
      }
      return {
        ...base.setup(state, game === 'paodekuai' ? setupData : undefined),
        settings,
      };
    },
    phases: {
      lobby: {
        ...lobby,
        moves: {
          ...lobby.moves,
          startGame: { ...start, move: startHand },
          configureTable: {
            client: false,
            ignoreStaleStateID: true,
            move({ G, playerID }, key, value) {
              if (
                playerID !== '0' ||
                G.started ||
                old(game, G) ||
                !settingsFor(game).some(
                  ([, k, values]) => k === key && values.includes(value),
                )
              )
                return INVALID_MOVE;
              G.settings = { ...initial(game), ...G.settings, [key]: value };
            },
          },
        },
      },
      play: { ...play, moves },
      between: {
        turn: { activePlayers: ActivePlayers.ALL },
        moves: {
          nextHand: {
            client: false,
            move(state) {
              const { playerID, G, events } = state;
              if (playerID !== '0' || !G.handResult || G.series.finished)
                return INVALID_MOVE;
              const { settings, series, bots, ready, base: baseValue } = G;

              const fresh = base.setup(state);
              Object.assign(fresh, {
                settings,
                series: { ...series, round: series.round + 1 },
                ready,
              });
              if (bots) fresh.bots = bots;
              if (baseValue != null) fresh.base = baseValue;
              startHand({
                ...state,
                G: fresh,
                events: { endPhase: () => events.setPhase('play') },
              });
              return fresh;
            },
          },
          finishSeries: {
            client: false,
            move({ G, playerID }) {
              if (playerID !== '0' || !G.handResult) return INVALID_MOVE;
              finishSeries(G);
            },
          },
        },
      },
    },
    endIf(state) {
      return old(game, state.G) ? base.endIf(state) : state.G.finalResult;
    },
    playerView(state) {
      const view = base.playerView(state);
      if (!state.G.started || old(game, state.G)) return view;
      if (game === 'colorcards') view.discard = state.G.pile;
      filterProof(state.G, view, state.playerID, game);
      if (game === 'paodekuai') {
        const viewer = state.playerID == null ? null : String(state.playerID);
        view.cardTurnSeconds = state.G.settings?.seconds ?? 60;
        if (state.G.cardDeadlinePlayer != null) {
          const own = state.G.cardDeadlinePlayer === viewer;
          view.cardTurnSeconds = own ? NO_REPLY_SECONDS : PUBLIC_REPLY_SECONDS;
          if (!own)
            view.cardDeadline = publicReplyDeadline(state.G.cardDeadline);
        }
        delete view.cardDeadlinePlayer;
      }
      return view;
    },
  };
  return {
    ...engine,
    Game,
    bot(state) {
      if (state.G.handResult || state.ctx.gameover) return null;
      if (old(game, state.G)) return engine.bot(state);
      return chooseStrategy(game, state, engine.bot);
    },
  };
}
