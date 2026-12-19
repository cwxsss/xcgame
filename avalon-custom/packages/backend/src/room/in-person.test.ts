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
