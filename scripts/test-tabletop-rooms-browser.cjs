const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const playwright = require(process.env.PLAYWRIGHT_MODULE_DIR || 'playwright');
const repo = path.resolve(__dirname, '..');

const games = [
  ['splendor', 2, '.splendor-mobile-lobby'],
  ['avalon', 5, '.avalon-board'],
  ['gomoku', 2, '.mg-lobby'],
  ['xiangqi', 2, '.mg-lobby'],
  ['codenames', 4, '.mg-lobby'],
  ['love-letter', 2, '.mg-lobby'],
  ['rummikub', 2, '.mg-lobby'],
  ['im-the-boss', 3, '.mg-lobby'],
  ['lifeboat', 4, '.mg-lobby'],
  ['doudizhu', 3, '.mg-lobby'],
  ['guandan', 4, '.mg-lobby'],
  ['niuniu', 2, '.mg-lobby'],
  ['holdem', 2, '.mg-lobby'],
  ['zjh', 2, '.mg-lobby'],
  ['paigow', 2, '.mg-lobby'],
  ['paodekuai', 3, '.mg-lobby'],
  ['colorcards', 2, '.mg-lobby'],
  ['mahjong', 4, '.mg-lobby'],
];
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const listener = net.createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const storage = mkdtempSync(path.join(os.tmpdir(), 'xcgame-reorg-'));
  const babel = require.resolve('@babel/register', {
    paths: [require.resolve('@babel/node/package.json')],
  });
  const entry = path.join(repo, 'examples/react-web/tabletop-server.js');
  const bootstrap = `require(${JSON.stringify(babel)})({extensions:['.js','.ts'],presets:['@babel/preset-env'],plugins:['@babel/plugin-transform-modules-commonjs']});require(${JSON.stringify(entry)});`;
  const server = spawn(process.execPath, ['-e', bootstrap], {
    cwd: repo,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      FLATFILE_DIR: storage,
      BOARDGAME_WEB_ROOT:
        process.env.TABLETOP_TEST_DIST ||
        path.join(repo, 'examples/react-web/dist/tabletop'),
      TABLETOP_ACCESS_PASSWORD: 'reorg-test',
      TABLETOP_ACCESS_SECRET: 'reorg-test-secret',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let errors = '';
  server.stderr.on('data', (chunk) => {
    errors += chunk;
  });
  let browser;
  try {
    for (let i = 0; i < 100; i++) {
      try {
        const response = await fetch(base + '/access');
        if (response.ok) break;
      } catch {
        // The temporary server may still be starting.
      }
      if (i === 99) throw new Error('server start failed: ' + errors);
      await delay(100);
    }
    const gate = await fetch(base + '/access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'reorg-test' }),
    });
    assert.equal(gate.status, 200);
    const cookie = gate.headers.get('set-cookie').split(';', 1)[0];
    const post = async (route, data) => {
      const response = await fetch(base + route, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      assert.equal(response.status, 200, route);
      return response.json();
    };
    const assetPaths = [
      '/audio/common/your-turn.mp3',
      '/audio/poker/Female/1_3.mp3',
      '/audio/poker/bg_ddz.mp3',
      '/audio/poker/bg_gd.mp3',
      '/audio/mahjong/Tile/wan1.mp3',
      '/audio/niuniu/cow0.mp3',
      '/images/mahjong/tiles/wan1.png',
      '/images/niuniu/cow_1.png',
    ];
    for (const asset of assetPaths) {
      const response = await fetch(base + asset, {
        headers: { Cookie: cookie },
      });
      assert.equal(response.status, 200, asset);
      const data = await response.arrayBuffer();
      assert.ok(data.byteLength > 0, asset);
    }
    const selectedGames = games.filter(
      ([name]) =>
        !process.env.TABLETOP_TEST_GAME ||
        name === process.env.TABLETOP_TEST_GAME,
    );
    assert.ok(selectedGames.length, 'Unknown TABLETOP_TEST_GAME');
    for (const [game, count, selector] of selectedGames) {
      browser = await playwright.chromium.launch({
        headless: true,
        executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
      });
      const { matchID } = await post(`/games/${game}/create`, {
        numPlayers: count,
        unlisted: true,
      });
      const seat = await post(`/games/${game}/${matchID}/join`, {
        playerID: '0',
        playerName: '目录验证',
      });
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
      });
      await context.addCookies([
        {
          name: cookie.split('=')[0],
          value: cookie.slice(cookie.indexOf('=') + 1),
          url: base,
        },
      ]);
      await context.addInitScript(
        ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
        {
          key: `tabletop-seat:${game}:${matchID}`,
          value: {
            playerID: String(seat.playerID),
            credentials: seat.playerCredentials,
          },
        },
      );
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') pageErrors.push(message.text());
      });
      await page.goto(`${base}/#/room/${game}/${matchID}`);
      try {
        await page
          .locator(selector)
          .first()
          .waitFor({ state: 'attached', timeout: 10_000 });
      } catch (error) {
        const body = await page.locator('body').textContent();
        const html = await page.locator('body').innerHTML();
        console.error(
          game,
          'page errors:',
          pageErrors,
          'body:',
          body?.slice(0, 1500),
          'html:',
          html.slice(0, 1500),
        );
        throw error;
      }
      if (
        process.env.TABLETOP_TEST_CARDS &&
        [
          'holdem',
          'zjh',
          'niuniu',
          'paigow',
          'paodekuai',
          'colorcards',
        ].includes(game)
      ) {
        page.setDefaultTimeout(8000);
        await page.getByRole('button', { name: /AI补齐开局/ }).click();
        await page.locator('.cr-table').waitFor();
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
          game + ' overflow',
        );
        console.log(
          game,
          await page
            .locator('.cr-table')
            .textContent()
            .then((t) => t.slice(-155)),
        );
        if (process.env.TABLETOP_SCREEN_DIR)
          await page.screenshot({
            path: path.join(process.env.TABLETOP_SCREEN_DIR, game + '.png'),
          });
        const layout = () =>
          page.evaluate(() =>
            ['.cr-seats', '.cr-hand'].map((sel) => {
              const box = document.querySelector(sel)?.getBoundingClientRect();
              return sel === '.cr-seats'
                ? [box.top, box.height, window.scrollY]
                : box?.top;
            }),
          );
        const [table] = await layout();
        let flipChecked = false;
        for (let step = 0; step < 180; step++) {
          const over = page.locator('.mg-result-banner');
          await page
            .locator('.cr-me.cr-active,.mg-result-banner')
            .first()
            .waitFor({ timeout: 16_000 });
          const [currentTable] = await layout();
          assert.deepEqual(currentTable, table, game + ' table moved');
          if (await over.count()) break;
          if (
            !flipChecked &&
            (await page.locator('.rh-card.is-open').count())
          ) {
            const before = await layout();
            await page.getByText('逐张展开', { exact: true }).click();
            while (await page.locator('.rh-next').count())
              await page.locator('.rh-next').click();
            assert.deepEqual(
              await layout(),
              before,
              game + ' shifted on reveal',
            );
            await page.getByText('直接翻开', { exact: true }).click();
            flipChecked = true;
          }
          const last = await page.locator('.cr-me').textContent();
          const click = async (sel) =>
            page.locator(sel).first().click({ timeout: 3000 });
          if (game === 'paodekuai') {
            if (await page.locator('[data-move=hint]').count()) {
              await click('[data-move=hint]');
              await click('[data-move=playCards]');
            } else {
              assert.equal(await page.locator('.cr-actions button').count(), 1);
              await click('[data-move=passTurn]');
            }
          } else if (game === 'colorcards') {
            const legal = '.cr-hand button[data-playable=true]';
            assert.equal(
              await page.locator(legal).count(),
              await page.locator('.cr-playable').count(),
            );
            if (await page.locator(legal).count()) {
              await click(legal);
              await click('[data-move=playCard]');
            } else await click('[data-move=drawCard],[data-move=pass]');
          } else if (
            game === 'zjh' &&
            (await page.getByText('看牌', { exact: true }).count())
          ) {
            await page.getByText('看牌', { exact: true }).click();
          } else await click('.cr-actions .cr-primary');
          await page.waitForFunction(
            (s) =>
              (!document.querySelector('.cr-confirm') &&
                document.querySelector('.cr-me').textContent !== s) ||
              !!document.querySelector('.mg-result-banner'),
            last,
            { timeout: 3500 },
          );
        }
        await page.locator('.mg-result-banner').waitFor();
        console.log(
          game,
          'finished',
          await page.locator('.mg-result-banner').textContent(),
        );
        await page.getByText('再来一局', { exact: true }).click();
        await page.locator('.mg-lobby').waitFor();
      }
      assert.deepEqual(pageErrors, [], game);
      await context.close();
      await browser.close();
      browser = undefined;
      console.log(game, 'room rendered');
    }
    console.log(`${selectedGames.length} rooms and dynamic assets passed`);
  } finally {
    if (browser) await browser.close();
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    assert.equal(path.dirname(storage), path.resolve(os.tmpdir()));
    rmSync(storage, { recursive: true, force: true });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
