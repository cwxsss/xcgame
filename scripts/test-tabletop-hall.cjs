const assert = require('node:assert/strict');
const path = require('node:path');

module.exports = async function checkHall({ context, base, matchID }) {
  await measureColdLobby(context, base);
  await checkCatalogCreation(context, base);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const snap = async (name) => {
    if (process.env.TABLETOP_SCREEN_DIR)
      await page.screenshot({
        path: path.join(process.env.TABLETOP_SCREEN_DIR, name + '.png'),
      });
  };
  const btn = (name) => page.getByRole('button', { name });
  try {
    for (const width of [1280, 921, 920, 919, 390, 320]) {
      const height = width === 320 ? 680 : 844;
      await page.setViewportSize({ width, height });
      await page.goto(base + '/?view=' + width);
      await page.locator('.tt-game--gomoku').waitFor();
      const bounds = await page.locator('.tt-modern-quick-join').boundingBox();
      assert.ok(bounds.y + bounds.height <= height);
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
      await snap('hall-' + width);
      await page.getByRole('searchbox').fill('斗地主');
      assert.equal(await page.locator('.tt-game').count(), 1);
      if (width <= 920) await page.locator('.tt-game--doudizhu').click();
      await page.locator('.tt-dock-head h2').getByText('斗地主').waitFor();
      await page.waitForTimeout(240);
      await snap('setup-' + width);
      if (width <= 920) await page.keyboard.press('Escape');
      await page.getByRole('searchbox').fill('无此游戏XYZ');
      await page.locator('#create-room').waitFor({ state: 'detached' });
    }
    await page.locator('#hall-quick-code').fill('1234');
    await page.locator('.tt-modern-quick-join button').click();
    await page.getByText(/这是 4 位回座码/).waitFor();
    await page.locator('#hall-quick-code').fill(matchID);
    const joinStart = Date.now();
    await page.locator('.tt-modern-quick-join button').click();
    await page.locator('.splendor-mobile-lobby').waitFor();
    console.log('Local join to waiting room (ms)', Date.now() - joinStart);
    await page.goto(base + '/?create=1');
    const star = btn('收藏五子棋');
    await star.click();
    await page.reload();
    await btn('取消收藏五子棋').waitFor();
    await btn(/只看收藏/).click();
    assert.equal(await page.locator('.tt-game').count(), 1);
    await page.locator('.tt-game--gomoku').click();
    await page.locator('#hall-difficulty').selectOption('hard');
    await btn('保存为默认').click();
    await page.reload();
    await page.locator('.tt-game--gomoku').click();
    assert.equal(await page.locator('#hall-difficulty').inputValue(), 'hard');
    await page
      .locator('#create-room input[autocomplete=nickname]')
      .fill('验证房主');
    const created = [];
    await page.route('**/games/gomoku/create-seat', async (route) => {
      const res = await route.fetch();
      assert.ok(res.ok());
      const data = await res.json();
      created.push(data.matchID);
      if (created.length === 1)
        return route.fulfill({ status: 503, body: 'lost' });
      return route.fulfill({ response: res });
    });
    await btn(/立即创建/).click();
    await btn('重试').click();
    await page.locator('.mg-lobby').waitFor();
    assert.equal(created.length, 2);
    assert.equal(created[0], created[1]);
    await snap('waiting');
    await btn('名单').click();
    await page
      .getByRole('dialog', { name: '座位名单' })
      .getByText('验证房主')
      .waitFor();
    await btn('关闭名单').click();
    await page.locator('.tt-wait-invite').click();
    const qr = page.locator('.invite-code img');
    await qr.waitFor();
    assert.ok(await qr.evaluate((el) => el.naturalWidth > 100));
    const link = await page.locator('.invite-code a').getAttribute('href');
    assert.equal(link, base + '/#/room/gomoku/' + created[0]);
    if (process.env.JSQR_MODULE_DIR) {
      const jsQR = require(process.env.JSQR_MODULE_DIR);
      const data = await qr.evaluate((img) => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        return {
          pixels: [...ctx.getImageData(0, 0, canvas.width, canvas.height).data],
          size: canvas.width,
        };
      });
      assert.equal(
        jsQR(Uint8ClampedArray.from(data.pixels), data.size, data.size)?.data,
        link,
      );
      console.log('二维码解码与邀请地址一致');
    }
    await snap('invite');
    await page.keyboard.press('Escape');
    await page.goto(base + '/?again=1');
    await btn(/继续进入/)
      .first()
      .click();
    await page.locator('.mg-lobby').waitFor();
    await btn(/AI补齐开局/).click();
    await btn(/我先行/).click();
    await page.locator('[aria-label="8行8列空位"]').click();
    await page.locator('[aria-label="8行8列黑子"]').waitFor();
    await page.waitForTimeout(800);
    await btn('认输').click();
    await btn(/再来一局/)
      .first()
      .waitFor();
    await page.goto(base + '/?history=1');
    await btn(/我的战绩/).click();
    await page.locator('.jr-row').filter({ hasText: '五子棋' }).first().click();
    await page.getByText(/五子棋 · 落败/).waitFor();
    await page.locator('.jr-grid').waitFor();
    await btn(/收藏本场/).click();
    await btn('下一步').click();
    await btn('下一步').click();
    await btn('下一步').click();
    assert.equal(await page.locator('.jr-grid i').count(), 225);
    assert.ok((await page.locator('.jr-grid [data-stone="B"]').count()) > 0);
    await btn('标记精彩时刻').click();
    await btn('上一步').click();
    await btn('第 4 步').click();
    await btn('取消标记').waitFor();
    await page
      .locator('.jr-replay')
      .evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await snap('history');
    await btn('关闭战绩').click();
    await page.locator('#hall-quick-code').fill(link);
    await page.locator('.tt-modern-quick-join button').click();
    await btn(/再来一局/)
      .first()
      .waitFor();
    await checkTransfer(context, base, errors, snap, page);
    assert.deepEqual(errors, []);
    console.log('大厅、重试、房号、邀请、预设、续玩、战绩与回放通过');
  } catch (error) {
    await snap('hall-error');
    const body = await page.locator('body').textContent();
    console.error(errors, body.slice(-550));
    throw error;
  } finally {
    await page.close();
  }
};

