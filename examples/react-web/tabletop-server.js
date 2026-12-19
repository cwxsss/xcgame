import {
  createReadStream,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
} from 'node:fs';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';
import { bodyParser } from '@koa/bodyparser';
import { INVALID_MOVE } from 'boardgame.io/core';
import { createMatch } from 'boardgame.io/internal';
import { Master } from 'boardgame.io/master';
import { FlatFile, Origins, Server, SocketIO } from 'boardgame.io/server';
import {
  nextDeadline,
  timeoutMove,
  withTimeoutControls,
} from './src/tabletop/shared/timeout-controls';
import { Splendor } from './src/tabletop/games/splendor/splendor';
import { chooseSplendorBotMove } from './src/tabletop/games/splendor/splendor-bots';
import { Gomoku } from './src/tabletop/games/gomoku/gomoku';
import { Xiangqi } from './src/tabletop/games/xiangqi/xiangqi';
import { Codenames } from './src/tabletop/games/codenames/codenames';
import { SillyKiller } from './src/tabletop/games/silly-killer/silly-killer';
import {
  chooseSillyKillerMove,
  nextSillyKillerBot,
  sillyKillerDelay,
} from './src/tabletop/games/silly-killer/bot';
import { LoveLetter } from './src/tabletop/games/love-letter/love-letter';
import { Rummikub } from './src/tabletop/games/rummikub/rummikub';
import { ImTheBoss } from './src/tabletop/games/im-the-boss/im-the-boss';
import { Lifeboat } from './src/tabletop/games/lifeboat/lifeboat';
import {
  DDZ_DEAL_STEP_MS,
  Doudizhu,
} from './src/tabletop/games/doudizhu/doudizhu';
import { createInteractionGate } from './src/tabletop/games/doudizhu/interactions';
import { Guandan } from './src/tabletop/games/guandan/guandan';
import { cardEngines } from './src/tabletop/shared/card-engines';
import { Mahjong } from './src/tabletop/games/mahjong/mahjong';
import { chooseMiniGameBotMove } from './src/tabletop/shared/mini-games-bots';
import { chooseDoudizhuMove } from './src/tabletop/games/doudizhu/bot';
import { registerTabletopVoice } from './tabletop-voice';
import { registerTabletopAccess } from './tabletop-access';
import { replayMatchID } from './tabletop-rematch';
import {
  consumeSeatRecovery,
  issueSeatRecovery,
} from './tabletop-seat-recovery';

import { setProofSigner } from './src/tabletop/shared/card-proof';
setProofSigner((payload) => {
  const salt = randomUUID();
  const digest = createHash('sha256')
    .update(JSON.stringify([salt, payload]))
    .digest('hex');
  return { salt, digest };
});

const isWaiting = (G) => Boolean(G && !G.started);

function fillBots(game) {
  return {
    client: false,
    move({ G, playerID }, seats, roles) {
      if (
        !isWaiting(G) ||
        playerID !== '0' ||
        G.bots?.length ||
        !Array.isArray(seats) ||
        !seats.length ||
        new Set(seats).size !== seats.length ||
        seats.some(
          (id) =>
            id === '0' ||
            Number(id) < 0 ||
            Number(id) >= (G.ready?.length ?? G.players?.length ?? 0),
        )
      ) {
        return INVALID_MOVE;
      }
      // One click must submit the same private choices as the Ready button.
      // If already ready, keep the request the host previously submitted.
      if (game.name === SillyKiller.name && !G.ready[0]) {
        const ready = game.phases.lobby.moves.readyUp;
        if (ready.move({ G, playerID }, roles) === INVALID_MOVE)
          return INVALID_MOVE;
      }
      G.bots = seats;
      G.ready[0] = true;
      for (const seat of seats) G.ready[Number(seat)] = true;
    },
  };
}

function withLobbyBots(game) {
  const controlled = withTimeoutControls(game);
  return {
    ...controlled,
    phases: {
      ...controlled.phases,
      lobby: {
        ...controlled.phases.lobby,
        moves: {
          ...game.phases.lobby.moves,
          fillBots: fillBots(game),
        },
      },
    },
  };
}

const games = [
  withLobbyBots(Splendor),
  withLobbyBots(Gomoku),
  withLobbyBots(Xiangqi),
  withLobbyBots(Codenames),
  withLobbyBots(SillyKiller),
  withLobbyBots(LoveLetter),
  withLobbyBots(Rummikub),
  withLobbyBots(ImTheBoss),
  withLobbyBots(Lifeboat),
  withLobbyBots(Doudizhu),
  withLobbyBots(Guandan),
  ...Object.values(cardEngines).map(({ Game }) => withLobbyBots(Game)),
  withLobbyBots(Mahjong),
];

const roomCode = /^[A-Za-z0-9_-]{1,80}$/;
const roomTimers = new Map();
// 未开始房间在无操作 5 分钟后自动销毁，避免僵尸房间长期占用磁盘与内存
const UNSTARTED_ROOM_TTL_MS = 5 * 60 * 1000;
let pruningUnstartedMatches = false;

async function pruneUnstartedMatches() {
  if (pruningUnstartedMatches) return 0;
  pruningUnstartedMatches = true;
  let removed = 0;
  const cutoff = Date.now() - UNSTARTED_ROOM_TTL_MS;
  try {
    for (const { name: gameName } of games) {
      const matches = await server.db.listMatches({
        gameName,
        where: { isGameover: false, updatedBefore: cutoff },
      });
      for (const matchID of matches) {
        const { metadata, state } = await server.db.fetch(matchID, {
          metadata: true,
          state: true,
        });
        const lastActive = metadata?.updatedAt ?? metadata?.createdAt ?? 0;
        if (!state?.G || !isWaiting(state.G) || lastActive > cutoff) {
          continue;
        }
        const timer = roomTimers.get(matchID);
        if (timer) {
          clearTimeout(timer);
          roomTimers.delete(matchID);
        }
        seatRecoveryRecords.delete(matchID);
        await server.db.wipe(matchID);
        removed++;
      }
    }
  } catch (error) {
    console.error('pruneUnstartedMatches failed:', error);
  } finally {
    pruningUnstartedMatches = false;
  }
  return removed;
}
// Recovery codes are short-lived secrets. Keep only their digests in this
// process so boardgame.io's public socket metadata can never expose them.
const seatRecoveryRecords = new Map();

