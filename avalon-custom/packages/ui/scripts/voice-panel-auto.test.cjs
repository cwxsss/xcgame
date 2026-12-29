const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS' } });
const {
  canAutoEnableRoomVoiceMicrophone,
  shouldAutoJoinRoomVoice,
} = require('../src/helpers/composables/useRoomVoice.ts');

test('automatic voice joins only seated players in a waiting room', () => {
  assert.equal(shouldAutoJoinRoomVoice('created', true), true);
  assert.equal(shouldAutoJoinRoomVoice('locked', true), true);
  assert.equal(shouldAutoJoinRoomVoice('started', true), false);
  assert.equal(shouldAutoJoinRoomVoice('created', false), false);
});

test('automatic microphone enable is blocked by push-to-talk, close, or hidden page', () => {
  const base = { eligible: true, connected: true, hidden: false, closed: false, mode: 'toggle' };
  assert.equal(canAutoEnableRoomVoiceMicrophone(base), true);
  assert.equal(canAutoEnableRoomVoiceMicrophone({ ...base, mode: 'pushToTalk' }), false);
  assert.equal(canAutoEnableRoomVoiceMicrophone({ ...base, closed: true }), false);
  assert.equal(canAutoEnableRoomVoiceMicrophone({ ...base, hidden: true }), false);
  assert.equal(canAutoEnableRoomVoiceMicrophone({ ...base, connected: false }), false);
});
