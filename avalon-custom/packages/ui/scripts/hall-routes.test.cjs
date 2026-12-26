const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

test('the embedded Avalon app keeps game routes and excludes standalone public pages', () => {
  // Resolve the actual config in a fresh process so neither the env nor the
  // CommonJS module cache leaks from the standalone route tests.
  const snapshot = execFileSync(
    process.execPath,
    ['-e', "const { routesSeo } = require('../src/router/seo'); process.stdout.write(JSON.stringify(routesSeo))"],
    { cwd: __dirname, encoding: 'utf8', env: { ...process.env, VUE_APP_HALL_BASE: '/avalon/' } },
  );
  const routes = JSON.parse(snapshot);
  assert.equal(routes.lobby.path, '/');
  assert.equal(routes.room.path, '/room/:uuid/');
  assert.equal(routes.room.meta.skipSiteMap, true);
  assert.ok(routes.wiki && routes.rules && routes.notFound);
  for (const route of Object.values(routes)) {
    assert.doesNotMatch(route.path, /^\/(?:guides|community|support|about|contact|privacy)(?:\/|$)/);
  }
});
