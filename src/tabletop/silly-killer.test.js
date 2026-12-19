import { InitializeGame, CreateGameReducer } from 'boardgame.io/internal';
import { INVALID_MOVE } from 'boardgame.io/core';
import { makeMove } from '../core/action-creators';
import { SillyKiller } from '../../examples/react-web/src/tabletop/games/silly-killer/silly-killer';
import { chooseSillyKillerMove } from '../../examples/react-web/src/tabletop/games/silly-killer/bot';
import {
  drawSignals,
  SIGNAL_GROUPS,
} from '../../examples/react-web/src/tabletop/games/silly-killer/signals';

const game = { ...SillyKiller, seed: 'party' };
const reduce = CreateGameReducer({ game });
const view = (state, playerID) => game.playerView({ ...state, playerID });

function play(state, playerID, name, ...args) {
  const next = reduce(state, makeMove(name, args, playerID));
  expect(next._stateID).toBe(state._stateID + 1);
  return next;
}

function readyLobby(numPlayers, applications) {
  let state = InitializeGame({ game, numPlayers });
  expect(view(state, '0').card).toBeUndefined();
  for (const id of state.G.seats)
    state = play(state, id, 'readyUp', applications[id] ?? []);
  return state;
}

function deal(numPlayers = 7) {
  const applications = Array.from({ length: numPlayers }, () => [
    'boss',
    'killer',
  ]);
  return play(readyLobby(numPlayers, applications), '0', 'startGame');
}

function start(numPlayers = 7) {
  const state = deal(numPlayers);
  return play(state, state.G.secret.boss, 'chooseSignal', 0);
}

const call = (state, id) =>
  play(state, state.G.secret.killer, 'callTarget', id);
function toVote(size = 7) {
  let state = start(size);
  for (const id of state.G.secret.targets.slice(0, state.G.goal)) {
    state = call(state, id);
  }
  return state;
}
const cast = (state, voter, target) =>
  play(state, voter, 'vote', target, state.G.tallies.length);

function mixedTable(size, applications, humans) {
  const lobby = readyLobby(size, applications);
  const bots = lobby.G.seats.filter((id) => !humans.includes(id));
  return play({ ...lobby, G: { ...lobby.G, bots } }, '0', 'startGame');
}

function stepAI(state, roll = 0.5) {
  const move = chooseSillyKillerMove(state.G, () => roll);
  expect(state.G.bots).toContain(move.playerID);
  return play(state, move.playerID, move.name, ...move.args);
}

test('a human boss privately cues the AI once per target', () => {
  let state = mixedTable(6, { 0: ['boss'] }, ['0']);
  expect(chooseSillyKillerMove(state.G)).toBeNull();
  const cue = game.phases.play.moves.cueKiller.move;
  expect(cue({ G: state.G, playerID: '0' }, 0)).toBe(INVALID_MOVE);
  state = play(state, '0', 'chooseSignal', 1);
  const { killer, targets } = state.G.secret;
  expect(view(state, '0').card).toMatchObject({
    aiPartner: true,
    cueSent: false,
  });
  expect(cue({ G: state.G, playerID: killer }, 0)).toBe(INVALID_MOVE);
  for (const turn of [0, 1]) {
    expect(chooseSillyKillerMove(state.G)).toBeNull();
    expect(cue({ G: state.G, playerID: '0' }, turn - 1)).toBe(INVALID_MOVE);
    const before = state;
    state = play(state, '0', 'cueKiller', turn);
    expect(view(state, '0').card.cueSent).toBe(true);
    expect(view(state, null)).toEqual(view(before, null));
    expect(view(state, targets[0])).toEqual(view(before, targets[0]));
    expect(state.ctx).toEqual(before.ctx);
    expect(state.deltalog).toEqual([]);
    expect(cue({ G: state.G, playerID: '0' }, turn)).toBe(INVALID_MOVE);
    state = stepAI(state);
    expect(state.G.out).toEqual(targets.slice(0, turn + 1));
  }
  expect(cue({ G: state.G, playerID: '0' }, 2)).toBe(INVALID_MOVE);
  expect(view(state, '0').card.aiPartner).toBeUndefined();
});

