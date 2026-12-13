import { arrangeGuandan } from '../examples/react-web/src/tabletop/games/guandan/arrange';
import { CreateGameReducer, InitializeGame } from 'boardgame.io/internal';
import {
  Guandan,
  guandanCounter,
  classifyGuandanHand,
} from '../examples/react-web/src/tabletop/games/guandan/guandan';

function readyState() {
  const game = { ...Guandan, seed: 'guandan-time-test' };
  const reduce = CreateGameReducer({ game });
  let state = InitializeGame({ game, numPlayers: 4 });
  state = { ...state, G: { ...state.G, ready: [true, true, true, true] } };
  return { game, reduce, state };
}

test('guandan exposes a host-only preparation action timeout', () => {
  const { game, reduce, state: initial } = readyState();
  expect(
    game.phases.lobby.moves.setActionSeconds.move(
      { G: initial.G, playerID: '1' },
      15,
    ),
  ).toBe('INVALID_MOVE');

  let state = reduce(initial, {
    type: 'MAKE_MOVE',
    payload: { playerID: '0', type: 'setActionSeconds', args: [15] },
  });
  expect(state.G.actionSeconds).toBe(15);

  state = reduce(state, {
    type: 'MAKE_MOVE',
    payload: { playerID: '0', type: 'startGame', args: [] },
  });
  expect(state.ctx.phase).toBe('play');
  const pid = String(state.ctx.currentPlayer);
  expect(state.G.actionClocks.deadlines[pid]).toBeGreaterThan(Date.now());

  state = {
    ...state,
    G: {
      ...state.G,
      actionClocks: {
        ...state.G.actionClocks,
        deadlines: { ...state.G.actionClocks.deadlines, [pid]: Date.now() - 1 },
      },
    },
  };
  const before = state.G.players[Number(pid)].hand.length;
  state = reduce(state, {
    type: 'MAKE_MOVE',
    payload: {
      playerID: state.ctx.currentPlayer,
      type: 'markActionTimeouts',
      args: [],
    },
  });
  expect(state.G.timeoutCounts[pid]).toBe(1);
  expect(state.G.players[Number(pid)].hand.length).toBeLessThan(before);
  expect(state.ctx.currentPlayer).not.toBe(pid);

  const nextPid = String(state.ctx.currentPlayer);
  state = {
    ...state,
    G: {
      ...state.G,
      actionClocks: {
        ...state.G.actionClocks,
        deadlines: {
          ...state.G.actionClocks.deadlines,
          [nextPid]: Date.now() - 1,
        },
      },
    },
  };
  const nextBefore = state.G.players[Number(nextPid)].hand.length;
  const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  const rejected = reduce(state, {
    type: 'MAKE_MOVE',
    payload: { playerID: '0', type: 'markActionTimeouts', args: [] },
  });
  errorSpy.mockRestore();
  expect(rejected._stateID).toBe(state._stateID);
  state = reduce(state, {
    type: 'MAKE_MOVE',
    payload: { playerID: nextPid, type: 'markActionTimeouts', args: [] },
  });
  expect(state.G.timeoutCounts[nextPid]).toBe(1);
  expect(state.G.players[Number(nextPid)].hand.length).toBeLessThan(nextBefore);
});

test.each([
  [0, 0],
  [undefined, 30],
])(
  'guandan starts with the configured clock (%s) or the legacy default',
  (seconds, expected) => {
    const { reduce, state } = readyState();
    const G = { ...state.G };
    if (seconds === undefined) delete G.actionSeconds;
    else G.actionSeconds = seconds;
    const started = reduce(
      { ...state, G },
      {
        type: 'MAKE_MOVE',
        payload: { playerID: '0', type: 'startGame', args: [] },
      },
    );
    expect(started.G.actionSeconds).toBe(expected);
    const deadlines = started.G.actionClocks.deadlines;
    expect(Object.keys(deadlines)).toEqual(expected ? ['0'] : []);
    const remaining = deadlines['0']
      ? Math.round((deadlines['0'] - Date.now()) / 1000)
      : 0;
    expect(remaining).toBe(expected);
  },
);

test('guandan exposes only public plays and keeps the counter across tricks', () => {
  const { game, reduce, state: initial } = readyState();
  const move = (state, type, ...args) =>
    reduce(state, {
      type: 'MAKE_MOVE',
      payload: { playerID: state.ctx.currentPlayer, type, args },
    });
  let state = move(initial, 'startGame');
  const leader = state.ctx.currentPlayer;
  const card = state.G.players[Number(leader)].hand[0];
  state = move(state, 'playCards', [card.id]);
  const next = state.ctx.currentPlayer;
  const view = game.playerView({ G: state.G, playerID: next });
  expect(view.players[Number(leader)].hand).toEqual([]);
  expect(view.tablePlays[leader]).toEqual([card]);
  expect(view.playedRanks).toEqual([card.rank]);
  state = move(state, 'passTurn');
  expect(state.G.tablePlays[next]).toEqual([]);
  state = move(move(state, 'passTurn'), 'passTurn');
  expect(state.G.tablePlays).toEqual({});
  expect(state.G.playedRanks).toEqual([card.rank]);
});

