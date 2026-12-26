import { games } from './game-catalog';

const roomCode = /^[A-Za-z0-9_-]{1,80}$/;
const seats = new Map();

export function readRoom() {
  const [, path, game, matchID, extra] = window.location.hash.split('/');
  return path === 'room' &&
    Object.hasOwn(games, game) &&
    !games[game].externalPath &&
    matchID &&
    !extra &&
    roomCode.test(matchID)
    ? { game, matchID }
    : null;
}

export function seatKey({ game, matchID }) {
  return `tabletop-seat:${game}:${matchID}`;
}

export function readSeat(room) {
  const key = seatKey(room);
  try {
    return seats.get(key) ?? JSON.parse(localStorage.getItem(key));
  } catch {
    return seats.get(key) ?? null;
  }
}

export function saveSeat(room, { playerID, playerCredentials }) {
  const key = seatKey(room);
  const seat = { playerID: String(playerID), credentials: playerCredentials };
  seats.set(key, seat);
  try {
    localStorage.setItem(key, JSON.stringify(seat));
  } catch {
    // The active tab can still play when browser storage is disabled.
  }
  return seat;
}

export function clearSeat(room, expectedCredentials) {
  const key = seatKey(room);
  if (
    !expectedCredentials ||
    seats.get(key)?.credentials === expectedCredentials
  )
    seats.delete(key);
  try {
    if (
      !expectedCredentials ||
      JSON.parse(localStorage.getItem(key))?.credentials === expectedCredentials
    ) {
      localStorage.removeItem(key);
    }
  } catch {
    // Storage can be unavailable in a private browsing context.
  }
}

const NICKNAME_KEY = 'tabletop-nickname';

const NICKNAME_PREFIXES = [
  '清风',
  '星海',
  '云端',
  '月影',
  '翡翠',
  '南山',
  '晓雾',
  '琥珀',
  '青衫',
  '长空',
  '听雪',
  '逐浪',
  '墨羽',
  '银杏',
  '初夏',
  '晚风',
  '松间',
  '流萤',
  '丹枫',
  '微光',
];
const NICKNAME_ROLES = [
  '旅人',
  '棋手',
  '剑客',
  '船长',
  '学者',
  '大师',
  '隐士',
  '少侠',
  '掌柜',
  '游侠',
  '大亨',
  '侦探',
  '诗人',
  '画师',
  '领主',
  '水手',
  '骑士',
  '狐狸',
  '熊猫',
  '飞鸟',
];
const NICKNAME_SOLO = [
  '小司',
  '文仙',
  '阿洛',
  '清欢',
  '星辰',
  '长安',
  '知秋',
  '南风',
  '望舒',
  '云深',
];

export function randomChineseNickname(current = '') {
  for (let i = 0; i < 8; i++) {
    const mode = Math.random();
    let candidate = '';
    if (mode < 0.2) {
      candidate =
        NICKNAME_SOLO[Math.floor(Math.random() * NICKNAME_SOLO.length)];
    } else if (mode < 0.85) {
      const p =
        NICKNAME_PREFIXES[Math.floor(Math.random() * NICKNAME_PREFIXES.length)];
      const r =
        NICKNAME_ROLES[Math.floor(Math.random() * NICKNAME_ROLES.length)];
      candidate = `${p}${r}`;
    } else {
      const p =
        NICKNAME_PREFIXES[Math.floor(Math.random() * NICKNAME_PREFIXES.length)];
      const r =
        NICKNAME_ROLES[Math.floor(Math.random() * NICKNAME_ROLES.length)];
      candidate = `快乐的${p}${r}`.slice(0, 6);
    }
    if (
      candidate.length >= 2 &&
      candidate.length <= 6 &&
      candidate !== current
    ) {
      return candidate;
    }
  }
  return '星海旅人';
}

