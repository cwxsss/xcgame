const assert = require('node:assert/strict');
const { once } = require('node:events');
const {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require('node:fs');
const { createHash } = require('node:crypto');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');

const playwright = require(process.env.PLAYWRIGHT_MODULE_DIR || 'playwright');
const repo = path.resolve(__dirname, '..');
const dist = process.env.TABLETOP_TEST_DIST;
const playerCount = Number(process.env.SPLENDOR_TEST_PLAYERS || 4);
assert.ok(dist, 'Set TABLETOP_TEST_DIST to the built tabletop frontend');
assert.ok([2, 3, 4].includes(playerCount), 'Test with two to four players');

const babel = require.resolve('@babel/register', {
  paths: [require.resolve('@babel/node/package.json')],
});
require(babel)({ extensions: ['.js', '.ts'], presets: ['@babel/preset-env'] });
const {
  DECKS,
  NOBLES,
} = require('../examples/react-web/src/tabletop/games/splendor/splendor-data');
const {
  cardSceneKey,
  originalNobleId,
} = require('../examples/react-web/src/tabletop/games/splendor/splendor-original-map');
const cards = Object.fromEntries(DECKS.flat().map((card) => [card.id, card]));
const nobles = Object.fromEntries(NOBLES.map((noble) => [noble.id, noble]));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The empty opening should follow the long, right-hand edge of the occupied deck.
async function checkMobileDeckArtwork(page) {
  const shapes = await page
    .locator('.splendor-mobile-tier-sprite')
    .evaluateAll((sprites) =>
      Promise.all(
        sprites.map(async (sprite) => {
          const style = getComputedStyle(sprite);
          const image = new Image();
          image.src = style.backgroundImage.slice(5, -2);
          await image.decode();
          const columns = Number.parseFloat(style.backgroundSize) / 100;
          const w = image.naturalWidth / columns;
          const h = image.naturalHeight / 2;
          const row = Number.parseFloat(style.backgroundPositionY) / 100;
          const ctx = document
            .createElement('canvas')
            .getContext('2d', { willReadFrequently: true });
          ctx.canvas.width = w;
          ctx.canvas.height = h;
          function bounds(column) {
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(image, column * w, row * h, w, h, 0, 0, w, h);
            const pixels = ctx.getImageData(0, 0, w, h).data;
            let left = w,
              right = -1,
              top = h,
              bottom = -1;
            for (let y = 0; y < h; y++) {
              for (let x = 0; x < w; x++) {
                if (pixels[(y * w + x) * 4 + 3] < 200) continue;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
              }
            }
            return { left, right, top, bottom };
          }
          return { w, h, empty: bounds(0), full: bounds(columns - 1) };
        }),
      ),
    );
  for (const { w, h, empty, full } of shapes) {
    assert.ok(empty.left > w * 0.45 && empty.bottom - empty.top > h * 0.75);
    assert.ok(empty.bottom - empty.top > (empty.right - empty.left) * 4);
    assert.ok(full.left < empty.left - w / 4 && full.top < empty.top);
    assert.equal(empty.right, full.right);
  }
}

function checkRedrawnBack(image, tier) {
  const color = ['green', 'yellow', 'blue'][tier - 1];
  assert.ok(image.includes(`/L${tier}-${color}-redraw.`), image);
}

function checkAnimalBack(image, pips, position, tier, narrow = false) {
  assert.match(image, /\/animal-tiers\.[^/]+\.webp/);
  assert.equal(pips.match(/●/g)?.length, tier);
  const center = narrow ? [100 / 12, 50, 1100 / 12] : [0, 50, 100];
  assert.ok(Math.abs(Number.parseFloat(position) - center[tier - 1]) < 0.01);
}

async function checkFlightBack(flight, tier, animals = false) {
  const back = flight.locator('.splendor-flight-back');
  const { ratio, image, stack, animal, pips, position } = await back.evaluate(
    (el) => {
      const face = getComputedStyle(el, '::after');
      return {
        ratio: el.offsetWidth / el.offsetHeight,
        image: getComputedStyle(el).backgroundImage,
        stack: !!el.querySelector('.splendor-mobile-tier-sprite'),
        animal: face.backgroundImage,
        pips: face.content,
        position: face.backgroundPositionX,
      };
    },
  );
  assert.equal(stack, false);
  assert.ok(Math.abs(ratio - 5 / 7) < 0.02, `Card back ratio: ${ratio}`);
  if (animals) checkAnimalBack(animal, pips, position, tier);
  else checkRedrawnBack(image, tier);
}

// The corner gem and several scenes can share a filename. Compare the bytes
// of the exact scene for the card, including alternate artwork in tiers 2–3.
function checkLandscape(background, card) {
  const url = background.match(/url\("([^"]+\.webp)"\)/)?.[1];
  assert.ok(url, background);
  const name = path.basename(new URL(url).pathname);
  const scene = cardSceneKey(card);
  assert.ok(scene, JSON.stringify(card));
  const file = path.join(
    repo,
    'examples/react-web/src/tabletop/games/splendor/assets/web/card-art',
    scene + '.webp',
  );
  assert.ok(
    readFileSync(path.join(dist, name)).equals(readFileSync(file)),
    `Expected ${scene}.webp, got ${name}`,
  );
}

function checkResourceAnimal(image, position, card) {
  assert.match(image, /\/resource-animals\.[^/]+\.webp/);
  const [x, y] = position
    .split(' ')
    .map((p) => Math.round((Number.parseFloat(p) * 3) / 100));
  const slot = y * 4 + x;
  const color = ['white', 'blue', 'green', 'red', 'black'].indexOf(card.color);
  const expected =
    card.tier === 2 && card.points === 3
      ? 10
      : [0, 5, 11][card.tier - 1] + color;
  assert.equal(slot, expected, `${card.id ?? card.color} tier ${card.tier}`);
}

async function animalPortrait(locator) {
  const { image, position } = await locator.evaluate((el) => ({
    image: getComputedStyle(el).backgroundImage,
    position: getComputedStyle(el).backgroundPosition,
  }));
  assert.match(image, /\/animal-nobles\.[^/]+\.webp/);
  return position;
}

// A local draw can render before the server persists the new turn.
async function readSavedTurn(stateFile, playerID) {
  for (let i = 0; i < 50; i++) {
    const state = JSON.parse(readFileSync(stateFile, 'utf8'));
    if (state.value.ctx.currentPlayer === playerID) return state;
    await sleep(100);
  }
  assert.fail(`Timed out waiting for saved turn of player ${playerID}`);
}

async function checkCardMotion(host, guest, stateFile) {
  // The two-player test has already reserved two cards for the host.
  // Make all tier-one purchases affordable in this isolated match.
  const state = await readSavedTurn(stateFile, '1');
  const { G } = state.value;
  for (const player of G.players) {
    for (const color of ['white', 'blue', 'green', 'red', 'black']) {
      player.bonuses[color] = 2;
    }
  }
  G.players[1].tokens.gold++;
  G.tokens.gold--;
  state.value._stateID++;
  writeFileSync(stateFile, JSON.stringify(state));

  const pages = [host, guest];
  await guest.setViewportSize({ width: 1366, height: 768 });
  for (const page of pages) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.reload();
    await page.locator('[data-fx-card]').first().waitFor();
    assert.equal(await page.locator('.splendor-card-flight').count(), 0);
  }
  const measure = (page) =>
    page.evaluate(() => {
      const positions = [
        '.splendor-board',
        '.splendor-mobile-market',
        '.splendor-mobile-action-panel',
      ].flatMap((selector) => {
        const { top, height } = document
          .querySelector(selector)
          .getBoundingClientRect();
        return [top, height];
      });
      return [...positions, scrollY];
    });
  const initial = await Promise.all(pages.map((page) => measure(page)));
  const check = async (
    page,
    kind,
    { front = true, back = false, refill = false, caption } = {},
  ) => {
    const flight = page.locator(`.splendor-card-flight.is-${kind}`);
    await flight.waitFor({ state: 'attached', timeout: 3000 });
    const notice = page.locator('.splendor-action-caption');
    assert.equal(await notice.count(), Number(Boolean(caption)));
    if (caption) {
      assert.equal(
        await notice.locator('strong').textContent(),
        page === host ? '皮肤测试1' : '皮肤测试0',
      );
      assert.match(await notice.locator('span').textContent(), caption);
      assert.equal(
        await notice.evaluate((el) => getComputedStyle(el).pointerEvents),
        'none',
      );
    }
    assert.equal(
      await flight.locator('.splendor-mobile-market-card').count(),
      Number(front),
    );
    // Host uses the animal skin, guest uses the landscape skin.
    const checkFace = async (container) => {
      const art = await container
        .locator('.splendor-mobile-market-card')
        .evaluate((el) => ({
          bg: getComputedStyle(el).backgroundImage,
          color: el.className.match(/is-bonus-(\w+)/)[1],
          tier: Number(el.className.match(/is-level-(\d)/)[1]),
          inset: getComputedStyle(el.querySelector('.splendor-mobile-card-art'))
            .display,
          image: getComputedStyle(el.querySelector('.splendor-mobile-card-art'))
            .backgroundImage,
          position: getComputedStyle(
            el.querySelector('.splendor-mobile-card-art'),
          ).backgroundPosition,
          points: Number(
            el.querySelector('.splendor-mobile-card-top strong').textContent,
          ),
          requirements: Object.fromEntries(
            [
              ...el.querySelectorAll(
                ':scope > .splendor-mobile-cost .splendor-mobile-cost-token',
              ),
            ].map((token) => [
              token.className.match(/\bis-(\w+)/)[1],
              Number(token.textContent),
            ]),
          ),
        }));
      if (page === host) {
        checkResourceAnimal(art.image, art.position, art);
        assert.notEqual(art.inset, 'none');
        assert.ok(!art.bg.includes('.webp'));
      } else {
        checkLandscape(art.bg, art);
        assert.equal(art.inset, 'none');
      }
    };
    if (front) await checkFace(flight);
    assert.equal(
      await flight.locator('.splendor-flight-back').count(),
      Number(back),
    );
    if (back) await checkFlightBack(flight, 2, page === host);
    const deal = page.locator('.splendor-card-flight.is-deal');
    assert.equal(await deal.count(), Number(refill));
    if (refill) {
      assert.equal(await deal.locator('.splendor-flight-back').count(), 1);
      await checkFlightBack(deal, 1, page === host);
      await checkFace(deal);
      assert.equal(
        await deal.locator('.splendor-mobile-market-card').count(),
        1,
      );
      assert.equal(
        await deal.evaluate((el) => getComputedStyle(el).pointerEvents),
        'none',
      );
    }
    await flight.waitFor({ state: 'detached', timeout: 2500 });
    assert.equal(await page.locator('.splendor-card-flight').count(), 0);
    const before = initial[pages.indexOf(page)];
    const after = await measure(page);
    assert.ok(
      after.every((value, index) => Math.abs(value - before[index]) <= 1),
      JSON.stringify({ kind, refill, before, after }),
    );
  };

  await guest.locator('[data-fx-deck="2"]').click();
  await Promise.all([
    check(guest, 'reserve', { back: true }),
    check(host, 'reserve', {
      front: false,
      back: true,
      caption: /^盲抽预留 · 2级$/,
    }),
  ]);
  await host
    .locator('.splendor-mobile-reserved:not(.is-empty)')
    .first()
    .click();
  await host.getByRole('button', { name: '购买', exact: true }).click();
  await Promise.all([
    check(host, 'buy'),
    check(guest, 'buy', { caption: /^购买预留牌$/ }),
  ]);
  await guest.locator('[data-fx-card].is-level-1').first().click();
  await guest.getByRole('button', { name: '购买', exact: true }).click();
  await Promise.all([
    check(guest, 'buy', { refill: true }),
    check(host, 'buy', { refill: true, caption: /^购买 · [红蓝绿黑白]卡$/ }),
  ]);
  await host.locator('[data-fx-card].is-level-1').first().click();
  await host.locator('.splendor-mobile-confirm-row .is-reserve').click();
  await Promise.all([
    check(host, 'reserve', { refill: true }),
    check(guest, 'reserve', {
      refill: true,
      caption: /^预留 · [红蓝绿黑白]卡$/,
    }),
  ]);
  console.log(
    'PASS blind draw privacy, reservation, both purchase sources and deck flips',
  );
}

