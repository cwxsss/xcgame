const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { routesSeo } = require('../src/router/seo');
const paths = require('../src/router/paths');

const guidePaths = {
  social_deduction_games_online: '/guides/social-deduction-games-online/',
  games_like_secret_hitler: '/guides/games-like-secret-hitler/',
  avalon_vs_werewolf: '/guides/avalon-vs-werewolf/',
};

test('translated guides expose only Simplified Chinese with real breadcrumb targets', () => {
  for (const [name, pathname] of Object.entries(guidePaths)) {
    const route = routesSeo[name];
    assert.ok(route, `${name}: public guide must be registered`);
    assert.equal(route.path, pathname);
    assert.equal(route.meta.prerender, true);
    assert.equal(Boolean(route.meta.skipSiteMap), false);
    assert.deepEqual(Object.keys(route.meta.multiLanguage).sort(), ['zh-CN']);
    assert.equal(paths.isNeutralPath(pathname), false);
    for (const [language, meta] of Object.entries(route.meta.multiLanguage)) {
      const prefix = language === 'en' ? '' : '/' + language.toLowerCase();
      assert.ok(meta.title.trim() && meta.description.trim() && meta.keywords.length);
      assert.equal(meta.breadcrumbs[0].to, prefix + '/');
      assert.equal(meta.breadcrumbs.at(-1).to, prefix + pathname);
      assert.deepEqual(
        paths.languageSwitchTarget(pathname, language, Object.keys(route.meta.multiLanguage), '#next-title'),
        {
          path: prefix + pathname,
          hash: '#next-title',
        },
      );
    }
    assert.equal(route.meta.breadcrumbs[0].to, '/zh-cn/');
    assert.equal(route.meta.breadcrumbs.at(-1).to, '/zh-cn' + pathname);
    if (name !== 'social_deduction_games_online') {
      assert.equal(route.meta.breadcrumbs[1].to, '/zh-cn/guides/social-deduction-games-online/');
    }
    for (const crumb of route.meta.breadcrumbs) {
      assert.ok(Object.values(routesSeo).some((target) => target.path === paths.basePath(crumb.to)));
      assert.ok(crumb.title.trim());
    }
  }
});

test('old language links retain the guide section in Chinese', () => {
  for (const lang of ['en', 'ru', 'pt', 'es', 'vi', 'zh-TW', 'zh-CN']) {
    assert.deepEqual(paths.languageSwitchTarget('/' + lang + '/guides/avalon-vs-werewolf/', lang, ['zh-CN'], '#comparison'), {
      path: '/zh-cn/guides/avalon-vs-werewolf/', hash: '#comparison',
    });
  }
});

test('direct guide visits hydrate their prerendered article instead of replacing it', () => {
  const filename = path.resolve(__dirname, '../src/helpers/prerender.ts');
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  for (const pathname of Object.values(guidePaths).flatMap((path) =>
    ['', '/ru', '/es', '/pt', '/zh-cn', '/zh-tw', '/vi'].map((prefix) => prefix + path),
  )) {
    const exports = {};
    new Function('require', 'exports', 'window', 'document', code)(
      (id) => (id === '@/router/paths' ? paths : require(id)),
      exports,
      { location: { pathname } },
      { querySelector: () => ({ dataset: { ssrPath: pathname } }) },
    );
    assert.equal(exports.article, true, pathname);
    assert.equal(exports.ssrPage, true, pathname);
    assert.equal(exports.hydratePage, true, pathname);
  }
});