export function readSavedNickname() {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveNickname(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return;
  try {
    localStorage.setItem(NICKNAME_KEY, trimmed);
  } catch {
    // 浏览器禁用本地存储时静默跳过，不影响正常游玩
  }
}

export function announceSeatLost(matchID, playerID, credentials, replaced) {
  window.dispatchEvent(
    new CustomEvent('tabletop-seat-revoked', {
      detail: { matchID, playerID, credentials, replaced },
    }),
  );
}

const conflicts = {
  join: '该座位已被占用或房间已满。已有座位请使用回座码。',
  seat: '座位状态已改变，请重新选择。',
  rematch: '对局尚未结束，暂时不能续局。',
  'start-ai': '当前没有可补位的空座，或游戏已开始。',
  'create-seat': '该开房请求已失效，请重新确认设置。',
  pause: '暂停状态已改变，请同步房间信息。',
  'recover-seat': '回座码已使用或已过期，请重新生成。',
  'transfer-host':
    '请先让所有人取消准备，确认目标在线，房间尚未补位且没有私选。',
  takeover: '玩家已在线或当前阶段不支持托管。',
  'seat-recovery-code': '只能协助离线的真人玩家回座。',
};

export async function request(path, data, signal) {
  const timeout = new AbortController();
  if (signal?.aborted) timeout.abort();
  const cancel = () => timeout.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const id = setTimeout(cancel, 15000);
  try {
    const response = await fetch(path, {
      signal: timeout.signal,
      cache: 'no-store',
      ...(data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          }),
    });
    if (!response.ok) {
      const action = path.split('/').pop();
      const messages = {
        400: '请检查房间信息后重试。',
        401: '登录已过期，请刷新页面并重新登录。',
        403:
          action === 'recover-seat'
            ? '回座码无效或已过期。'
            : '当前账号或座位没有操作权限。',
        404: '房间不存在或已过期，请核对房号或重新建房。',
        409: conflicts[action] ?? '房间状态已更新，请同步后重试。',
        429: '请求过于频繁，请稍后再试。',
      };
      throw Object.assign(
        new Error(
          messages[response.status] ?? '服务器暂时无法处理，请稍后重试。',
        ),
        { status: response.status },
      );
    }
    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError')
      throw new Error('连接超时，请检查网络后重试。');
    if (error instanceof TypeError)
      throw new Error('无法连接游戏厅，请检查网络后重试。');
    throw error;
  } finally {
    clearTimeout(id);
    signal?.removeEventListener('abort', cancel);
  }
}

export function roomPath({ game, matchID }) {
  return `/games/${game}/${matchID}`;
}

export function roomHash({ game, matchID }) {
  return `#/room/${game}/${matchID}`;
}

export function openRoom(room) {
  window.location.hash = roomHash(room);
}

export async function createSeat({ game, count, name, setupData, requestID }) {
  const joined = await request('/games/' + game + '/create-seat', {
    requestID,
    playerName: name.trim(),
    numPlayers: count,
    setupData,
  });
  const room = { game, matchID: joined.matchID };
  saveNickname(name);
  saveSeat(room, joined);
  openRoom(room);
}

export function invitationCode(input) {
  const raw = input.trim();
  if (/^\d{4}$/.test(raw))
    throw new Error('这是 4 位回座码。请先进入原房间，再选择恢复座位。');
  if (roomCode.test(raw)) return raw;
  try {
    const url = new URL(raw, window.location.origin);
    const match = /^#\/room\/[a-z0-9-]+\/([A-Za-z0-9_-]{1,80})$/.exec(url.hash);
    if (match && url.origin === window.location.origin) return match[1];
  } catch {
    /* 显示统一的输入提示。 */
  }
  throw new Error('请输入房间号或本站邀请链接。');
}

export async function joinByCode(value) {
  const matchID = invitationCode(value);
  const result = await request('/games/lookup/' + matchID);
  if (
    !Object.hasOwn(games, result.game) ||
    games[result.game].externalPath ||
    result.matchID !== matchID
  )
    throw new Error('没有找到这张游戏桌。');
  openRoom({ game: result.game, matchID });
}