// Hold each opponent's preview so the next move arrives while it is visible,
// even when the browser or test server is slow.
async function holdOpponentPreview(page, id) {
  const preview = page
    .locator('.splendor-card-sequence')
    .filter({ hasText: `皮肤测试${id}` });
  await preview.waitFor({ state: 'attached', timeout: 3000 });
  await preview.evaluate((el) => {
    for (const animation of el.getAnimations({ subtree: true })) {
      animation.pause();
      animation.currentTime = 650;
    }
  });
  await checkFlightBack(preview, 1);
}

async function checkConcurrentPreviews(page) {
  const labels = page.locator('.splendor-action-caption');
  assert.equal(await labels.count(), 3);
  for (const id of [2, 3, 0]) {
    const seat = await page.locator(`[data-fx-player="${id}"]`).boundingBox();
    const label = labels.filter({ hasText: `皮肤测试${id}` });
    const box = await label.boundingBox();
    assert.ok(box.x >= seat.x && box.x + box.width <= seat.x + seat.width);
    assert.ok(box.y >= seat.y + seat.height);
    assert.ok(await label.evaluate((el) => el.scrollWidth <= el.clientWidth));
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await labels.first().waitFor({ state: 'detached' });
  console.log(
    'PASS three independent opponent previews and reduced-motion cleanup',
  );
}

async function resizeTable(page, width, height) {
  await page.setViewportSize({ width, height });
  // useRoomSize applies zoom in a ResizeObserver after viewport changes.
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
}

async function checkCompactMarket(page, skin) {
  for (const [width, height] of [
    [568, 320],
    [680, 320],
    [844, 390],
  ]) {
    await resizeTable(page, width, height);
    const faces = await page
      .locator('.splendor-mobile-market-card')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const box = (element) => element.getBoundingClientRect().toJSON();
          return {
            card: box(node),
            row: box(node.parentElement),
            cost: box(node.querySelector('.splendor-mobile-cost')),
            score: box(
              node.querySelector('.splendor-mobile-card-top > strong'),
            ),
          };
        }),
      );
    assert.equal(faces.length, 12);
    for (const face of faces) {
      const { card, row, cost, score } = face;
      const expected = width <= 620 ? 5 / 7 : 7 / 5;
      assert.ok(
        Math.abs(card.width / card.height - expected) < 0.002 &&
          card.top >= row.top - 1 &&
          card.bottom <= row.bottom + 1 &&
          cost.top >= score.bottom - 1 &&
          cost.bottom <= card.bottom + 1,
        JSON.stringify({ skin, width, height, face }),
      );
    }
    console.log(`PASS ${skin} compact ${width}x${height}`);
  }
}

