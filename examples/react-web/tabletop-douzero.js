// Only loaded by the Node server. One lazy, local worker shares the three CPU
// models across rooms. Requests and responses are matched in FIFO order.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { chooseDoudizhuMove } from './src/tabletop/games/doudizhu/bot';
import { findAllDdzHints } from './src/tabletop/games/doudizhu/hands';

const roles = ['landlord', 'landlord_down', 'landlord_up'];
let worker;
let retryAfter = 0;

function startWorker() {
  const pyLauncher =
    !process.env.DOUZERO_PYTHON && process.platform === 'win32';
  const executable =
    process.env.DOUZERO_PYTHON || (pyLauncher ? 'py' : 'python3');
  const child = spawn(
    executable,
    [
      ...(pyLauncher ? ['-3'] : []),
      '-u',
      path.join(__dirname, 'douzero', 'worker.py'),
    ],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] },
  );
  const queue = [];
  let idle;
  let ready = false;
  let stopped = false;
  function stop(error) {
    if (stopped) return;
    stopped = true;
    worker = null;
    clearTimeout(idle);
    child.kill();
    if (error) {
      retryAfter = Date.now() + 60_000;
      console.warn('DouZero 暂不可用，回退到规则 AI。', error.message);
    }
    for (const pending of queue) pending.finish(null);
  }
  child.on('error', stop);
  child.stdin.on('error', stop);
  child.on('close', () => stop(new Error('worker exited')));
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    if (stopped) return;
    try {
      const reply = JSON.parse(line);
      if (!Number.isInteger(reply.index) || queue.length === 0) {
        stop(new Error(reply.error || 'invalid model response'));
        return;
      }
      ready = true;
      queue.shift().finish(reply.index);
      if (queue.length === 0) idle = setTimeout(stop, 120_000);
    } catch (error) {
      stop(error);
    }
  });
  return {
    stop,
    score(request) {
      if (stopped || queue.length >= 32) return null;
      clearTimeout(idle);
      return new Promise((resolve) => {
        const timer = setTimeout(
          () => stop(new Error('timeout')),
          ready ? 2000 : 10_000,
        );
        queue.push({
          finish(index) {
            clearTimeout(timer);
            resolve(index);
          },
        });
        child.stdin.write(JSON.stringify(request) + '\n');
      });
    },
  };
}

export function stopDouZero() {
  worker?.stop();
}

export function scoreDouZero(request) {
  if (Date.now() < retryAfter) return null;
  worker ??= startWorker();
  return worker.score(request);
}

export async function chooseDdzServerMove(G, playerID, score = scoreDouZero) {
  if (
    G.options?.botLevel !== 'douzero' ||
    G.wildRank != null ||
    G.stage !== 'play' ||
    !G.playHistory ||
    G.winners
  ) {
    return chooseDoudizhuMove(G, playerID);
  }
  const { hand } = G.players[playerID];
  const prev = G.lastPlayer === playerID ? null : G.lastPlay;
  const moves = findAllDdzHints(hand, prev, null, true);
  if (prev) moves.push([]);
  const rank = new Map(hand.map((card) => [card.id, card.rank]));
  // Never send a game state or opponents' hands across the worker boundary.
  const request = {
    role: roles[(Number(playerID) - Number(G.landlord) + 3) % 3],
    hand: hand.map((card) => card.rank),
    bottom: G.kitty.map((card) => card.rank),
    history: G.playHistory,
    legalActions: moves.map((ids) => ids.map((id) => rank.get(id))),
  };
  try {
    const index = await score(request);
    if (Number.isInteger(index) && index >= 0 && index < moves.length) {
      const ids = moves[index];
      if (ids.length) return { playerID, name: 'playCards', args: [ids] };
      // 模型建议过牌时复核收尾、拦截和低成本跟牌，沿用本轮合法候选。
      const responses = moves.slice(0, -1);
      if (
        responses.some((move) => move.length === hand.length) ||
        (playerID !== G.landlord && ['single', 'pair'].includes(prev.type))
      ) {
        return chooseDoudizhuMove(G, playerID, responses);
      }
      return { playerID, name: 'passTurn', args: [] };
    }
  } catch (error) {
    console.warn('DouZero 推理失败，回退到规则 AI。', error.message);
  }
  return chooseDoudizhuMove(G, playerID);
}
