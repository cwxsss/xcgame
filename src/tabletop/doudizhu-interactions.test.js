import {
  createInteractionGate,
  interactionCooldown,
  isInteraction,
} from '../../examples/react-web/src/tabletop/games/doudizhu/interactions';

const client = { matchID: 'room', playerID: '1', credentials: 'seat-1' };
const message = {
  id: 'Abc-4_2',
  sender: '1',
  payload: { type: 'ddz-interaction', kind: 'coffee', target: '0' },
};
const packet = [client.matchID, message, client.credentials];

test('快捷聊天只接受已有录音的编号，和道具共用冷却', () => {
  const chat = { ...message, payload: { type: 'ddz-quick-chat', code: 0 } };
  const allow = createInteractionGate();
  expect(allow(client, [client.matchID, chat, client.credentials], 0)).toBe(
    true,
  );
  expect(allow(client, packet, interactionCooldown - 1)).toBe(false);
  expect(allow(client, packet, interactionCooldown)).toBe(true);
  for (const code of ['0', -1, 1.2, 45, 65, 'constructor', null]) {
    expect(isInteraction({ ...chat, payload: { ...chat.payload, code } })).toBe(
      false,
    );
  }
  expect(
    isInteraction({ ...chat, payload: { ...chat.payload, url: 'other' } }),
  ).toBe(false);
});

test.each(['tomato', 'coffee', 'flower', 'cheers'])(
  '支持向另一席位发送 %s',
  (kind) => {
    const payload = { ...message.payload, kind, target: '2' };
    expect(isInteraction({ ...message, payload })).toBe(true);
  },
);

test.each([
  null,
  {},
  { ...message, id: 'too-long' },
  { ...message, sender: '3' },
  { ...message, extra: true },
  { ...message, payload: null },
  { ...message, payload: { ...message.payload, type: 'text' } },
  { ...message, payload: { ...message.payload, kind: 'other' } },
  { ...message, payload: { ...message.payload, kind: 'toString' } },
  { ...message, payload: { ...message.payload, target: '1' } },
  { ...message, payload: { ...message.payload, target: 0 } },
  { ...message, payload: { ...message.payload, target: '3' } },
  { ...message, payload: { ...message.payload, text: 'hi' } },
])('不转发无效互动消息 %#', (invalid) => {
  expect(isInteraction(invalid)).toBe(false);
});

test('消息须来自已同步的同房同座连接，凭证必须一致', () => {
  const allow = createInteractionGate();
  expect(allow(null, packet)).toBe(false);
  expect(allow({ ...client, playerID: '2' }, packet)).toBe(false);
  expect(allow({ ...client, matchID: 'other' }, packet)).toBe(false);
  expect(allow({ ...client, credentials: 'old' }, packet)).toBe(false);
  expect(allow(client, packet.slice(0, 2))).toBe(false);
  expect(allow(client, [...packet, 'extra'])).toBe(false);
  expect(allow(client, packet)).toBe(true);
});

test('每个连接独立冷却，连续点击不会延长冷却', () => {
  const allow = createInteractionGate();
  const other = createInteractionGate();
  expect(allow(client, packet, 0)).toBe(true);
  expect(allow(client, packet, interactionCooldown - 1)).toBe(false);
  expect(other(client, packet, 0)).toBe(true);
  expect(allow(client, packet, interactionCooldown)).toBe(true);
});
