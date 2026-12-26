import { games } from './game-catalog';
import { readSeat, request, roomPath } from './room-session';

const labels = {
  playCards: '出牌',
  passTurn: '过牌',
  restTurn: '休息',
  placeStone: '落子',
  movePiece: '走棋',
  move: '走棋',
  resign: '认输',
  requestUndo: '申请悔棋',
  bidLandlord: '叫抢地主',
  chooseDouble: '选择加倍',
  discardTile: '打牌',
  respondClaim: '响应',
  playCard: '出牌',
  drawCard: '摸牌',
  pass: '跳过',
  takeGems: '拿取宝石',
  reserveCard: '预留卡牌',
  buyCard: '购买卡牌',
  purchaseCard: '购买卡牌',
  chooseNoble: '选择贵族',
  startGame: '开局',
  nextHand: '下一局',
  nextRound: '下一轮',
  resolveTimeout: '超时处理',
  makeMove: '走棋',
  chooseFirst: '协商先手',
  respondUndo: '回应悔棋',
  passDeal: '过牌',
  chooseRob: '抢庄',
  chooseBet: '下注',
  showCards: '亮牌',
  declareSelfWin: '自摸',
  drawTile: '摸牌',
  endGuess: '结束猜词',
  giveClue: '给出线索',
  guessCard: '猜词',
  commitPlay: '提交牌组',
  proposeDeal: '提出交易',
  respondProposal: '回应交易',
  rowBoat: '划船',
  useSupply: '使用物资',
  enableAutoPlay: '开启托管',
  cancelAutoPlay: '取消托管',
  bet: '下注',
  fold: '弃牌',
  act: '行动',
};
const indexKey = (owner) =>
  'tabletop:journal:1:' + JSON.stringify(owner ?? null);
const memory = new Map();
const valid = (r) =>
  r &&
  Object.hasOwn(games, r.game) &&
  !games[r.game].externalPath &&
  typeof r.matchID === 'string' &&
  /^[A-Za-z0-9_-]{1,80}$/.test(r.matchID);

// 首页只解析索引。逐步记录时只写当前房间，避免每手牌重写其他 39 场回放。
const frameKey = (owner, id) => indexKey(owner) + ':frames:' + id;
function readList(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(data)) return data;
  } catch {
    /* 仅使用当前标签页 */
  }
  return [];
}
function writeList(key, rows) {
  try {
    if (rows === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(rows));
    memory.delete(key);
    return true;
  } catch {
    memory.set(key, rows ?? []);
    return false;
  }
}
export function readJournal(owner) {
  return readList(indexKey(owner))
    .filter(
      (r) =>
        valid(r) &&
        Number.isFinite(r.at) &&
        (!r.names || Array.isArray(r.names)) &&
        (!r.rounds || Array.isArray(r.rounds)),
    )
    .slice(0, 40);
}
export function readFrames(owner, id) {
  return readList(frameKey(owner, id))
    .filter(
      (f) =>
        f &&
        Number.isFinite(f.id) &&
        typeof f.action === 'string' &&
        (!f.grid || Array.isArray(f.grid)) &&
        (!f.cards || Array.isArray(f.cards)) &&
        (!f.fen || typeof f.fen === 'string'),
    )
    .slice(-200);
}
export function changeEntry(owner, id, change) {
  const rows = readJournal(owner)
    .map((r) => (r.matchID === id ? change(r) : r))
    .filter(Boolean);
  if (!rows.some((r) => r.matchID === id)) writeList(frameKey(owner, id), null);
  return writeList(indexKey(owner), rows);
}
export async function recentRooms(access, signal) {
  const rows = readJournal(access?.username)
    .filter(
      (r) => !access?.allowedGames || access.allowedGames.includes(r.game),
    )
    .slice(0, 6);
  return Promise.all(
    rows.map(async (r) => {
      const result = {
        game: r.game,
        matchID: r.matchID,
        at: r.at,
        canResume: false,
      };
      const seat = readSeat(r);
      if (r.finished || !seat?.credentials) return result;
      try {
        const info = await request(roomPath(r), undefined, signal);
        if (!info.gameover && !signal?.aborted) {
          const current = await request(
            roomPath(r) + '/resolve-seat',
            { credentials: seat.credentials },
            signal,
          );
          result.canResume = current?.playerID != null;
        }
      } catch {
        /* 离线、过期和已换设备的记录均不显示继续。 */
      }
      return result;
    }),
  );
}