test('a finisher may see only their partner during play', () => {
  const { game, reduce, state } = readyState();
  const { G } = reduce(state, {
    type: 'MAKE_MOVE',
    payload: { playerID: '0', type: 'startGame', args: [] },
  });
  const hands = (data, playerID) =>
    game.playerView({ G: data, playerID }).players.map((p) => p.hand.length);
  expect(hands(G, '0')).toEqual([27, 0, 0, 0]);
  const after = {
    ...G,
    finishOrder: ['0'],
    players: G.players.map((p) => (p.id === '0' ? { ...p, hand: [] } : p)),
  };
  expect(hands(after, '0')).toEqual([0, 0, 27, 0]);
  expect(hands(after, '1')).toEqual([0, 27, 0, 0]);
  expect(hands(after, null)).toEqual([0, 0, 0, 0]);
});
test('guandan locks a diamond wheel without breaking the four remaining fours', () => {
  const hand = [];
  for (const [rank, suits] of [
    [2, '♦♥♥'],
    [14, '♦'],
    [12, '♠♥'],
    [11, '♦♦♣♠'],
    [10, '♦♥♥♠♠'],
    [8, '♠♠'],
    [7, '♠♠'],
    [5, '♦'],
    [4, '♣♦♥♥♠'],
    [16, 'x'],
    [17, 'x'],
  ]) {
    for (const suit of suits) hand.push({ rank, suit, id: hand.length + 1 });
  }
  const groups = arrangeGuandan(hand, 2);
  expect(groups.map((g) => g.map((id) => hand[id - 1].rank))).toEqual([
    [5, 4, 2, 2, 14],
    [10, 10, 10, 10, 10],
    [11, 11, 11, 11],
    [4, 4, 4, 4],
    [12, 12, 2, 8, 8],
  ]);
  expect(new Set(groups.flat()).size).toBe(groups.flat().length);
});

test('the star column counts wilds separately from natural level cards', () => {
  const hand = [
    { rank: 5, suit: '♥' },
    { rank: 5, suit: '♣' },
    { rank: 16, suit: 'joker' },
  ];
  const cells = guandanCounter(5, hand, [5, 5, 8], 1);
  expect(cells.slice(0, 4).map((c) => [c.label, c.left])).toEqual([
    ['★', 0],
    ['大', 2],
    ['小', 1],
    ['5', 4],
  ]);
  expect(cells.reduce((sum, c) => sum + c.left, 0)).toBe(102);
});

function typesOf(ranks, level = 2) {
  const hand = ranks.map((rank, i) => ({
    id: i,
    rank,
    suit: ['♣', '♦', '♠'][i % 3],
  }));
  const groups = arrangeGuandan(hand, level);
  expect(new Set(groups.flat()).size).toBe(groups.flat().length);
  return groups.map(
    (ids) =>
      classifyGuandanHand(
        ids.map((id) => hand[id]),
        level,
      ).type,
  );
}
test('smart groups reserve strong bombs and sort by type', () => {
  expect(
    typesOf([
      3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 16, 16, 17, 17, 6, 6, 6, 7, 7, 7, 9, 9, 10,
      10, 11, 11,
    ]),
  ).toEqual(['king_bomb', 'bomb', 'bomb', 'plate', 'tube']);
  expect(typesOf([3, 3, 3, 6, 6, 8, 9, 10, 11, 12])).toEqual([
    'full_house',
    'straight',
  ]);
  expect(typesOf([14, 2, 3, 4, 5], 4)).toEqual(['straight']);
  expect(typesOf([14, 14, 2, 2, 3, 3])).toEqual(['tube']);
  expect(typesOf([14, 14, 14, 2, 2, 2])).toEqual(['plate']);
  for (const ranks of [
    [3, 3, 3, 6, 9],
    [3, 3, 4, 4, 9],
    [3, 6, 9, 10, 11],
  ])
    expect(typesOf(ranks)).toEqual([]);
});
test('a straight flush wins a tie against four of a kind but cannot split six', () => {
  for (const count of [4, 6]) {
    const hand = Array.from({ length: count }, (_, id) => ({
      id,
      rank: 7,
      suit: ['♠', '♥', '♣', '♦'][id % 4],
    }));
    for (const rank of [5, 6, 8, 9])
      hand.push({ rank, id: hand.length, suit: '♠' });
    const [first] = arrangeGuandan(hand, 2);
    expect(first.length).toBe(count === 4 ? 5 : 6);
  }
});
