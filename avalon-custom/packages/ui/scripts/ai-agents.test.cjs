const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { createI18n } = require('vue-i18n');

const locales = ['zh_CN'];
const keys = [
  'analyst',
  'diplomat',
  'gambler',
  'guardian',
  'provocateur',
  'independent',
  'captain',
  'observer',
  'loyalist',
  'accuser',
];
const messages = Object.fromEntries(
  locales.map((locale) => {
    const source = fs.readFileSync(path.join(__dirname, `../src/i18n/langs/${locale}/aiAgents.ts`), 'utf8');
    const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    const mod = { exports: {} };
    new Function('exports', 'module', js)(mod.exports, mod);
    return [locale, { aiAgents: mod.exports.default }];
  }),
);

test('all interface languages explain all ten personalities', () => {
  for (const locale of locales) {
    assert.deepEqual(Object.keys(messages[locale].aiAgents), keys);
    for (const key of keys) {
      assert.ok(messages[locale].aiAgents[key].title.trim());
      assert.ok(messages[locale].aiAgents[key].description.trim());
    }
  }
});

test('the personality explanation renders in Simplified Chinese', () => {
  const i18n = createI18n({ legacy: false, locale: 'zh_CN', messages });
  assert.equal(i18n.global.t('aiAgents.gambler.title'), '大胆的试验者');
  assert.match(i18n.global.t('aiAgents.gambler.description'), /冒险/);
});
