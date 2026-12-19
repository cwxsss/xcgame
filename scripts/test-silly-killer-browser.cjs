const assert = require('node:assert/strict');
const path = require('node:path');
const { once } = require('node:events');
const { io } = require('socket.io-client');

const sizes = [
  { width: 320, height: 680 },
  { width: 390, height: 844 },
  { width: 1280, height: 844 },
];
const click = (page, name) =>
  page.getByRole('button', { name, exact: true }).click();
const choose = (page, id) => page.locator(`.sk-seat[data-id="${id}"]`).click();
const close = (page) => click(page, '收起');

async function layout(page) {
  return page.locator('.sk-table').evaluate((table) => {
    const nodes = [
      table,
      ...table.querySelectorAll('.sk-case, .sk-seat, .sk-hint, .sk-actions'),
    ];
    const metrics = [window.scrollY, table.parentElement.scrollTop];
    for (const node of nodes) {
      const { top, height, right, bottom } = node.getBoundingClientRect();
      if (right > innerWidth + 1 || bottom > innerHeight + 1 || height < 1) {
        throw new Error('牌桌越界 ' + node.className);
      }
      metrics.push(top, height);
    }
    return metrics;
  });
}

async function checkSolo({ page, post, base, pageErrors }, viewport) {
  const { matchID } = await post('/games/silly-killer/create', {
    numPlayers: 5,
    unlisted: true,
  });
  const seat = await post(`/games/silly-killer/${matchID}/join`, {
    playerID: '0',
    playerName: '单人试玩',
  });
  const tab = await page.context().newPage();
  tab.on('pageerror', (e) => pageErrors.push(e.message));
  tab.setDefaultTimeout(12_000);
  await tab.setViewportSize(viewport);
  await tab.addInitScript(
    ({ matchID, credentials }) => {
      localStorage.setItem(
        'tabletop-seat:silly-killer:' + matchID,
        JSON.stringify({ playerID: '0', credentials }),
      );
    },
    { matchID, credentials: seat.playerCredentials },
  );
  const result = tab.getByRole('dialog', { name: '结算' });
  const capture = async (stage) => {
    if (process.env.TABLETOP_SCREEN_DIR)
      await tab.screenshot({
        path: path.join(
          process.env.TABLETOP_SCREEN_DIR,
          `killer-ai-${stage}-${viewport.width}.png`,
        ),
      });
  };
  let baseline;
  const check = async () => {
    const metrics = await layout(tab);
    assert.equal(metrics.length, baseline.length);
    metrics.forEach((n, i) => assert.ok(Math.abs(n - baseline[i]) <= 1));
  };
  try {
    await tab.goto(`${base}/#/room/silly-killer/${matchID}`);
    await click(tab, '申请为老板');
    if (viewport.width === 390) {
      await click(tab, '准备');
      await tab.getByRole('button', { name: '取消准备' }).waitFor();
    }
    await capture('lobby');
    await tab.getByRole('button', { name: /AI补齐开局/ }).click();
    await tab.locator('body.tt-in-game .sk-table').waitFor();
    baseline = await layout(tab);
    assert.equal(await tab.locator('.sk-seat').count(), 5);
    assert.equal(
      await tab
        .locator('.sk-seat')
        .filter({ hasText: /AI 玩家/ })
        .count(),
      4,
    );
    assert.equal(await tab.locator('.voice-panel').count(), 0);
    await click(tab, '查看我的身份');
    await tab.locator('.sk-options button').first().click();
    await click(tab, '确认暗号');
    await tab.getByRole('button', { name: '示意 AI 杀手' }).waitFor();
    await capture('boss');
    await click(tab, '示意 AI 杀手');
    await tab.getByText('指认老板', { exact: true }).waitFor();
    await capture('vote');
    await click(tab, '记录');
    await click(tab, '我的身份');
    assert.equal(await tab.locator('.sk-role').textContent(), '老板');
    await close(tab);
    await check();
    // A tie may lead to one additional ballot.
    for (let round = 0; round < 2; round++) {
      const candidate = tab.locator('.sk-seat:enabled').first();
      await candidate.click();
      await tab.getByRole('button', { name: /确认投给/ }).click();
      await result.or(tab.getByText('平票加投', { exact: true })).waitFor();
      if (await result.isVisible()) break;
    }
    await result.waitFor();
    await check();
    await click(tab, '再来一局');
    await tab.locator('.sk-apply').waitFor();
    assert.equal(
      await tab.locator('.mg-seat-name').filter({ hasText: /AI/ }).count(),
      4,
    );
    await click(tab, '申请为杀手');
    await click(tab, '准备');
    await tab.locator('body.tt-in-game .sk-table').waitFor();
    await check();
    await tab.reload();
    await click(tab, '查看我的身份');
    const clue = await tab.locator('.sk-task').textContent();
    await capture('killer');
    const target = Number(clue.match(/(\d+)\s*号/)?.[1]);
    assert.ok(target >= 2 && target <= 5, clue);
    await click(tab, '选择目标');
    await choose(tab, target - 1);
    await click(tab, `确认指向 ${target} 号`);
    await result.waitFor();
    await result.getByText(/命中出局/).waitFor();
    await check();
    console.log(
      viewport.width,
      '单人 AI 补齐、示意、投票、换身份再开、重连和结算通过',
    );
  } finally {
    await tab.close();
  }
}

