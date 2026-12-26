const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS' } });
const { createMessageLoader, createLanguageSelection } = require('../src/plugins/i18n/loader.ts');

test('a single Chinese dictionary handles parallel startup without a fallback request', async () => {
  const fetch = async () => ({ title: '中文' });
  const installed = [];
  const load = createMessageLoader({ 'zh-CN': fetch }, (lang, messages) => installed.push([lang, messages.title]));
  const first = load('zh-CN');
  assert.equal(load('zh-CN'), first);
  await first;
  await load('zh-CN');
  assert.deepEqual(installed, [['zh-CN', '中文']]);
});

test('a failed Chinese chunk is evicted and can be retried', async () => {
  let attempts = 0;
  const installed = [];
  const load = createMessageLoader({
    'zh-CN': async () => {
      if (++attempts === 1) throw Error('offline');
      return { title: '中文' };
    },
  }, (lang) => installed.push(lang));
  await assert.rejects(load('zh-CN'), /offline/);
  assert.deepEqual(installed, []);
  await load('zh-CN');
  assert.deepEqual(installed, ['zh-CN']);
});

test('slow earlier language selection cannot replace the latest choice or route language', async () => {
  const pending = {};
  const applied = [];
  const { select, commit } = createLanguageSelection(
    (lang) =>
      new Promise((resolve) => {
        pending[lang] = resolve;
      }),
    (lang) => applied.push(lang),
  );
  const russian = select('ru');
  const chinese = select('zh-TW');
  pending['zh-TW']();
  assert.equal(await chinese, true);
  pending.ru();
  assert.equal(await russian, false);
  assert.deepEqual(applied, ['zh-TW']);
  const portuguese = select('pt');
  commit('en');
  pending.pt();
  assert.equal(await portuguese, false);
  assert.deepEqual(applied, ['zh-TW', 'en']);
});

test('failed language choice keeps the current interface language', async () => {
  let active = 'en';
  const { select } = createLanguageSelection(
    async () => {
      throw Error('offline');
    },
    (lang) => {
      active = lang;
    },
  );
  await assert.rejects(select('ru'), /offline/);
  assert.equal(active, 'en');
});

test('Trapper article dictionaries load only for its page, preserve common messages and reuse cached Chinese messages', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const ts = require('typescript');
  const calls = [];
  const languages = ['zh-CN'];
  const loaders = (group) =>
    Object.fromEntries(
      languages.map((language) => [
        language,
        async () => {
          calls.push(`${group}:${language}`);
          return { [group]: { title: `${group}:${language}` } };
        },
      ]),
    );
  const module = { exports: {} };
  const dependencies = {
    'vue-i18n': require('vue-i18n'),
    '@/helpers/i18n': { selectLocale: () => 'en' },
    '@/i18n': {
      localeLoaders: loaders('common'),
      wikiLocaleLoaders: loaders('wiki'),
      trapperLocaleLoaders: loaders('trapperGuide'),
    },
    './loader': require('../src/plugins/i18n/loader.ts'),
  };
  const source = fs.readFileSync(path.join(__dirname, '../src/plugins/i18n/index.ts'), 'utf8');
  new Function(
    'require',
    'module',
    'exports',
    ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
  )((name) => dependencies[name], module, module.exports);
  const { loadWikiLanguage, i18n } = module.exports;
  await loadWikiLanguage('zh-CN');
  assert.deepEqual(calls, ['common:zh-CN', 'wiki:zh-CN']);
  await loadWikiLanguage('zh-CN', 'trapper');
  assert.deepEqual(calls.slice(2), ['trapperGuide:zh-CN']);
  for (const namespace of ['common', 'wiki', 'trapperGuide']) {
    assert.equal(i18n.global.getLocaleMessage('zh-CN')[namespace].title, namespace + ':zh-CN');
  }
  await loadWikiLanguage('zh-CN', 'trapper');
  assert.equal(calls.length, 3);
});

test('route guard loads Trapper articles for case-insensitive matches and leaves other wiki routes unchanged', async () => {
  const fs = require('node:fs');
  const ts = require('typescript');
  const { createRouter, createMemoryHistory } = require('vue-router');
  const { basePath } = require('../src/router/paths');
  const routerSource = fs.readFileSync(require('node:path').join(__dirname, '../src/router/index.ts'), 'utf8');
  const guardSource = routerSource.slice(
    routerSource.indexOf('router.beforeResolve('),
    routerSource.indexOf('router.afterEach('),
  );
  let guard;
  const calls = [];
  new Function(
    'router',
    'pageLanguage',
    'isNeutralPath',
    'preferredLanguage',
    'store',
    'navigator',
    'basePath',
    'loadWikiLanguage',
    'loadLanguage',
    ts.transpileModule(guardSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
  )(
    {
      beforeResolve: (fn) => {
        guard = fn;
      },
    },
    () => 'ru',
    () => false,
    () => 'ru',
    { state: { settings: {} } },
    { languages: ['ru'] },
    basePath,
    async (...args) => calls.push(['wiki', ...args]),
    async (...args) => calls.push(['common', ...args]),
  );
  const routes = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/ru/wiki/expansions/trapper/', meta: { id: 'trapper' }, component: {} },
      { path: '/ru/wiki/roles/merlin/', meta: { id: 'merlin' }, component: {} },
    ],
  });
  await guard(routes.resolve('/ru/wiki/expansions/Trapper/'));
  await guard(routes.resolve('/ru/Wiki/Expansions/Trapper/'));
  await guard(routes.resolve('/ru/wiki/roles/merlin/'));
  assert.deepEqual(calls, [
    ['wiki', 'ru', 'trapper'],
    ['wiki', 'ru', 'trapper'],
    ['wiki', 'ru', undefined],
  ]);
});
