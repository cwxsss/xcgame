const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtempSync, rmSync } = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');

const repo = path.resolve(__dirname, '..');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const event = (socket, name, ms = 20_000) =>
  once(socket, name, { signal: AbortSignal.timeout(ms) });

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function main() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const storage = mkdtempSync(path.join(os.tmpdir(), 'xcgame-autoplay-'));
  const babel = require.resolve('@babel/register', {
    paths: [require.resolve('@babel/node/package.json')],
  });
  const entry = path.join(repo, 'examples/react-web/tabletop-server.js');
  const game = path.join(
    repo,
    'examples/react-web/src/tabletop/games/guandan/guandan.js',
  );
  const bootstrap = `
    require(${JSON.stringify(babel)})({extensions:['.js','.ts'],presets:['@babel/preset-env'],plugins:['@babel/plugin-transform-modules-commonjs']});
    const { Guandan } = require(${JSON.stringify(game)});
    Guandan.phases.lobby.moves.setActionSeconds.move = ({ G }, seconds) => {
      G.actionSeconds = seconds;
    };
    require(${JSON.stringify(entry)});
  `;
  const server = spawn(process.execPath, ['-e', bootstrap], {
    cwd: repo,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(port),
      FLATFILE_DIR: storage,
      BOARDGAME_WEB_ROOT: path.join(repo, 'examples/react-web/dist/tabletop'),
      TABLETOP_ACCESS_PASSWORD: 'autoplay-test',
      TABLETOP_ACCESS_SECRET: 'autoplay-test-secret',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  server.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const sockets = [];
  try {
    for (let i = 0; i < 100; i++) {
      try {
        const response = await fetch(`${base}/access`);
        if (response.ok) break;
      } catch {
        // Wait for the temporary server to bind.
      }
      if (i === 99) throw new Error(`server start failed: ${stderr}`);
      await wait(100);
    }
    const gate = await fetch(`${base}/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'autoplay-test' }),
    });
    assert.equal(gate.status, 200);
    const cookie = gate.headers.get('set-cookie').split(';', 1)[0];
    const post = async (route, body, status = 200) => {
      const response = await fetch(base + route, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, status, route);
      return status === 200 ? response.json() : null;
    };
    const created = await post('/games/guandan/create', {
      numPlayers: 4,
      unlisted: true,
    });
    const matchID = created.matchID;
    const room = `/games/guandan/${matchID}`;
    const host = await post(`${room}/join`, {
      playerID: '0',
      playerName: '托管测试房主',
    });

    const socket = io(`${base}/guandan`, {
      extraHeaders: { Cookie: cookie },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      autoConnect: false,
    });
    sockets.push(socket);
    socket.on('connect_error', (error) =>
      console.error('socket connect_error:', error.message),
    );
    socket.on('error', (error) => console.error('socket error:', error));
    const connected = event(socket, 'connect');
    socket.connect();
    await connected;
    console.log('socket connected');
    let state;
    const sync = async () => {
      const next = event(socket, 'sync');
      socket.emit('sync', matchID, '0', host.playerCredentials);
      const [id, info] = await next;
      assert.equal(id, matchID);
      state = info.state;
      return state;
    };
    const move = async (name, args = []) => {
      if (!state) await sync();
      const previous = state._stateID;
      const next = event(socket, 'update');
      socket.emit(
        'update',
        {
          type: 'MAKE_MOVE',
          payload: {
            type: name,
            args,
            playerID: '0',
            credentials: host.playerCredentials,
          },
        },
        previous,
        matchID,
        '0',
      );
      const [, nextState] = await next;
      state = nextState;
      return state;
    };
    await sync();
    console.log('room joined', matchID);
    await move('setActionSeconds', [1]);
    console.log('timer configured');
    await post(`${room}/start-ai`, { credentials: host.playerCredentials });
    console.log('bots filled');
    await move('startGame');
    console.log('game started');

    const target = '0';
    let takeover;
    for (let i = 0; i < 100; i++) {
      await wait(250);
      await sync();
      if (state.G.autoPlayPlayers?.includes(target)) {
        takeover = state;
        break;
      }
    }
    assert.ok(takeover, '第四次超时后应进入托管');
    assert.ok(takeover.G.autoTimeouts?.[target] >= 4);

    let nonCurrentState = takeover;
    for (let i = 0; i < 20; i++) {
      if (String(nonCurrentState.ctx?.currentPlayer) !== target) break;
      await wait(100);
      nonCurrentState = await sync();
    }
    assert.notEqual(
      String(nonCurrentState.ctx?.currentPlayer),
      target,
      '取消托管测试应在目标玩家非当前回合时执行',
    );

    const cancelled = await post(`/games/guandan/${matchID}/cancel-autoplay`, {
      playerID: target,
      credentials: host.playerCredentials,
    });
    assert.equal(cancelled.ok, true);
    await sync();
    assert.ok(!state.G.autoPlayPlayers?.includes(target), '取消后应清除托管');
    assert.ok(!state.G.bots?.includes(target), '取消后不能写入永久 AI');
    console.log('autoplay takeover and cancellation passed', {
      matchID,
      timeoutCount: takeover.G.autoTimeouts[target],
    });
  } catch (error) {
    if (stderr) console.error('temporary server stderr:\n' + stderr);
    throw error;
  } finally {
    for (const socket of sockets) socket.disconnect();
    server.kill('SIGTERM');
    await Promise.race([once(server, 'exit'), wait(5000)]);
    rmSync(storage, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
