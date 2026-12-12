const assert = require('node:assert/strict');

require(
  require.resolve('@babel/register', {
    paths: [require.resolve('@babel/node/package.json')],
  }),
)({ extensions: ['.js', '.ts'], presets: ['@babel/preset-env'] });

const { InitializeGame } = require('../src/core/initialize');
const { CreateGameReducer } = require('../src/core/reducer');
const { makeMove } = require('../src/core/action-creators');
const {
  Splendor,
} = require('../examples/react-web/src/tabletop/games/splendor/splendor');

const realNow = Date.now;
let now = 1_700_000_000_000;
Date.now = () => now;

try {
  const reducer = CreateGameReducer({ game: Splendor });
  let state = InitializeGame({ game: Splendor, numPlayers: 2 });
  const move = (name, playerID, args = []) => {
    state = reducer(state, makeMove(name, args, playerID));
  };
  move('readyUp', '0');
  move('readyUp', '1');
  move('startGame', '0');
  now += 12_000;
  const deadline = state.G.actionClocks.deadlines['0'];
  const remaining = deadline - now;

  move('setPauseState', '0', [
    {
      status: 'paused',
      requestedBy: '0',
      approvals: ['0'],
      required: ['0'],
      pausedAt: now,
    },
  ]);
  assert.equal(state.G.pause?.status, 'paused', 'game enters pause');
  now += 90_000;
  const pausedState = state._stateID;
  move('takeGems', '0', [['white', 'blue', 'green']]);
  move('markActionTimeouts', '0');
  assert.equal(
    state._stateID,
    pausedState,
    'paused game rejects actions and timeouts',
  );
  assert.equal(state.ctx.currentPlayer, '0');
  assert.equal(state.G.timeoutCounts['0'] ?? 0, 0);

  move('setPauseState', '0', [null]);
  assert.equal(state.G.pause, null);
  assert.equal(state.G.actionClocks.deadlines['0'] - now, remaining);
  assert.equal(state.G.timeoutCounts['0'] ?? 0, 0);
  move('takeGems', '0', [['white', 'blue', 'green']]);
  assert.equal(state.ctx.currentPlayer, '1', 'play continues after resume');
  console.log('splendor pause clock and move checks passed');
} finally {
  Date.now = realNow;
}