// 只采集明确公开的字段。禁止写入 G、原始日志、动作参数和座位凭证。
export function publicFrame(game, { G, ctx, log, _stateID }) {
  const move = log?.findLast((item) => item.action?.type === 'MAKE_MOVE')
    ?.action?.payload;
  const frame = { id: _stateID, turn: ctx.turn, round: G.series?.round ?? 1 };
  if (game === 'silly-killer') {
    frame.action = '已投票 ' + (G.voteCount ?? 0) + ' 人';
  } else {
    const actor = /^\d+$/.test(move?.playerID)
      ? +move.playerID + 1 + ' 号 · '
      : '';
    frame.action = actor + (labels[move?.type] || '更新牌桌');
  }
  if (game === 'gomoku' && G.board) {
    frame.grid = G.board.map((row) =>
      row
        .map((x) => (x == null ? '.' : x === (G.blackID ?? '0') ? 'B' : 'W'))
        .join(''),
    );
    if (G.lastMove)
      frame.detail =
        '最近落子 · ' +
        (G.lastMove.row + 1) +
        ' 行 ' +
        (G.lastMove.col + 1) +
        ' 列';
  } else if (game === 'xiangqi') {
    frame.fen = G.fen?.split(' ')[0];
  } else if (game === 'splendor') {
    frame.detail = '声望 · ' + G.players.map((p) => p.points).join(' / ');
  } else if (['doudizhu', 'guandan', 'paodekuai'].includes(game)) {
    const counts = G.players.map((p) => p.handCount);
    if (counts.every(Number.isFinite))
      frame.detail = '余牌 · ' + counts.join(' / ');
    if (Array.isArray(G.lastPlayCards)) {
      frame.cards = G.lastPlayCards
        .map((c) => String(c.label ?? c.rank ?? c.value ?? ''))
        .filter(Boolean);
    }
  }
  if (ctx.gameover) frame.action = '对局结束';
  else if (G.handResult) frame.action = '本局结算';
  return frame;
}

export function recordTable(owner, game, state) {
  const { matchID, playerID, G, ctx, matchData } = state;
  if (!valid({ game, matchID }) || playerID == null || !state.isConnected)
    return;
  const rows = readJournal(owner);
  const previous = rows.find((r) => r.matchID === matchID);
  const result = ctx.gameover;
  if (previous?.finished && !result) return;
  let recorded = true;
  const playing = G.started || result;
  const entry = {
    game,
    matchID,
    at: Date.now(),
    finished: Boolean(result),
    saved: previous?.saved ?? false,
    steps: previous?.steps ?? 0,
    highlights: previous?.highlights ?? [],
    seat: String(playerID),
  };
  if (playing) {
    const frame = publicFrame(game, state);
    const frames = readFrames(owner, matchID);
    if (frames.at(-1)?.id > frame.id) return;
    const nextFrames = [...frames.filter((f) => f.id < frame.id), frame].slice(
      -200,
    );
    entry.steps = nextFrames.length;
    entry.highlights = entry.highlights.filter((id) => id >= nextFrames[0].id);
    recorded = writeList(frameKey(owner, matchID), nextFrames);
    entry.names = Array.from(
      { length: ctx.numPlayers },
      (_, i) =>
        matchData?.[i]?.name ||
        (G.bots?.includes(String(i)) ? 'AI ' : '') + (i + 1) + ' 号',
    );
    entry.totals = G.series?.totals?.filter(Number.isFinite);
    entry.rounds = G.series?.history
      ?.slice(-50)
      .map(({ round, scores, winners }) => ({ round, scores, winners }));
  }
  if (result) {
    const winners = (
      result.winners ?? (result.winner != null ? [result.winner] : [])
    ).map(String);
    entry.winners = winners;
    entry.result = result.abandoned
      ? '已中止'
      : result.draw
        ? '和局'
        : winners.length
          ? winners.includes(String(playerID))
            ? '胜利'
            : '落败'
          : '已结束';
    if (typeof result.reason === 'string')
      entry.reason = result.reason.slice(0, 100);
    if (game === 'splendor' && Array.isArray(result.scores)) {
      entry.totals = entry.names.map(
        (_, i) =>
          result.scores.find((s) => String(s.playerID) === String(i))?.points ??
          0,
      );
    }
  }
  const next = [entry, ...rows.filter((r) => r.matchID !== matchID)];
  // 避免无限增长，优先保留收藏。
  while (next.length > 40) {
    const index = next.findLastIndex((r) => !r.saved);
    const [removed] = next.splice(index > 0 ? index : next.length - 1, 1);
    writeList(frameKey(owner, removed.matchID), null);
  }
  return writeList(indexKey(owner), next) && recorded;
}
