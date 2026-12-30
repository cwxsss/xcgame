const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtempSync, readdirSync, rmSync } = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const playwright = require(process.env.PLAYWRIGHT_MODULE_DIR || 'playwright');
const { resizeTable } = require('./tabletop-viewport.cjs');
const repo = path.resolve(__dirname, '..');

const games = [
  ['splendor', 2, '.splendor-mobile-lobby'],
  ['gomoku', 2, '.mg-lobby'],
  ['xiangqi', 2, '.mg-lobby'],
  ['codenames', 4, '.mg-lobby'],
  ['silly-killer', 10, '.mg-lobby'],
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

async function checkFullscreen(page) {
  const enter = page.getByRole('button', { name: '进入全屏' });
  await enter.click({ timeout: 5000 });
  await page.waitForFunction(
    () => document.fullscreenElement === document.documentElement,
  );
  await page.getByRole('button', { name: '退出全屏' }).click();
  await enter.waitFor();
  assert.ok(await page.evaluate(() => !document.fullscreenElement));
}

async function waitForFullscreen(page, expected) {
  await page.waitForFunction(
    (full) =>
      (document.fullscreenElement === document.documentElement) === full,
    expected,
    { timeout: 5000 },
  );
}

async function checkMatchFullscreen(
  host,
  browser,
  base,
  post,
  cookie,
  matchID,
) {
  const seat = await post('/games/gomoku/' + matchID + '/join', {
    playerID: '1',
    playerName: '全屏客席',
  });
  const guest = await browser.newPage({
    viewport: { width: 320, height: 680 },
    hasTouch: true,
  });
  try {
    await guest.context().addCookies([
      {
        name: cookie.split('=')[0],
        value: cookie.slice(cookie.indexOf('=') + 1),
        url: base,
      },
    ]);
    await guest.addInitScript(installTestMic);
    await guest.addInitScript(
      ({ matchID, credentials }) => {
        localStorage.setItem(
          'tabletop-seat:gomoku:' + matchID,
          JSON.stringify({ playerID: '1', credentials }),
        );
        const request = Element.prototype.requestFullscreen;
        Element.prototype.requestFullscreen = function (...args) {
          if (!globalThis.allowFullscreen)
            return Promise.reject(new Error('全屏请求被拦截'));
          return request.apply(this, args);
        };
      },
      { matchID, credentials: seat.playerCredentials },
    );
    await guest.goto(host.url());
    for (const page of [guest, host]) {
      await page.getByRole('button', { name: '准备', exact: true }).click();
      await page.getByText('取消准备', { exact: true }).waitFor();
      await waitForFullscreen(page, false);
    }
    await host.getByText('开始游戏', { exact: true }).click();
    await waitForFullscreen(host, true);
    await guest.locator('.gm-opening').waitFor();
    await guest.evaluate(() => {
      globalThis.allowFullscreen = true;
    });
    await guest.locator('.gm-dice-choice').tap();
    await waitForFullscreen(guest, true);
    await host.getByRole('button', { name: '退出全屏' }).click();
    await waitForFullscreen(host, false);
    await host.locator('.gm-dice-choice').click();
    await host.locator('.gomoku-grid').waitFor();
    assert.equal(
      await host.evaluate(() => !!document.fullscreenElement),
      false,
    );
    await host.getByRole('button', { name: '进入全屏' }).click();
    await waitForFullscreen(host, true);
    await host.getByText('认输', { exact: true }).click();
    for (const page of [host, guest]) {
      await page.locator('.mg-result-banner').waitFor();
      await waitForFullscreen(page, true);
    }
    await guest.getByText('再来一局', { exact: true }).click();
    await guest.locator('.mg-lobby').waitFor();
    await waitForFullscreen(guest, false);
    await host.evaluate(() => {
      location.hash = '#/';
    });
    await waitForFullscreen(host, false);
    console.log('双端开局、首次点击补全屏、手动退出、结算和返回房间/大厅通过');
  } finally {
    await guest.close();
  }
}

async function checkDoudizhuLandscape(page) {
  page.setDefaultTimeout(10_000);
  const tap = (name) => page.getByRole('button', { name }).tap();
  const cards = page.locator('.ddz-hand-fan .ddz-card');
  // 只点叠牌露出的一边，竖屏旋转后左边对应屏幕上沿。
  const viewport = () =>
    page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const tapCard = async (card) => {
    const { width, height } = await viewport();
    return card.tap({
      position: width < height ? { x: 20, y: 6 } : { x: 6, y: 20 },
    });
  };
  const deselectCards = async () => {
    const selected = cards.and(page.locator('[aria-pressed="true"]'));
    for (let n = await selected.count(); n > 0; n--) {
      await tapCard(selected.first());
    }
    assert.equal(await selected.count(), 0);
  };
  const counter = page.locator('.mg-status-bar .ddz-counter-bar');
  const remaining = () =>
    counter
      .locator('.ddz-counter-cell b')
      .evaluateAll((counts) =>
        counts.reduce((total, b) => total + Number(b.textContent), 0),
      );
  const menu = page.getByRole('dialog', { name: '房间功能菜单' });
  const checkLandscape = async () => {
    const { width, height } = await viewport();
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
  const wild = Boolean(process.env.TABLETOP_TEST_LAIZI);
  const checkTable = async () => {
    await checkLandscape();
    const roundInfo = page.locator('.ddz-round-info');
    assert.equal(await roundInfo.locator('.mg-pill').count(), wild ? 2 : 1);
    if (wild) assert.match(await roundInfo.textContent(), /癞子 10/);
    assert.match(
      await roundInfo.locator('.is-gold').textContent(),
      /^总倍数\s*×\d+/,
    );
    assert.equal(await page.locator('.ddz-remaining-hand').count(), 0);
    const seated = await page.locator('.ddz-scenery').evaluate((scene) => {
      const left = scene.querySelector('.is-left');
      const right = scene.querySelector('.is-right');
      const self = scene.querySelector('.is-self');
      return (
        left.offsetLeft < scene.clientWidth / 2 &&
        right.offsetLeft > scene.clientWidth / 2 &&
        self.offsetLeft < left.offsetLeft &&
        self.offsetTop > left.offsetTop &&
        self.offsetTop > right.offsetTop &&
        [left, right, self].every((el) => el.offsetHeight > 0)
      );
    });
    assert.ok(seated, '两位对手分坐桌后两侧，自己在左前方');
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
          '.ddz-card-back-badge, .ddz-my-bar, .ddz-counter-cell, ' +
          '.ddz-kitty-box, .ddz-kitty-chip, ' +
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
    assert.deepEqual(clipped, [], JSON.stringify(await viewport()));
  };

  const panel = page.locator('.ddz-theme-panel');
  const chooseTheme = async (id) => {
    await tap('牌桌装扮');
    await panel.waitFor();
    assert.equal(await panel.locator('button[data-choice]').count(), 3);
    const choice =
      id === 'gilded'
        ? panel.getByRole('button', { name: '恢复原版' })
        : panel.locator(`button[data-choice="${id}"]`);
    await choice.tap();
    await panel.waitFor({ state: 'hidden' });
    assert.equal(
      await page.evaluate(() => localStorage.getItem('doudizhu.theme')),
      id,
    );
  };
  const checkTheme = async (id, handSize) => {
    const arena = page.locator(`.ddz-arena[data-theme="${id}"]`);
    await arena.waitFor();
    const base = `/images/doudizhu/themes/${id}/`;
    assert.deepEqual(
      await arena
        .locator('.ddz-scenery img')
        .evaluateAll((images) =>
          images.map((img) => new URL(img.src).pathname),
        ),
      [base + 'scene.png', base + 'table.png'],
    );
    assert.equal(
      await cards.locator('.ddz-theme-card:has(img)').count(),
      handSize,
    );
    const kitty =
      handSize === 17
        ? '.ddz-kitty-back img'
        : '.ddz-kitty-chip .ddz-theme-card:has(img)';
    assert.equal(await arena.locator(kitty).count(), 3);
    await arena
      .locator('.ddz-scenery img, .ddz-theme-card img, .ddz-kitty-back img')
      .evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
  };
  await page.locator('body.tt-force-landscape .mg-lobby').waitFor();
  await checkLandscape();
  const scene = page.locator('.ddz-scenery.is-lobby img');
  assert.match(await scene.getAttribute('src'), /forest\/scene\.png$/);
  await chooseTheme('dragon');
  await tap('牌桌装扮');
  await tap('动物头像');
  await tap('关闭装扮');
  await page.reload();
  await page.locator('body.tt-force-landscape .mg-lobby').waitFor();
  assert.match(await scene.getAttribute('src'), /dragon\/scene\.png$/);
  await chooseTheme('forest');
  // 通过浏览器解码配乐和两套报牌，避免把回退的 HTML 页面当作音频。
  const voices = ['male', 'female'].flatMap((voice) => {
    const dir = path.join(
      repo,
      'examples/react-web/src/tabletop/games/doudizhu/assets/audio/default',
      voice,
    );
    return readdirSync(dir).map(
      (file) => `/audio/poker/default/${voice}/${file}`,
    );
  });
  const tracks = ['welcome', 'normal', 'exciting', 'win', 'lose'].map(
    (section) => '/audio/poker/classic/' + section + '.mp3',
  );
  await page.evaluate(
    async (urls) => {
      const audio = new OfflineAudioContext(1, 1, 44_100);
      for (const url of urls) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(url);
        const clip = await audio.decodeAudioData(await response.arrayBuffer());
        if (clip.duration <= 0) throw new Error(url);
      }
    },
    [...tracks, ...voices],
  );
  const music = page.getByRole('button', { name: '背景音乐', exact: true });
  await music.tap();
  const choices = page.locator('.ddz-track');
  assert.equal(await choices.count(), 2);
  assert.match(await choices.first().textContent(), /欢乐经典/);
  assert.match(await choices.last().textContent(), /原有配乐/);
  assert.equal(await music.getAttribute('data-section'), 'welcome');
  await tap(/默认语音包/);
  const preview = page.getByRole('region', { name: '默认语音包' });
  await preview.getByLabel('语音分类').selectOption('快捷聊天');
  const samples = preview.locator('.ddz-voice-list button');
  assert.equal(await samples.count(), 68);
  await tap('女声');
  assert.equal(await samples.count(), 83);
  const request = page.waitForResponse((res) =>
    res.url().endsWith('/audio/poker/default/female/chat-0.ogg'),
  );
  await samples.first().tap();
  const response = await request;
  assert.ok(response.ok());
  await tap('返回音乐设置');
  await tap('关闭音乐设置');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await tap(/AI补齐开局/);
  await page.locator('body.tt-force-landscape .ddz-arena').waitFor();
  await page.waitForFunction(() => {
    const hand = document.querySelectorAll('.ddz-hand-fan .ddz-card');
    return (
      hand.length === 17 &&
      getComputedStyle(hand[0]).opacity === '1' &&
      getComputedStyle(hand[16]).opacity === '0'
    );
  });
  const uniformDeal = await cards.evaluateAll((hand) =>
    hand.every((card, index) => {
      const effect = card.getAnimations()[0]?.effect;
      if (!effect) return false;
      const { delay, duration, easing } = effect.getTiming();
      const [start, arrival] = effect.getKeyframes();
      return (
        easing === 'linear' &&
        delay === index * 180 &&
        delay + duration === hand.length * 180 &&
        start.opacity === '0' &&
        arrival.opacity === '1' &&
        Math.abs(arrival.computedOffset * duration - 180) < 0.01
      );
    }),
  );
  assert.ok(uniformDeal, '每张新牌用完整一拍匀速出现，17 张牌依次发完');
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
    await menu.getByRole('button', { name: /[横竖][屏版]/ }).count(),
    0,
  );
  await tap('关闭菜单');
  if (wild) assert.ok((await cards.and(page.locator('.is-wild')).count()) > 0);
  await checkTheme('forest', 17);
  assert.equal(await page.locator('.ddz-portrait .ddz-animal').count(), 3);
  assert.equal(await cards.locator('svg.ddz-corner').count(), 17);
  await tap('牌桌装扮');
  await tap('人物立绘');
  await tap('关闭装扮');
  assert.equal(await page.locator('.ddz-portrait .ddz-animal').count(), 0);
  await checkTable();
  await page.locator('.ddz-avatar-card').first().tap();
  await page.getByRole('region', { name: '牌桌互动' }).waitFor();
  await page.locator('.ddz-quick-chat summary').tap();
  await tap('大家好，很高兴见到各位');
  const bubble = page.locator('.ddz-chat-bubble');
  await bubble.waitFor();
  assert.match(await bubble.textContent(), /大家好，很高兴见到各位/);
  assert.equal(await cards.count(), 17);
  const geometry = () =>
    page.evaluate(() => {
      const parts = document.querySelectorAll(
        '.ddz-arena, .ddz-felt-table, .ddz-avatar-card, .ddz-hand-fan, .ddz-my-bar',
      );
      return [
        window.scrollY,
        ...[...parts].flatMap((el) => {
          const { top, height } = el.getBoundingClientRect();
          return [top, height];
        }),
      ];
    });
  const baseline = await geometry();
  const checkPositions = async () => {
    const current = await geometry();
    assert.equal(current.length, baseline.length);
    assert.ok(
      current.every((n, i) => Math.abs(n - baseline[i]) <= 1),
      '叫抢、加倍和出牌时牌桌、座位和手牌区位置稳定',
    );
  };
  await tap('记牌器');
  await checkPositions();
  assert.equal(await counter.locator('.ddz-kitty-back img').count(), 3);
  assert.equal(await remaining(), 37);
  const decisions = page.locator('.ddz-decisions');
  const decisionOrder = () =>
    decisions.evaluate((row) =>
      Array.from(row.children, (el) =>
        el.getAttribute('role') === 'timer' ? '闹钟' : el.textContent,
      ),
    );
  assert.deepEqual(await decisionOrder(), ['叫地主', '闹钟', '不叫']);
  const clock = page.getByRole('timer');
  assert.ok(await clock.isVisible());
  const submitted = await page
    .getByRole('button', { name: '叫地主' })
    .evaluate(async (button) => {
      const send = WebSocket.prototype.send;
      let sent = 0;
      WebSocket.prototype.send = function (data) {
        if (typeof data === 'string' && data.includes('bidLandlord')) {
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
  assert.deepEqual(submitted, [1, '叫抢地主 · 提交中…']);
  await page.getByRole('button', { name: '抢地主', exact: true }).waitFor();
  assert.deepEqual(await decisionOrder(), ['抢地主', '闹钟', '不抢']);
  const bids = await page
    .locator('.ddz-side-desk .is-decision')
    .allTextContents();
  assert.deepEqual(bids.sort(), ['不抢', '抢地主']);
  assert.equal(await page.locator('.ddz-my-desk .is-decision').count(), 0);
  assert.equal(await counter.locator('.ddz-kitty-back img').count(), 3);
  await checkPositions();
  await tap('抢地主');
  await page.getByRole('button', { name: '不加倍', exact: true }).waitFor();
  assert.equal(
    await page.locator('.ddz-my-bar .is-dizhu').textContent(),
    '地主',
  );
  assert.deepEqual(
    await page.locator('.ddz-avatar-card .is-farmer').allTextContents(),
    ['农民', '农民'],
  );
  assert.deepEqual(await decisionOrder(), [
    '加倍×2',
    '超级加倍×4',
    '闹钟',
    '不加倍',
  ]);
  await checkPositions();
  await checkTable();
  await tap('不加倍');
  await page.getByRole('button', { name: '提示' }).waitFor();
  assert.deepEqual(await decisionOrder(), ['提示', '闹钟', '出牌']);
  assert.ok(await clock.isVisible());
  await checkPositions();
  assert.equal(await music.getAttribute('data-section'), 'normal');
  assert.equal(await cards.count(), 20);
  for (const id of ['dragon', 'angel']) {
    await chooseTheme(id);
    await checkTheme(id, 20);
  }
  await chooseTheme('gilded');
  assert.equal(await page.locator('.ddz-scenery img').count(), 0);
  assert.equal(await cards.locator('.ddz-gilded').count(), 20);
  assert.equal(await page.locator('.ddz-kitty-chip .ddz-gilded').count(), 3);
  assert.equal(await page.locator('#ddz-heart-ink').count(), 1);
  await chooseTheme('forest');
  await checkTheme('forest', 20);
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
    await resizeTable(page, width, height, true);
    await checkTable();
    assert.ok(await counter.isVisible());
    assert.ok(
      await counter.evaluate((bar) => {
        const firstTool = document.querySelector('.ddz-table-tools > button');
        return bar.offsetLeft + bar.offsetWidth <= firstTool.offsetLeft;
      }),
      '工具按钮不遮挡记牌器和底牌',
    );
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
    assert.equal(
      await page.locator('.ddz-play-actions .ddz-choice').count(),
      2,
    );
    for (const card of [cards.first(), cards.last()]) {
      await tapCard(card);
      assert.equal(await card.getAttribute('aria-pressed'), 'true');
    }
    await deselectCards();
    if (width === 568) {
      await page.locator('.ddz-avatar-card').first().tap();
      await page.locator('.ddz-quick-chat summary').tap();
      const list = page.locator('.ddz-quick-chat .ddz-voice-list');
      assert.ok(
        await list.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const hit = document.elementFromPoint(
            box.x + box.width / 2,
            box.bottom - 8,
          );
          return el.contains(hit);
        }),
        '小屏聊天列表底部不被手牌挡住',
      );
      await tap('关闭互动');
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
      await deselectCards();
    }
  }
  await tap(/记牌器/);
  await counter.waitFor({ state: 'detached' });
  await tap('提示');
  assert.ok(
    await page.getByRole('button', { name: '出牌', exact: true }).isEnabled(),
  );
  await deselectCards();
  assert.ok(
    await page.getByRole('button', { name: '出牌', exact: true }).isDisabled(),
  );
  // 从手牌中打出一张底牌，重新打开记牌器后只淡化这一张。
  await tapCard(
    cards.and(page.getByRole('button', { name: firstKitty, exact: true })),
  );
  await tap('出牌');
  await cards.nth(19).waitFor({ state: 'detached' });
  await tap('记牌器');
  assert.equal(await counter.locator('.ddz-kitty-chip.is-played').count(), 1);
  assert.equal(
    await kitty.first().getAttribute('aria-label'),
    firstKitty + ' 已出',
  );
  // 两家行动后，本家上一手从桌面消失，记牌器仍保留出牌记录。
  await page.locator('.ddz-arena.is-my-turn').waitFor();
  assert.deepEqual(await decisionOrder(), ['不出', '闹钟', '提示', '出牌']);
  assert.equal(await page.locator('.ddz-my-desk .ddz-card').count(), 0);
  assert.equal(await cards.count(), 19);
  assert.equal(await counter.locator('.ddz-kitty-chip.is-played').count(), 1);
  await tap('打开房间功能菜单');
  await menu.getByRole('link', { name: /返回游戏大厅/ }).tap();
  await page
    .locator(
      'body:not(.tt-force-landscape):not(.tt-in-game) .tt-site:not([data-game="doudizhu"]) .tt-hall',
    )
    .waitFor();
}

function installTestMic() {
  globalThis.testTracks = [];
  navigator.mediaDevices.getUserMedia = async () => {
    const audio = new AudioContext();
    const source = audio.createMediaStreamDestination();
    const tone = audio.createOscillator();
    tone.connect(source);
    globalThis.startTestTone = () => {
      tone.start();
      return audio.resume();
    };
    globalThis.testTracks.push(source.stream.getAudioTracks()[0]);
    return source.stream;
  };
}

async function checkWaitingVoice(page, listener) {
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click();
  const layout = () =>
    page.locator('.mg-lobby').evaluate((node) => {
      const { top, height } = node.getBoundingClientRect();
      return [top, height, scrollY];
    });
  const before = await layout();
  await click('打开房间语音控制');
  await click('开启按住说话');
  await click('收起语音面板');
  const talk = page.getByRole('button', { name: '按住说话，松开结束' });
  const box = await talk.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.locator('.voice-quick-talk.is-live').waitFor();
  if (listener) {
    await page.evaluate(() => globalThis.startTestTone());
    await listener.waitForFunction(() =>
      globalThis.__ttVoiceSpeakers.includes('0'),
    );
  }
  await page.mouse.up();
  await page.locator('.voice-quick-talk:not(.is-live)').waitFor();
  if (listener)
    await listener.waitForFunction(
      () => !globalThis.__ttVoiceSpeakers.includes('0'),
    );
  await click('打开房间语音控制');
  if (listener) {
    await click('关闭语音');
    await page.waitForFunction(
      () => globalThis.testTracks[0].readyState === 'ended',
    );
    await click('打开房间语音控制');
    await page.locator('#voice-mode').selectOption('toggle');
    await click('加入开麦');
  } else {
    await click('开启自由说话');
  }
  await page.locator('.voice-mic-button.is-live').waitFor();
  await click('收起语音面板');
  assert.deepEqual(await layout(), before);
}

async function checkVoiceDrag(page) {
  const quick = page.locator('.voice-quick-talk');
  const layout = () =>
    page.locator('.ddz-arena').evaluate((node) => {
      const { top, height } = node.getBoundingClientRect();
      return [top, height, scrollY];
    });
  for (const [width, height] of [
    [1280, 844],
    [390, 844],
    [320, 680],
  ]) {
    await resizeTable(page, width, height);
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const before = await layout();
    const box = await quick.boundingBox();
    const x = Math.floor(width * (width === 390 ? 0.7 : 0.32));
    const y = Math.floor(height * (width === 390 ? 0.36 : 0.19));
    const start = [
      Math.round(box.x + box.width / 2),
      Math.round(box.y + box.height / 2),
    ];
    if (width === 1280) {
      await page.mouse.move(...start);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 8 });
      await page.mouse.up();
    } else {
      const cdp = await page.context().newCDPSession(page);
      for (const [type, points] of [
        ['touchStart', [{ x: start[0], y: start[1] }]],
        ['touchMove', [{ x, y }]],
        ['touchEnd', []],
      ]) {
        await cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: points,
        });
      }
      await cdp.detach();
    }
    const moved = await quick.boundingBox();
    assert.ok(
      Math.abs(moved.x + moved.width / 2 - x) < 3 &&
        Math.abs(moved.y + moved.height / 2 - y) < 3,
      JSON.stringify({ width, box, moved, x, y }),
    );
    assert.equal(await page.locator('.voice-quick-talk.is-live').count(), 1);
    assert.deepEqual(await layout(), before);
    await quick.click();
    await page.locator('.voice-quick-talk:not(.is-live)').waitFor();
    await quick.click();
    await page.locator('.voice-quick-talk.is-live').waitFor();
  }
  console.log('桌面、竖屏旋转语音拖动与轻点开关通过');
}

