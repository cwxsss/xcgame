const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const ui = path.resolve(__dirname, '..');
require('ts-node').register({
  project: path.join(ui, 'tsconfig.json'),
  transpileOnly: true,
  compilerOptions: { module: 'CommonJS' },
});
require('tsconfig-paths').register({ baseUrl: ui, paths: { '@/*': ['src/*'] } });

function entries(value, prefix = '') {
  return Object.entries(value).flatMap(([key, message]) => {
    const name = prefix ? `${prefix}.${key}` : key;
    return message && typeof message === 'object' ? entries(message, name) : [[name, message]];
  });
}

test('Simplified Chinese supplies nonempty messages and working linked messages without fallback', () => {
  const { zh_CN } = require('../src/i18n/langs/zh_CN');
  const messages = Object.fromEntries(entries(zh_CN));
  for (const [key, message] of Object.entries(messages)) {
    assert.equal(typeof message, 'string', key);
    assert.ok(message.trim(), key);
    for (const [, quoted, plain] of message.matchAll(/@:(?:\{'([^']+)'\}|([\w.-]+))/g)) {
      assert.ok(messages[quoted || plain], key + ' links to ' + (quoted || plain));
    }
  }
  assert.match(messages['voice.micPermissionTitle'], /麦克风/);
  assert.match(messages['stickers.wait'], /\{count\}/);
  assert.match(messages['stickers.title'], /贴纸/);
});
