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
import { localGames } from './src/tabletop/shared/game-catalog';
import { createScheduler } from './tabletop-scheduler';
import { createRoomCleanup } from './tabletop-lifecycle';
import { bodyParser } from '@koa/bodyparser';
import { INVALID_MOVE } from 'boardgame.io/core';
import { createMatch } from 'boardgame.io/internal';
import { FlatFile, Origins, Server, SocketIO } from 'boardgame.io/server';
import {
  nextDeadline,
  withTimeoutControls,
} from './src/tabletop/shared/timeout-controls';
import { Splendor } from './src/tabletop/games/splendor/splendor';
import { Gomoku } from './src/tabletop/games/gomoku/gomoku';
import { Xiangqi } from './src/tabletop/games/xiangqi/xiangqi';
import { Codenames } from './src/tabletop/games/codenames/codenames';
import { SillyKiller } from './src/tabletop/games/silly-killer/silly-killer';
import { LoveLetter } from './src/tabletop/games/love-letter/love-letter';
import { Rummikub } from './src/tabletop/games/rummikub/rummikub';
import { ImTheBoss } from './src/tabletop/games/im-the-boss/im-the-boss';
import { Lifeboat } from './src/tabletop/games/lifeboat/lifeboat';
import { Doudizhu } from './src/tabletop/games/doudizhu/doudizhu';
import { createInteractionGate } from './src/tabletop/games/doudizhu/interactions';
import { Guandan } from './src/tabletop/games/guandan/guandan';
import { cardEngines } from './src/tabletop/shared/card-engines';
import { Mahjong } from './src/tabletop/games/mahjong/mahjong';
import { registerTabletopVoice } from './tabletop-voice';
import { registerTabletopAccess } from './tabletop-access';
import { replayMatchID, rematchOptions } from './tabletop-rematch';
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
const gameRegistry = new Map(games.map((game) => [game.name, game]));
if (
  gameRegistry.size !== games.length ||
  gameRegistry.size !== localGames.length ||
  localGames.some((id) => !gameRegistry.has(id))
)
  throw new Error('游戏目录与服务端注册不匹配');

// The lobby can retry a create request after a lost response. Keep the
// operation idempotent for the lifetime of this server process so a retry
// cannot create a second room or consume another seat.
const createSeatRequests = new Map();
const CREATE_SEAT_REQUEST_TTL_MS = 10 * 60 * 1000;

function validCreateSeatRequestID(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(value);
}

function createSeatActor(ctx) {
  return String(
    ctx.state?.username ??
      ctx.cookies?.get?.('tabletop_entry') ??
      ctx.request.ip ??
      'anonymous',
  );
}

// isConnected is persisted by boardgame.io. Clear a stale flag left by a
// crashed process before the first cleanup pass. Live sockets will set it
// again through Master.onConnectionChange after the server starts.
async function resetPersistentConnectionFlags() {
  const matchIDs = await server.db.listMatches();
  for (const matchID of matchIDs) {
    const { metadata } = await server.db.fetch(matchID, { metadata: true });
    if (!metadata) continue;
    let changed = false;
    const players = Object.fromEntries(
      Object.entries(metadata.players ?? {}).map(([id, player]) => {
        if (player?.isConnected === true) {
          changed = true;
          return [id, { ...player, isConnected: false }];
        }
        return [id, player];
      }),
    );
    if (changed) await server.db.setMetadata(matchID, { ...metadata, players });
  }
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
  for (const [key, entry] of createSeatRequests)
    if (entry.expiresAt <= now) createSeatRequests.delete(key);
  for (const matchID of seatRecoveryRecords.keys()) {
    activeSeatRecoveryRecords(matchID, now);
  }
}, 60_000).unref();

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
                'enableAutoPlay',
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
const { runGameMove, scheduleRoom, cancelRoom } = createScheduler(
  server,
  gameRegistry,
);
const pruneRooms = createRoomCleanup({
  server,
  gameRegistry,
  onRemove(id) {
    cancelRoom(id);
    seatRecoveryRecords.delete(id);
    for (const [key, entry] of createSeatRequests)
      if (entry.matchID === id) createSeatRequests.delete(key);
  },
});
async function pruneUnstartedMatches() {
  try {
    const stats = await pruneRooms();
    if (stats && (stats.removed || process.env.TABLETOP_CLEANUP_STATS === '1'))
      console.info('Waiting room cleanup', stats);
  } catch (error) {
    console.error('pruneUnstartedMatches failed:', error);
  }
}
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