// Exercise the same create-seat path used by players. The room tests also
// cover direct links, but create those rooms through a different API.
async function checkCatalogCreation(context, base) {
  const browser = context.browser();
  const isolated = await browser.newContext();
  try {
    await isolated.addCookies(await context.cookies(base));
    const page = await isolated.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.setDefaultTimeout(10_000);
    await page.goto(base);
    await page.locator('.tt-game--splendor').waitFor();
    const games = await page
      .locator('.tt-game')
      .evaluateAll((cards) =>
        cards.map((card) => card.className.match(/tt-game--([\w-]+)/)[1]),
      );
    assert.equal(new Set(games).size, 18);
    for (const [index, game] of games.entries()) {
      const width = [320, 390, 1280][index % 3];
      await page.setViewportSize({ width, height: width === 320 ? 680 : 844 });
      await page.goto(base + '/?create=' + game);
      await page.locator('.tt-game--' + game).click();
      const form = page.locator('#create-room');
      await form.locator('input[autocomplete=nickname]').fill('开房检查');
      for (const select of await form.locator('select').all()) {
        await select.selectOption({
          index: (await select.locator('option').count()) - 1,
        });
      }
      if (['doudizhu', 'paodekuai'].includes(game)) {
        if (game === 'doudizhu') await form.getByLabel('癞子').check();
        await form.locator('#hall-counter-enabled').selectOption('false');
        await form.locator('#hall-counter-uses').fill('7');
      }
      const created = page.waitForResponse(
        (res) =>
          res.url() === base + '/games/' + game + '/create-seat' &&
          res.request().method() === 'POST',
      );
      await form.locator('button[type=submit]').first().click();
      const response = await created;
      assert.equal(response.status(), 200, game);
      if (['doudizhu', 'paodekuai'].includes(game)) {
        const payload = JSON.parse(response.request().postData());
        assert.equal(payload.setupData.counterEnabled, false);
        assert.equal(payload.setupData.counterUses, 7);
      }
      const { matchID } = await response.json();
      await page.waitForURL(
        (url) => url.hash === '#/room/' + game + '/' + matchID,
      );
      await page.locator('.mg-lobby, .splendor-mobile-lobby').first().waitFor();
      if (['doudizhu', 'paodekuai'].includes(game)) {
        const counter = page.locator('.cr-config');
        assert.equal(await counter.getByLabel('记牌器').inputValue(), 'false');
        assert.equal(
          await counter.getByLabel('每人每局记牌次数').inputValue(),
          '7',
        );
        assert.equal(await counter.getByLabel('记牌器').isDisabled(), false);
        await counter.getByLabel('记牌器').selectOption('false');
        await counter.getByLabel('每人每局记牌次数').fill('3');
        await page.waitForFunction(
          () =>
            document.querySelector('[aria-label="记牌器"]')?.value ===
              'false' &&
            document.querySelector('[aria-label="每人每局记牌次数"]')?.value ===
              '3',
        );
      }
      const menu = page.getByRole('button', { name: '打开房间功能菜单' });
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({
          width,
          height: width === 320 ? 680 : 844,
        });
        await menu.click({ trial: true });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        assert.ok(overflow <= 1, game + ' ' + width + ' overflow: ' + overflow);
        const clipped = await page.evaluate(() => {
          const code = document.querySelector('.tt-waiting-tools code');
          // 横屏房间在竖屏设备上旋转，使用变换前的高度判断是否折行。
          const lines =
            code.offsetHeight /
            Number.parseFloat(getComputedStyle(code).fontSize);
          if (lines > 1.9 || code.scrollWidth > code.clientWidth + 1)
            return '房号折行或截断';
          const tools = [
            ...document.querySelectorAll(
              '.tt-floating-menu-btn, .voice-launcher',
            ),
          ];
          const fields = document.querySelectorAll(
            '.mg-seat-item, .mg-lobby-card select, .mg-lobby-actions button',
          );
          for (const tool of tools) {
            const a = tool.getBoundingClientRect();
            for (const field of fields) {
              const b = field.getBoundingClientRect();
              const clip = field
                .closest('.bgio-client')
                .getBoundingClientRect();
              if (
                Math.min(a.right, b.right, clip.right) >
                  Math.max(a.left, b.left, clip.left) + 1 &&
                Math.min(a.bottom, b.bottom, clip.bottom) >
                  Math.max(a.top, b.top, clip.top) + 1
              )
                return (
                  tool.className +
                  ' 遮挡 ' +
                  field.tagName +
                  ' ' +
                  field.className
                );
            }
          }
        });
        assert.ok(!clipped, game + ' ' + width + ' ' + clipped);
        if (process.env.TABLETOP_SCREEN_DIR) {
          await page.screenshot({
            path: path.join(
              process.env.TABLETOP_SCREEN_DIR,
              game + '-waiting-' + width + '.png',
            ),
          });
        }
        await page
          .getByRole('button', { name: /AI补齐开局/ })
          .first()
          .click({ trial: true });
      }
      assert.deepEqual(errors, [], game);
    }
    console.log('大厅逐款建房、最大人数和非默认选项通过', games.length);
  } finally {
    await isolated.close();
  }
}