// Exercise a full table through independent clients. No knowledge of the deal
// is needed beyond what each player sees when they look at their own card.
module.exports = async function checkParty({
  browser,
  page,
  post,
  matchID,
  base,
  cookie,
  seat,
  pageErrors,
}) {
  const players = [page];
  page.setDefaultTimeout(8000);
  await page.setViewportSize(sizes[0]);
  await page.getByRole('button', { name: /AI补齐开局/ }).waitFor();
  assert.equal(await page.locator('.voice-panel').count(), 0);
  const voice = io(base + '/tabletop-voice', {
    extraHeaders: { Cookie: cookie },
    transports: ['websocket'],
    reconnection: false,
    auth: {
      gameName: 'silly-killer',
      matchID,
      playerID: String(seat.playerID),
      credentials: seat.playerCredentials,
    },
  });
  try {
    const [error] = await once(voice, 'connect_error', {
      signal: AbortSignal.timeout(5000),
    });
    assert.match(error.message, /Voice disabled/);
  } finally {
    voice.disconnect();
  }
  const guests = await Promise.all(
    Array.from({ length: 9 }, async (_, i) => {
      const id = String(i + 1);
      const seat = await post(`/games/silly-killer/${matchID}/join`, {
        playerID: id,
        playerName: [
          '小溪',
          '晓风',
          '冰美式',
          '南瓜',
          '白日梦想家',
          '圈圈',
          '夜航',
          '来一碗小馄饨',
          '九月',
        ][i],
      });
      const context = await browser.newContext({
        viewport: sizes[(i + 1) % sizes.length],
        hasTouch: true,
      });
      await context.addCookies([
        {
          name: cookie.split('=')[0],
          value: cookie.slice(cookie.indexOf('=') + 1),
          url: base,
        },
      ]);
      await context.addInitScript(
        ({ key, seat }) => {
          localStorage.setItem(
            key,
            JSON.stringify({
              playerID: String(seat.playerID),
              credentials: seat.playerCredentials,
            }),
          );
        },
        { key: `tabletop-seat:silly-killer:${matchID}`, seat },
      );
      const tab = await context.newPage();
      tab.on('pageerror', (e) => pageErrors.push(e.message));
      tab.setDefaultTimeout(8000);
      await tab.goto(page.url());
      return tab;
    }),
  );
  players.push(...guests);
  const each = (fn) => Promise.all(players.map((p) => fn(p)));
  async function capture(stage) {
    if (!process.env.TABLETOP_SCREEN_DIR) return;
    await Promise.all(
      players.slice(0, 3).map((p, i) =>
        p.screenshot({
          path: path.join(
            process.env.TABLETOP_SCREEN_DIR,
            `killer-${stage}-${sizes[i].width}.png`,
          ),
        }),
      ),
    );
  }

  try {
    await page
      .getByRole('button', { name: /AI补齐开局/ })
      .waitFor({ state: 'hidden' });
    assert.equal(await guests[0].getByText(/AI补齐开局/).count(), 0);
    const start = page.getByRole('button', { name: '开始游戏' });
    await click(page, '申请为老板');
    await click(page, '申请为杀手');
    await capture('apply');
    await each((p) => click(p, '准备'));
    await page
      .locator('.sk-apply')
      .getByText(/全员已准备/)
      .waitFor();
    assert.ok(await start.isEnabled());
    await page.reload();
    await click(page, '取消准备');
    await page.locator('.sk-apply button').first().waitFor();
    assert.equal(
      await page.locator('.sk-apply [aria-pressed=true]').count(),
      2,
    );
    await click(page, '准备');
    await click(players[1], '取消准备');
    await click(players[1], '申请为杀手');
    await click(players[1], '准备');
    await page
      .locator('.sk-apply')
      .getByText(/全员已准备/)
      .waitFor();
    await click(page, '开始游戏');
    await each((p) => p.locator('body.tt-in-game .sk-table').waitFor());
    await each(async (p) =>
      assert.equal(await p.locator('.voice-panel').count(), 0),
    );
    const baseline = await each(layout);
    const check = async (stage) => {
      const current = await each(layout);
      for (const [i, metrics] of current.entries()) {
        assert.equal(metrics.length, baseline[i].length);
        metrics.forEach((n, j) =>
          assert.ok(
            Math.abs(n - baseline[i][j]) <= 1,
            `${stage} 座位${i + 1} 布局变化 ${j} ${baseline[i][j]} -> ${n}`,
          ),
        );
      }
    };
    console.log(
      '10 人就座',
      baseline.slice(0, 3).map((a) => a.slice(0, 4)),
    );
    await capture('start');
    await each((p) => click(p, '玩法'));
    const rules = await page
      .getByRole('dialog', { name: '玩法' })
      .textContent();
    assert.match(rules, /只用动作交流/);
    assert.doesNotMatch(rules, /喊出|讨论|聊天/);
    await check('玩法');
    await each(close);
    const roles = await each(async (p) => {
      assert.equal(await p.locator('.sk-role').count(), 0);
      await click(p, '查看我的身份');
      return p.locator('.sk-role').textContent();
    });
    assert.equal(roles.filter((r) => r === '好人').length, 8);
    const boss = roles.indexOf('老板');
    const killer = roles.indexOf('杀手');
    assert.equal(boss, 0);
    assert.equal(killer, 1);
    const k = players[killer];
    const b = players[boss];
    const options = b.locator('.sk-options button');
    const labels = await options.allTextContents();
    assert.equal(labels.length, 3);
    await k.getByText('老板正在选择暗号').waitFor();
    assert.equal(await k.getByText('选择目标').count(), 0);
    assert.equal(await k.locator('.sk-options').count(), 0);
    await check('选择前');
    await capture('options');
    await close(b);
    await b.reload();
    await click(b, '查看我的身份');
    assert.deepEqual(await options.allTextContents(), labels);
    const confirm = b.getByRole('button', { name: '确认暗号' });
    assert.ok(await confirm.isDisabled());
    await options.nth(0).click();
    await options.nth(1).click();
    await check('切换候选动作');
    await confirm.click();
    await k.getByText('选择目标').waitFor();
    const signals = await each((p) => p.locator('.sk-signal').textContent());
    assert.equal(signals[boss], labels[1].slice(1));
    assert.equal(signals[boss], signals[killer]);
    assert.equal(new Set(signals).size, players.length - 1);
    await capture('signal');
    await check('身份');
    await each(close);
    await b.reload();
    await b.locator('body.tt-in-game .sk-table').waitFor();
    assert.equal(await b.locator('.sk-role').count(), 0);
    await click(b, '查看我的身份');
    assert.equal(await b.locator('.sk-signal').textContent(), signals[boss]);
    assert.equal(await options.count(), 0);
    await b.evaluate(() => globalThis.dispatchEvent(new Event('blur')));
    await b.locator('.sk-modal').waitFor({ state: 'hidden' });
    const out = [];
    for (let turn = 0; turn <= 3; turn++) {
      await click(b, '查看我的身份');
      const target =
        Number.parseInt(await b.locator('.sk-target').textContent(), 10) - 1;
      assert.equal(roles[target], '好人');
      assert.ok(!out.includes(target));
      await close(b);
      await click(k, '查看我的身份');
      await click(k, '选择目标');
      const id = turn ? target : boss;
      await choose(k, id);
      await click(k, `确认指向 ${id + 1} 号`);
      if (turn) out.push(id);
      await each((p) =>
        p.locator('.sk-stats').getByText(`命中 ${turn} / 3`).waitFor(),
      );
      await each((p) =>
        p.locator('.sk-stats').getByText('失手 1 / 3').waitFor(),
      );
      await check('指向目标 ' + turn);
    }
    await capture('vote');
    const voters = players
      .map((_, i) => i)
      .filter((i) => i !== killer && !out.includes(i));
    const other = voters.find((id) => id !== boss);
    for (let round = 0; round < 2; round++) {
      let split = 0;
      await Promise.all(
        voters.map(async (i) => {
          const target =
            i === boss
              ? other
              : i === other || round || split++ < 2
                ? boss
                : other;
          const p = players[i];
          await choose(p, target);
          await click(p, `确认投给 ${target + 1} 号`);
        }),
      );
      await each((p) =>
        (round
          ? p.getByRole('dialog', { name: '结算' }).getByText('好人获胜')
          : p.getByText('平票加投', { exact: true })
        ).waitFor(),
      );
      await check(round ? '结算' : '平票');
    }
    await capture('result');
    await each(close);
    await each(async (p) =>
      assert.equal(await p.locator('.sk-seat small').count(), 10),
    );
    await check('全部亮牌');
    await each((p) => click(p, '查看结算'));
    await each((p) => click(p, '再来一局'));
    await each(async (p) => {
      await p.locator('.mg-lobby').waitFor();
      assert.equal(await p.locator('.sk-apply [aria-pressed=true]').count(), 0);
      await click(p, '准备');
    });
    await click(page, '开始游戏');
    const randomRoles = await each(async (p) => {
      await click(p, '查看我的身份');
      return p.locator('.sk-role').textContent();
    });
    assert.deepEqual(randomRoles.sort(), roles.sort());
    console.log(
      '禁用语音、老板三选一、杀手同步、重连、指向目标、平票加投、亮牌、结算、再来一局无人申请开局和三种视口固定牌桌通过',
    );
  } catch (error) {
    await capture('failure');
    const body = await page.locator('body').textContent();
    console.error('首屏', body.slice(0, 550), pageErrors);
    throw error;
  } finally {
    await Promise.all(guests.map((p) => p.context().close()));
  }
  for (const viewport of sizes)
    await checkSolo({ page, post, base, pageErrors }, viewport);
};
