const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  languages,
  normalizeLanguage,
  preferredLanguage,
  pageLanguage,
  parseStoredObject,
} = require('../src/helpers/i18n/policy');
const { basePath, localizedPath, isNeutralPath, neutralRoomUrl } = require('../src/router/paths');

const saved = (value, isDefault = false) => ({ locale: { value, isDefault } });
const resolve = (path, settings, browser) =>
  pageLanguage(path, isNeutralPath(path), preferredLanguage(settings, browser));

test('only Simplified Chinese is available even with legacy settings or browser languages', () => {
  assert.deepEqual(languages, ['zh-CN']);
  for (const locale of ['en', 'ru', 'es', 'pt', 'vi', 'zh-TW', 'zh-Hant', 'zh-HK', 'zh', 'fr', null]) {
    assert.equal(preferredLanguage(saved(locale), [locale]), 'zh-CN');
    assert.equal(resolve('/room/Case-ID/', saved(locale), [locale]), 'zh-CN');
    assert.equal(resolve('/wiki/', null, [locale]), 'zh-CN');
  }
  assert.equal(preferredLanguage(null), 'zh-CN');
  assert.equal(normalizeLanguage('zh_CN'), 'zh-CN');
  assert.equal(normalizeLanguage(null), undefined);
});

test('retired prefixes preserve paths, neutral room IDs and canonical links', () => {
  for (const prefix of ['', '/en', '/vi', '/pt', '/ru', '/es', '/zh-tw', '/zh-cn']) {
    assert.equal(localizedPath(prefix + '/wiki/rules/', 'zh-CN'), '/zh-cn/wiki/rules/');
    assert.equal(localizedPath(prefix + '/room/Game-ID/', 'zh-CN'), '/room/Game-ID/');
    assert.equal(basePath(prefix + '/wiki/roles/merlin/'), '/wiki/roles/merlin/');
    for (const path of ['/admin/bots/', '/profile/', '/password-recovery/', '/stats/user/User-ID/']) {
      assert.equal(localizedPath(prefix + path, 'zh-CN'), path);
    }
  }
});

test('corrupt or obsolete preferences cannot change the language', () => {
  for (const raw of ['[', '[]', 'null', 'true', '1', '']) {
    assert.equal(parseStoredObject(raw), null);
    assert.equal(preferredLanguage(parseStoredObject(raw), ['en']), 'zh-CN');
  }
});

test('room sharing preserves UUID case, query parameters and fragment without forcing a language', () => {
  for (const language of languages) {
    const original = 'https://avalon-game.com' + localizedPath('/room/Game-ID/', language) + '?invite=abc%2Bdef#chat';
    assert.equal(neutralRoomUrl(original), 'https://avalon-game.com/room/Game-ID/?invite=abc%2Bdef#chat');
  }
});