async function checkTransfer(context, base, errors, snap, host) {
  const other = await context
    .browser()
    .newContext({ viewport: { width: 390, height: 844 } });
  await other.addCookies(await context.cookies(base));
  const guest = await other.newPage();
  guest.setDefaultTimeout(8500);
  guest.on('pageerror', (e) => errors.push(e.message));
  const button = (page, name) => page.getByRole('button', { name });
  try {
    await host.goto(base + '/?transfer=1');
    await host.locator('.tt-game--gomoku').click();
    await button(host, /立即创建/).click();
    await host.locator('.mg-lobby').waitFor();
    const link = host.url();
    await guest.goto(link);
    await guest.getByPlaceholder('请输入昵称').fill('新房主');
    await button(guest, '加入房间').click();
    await guest.locator('.mg-lobby').waitFor();
    await button(host, '打开房间功能菜单').click();
    await host.locator('.tt-manage-seat summary').click();
    await button(host, /号 · 新房主/).click();
    await snap('host-transfer');
    await button(host, /确认转让给 新房主/).click();
    await button(guest, '开始游戏').waitFor();
    await button(host, '开始游戏').waitFor({ state: 'detached' });
    await button(host, /^准备$/).click();
    await button(guest, /^准备$/).click();
    await button(guest, '开始游戏').click();
    await button(host, /对方先行/).click();
    await button(guest, /我先行/).click();
    await guest.locator('[aria-label="8行8列空位"]').waitFor();
    const geometry = () =>
      host.evaluate(() => [
        window.scrollY,
        ...['.gm-arena', '.gomoku-board', '.gm-footer-slot'].flatMap((s) => {
          const { top, height } = document
            .querySelector(s)
            .getBoundingClientRect();
          return [top, height];
        }),
      ]);
    for (const width of [320, 390, 1280]) {
      await host.setViewportSize({ width, height: width === 320 ? 680 : 844 });
      await host.waitForTimeout(240);
      const before = await geometry();
      await button(host, '打开房间功能菜单').click();
      await host.getByRole('dialog').waitFor();
      const opened = await geometry();
      await host.keyboard.press('Escape');
      await host.getByRole('dialog').waitFor({ state: 'hidden' });
      const after = await geometry();
      assert.ok(
        [opened, after].every((row) =>
          row.every((v, i) => Math.abs(v - before[i]) <= 1),
        ),
        JSON.stringify({ width, before, opened, after }),
      );
    }
    await host.goto(base + '/?disconnected=1');
    await guest.waitForFunction(async () => {
      const response = await fetch(
        '/games/gomoku/' + location.hash.split('/').pop(),
      );
      const room = await response.json();
      return !room.players[1].isConnected;
    });
    await button(guest, '打开房间功能菜单').click();
    await guest.locator('.tt-manage-seat summary').click();
    await button(guest, /号 · 验证房主/).click();
    await button(guest, /确认托管 验证房主/).click();
    await guest.getByText(/已为 .* 开启托管/).waitFor();
    await host.goto(link);
    await button(host, '取消托管').click();
    await button(host, '取消托管').waitFor({ state: 'detached' });
    console.log('双端房主转让、断线托管与回座取消通过');
  } catch (error) {
    const guestBody = await guest.locator('body').textContent();
    console.error('转让测试', guestBody.slice(-300));
    throw error;
  } finally {
    await other.close();
  }
}

async function measureColdLobby(context, base) {
  const cold = await context
    .browser()
    .newContext({ viewport: { width: 390, height: 844 } });
  try {
    await cold.addCookies(await context.cookies(base));
    const tab = await cold.newPage();
    await tab.goto(base);
    const join = tab.locator('.tt-modern-quick-join button');
    await join.click({ trial: true, timeout: 8000 });
    const sample = await tab.evaluate(() => {
      const entries = performance.getEntriesByType('resource');
      const scripts = entries.filter((r) =>
        new URL(r.name).pathname.endsWith('.js'),
      );
      return {
        joinReadyMs: Math.round(performance.now()),
        jsBytes: scripts.reduce((sum, r) => sum + r.encodedBodySize, 0),
        scripts: scripts.map((r) => new URL(r.name).pathname),
        transferBytes: [
          ...entries,
          ...performance.getEntriesByType('navigation'),
        ].reduce((sum, r) => sum + r.transferSize, 0),
      };
    });
    assert.ok(
      !sample.scripts.some((path) =>
        /\/(Room|game-clients|\w+Board)\./.test(path),
      ),
    );
    console.log('Cold lobby', JSON.stringify(sample));
  } finally {
    await cold.close();
  }
}