function activeSeatRecoveryRecords(matchID, now = Date.now()) {
  const records = seatRecoveryRecords.get(matchID);
  if (!records) return {};
  const active = Object.fromEntries(
    Object.entries(records).filter(([, record]) => record?.expiresAt > now),
  );
  if (Object.keys(active).length) seatRecoveryRecords.set(matchID, active);
  else seatRecoveryRecords.delete(matchID);
  return active;
}

setInterval(() => {
  const now = Date.now();
  for (const matchID of seatRecoveryRecords.keys()) {
    activeSeatRecoveryRecords(matchID, now);
  }
}, 60_000).unref();

function runGameMove(gameName, matchID, state, { playerID, name, args = [] }) {
  const master = new Master(
    games.find(({ name }) => name === gameName),
    server.db,
    server.transport.createTransportAPI(matchID),
  );
  return master.onUpdate(
    {
      type: 'MAKE_MOVE',
      payload: { type: name, args, playerID },
    },
    state._stateID,
    matchID,
    playerID,
  );
}

function botMove(gameName, state, checkOnly = false) {
  const { G } = state;
  const botPlayers = [
    ...new Set([...(G.bots ?? []), ...(G.autoPlayPlayers ?? [])]),
  ];
  if (!botPlayers.length || state.ctx.gameover || G.handResult) return null;
  const botState = G.autoPlayPlayers?.length
    ? { ...state, G: { ...G, bots: botPlayers } }
    : state;
  const activeG = botState.G;
  if (gameName === 'splendor' && activeG.pause?.status === 'paused')
    return null;
  if (isWaiting(activeG) && activeG.ready.every(Boolean))
    return { playerID: '0', name: 'startGame' };
  if (gameName === SillyKiller.name)
    return checkOnly
      ? nextSillyKillerBot(activeG)
      : chooseSillyKillerMove(activeG);
  if (gameName === 'doudizhu') {
    if (activeG.stage === 'double') {
      const id = botPlayers.find(
        (pid) => activeG.players[pid]?.doubleChoice == null,
      );
      return id == null ? null : chooseDoudizhuMove(activeG, id);
    }
    const pid = String(state.ctx.currentPlayer);
    if (!activeG.started || !botPlayers.includes(pid)) return null;
    return checkOnly || chooseDoudizhuMove(activeG, pid);
  }
  if (checkOnly && ['guandan', 'xiangqi'].includes(gameName))
    return (
      state.ctx.phase === 'play' &&
      !G.roundWinners &&
      botPlayers.includes(state.ctx.currentPlayer)
    );
  if (gameName === 'splendor') return chooseSplendorBotMove(botState);
  return chooseMiniGameBotMove(gameName, botState);
}

const botDelay = (gameName) => (gameName === 'holdem' ? 180 : 400);
function scheduleRoom(gameName, matchID, delay = botDelay(gameName)) {
  const due = Date.now() + delay;
  const previous = roomTimers.get(matchID);
  if (previous?.due <= due) return;
  if (previous) clearTimeout(previous.timer);
  const timer = setTimeout(async () => {
    roomTimers.delete(matchID);
    try {
      await server.transport.getMatchQueue(matchID).add(async () => {
        let { state } = await server.db.fetch(matchID, { state: true });
        if (!state || state.ctx.gameover) return;
        const { G, ctx } = state;
        if (gameName === SillyKiller.name && nextSillyKillerBot(G)) {
          const { metadata } = await server.db.fetch(matchID, {
            metadata: true,
          });
          const wait =
            (metadata?.updatedAt ?? 0) + sillyKillerDelay(G) - Date.now();
          if (wait > 0) {
            scheduleRoom(gameName, matchID, wait);
            return;
          }
        }
        // AI 首叫会让客户端收齐整手牌。按本次发牌的时间等待，重连不重新计时。
        if (
          gameName === 'doudizhu' &&
          G.started &&
          G.stage === 'bid' &&
          G.bids?.length === 0 &&
          G.bots?.includes(ctx.currentPlayer)
        ) {
          const { metadata } = await server.db.fetch(matchID, {
            metadata: true,
          });
          const duration =
            G.players[ctx.currentPlayer].hand.length * DDZ_DEAL_STEP_MS;
          const wait =
            (metadata?.updatedAt ?? 0) +
            duration +
            botDelay(gameName) -
            Date.now();
          if (wait > 0) {
            scheduleRoom(gameName, matchID, wait);
            return;
          }
        }
        const timedOut = nextDeadline(gameName, state.G) <= Date.now();
        const move = timedOut
          ? timeoutMove(gameName, state)
          : await botMove(gameName, state);
        if (move) {
          const before = state._stateID;
          await runGameMove(
            gameName,
            matchID,
            state,
            timedOut
              ? {
                  playerID: move.playerID,
                  name: 'resolveTimeout',
                  args: [move.name, move.args ?? []],
                }
              : move,
          );
          ({ state } = await server.db.fetch(matchID, { state: true }));
          if (!state || state.ctx.gameover || state._stateID <= before) return;
        }
        const delay = Math.min(
          nextDeadline(gameName, state.G) - Date.now(),
          // Scheduling only needs to know whether a bot can move. Avoid
          // running an equity simulation twice for the same poker decision.
          botMove(
            gameName,
            gameName === 'holdem'
              ? {
                  ...state,
                  G: { ...state.G, settings: { difficulty: 'normal' } },
                }
              : state,
            true,
          )
            ? botDelay(gameName)
            : Infinity,
        );
        if (Number.isFinite(delay))
          scheduleRoom(gameName, matchID, Math.max(1, delay));
      });
    } catch (error) {
      console.error('Could not advance game room:', error);
    }
  }, delay);
  roomTimers.set(matchID, { timer, due });
}

