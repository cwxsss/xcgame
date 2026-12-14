import { ActivePlayers, INVALID_MOVE } from 'boardgame.io/core';
import {
  createSeriesState,
  recordSeriesRound,
  finishSeries,
  STEP_SECONDS,
  SERIES_TARGETS,
} from './card-series';
import { chooseStrategy } from './card-strategy';
import { sealDeal, filterProof } from './card-proof';

const banker = [
  '坐庄方式',
  'banker',
  ['bid', 'host', 'random'],
  ['暗抢', '房主坐庄', '随机庄家'],
];
const options = {
  holdem: ['大小盲', 'blind', [20, 10, 40], ['10 / 20', '5 / 10', '20 / 40']],
  zjh: ['开牌轮数', 'rounds', [3, 2, 4]],
  niuniu: banker,
  paigow: banker,
  paodekuai: ['炸弹每家付分', 'bomb', [5, 0, 10]],
  colorcards: ['起手张数', 'initial', [7, 5, 9]],
};
export const seriesSettings = [
  [
    '对局局数',
    'seriesTarget',
    SERIES_TARGETS,
    ['1 局', '5 局', '10 局', '不限'],
  ],
  [
    '每步时限',
    'seconds',
    STEP_SECONDS,
    ['60 秒', '15 秒', '30 秒', '90 秒', '不限'],
  ],
];

export const settingsFor = (game) => {
  // 斗地主的附加玩法单独配置。
  if (game === 'doudizhu') return seriesSettings;
  return [
    ...seriesSettings,
    [
      'AI 难度',
      'difficulty',
      ['normal', 'easy', 'hard'],
      ['普通', '简单', '困难'],
    ],
    options[game],
  ];
};
const initial = (game) =>
  Object.fromEntries(settingsFor(game).map(([, k, values]) => [k, values[0]]));
const old = (game, G) => game === 'niuniu' && !G.bankerV2;
function resetClock(G) {
  G.cardDeadline = G.settings?.seconds
    ? Date.now() + G.settings.seconds * 1000
    : null;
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
    resetClock(G);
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
          G.cardDeadline = null;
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
        } else if (!G.bankerV2 || previous !== G.stage) resetClock(G);
        return value;
      },
    };
  }
  const Game = {
    ...base,
    setup(state, setupData = {}) {
      const settings = initial(game);
      if (game === 'paodekuai') {
        for (const [, key, values] of settingsFor(game)) {
          if (values.includes(setupData?.[key])) settings[key] = setupData[key];
        }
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