test('only the human killer receives the AI boss hint, even after a miss', () => {
  let state = mixedTable(7, { 0: ['killer'] }, ['0']);
  state = stepAI(state);
  const { targets, boss } = state.G.secret;
  expect(chooseSillyKillerMove(state.G)).toBeNull();
  expect(view(state, '0').card).toMatchObject({
    aiPartner: true,
    target: targets[0],
  });
  expect(view(state, targets[2]).card.target).toBeUndefined();
  expect(view(state, null).card).toBeUndefined();
  state = call(state, boss);
  expect(view(state, '0').card.target).toBe(targets[0]);
  for (const target of targets.slice(0, 3)) {
    expect(view(state, '0').card.target).toBe(target);
    state = call(state, target);
  }
  expect(view(state, '0').card.target).toBeUndefined();
  for (let i = 0; i < 6 && !state.ctx.gameover; i++) state = stepAI(state);
  expect(state.ctx.gameover).toBeDefined();
  expect(chooseSillyKillerMove(state.G)).toBeNull();
});

test('AI fillers leave two human partners to exchange their own signals', () => {
  let state = mixedTable(5, { 0: ['boss'], 1: ['killer'] }, ['0', '1']);
  state = play(state, '0', 'chooseSignal', 2);
  expect(chooseSillyKillerMove(state.G)).toBeNull();
  expect(view(state, '1').card.target).toBeUndefined();
  expect(
    game.phases.play.moves.cueKiller.move({ G: state.G, playerID: '0' }, 0),
  ).toBe(INVALID_MOVE);
  state = call(state, state.G.secret.targets[0]);
  for (const round of [0, 1]) {
    expect(state.G.tallies).toHaveLength(round);
    const [, a, b] = state.G.voters;
    const first = chooseSillyKillerMove(state.G, () => 0.99);
    expect(first).toEqual({ playerID: a, name: 'vote', args: [b, round] });
    state = stepAI(state, 0.99);
    state = stepAI(state, 0);
    expect(chooseSillyKillerMove(state.G)).toBeNull();
    state = cast(state, '0', a);
  }
  expect(state.ctx.gameover.goodWon).toBe(false);
});

test.each([5, 6, 7, 8, 9, 10])(
  'two AI partners can finish a %i-seat game',
  (size) => {
    let state = mixedTable(size, { 1: ['boss'], 2: ['killer'] }, ['0']);
    for (let i = 0; i < 24 && !state.ctx.gameover; i++) {
      state = chooseSillyKillerMove(state.G)
        ? stepAI(state)
        : cast(
            state,
            '0',
            state.G.candidates.find((id) => id !== '0'),
          );
    }
    expect(state.ctx.gameover).toBeDefined();
    expect(state.G.out).toHaveLength(state.G.goal);
  },
);

test('only a ready table can be dealt by its host', () => {
  const { startGame } = game.phases.lobby.moves;
  expect(startGame.move({ G: { ready: [true, false] }, playerID: '0' })).toBe(
    INVALID_MOVE,
  );
  expect(startGame.move({ G: { ready: [true, true] }, playerID: '1' })).toBe(
    INVALID_MOVE,
  );
});

test.each([
  [{}, 0],
  [{ 0: ['boss'] }, 1],
  [{ 1: ['killer'] }, 1],
  [{ 2: ['boss', 'killer'] }, 1],
  [{ 0: ['killer'], 3: ['killer'] }, 1],
])(
  'can always deal while honoring available requests %j',
  (roles, expected) => {
    const lobby = readyLobby(5, roles);
    expect(view(lobby, '0')).not.toHaveProperty('missing');
    const state = play(lobby, '0', 'startGame');
    const { boss, killer, targets } = state.G.secret;
    expect(state.ctx.phase).toBe('play');
    expect(new Set([boss, killer, ...targets]).size).toBe(5);
    const matches = [
      roles[boss]?.includes('boss'),
      roles[killer]?.includes('killer'),
    ];
    expect(matches.filter(Boolean)).toHaveLength(expected);
  },
);