class TabletopTransport extends SocketIO {
  deleteMatchQueue(matchID) {
    const queue = this.perMatchQueue.get(matchID);
    if (!queue) return;
    void queue.onIdle().then(() => {
      if (
        this.perMatchQueue.get(matchID) === queue &&
        !this.roomInfo.has(matchID) &&
        !queue.pending &&
        !queue.size
      ) {
        super.deleteMatchQueue(matchID);
      }
    });
  }

  init(app, registeredGames, origins) {
    super.init(app, registeredGames, origins);
    for (const game of registeredGames) {
      this.io.of('/' + game.name).use((socket, next) => {
        const allowInteraction = ['doudizhu', 'paodekuai'].includes(game.name)
          ? createInteractionGate()
          : null;
        socket.use(async ([event, ...args], accept) => {
          // Transient table reactions do not advance the game or reschedule AI.
          if (event === 'chat') {
            if (allowInteraction?.(this.clientInfo.get(socket.id), args))
              accept();
            return;
          }
          if (event !== 'sync' && event !== 'update') return;
          const matchID = event === 'sync' ? args[0] : args[2];
          if (typeof matchID !== 'string' || !roomCode.test(matchID)) return;
          if (
            event === 'update' &&
            (args[0]?.type !== 'MAKE_MOVE' ||
              [
                'fillBots',
                'markActionTimeouts',
                'resolveTimeout',
                'cancelAutoPlay',
                'claimTimeout',
                'syncSeats',
                'recordSwap',
                'recordShuffle',
                'setAbandonVotes',
                'setPauseState',
                'abandonGame',
              ].includes(args[0].payload?.type) ||
              typeof args[3] !== 'string' ||
              args[0].payload?.playerID !== args[3])
          )
            return;
          try {
            const { metadata } = await app.context.db.fetch(matchID, {
              metadata: true,
            });
            if (metadata?.gameName === game.name) {
              accept();
              const move = event === 'update' ? args[0]?.payload : null;
              const passed =
                ['passTurn', 'restTurn', 'passDeal'].includes(move?.type) ||
                (move?.type === 'respondClaim' && move.args?.[0] === 'pass');
              scheduleRoom(game.name, matchID, passed ? 160 : undefined);
            }
          } catch (error) {
            console.error('Could not load room:', error);
          }
        });
        next();
      });
    }
  }
}

// 启动前隔离空文件或损坏的 JSON 存储文件，防止 node-persist 读取时炸毁整个服务进程
function quarantineCorruptStorageFiles(storageDir) {
  if (!storageDir) return;
  try {
    const entries = readdirSync(storageDir, { withFileTypes: true });
    const quarantineDir = join(storageDir, '.quarantine');
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue;
      const filePath = join(storageDir, entry.name);
      try {
        const info = statSync(filePath);
        if (info.size === 0) {
          throw new Error('empty storage file');
        }
        const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
        if (!parsed || typeof parsed.key !== 'string') {
          throw new Error('not a node-persist storage file');
        }
      } catch (err) {
        mkdirSync(quarantineDir, { recursive: true });
        renameSync(
          filePath,
          join(quarantineDir, `${entry.name}.${Date.now()}`),
        );
        console.warn(
          `quarantined corrupt storage file ${entry.name}: ${err.message}`,
        );
      }
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn('quarantineCorruptStorageFiles skipped:', err.message);
    }
  }
}

quarantineCorruptStorageFiles(process.env.FLATFILE_DIR);

const ROOM_ID_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function generateRoomID() {
  let code = '';
  for (let i = 0; i < 10; i++) {
    code += ROOM_ID_ALPHABET[randomInt(ROOM_ID_ALPHABET.length)];
  }
  return code;
}

const server = Server({
  // 房间队列和 FlatFile.chainRequest 已串行化同一房间及同一文件的写入。
  // 每次直接等待写盘，避免 node-persist 默认的每秒批处理挡住下一步。
  db: process.env.FLATFILE_DIR
    ? new FlatFile({ dir: process.env.FLATFILE_DIR, writeQueue: false })
    : undefined,
  games,
  uuid: generateRoomID,
  transport: new TabletopTransport({ notifyInvalidSeat: true }),
  origins: process.env.BOARDGAME_ORIGIN
    ? [process.env.BOARDGAME_ORIGIN]
    : [Origins.LOCALHOST],
  authenticateCredentials: (credentials, seat) =>
    Boolean(
      credentials && seat?.credentials && credentials === seat.credentials,
    ),
});
const tabletopVoiceService = registerTabletopVoice(
  server.transport.io,
  server.db,
);
registerTabletopAccess(server);
const webRoot = resolve(
  process.env.BOARDGAME_WEB_ROOT || resolve(__dirname, 'dist/tabletop'),
);
const gameNamesPattern = games.map((g) => g.name).join('|');
const matchPath = new RegExp(
  `^\\/games\\/(${gameNamesPattern})\\/([A-Za-z0-9_-]{1,80})(?:\\/([^/]+))?$`,
);
const listPath = new RegExp(`^\\/games(?:\\/(${gameNamesPattern}))?$`);
const parseRoomRequest = bodyParser({
  enableTypes: ['json'],
  jsonLimit: '2kb',
});

