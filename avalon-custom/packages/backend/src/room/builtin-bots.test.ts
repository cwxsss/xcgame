import type { Server } from '@avalon/types';
import { Room } from './index';

const io = {
  to: () => io,
  except: () => io,
  emit: () => true,
} as unknown as Server;

test('host can atomically configure local bot seats and roles remain private to host while waiting', () => {
  const room = new Room('local-bots', 'owner', ['owner'], io);
  room.setRoomBots([{}, {}, {}, {}]);
  expect(room.players).toEqual(['owner', 'avalon-agent-1', 'avalon-agent-2', 'avalon-agent-3', 'avalon-agent-4']);
  expect(room.calculateRoomState('owner').roomBots).toHaveLength(4);
  expect(room.calculateRoomState('guest').roomBots).toEqual([
    { id: 'avalon-agent-1' },
    { id: 'avalon-agent-2' },
    { id: 'avalon-agent-3' },
    { id: 'avalon-agent-4' },
  ]);
});

test('local bots start a five-seat game through the regular GameManager', () => {
  const room = new Room('local-bots-start', 'owner', ['owner'], io);
  room.setRoomBots([{}, {}, {}, {}]);
  room.startGame();
  expect(room.data.stage).toBe('started');
  if (room.data.stage !== 'started') return;
  expect(room.data.manager.game.players).toHaveLength(5);
  room.data.manager.game.players.forEach((player) => expect(player.userID).toBeTruthy());
});

test('after a failed quest the local bot votes once and the final human must still vote', () => {
  jest.useFakeTimers();
  const humans = ['a', 'b', 'c', 'd'];
  const room = new Room('mixed', 'a', humans, io);
  try {
    room.updateOptions({ ...room.options, roles: { merlin: 1, percival: 1, assassin: 1, morgana: 1 } });
    room.setRoomBots([{ role: 'servant' }]);
    room.startGame({ userID: 'a', role: 'morgana' });
    if (room.data.stage !== 'started') throw Error('Game did not start');
    const { manager } = room.data;
    const { game } = manager;
    const vote = (id: string) => manager.callGameMethods(id, { method: 'voteForMission', option: 'approve' });
    const propose = (size: number) => {
      // Either a human or the bot may be randomly selected as leader.
      jest.runOnlyPendingTimers();
      if (game.stage === 'selectTeam') {
        const leader = game.leader.userID;
        for (const playerID of humans.slice(0, size))
          manager.callGameMethods(leader, { method: 'selectPlayer', playerID });
        manager.callGameMethods(leader, { method: 'sentSelectedPlayers' });
      }
      jest.runOnlyPendingTimers();
      expect(game.stage).toBe('votingForTeam');
      expect(game.vote!.getUnvotedPlayers().map((p) => p.userID)).toEqual(humans);
    };
    propose(2);
    humans.forEach(vote);
    manager.callGameMethods('a', { method: 'actionOnMission', result: 'fail' });
    manager.callGameMethods('b', { method: 'actionOnMission', result: 'success' });
    expect(game.round).toBe(1);
    propose(3);
    humans.slice(0, 3).forEach(vote);
    jest.runOnlyPendingTimers();
    const state = manager.prepareStateForUser('a');
    expect(state.players.filter((p) => p.features.waitForAction).map((p) => p.id)).toEqual(['d']);
    vote('d');
    expect(game.stage).toBe('onMission');
  } finally {
    room.stopBuiltinBots();
    jest.clearAllTimers();
    jest.useRealTimers();
  }
});

test('room-level votes count humans only and expire when nobody responds', () => {
  jest.useFakeTimers();
  const room = new Room('room-vote-bots', 'owner', ['owner'], io);
  room.setRoomBots([{}, {}, {}, {}]);
  room.startGame();
  try {
    room.startVoteFor('endGame');
    expect(room.vote?.result).toMatchObject({ total: 1, required: 1, yes: 0, no: 0 });
    expect(room.vote?.votes.map((vote) => vote.id)).toEqual(['owner']);
    expect(room.vote?.expiresAt).toBeGreaterThan(Date.now());
    jest.advanceTimersByTime(Room.roomVoteTimeoutMs);
    expect(room.vote).toBeUndefined();
  } finally {
    room.stopBuiltinBots();
    jest.clearAllTimers();
    jest.useRealTimers();
  }
});