test('applications are private, cannot be forged, and can be withdrawn', () => {
  const { readyUp } = game.phases.lobby.moves;
  let state = InitializeGame({ game, numPlayers: 5 });
  for (const roles of [['host'], ['boss', 'boss'], 'boss', null]) {
    expect(readyUp.move({ G: state.G, playerID: '1' }, roles)).toBe(
      INVALID_MOVE,
    );
  }
  state = play(state, '1', 'readyUp', ['boss']);
  expect(readyUp.move({ G: state.G, playerID: '1' }, ['killer'])).toBe(
    INVALID_MOVE,
  );
  expect(view(state, '1').myApplications).toEqual(['boss']);
  for (const id of ['0', '2', null]) {
    const v = view(state, id);
    expect(v.myApplications).toEqual([]);
    expect(v).not.toHaveProperty('applications');
    expect(v).not.toHaveProperty('missing');
    expect(state.deltalog).toEqual([]);
  }
  state = play(state, '1', 'unready');
  expect(view(state, '1').myApplications).toEqual([]);
  expect(state.G.applications).toEqual({});
  state = play(state, '1', 'readyUp', ['killer']);
  expect(view(state, '1').myApplications).toEqual(['killer']);
});

test.each([
  [{ 1: ['boss', 'killer'], 2: ['boss'] }, '2', '1'],
  [{ 1: ['boss', 'killer'], 3: ['killer'] }, '1', '3'],
  [{ 3: ['boss'], 4: ['killer'] }, '3', '4'],
])('only the valid role pairing is dealt for %j', (roles, boss, killer) => {
  const state = play(readyLobby(5, roles), '0', 'startGame');
  expect(state.G.secret).toMatchObject({ boss, killer });
  expect(state.G).not.toHaveProperty('applications');
  expect(view(state, boss)).not.toHaveProperty('myApplications');
});

test('moving seats clears pending roles without affecting other applicants', () => {
  const lobby = readyLobby(5, { 1: ['boss'], 3: ['killer'] });
  const moved = play(lobby, '0', 'syncSeats', ['1', '2']);
  expect(moved.G.ready).toEqual([true, false, false, true, true]);
  expect(view(moved, '1').myApplications).toEqual([]);
  expect(view(moved, '2').myApplications).toEqual([]);
  expect(view(moved, '3').myApplications).toEqual(['killer']);
});

function possiblePairs(roles, count) {
  const lobby = readyLobby(5, roles);
  const pairs = [];
  for (let die = 1; die <= count; die++) {
    const G = { ...lobby.G };
    const random = { Die: jest.fn(() => die), Shuffle: (xs) => xs };
    game.phases.lobby.moves.startGame.move({
      G,
      random,
      playerID: '0',
      events: { endPhase: jest.fn() },
    });
    expect(random.Die).toHaveBeenCalledWith(count);
    pairs.push([G.secret.boss, G.secret.killer]);
  }
  return pairs;
}

test('draws once per possible ordered pair of distinct applicants', () => {
  const roles = { 0: ['boss'], 1: ['boss', 'killer'], 3: ['killer'] };
  expect(possiblePairs(roles, 3)).toEqual([
    ['0', '1'],
    ['0', '3'],
    ['1', '3'],
  ]);
});

test('random vacancies include every other player and never reuse a seat', () => {
  const seats = ['0', '1', '2', '3', '4'];
  const all = seats.flatMap((b) =>
    seats.filter((k) => k !== b).map((k) => [b, k]),
  );
  expect(possiblePairs({}, 20)).toEqual(all);
  expect(possiblePairs({ 1: ['boss'] }, 4)).toEqual(
    all.filter(([b]) => b === '1'),
  );
  expect(possiblePairs({ 1: ['killer'] }, 4)).toEqual(
    all.filter(([, k]) => k === '1'),
  );
  expect(possiblePairs({ 1: ['boss', 'killer'] }, 8)).toEqual(
    all.filter((pair) => pair.includes('1')),
  );
});

test('signals do not ask players to leave their seat or reach for a table', () => {
  for (const signal of Object.values(SIGNAL_GROUPS).flat()) {
    expect(signal).not.toMatch(
      /离座|起身|起立|站起|站立|换座|探身|走到|走向|桌/,
    );
  }
});