async function rematch(ctx, matchID) {
  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  const game = games.find(({ name }) => name === metadata?.gameName);
  if (!game || !state) ctx.throw(404);
  const { playerID, credentials } = ctx.request.body ?? {};
  if (
    typeof playerID !== 'string' ||
    !/^\d+$/.test(playerID) ||
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  ) {
    ctx.throw(403);
  }
  if (!state.ctx.gameover) ctx.throw(409);

  const nextMatchID = replayMatchID(matchID);
  let { metadata: nextMatch } = await server.db.fetch(nextMatchID, {
    metadata: true,
  });
  if (!nextMatch) {
    const { metadata: nextMetadata, initialState } = createMatch({
      game,
      numPlayers: state.ctx.numPlayers,
      unlisted: true,
      ...(['doudizhu', 'paodekuai'].includes(game.name)
        ? {
            setupData: {
              seconds: state.G.actionSeconds,
              ...state.G.options,
              ...state.G.settings,
            },
          }
        : {}),
    });
    for (const [id, seat] of Object.entries(metadata.players)) {
      if (seat.credentials) {
        nextMetadata.players[id] = {
          ...nextMetadata.players[id],
          name: seat.name,
          credentials: randomUUID(),
        };
      }
    }
    const bots = state.G.bots ?? [];
    initialState.G = {
      ...initialState.G,
      ...(state.G.actionSeconds != null
        ? { actionSeconds: state.G.actionSeconds }
        : {}),
      bots,
      ...(Array.isArray(initialState.G.ready)
        ? {
            ready: initialState.G.ready.map((_, index) =>
              bots.includes(String(index)),
            ),
          }
        : {}),
    };
    await server.db.createMatch(nextMatchID, {
      metadata: nextMetadata,
      initialState,
    });
    nextMatch = nextMetadata;
  }

  const seat = nextMatch.players[playerID];
  if (!seat?.credentials) ctx.throw(403);
  ctx.body = {
    matchID: nextMatchID,
    playerID,
    playerCredentials: seat.credentials,
  };
}

const publicMatchData = (matchID, metadata, state) => ({
  ...metadata,
  matchID,
  seatingOpen: isWaiting(state?.G) && !state?.G?.bots?.length,
  players: Object.values(metadata.players).map((player) => {
    const { credentials, ...publicPlayer } = player;
    return publicPlayer;
  }),
});

function clearSeatMetadata(seat) {
  const cleared = { ...seat };
  delete cleared.name;
  delete cleared.credentials;
  delete cleared.isConnected;
  delete cleared.data;
  return cleared;
}