async function checkSplendorVoice(page) {
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click();
  await click('AI补齐开局');
  await page.locator('.splendor-mobile-market-card').first().waitFor();
  await waitForFullscreen(page, true);
  const layout = () =>
    page.locator('.splendor-board').evaluate((node) => {
      const { top, height } = node.getBoundingClientRect();
      return [top, height, scrollY];
    });
  for (const [width, height] of [
    [320, 680],
    [390, 844],
    [1280, 844],
  ]) {
    await resizeTable(page, width, height);
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    const before = await layout();
    if (process.env.TABLETOP_SCREEN_DIR)
      await page.screenshot({
        path: path.join(
          process.env.TABLETOP_SCREEN_DIR,
          'gem-voice-' + width + '.png',
        ),
      });
    await click('打开房间语音控制');
    assert.deepEqual(
      await layout(),
      before,
      '展开语音面板时牌桌保持稳定 ' + width,
    );
    await click('开启按住说话');
    await click('收起语音面板');
    assert.deepEqual(await layout(), before, '按住说话时牌桌保持稳定 ' + width);
    await click('打开房间语音控制');
    await click('开启自由说话');
    await click('收起语音面板');
    await click('打开房间语音控制');
    await page.locator('.splendor-mobile-market-card').first().click();
    await page.locator('.voice-panel.is-collapsed').waitFor();
    await page.locator('.splendor-mobile-confirm-row .is-reserve').click({
      trial: true,
    });
    await page.locator('.splendor-mobile-confirm-row .is-cancel').click();
    assert.deepEqual(
      await layout(),
      before,
      '选牌和收起语音时牌桌保持稳定 ' + width,
    );
  }
}