test('every distinct signal can be a boss option at a full table', () => {
  const groups = Object.values(SIGNAL_GROUPS);
  const signals = groups.flat();
  expect(groups.length).toBeGreaterThanOrEqual(game.maxPlayers + 1);
  expect(signals.length).toBeGreaterThanOrEqual(64);
  expect(new Set(signals).size).toBe(signals.length);
  for (const group of groups) {
    for (const signal of group) {
      // Put each possible group and then each cue first, without relying on chance.
      const random = {
        Shuffle: (items) => {
          const first = items.includes(group) ? group : signal;
          return items.includes(first)
            ? [first, ...items.filter((item) => item !== first)]
            : items;
        },
      };
      const drawn = drawSignals(random, game.maxPlayers + 1);
      expect(drawn[0]).toBe(signal);
      expect(new Set(drawn).size).toBe(game.maxPlayers + 1);
    }
  }
});

test.each([0, 1, 2])(
  'only the boss can select cue %i and the actor stays private',
  (index) => {
    const before = deal(10);
    const { boss, killer, targets } = before.G.secret;
    const { choices } = view(before, boss).card;
    expect(choices).toHaveLength(3);
    expect(view(before, killer).card).toEqual({ role: '杀手', signal: null });
    const decoys = targets.map((id) => view(before, id).card.signal);
    const groups = Object.values(SIGNAL_GROUPS);
    const used = [...choices, ...decoys].map((cue) =>
      groups.find((group) => group.includes(cue)),
    );
    expect(used).not.toContain(undefined);
    expect(new Set(used).size).toBe(11);
    for (const id of [killer, ...targets, null]) {
      for (const cue of choices)
        expect(JSON.stringify(view(before, id))).not.toContain(cue);
    }
    const { chooseSignal, callTarget } = game.phases.play.moves;
    expect(callTarget.move({ G: before.G, playerID: killer }, targets[0])).toBe(
      INVALID_MOVE,
    );
    for (const [playerID, choice] of [
      [killer, 0],
      [targets[0], 1],
      [boss, -1],
      [boss, 3],
      [boss, '0'],
      [boss, 1.5],
    ]) {
      expect(chooseSignal.move({ G: before.G, playerID }, choice)).toBe(
        INVALID_MOVE,
      );
    }
    const ctxBefore = JSON.stringify(before.ctx);
    const state = play(before, boss, 'chooseSignal', index);
    expect(state.deltalog).toEqual([]);
    expect(JSON.stringify(state.ctx)).toBe(ctxBefore);
    expect(state.G.secret).not.toHaveProperty('choices');
    expect(chooseSignal.move({ G: state.G, playerID: boss }, 0)).toBe(
      INVALID_MOVE,
    );
    for (const id of [boss, killer]) {
      expect(view(state, id).card.signal).toBe(choices[index]);
      expect(view(state, id).card).not.toHaveProperty('choices');
    }
    for (const id of [...targets, null])
      expect(view(state, id)).toEqual(view(before, id));
    const next = call(state, targets[0]);
    expect(view(next, boss).card.signal).toBe(choices[index]);
    expect(view(next, killer).card.signal).toBe(choices[index]);
  },
);

test.each([5, 6, 7, 8, 9, 10])(
  'private information and target rotation with %i players',
  (size) => {
    let state = start(size);
    expect(state.ctx.phase).toBe('play');
    const { boss, killer, targets, signal } = state.G.secret;
    expect(state.G.goal).toBe(Math.min(3, size - 4));
    expect(new Set([boss, killer, ...targets]).size).toBe(size);
    const cues = [signal, ...targets.map((id) => view(state, id).card.signal)];
    const groups = Object.values(SIGNAL_GROUPS);
    const used = cues.map((cue) => groups.find((group) => group.includes(cue)));
    expect(used).not.toContain(undefined);
    expect(new Set(used).size).toBe(size - 1);
    const spectator = view(state, null);
    expect(spectator).not.toHaveProperty('card');
    expect(spectator.killer).toBeNull();
    expect(JSON.stringify(spectator)).not.toContain(signal);
    for (const id of state.G.seats) {
      const { card, hasVoted, ...publicState } = view(state, id);
      expect(publicState).toEqual(spectator);
      expect(hasVoted).toBe(false);
      expect(card.role).toBe(
        id === boss ? '老板' : id === killer ? '杀手' : '好人',
      );
      expect(card.signal === signal).toBe(!targets.includes(id));
      expect(card.target).toBe(id === boss ? targets[0] : undefined);
    }
    state = call(state, boss);
    expect(state.G.out).toHaveLength(0);
    expect(view(state, null).killer).toBe(killer);
    for (const id of targets.slice(0, state.G.goal)) {
      expect(view(state, boss).card.target).toBe(id);
      state = call(state, id);
      expect(state.G.out).toContain(id);
    }
    expect(view(state, boss).card.target).toBeNull();
    expect(state.G.voters.length).toBeGreaterThanOrEqual(3);
    expect(state.G.voters).toContain(boss);
    expect(state.G.voters).not.toContain(killer);
    for (const id of state.G.out) expect(state.G.voters).not.toContain(id);
  },
);

