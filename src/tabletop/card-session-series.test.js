import { INVALID_MOVE } from 'boardgame.io/core';
import { CreateGameReducer, InitializeGame } from 'boardgame.io/internal';
import { cardEngines } from '../../examples/react-web/src/tabletop/shared/card-engines';

test('跑得快多局继承配置，每局结算暂停超时和 AI', () => {
  const engine = cardEngines.paodekuai;
  const game = { ...engine.Game, seed: 'paodekuai-series-test' };
  const reduce = CreateGameReducer({ game });
  let state = InitializeGame({
    game,
    numPlayers: 3,
    setupData: { seriesTarget: 5, seconds: 15 },
  });
  expect(state.G.settings).toMatchObject({ seriesTarget: 5, seconds: 15 });
  expect(
    game.phases.lobby.moves.configureTable.move(
      { playerID: '1', G: state.G },
      'seriesTarget',
      10,
    ),
  ).toBe(INVALID_MOVE);
  state = {
    ...state,
    G: { ...state.G, ready: [true, true, true], bots: ['0', '1', '2'] },
  };
  const apply = (playerID, type, ...args) => {
    const next = reduce(state, {
      type: 'MAKE_MOVE',
      payload: { playerID, type, args },
    });
    expect(next._stateID).toBe(state._stateID + 1);
    state = next;
  };
  apply('0', 'startGame');

  for (let round = 1; round <= 5; round++) {
    expect(state.G.cardDeadline).toBeGreaterThan(Date.now());
    expect(state.G.series.round).toBe(round);
    for (let i = 0; !state.G.handResult && i < 500; i++) {
      const move = engine.bot(state);
      expect(move).toBeTruthy();
      apply(move.playerID, move.name, ...(move.args ?? []));
    }
    expect(state.G.handResult).toBeTruthy();
    expect(state.G.cardDeadline).toBeNull();
    expect(engine.bot(state)).toBeNull();
    expect(state.G.series.history).toHaveLength(round);
    if (round < 5) {
      apply('0', 'nextHand');
    }
    expect(state.G.settings.seconds).toBe(15);
  }
  expect(state.ctx.gameover).toBeTruthy();
  expect(state.G.series.finished).toBe(true);
});
