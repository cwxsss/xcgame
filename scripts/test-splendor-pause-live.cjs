const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { io } = require('socket.io-client');

const repo = path.resolve(__dirname, '..');
const sockets = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let base;
let cookie;

async function request(route, body, expected = 200) {
  const response = await fetch(new URL(route, base), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  assert.equal(
    response.status,
    expected,
    `${route}: ${await response.clone().text()}`,
  );
  return response;
}

async function connect(matchID, seat) {
  const socket = io(`${base}/splendor`, {
    extraHeaders: { Cookie: cookie },
    transports: ['websocket'],
    forceNew: true,
    reconnection: false,
  });
  sockets.push(socket);
  await once(socket, 'connect', { signal: AbortSignal.timeout(8000) });
  return {
    socket,
    matchID,
    playerID: seat.playerID,
    playerCredentials: seat.playerCredentials,
  };
}

async function state(player) {
  const response = once(player.socket, 'sync', {
    signal: AbortSignal.timeout(8000),
  });
  player.socket.emit(
    'sync',
    player.matchID,
    player.playerID,
    player.playerCredentials,
  );
  const [, info] = await response;
  return info.state;
}

async function waitState(player, predicate) {
  for (let i = 0; i < 80; i++) {
    const current = await state(player);
    if (predicate(current)) return current;
    await sleep(100);
  }
  throw new Error('Timed out waiting for game state');
}

async function move(player, name, ...args) {
  const current = await state(player);
  const updated = once(player.socket, 'update', {
    signal: AbortSignal.timeout(8000),
  });
  player.socket.emit(
    'update',
    {
      type: 'MAKE_MOVE',
      payload: {
        type: name,
        args,
        playerID: player.playerID,
        credentials: player.playerCredentials,
      },
    },
    current._stateID,
    player.matchID,
    player.playerID,
  );
  await updated;
}

async function pause(
  player,
  action,
  expected = 200,
  credentials = player.playerCredentials,
) {
  const response = await request(
    `/games/splendor/${player.matchID}/pause`,
    {
      playerID: player.playerID,
      credentials,
      action,
    },
    expected,
  );
  return expected === 200 ? response.json() : null;
}

async function room(count) {
  const response = await request('/games/splendor/create', {
    numPlayers: count,
    unlisted: true,
  });
  const created = await response.json();
  return created.matchID;
}

async function join(matchID, id) {
  const response = await request(`/games/splendor/${matchID}/join`, {
    playerID: String(id),
    playerName: `测试玩家${id}`,
  });
  const seat = await response.json();
  return connect(matchID, seat);
}

async function run() {
  const gate = await request('/access', { password: 'pause-test' });
  cookie = gate.headers.get('set-cookie').split(';', 1)[0];

  const matchID = await room(3);
  let first = await join(matchID, 0);
  const second = await join(matchID, 1);
  const third = await join(matchID, 2);
  await move(first, 'readyUp');
  await move(second, 'readyUp');
  await move(third, 'readyUp');
  await move(first, 'startGame');
  await waitState(second, (s) => s.G.started && s.ctx.currentPlayer === '0');

  await pause(second, 'request');
  await move(first, 'takeGems', ['white', 'blue', 'green']);
  let current = await state(first);
  assert.equal(
    current.ctx.currentPlayer,
    '1',
    'play continues while approval is pending',
  );
  await pause(second, 'cancel');
  await move(second, 'takeGems', ['white', 'blue', 'green']);
  await move(third, 'takeGems', ['white', 'blue', 'green']);
  current = await state(first);
  assert.equal(current.ctx.currentPlayer, '0');

  first.socket.disconnect();
  let firstOffline = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    const response = await fetch(`${base}/games/splendor/${matchID}`, {
      headers: { Cookie: cookie },
    });
    const metadata = await response.json();
    firstOffline =
      metadata.players.find((player) => String(player.id) === '0')
        ?.isConnected === false;
    if (firstOffline) break;
    await sleep(50);
  }
  assert.equal(firstOffline, true, 'first player is reported offline');
  let result = await pause(second, 'request');
  assert.equal(result.pause.status, 'pending');
  assert.deepEqual(
    result.pause.required,
    ['0', '1', '2'],
    'disconnected human still votes',
  );
  result = await pause(third, 'agree');
  assert.equal(result.pause.status, 'pending');
  await pause(third, 'reject');
  current = await state(second);
  assert.equal(current.G.pause, null, 'rejection cancels request');
  await pause(second, 'request');
  await pause(second, 'cancel');
  current = await state(second);
  assert.equal(current.G.pause, null, 'requester can cancel');
  await pause(second, 'request', 403, 'invalid-credentials');
  await pause(second, 'request');
  await pause(third, 'agree');
  first = await connect(matchID, first);
  result = await pause(first, 'agree');
  assert.equal(result.pause.status, 'paused', 'all humans must agree');
  const frozen = await state(first);
  const frozenRemaining =
    frozen.G.actionDeadlines['0'] - frozen.G.pause.pausedAt;
  await sleep(1200);
  const attempted = await state(first);
  first.socket.emit(
    'update',
    {
      type: 'MAKE_MOVE',
      payload: {
        type: 'takeGems',
        args: [['white', 'blue', 'green']],
        playerID: '0',
        credentials: first.playerCredentials,
      },
    },
    attempted._stateID,
    matchID,
    '0',
  );
  first.socket.emit(
    'update',
    {
      type: 'MAKE_MOVE',
      payload: {
        type: 'setPauseState',
        args: [null],
        playerID: '0',
        credentials: first.playerCredentials,
      },
    },
    attempted._stateID,
    matchID,
    '0',
  );
  await sleep(300);
  const stillPaused = await state(first);
  assert.equal(stillPaused.G.pause.status, 'paused');
  assert.equal(stillPaused.ctx.currentPlayer, '0');
  assert.equal(
    stillPaused.G.actionDeadlines['0'],
    frozen.G.actionDeadlines['0'],
  );
  await pause(third, 'resume');
  const resumed = await state(first);
  assert.equal(resumed.G.pause, null);
  const resumedRemaining = resumed.G.actionDeadlines['0'] - Date.now();
  assert.ok(
    Math.abs(resumedRemaining - frozenRemaining) < 1000,
    'resume preserves remaining time',
  );
  await move(first, 'takeGems', ['white', 'blue', 'green']);
  current = await state(first);
  assert.equal(current.ctx.currentPlayer, '1');

  const botRoom = await room(2);
  const solo = await join(botRoom, 0);
  await request(`/games/splendor/${botRoom}/start-ai`, {
    credentials: solo.playerCredentials,
  });
  await waitState(solo, (s) => s.G.started);
  result = await pause(solo, 'request');
  assert.equal(
    result.pause.status,
    'paused',
    'single human pauses immediately',
  );
  await pause(solo, 'resume');
  await move(solo, 'takeGems', ['white', 'blue', 'green']);
  result = await pause(solo, 'request');
  assert.equal(result.pause.status, 'paused');
  const botPaused = await state(solo);
  assert.equal(botPaused.ctx.currentPlayer, '1', 'paused during AI turn');
  await sleep(1000);
  current = await state(solo);
  assert.equal(
    current._stateID,
    botPaused._stateID,
    'AI does not act while paused',
  );
  await pause(solo, 'resume');
  await waitState(solo, (s) => s.ctx.currentPlayer === '0');
  console.log(
    'splendor pause live checks passed: voting, offline seats, rejection, clock, blocked moves and AI',
  );
}

(async () => {
  const storage = mkdtempSync(path.join(tmpdir(), 'xcgame-pause-test-'));
  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  base = `http://127.0.0.1:${port}`;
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
      TABLETOP_ACCESS_PASSWORD: 'pause-test',
      TABLETOP_ACCESS_SECRET: 'pause-test-secret',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stderr.on('data', (chunk) => {
    output += chunk;
  });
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
    await run();
  } finally {
    sockets.forEach((socket) => socket.close());
    if (server.exitCode === null && server.signalCode === null) {
      const exited = once(server, 'exit');
      server.kill();
      await exited;
    }
    rmSync(storage, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
