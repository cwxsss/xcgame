import { GameManager } from '@/core/game-manager';
import type { Server } from '@avalon/types';

const ids = ['alice', 'bob', 'carol', 'dave', 'eve'];
const io = { to: () => io, except: () => io, emit() {} } as unknown as Server;

function fixture() {
  return new GameManager(
    ids,
    {
      roles: {},
      addons: {},
      features: { timerDurations: { firstSelectTeam: { enabled: true, duration: 1 } } },
    },
    io,
    'timeout-takeover',
  );
}

beforeEach(() => jest.useFakeTimers({ now: 100000 }));
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

test('four expired decision stages mark the leader for AI takeover and can be cancelled', () => {
  const manager = fixture();
  const leader = manager.game.leader.userID;

  for (let count = 1; count <= 4; count += 1) {
    manager.game.recordTimeouts([leader]);
    expect(manager.game.timeoutCounts[leader]).toBe(count);
  }

  expect(manager.game.autoPlayPlayers).toContain(leader);
  manager.callGameMethods(leader, { method: 'cancelAutoPlay', playerID: leader });
  expect(manager.game.autoPlayPlayers).not.toContain(leader);
  expect(manager.game.timeoutCounts[leader]).toBe(0);
});

test('takeover submits a real vote after the handoff grace period', () => {
  const manager = new GameManager(
    ids,
    {
      roles: {},
      addons: {},
      features: { timerDurations: { votingForTeam: { enabled: true, duration: 10 } } },
    },
    io,
    'timeout-takeover-action',
  );
  const leader = manager.game.leader.userID;

  const need = manager.game.currentMission.data.settings.players;
  manager.game.players
    .slice(0, need)
    .forEach((player) => manager.callGameMethods(leader, { method: 'selectPlayer', playerID: player.userID }));
  manager.callGameMethods(leader, { method: 'sentSelectedPlayers' });
  manager.game.recordTimeouts([leader]);
  manager.game.recordTimeouts([leader]);
  manager.game.recordTimeouts([leader]);
  manager.game.recordTimeouts([leader]);
  manager.game.timer.startTimer('votingForTeam');
  jest.advanceTimersByTime(400);

  expect(manager.game.autoPlayPlayers).toContain(leader);
  expect(manager.game.vote?.data.votes.find((vote) => vote.player.userID === leader)?.value).toBe('approve');
  expect(
    manager.recoverySnapshot()?.actions.some((action) => 'move' in action && action.move.method === 'voteForMission'),
  ).toBe(true);
});

test('a restored fifth vote runs the absent player once and replays the action', () => {
  const manager = new GameManager(
    ids,
    {
      roles: {},
      addons: {},
      features: { wtfMode: false, timerDurations: { votingForTeam: { enabled: true, duration: 10 } } },
    },
    io,
    'restore-vote',
  );
  const absent = manager.game.leader.userID;
  for (let round = 0; round < 5; round++) {
    const leader = manager.game.leader.userID;
    for (const playerID of ids.slice(0, manager.game.currentMission.data.settings.players))
      manager.callGameMethods(leader, { method: 'selectPlayer', playerID });
    manager.callGameMethods(leader, { method: 'sentSelectedPlayers' });
    if (round === 4) break;
    for (const id of ids.filter((id) => id !== absent)) {
      manager.callGameMethods(id, { method: 'voteForMission', option: round === 3 ? 'approve' : 'reject' });
    }
    jest.advanceTimersByTime(30000);
    if (round === 3) {
      for (const { player } of manager.game.currentMission.data.actions) {
        manager.callGameMethods(player.userID, { method: 'actionOnMission', result: 'success' });
      }
    }
  }
  expect(manager.game.autoPlayPlayers).toEqual([absent]);
  const snapshot = manager.recoverySnapshot()!;
  manager.game.timer.cleanup();
  const restored = GameManager.restore(io, 'restore-vote', snapshot);
  jest.advanceTimersByTime(500);
  const after = restored.recoverySnapshot()!;
  expect(after.actions.length).toBe(snapshot.actions.length + 1);
  const replay = GameManager.restore(io, 'restore-vote', after);
  jest.advanceTimersByTime(500);
  expect(replay.recoverySnapshot()?.actions).toEqual(after.actions);
  expect(replay.game.vote?.data.votes.find((vote) => vote.player.userID === absent)?.value).toBe('approve');
});