async function checkPaodekuaiDeal(page) {
  await page.waitForFunction(
    () => {
      const cards = document.querySelectorAll('.ddz-hand-fan .ddz-card');
      return (
        cards.length === 16 &&
        getComputedStyle(cards[0]).opacity === '1' &&
        getComputedStyle(cards[15]).opacity === '0'
      );
    },
    null,
    { timeout: 5000 },
  );
  // AI 有黑桃 3 时也要等最后一张开始出现，不能提前收齐所有牌。
  await page.waitForFunction(
    () => {
      const last = document.querySelectorAll('.ddz-hand-fan .ddz-card')[15];
      return (
        last && last.getAnimations().some((a) => a.currentTime >= 15 * 180)
      );
    },
    null,
    { timeout: 4000 },
  );
  await page.getByText('正在发牌…').waitFor({ state: 'hidden' });
}

async function checkPaodekuaiSeats(pages, button) {
  const [host, leader] = pages;
  await Promise.all(pages.map((page) => checkPaodekuaiDeal(page)));
  const layout = () =>
    Promise.all(
      pages.map((p) =>
        p.locator('.ddz-arena').evaluate((node) => {
          const { top, height } = node.getBoundingClientRect();
          return [top, height, scrollY];
        }),
      ),
    );
  const positions = await layout();
  const clock = async (turn) =>
    Promise.all(
      pages.map(async (page, i) => {
        const side = ['self', 'right', 'left'][(turn - i + 3) % 3];
        const parent =
          side === 'self'
            ? '.ddz-play-actions'
            : '.ddz-side-seat.is-' + side + '.is-turn .ddz-side-desk';
        const timer = page.locator(parent + ' .ddz-turn-clock');
        await timer.waitFor();
        assert.equal(await page.locator('.ddz-turn-clock').count(), 1);
        assert.equal(await page.locator('.ddz-clock-mini').count(), 0);
        return Number(await timer.textContent());
      }),
    );
  await clock(1);
  const counter = button(0, '记牌器');
  await counter.click();
  await host.locator('.ddz-counter-bar').waitFor();
  assert.equal(await host.locator('.ddz-counter-cell').count(), 13);
  await counter.click();
  await host.locator('.ddz-counter-bar').waitFor({ state: 'hidden' });
  assert.ok(await counter.isDisabled());
  assert.equal(await button(1, '记牌器').locator('b').textContent(), '1');
  await button(1, '提示').click();
  await button(1, '出牌').click();
  const [self, ...others] = await clock(0);
  assert.ok(
    self > 0 && self <= 10 && others.every((t) => Math.abs(t - self - 20) <= 1),
    JSON.stringify([self, ...others]),
  );
  assert.deepEqual(await layout(), positions);
  if (process.env.TABLETOP_SCREEN_DIR)
    await Promise.all(
      [host, leader].map((page, i) =>
        page.screenshot({
          path: path.join(
            process.env.TABLETOP_SCREEN_DIR,
            'pdk-clock-' + i + '.png',
          ),
        }),
      ),
    );
  await host.reload();
  await host
    .locator('.ddz-counter-toggle:disabled b')
    .filter({ hasText: '0' })
    .waitFor();
  // 无牌可压时真实计时结束应轮到下一位，而不是再等二十秒。
  await clock(2);
  await button(2, '不出').click();
  await clock(1);
  assert.deepEqual(await layout(), positions);
  for (let i = 0; i < 16; i++) {
    await button(1, '提示').click();
    await button(1, '出牌').click();
    await host.locator('.ddz-play-actions, .ddz-settlement').first().waitFor();
    if (await host.locator('.ddz-settlement').count()) break;
    await button(0, '不出').click();
    await button(2, '不出').click();
  }
  await Promise.all(pages.map((p) => p.locator('.ddz-settlement').waitFor()));
  assert.deepEqual(await layout(), positions);
  await button(0, '下一局').click();
  await Promise.all(pages.map((page) => checkPaodekuaiDeal(page)));
  assert.equal(await counter.locator('b').textContent(), '1');
  assert.ok(await counter.isEnabled());
  assert.deepEqual(await layout(), positions);
  console.log(
    '跑得快三端闹钟、10/30 秒分视角、自动过牌、记牌次数和局间逐张起牌通过',
  );
}

