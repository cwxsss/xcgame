const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');

const playwright = require(process.env.PLAYWRIGHT_MODULE_DIR || 'playwright');
const { resizeTable: resizeViewport } = require('./tabletop-viewport.cjs');
const repo = path.resolve(__dirname, '..');
const dist = process.env.TABLETOP_TEST_DIST;
assert.ok(dist, 'Set TABLETOP_TEST_DIST to the built tabletop frontend');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const storage = mkdtempSync(path.join(tmpdir(), 'xcgame-pause-ui-'));
  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const babel = require.resolve('@babel/register', {
    paths: [require.resolve('@babel/node/package.json')],
  });
  const bootstrap = `require(${JSON.stringify(babel)})({extensions:['.js','.ts'],presets:['@babel/preset-env'],plugins:['@babel/plugin-transform-modules-commonjs']});require(${JSON.stringify(path.join(repo, 'examples/react-web/tabletop-server.js'))});`;
  const server = spawn(process.execPath, ['-e', bootstrap], {
    cwd: repo,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      FLATFILE_DIR: storage,
      BOARDGAME_WEB_ROOT: dist,
      TABLETOP_ACCESS_PASSWORD: 'pause-test',
      TABLETOP_ACCESS_SECRET: 'pause-test-ui',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stderr.on('data', (chunk) => {
    output += chunk;
  });
  let browser;
  try {
    for (let i = 0; i < 100; i++) {
      try {
        const response = await fetch(`${base}/access`);
        if (response.ok) break;
      } catch {
        // The server is still starting.
      }
      if (i === 99) throw new Error(`Server did not start: ${output}`);
      await sleep(100);
    }
    const gate = await fetch(`${base}/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'pause-test' }),
    });
    assert.equal(gate.status, 200);
    const cookie = gate.headers.get('set-cookie').split(';', 1)[0];
    const post = async (route, data) => {
      const response = await fetch(`${base}${route}`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      assert.equal(response.status, 200, route);
      return response.json();
    };
    const { matchID } = await post('/games/splendor/create', {
      numPlayers: 2,
      unlisted: true,
    });
    const seats = await Promise.all(
      [0, 1].map((id) =>
        post(`/games/splendor/${matchID}/join`, {
          playerID: String(id),
          playerName: `页面玩家${id}`,
        }),
      ),
    );
    browser = await playwright.chromium.launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    });
    const pages = [];
    for (const [i, seat_] of seats.entries()) {
      const context = await browser.newContext({
        viewport: i
          ? { width: 360, height: 800 }
          : { width: 1366, height: 900 },
      });
      await context.addCookies([
        {
          name: cookie.split('=')[0],
          value: cookie.slice(cookie.indexOf('=') + 1),
          url: base,
        },
      ]);
      await context.addInitScript(
        ({ key, seat }) => localStorage.setItem(key, JSON.stringify(seat)),
        {
          key: `tabletop-seat:splendor:${matchID}`,
          seat: {
            playerID: String(seat_.playerID),
            credentials: seat_.playerCredentials,
          },
        },
      );
      const page = await context.newPage();
      await page.goto(`${base}/#/room/splendor/${matchID}`);
      await page.locator('.splendor-mobile-lobby').waitFor({ timeout: 15_000 });
      pages.push(page);
    }
    const [host, guest] = pages;
    await host.getByRole('button', { name: '准备', exact: true }).click();
    await guest.getByRole('button', { name: '准备', exact: true }).click();
    await host.getByRole('button', { name: '开始游戏', exact: true }).click();
    await host.getByRole('button', { name: '申请暂停', exact: true }).click();
    await guest.getByText('等待其他真人确认').waitFor();
    await guest.getByRole('button', { name: '拒绝', exact: true }).click();
    await host.getByRole('button', { name: '申请暂停', exact: true }).click();
    await guest.getByRole('button', { name: '同意暂停', exact: true }).click();
    await host.getByText('对局已暂停', { exact: false }).first().waitFor();
    await guest
      .getByRole('button', { name: '恢复游戏', exact: true })
      .waitFor();
    const clock = host
      .locator('.splendor-mobile-players .splendor-mobile-clock')
      .first();
    const clockText = await clock.textContent();
    await sleep(1600);
    assert.equal(
      await clock.textContent(),
      clockText,
      'displayed timer stays frozen',
    );
    for (const width of [320, 360, 390]) {
      await resizeViewport(guest, width, 800);
      const metrics = await guest.evaluate(() => ({
        width: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
        banner: document
          .querySelector('.splendor-pause-banner')
          .getBoundingClientRect().right,
      }));
      assert.ok(
        metrics.scroll <= width && metrics.banner <= width + 1,
        JSON.stringify(metrics),
      );
    }
    if (process.env.TABLETOP_TEST_SCREENSHOT_DIR) {
      await host.screenshot({
        path: path.join(
          process.env.TABLETOP_TEST_SCREENSHOT_DIR,
          'splendor-pause-desktop.png',
        ),
      });
      await guest.screenshot({
        path: path.join(
          process.env.TABLETOP_TEST_SCREENSHOT_DIR,
          'splendor-pause-mobile.png',
        ),
      });
    }
    await guest.getByRole('button', { name: '恢复游戏', exact: true }).click();
    await host.getByRole('button', { name: '申请暂停', exact: true }).waitFor();
    console.log(
      'splendor pause browser checks passed: desktop and mobile voting, frozen clock, resume and widths',
    );
  } finally {
    if (browser) await browser.close();
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    rmSync(storage, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
