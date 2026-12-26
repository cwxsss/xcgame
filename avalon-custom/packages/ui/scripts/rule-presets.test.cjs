const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS' } });
const { savePreset, presetKey, createRoomRequest, applyPreset, readPresets } =
  require('../src/components/view/options/rule-presets.ts');
const setup = {
  roles: { merlin: 1, percival: 1, assassin: 1, morgana: 1 },
  addons: { excalibur: true },
  features: { lookingForPlayers: true, customRules: { lancelotSwitchRounds: [3, 4] }, useCustomTimer: true },
};

test('named presets preserve settings and never copy the room mode or recruitment status', () => {
  const [saved] = savePreset([], ' 经典5人局 ', setup, true);
  const loaded = applyPreset(saved, { features: { inPerson: true }, roles: {} });
  assert.equal(saved.name, '经典5人局');
  assert.deepEqual(loaded.roles, setup.roles);
  assert.deepEqual(loaded.addons, setup.addons);
  assert.equal(loaded.features.lookingForPlayers, undefined);
  assert.equal(loaded.features.inPerson, true);
  assert.equal(loaded.features.useCustomTimer, true);
  loaded.features.customRules.lancelotSwitchRounds.pop();
  assert.deepEqual(saved.options.features.customRules.lancelotSwitchRounds, [3, 4]);
  assert.throws(() => savePreset([], '   ', setup, false));
});

test('only the selected default is used for a new room of the same account and mode', () => {
  const key = presetKey('alice', false);
  const first = savePreset([], '经典5人局', setup, true);
  const second = savePreset(first, '简化', { roles: {} }, true);
  assert.deepEqual(second.map((entry) => entry.isDefault), [true, false]);
  const updated = savePreset(second, '简化', { roles: { merlin: 1 } }, true);
  assert.equal(updated.length, 2);
  Object.defineProperty(global, 'localStorage', { configurable: true, value: {
    getItem: (k) => k === key ? JSON.stringify(updated) : null,
  } });
  assert.deepEqual(createRoomRequest('id', false, 'alice').options.roles, { merlin: 1 });
  assert.equal(createRoomRequest('id', false, 'bob'), 'id');
  assert.deepEqual(createRoomRequest('id', true, 'alice'), { requestID: 'id', inPerson: true });
  global.localStorage.getItem = () => 'broken';
  assert.deepEqual(readPresets(key), []);
  global.localStorage.getItem = () => { throw Error('blocked'); };
  assert.equal(createRoomRequest('id', false, 'alice'), 'id');
  delete global.localStorage;
});
