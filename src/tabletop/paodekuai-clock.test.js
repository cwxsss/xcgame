import { InitializeGame, CreateGameReducer } from 'boardgame.io/internal';
import { cardEngines } from '../../examples/react-web/src/tabletop/shared/card-engines';
import { withTimeoutControls } from '../../examples/react-web/src/tabletop/shared/timeout-controls';
import { createPaodekuaiDeck } from '../../examples/react-web/src/tabletop/games/paodekuai/paodekuai';

const engine = cardEngines.paodekuai;

test('跑得快标准牌堆为 48 张', () => {
  expect(createPaodekuaiDeck()).toHaveLength(48);
  expect(createPaodekuaiDeck().some((card) => card.rank > 15)).toBe(false);
});

test('无合法牌型时当前玩家十秒，其他视角仍看到房间三十秒', () => {
  const now = Date.now();
  const state = InitializeGame({ game: engine.Game, numPlayers: 3 });
  const G = {
    ...state.G,
    started: true,
    settings: { seconds: 30 },
    cardDeadline: now + 10_000,
    cardDeadlinePlayer: '1',
  };
  const current = engine.Game.playerView({ ...state, G, playerID: '1' });
  const other = engine.Game.playerView({ ...state, G, playerID: '0' });
  const spectator = engine.Game.playerView({ ...state, G, playerID: null });
  expect(current.cardDeadline).toBe(G.cardDeadline);
  expect(other.cardDeadline).toBe(now + 30_000);
  expect(spectator.cardDeadline).toBe(now + 30_000);
  expect(current.cardTurnSeconds).toBe(10);
  expect(other.cardTurnSeconds).toBe(30);
  expect(current).not.toHaveProperty('cardPublicDeadline');
  expect(current).not.toHaveProperty('cardDeadlinePlayer');
});

test('能压和首出沿用房间计时', () => {
  const base = {
    settings: { seconds: 30 },
    played: [{}],
    lastPlay: null,
    lastPlayer: null,
    players: [{ hand: [] }, { hand: [] }, { hand: [] }],
  };
  expect(engine.turnSeconds(base, '1')).toBe(30);
  expect(
    engine.turnSeconds(
      {
        ...base,
        lastPlay: { shape: { type: 'single', high: 7, length: 1, groups: 1 } },
        lastPlayer: '0',
        players: [{ hand: [] }, { hand: [{ id: 1, rank: 8 }] }, { hand: [] }],
      },
      '1',
    ),
  ).toBe(30);
  expect(
    engine.turnSeconds(
      {
        ...base,
        lastPlay: { shape: { type: 'single', high: 14, length: 1, groups: 1 } },
        lastPlayer: '0',
        players: [{ hand: [] }, { hand: [{ id: 1, rank: 3 }] }, { hand: [] }],
      },
      '1',
    ),
  ).toBe(10);
});

test('真实过牌后服务端把短时限绑定到下一位玩家', () => {
  const reducer = (state, payload) =>
    CreateGameReducer({ game: engine.Game })(state, {
      type: 'MAKE_MOVE',
      payload,
    });
  let state = InitializeGame({ game: engine.Game, numPlayers: 3 });
  state = {
    ...state,
    G: { ...state.G, ready: [true, true, true] },
  };
  state = reducer(state, { type: 'startGame', playerID: '0', args: [] });
  state = {
    ...state,
    G: {
      ...state.G,
      played: [{}],
      lastPlayer: '0',
      lastPlay: {
        playerID: '0',
        cards: [{ id: 40, rank: 14 }],
        shape: { type: 'single', high: 14, length: 1, groups: 1 },
      },
      players: state.G.players.map((player, index) => ({
        ...player,
        hand: index === 0 ? player.hand : [{ id: 40 + index, rank: 3 }],
      })),
    },
    ctx: { ...state.ctx, phase: 'play', currentPlayer: '2' },
  };
  state = reducer(state, { type: 'passTurn', playerID: '2', args: [] });
  expect(state.G.cardDeadlinePlayer).toBe('1');
  expect(state.G.cardDeadline - Date.now()).toBeGreaterThan(8500);
  const other = engine.Game.playerView({ ...state, playerID: '2' });
  expect(other.cardDeadline).toBe(state.G.cardDeadline + 20_000);
});

test.each([0, 15, 60])(
  '房间时限 %i 秒时取消托管仍使用本轮短时限',
  (seconds) => {
    const { cancelAutoPlay } = withTimeoutControls(engine.Game).phases.play
      .moves;
    const G = {
      settings: { seconds },
      cardDeadline: 1,
      cardDeadlinePlayer: '0',
      autoPlayPlayers: ['0'],
      autoTimeouts: { 0: 4 },
    };
    const now = Date.now();
    cancelAutoPlay.move({ G, ctx: { currentPlayer: '0' } }, '0');
    expect(G.cardDeadline).toBeGreaterThanOrEqual(now + 10_000);
    expect(G.cardDeadline).toBeLessThanOrEqual(Date.now() + 10_000);
  },
);
