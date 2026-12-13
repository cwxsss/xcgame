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

async function checkDoudizhuLandscape(page) {
  page.setDefaultTimeout(10_000);
  const tap = (name) => page.getByRole('button', { name }).tap();
  const cards = page.locator('.ddz-hand-fan .ddz-card');
  const counter = page.locator('.mg-status-bar .ddz-counter-bar');
  const remaining = () =>
    counter
      .locator('.ddz-counter-cell b')
      .evaluateAll((counts) =>
        counts.reduce((total, b) => total + Number(b.textContent), 0),
      );
  const menu = page.getByRole('dialog', { name: '房间功能菜单' });
  const checkLandscape = async () => {
    const { width, height } = page.viewportSize();
    const layout = await page
      .locator('body.tt-force-landscape .tt-site[data-game="doudizhu"]')
      .evaluate((site) => {
        const transform = getComputedStyle(site).transform;
        const matrix = new DOMMatrix(
          transform === 'none' ? undefined : transform,
        );
        return {
          horizontal: site.clientWidth > site.clientHeight,
          rotation: [Math.round(matrix.a), Math.round(matrix.b)],
        };
      });
    assert.deepEqual(
      layout,
      { horizontal: true, rotation: width < height ? [0, 1] : [1, 0] },
      `斗地主横版布局 ${width}×${height}`,
    );
  };
  const checkTable = async () => {
    await checkLandscape();
    // 使用牌桌自身的坐标，兼容整个房间旋转 90 度的手机。
    const stacked = await cards.evaluateAll((hand) =>
      hand.slice(1).every((card, i) => {
        const gap = card.offsetLeft - hand[i].offsetLeft;
        return Math.abs(gap - hand[i].offsetWidth * 0.38) < 1.5;
      }),
    );
    assert.ok(stacked, '手牌等距叠放，露出点数和花色');
    assert.equal(
      await page
        .locator('.ddz-hand-fan')
        .evaluate((el) => getComputedStyle(el).gridRowStart),
      'hand',
    );
    const clipped = await page.evaluate(() => {
      const parts = document.querySelectorAll(
        '.tt-site, .ddz-arena, .mg-status-bar, .ddz-counter-bar, .ddz-avatar-card, ' +
          '.ddz-counter-cell, .ddz-kitty-box, .ddz-kitty-chip, ' +
          '.ddz-action-row button, .ddz-table-tools > button, ' +
          '.ddz-action-row, .ddz-hand-fan, .ddz-hand-fan .ddz-card, ' +
          '.tt-floating-menu-btn, .voice-panel',
      );
      return [...parts]
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          return (
            !rect.width ||
            !rect.height ||
            rect.left < -1 ||
            rect.top < -1 ||
            rect.right > window.innerWidth + 1 ||
            rect.bottom > window.innerHeight + 1 ||
            el.scrollWidth > el.clientWidth + 1 ||
            el.scrollHeight > el.clientHeight + 1
          );
        })
        .map((el) => el.className);
    });
    assert.deepEqual(clipped, [], JSON.stringify(page.viewportSize()));
  };

  const picker = page.getByRole('button', { name: /牌面/ });
  await page.locator('.mg-lobby').waitFor();
  assert.equal(await picker.count(), 0);
  // 通过浏览器解码已发布的五段 MP3，避免把回退的 HTML 页面当作音频。
  await page.evaluate(async () => {
    const audio = new OfflineAudioContext(1, 1, 44_100);
    for (const section of ['welcome', 'normal', 'exciting', 'win', 'lose']) {
      const url = '/audio/poker/classic/' + section + '.mp3';
      const response = await fetch(url);
      if (!response.ok) throw new Error(url);
      const clip = await audio.decodeAudioData(await response.arrayBuffer());
      if (clip.duration <= 0) throw new Error(url);
    }
  });
  const music = page.getByRole('button', { name: '背景音乐', exact: true });
  await music.tap();
  const choices = page.locator('.ddz-track');
  assert.equal(await choices.count(), 2);
  assert.match(await choices.first().textContent(), /欢乐经典/);
  assert.match(await choices.last().textContent(), /原有配乐/);
  assert.equal(await music.getAttribute('data-section'), 'welcome');
  await tap('关闭音乐设置');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await tap(/AI补齐开局/);
  await page.locator('.ddz-arena').waitFor();
  const wild = Boolean(process.env.TABLETOP_TEST_LAIZI);
  if (wild) await page.locator('.ddz-wild-strip').waitFor();
  await page.waitForFunction(() => {
    const hand = document.querySelectorAll('.ddz-hand-fan .ddz-card');
    return (
      hand.length === 17 &&
      getComputedStyle(hand[0]).opacity === '1' &&
      getComputedStyle(hand[16]).opacity === '0'
    );
  });
  await page.getByText('正在发牌…').waitFor({ state: 'hidden' });
  assert.equal(await cards.count(), 17);
  assert.equal(
    await cards.evaluateAll((hand) =>
      hand.every((card) => getComputedStyle(card).opacity === '1'),
    ),
    true,
  );
  await tap('打开房间功能菜单');
  await menu.waitFor();
  assert.equal(
    await menu
      .getByRole('button', { name: '自动' })
      .getAttribute('aria-pressed'),
    'true',
  );
  await tap('关闭菜单');
  for (const [width, height] of [
    [320, 680],
    [390, 844],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    const area = await page.locator('.ddz-arena').boundingBox();
    assert.ok(
      Math.abs(area.width - width) <= 1 && Math.abs(area.height - height) <= 1,
    );
    if (!wild) assert.equal(await page.locator('.ddz-wild-reveal').count(), 0);
  }
  await tap('打开房间功能菜单');
  await tap('竖屏');
  assert.equal(
    await page.locator('.tt-site').evaluate((el) => el.clientWidth),
    390,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await tap('打开房间功能菜单');
  await tap('横屏');
  await checkLandscape();
  assert.equal(await picker.count(), 0);
  assert.equal(await page.locator('.ddz-kitty-back img').count(), 3);
  await checkTable();
  await tap('记牌器');
  assert.equal(await counter.locator('.ddz-kitty-back img').count(), 3);
  assert.equal(await remaining(), 37);
  // 延迟发送，验证首次点击已反馈，重复提交被拦截。
  const submitted = await page
    .getByRole('button', { name: '叫 3 分' })
    .evaluate(async (button) => {
      const send = WebSocket.prototype.send;
      let sent = 0;
      WebSocket.prototype.send = function (data) {
        if (typeof data === 'string' && data.includes('bidScore')) {
          sent++;
          setTimeout(() => send.call(this, data), 350);
        } else send.call(this, data);
      };
      try {
        button.click();
        button.click();
        await new Promise(requestAnimationFrame);
        return [sent, document.querySelector('.tt-submitting')?.textContent];
      } finally {
        WebSocket.prototype.send = send;
      }
    });
  assert.deepEqual(submitted, [1, '叫分 · 提交中…']);
  await tap('不加倍');
  await page.getByRole('button', { name: '提示' }).waitFor();
  assert.equal(await music.getAttribute('data-section'), 'normal');
  assert.equal(await cards.count(), 20);
  if (wild) {
    const flags = await cards.evaluateAll((hand) =>
      hand.map((card) => Number(card.classList.contains('is-wild'))),
    );
    assert.deepEqual(
      flags,
      [...flags].sort((a, b) => b - a),
      '补底牌后癞子仍在左侧',
    );
  }
  assert.equal(await cards.locator('.ddz-gilded').count(), 20);
  assert.equal(await page.locator('.ddz-kitty-chip .ddz-gilded').count(), 3);
  assert.equal(await page.locator('#ddz-heart-ink').count(), 1);
  assert.equal(await counter.locator('.ddz-counter-cell').count(), 15);
  assert.equal(await remaining(), 34);
  const kitty = counter.locator('.ddz-kitty-chip');
  assert.equal(await kitty.count(), 3);
  const firstKitty = await kitty.first().getAttribute('aria-label');

  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [568, 320],
    [932, 430],
    [1366, 768],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await checkTable();
    assert.ok(await counter.isVisible());
    assert.ok(
      await counter
        .locator('.ddz-counter-cell')
        .evaluateAll((cells) =>
          cells.every(
            (cell) =>
              cell.querySelector('span').offsetTop <
              cell.querySelector('b').offsetTop,
          ),
        ),
      '记牌器上排为牌名，下排为剩余张数',
    );
    assert.equal(await page.locator('.ddz-action-row button').count(), 4);
    for (const card of [cards.first(), cards.last()]) {
      // 叠牌时仅左侧露出，顺时针旋转后在屏幕上对应上沿。
      const position = width < height ? { x: 20, y: 6 } : { x: 6, y: 20 };
      await card.tap({ position });
      assert.equal(await card.getAttribute('aria-pressed'), 'true');
    }
    await tap('重选');
    if (width === 568) {
      // 只发送首尾两个位置。松手前检查跨过的牌，避免智能组牌影响结果。
      const from = await cards.nth(4).boundingBox();
      const to = await cards.first().boundingBox();
      await page.mouse.move(from.x + 6, from.y + 20);
      await page.mouse.down();
      await page.mouse.move(to.x + 6, to.y + 20);
      await page.waitForFunction(
        () =>
          document.querySelectorAll('.ddz-hand-fan .is-selected').length === 5,
      );
      await page.mouse.up();
      await tap('重选');
    }
  }
  await tap(/记牌器/);
  await counter.waitFor({ state: 'detached' });
  await tap('提示');
  assert.ok(
    await page.getByRole('button', { name: '出牌', exact: true }).isEnabled(),
  );
  await tap('重选');
  // 从手牌中打出一张底牌，重新打开记牌器后只淡化这一张。
  await cards
    .and(page.getByRole('button', { name: firstKitty, exact: true }))
    .tap({ position: { x: 20, y: 6 } });
  await tap('出牌');
  await cards.nth(19).waitFor({ state: 'detached' });
  await tap('记牌器');
  assert.equal(await counter.locator('.ddz-kitty-chip.is-played').count(), 1);
  assert.equal(
    await kitty.first().getAttribute('aria-label'),
    firstKitty + ' 已出',
  );
  await tap('打开房间功能菜单');
  await menu.getByRole('link', { name: /返回游戏大厅/ }).tap();
  await page
    .locator(
      'body:not(.tt-force-landscape):not(.tt-in-game) .tt-site:not([data-game="doudizhu"]) .tt-hall',
    )
    .waitFor();
}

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
    const registered = await fetch(base + '/games', {
      headers: { Cookie: cookie },
    });
    const names = await registered.json();
    assert.deepEqual(
      names.sort(),
      games.map(([name]) => name).sort(),
      'Only built-in games belong in the room registry',
    );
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
        ...(game === 'doudizhu' && process.env.TABLETOP_TEST_LAIZI
          ? { setupData: { laizi: true } }
          : {}),
        unlisted: true,
      });
      const seat = await post(`/games/${game}/${matchID}/join`, {
        playerID: '0',
        playerName: '目录验证',
      });
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: game === 'doudizhu',
        isMobile: game === 'doudizhu',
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
      if (game === 'splendor') {
        // Without the gateway a stale link must not create a second Avalon.
        const hall = await context.newPage();
        await hall.goto(base + '/#/room/avalon/legacy');
        await hall.getByText(/旧版阿瓦隆房间已停用/).waitFor();
        assert.equal(await hall.locator('.tt-game--avalon').count(), 0);
        await hall.route('**/access', async (route) => {
          const response = await route.fetch();
          await route.fulfill({
            response,
            headers: {
              ...response.headers(),
              'x-xcgame-avalon-path': '/avalon/',
            },
          });
        });
        await hall.route('**/avalon/', (route) =>
          route.fulfill({ body: 'Avalon' }),
        );
        await hall.goto(base + '/?gateway=1');
        await hall.locator('.tt-game--avalon').click({ timeout: 5000 });
        await hall.getByRole('button', { name: /进入「阿瓦隆」/ }).click();
        await hall.waitForURL(base + '/avalon/');
        await hall.close();
      }
      const page = await context.newPage();
      if (game === 'doudizhu') {
        // 旧设备的牌面偏好不应改变手牌和底牌。
        await page.addInitScript(() => {
          localStorage.setItem('doudizhu.skin', 'original');
        });
      }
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
      await page.getByLabel('打开房间功能菜单').click();
      const drawer = page.getByRole('dialog', { name: '房间功能菜单' });
      await drawer.getByRole('button', { name: '复制房间号' }).waitFor();
      if (game === 'doudizhu') {
        await drawer.getByText('生成回座密码').click();
        await page.getByText('生成我的回座密码').click();
        await page.locator('.tt-seat-recovery-code strong').waitFor();
        await page.getByLabel('关闭弹窗').click();
      } else {
        await drawer.getByLabel('关闭菜单').click();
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
      if (game === 'doudizhu') await checkDoudizhuLandscape(page);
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