test('three misses end the game even with a hit between them', () => {
  let state = start();
  const { boss, killer, targets } = state.G.secret;
  state = call(call(state, boss), targets[0]);
  const { callTarget } = game.phases.play.moves;
  for (const [playerID, id] of [
    [boss, targets[1]],
    [targets[2], boss],
    [killer, killer],
    [killer, targets[0]],
    [killer, '99'],
    [killer, 0],
  ]) {
    expect(callTarget.move({ G: state.G, playerID }, id)).toBe(INVALID_MOVE);
  }
  state = call(state, boss);
  expect(state.ctx.gameover).toBeUndefined();
  state = call(state, boss);
  expect(state.ctx.gameover.winners).toEqual(targets);
  expect(view(state, null).reveal[boss]).toBe('老板');
  expect(view(state, null)).not.toHaveProperty('secret');
});

test('anonymous ballot, including private logs and invalid voters', () => {
  let state = toVote();
  const { killer, boss } = state.G.secret;
  const [p, q] = state.G.voters.filter((id) => id !== boss);
  state = cast(state, p, boss);
  expect(view(state, p).hasVoted).toBe(true);
  expect(view(state, q).hasVoted).toBe(false);
  expect(view(state, null).voteCount).toBe(1);
  expect(view(state, null).tallies).toEqual([]);
  expect(state.deltalog).toEqual([]);
  const { vote, callTarget } = game.phases.play.moves;
  expect(callTarget.move({ G: state.G, playerID: killer }, boss)).toBe(
    INVALID_MOVE,
  );
  for (const [playerID, id] of [
    [p, q],
    [q, q],
    [q, killer],
    [q, state.G.out[0]],
    [state.G.out[0], p],
    [killer, p],
  ]) {
    expect(vote.move({ G: state.G, playerID }, id, 0)).toBe(INVALID_MOVE);
  }
  state = cast(cast(state, boss, q), q, boss);
  expect(state.ctx.gameover.goodWon).toBe(true);
  expect(view(state, null).tallies[0][boss]).toBe(2);
  expect(state.G.secret.votes).toEqual({});
});

test('runoff accepts only tied leaders and rejects delayed first ballots', () => {
  let state = toVote(8);
  const { boss, killer } = state.G.secret;
  const [a, b, c] = state.G.voters.filter((id) => id !== boss);
  state = cast(cast(cast(cast(state, a, boss), boss, a), b, a), c, boss);
  expect(new Set(state.G.candidates)).toEqual(new Set([a, boss]));
  const { vote } = game.phases.play.moves;
  expect(vote.move({ G: state.G, playerID: b }, a, 0)).toBe(INVALID_MOVE);
  expect(vote.move({ G: state.G, playerID: b }, c, 1)).toBe(INVALID_MOVE);
  state = cast(cast(cast(cast(state, a, boss), boss, a), b, a), c, a);
  expect(state.ctx.gameover.winners).toEqual([boss, killer]);
  expect(state.G.tallies[1][a]).toBe(3);
});

test('a second tie ends the game', () => {
  let state = toVote(5);
  const [a, b, c] = state.G.voters;
  for (let i = 0; i < 2; i++) state = cast(cast(cast(state, a, b), b, c), c, a);
  expect(state.ctx.gameover.goodWon).toBe(false);
  expect(state.ctx.gameover.reason).toContain('平票');
});
