const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');

const repo = path.resolve(__dirname, '..');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function freePort() {
  const listener = net.createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

async function main() {
  const port = await freePort();
  const storage = mkdtempSync(path.join(os.tmpdir(), 'xcgame-routes-'));
  const babel = require.resolve('@babel/register', {
    paths: [require.resolve('@babel/node/package.json')],
  });
  const entry = path.join(repo, 'examples/react-web/tabletop-server.js');
  const bootstrap = `
    require(${JSON.stringify(babel)})({extensions:['.js','.ts'],presets:['@babel/preset-env'],plugins:['@babel/plugin-transform-modules-commonjs']});
    require(${JSON.stringify(entry)});
  `;
  const child = spawn(process.execPath, ['-e', bootstrap], {
    cwd: repo,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      FLATFILE_DIR: storage,
      BOARDGAME_WEB_ROOT: path.join(repo, 'examples/react-web/dist/tabletop'),
      TABLETOP_ACCESS_PASSWORD: 'routes-test',
      TABLETOP_ACCESS_SECRET: 'routes-test-secret',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const base = `http://127.0.0.1:${port}`;
  let targetSocket;
  try {
    for (let i = 0; i < 100; i++) {
      try {
        const ready = await fetch(base + '/access');
        if (ready.ok) break;
      } catch {
        // Server is still starting.
      }
      if (i === 99) throw new Error('server start failed: ' + stderr);
      await delay(100);
    }
    const access = await fetch(base + '/access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'routes-test' }),
    });
    assert.equal(access.status, 200);
    const cookie = access.headers.get('set-cookie').split(';', 1)[0];
    const create = () =>
      fetch(base + '/games/splendor/create-seat', {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestID: 'routes-test-request-01',
          playerName: '路由测试',
          numPlayers: 2,
        }),
      });
    const responses = await Promise.all([create(), create()]);
    assert.deepEqual(
      responses.map((response) => response.status),
      [200, 200],
    );
    const results = await Promise.all(
      responses.map((response) => response.json()),
    );
    assert.equal(results[0].matchID, results[1].matchID);
    assert.equal(results[0].playerCredentials, results[1].playerCredentials);
    const retried = await create();
    assert.equal(retried.status, 200);
    assert.deepEqual(await retried.json(), results[0]);
    const conflicting = await fetch(base + '/games/splendor/create-seat', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestID: 'routes-test-request-01',
        playerName: '另一个昵称',
        numPlayers: 2,
      }),
    });
    assert.equal(conflicting.status, 409);

    const lookup = await fetch(base + '/games/lookup/' + results[0].matchID, {
      headers: { Cookie: cookie },
    });
    assert.equal(lookup.status, 200);
    assert.deepEqual(await lookup.json(), {
      game: 'splendor',
      matchID: results[0].matchID,
    });

    const joined = await fetch(
      `${base}/games/splendor/${results[0].matchID}/join`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerID: '1', playerName: '路由测试' }),
      },
    );
    assert.equal(joined.status, 200);
    const second = await joined.json();
    const assisted = await fetch(
      `${base}/games/splendor/${results[0].matchID}/seat-recovery-code`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerID: '0',
          credentials: results[0].playerCredentials,
          targetPlayerID: '1',
        }),
      },
    );
    assert.equal(assisted.status, 200);
    const assistedCode = await assisted.json();
    const postAction = (action, data) =>
      fetch(`${base}/games/splendor/${results[0].matchID}/${action}`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
    const unauthorizedAssist = await fetch(
      `${base}/games/splendor/${results[0].matchID}/seat-recovery-code`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerID: '1',
          credentials: second.playerCredentials,
          targetPlayerID: '0',
        }),
      },
    );
    assert.equal(unauthorizedAssist.status, 403);

    targetSocket = io(`${base}/splendor`, {
      transports: ['polling'],
      extraHeaders: { Cookie: cookie },
    });
    await new Promise((resolve, reject) => {
      targetSocket.once('connect', resolve);
      targetSocket.once('connect_error', reject);
    });
    targetSocket.emit(
      'sync',
      results[0].matchID,
      '1',
      second.playerCredentials,
      2,
    );
    // Wait for the real connection flag instead of relying on a fixed delay.
    for (let attempt = 0; attempt < 40; attempt++) {
      const response = await fetch(
        `${base}/games/splendor/${results[0].matchID}`,
        { headers: { Cookie: cookie } },
      );
      const room = await response.json();
      if (room.players[1].isConnected) break;
      await delay(50);
    }
    const online = await postAction('seat-recovery-code', {
      playerID: '0',
      credentials: results[0].playerCredentials,
      targetPlayerID: '1',
    });
    assert.equal(online.status, 409);
    const transfer = await fetch(
      `${base}/games/splendor/${results[0].matchID}/transfer-host`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerID: '0',
          credentials: results[0].playerCredentials,
          targetID: '1',
        }),
      },
    );
    assert.equal(transfer.status, 200);
    assert.deepEqual(await transfer.json(), {
      ok: true,
      playerID: '1',
      playerCredentials: results[0].playerCredentials,
    });
    const transferredRoom = await fetch(
      `${base}/games/splendor/${results[0].matchID}`,
      { headers: { Cookie: cookie } },
    );
    assert.equal(transferredRoom.status, 200);
    const transferred = await transferredRoom.json();
    assert.equal(transferred.hostRevision, 1);

    const reclaim = await fetch(
      `${base}/games/splendor/${results[0].matchID}/reclaim-seat`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName: '路由测试' }),
      },
    );
    assert.equal(reclaim.status, 403);
    const revoked = await postAction('recover-seat', {
      recoveryCode: assistedCode.recoveryCode,
    });
    assert.equal(revoked.status, 403);
    const issued = await postAction('seat-recovery-code', {
      playerID: '1',
      credentials: results[0].playerCredentials,
    });
    assert.equal(issued.status, 200);
    const { recoveryCode } = await issued.json();
    const restored = await postAction('recover-seat', { recoveryCode });
    assert.equal(restored.status, 200);
    const recoveredSeat = await restored.json();
    assert.equal(recoveredSeat.playerID, '1');
    assert.notEqual(
      recoveredSeat.playerCredentials,
      results[0].playerCredentials,
    );
    const repeated = await postAction('recover-seat', { recoveryCode });
    assert.equal(repeated.status, 403);
    const former = await postAction('resolve-seat', {
      credentials: results[0].playerCredentials,
    });
    assert.equal(former.status, 403);
    console.log('tabletop server route checks passed');
  } finally {
    targetSocket?.close();
    if (child.exitCode === null && child.signalCode === null) child.kill();
    rmSync(storage, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