async function createSeat(ctx, gameName) {
  const { requestID, playerName, numPlayers, setupData } =
    ctx.request.body ?? {};
  const trimmed = typeof playerName === 'string' ? playerName.trim() : '';
  if (!validCreateSeatRequestID(requestID)) {
    ctx.throw(400, 'requestID must contain 8-128 letters, numbers, _ or -');
  }
  if (!trimmed || trimmed.length > 20) {
    ctx.throw(400, '昵称长度需在 1–20 个字符之间');
  }
  const game = gameRegistry.get(gameName);
  if (!game) ctx.throw(404, 'Game ' + gameName + ' not found');
  const count = numPlayers === undefined ? undefined : Number(numPlayers);
  if (
    count !== undefined &&
    (!Number.isInteger(count) ||
      (game.minPlayers && count < game.minPlayers) ||
      (game.maxPlayers && count > game.maxPlayers))
  ) {
    ctx.throw(400, 'Invalid numPlayers');
  }

  const requestKey = `${gameName}:${requestID}`;
  const requestSignature = JSON.stringify({
    actor: createSeatActor(ctx),
    playerName: trimmed,
    numPlayers: count,
    setupData: setupData ?? null,
  });
  let entry = createSeatRequests.get(requestKey);
  if (entry?.expiresAt <= Date.now()) {
    createSeatRequests.delete(requestKey);
    entry = undefined;
  }
  if (entry && entry.signature !== requestSignature) {
    ctx.throw(409, 'requestID 已用于其他建房请求');
  }
  if (!entry) {
    const operation = (async () => {
      const match = createMatch({
        game,
        numPlayers: count,
        setupData,
        unlisted: true,
      });
      if ('setupDataError' in match) ctx.throw(400, match.setupDataError);
      const matchID = generateRoomID();
      const playerCredentials = await server.auth.generateCredentials(ctx);
      const metadata = {
        ...match.metadata,
        updatedAt: Date.now(),
        players: {
          ...match.metadata.players,
          0: {
            ...match.metadata.players['0'],
            name: trimmed,
            credentials: playerCredentials,
          },
        },
      };
      await server.db.createMatch(matchID, {
        initialState: match.initialState,
        metadata,
      });
      return { matchID, playerID: '0', playerCredentials };
    })();
    entry = {
      signature: requestSignature,
      expiresAt: Date.now() + CREATE_SEAT_REQUEST_TTL_MS,
      promise: operation,
    };
    createSeatRequests.set(requestKey, entry);
    void operation.catch(() => {
      if (createSeatRequests.get(requestKey) === entry)
        createSeatRequests.delete(requestKey);
    });
  }
  ctx.body = await entry.promise;
  entry.matchID = ctx.body.matchID;
}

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
    const setupData = rematchOptions(
      game.name,
      state.G,
      Object.hasOwn(cardEngines, game.name),
    );
    const { metadata: nextMetadata, initialState } = createMatch({
      game,
      numPlayers: state.ctx.numPlayers,
      unlisted: true,
      ...(setupData ? { setupData } : {}),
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
      ...(state.G.stepSeconds != null
        ? { stepSeconds: state.G.stepSeconds }
        : {}),
      ...(state.G.totalSeconds != null
        ? { totalSeconds: state.G.totalSeconds }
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

const publicMatchData = (
  matchID,
  { counterUsage: _usage, ...metadata },
  state,
) => ({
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

// 记牌器可以在别人出牌时开关。与出牌共用房间队列，单独保存次数，
// 不产生游戏操作，也不重置当前玩家的时钟。
async function updateCounter(ctx, matchID) {
  const { credentials, playerID, round, open } = ctx.request.body ?? {};
  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (!['doudizhu', 'paodekuai'].includes(metadata?.gameName) || !state)
    ctx.throw(404);
  if (
    typeof playerID !== 'string' ||
    !/^[012]$/.test(playerID) ||
    !credentials ||
    credentials !== metadata.players[playerID]?.credentials
  )
    ctx.throw(403);
  if (open !== undefined && typeof open !== 'boolean') ctx.throw(400);
  const { G } = state;
  if (
    !G.started ||
    G.winners ||
    G.handResult ||
    G.winner != null ||
    state.ctx.gameover ||
    round !== G.series?.round
  )
    ctx.throw(409);
  const settings = metadata.gameName === 'paodekuai' ? G.settings : G.options;
  const limit = settings?.counterUses ?? 0;
  if (settings?.counterEnabled === false || !limit) ctx.throw(409);
  const usage =
    metadata.counterUsage?.round === round ? metadata.counterUsage : { round };
  const current = usage[playerID] ?? { used: 0, open: false };
  if (
    open !== undefined &&
    open !== current.open &&
    (!open || current.used < limit)
  ) {
    usage[playerID] = { open, used: current.used + Number(open) };
    await server.db.setMetadata(matchID, { ...metadata, counterUsage: usage });
  }
  const result = usage[playerID] ?? current;
  ctx.body = { round, open: result.open, remaining: limit - result.used };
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
    updatedAt: Date.now(),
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

function normalizeWaitingGame(value) {
  const normalized = JSON.parse(JSON.stringify(value));
  if (Array.isArray(normalized?.ready)) {
    normalized.ready = normalized.ready.map(() => false);
  }
  return normalized;
}

async function transferHost(ctx, gameName, matchID) {
  const { playerID, credentials, targetID } = ctx.request.body ?? {};
  if (
    playerID !== '0' ||
    typeof credentials !== 'string' ||
    typeof targetID !== 'string' ||
    !/^\d+$/.test(targetID) ||
    targetID === '0'
  ) {
    ctx.throw(400, 'playerID, credentials and targetID are invalid');
  }
  const { metadata, state, initialState } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
    initialState: true,
  });
  if (metadata?.gameName !== gameName || !state || !initialState)
    ctx.throw(404);
  if (
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  ) {
    ctx.throw(403, 'Invalid credentials');
  }
  if (!isWaiting(state.G) || state.G.bots?.length || state.ctx.gameover) {
    ctx.throw(409, '游戏已经开始，不能转让房主');
  }
  const host = metadata.players['0'];
  const target = metadata.players[targetID];
  if (
    !host?.name ||
    !host.credentials ||
    !target?.name ||
    !target.credentials
  ) {
    ctx.throw(409, '房主或目标座位未入座');
  }
  if (target.isConnected !== true) ctx.throw(409, '目标玩家当前不在线');
  if (!Array.isArray(state.G.ready) || state.G.ready.some(Boolean)) {
    ctx.throw(409, '双方必须在未准备状态下转让房主');
  }
  if (
    JSON.stringify(normalizeWaitingGame(state.G)) !==
    JSON.stringify(normalizeWaitingGame(initialState.G))
  ) {
    ctx.throw(409, '房间已有私选或准备状态，暂不能转让房主');
  }

  const nextPlayers = { ...metadata.players };
  nextPlayers['0'] = {
    ...target,
    id: host.id,
  };
  nextPlayers[targetID] = {
    ...host,
    id: target.id,
  };
  // Existing sockets must re-resolve their seat. Do not claim that an old
  // playerID is still connected after credentials changed owners.
  delete nextPlayers['0'].isConnected;
  delete nextPlayers[targetID].isConnected;
  const nextMetadata = {
    ...metadata,
    hostRevision: (metadata.hostRevision ?? 0) + 1,
    updatedAt: Date.now(),
    players: nextPlayers,
  };
  await server.db.setMetadata(matchID, nextMetadata);
  server.transport.revokePlayer(matchID, '0', host.credentials);
  server.transport.revokePlayer(matchID, targetID, target.credentials);
  tabletopVoiceService.disconnectPlayer(
    gameName,
    matchID,
    '0',
    host.credentials,
  );
  tabletopVoiceService.disconnectPlayer(
    gameName,
    matchID,
    targetID,
    target.credentials,
  );
  seatRecoveryRecords.delete(matchID);
  server.transport.createTransportAPI(matchID).sendAll({
    type: 'matchData',
    args: [matchID, publicMatchData(matchID, nextMetadata, state).players],
  });
  ctx.body = {
    ok: true,
    playerID: targetID,
    playerCredentials: host.credentials,
  };
}

async function takeoverSeat(ctx, gameName, matchID) {
  const { playerID, credentials, targetID = playerID } = ctx.request.body ?? {};
  if (
    playerID !== '0' ||
    typeof credentials !== 'string' ||
    typeof targetID !== 'string' ||
    !/^\d+$/.test(targetID) ||
    targetID === '0'
  ) {
    ctx.throw(400, '只有房主可以为其他座位开启托管');
  }
  const { metadata, state } = await server.db.fetch(matchID, {
    metadata: true,
    state: true,
  });
  if (metadata?.gameName !== gameName || !state) ctx.throw(404);
  if (
    !(await server.auth.authenticateCredentials({
      playerID,
      credentials,
      metadata,
    }))
  ) {
    ctx.throw(403, 'Invalid credentials');
  }
  const seat = metadata.players[targetID];
  if (!seat?.name || !seat.credentials) ctx.throw(404, '真人座位不存在');
  if (
    state.ctx.phase === 'play' &&
    !isWaiting(state.G) &&
    !state.ctx.gameover
  ) {
    if (state.G.bots?.includes(targetID)) ctx.throw(403, 'AI 座位不能托管');
    if (seat.isConnected === true) ctx.throw(409, '玩家当前在线，无需托管');
    if (!state.G.autoPlayPlayers?.includes(targetID)) {
      const before = state._stateID;
      await runGameMove(gameName, matchID, state, {
        playerID: state.ctx.currentPlayer,
        name: 'enableAutoPlay',
        args: [targetID],
      });
      const { state: updated } = await server.db.fetch(matchID, {
        state: true,
      });
      if (
        !updated ||
        updated._stateID <= before ||
        !updated.G.autoPlayPlayers?.includes(targetID)
      )
        ctx.throw(409, '托管状态更新失败');
    }
    scheduleRoom(gameName, matchID);
    ctx.body = { ok: true, playerID: targetID, autoPlay: true };
    return;
  }
  ctx.throw(409, '当前不在可托管的对局阶段');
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
  if (targetID !== playerID) {
    if (playerID !== '0') ctx.throw(403, '只有房主可以协助回座');
    if (targetPlayer.isConnected === true) {
      ctx.throw(409, '该玩家仍在线，不能代为生成回座码');
    }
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

server.app.use(async (ctx, next) => {
  let pathname;
  try {
    pathname = decodeURIComponent(ctx.path);
  } catch {
    ctx.throw(400);
  }
  if (pathname.includes('\0')) ctx.throw(400);

  const lookup = /^\/games\/lookup\/([A-Za-z0-9_-]{1,80})$/.exec(pathname);
  if (ctx.method === 'GET' && lookup) {
    const matchID = lookup[1];
    const { metadata } = await server.db.fetch(matchID, { metadata: true });
    const gameName = metadata?.gameName;
    if (!metadata || !games.some((game) => game.name === gameName)) {
      ctx.throw(404, 'Match ' + matchID + ' not found');
    }
    if (
      Array.isArray(ctx.state.allowedGames) &&
      !ctx.state.allowedGames.includes(gameName)
    ) {
      ctx.throw(403, '当前账号无权进入这个游戏');
    }
    ctx.body = { game: gameName, matchID };
    return;
  }

  if (/^\/games(?:\/|$)/i.test(pathname)) {
    ctx.set('Cache-Control', 'no-store');
    if (pathname !== ctx.path) ctx.throw(404);
    if (ctx.method === 'GET' && listPath.test(pathname)) return next();

    const route = matchPath.exec(pathname);
    if (!route) ctx.throw(404);
    const [, gameName, matchID, action] = route;
    if (ctx.method === 'POST' && matchID === 'create' && !action) return next();
    if (ctx.method === 'POST' && matchID === 'create-seat' && !action) {
      if (
        Array.isArray(ctx.state.allowedGames) &&
        !ctx.state.allowedGames.includes(gameName)
      ) {
        ctx.throw(403, '当前账号无权创建这个游戏');
      }
      return parseRoomRequest(ctx, () => createSeat(ctx, gameName));
    }

    async function handleRoom() {
      const { metadata, state } = await server.db.fetch(matchID, {
        metadata: true,
        state: action === 'join' || (ctx.method === 'GET' && !action),
      });
      if (metadata?.gameName !== gameName) ctx.throw(404);
      if (action === 'join' && state?.G.bots?.length) ctx.throw(409);
      await next();
      if (action === 'join' && ctx.status >= 200 && ctx.status < 300) {
        const { metadata: joinedMetadata } = await server.db.fetch(matchID, {
          metadata: true,
        });
        if (joinedMetadata && !joinedMetadata.gameover) {
          await server.db.setMetadata(matchID, {
            ...joinedMetadata,
            updatedAt: Date.now(),
          });
        }
      }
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
    if (
      ctx.method === 'POST' &&
      ['doudizhu', 'paodekuai'].includes(gameName) &&
      action === 'counter'
    ) {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => updateCounter(ctx, matchID)),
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
    if (ctx.method === 'POST' && action === 'transfer-host') {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => transferHost(ctx, gameName, matchID)),
      );
    }
    if (ctx.method === 'POST' && action === 'takeover') {
      return parseRoomRequest(ctx, () =>
        server.transport
          .getMatchQueue(matchID)
          .add(() => takeoverSeat(ctx, gameName, matchID)),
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
        ctx.throw(403, '昵称不能用于恢复座位，请使用一次性回座码'),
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
    await resetPersistentConnectionFlags();
    await pruneUnstartedMatches();
    setInterval(() => {
      void pruneUnstartedMatches();
    }, 60_000).unref();
    // Recover scheduler jobs with one metadata scan. The previous per-game
    // listMatches loop multiplied FlatFile key scans by the number of games.
    const matchIDs = await server.db.listMatches();
    for (const matchID of matchIDs) {
      const { metadata } = await server.db.fetch(matchID, { metadata: true });
      const gName = metadata?.gameName;
      if (
        !gName ||
        !games.some((game) => game.name === gName) ||
        metadata.gameover
      )
        continue;
      const { state } = await server.db.fetch(matchID, { state: true });
      if (
        state?.G.bots?.length ||
        (state?.ctx.phase === 'play' &&
          (state.G.autoPlayPlayers?.length ||
            Number.isFinite(nextDeadline(gName, state.G))))
      ) {
        scheduleRoom(gName, matchID);
      }
    }
  })
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
