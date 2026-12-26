import type { Server } from '@avalon/types';
import { validPacket } from '@/security/validation';
import { eventBus } from '@/helpers';
import { Room } from '@/room';
import { ChatService } from '@/room/chat-service';

const io = {
  to: () => ({ emit: () => {} }),
  except: () => ({ to: () => ({ emit: () => {} }) }),
} as unknown as Server;

afterEach(() => eventBus.removeAllListeners());

test('room creation accepts existing clients and a validated in-person request', () => {
  const requestID = '9b586237-2229-4782-9265-a894bf07751b';
  const valid = (data: unknown) => validPacket('createRoomOnce', [data, () => {}]);
  expect(valid(requestID)).toBe(true);
  expect(valid({ requestID, inPerson: true })).toBe(true);
  expect(valid({ requestID: 'invalid', inPerson: true })).toBe(false);
  expect(valid({ requestID, inPerson: 'true' })).toBe(false);
  expect(valid({ requestID, inPerson: true, extra: true })).toBe(false);
});

test.each([5, 6, 7, 8, 9, 10])('preserves human seats and private actions for %i players', (count) => {
  const players = Array.from({ length: count }, (_, i) => 'p' + i);
  const room = new Room('table', 'p0', players, io, Room.inPersonOptions());
  expect(() => room.setRoomBots([{}])).toThrow('human');
  room.updateOptions({
    ...room.options,
    features: {
      useCustomTimer: true,
      timerDurations: { selectTeam: { enabled: true, duration: 10 } },
      customRules: { hideQuestCards: false },
    },
  });
  room.startGame();
  const state = room.calculateRoomState('p1');
  if (state.stage !== 'started') throw Error('Game did not start');
  expect(state.game.features).toEqual({ displayIndex: true, inPerson: true, customRules: { hideQuestCards: true } });
  expect(state.game.players.map((p) => p.index)).toEqual(players.map((_, i) => i + 1));
  expect(state.game.players.filter((p) => p.features.isLeader)).toHaveLength(1);
  expect(state.game.players[1].role).not.toEqual('unknown');
  const observer = room.calculateRoomState();
  if (observer.stage !== 'started') throw Error('Game did not start');
  expect(observer.game.players.every((p) => p.role === 'unknown' && !p.features.isAssassin)).toBe(true);
});

test('the five-player game shows both evil seats to Merlin and lets them recognize each other privately', () => {
  const room = new Room('table', 'p0', ['p0', 'p1', 'p2', 'p3', 'p4'], io, Room.inPersonOptions());
  room.startGame();
  if (room.data.stage !== 'started') throw Error('Game did not start');
  const { manager } = room.data;
  const seats = manager.game.players;
  const merlin = seats.find((player) => player.role.role === 'merlin')!;
  const view = manager.prepareStateForUser(merlin.userID);
  const evilIDs = seats
    .filter((player) => player.role.role === 'assassin' || player.role.role === 'morgana')
    .map((player) => player.userID);

  expect(evilIDs).toHaveLength(2);
  expect(view.players.filter((p) => p.role === 'evil').map((p) => p.id)).toEqual(evilIDs);
  expect(view.players.find((p) => p.id === merlin.userID)?.role).toBe('merlin');
  expect(view.players.filter((p) => p.role === 'unknown')).toHaveLength(2);
  expect(view.players.some((p) => p.features.isAssassin)).toBe(false);

  for (const id of evilIDs) {
    const players = manager.prepareStateForUser(id).players;
    expect(players.filter((p) => p.role === 'evil').map((p) => p.id)).toEqual(evilIDs.filter((other) => other !== id));
    expect(players.filter((p) => p.role === 'unknown')).toHaveLength(3);
    expect(players.some((p) => p.id !== id && p.features.isAssassin)).toBe(false);
  }
});

test('prevents chat and stickers in an in-person room, and keeps normal rooms separate', async () => {
  const room = new Room('table', 'host', ['host'], io, Room.inPersonOptions());
  const service = new ChatService(
    undefined,
    () => room,
    async () => undefined,
    io,
  );
  await expect(service.sendText('table', 'host', 'hi', undefined, () => true)).rejects.toThrow('notInRoom');
  await expect(service.sendSticker('table', 'host', 'hello', () => true)).rejects.toThrow('notInRoom');
  expect(room.chat.history).toHaveLength(0);
  const online = new Room('online', 'host', ['host'], io);
  expect(() => online.updateOptions(Room.inPersonOptions())).toThrow('room type');
  online.setRoomBots([{}]);
  expect(online.roomBots).toHaveLength(1);
});