async function shuffleSplendorSeats(ctx, matchID) {
  const { playerID, credentials } = ctx.request.body ?? {};
  if (typeof playerID !== 'string' || !/^\d+$/.test(playerID)) {
    ctx.throw(400, 'playerID is invalid');
  }
  if (playerID !== '0') {
    ctx.throw(403, '仅 1 号位房主可随机座位');
  }
  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (
    (metadata?.gameName !== 'splendor' && metadata?.gameName !== 'rummikub') ||
    !state
  )
    ctx.throw(404);
  if (!isWaiting(state.G) || state.G.bots?.length) {
    ctx.throw(409, '游戏已经开始，不能随机座位');
  }
  if (
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  ) {
    ctx.throw(403, 'Invalid credentials');
  }

  const occupiedIds = Object.entries(metadata.players ?? {})
    .filter(([, seat]) => Boolean(seat?.credentials))
    .map(([id]) => String(id));
  if (occupiedIds.length < 2) {
    ctx.throw(409, '至少需要 2 名已入座玩家才能随机座位');
  }

  const shuffled = [...occupiedIds];
  do {
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = randomInt(0, i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
  } while (shuffled.every((id, idx) => id === occupiedIds[idx]));

  const seatMap = {};
  const nextPlayers = { ...metadata.players };
  occupiedIds.forEach((targetId, idx) => {
    const sourceId = shuffled[idx];
    const sourceSeat = metadata.players[sourceId];
    const targetTemplate = metadata.players[targetId];
    seatMap[sourceId] = targetId;
    const updatedSeat = {
      ...targetTemplate,
      name: sourceSeat.name,
      credentials: sourceSeat.credentials,
    };
    if (sourceSeat.data !== undefined) updatedSeat.data = sourceSeat.data;
    else delete updatedSeat.data;
    delete updatedSeat.isConnected;
    nextPlayers[targetId] = updatedSeat;
  });

  const nextMetadata = { ...metadata, players: nextPlayers };
  const seq = randomUUID();
  try {
    await server.db.setMetadata(matchID, nextMetadata);
    const moveResult = await runGameMove('splendor', matchID, state, {
      playerID: '0',
      name: 'recordShuffle',
      args: [seatMap, seq],
    });
    if (moveResult?.error) throw new Error(moveResult.error);
  } catch (error) {
    await server.db.setMetadata(matchID, metadata);
    throw error;
  }

  const { metadata: updatedMetadata, state: updatedState } =
    await server.db.fetch(matchID, { metadata: true, state: true });
  server.transport.createTransportAPI(matchID).sendAll({
    type: 'matchData',
    args: [
      matchID,
      publicMatchData(matchID, updatedMetadata ?? nextMetadata, updatedState)
        .players,
    ],
  });
  ctx.body = { ok: true, playerID: seatMap[playerID] ?? playerID, seq };
}

async function renameMatchPlayer(ctx, gameName, matchID) {
  const { playerID, credentials, playerName } = ctx.request.body ?? {};
  const trimmed = typeof playerName === 'string' ? playerName.trim() : '';
  if (
    typeof playerID !== 'string' ||
    !/^\d+$/.test(playerID) ||
    !trimmed ||
    trimmed.length > 20
  ) {
    ctx.throw(400, '昵称长度需在 1–20 个字符之间');
  }
  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (metadata?.gameName !== gameName || !state) ctx.throw(404);
  if (!isWaiting(state.G)) {
    ctx.throw(409, '游戏已经开始，不能修改昵称');
  }
  if (state.G.ready?.[Number(playerID)]) {
    ctx.throw(409, '已准备状态下不能修改昵称');
  }
  if (
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  ) {
    ctx.throw(403, 'Invalid credentials');
  }

  const nextMetadata = {
    ...metadata,
    players: {
      ...metadata.players,
      [playerID]: {
        ...metadata.players[playerID],
        name: trimmed,
      },
    },
  };
  await server.db.setMetadata(matchID, nextMetadata);
  server.transport.createTransportAPI(matchID).sendAll({
    type: 'matchData',
    args: [matchID, publicMatchData(matchID, nextMetadata, state).players],
  });
  ctx.body = { ok: true, name: trimmed };
}

async function voteSplendorAbandon(ctx, matchID) {
  const { playerID, credentials, agree } = ctx.request.body ?? {};
  if (typeof playerID !== 'string' || !/^\d+$/.test(playerID)) {
    ctx.throw(400, 'playerID is invalid');
  }
  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (
    (metadata?.gameName !== 'splendor' && metadata?.gameName !== 'rummikub') ||
    !state
  )
    ctx.throw(404);
  if (!state.G.started || state.ctx.gameover) {
    ctx.throw(409, '当前不在对局中');
  }
  if (
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  ) {
    ctx.throw(403, 'Invalid credentials');
  }

  if (!agree) {
    await runGameMove('splendor', matchID, state, {
      playerID: '0',
      name: 'setAbandonVotes',
      args: [null],
    });
    ctx.body = { ok: true, abandoned: false };
    return;
  }

  const nextVotes = [
    ...new Set([...(state.G.abandonVotes ?? []), String(playerID)]),
  ];
  const onlineHumans = state.G.players
    .filter(
      (player) =>
        !state.G.bots?.includes(player.id) &&
        !state.G.afkPlayers?.includes(player.id) &&
        metadata.players?.[player.id]?.isConnected === true,
    )
    .map((player) => String(player.id));

  const allAgreed =
    onlineHumans.length === 0 ||
    onlineHumans.every((id) => nextVotes.includes(id));

  await runGameMove('splendor', matchID, state, {
    playerID: '0',
    name: allAgreed ? 'abandonGame' : 'setAbandonVotes',
    args: allAgreed ? [] : [nextVotes],
  });
  ctx.body = { ok: true, abandoned: allAgreed };
}

async function changeSplendorPause(ctx, matchID) {
  const { playerID, credentials, action } = ctx.request.body ?? {};
  if (typeof playerID !== 'string' || !/^\d+$/.test(playerID)) {
    ctx.throw(400, 'playerID is invalid');
  }
  if (!['request', 'agree', 'reject', 'cancel', 'resume'].includes(action)) {
    ctx.throw(400, '暂停操作无效');
  }
  let { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (metadata?.gameName !== 'splendor' || !state) ctx.throw(404);
  if (
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  ) {
    ctx.throw(403, 'Invalid credentials');
  }
  if (!state.G.started || state.ctx.gameover) ctx.throw(409, '当前不在对局中');

  // Resolve an already expired turn before handling the request, so a late
  // pause vote cannot hide a timeout from the room scheduler.
  if (nextDeadline('splendor', state.G) <= Date.now()) {
    await runGameMove('splendor', matchID, state, {
      playerID: state.ctx.currentPlayer,
      name: 'resolveTimeout',
      args: ['markActionTimeouts', []],
    });
    ({ state } = await server.db.fetch(matchID, { state: true }));
    if (!state || state.ctx.gameover) ctx.throw(409, '对局已结束');
  }

  const humans = state.G.players
    .map(({ id }) => String(id))
    .filter(
      (id) =>
        metadata.players?.[id]?.credentials &&
        !state.G.bots?.includes(id) &&
        !state.G.afkPlayers?.includes(id),
    );
  if (!humans.includes(playerID)) ctx.throw(403, '当前座位无法申请或确认暂停');

  const current = state.G.pause;
  let pause;
  if (action === 'request') {
    if (current) ctx.throw(409, '已有暂停申请');
    pause = {
      status: humans.length === 1 ? 'paused' : 'pending',
      requestedBy: playerID,
      approvals: [playerID],
      required: humans,
      ...(humans.length === 1 ? { pausedAt: Date.now() } : {}),
    };
  } else if (action === 'resume') {
    if (current?.status !== 'paused') ctx.throw(409, '对局尚未暂停');
    pause = null;
  } else {
    if (current?.status !== 'pending') ctx.throw(409, '没有待确认的暂停申请');
    if (action === 'cancel' && current.requestedBy !== playerID) {
      ctx.throw(403, '只有申请人可以撤回');
    }
    if (action === 'reject' || action === 'cancel') {
      pause = null;
    } else {
      const approvals = [...new Set([...current.approvals, playerID])];
      const agreed = humans.every((id) => approvals.includes(id));
      pause = {
        ...current,
        approvals,
        required: humans,
        status: agreed ? 'paused' : 'pending',
        ...(agreed ? { pausedAt: Date.now() } : {}),
      };
    }
  }

  const before = state._stateID;
  await runGameMove('splendor', matchID, state, {
    playerID: state.ctx.currentPlayer,
    name: 'setPauseState',
    args: [pause],
  });
  const { state: updated } = await server.db.fetch(matchID, { state: true });
  if (!updated || updated._stateID <= before)
    ctx.throw(409, '暂停状态更新失败');
  scheduleRoom('splendor', matchID);
  ctx.body = { ok: true, pause: updated.G.pause };
}

async function resolveMatchSeat(ctx, gameName, matchID) {
  const { credentials } = ctx.request.body ?? {};
  if (typeof credentials !== 'string' || !credentials) {
    ctx.throw(400, 'credentials is invalid');
  }
  const { metadata } = await server.db.fetch(matchID, { metadata: true });
  if (metadata?.gameName !== gameName) ctx.throw(404);
  const matched = Object.entries(metadata.players ?? {}).find(
    ([, seat]) => seat?.credentials && seat.credentials === credentials,
  );
  if (!matched) {
    ctx.throw(403, 'Seat credentials are no longer valid');
  }
  ctx.body = { playerID: String(matched[0]) };
}

async function swapSplendorSeats(ctx, matchID) {
  const { playerID, credentials } = ctx.request.body ?? {};
  if (typeof playerID !== 'string' || !/^\d+$/.test(playerID)) {
    ctx.throw(400, 'playerID is invalid');
  }
  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (
    (metadata?.gameName !== 'splendor' && metadata?.gameName !== 'rummikub') ||
    !state
  )
    ctx.throw(404);
  if (!isWaiting(state.G) || state.G.bots?.length) {
    ctx.throw(409, '游戏已经开始，不能交换座位');
  }
  const swap = state.G.seatSwap;
  if (!swap || swap.to !== playerID) {
    ctx.throw(409, '换座请求已失效');
  }
  if (
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  ) {
    ctx.throw(403, 'Invalid credentials');
  }

  const fromSeat = metadata.players[swap.from];
  const toSeat = metadata.players[swap.to];
  if (!fromSeat?.credentials || !toSeat?.credentials) {
    ctx.throw(409, '对方已离开座位');
  }

  const nextMetadata = {
    ...metadata,
    players: {
      ...metadata.players,
      [swap.from]: {
        ...fromSeat,
        name: toSeat.name,
        credentials: toSeat.credentials,
        ...(toSeat.data !== undefined ? { data: toSeat.data } : {}),
      },
      [swap.to]: {
        ...toSeat,
        name: fromSeat.name,
        credentials: fromSeat.credentials,
        ...(fromSeat.data !== undefined ? { data: fromSeat.data } : {}),
      },
    },
  };
  if (toSeat.data === undefined) delete nextMetadata.players[swap.from].data;
  if (fromSeat.data === undefined) delete nextMetadata.players[swap.to].data;
  delete nextMetadata.players[swap.from].isConnected;
  delete nextMetadata.players[swap.to].isConnected;

  const seq = randomUUID();
  try {
    await server.db.setMetadata(matchID, nextMetadata);
    const moveResult = await runGameMove('splendor', matchID, state, {
      playerID: '0',
      name: 'recordSwap',
      args: [swap.from, swap.to, seq],
    });
    if (moveResult?.error) throw new Error(moveResult.error);
  } catch (error) {
    await server.db.setMetadata(matchID, metadata);
    throw error;
  }

  const { metadata: updatedMetadata, state: updatedState } =
    await server.db.fetch(matchID, { metadata: true, state: true });
  server.transport.createTransportAPI(matchID).sendAll({
    type: 'matchData',
    args: [
      matchID,
      publicMatchData(matchID, updatedMetadata ?? nextMetadata, updatedState)
        .players,
    ],
  });
  ctx.body = {
    playerID: swap.from,
    playerCredentials: toSeat.credentials,
    seq,
  };
}

async function seatMatch(ctx, gameName, matchID) {
  const { playerID, credentials, targetID } = ctx.request.body ?? {};
  if (
    typeof playerID !== 'string' ||
    !/^\d+$/.test(playerID) ||
    (credentials !== undefined && typeof credentials !== 'string') ||
    !(targetID === null || typeof targetID === 'string') ||
    (typeof targetID === 'string' && !/^\d+$/.test(targetID))
  )
    ctx.throw(400, 'playerID, credentials and targetID are invalid');

  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (metadata?.gameName !== gameName || !state) ctx.throw(404);
  if (!isWaiting(state.G) || state.G.bots?.length)
    ctx.throw(409, '游戏已经开始，不能调整座位');

  const current = metadata.players[playerID];
  if (!current) ctx.throw(404, 'Player ' + playerID + ' not found');
  if (
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  )
    ctx.throw(403, 'Invalid credentials');

  // Seat 0 remains the room owner. startGame, AI fill and the lobby controls
  // intentionally use this stable identity for host-only operations.
  if (playerID === '0' && targetID !== '0') ctx.throw(409, '房主固定在1号位');
  if (targetID === playerID) {
    ctx.body = { playerID, playerCredentials: credentials };
    return;
  }

  const touchedSeats = [playerID];
  const nextMetadata = {
    ...metadata,
    players: { ...metadata.players },
  };
  let result;
  if (targetID === null) {
    nextMetadata.players[playerID] = clearSeatMetadata(current);
  } else {
    const target = metadata.players[targetID];
    if (!target) ctx.throw(404, 'Player ' + targetID + ' not found');
    if (target.name || target.credentials) ctx.throw(409, '目标座位已被占用');
    touchedSeats.push(targetID);
    const playerCredentials = await server.auth.generateCredentials(ctx);
    const moved = {
      ...target,
      name: current.name,
      credentials: playerCredentials,
    };
    if (current.data !== undefined) moved.data = current.data;
    delete moved.isConnected;
    nextMetadata.players[playerID] = clearSeatMetadata(current);
    nextMetadata.players[targetID] = moved;
    result = { playerID: targetID, playerCredentials };
  }

  try {
    await server.db.setMetadata(matchID, nextMetadata);
    const moveResult = await runGameMove(gameName, matchID, state, {
      playerID: '0',
      name: 'syncSeats',
      args: [touchedSeats],
    });
    if (moveResult?.error) throw new Error(moveResult.error);
  } catch (error) {
    await server.db.setMetadata(matchID, metadata);
    throw error;
  }
  const { metadata: updatedMetadata, state: updatedState } =
    await server.db.fetch(matchID, { metadata: true, state: true });
  server.transport.createTransportAPI(matchID).sendAll({
    type: 'matchData',
    args: [
      matchID,
      publicMatchData(matchID, updatedMetadata ?? nextMetadata, updatedState)
        .players,
    ],
  });
  ctx.body = result ?? { ok: true };
}

async function createSeatRecovery(ctx, gameName, matchID) {
  const { playerID, credentials, targetPlayerID } = ctx.request.body ?? {};
  if (
    typeof playerID !== 'string' ||
    !/^\d+$/.test(playerID) ||
    typeof credentials !== 'string' ||
    credentials.length > 256 ||
    (targetPlayerID !== undefined &&
      (typeof targetPlayerID !== 'string' || !/^\d+$/.test(targetPlayerID)))
  )
    ctx.throw(400, 'playerID and credentials are invalid');

  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (metadata?.gameName !== gameName || !state) ctx.throw(404);
  const actor = metadata.players[playerID];
  if (
    !actor?.name ||
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  )
    ctx.throw(403, 'Invalid credentials');

  const targetID = targetPlayerID ?? playerID;
  if (targetID !== playerID && !['splendor', 'rummikub'].includes(gameName))
    ctx.throw(403, '仅可为自己的座位生成回座密码');
  const targetPlayer = metadata.players[targetID];
  if (!targetPlayer?.name || typeof targetPlayer.credentials !== 'string') {
    ctx.throw(404, '未找到指定的玩家座位');
  }

  const issued = issueSeatRecovery(
    { ...metadata, _seatRecovery: activeSeatRecoveryRecords(matchID) },
    targetID,
    targetPlayer.credentials,
  );
  if (!issued) ctx.throw(500, '无法生成回座码');
  seatRecoveryRecords.set(matchID, issued.metadata._seatRecovery);
  ctx.body = {
    playerID: targetID,
    targetName: targetPlayer.name,
    recoveryCode: issued.recoveryCode,
    expiresAt: issued.expiresAt,
  };
}

async function recoverSeat(ctx, gameName, matchID) {
  const { recoveryCode } = ctx.request.body ?? {};
  if (typeof recoveryCode !== 'string' || recoveryCode.length > 64)
    ctx.throw(400, 'recoveryCode is invalid');
  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (metadata?.gameName !== gameName || !state) ctx.throw(404);
  const playerCredentials = await server.auth.generateCredentials(ctx);
  const consumed = consumeSeatRecovery(
    { ...metadata, _seatRecovery: activeSeatRecoveryRecords(matchID) },
    recoveryCode,
    playerCredentials,
  );
  if (!consumed) ctx.throw(403, '回座码无效或已过期');
  const previousCredentials =
    metadata.players?.[consumed.playerID]?.credentials;
  const { _seatRecovery, ...nextMetadata } = consumed.metadata;
  await server.db.setMetadata(matchID, nextMetadata);
  if (typeof previousCredentials === 'string') {
    server.transport.revokePlayer(
      matchID,
      consumed.playerID,
      previousCredentials,
    );
    tabletopVoiceService.disconnectPlayer(
      metadata.gameName,
      matchID,
      consumed.playerID,
      previousCredentials,
    );
  }
  if (Object.keys(_seatRecovery).length)
    seatRecoveryRecords.set(matchID, _seatRecovery);
  else seatRecoveryRecords.delete(matchID);
  const updated = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  server.transport.createTransportAPI(matchID).sendAll({
    type: 'matchData',
    args: [
      matchID,
      publicMatchData(matchID, updated.metadata ?? nextMetadata, updated.state)
        .players,
    ],
  });
  ctx.body = {
    playerID: consumed.playerID,
    playerCredentials,
  };
}

async function reclaimSeatByName(ctx, gameName, matchID) {
  const { playerName } = ctx.request.body ?? {};
  const trimmed = typeof playerName === 'string' ? playerName.trim() : '';
  if (!trimmed || trimmed.length > 20) {
    ctx.throw(400, '请输入有效昵称');
  }
  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (!metadata || metadata.gameName !== gameName || !state) {
    ctx.throw(404);
  }
  const bots = new Set((state.G?.bots ?? []).map(String));
  const targetEntry = Object.entries(metadata.players ?? {}).find(
    ([id, p]) =>
      !bots.has(String(id)) && String(p?.name ?? '').trim() === trimmed,
  );
  if (!targetEntry) {
    ctx.throw(404, `未在房间中找到昵称为「${trimmed}」的座位`);
  }
  const [targetID, targetPlayer] = targetEntry;
  const previousCredentials = targetPlayer?.credentials;
  const playerCredentials = await server.auth.generateCredentials(ctx);
  const nextPlayers = {
    ...metadata.players,
    [targetID]: {
      ...targetPlayer,
      credentials: playerCredentials,
    },
  };
  const nextMetadata = { ...metadata, players: nextPlayers };
  await server.db.setMetadata(matchID, nextMetadata);
  if (typeof previousCredentials === 'string') {
    server.transport.revokePlayer(matchID, targetID, previousCredentials);
    tabletopVoiceService.disconnectPlayer(
      gameName,
      matchID,
      targetID,
      previousCredentials,
    );
  }
  const updated = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  server.transport.createTransportAPI(matchID).sendAll({
    type: 'matchData',
    args: [
      matchID,
      publicMatchData(matchID, updated.metadata ?? nextMetadata, updated.state)
        .players,
    ],
  });
  ctx.body = {
    playerID: String(targetID),
    playerCredentials,
  };
}

server.app.use(async (ctx, next) => {
  let pathname;
  try {
    pathname = decodeURIComponent(ctx.path);
  } catch {
    ctx.throw(400);
  }
  if (pathname.includes('\0')) ctx.throw(400);

  if (/^\/games(?:\/|$)/i.test(pathname)) {
    ctx.set('Cache-Control', 'no-store');
    if (pathname !== ctx.path) ctx.throw(404);
    if (ctx.method === 'GET' && listPath.test(pathname)) return next();

    const route = matchPath.exec(pathname);
    if (!route) ctx.throw(404);
    const [, gameName, matchID, action] = route;
    if (ctx.method === 'POST' && matchID === 'create' && !action) return next();

    async function handleRoom() {
      const { metadata, state } = await server.db.fetch(matchID, {
        metadata: true,
        state: action === 'join' || (ctx.method === 'GET' && !action),
      });
      if (metadata?.gameName !== gameName) ctx.throw(404);
      if (action === 'join' && state?.G.bots?.length) ctx.throw(409);
      await next();
    }

    // The game owns seat readiness and secret information for the entire match.
    // Keeping an occupied seat bound to its credentials also enables reconnects.
    if (ctx.method === 'POST' && action === 'join') {
      return server.transport.getMatchQueue(matchID).add(handleRoom);
    }
    if (
      ctx.method === 'POST' &&
      gameName === 'splendor' &&
      action === 'shuffle-seats'
    ) {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => shuffleSplendorSeats(ctx, matchID)),
      );
    }
    if (ctx.method === 'POST' && action === 'rename') {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => renameMatchPlayer(ctx, gameName, matchID)),
      );
    }
    if (
      ctx.method === 'POST' &&
      gameName === 'splendor' &&
      action === 'vote-abandon'
    ) {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => voteSplendorAbandon(ctx, matchID)),
      );
    }
    if (
      ctx.method === 'POST' &&
      gameName === 'splendor' &&
      action === 'pause'
    ) {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => changeSplendorPause(ctx, matchID)),
      );
    }
    if (ctx.method === 'POST' && action === 'cancel-autoplay') {
      return parseRoomRequest(ctx, () =>
        server.transport.getMatchQueue(matchID).add(async () => {
          await resolveMatchSeat(ctx, gameName, matchID);
          const pid = ctx.body.playerID;
          const { state } = await server.db.fetch(matchID, { state: true });
          if (
            state &&
            !state.ctx.gameover &&
            state.G.autoPlayPlayers?.includes(pid)
          ) {
            // Use the active seat to submit this server move. The authenticated
            // owner can reclaim their own seat even between turns.
            await runGameMove(gameName, matchID, state, {
              playerID: state.ctx.currentPlayer,
              name: 'cancelAutoPlay',
              args: [pid],
            });
            scheduleRoom(gameName, matchID);
          }
          ctx.body = { ok: true };
        }),
      );
    }
    if (ctx.method === 'POST' && action === 'resolve-seat') {
      return parseRoomRequest(ctx, () =>
        resolveMatchSeat(ctx, gameName, matchID),
      );
    }
    if (ctx.method === 'POST' && action === 'seat') {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => seatMatch(ctx, gameName, matchID)),
      );
    }
    if (
      ctx.method === 'POST' &&
      gameName === 'splendor' &&
      action === 'swap-seats'
    ) {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => swapSplendorSeats(ctx, matchID)),
      );
    }
    if (ctx.method === 'POST' && action === 'seat-recovery-code') {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => createSeatRecovery(ctx, gameName, matchID)),
      );
    }
    if (ctx.method === 'POST' && action === 'recover-seat') {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => recoverSeat(ctx, gameName, matchID)),
      );
    }
    if (ctx.method === 'POST' && action === 'reclaim-seat') {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => reclaimSeatByName(ctx, gameName, matchID)),
      );
    }
    if (ctx.method === 'POST' && action === 'rematch') {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => rematch(ctx, matchID)),
      );
    }
    if (ctx.method === 'POST' && action === 'start-ai') {
      return parseRoomRequest(ctx, () =>
        server.transport.getMatchQueue(matchID).add(async () => {
          const { metadata, state } = await server.db.fetch(matchID, {
            metadata: true,
            state: true,
          });
          if (metadata?.gameName !== gameName || !state) ctx.throw(404);
          const playerID = '0';
          const credentials = ctx.request.body?.credentials;
          if (
            !(await server.auth.authenticateCredentials({
              playerID,
              credentials,
              metadata,
            }))
          )
            ctx.throw(403);
          if (!isWaiting(state.G)) ctx.throw(409);
          if (!state.G.bots?.length) {
            const empty = Object.values(metadata.players)
              .filter((seat) => !seat.credentials)
              .map((seat) => String(seat.id));
            if (!empty.length) ctx.throw(409);
            await runGameMove(gameName, matchID, state, {
              playerID,
              name: 'fillBots',
              args:
                gameName === SillyKiller.name
                  ? [empty, ctx.request.body.roles ?? []]
                  : [empty],
            });
            const { state: updated } = await server.db.fetch(matchID, {
              state: true,
            });
            if (updated?.G.bots?.length !== empty.length) ctx.throw(409);
          }
          scheduleRoom(gameName, matchID);
          ctx.body = { ok: true };
        }),
      );
    }
    if (ctx.method === 'GET' && !action) {
      const { metadata, state } = await server.db.fetch(matchID, {
        metadata: true,
        state: true,
      });
      if (metadata?.gameName !== gameName) ctx.throw(404);
      ctx.body = publicMatchData(matchID, metadata, state);
      return;
    }
    ctx.throw(404);
  }

  if (ctx.method !== 'GET' && ctx.method !== 'HEAD') return next();
  const file = resolve(
    webRoot,
    '.' + (pathname === '/' ? '/index.html' : pathname),
  );
  if (!file.startsWith(webRoot + sep)) return next();
  const info = await stat(file).catch((error) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  });
  if (!info?.isFile()) return next();
  ctx.type = extname(file) || 'application/octet-stream';
  ctx.length = info.size;
  ctx.set(
    'Cache-Control',
    basename(file) === 'index.html' ? 'no-cache' : 'public, max-age=86400',
  );
  if (ctx.method === 'GET') ctx.body = createReadStream(file);
  else ctx.status = 200;
});

server
  .run({
    host: process.env.HOST || '127.0.0.1',
    port: Number(process.env.PORT || 8000),
  })
  .then(async () => {
    const pruned = await pruneUnstartedMatches();
    if (pruned > 0) {
      console.log(`pruned ${pruned} unstarted room(s) older than 5m`);
    }
    setInterval(() => {
      void pruneUnstartedMatches();
    }, 60_000).unref();
    for (const { name: gName } of games) {
      const matches = await server.db.listMatches({
        gameName: gName,
        where: { isGameover: false },
      });
      for (const matchID of matches) {
        const { state } = await server.db.fetch(matchID, { state: true });
        if (
          (gName === SillyKiller.name && state?.G.bots?.length) ||
          (state?.ctx.phase === 'play' &&
            (state.G.autoPlayPlayers?.length ||
              Number.isFinite(nextDeadline(gName, state.G))))
        ) {
          scheduleRoom(gName, matchID);
        }
      }
    }
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