async function main() {
  const storage = mkdtempSync(path.join(tmpdir(), 'xcgame-skins-ui-'));
  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const bootstrap = `require(${JSON.stringify(babel)})({extensions:['.js','.ts'],presets:['@babel/preset-env'],plugins:['@babel/plugin-transform-modules-commonjs']});require(${JSON.stringify(path.join(repo, 'examples/react-web/tabletop-server.js'))});`;
  const server = spawn(process.execPath, ['-e', bootstrap], {
    cwd: repo,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      FLATFILE_DIR: storage,
      BOARDGAME_WEB_ROOT: dist,
      TABLETOP_ACCESS_PASSWORD: 'skins-test',
      TABLETOP_ACCESS_SECRET: 'skins-ui-test',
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
        // The server may still be starting.
      }
      if (i === 99) throw new Error(`Server did not start: ${output}`);
      await sleep(100);
    }
    const gate = await fetch(`${base}/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'skins-test' }),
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
      numPlayers: playerCount,
      unlisted: true,
    });
    const seats = await Promise.all(
      Array.from({ length: playerCount }, (_, id) =>
        post(`/games/splendor/${matchID}/join`, {
          playerID: String(id),
          playerName: `皮肤测试${id}`,
        }),
      ),
    );
    browser = await playwright.chromium.launch({
      headless: true,
      executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    });
    const pages = [];
    const pageErrors = [];
    for (const [index, seat] of seats.entries()) {
      const context = await browser.newContext({
        viewport: index
          ? { width: 390, height: 844 }
          : { width: 1366, height: 768 },
        reducedMotion: 'reduce',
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
          key: `tabletop-seat:splendor:${matchID}`,
          value: {
            playerID: String(seat.playerID),
            credentials: seat.playerCredentials,
          },
        },
      );
      const page = await context.newPage();
      page.on('pageerror', (error) => pageErrors.push(String(error)));
      await page.goto(`${base}/#/room/splendor/${matchID}`);
      await page.locator('.splendor-mobile-lobby').waitFor();
      pages.push(page);
    }

    const [host, guest] = pages;
    assert.equal(await host.getByLabel('牌桌皮肤').inputValue(), 'original');
    await host.getByLabel('牌桌皮肤').selectOption('classic');
    assert.equal(
      await host.evaluate(() => localStorage.getItem('splendor.skin')),
      'classic',
    );
    assert.equal(await guest.getByLabel('牌桌皮肤').inputValue(), 'original');
    await host.evaluate(() =>
      localStorage.setItem('splendor.actual_cost', 'on'),
    );
    await host.reload();
    await host.locator('.splendor-mobile-lobby').waitFor();
    assert.equal(await host.getByLabel('牌桌皮肤').inputValue(), 'classic');
    await host.getByLabel('牌桌皮肤').selectOption('original');
    for (const page of pages)
      await page.getByRole('button', { name: '准备', exact: true }).click();
    await host.getByRole('button', { name: '开始游戏', exact: true }).click();
    await host.locator('.splendor-mobile-market-card').first().waitFor();
    assert.equal(
      await host.locator('[data-fx-reserve="1"]').textContent(),
      '0/3',
    );
    assert.equal(
      await host.getByRole('checkbox', { name: /显示实付/ }).count(),
      0,
    );
    const initialIds = await host
      .locator('.splendor-mobile-market-card')
      .evaluateAll((nodes) => nodes.map((node) => node.dataset.fxCard));

    for (const skin of ['original', 'classic']) {
      await host.getByLabel('牌桌皮肤').selectOption(skin);
      assert.equal(await guest.getByLabel('牌桌皮肤').inputValue(), 'original');
      for (const [width, height] of [
        [1920, 1080],
        [1366, 768],
        [1280, 844],
        [1024, 768],
        [621, 900],
        [620, 900],
        [440, 956],
        [390, 844],
        [360, 800],
        [320, 800],
        [320, 680],
      ]) {
        await resizeTable(host, width, height);
        const view = await host.evaluate(() => {
          // Compare pseudo-element CSS lengths and DOMRects in viewport pixels.
          const paintedSize = (node, pseudo, property) =>
            Number.parseFloat(getComputedStyle(node, pseudo)[property]) *
            node.currentCSSZoom;
          const box = (element) => {
            const r = element.getBoundingClientRect();
            return {
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            };
          };
          const bg = (element) => getComputedStyle(element).backgroundImage;
          const cardGem = (element) => {
            const gem = element.querySelector('.splendor-mobile-bonus');
            const style = getComputedStyle(gem);
            const artwork = getComputedStyle(gem, '::before');
            return {
              bonusBox: box(gem),
              bonusBg: artwork.backgroundImage,
              bonusRotation: artwork.rotate,
              bonusColor: style.backgroundColor,
              bonusBorder: style.borderWidth,
              bonusShadow: style.boxShadow,
            };
          };
          const market = document.querySelector('.splendor-mobile-market');
          const supply = document.querySelector('.splendor-mobile-supply');
          const nobleArea = document.querySelector('.splendor-mobile-nobles');
          return {
            board: document.querySelector('.splendor-board').className,
            extraScroll:
              document.documentElement.scrollHeight -
              Math.max(
                innerHeight,
                box(document.querySelector('.splendor-board')).bottom + scrollY,
              ),
            status: box(document.querySelector('.splendor-mobile-status')),
            menu: box(document.querySelector('.tt-floating-menu-btn')),
            voice: box(document.querySelector('.voice-launcher')),
            scroll: document.documentElement.scrollWidth,
            market: box(market),
            supply: box(supply),
            nobleArea: box(nobleArea),
            self: box(document.querySelector('.splendor-mobile-self')),
            selector: box(document.querySelector('.splendor-skin-selector')),
            cards: [
              ...market.querySelectorAll('.splendor-mobile-market-card'),
            ].map((element) => ({
              id: element.dataset.fxCard,
              cls: element.className,
              bg: bg(element),
              box: box(element),
              stripe: {
                display: getComputedStyle(element, '::before').display,
                content: getComputedStyle(element, '::before').content,
              },
              score: getComputedStyle(
                element.querySelector('.splendor-mobile-card-top > strong'),
              ).display,
              scoreText: element.querySelector(
                '.splendor-mobile-card-top > strong',
              ).textContent,
              scoreBox: box(
                element.querySelector('.splendor-mobile-card-top > strong'),
              ),
              scoreSize: Number.parseFloat(
                getComputedStyle(
                  element.querySelector('.splendor-mobile-card-top > strong'),
                ).fontSize,
              ),
              ...cardGem(element),
              art: getComputedStyle(
                element.querySelector('.splendor-mobile-card-art'),
              ).display,
              artbg: bg(element.querySelector('.splendor-mobile-card-art')),
              artPosition: getComputedStyle(
                element.querySelector('.splendor-mobile-card-art'),
              ).backgroundPosition,
              artBox: box(element.querySelector('.splendor-mobile-card-art')),
              artBlend: getComputedStyle(
                element.querySelector('.splendor-mobile-card-art'),
              ).mixBlendMode,
              artFilter: getComputedStyle(
                element.querySelector('.splendor-mobile-card-art'),
              ).filter,
              cost: getComputedStyle(
                element.querySelector(':scope > .splendor-mobile-cost'),
              ).display,
              direction: getComputedStyle(
                element.querySelector(':scope > .splendor-mobile-cost'),
              ).flexDirection,
              costs: [
                ...element.querySelectorAll(
                  ':scope > .splendor-mobile-cost .splendor-mobile-cost-token',
                ),
              ].map((token) => ({
                color: [...token.classList]
                  .find((name) => name.startsWith('is-'))
                  .slice(3),
                count: Number(token.textContent),
                box: box(token),
              })),
            })),
            nobles: [
              ...nobleArea.querySelectorAll('.splendor-mobile-noble'),
            ].map((element) => ({
              id: element.dataset.fxNoble,
              cls: element.className,
              bg: bg(element),
              box: box(element),
              scoreBox: box(element.querySelector(':scope > strong')),
              artBox: box(element.querySelector('.splendor-mobile-noble-art')),
              portrait: bg(element.querySelector('.splendor-mobile-noble-art')),
              pose: getComputedStyle(
                element.querySelector('.splendor-mobile-noble-art'),
              ).backgroundPosition,
              artBlend: getComputedStyle(
                element.querySelector('.splendor-mobile-noble-art'),
              ).mixBlendMode,
              costs: [
                ...element.querySelectorAll(
                  ':scope > .splendor-mobile-cost .splendor-mobile-cost-token',
                ),
              ].map((token) => ({
                color: [...token.classList]
                  .find((name) => name.startsWith('is-'))
                  .slice(3),
                count: Number(token.textContent),
                box: box(token),
              })),
              art: getComputedStyle(
                element.querySelector('.splendor-mobile-noble-art'),
              ).display,
            })),
            tokens: [...supply.querySelectorAll('.splendor-mobile-gem')].map(
              (element) => ({
                color: [...element.classList]
                  .find((name) => name.startsWith('is-'))
                  .slice(3),
                bg: getComputedStyle(element, '::before').backgroundImage,
                rotation: getComputedStyle(element, '::before').rotate,
                box: box(element),
                count: Number(element.querySelector('strong').textContent),
                stack: Number(element.dataset.stack),
                layer: getComputedStyle(element, '::after').display,
                shadow: getComputedStyle(element, '::after').boxShadow,
              }),
            ),
            selfTokens: [
              ...document.querySelectorAll(
                '.splendor-mobile-self .splendor-mobile-gem',
              ),
            ].map((element) => ({
              bg: getComputedStyle(element, '::before').backgroundImage,
              rotation: getComputedStyle(element, '::before').rotate,
              box: box(element),
              color: [...element.classList]
                .find((name) => name.startsWith('is-'))
                .slice(3),
              count: Number(element.querySelector('strong').textContent),
              countBox: box(element.querySelector('strong')),
              countSize: Number.parseFloat(
                getComputedStyle(element.querySelector('strong')).fontSize,
              ),
              countBorder: Number.parseFloat(
                getComputedStyle(element.querySelector('strong'))
                  .borderTopWidth,
              ),
              countRadius: getComputedStyle(element.querySelector('strong'))
                .borderRadius,
              countBg: getComputedStyle(element.querySelector('strong'))
                .backgroundColor,
              faceHeight: paintedSize(element, '::before', 'height'),
              faceWidth: paintedSize(element, '::before', 'width'),
              stack: Number(element.dataset.stack),
              layer: getComputedStyle(element, '::after').display,
              shadow: getComputedStyle(element, '::after').boxShadow,
            })),
            selfBonuses: [
              ...document.querySelectorAll(
                '.splendor-mobile-self > .splendor-mobile-bonus-row > .splendor-mobile-mini-bonus',
              ),
            ].map((element) => ({
              color: [...element.classList]
                .find((name) => name.startsWith('is-'))
                .slice(3),
              box: box(element),
              count: Number(element.querySelector('strong').textContent),
            })),
            bonusPlaceholder: document.querySelectorAll(
              '.splendor-mobile-self .splendor-self-bonus-tag',
            ).length,
            decks: [
              ...market.querySelectorAll('.splendor-mobile-tier-label'),
            ].map((element) => {
              const sprite = element.querySelector(
                '.splendor-mobile-tier-sprite',
              );
              const style = getComputedStyle(sprite);
              const face = getComputedStyle(element, '::after');
              return {
                box: box(element),
                animal: face.backgroundImage,
                pips: face.content,
                position: face.backgroundPositionX,
                edge: paintedSize(sprite, '::before', 'width'),
                level: Number(element.className.match(/is-level-(\d)/)[1]),
                adjacentCard: box(element.nextElementSibling),
                remaining: Number(element.dataset.remaining),
                back: bg(element),
                sprite: box(sprite),
                display: style.display,
                image: style.backgroundImage,
                sheetSize: style.backgroundSize,
                column: Number.parseFloat(style.backgroundPositionX),
                row: Number.parseFloat(style.backgroundPositionY),
              };
            }),
          };
        });
        assert.ok(view.board.includes(`is-skin-${skin}`));
        assert.equal(view.cards.length, 12);
        assert.equal(view.nobles.length, playerCount + 1);
        assert.deepEqual(
          view.selfTokens.map((token) => token.color),
          ['black', 'red', 'green', 'blue', 'white', 'gold'],
        );
        assert.deepEqual(
          view.selfBonuses.map((bonus) => bonus.color),
          ['black', 'red', 'green', 'blue', 'white'],
        );
        assert.equal(view.bonusPlaceholder, 0);
        for (const [index, bonus] of view.selfBonuses.entries()) {
          assert.ok(
            Math.abs(bonus.box.width / bonus.box.height - 5 / 7) < 0.03,
            JSON.stringify({ skin, width, bonus }),
          );
          const token = view.selfTokens[index];
          assert.ok(
            Math.abs(
              (bonus.box.left +
                bonus.box.right -
                token.box.left -
                token.box.right) /
                2,
            ) < 3,
            JSON.stringify({ skin, width, bonus, token }),
          );
        }
        assert.ok(
          view.scroll <= width,
          JSON.stringify({ skin, width, scroll: view.scroll }),
        );
        assert.ok(
          view.selector.left >= -1 && view.selector.right <= width + 1,
          JSON.stringify(view.selector),
        );
        const desktop = width >= 621;
        if (!desktop) {
          assert.ok(
            view.extraScroll <= 1,
            JSON.stringify({ skin, width, extraScroll: view.extraScroll }),
          );
          for (const control of [view.menu, view.voice]) {
            assert.ok(
              control.width > 0 &&
                control.height > 0 &&
                control.top >= view.status.top - 2 &&
                control.bottom <= view.status.bottom + 2,
              JSON.stringify({ skin, width, control, status: view.status }),
            );
          }
          for (const [index, token] of view.selfTokens.entries()) {
            const coinLeft =
              token.box.left + (token.box.width - token.faceWidth) / 2;
            const countCenterX =
              (token.countBox.left + token.countBox.right) / 2;
            const countCenterY =
              (token.countBox.top + token.countBox.bottom) / 2;
            assert.ok(
              token.countSize >= 10 &&
                token.countBorder > 0 &&
                token.countRadius === '50%' &&
                token.countBg !== 'rgba(0, 0, 0, 0)',
              JSON.stringify({ skin, width, token }),
            );
            assert.ok(
              countCenterX >= coinLeft + token.faceWidth * 0.6 &&
                countCenterX <= coinLeft + token.faceWidth + 1 &&
                countCenterY >= token.box.top + token.faceHeight * 0.6 &&
                countCenterY <= token.box.top + token.faceHeight + 1 &&
                token.countBox.bottom <= token.box.bottom + 1 &&
                (!view.selfTokens[index + 1] ||
                  token.countBox.right <=
                    view.selfTokens[index + 1].box.left + 1),
              JSON.stringify({ skin, width, token }),
            );
          }
        }
        if (desktop) {
          const { supply, market, nobleArea, nobles } = view;
          const first = nobles[0].box;
          const last = nobles.at(-1).box;
          assert.ok(
            supply.bottom <= market.top + 1 &&
              Math.abs(supply.right - market.right) < 1 &&
              market.right < nobleArea.left &&
              Math.abs(nobleArea.top - supply.top) < 1 &&
              first.top < supply.bottom &&
              Math.abs(last.bottom - market.bottom) < 5,
            JSON.stringify({
              skin,
              width,
              supply,
              market,
              nobleArea,
              first,
              last,
            }),
          );
          assert.ok(
            first.width * nobles.length >= (market.bottom - supply.top) * 0.85,
            JSON.stringify({ skin, width, first, last }),
          );
        } else {
          assert.ok(
            view.nobleArea.bottom <= view.supply.top + 1 &&
              view.supply.bottom <= view.market.top + 1,
            JSON.stringify({ skin, width, view }),
          );
        }
        if (skin === 'classic') {
          for (const deck of view.decks) {
            checkAnimalBack(
              deck.animal,
              deck.pips,
              deck.position,
              deck.level,
              !desktop,
            );
            assert.equal(deck.back, 'none');
          }
        }
        if (desktop) {
          for (const deck of view.decks) {
            assert.equal(deck.display, 'none');
            if (skin === 'original') checkRedrawnBack(deck.back, deck.level);
          }
        } else {
          for (const deck of view.decks) {
            const visibleEdge = (deck.sprite.height * 187) / 240;
            const relativeLength = visibleEdge / deck.adjacentCard.height;
            assert.ok(
              relativeLength >= 0.9 &&
                relativeLength <= 1.05 &&
                deck.box.right <= deck.adjacentCard.left,
              JSON.stringify({ skin, width, deck, relativeLength }),
            );
            const lastFrame = DECKS[deck.level - 1].length - 4;
            assert.equal(deck.back, 'none');
            assert.notEqual(deck.display, 'none');
            if (skin === 'classic') {
              assert.equal(deck.image, 'none');
              assert.ok(Math.abs(deck.edge - deck.sprite.width * 0.16) < 0.1);
            } else {
              assert.ok(
                deck.image.includes(`/deck-${deck.level}-`),
                deck.image,
              );
            }
            assert.equal(deck.sheetSize, `${(lastFrame + 1) * 100}% 200%`);
            assert.equal(deck.row, 100);
            assert.ok(
              Math.abs((deck.column * lastFrame) / 100 - deck.remaining) < 0.01,
            );
            assert.ok(
              Math.abs(deck.sprite.width / deck.sprite.height - 0.4) < 0.001 &&
                deck.sprite.left >= deck.box.left - 1 &&
                deck.sprite.right <= deck.box.right + 1 &&
                deck.sprite.top >= deck.box.top - 1 &&
                deck.sprite.bottom <= deck.box.bottom + 1,
              JSON.stringify({ skin, width, deck }),
            );
          }
          for (const token of [...view.tokens, ...view.selfTokens]) {
            assert.equal(token.stack, Math.min(5, token.count));
            assert.equal(
              token.layer === 'none',
              token.count === 0,
              JSON.stringify({ skin, width, token }),
            );
            if (token.count > 1)
              assert.notEqual(
                token.shadow,
                'none',
                JSON.stringify({ skin, width, token }),
              );
          }
        }
        if (width === 390 && skin === 'original')
          await checkMobileDeckArtwork(host);
        if (!desktop && skin === 'classic') {
          const variants = await host
            .locator('.splendor-mobile-market-card')
            .first()
            .evaluate((element) => {
              const box = (node) => {
                const rect = node.getBoundingClientRect();
                return {
                  left: rect.left,
                  right: rect.right,
                  top: rect.top,
                  bottom: rect.bottom,
                };
              };
              const cost = element.querySelector(
                ':scope > .splendor-mobile-cost',
              );
              const art = element.querySelector('.splendor-mobile-card-art');
              const score = element.querySelector(
                '.splendor-mobile-card-top > strong',
              );
              const originalChildren = [...cost.childNodes];
              const sample = cost.querySelector('.splendor-mobile-cost-token');
              const result = [];
              try {
                for (let count = 1; count <= 4; count++) {
                  cost.replaceChildren(
                    ...Array.from({ length: count }, () =>
                      sample.cloneNode(true),
                    ),
                  );
                  result.push({
                    count,
                    card: box(element),
                    art: box(art),
                    cost: box(cost),
                    score: box(score),
                  });
                }
              } finally {
                cost.replaceChildren(...originalChildren);
              }
              return result;
            });
          for (const variant of variants) {
            assert.ok(
              Math.abs(variant.art.top - variants[0].art.top) < 1,
              JSON.stringify({ width, variant, variants }),
            );
            assert.ok(
              variant.cost.right <= variant.art.left + 1,
              JSON.stringify({ width, variant }),
            );
            assert.ok(
              variant.cost.top >= variant.score.bottom - 1 &&
                variant.cost.bottom <= variant.card.bottom + 1,
              JSON.stringify({ width, variant }),
            );
          }
          const hintLayout = await host
            .locator('.splendor-mobile-market-card')
            .first()
            .evaluate((element) => {
              const top = element.querySelector('.splendor-mobile-card-top');
              const score = top.querySelector('strong');
              const bonus = top.querySelector('.splendor-mobile-bonus');
              let hint = top.querySelector('.splendor-card-noble-hint');
              const added = !hint;
              if (added) {
                hint = document.createElement('span');
                hint.className = 'splendor-card-noble-hint';
                hint.textContent = '👑';
                bonus.before(hint);
              }
              const result = {
                card: element.getBoundingClientRect().toJSON(),
                score: score.getBoundingClientRect().toJSON(),
                hint: hint.getBoundingClientRect().toJSON(),
                bonus: bonus.getBoundingClientRect().toJSON(),
              };
              if (added) hint.remove();
              return result;
            });
          assert.ok(
            hintLayout.score.right <= hintLayout.hint.left + 1 &&
              hintLayout.hint.right <= hintLayout.bonus.left + 1 &&
              hintLayout.bonus.right <= hintLayout.card.right + 1,
            JSON.stringify({ width, hintLayout }),
          );
        }
        for (const card of view.cards) {
          const expected = cards[card.id];
          assert.ok(expected, card.id);
          assert.equal(
            card.scoreText,
            expected.points === 0 ? '' : String(expected.points),
            card.id,
          );
          assert.ok(
            card.stripe.display === 'none' ||
              ['none', 'normal'].includes(card.stripe.content),
            JSON.stringify({ skin, width, card }),
          );
          assert.deepEqual(
            Object.fromEntries(
              card.costs.map((cost) => [cost.color, cost.count]),
            ),
            expected.requirements,
          );
          const painted = skin === 'original';
          assert.equal(card.cls.includes('has-landscape'), painted);
          assert.ok(!card.cls.includes('has-original-art'));
          if (painted) {
            checkLandscape(card.bg, expected);
            assert.equal(card.art, 'none');
          } else {
            checkResourceAnimal(card.artbg, card.artPosition, expected);
            assert.notEqual(card.art, 'none');
            assert.equal(card.artBlend, 'multiply');
            assert.notEqual(card.artFilter, 'none');
            if (!desktop) {
              assert.ok(
                card.artBox.width >= card.box.width * 0.65 &&
                  card.scoreBox.bottom <= card.artBox.top + 1 &&
                  card.bonusBox.bottom <= card.artBox.top + 1,
                JSON.stringify({ skin, width, card }),
              );
            }
          }
          assert.notEqual(card.score, 'none');
          assert.notEqual(card.cost, 'none');
          assert.equal(
            card.bonusRotation,
            expected.color === 'blue' ? '15deg' : 'none',
          );
          assert.equal(card.bonusColor, 'rgba(0, 0, 0, 0)');
          assert.equal(card.bonusBorder, '0px');
          assert.equal(card.bonusShadow, 'none');
          assert.ok(
            card.scoreSize >= 17 && card.bonusBox.width >= 30,
            JSON.stringify({ skin, width, card }),
          );
          assert.ok(
            card.bonusBg.includes(`/${expected.color}.`) &&
              card.bonusBg.includes('.webp'),
            JSON.stringify({ skin, width, card }),
          );
          assert.ok(
            card.scoreBox.left >= card.box.left - 1 &&
              card.scoreBox.right <= card.bonusBox.left + 1 &&
              card.bonusBox.right <= card.box.right + 1,
            JSON.stringify({ skin, width, card }),
          );
          const ratio = card.box.width / card.box.height;
          assert.ok(
            desktop
              ? Math.abs(ratio - 7 / 5) < 0.002
              : Math.abs(ratio - 5 / 7) < 0.03,
            JSON.stringify({ skin, width, card }),
          );
          assert.equal(card.direction, desktop ? 'row' : 'column');
          for (const [index, cost] of card.costs.entries()) {
            assert.ok(
              cost.box.width > 0 &&
                cost.box.left >= card.box.left - 1 &&
                cost.box.right <= card.box.right + 1 &&
                cost.box.bottom <= card.box.bottom + 1,
              JSON.stringify({ skin, width, card }),
            );
            if (desktop) {
              assert.ok(
                Math.abs(cost.box.top - card.costs[0].box.top) < 2,
                JSON.stringify({ skin, width, card }),
              );
            } else if (index) {
              assert.ok(
                cost.box.top >= card.costs[index - 1].box.bottom - 1,
                JSON.stringify({ skin, width, card }),
              );
            }
          }
        }
        for (const noble of view.nobles) {
          const expected = nobles[noble.id];
          assert.ok(expected, noble.id);
          assert.ok(
            Math.abs(noble.box.width / noble.box.height - 1) < 0.03,
            JSON.stringify({ skin, width, noble }),
          );
          assert.equal(
            noble.cls.includes('has-original-art'),
            skin === 'original',
          );
          if (skin === 'original') {
            assert.ok(noble.bg.includes(`/${originalNobleId(expected)}.`));
            assert.ok(noble.bg.includes('.webp'));
            assert.equal(noble.scoreBox.width, 0);
            assert.ok(noble.costs.every((cost) => cost.box.width === 0));
          } else {
            assert.notEqual(noble.art, 'none');
            assert.match(noble.portrait, /\/animal-nobles\.[^/]+\.webp/);
            const portraitIndex = NOBLES.indexOf(expected);
            assert.equal(
              noble.pose,
              `${(portraitIndex % 5) * 25}% ${Math.floor(portraitIndex / 5) * 100}%`,
            );
            assert.equal(noble.artBlend, 'multiply');
            assert.ok(
              noble.artBox.width >= Math.min(noble.box.width * 0.6, 60) - 1 &&
                noble.scoreBox.left >= noble.box.left &&
                noble.scoreBox.top >= noble.box.top,
              JSON.stringify({ skin, width, noble }),
            );
            assert.deepEqual(
              Object.fromEntries(
                noble.costs.map((cost) => [cost.color, cost.count]),
              ),
              expected.requirements,
            );
            for (const cost of noble.costs) {
              assert.ok(
                cost.box.left >= noble.box.left - 1 &&
                  cost.box.right <= noble.box.right + 1 &&
                  cost.box.top >= noble.box.top - 1 &&
                  cost.box.bottom <= noble.box.bottom + 1 &&
                  cost.box.top >= noble.scoreBox.bottom - 1,
                JSON.stringify({ skin, width, noble }),
              );
            }
          }
        }
        for (const token of [...view.tokens, ...view.selfTokens]) {
          assert.equal(
            token.rotation,
            token.color === 'blue' ? '15deg' : 'none',
          );
          const name = token.color === 'black' ? 'brown' : token.color;
          assert.match(
            token.bg,
            new RegExp(`/${name}Token\\.[^/]+\\.webp`, 'i'),
          );
        }
        if (process.env.SKIN_SCREENSHOT_DIR && [1366, 390].includes(width)) {
          mkdirSync(process.env.SKIN_SCREENSHOT_DIR, { recursive: true });
          await host.screenshot({
            path: path.join(
              process.env.SKIN_SCREENSHOT_DIR,
              `${width}-${skin}.png`,
            ),
            fullPage: true,
          });
          if (width === 390) {
            await host.locator('.splendor-mobile-market').screenshot({
              path: path.join(
                process.env.SKIN_SCREENSHOT_DIR,
                `market-${skin}.png`,
              ),
            });
            if (skin === 'classic' && process.env.CAPTURE_ANIMAL_VARIANTS) {
              const art = host.locator(
                '.splendor-mobile-market-card .splendor-mobile-card-art',
              );
              const positions = await art.evaluateAll((elements) =>
                elements.map((element) => [
                  element.style.getPropertyValue('--art-x'),
                  element.style.getPropertyValue('--art-y'),
                ]),
              );
              for (const offset of [0, 12]) {
                await art.evaluateAll(
                  (elements, start) =>
                    elements.forEach((element, index) => {
                      const id = (start + index) % 16;
                      element.style.setProperty('--art-x', String(id % 4));
                      element.style.setProperty(
                        '--art-y',
                        String(Math.floor(id / 4)),
                      );
                    }),
                  offset,
                );
                await host.locator('.splendor-mobile-market').screenshot({
                  path: path.join(
                    process.env.SKIN_SCREENSHOT_DIR,
                    `animal-variants-${offset}.png`,
                  ),
                });
              }
              await art.evaluateAll(
                (elements, saved) =>
                  elements.forEach((element, index) => {
                    element.style.setProperty('--art-x', saved[index][0]);
                    element.style.setProperty('--art-y', saved[index][1]);
                  }),
                positions,
              );
            }
          }
        }
        console.log(`PASS ${skin} ${width}x${height}`);
      }
      await checkCompactMarket(host, skin);
      assert.deepEqual(
        await host
          .locator('.splendor-mobile-market-card')
          .evaluateAll((nodes) => nodes.map((node) => node.dataset.fxCard)),
        initialIds,
      );
    }

    await host.setViewportSize({ width: 320, height: 800 });
    await host.getByLabel('牌桌皮肤').selectOption('original');
    // Leave tier one selected for the reservation and purchase checks below.
    for (const tier of [3, 2, 1]) {
      const face = host
        .locator(`.splendor-mobile-market-card.is-level-${tier}`)
        .first();
      const expected = cards[await face.getAttribute('data-fx-card')];
      await face.click();
      const selectedImage = await host
        .locator('.splendor-selected-card-detail img')
        .evaluate((img) => img.src);
      checkLandscape(`url("${selectedImage}")`, expected);
    }
    const card = host
      .locator('.splendor-mobile-market-card.is-level-1')
      .first();
    const id = await card.getAttribute('data-fx-card');
    await host.getByLabel('牌桌皮肤').selectOption('classic');
    assert.equal(await card.getAttribute('aria-pressed'), 'true');
    assert.equal(
      await host
        .locator('.splendor-mobile-confirm-row .is-reserve')
        .isVisible(),
      true,
    );
    assert.equal(
      await host.locator('.splendor-selected-card-detail').count(),
      0,
    );
    await host.getByLabel('牌桌皮肤').selectOption('original');
    await host.locator('.splendor-selected-card-detail').waitFor();
    await host.locator('.splendor-mobile-confirm-row .is-reserve').click();
    const reserved = host
      .locator('.splendor-mobile-reserved.is-level-1')
      .first();
    await reserved.waitFor();
    const hostReserveCount = guest.locator('[data-fx-reserve="0"]');
    await hostReserveCount.filter({ hasText: '1/3' }).waitFor();
    assert.equal(await hostReserveCount.textContent(), '1/3');
    assert.equal(await host.locator('.splendor-card-flight').count(), 0);
    const reservedFace = await reserved.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        image: style.backgroundImage,
        sizes: style.backgroundSize.split(/,\s*/),
      };
    });
    checkLandscape(reservedFace.image, cards[id]);
    // Chromium may expand one background-size across the gradient and scene.
    for (const size of reservedFace.sizes) assert.equal(size, 'cover');
    await host.getByLabel('牌桌皮肤').selectOption('classic');
    await host.reload();
    await host.locator('.splendor-mobile-market-card').first().waitFor();
    assert.equal(await host.getByLabel('牌桌皮肤').inputValue(), 'classic');
    assert.equal(
      await host.locator('.splendor-mobile-reserved.has-original-art').count(),
      0,
    );
    const reservedArt = host
      .locator(
        '.splendor-mobile-reserved:not(.is-empty) .splendor-mobile-reserved-art',
      )
      .first();
    assert.equal(await reservedArt.isVisible(), true);
    const savedArt = await reservedArt.evaluate((art) => ({
      image: getComputedStyle(art).backgroundImage,
      position: getComputedStyle(art).backgroundPosition,
    }));
    checkResourceAnimal(savedArt.image, savedArt.position, cards[id]);
    const reservedGem = await host
      .locator('.splendor-mobile-reserved-head > .splendor-mobile-bonus')
      .first()
      .evaluate((gem) => getComputedStyle(gem, '::before').backgroundImage);
    assert.ok(reservedGem.includes(`/${cards[id].color}.`), reservedGem);
    assert.equal(
      await host
        .locator('.splendor-mobile-reserved-head > b')
        .first()
        .textContent(),
      cards[id].points === 0 ? '' : String(cards[id].points),
    );
    const reservedStripe = await reservedArt.evaluate((art) => {
      const style = getComputedStyle(art.parentElement, '::before');
      return { display: style.display, content: style.content };
    });
    assert.ok(
      reservedStripe.display === 'none' ||
        ['none', 'normal'].includes(reservedStripe.content),
    );
    if (process.env.SKIN_SCREENSHOT_DIR) {
      await host.setViewportSize({ width: 390, height: 844 });
      await host.screenshot({
        path: path.join(
          process.env.SKIN_SCREENSHOT_DIR,
          '390-classic-reserved.png',
        ),
        fullPage: true,
      });
    }
    assert.equal(await guest.getByLabel('牌桌皮肤').inputValue(), 'original');
    await guest.emulateMedia({ reducedMotion: 'no-preference' });
    for (const color of ['red', 'blue', 'green'])
      await guest
        .locator(`.splendor-mobile-supply .splendor-mobile-gem.is-${color}`)
        .click();
    await guest.locator('.splendor-mobile-confirm-row .is-confirm').click();
    await guest.waitForFunction(() =>
      ['red', 'blue', 'green'].every((color) => {
        const token = document.querySelector('.splendor-fx-token.is-' + color);
        return (
          token &&
          getComputedStyle(token, '::before').backgroundImage.includes(
            '/' + color + '.',
          )
        );
      }),
    );
    await guest.emulateMedia({ reducedMotion: 'reduce' });
    await guest.waitForFunction(
      () =>
        document.querySelector(
          '.splendor-mobile-self .splendor-mobile-gem.is-red strong',
        )?.textContent === '1',
    );
    assert.equal(
      await guest
        .locator('.splendor-mobile-self .splendor-mobile-gem.is-red')
        .getAttribute('data-stack'),
      '1',
    );
    const next = pages[2] || host;
    if (playerCount === 4) {
      await guest.setViewportSize({ width: 320, height: 800 });
      await guest.emulateMedia({ reducedMotion: 'no-preference' });
    }
    await next.setViewportSize({ width: 320, height: 800 });
    const reservedBefore = await next
      .locator('.splendor-mobile-reserved:not(.is-empty)')
      .count();
    const blindDeck = next.locator('.splendor-mobile-tier-label.is-level-1');
    const deckBefore = Number(await blindDeck.getAttribute('data-remaining'));
    const spriteColumn = (deck) =>
      deck
        .locator('.splendor-mobile-tier-sprite')
        .evaluate((element) =>
          Number.parseFloat(getComputedStyle(element).backgroundPositionX),
        );
    const columnBefore = await spriteColumn(blindDeck);
    const paperWidth = (deck) =>
      deck
        .locator('.splendor-mobile-tier-sprite')
        .evaluate((el) =>
          Number.parseFloat(getComputedStyle(el, '::before').width),
        );
    const edgeBefore = await paperWidth(blindDeck);
    await blindDeck.click();
    await next.waitForFunction(
      (count) =>
        document.querySelectorAll('.splendor-mobile-reserved:not(.is-empty)')
          .length === count,
      reservedBefore + 1,
    );
    await next.waitForFunction(
      (count) =>
        document.querySelector('.splendor-mobile-tier-label.is-level-1')
          ?.dataset.remaining === String(count),
      deckBefore - 1,
    );
    const columnAfter = await spriteColumn(blindDeck);
    if (playerCount === 2) {
      assert.ok((await paperWidth(blindDeck)) < edgeBefore);
    }
    assert.ok(
      Math.abs(
        ((columnBefore - columnAfter) * (DECKS[0].length - 4)) / 100 - 1,
      ) < 0.01,
    );
    const stateFile = path.join(
      storage,
      createHash('sha256').update(matchID).digest('hex'),
    );
    if (playerCount === 2) await checkCardMotion(host, guest, stateFile);
    if (playerCount === 4) {
      await holdOpponentPreview(guest, 2);
      for (const page of [pages[3], host]) {
        const before = await page
          .locator('.splendor-mobile-reserved:not(.is-empty)')
          .count();
        await page.locator('.splendor-mobile-tier-label.is-level-1').click();
        await page.waitForFunction(
          (count) =>
            document.querySelectorAll(
              '.splendor-mobile-reserved:not(.is-empty)',
            ).length === count,
          before + 1,
        );
        await holdOpponentPreview(guest, page === host ? 0 : 3);
      }
      await checkConcurrentPreviews(guest);
      await guest.setViewportSize({ width: 390, height: 844 });
      await guest
        .locator('.splendor-mobile-supply .splendor-mobile-gem.is-white')
        .click();
      await guest
        .locator('.splendor-mobile-supply .splendor-mobile-gem.is-white')
        .click();
      await guest.locator('.splendor-mobile-confirm-row .is-confirm').click();
      await guest.waitForFunction(
        () =>
          document.querySelector(
            '.splendor-mobile-self .splendor-mobile-gem.is-white',
          )?.dataset.stack === '2',
      );
      const whiteStack = guest.locator(
        '.splendor-mobile-self .splendor-mobile-gem.is-white',
      );
      assert.notEqual(
        await whiteStack.evaluate(
          (element) => getComputedStyle(element, '::after').boxShadow,
        ),
        'none',
      );
      await guest.getByLabel('牌桌皮肤').selectOption('classic');
      if (process.env.SKIN_SCREENSHOT_DIR) {
        await guest.evaluate(() =>
          window.scrollTo(0, document.documentElement.scrollHeight),
        );
        await guest.screenshot({
          path: path.join(
            process.env.SKIN_SCREENSHOT_DIR,
            '390-classic-owned.png',
          ),
          fullPage: true,
        });
        await guest.locator('.splendor-mobile-self').screenshot({
          path: path.join(process.env.SKIN_SCREENSHOT_DIR, 'self-classic.png'),
        });
      }

      // Leave a single card in the isolated test match and draw it for real.
      let state = await readSavedTurn(stateFile, '2');
      assert.ok(state.value.G.decks[0].length > 1);
      state.value.G.decks[0] = state.value.G.decks[0].slice(0, 1);
      state.value._stateID += 1;
      writeFileSync(stateFile, JSON.stringify(state));

      const lastPlayer = pages[2];
      await lastPlayer.setViewportSize({ width: 390, height: 844 });
      await lastPlayer.reload();
      await lastPlayer.getByLabel('牌桌皮肤').selectOption('classic');
      const lastDeck = lastPlayer.locator(
        '.splendor-mobile-tier-label.is-level-1',
      );
      await lastDeck.waitFor();
      assert.equal(await lastDeck.getAttribute('data-remaining'), '1');
      assert.equal(await lastDeck.isEnabled(), true);
      const { width: lastWidth } = await lastDeck.boundingBox();
      assert.ok((await paperWidth(lastDeck)) < lastWidth * 0.05);
      assert.ok(
        Math.abs(
          ((await spriteColumn(lastDeck)) * (DECKS[0].length - 4)) / 100 - 1,
        ) < 0.01,
      );
      if (process.env.SKIN_SCREENSHOT_DIR) {
        await lastPlayer.locator('.splendor-mobile-market').screenshot({
          path: path.join(
            process.env.SKIN_SCREENSHOT_DIR,
            'market-classic-last.png',
          ),
        });
      }
      await lastDeck.click();
      await lastPlayer.waitForFunction(
        () =>
          document.querySelector('.splendor-mobile-tier-label.is-level-1')
            ?.dataset.remaining === '0',
      );
      assert.equal(await lastDeck.isDisabled(), true);
      assert.equal(
        await lastDeck.evaluate(
          (el) => getComputedStyle(el, '::after').backgroundImage,
        ),
        'none',
      );
      assert.equal(await spriteColumn(lastDeck), 0);
      assert.ok(
        await lastDeck.locator('.splendor-mobile-tier-sprite').isVisible(),
      );
      const emptyLabel = await lastDeck.getAttribute('aria-label');
      assert.ok(emptyLabel.includes('剩余0张'));
      if (process.env.SKIN_SCREENSHOT_DIR) {
        await lastPlayer.locator('.splendor-mobile-market').screenshot({
          path: path.join(
            process.env.SKIN_SCREENSHOT_DIR,
            'market-classic-empty.png',
          ),
        });
      }
      await lastPlayer.getByLabel('牌桌皮肤').selectOption('original');
      assert.equal(await spriteColumn(lastDeck), 0);
      await lastPlayer.setViewportSize({ width: 1366, height: 768 });
      assert.equal(
        await lastDeck.evaluate(
          (element) => getComputedStyle(element).backgroundImage,
        ),
        'none',
      );
      console.log(
        'PASS deck depth decreases, last card is reserved, and the empty slot remains visible',
      );

      // Use an isolated match with one owned, one near and two eligible nobles.
      state = await readSavedTurn(stateFile, '3');
      state.value.G.players[0].nobles = [NOBLES[9]];
      state.value.G.players[0].bonuses = {
        white: 0,
        blue: 4,
        green: 4,
        red: 3,
        black: 0,
        gold: 0,
      };
      state.value.G.nobles = [
        NOBLES[0],
        NOBLES[1],
        NOBLES[5],
        NOBLES[2],
        NOBLES[3],
      ];
      state.value.G.pending = 'noble';
      state.value.G.actionSeconds = 0;
      state.value.ctx.currentPlayer = '0';
      state.value.ctx.playOrderPos = 0;
      state.value._stateID += 1;
      writeFileSync(stateFile, JSON.stringify(state));

      await host.setViewportSize({ width: 390, height: 844 });
      await host.reload();
      await host.locator('.splendor-mobile-noble.is-near').first().waitFor();
      for (const skin of ['original', 'classic']) {
        await host.getByLabel('牌桌皮肤').selectOption(skin);
        for (const width of [320, 390, 621, 1366]) {
          await host.setViewportSize({ width, height: 900 });
          const nearNoble = host
            .locator('.splendor-mobile-noble.is-near')
            .first();
          const eligibleNoble = host
            .locator('.splendor-mobile-noble.is-eligible')
            .first();
          const near = await nearNoble.boundingBox();
          const eligible = await eligibleNoble.boundingBox();
          assert.ok(Math.abs(near.width / near.height - 1) < 0.03);
          assert.ok(Math.abs(eligible.width / eligible.height - 1) < 0.03);
          assert.equal(
            await nearNoble
              .locator('.splendor-mobile-noble-progress')
              .isVisible(),
            true,
          );
          assert.equal(await eligibleNoble.isEnabled(), true);
          assert.equal(
            await eligibleNoble
              .locator('.splendor-mobile-noble-action')
              .isVisible(),
            true,
          );
          if (skin === 'classic') {
            const [progress, cost] = await Promise.all([
              nearNoble
                .locator('.splendor-mobile-noble-progress')
                .boundingBox(),
              nearNoble.locator(':scope > .splendor-mobile-cost').boundingBox(),
            ]);
            assert.ok(
              progress.x >= near.x - 1 &&
                progress.x + progress.width <= near.x + near.width + 1,
            );
            assert.ok(
              progress.y >= near.y - 1 &&
                progress.y + progress.height <= cost.y + 1,
            );
          }
          if (width === 390 && process.env.SKIN_SCREENSHOT_DIR) {
            await host.locator('.splendor-mobile-nobles').screenshot({
              path: path.join(
                process.env.SKIN_SCREENSHOT_DIR,
                `nobles-states-${skin}.png`,
              ),
            });
          }
          const playerDetails =
            width <= 620
              ? host.getByRole('button', { name: /查看我的资源/ })
              : host.locator('.splendor-mobile-players > button.is-you');
          await playerDetails.click();
          const owned = host.locator('.splendor-dialog-noble').first();
          await owned.waitFor();
          const ownedBox = await owned.boundingBox();
          assert.ok(Math.abs(ownedBox.width / ownedBox.height - 1) < 0.03);
          if (skin === 'classic') {
            assert.equal(
              await animalPortrait(owned.locator('.splendor-dialog-noble-art')),
              '100% 100%',
            );
            assert.equal(
              await owned
                .locator('.splendor-dialog-noble-art')
                .evaluate((art) => getComputedStyle(art).mixBlendMode),
              'multiply',
            );
          }
          await host.getByRole('button', { name: '关闭资源详情' }).click();
        }
      }
      await host.getByLabel('牌桌皮肤').selectOption('classic');
      const market = host.locator('.splendor-mobile-market');
      const desktopViewport = host.viewportSize();
      const beforeClaim = await market.boundingBox();
      await host.setViewportSize({ width: 390, height: 844 });
      await host.emulateMedia({ reducedMotion: 'no-preference' });
      const claim = host.locator('.splendor-mobile-noble.is-eligible').first();
      const portrait = await animalPortrait(
        claim.locator('.splendor-mobile-noble-art'),
      );
      await claim.click();
      assert.equal(
        await animalPortrait(
          host.locator('.splendor-fx-noble .splendor-fx-card-art'),
        ),
        portrait,
      );
      await host
        .getByRole('button', { name: /查看我的资源.*2位贵族/ })
        .waitFor();
      await host.setViewportSize(desktopViewport);
      assert.equal(
        await animalPortrait(
          host.locator('.is-you .splendor-player-noble-badge').last(),
        ),
        portrait,
      );
      const afterClaim = await market.boundingBox();
      assert.equal(afterClaim.width, beforeClaim.width);
      console.log(
        'PASS square noble cards, player details, progress and claiming',
      );
    }
    const audioResponse = await fetch(`${base}/audio/common/your-turn.mp3`, {
      headers: { Cookie: cookie },
    });
    assert.equal(audioResponse.status, 200);
    assert.deepEqual(pageErrors, []);
    console.log(
      'PASS skin persistence, per-player isolation, selection, reserve, token taking and runtime audio',
    );
  } finally {
    if (browser) await browser.close();
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    const resolved = path.resolve(storage);
    const tempRoot = path.resolve(tmpdir());
    if (
      resolved.startsWith(tempRoot + path.sep) &&
      path.basename(resolved).startsWith('xcgame-skins-ui-')
    ) {
      rmSync(resolved, { recursive: true, force: true });
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
