import { InitializeGame } from '../core/initialize';
import { CreateGameReducer } from '../core/reducer';
import { makeMove } from '../core/action-creators';
import {
  Rummikub,
  remainingScore,
} from '../../examples/react-web/src/tabletop/games/rummikub/rummikub';
import { chooseRummikubMove } from '../../examples/react-web/src/tabletop/games/rummikub/bot';

const tile = (id, color, num, joker = false) => ({ id, color, num, joker });

function emptyPoolState() {
  const state = InitializeGame({ game: Rummikub, numPlayers: 2 });
  return {
    ...state,
    G: {
      ...state.G,
      started: true,
      pool: [],
      emptyPoolPasses: 0,
      players: [
        { id: '0', hand: [tile(1, 'red', 7)], brokenIce: true },
        { id: '1', hand: [tile(2, 'blue', 9)], brokenIce: true },
      ],
    },
    ctx: { ...state.ctx, phase: 'play', currentPlayer: '0', turn: 1 },
  };
}

function move(state, name, playerID, args = []) {
  const reducer = CreateGameReducer({ game: Rummikub });
  return reducer(state, makeMove(name, args, playerID));
}

test('ends at the lowest remaining score after an empty-pool pass cycle', () => {
  let state = emptyPoolState();
  state = move(state, 'drawTile', '0');
  expect(state.G.emptyPoolPasses).toBe(1);
  expect(state.ctx.gameover).toBeUndefined();
  state = move(state, 'drawTile', '1');
  expect(state.G.finished).toBe(true);
  expect(state.G.scores).toEqual({ 0: 7, 1: 9 });
  expect(state.G.winners).toEqual(['0']);
  expect(state.ctx.gameover).toEqual({
    winners: ['0'],
    reason: '牌库耗尽后全员连续跳过，按剩余点数最低结算',
  });
});

test('timeout at an empty pool also counts toward the pass cycle', () => {
  let state = emptyPoolState();
  state.G.actionClocks = {
    deadlines: { 0: Date.now() - 1 },
    marked: [],
  };
  state = move(state, 'markActionTimeouts', '0');
  expect(state.G.emptyPoolPasses).toBe(1);
  state = {
    ...state,
    G: {
      ...state.G,
      actionClocks: { deadlines: { 1: Date.now() - 1 }, marked: [] },
    },
  };
  state = move(state, 'markActionTimeouts', '1');
  expect(state.G.finished).toBe(true);
  expect(state.G.winners).toEqual(['0']);
});

test('score counts a joker as 30 and ties are preserved', () => {
  expect(remainingScore([tile(1, 'red', 4), tile(2, 'joker', 0, true)])).toBe(
    34,
  );
  let state = emptyPoolState();
  state.G.players[1].hand = [tile(3, 'red', 7)];
  state = move(state, 'drawTile', '0');
  state = move(state, 'drawTile', '1');
  expect(state.G.winners).toEqual(['0', '1']);
});

test('a bot extends the table after breaking the ice and resets the pass count', () => {
  const state = emptyPoolState();
  state.G.emptyPoolPasses = 1;
  state.G.table = [[tile(1, 'red', 1), tile(2, 'red', 2), tile(3, 'red', 3)]];
  state.G.players[0].hand = [tile(4, 'red', 4), tile(5, 'orange', 12)];
  const action = chooseRummikubMove(state.G, '0');
  expect(action.name).toBe('commitPlay');
  const played = move(state, action.name, action.playerID, action.args);
  expect(played.G.table[0].map((item) => item.num)).toEqual([1, 2, 3, 4]);
  expect(played.G.emptyPoolPasses).toBe(0);
  expect(move(played, 'drawTile', '1').ctx.gameover).toBeUndefined();
});

test('drawing the final tile on timeout does not count as a pass', () => {
  const state = emptyPoolState();
  state.G.pool = [tile(5, 'orange', 12)];
  state.G.actionClocks = { deadlines: { 0: Date.now() - 1 }, marked: [] };
  const next = move(state, 'markActionTimeouts', '0');
  expect(next.G.pool).toHaveLength(0);
  expect(next.G.lastAction).toContain('自动摸 1 张牌');
  expect(next.G.emptyPoolPasses).toBe(0);
});

test('commitPlay rejects returning a table tile to the hand', () => {
  const state = emptyPoolState();
  state.G.table = [[tile(1, 'red', 1), tile(2, 'red', 2), tile(3, 'red', 3)]];
  state.G.players[0].hand = [
    tile(4, 'red', 4),
    tile(5, 'red', 5),
    tile(6, 'blue', 7),
    tile(7, 'black', 7),
  ];
  const nextTable = [
    [
      tile(2, 'red', 2),
      tile(3, 'red', 3),
      tile(4, 'red', 4),
      tile(5, 'red', 5),
    ],
  ];
  const nextHand = [1, 6, 7];
  const before = state._stateID;
  const next = move(state, 'commitPlay', '0', [nextTable, nextHand]);
  expect(next._stateID).toBe(before);
  expect(next.G.table[0]).toHaveLength(3);
});