// Real seats receive deadlines. AI-only tests cannot exercise opponent clocks.
async function checkThreeSeats(browser, base, post, cookie, game) {
  const { matchID } = await post('/games/' + game + '/create', {
    numPlayers: 3,
    setupData: { seriesTarget: 5, counterUses: 1 },
    unlisted: true,
  });
  const contexts = [];
  const pages = [];
  const button = (i, name) =>
    pages[i].getByRole('button', { name, exact: true });
  try {
    for (const [i, width] of [1280, 390, 320].entries()) {
      const playerID = String(i);
      const seat = await post('/games/' + game + '/' + matchID + '/join', {
        playerID,
        playerName: ['小司', '春风吹过漫长的河岸', '晓雾水手'][i],
      });
      const context = await browser.newContext({
        viewport: { width, height: width === 320 ? 680 : 844 },
      });
      contexts.push(context);
      await context.addCookies([
        {
          name: cookie.split('=')[0],
          value: cookie.slice(cookie.indexOf('=') + 1),
          url: base,
        },
      ]);
      const page = await context.newPage();
      page.setDefaultTimeout(12_000);
      await page.addInitScript(installTestMic);
      pages.push(page);
      await page.addInitScript(
        ({ game, matchID, playerID, credentials }) => {
          localStorage.setItem(
            'tabletop-seat:' + game + ':' + matchID,
            JSON.stringify({ playerID, credentials }),
          );
        },
        { game, matchID, playerID, credentials: seat.playerCredentials },
      );
      await page.goto(base + '/#/room/' + game + '/' + matchID);
      await page.locator('.voice-quick-talk.is-live').waitFor();
      assert.equal(await page.evaluate(() => globalThis.testTracks.length), 1);
      await button(i, '准备').click();
      await button(i, '取消准备').waitFor();
    }
    for (const [i, page] of pages.entries()) {
      await checkWaitingVoice(page, i === 0 ? pages[1] : null);
    }
    console.log(
      '三端待准备自动开麦、按住发言、对端收听、关闭释放和重新加入通过',
    );
    await button(0, '开始游戏').click();
    if (game === 'paodekuai') {
      await checkPaodekuaiSeats(pages, button);
      return;
    }
    await pages[0].locator('.ddz-hand-fan').waitFor();
    await pages[0].getByText('正在发牌…').waitFor({ state: 'hidden' });
    await button(0, '叫地主').click();
    await button(1, '不抢').click();
    await button(2, '不抢').click();
    for (const i of [0, 1, 2]) {
      await button(i, '不加倍').click();
      await button(i, '不加倍').waitFor({ state: 'hidden' });
    }
    const check = async (turn) => {
      for (const [i, page] of pages.entries()) {
        const side = ['self', 'right', 'left'][(turn - i + 3) % 3];
        const parent =
          side === 'self'
            ? '.ddz-play-actions'
            : '.ddz-side-seat.is-' + side + '.is-turn .ddz-side-desk';
        const clock = page.locator(parent + ' .ddz-turn-clock');
        await clock.waitFor();
        assert.equal(await page.locator('.ddz-turn-clock').count(), 1);
        assert.equal(await page.locator('.ddz-clock-mini').count(), 0);
        assert.match(await clock.textContent(), /^\d+$/);
        const aligned = await page.evaluate(() => {
          const row = document.querySelector('.ddz-my-identity');
          const centers = [...row.children].map(
            (el) => el.offsetTop + el.offsetHeight / 2,
          );
          const timer = document.querySelector('.ddz-turn-clock');
          const box = timer.getBoundingClientRect();
          return (
            Math.max(...centers) - Math.min(...centers) <= 1 &&
            box.width >= 24 &&
            box.height >= 24 &&
            box.left >= 0 &&
            box.top >= 0 &&
            box.bottom <= innerHeight &&
            box.right <= innerWidth
          );
        });
        assert.ok(aligned, '底栏文字与闹钟 ' + i + ' ' + side);
        if (process.env.TABLETOP_SCREEN_DIR)
          await page.screenshot({
            path: path.join(
              process.env.TABLETOP_SCREEN_DIR,
              'ddz-' + i + '-' + side + '.png',
            ),
          });
      }
    };
    await check(0);
    const limited = button(1, '记牌器');
    await limited.click();
    await pages[1].locator('.ddz-counter-bar').waitFor();
    await limited.click();
    await pages[1].locator('.ddz-counter-bar').waitFor({ state: 'hidden' });
    assert.ok(await limited.isDisabled());
    assert.equal(await button(0, '记牌器').locator('b').textContent(), '1');
    await pages[1].reload();
    await pages[1]
      .locator('.ddz-counter-toggle:disabled b')
      .filter({ hasText: '0' })
      .waitFor();
    await button(0, '提示').click();
    await button(0, '出牌').click();
    await check(1);
    await button(1, '不出').click();
    await check(2);
    await button(2, '不出').click();
    await check(0);
    const host = pages[0];
    await host.locator('.voice-quick-talk.is-live').waitFor();
    await button(0, '提示').click();
    for (const [width, height] of [
      [1444, 1274],
      [1280, 844],
      [844, 390],
      [680, 320],
      [568, 320],
    ]) {
      await resizeTable(host, width, height);
      await host.locator('.ddz-my-bar').waitFor();
      const overlap = await host.evaluate(() => {
        const boxes = [
          '.tt-floating-menu-btn',
          '.ddz-my-identity',
          '.ddz-sel-preview',
          '.ddz-hand-count',
          '.voice-panel',
        ].map((s) => document.querySelector(s).getBoundingClientRect());
        return boxes.map(({ left, right }) => [left, right]);
      });
      if (process.env.TABLETOP_SCREEN_DIR)
        await host.screenshot({
          path: path.join(
            process.env.TABLETOP_SCREEN_DIR,
            'ddz-voice-' + width + '.png',
          ),
        });
      assert.ok(
        !overlap.slice(1).some(([left], i) => left < overlap[i][1] - 1),
        '开麦时底栏不能互相遮挡 ' + width + JSON.stringify(overlap),
      );
    }
    await checkVoiceDrag(host);
    await resizeTable(host, 1280, 844);
    async function finishHand(lead, selected = false) {
      const second = (lead + 1) % 3;
      for (let i = 0; i < 20; i++) {
        if (i || !selected) await button(lead, '提示').click();
        await button(lead, '出牌').click();
        await pages[second]
          .locator('.ddz-settlement, .ddz-play-actions')
          .first()
          .waitFor();
        if (await pages[second].locator('.ddz-settlement').count()) break;
        await button(second, '不出').click();
        await button((lead + 2) % 3, '不出').click();
      }
      await host.locator('.ddz-settlement').waitFor();
      await host.locator('.voice-quick-talk.is-live').waitFor();
    }
    await finishHand(0, true);
    await waitForFullscreen(host, true);
    await button(0, '下一局').click();
    const checkDeal = () =>
      host.waitForFunction(
        () => {
          const hand = document.querySelectorAll('.ddz-hand-fan .ddz-card');
          return (
            hand.length === 17 &&
            getComputedStyle(hand[0]).opacity === '1' &&
            getComputedStyle(hand[16]).opacity === '0'
          );
        },
        null,
        { timeout: 4500 },
      );
    await checkDeal();
    await waitForFullscreen(host, true);
    await host.getByText('正在发牌…').waitFor({ state: 'hidden' });
    assert.equal(await limited.locator('b').textContent(), '1');
    assert.ok(await limited.isEnabled());
    assert.equal(await host.locator('.voice-quick-talk.is-live').count(), 1);
    console.log('记牌器按人扣次、重载保留、局间重置与续局逐张发牌通过');
    const first = await Promise.any(
      pages.map(async (_, i) => {
        await button(i, '叫地主').waitFor();
        return i;
      }),
    );
    await button(first, '叫地主').click();
    await button((first + 1) % 3, '不抢').click();
    await button((first + 2) % 3, '不抢').click();
    for (const i of [0, 1, 2]) await button(i, '不加倍').click();
    await finishHand(first);
    host.once('dialog', (dialog) => dialog.accept());
    await button(0, '结束系列').click();
    for (const i of [0, 1, 2]) {
      await button(i, '再来一局').click();
      await pages[i].locator('.mg-lobby').waitFor();
      await waitForFullscreen(pages[i], false);
    }
    await host.locator('.voice-quick-talk.is-live').waitFor();
    const config = host.locator('.cr-config');
    assert.equal(await config.getByLabel('每人每局记牌次数').inputValue(), '1');
    await config.getByLabel('记牌器', { exact: true }).selectOption('false');
    await pages[1].waitForFunction(
      () =>
        document.querySelector('.cr-config select[aria-label="记牌器"]')
          .value === 'false',
    );
    for (const i of [0, 1, 2]) {
      await button(i, '准备').click();
      await button(i, '取消准备').waitFor();
    }
    await button(0, '开始游戏').click();
    await checkDeal();
    await waitForFullscreen(host, true);
    assert.equal(await button(0, '记牌器').count(), 0);
    console.log('总排名后再来一局、保留语音、房主关闭记牌器和逐张起牌通过');
    console.log('斗地主三端出牌闹钟、过牌轮转与本人积分对齐通过');
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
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
  // Only this temporary server uses a fixed deal. Seat 0 calls, one bot
  // declines and the other robs, so the human can exercise the final rob.
  const bootstrap = `
    require(${JSON.stringify(babel)})({extensions:['.js','.ts'],presets:['@babel/preset-env'],plugins:['@babel/plugin-transform-modules-commonjs']});
    require('./examples/react-web/src/tabletop/games/doudizhu/doudizhu').Doudizhu.seed = process.env.TABLETOP_TEST_LAIZI ? 'wild5' : 'ddz';
    // 1 号玩家持有黑桃 3，其第一组提示牌让 0 号玩家无牌可压。
    require('./examples/react-web/src/tabletop/shared/card-engines').cardEngines.paodekuai.Game.seed = 'pdk-1';
    require(${JSON.stringify(entry)});
  `;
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
        await checkFullscreen(hall);
        await hall.evaluate(() =>
          Object.defineProperty(document, 'fullscreenEnabled', {
            value: false,
          }),
        );
        await hall.getByRole('button', { name: '进入全屏' }).click();
        await hall.getByText(/添加到主屏幕/).waitFor();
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
        await hall.locator('.tt-game--avalon').waitFor();
        for (const width of [320, 390, 1280]) {
          await hall.setViewportSize({
            width,
            height: width === 320 ? 680 : 844,
          });
          await hall
            .locator(
              width < 920
                ? '.tt-hero .tt-search-input'
                : '.tt-catalog-toolbar .tt-search-input',
            )
            .waitFor();
          assert.equal(await hall.getByRole('searchbox').count(), 1);
          if (width < 920) {
            const columns = await hall
              .locator('.tt-games')
              .evaluate(
                (el) =>
                  getComputedStyle(el).gridTemplateColumns.split(' ').length,
              );
            assert.equal(columns, 2);
          }
          for (const [name, count] of [
            ['策略桌游', 9],
            ['传统牌类', 2],
            ['休闲游戏', 2],
            ['扑克类', 6],
            ['全部', 19],
          ]) {
            await hall.getByRole('tab', { name: new RegExp(name) }).click();
            assert.equal(await hall.locator('.tt-game').count(), count, name);
          }
        }
        await hall.setViewportSize({ width: 390, height: 844 });
        await hall.locator('.tt-hero .tt-search-input').fill('阿瓦隆');
        await hall.locator('.tt-game--splendor').waitFor({ state: 'detached' });
        assert.equal(await hall.locator('.tt-game').count(), 1);
        await hall.locator('.tt-game--avalon').click({ timeout: 5000 });
        await hall.getByRole('button', { name: /进入「阿瓦隆」/ }).click();
        await hall.waitForURL(base + '/avalon/');
        await hall.close();
        if (process.env.TABLETOP_TEST_HALL) {
          await require('./test-tabletop-hall.cjs')({ context, base, matchID });
        }
      }
      const page = await context.newPage();
      await page.addInitScript(installTestMic);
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
      if (game !== 'silly-killer') {
        await page
          .locator('.voice-quick-talk.is-live')
          .waitFor({ timeout: 8000 });
      }
      await checkFullscreen(page);
      if (['paodekuai', 'doudizhu'].includes(game)) {
        assert.equal(await page.getByLabel('对局局数').inputValue(), '1');
        assert.equal(await page.getByLabel('每步时限').inputValue(), '60');
      }
      await page.getByLabel('打开房间功能菜单').click();
      const drawer = page.getByRole('dialog', { name: '房间功能菜单' });
      await drawer.getByRole('button', { name: '复制房间号' }).waitFor();
      if (game === 'splendor') {
        const vibration = drawer.getByRole('switch', { name: '手机震动' });
        assert.equal(await vibration.getAttribute('aria-checked'), 'true');
        await vibration.click();
        assert.equal(await vibration.getAttribute('aria-checked'), 'false');
        await vibration.click();
      }
      if (game === 'doudizhu') {
        await drawer.getByText('生成回座密码').click();
        await page.getByText('生成我的回座密码').click();
        await page.locator('.tt-seat-recovery-code strong').waitFor();
        await page.getByLabel('关闭弹窗').click();
      } else {
        await drawer.getByLabel('关闭菜单').click();
      }
      if (game === 'splendor') await checkSplendorVoice(page);
      if (game === 'gomoku')
        await checkMatchFullscreen(page, browser, base, post, cookie, matchID);
      if (
        process.env.TABLETOP_TEST_CARDS &&
        ['holdem', 'zjh', 'niuniu', 'paigow', 'colorcards'].includes(game)
      ) {
        page.setDefaultTimeout(8000);
        await page.getByRole('button', { name: /AI补齐开局/ }).click();
        await page.locator('.cr-table').waitFor();
        await waitForFullscreen(page, true);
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
        const sizes = [
          [320, 680],
          [390, 844],
          [680, 320],
          [844, 390],
          [1280, 844],
        ];
        const checkScreens = async (phase) => {
          const result = [];
          for (const [width, height] of sizes) {
            await resizeTable(page, width, height);
            await page.evaluate(
              () =>
                new Promise((resolve) =>
                  requestAnimationFrame(() =>
                    requestAnimationFrame(() => resolve(true)),
                  ),
                ),
            );
            const [rect] = await layout();
            result.push(rect);
            assert.equal(rect[2], 0, game + ' page scrolled');
            if (game === 'zjh' && phase === 'result' && width > height) {
              assert.equal(await page.locator('.cr-podium details').count(), 0);
              assert.ok(
                await page
                  .locator('.cr-podium')
                  .evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
                'zjh result overflow',
              );
            }
            if (process.env.TABLETOP_SCREEN_DIR)
              await page.screenshot({
                path: path.join(
                  process.env.TABLETOP_SCREEN_DIR,
                  game + '-' + phase + '-' + width + '.png',
                ),
              });
          }
          await resizeTable(page, 390, 844);
          await page.waitForTimeout(120);
          return result;
        };
        const initialScreens = await checkScreens('start');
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
          if (game === 'colorcards') {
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
        await waitForFullscreen(page, true);
        const results = await checkScreens('result');
        results.forEach((rect, i) =>
          rect.forEach((v, j) =>
            assert.ok(
              Math.abs(v - initialScreens[i][j]) <= 1,
              game + ' shifted on settlement at ' + sizes[i],
            ),
          ),
        );
        console.log(
          game,
          'finished',
          await page.locator('.mg-result-banner').textContent(),
        );
        await page.getByText('再来一局', { exact: true }).click();
        await page.locator('.mg-lobby').waitFor();
        await waitForFullscreen(page, false);
      }
      if (game === 'paodekuai' && process.env.TABLETOP_TEST_CARDS) {
        await checkThreeSeats(browser, base, post, cookie, game);
        await page.locator('.voice-quick-talk.is-live').waitFor();
        await page.getByRole('button', { name: /AI补齐开局/ }).click();
        const table = page.locator('.ddz-arena');
        await table.waitFor();
        await checkPaodekuaiDeal(page);
        const layout = () =>
          table.evaluate((el) => {
            const box = el.getBoundingClientRect();
            return [box.top, box.height, window.scrollY];
          });
        const before = await layout();
        const counter = page.getByLabel('记牌器', { exact: true });
        await counter.click();
        assert.equal(await page.locator('.ddz-counter-cell').count(), 13);
        await counter.click();
        const actions = page.locator('.ddz-play-actions');
        for (let turn = 0; turn < 50; turn++) {
          await page
            .locator('.ddz-play-actions, .ddz-settlement')
            .first()
            .waitFor();
          if (await page.locator('.ddz-settlement').count()) break;
          assert.deepEqual(await layout(), before);
          const hint = actions.getByText('提示', { exact: true });
          if (await hint.count()) {
            await hint.click();
            await actions.getByText('出牌', { exact: true }).click();
          } else {
            await actions.getByText('不出', { exact: true }).click();
          }
          await actions.waitFor({ state: 'hidden', timeout: 5000 });
        }
        await page.locator('.ddz-settlement').waitFor();
        console.log(
          '跑得快结算',
          await page.locator('.ddz-settlement').textContent(),
        );
        assert.deepEqual(await layout(), before);
        const live = page.locator('.voice-quick-talk.is-live');
        await live.click();
        await page.locator('.voice-quick-talk:not(.is-live)').click();
        await live.waitFor();
        await page.getByText('再来一局', { exact: true }).click();
        await page.locator('.mg-lobby').waitFor();
        await live.waitFor();
        assert.deepEqual(
          await page.evaluate(() =>
            globalThis.testTracks.map((t) => [t.readyState, t.enabled]),
          ),
          [['live', true]],
        );
        await page.getByLabel('记牌器', { exact: true }).selectOption('false');
        await page.waitForFunction(
          () =>
            document.querySelector('.cr-config select[aria-label="记牌器"]')
              ?.value === 'false',
        );
        // 再来一局沿用已准备的 AI 座位，只需房主准备。
        await page.getByRole('button', { name: '准备', exact: true }).click();
        await checkPaodekuaiDeal(page);
        assert.equal(await page.locator('.ddz-counter-toggle').count(), 0);
        console.log('跑得快再来一局关闭记牌器与 AI 首出前完整发牌通过');
        await page.evaluate(() => {
          location.hash = '#/';
        });
        await page.waitForFunction(
          () => globalThis.testTracks[0].readyState === 'ended',
        );
        console.log('结算可开闭麦、续局音轨保留和离房释放通过');
      }
      if (game === 'doudizhu') {
        await checkDoudizhuLandscape(page);
        if (!process.env.TABLETOP_TEST_LAIZI)
          await checkThreeSeats(browser, base, post, cookie, game);
      }
      if (game === 'silly-killer') {
        await require('./test-silly-killer-browser.cjs')({
          browser,
          page,
          post,
          matchID,
          base,
          cookie,
          seat,
          pageErrors,
        });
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
