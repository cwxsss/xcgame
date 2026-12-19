import { cardCatalog } from './src/tabletop/shared/card-games';
import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { bodyParser } from '@koa/bodyparser';

const cookieName = 'tabletop_entry';
const adminCookieName = 'tabletop_admin';
const lifetime = 365 * 24 * 60 * 60;
const adminLifetime = 7 * 24 * 60 * 60;
const retryWindow = 10 * 60 * 1000;
const attemptsPerIP = 5;

const GAME_CATALOG = [
  { id: 'splendor', title: '宝石商人' },
  { id: 'avalon', title: '阿瓦隆' },
  { id: 'silly-killer', title: '笨蛋杀手' },
  { id: 'gomoku', title: '五子棋' },
  { id: 'xiangqi', title: '中国象棋' },
  { id: 'codenames', title: '行动代号' },
  { id: 'love-letter', title: '情书' },
  { id: 'rummikub', title: '拉密（以色列麻将）' },
  { id: 'im-the-boss', title: '我是大老板' },
  { id: 'lifeboat', title: '海浪求生' },
  { id: 'doudizhu', title: '斗地主' },
  { id: 'guandan', title: '掼蛋' },
  ...Object.entries(cardCatalog).map(([id, { title }]) => ({ id, title })),
  { id: 'mahjong', title: '经典麻将' },
];
const VALID_GAME_IDS = new Set(GAME_CATALOG.map((g) => g.id));

function sanitizeAllowedGames(value) {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) return null;
  const list = [];
  for (const item of value) {
    if (
      typeof item === 'string' &&
      VALID_GAME_IDS.has(item) &&
      !list.includes(item)
    ) {
      list.push(item);
    }
  }
  return list;
}

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function hashUserPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyUserPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const actual = scryptSync(password, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function generateInviteCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let raw = '';
  for (let i = 0; i < 8; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
  }
  return `XC-${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function registerTabletopAccess(server) {
  const password = process.env.TABLETOP_ACCESS_PASSWORD;
  if (!password) throw new Error('TABLETOP_ACCESS_PASSWORD is required');
  const adminUser = process.env.TABLETOP_ADMIN_USER || 'chuais';
  const adminPassword = process.env.TABLETOP_ADMIN_PASSWORD || '1camwsrf';
  const adminUserDigest = digest(adminUser);
  const adminPasswordDigest = digest(adminPassword);

  const secret = process.env.TABLETOP_ACCESS_SECRET || randomBytes(32);
  const passwordDigest = digest(password);
  const signingKey = createHmac('sha256', secret)
    .update(passwordDigest)
    .digest();
  const adminSigningKey = createHmac('sha256', secret)
    .update(digest(`admin:${adminUser}:${adminPassword}`))
    .digest();

  const origin = process.env.BOARDGAME_ORIGIN;
  const secure = origin?.startsWith('https://');
  const trustedProxyPrefix = process.env.TABLETOP_ACCESS_PROXY_PREFIX;
  const failures = new Map();
  const parse = bodyParser({ enableTypes: ['json'], jsonLimit: '8kb' });
  const avalonPath =
    process.env.TABLETOP_AVALON_PATH === '/avalon/' ? '/avalon/' : undefined;

  const baseDir = process.env.FLATFILE_DIR || '/tmp';
  const legacyStorePath = join(baseDir, 'xcgame-auth-store.json');
  // 存放在隐藏子目录 .auth 下，避免被 node-persist 当成比赛存档文件读取而崩溃
  const storePath = join(baseDir, '.auth', 'xcgame-auth-store.json');

  function loadStore() {
    try {
      if (!existsSync(storePath) && existsSync(legacyStorePath)) {
        const legacyRaw = readFileSync(legacyStorePath, 'utf8');
        mkdirSync(dirname(storePath), { recursive: true });
        writeFileSync(storePath, legacyRaw, 'utf8');
        unlinkSync(legacyStorePath);
      }
      if (!existsSync(storePath)) {
        return { users: {}, invites: {}, defaultAllowedGames: null };
      }
      const parsed = JSON.parse(readFileSync(storePath, 'utf8'));
      return {
        users:
          parsed?.users && typeof parsed.users === 'object' ? parsed.users : {},
        invites:
          parsed?.invites && typeof parsed.invites === 'object'
            ? parsed.invites
            : {},
        defaultAllowedGames: sanitizeAllowedGames(parsed?.defaultAllowedGames),
      };
    } catch {
      return { users: {}, invites: {}, defaultAllowedGames: null };
    }
  }

  let authStore = loadStore();

  function saveStore() {
    mkdirSync(dirname(storePath), { recursive: true });
    writeFileSync(storePath, JSON.stringify(authStore, null, 2), 'utf8');
  }

  function signature(payload, key = signingKey) {
    return createHmac('sha256', key).update(payload).digest();
  }

  function readCookieValue(request, name) {
    const header = request.headers.cookie;
    const entry =
      typeof header === 'string' &&
      header
        .split(';')
        .map((part) => part.trim())
        .find((part) => part.startsWith(name + '='));
    return entry ? entry.slice(name.length + 1) : '';
  }

  function parseEntryCookie(request) {
    const token = readCookieValue(request, cookieName);
    if (!token) return null;
    // 兼容旧格式：expires.sig 以及新格式：expires.userB64.sig
    const parts = token.split('.');
    if (parts.length === 2) {
      const [expires, sig] = parts;
      if (
        !/^[0-9]{10,12}$/.test(expires) ||
        Number(expires) <= Date.now() / 1000
      ) {
        return null;
      }
      const candidate = Buffer.from(sig, 'base64url');
      if (
        candidate.length === 32 &&
        timingSafeEqual(candidate, signature(expires))
      ) {
        return { username: null };
      }
      return null;
    }
    if (parts.length === 3) {
      const [expires, userB64, sig] = parts;
      if (
        !/^[0-9]{10,12}$/.test(expires) ||
        Number(expires) <= Date.now() / 1000
      ) {
        return null;
      }
      const payload = `${expires}.${userB64}`;
      const candidate = Buffer.from(sig, 'base64url');
      if (
        candidate.length === 32 &&
        timingSafeEqual(candidate, signature(payload))
      ) {
        const username = Buffer.from(userB64, 'base64url').toString('utf8');
        const userRecord = authStore.users[username];
        if (userRecord?.disabled) return null;
        return { username };
      }
    }
    return null;
  }

  function validCookie(request) {
    return Boolean(parseEntryCookie(request));
  }

  function validAdminCookie(request) {
    const token = readCookieValue(request, adminCookieName);
    const match = /^([0-9]{10,12})\.([A-Za-z0-9_-]{43})$/.exec(token || '');
    if (!match || Number(match[1]) <= Date.now() / 1000) return false;
    const candidate = Buffer.from(match[2], 'base64url');
    return (
      candidate.length === 32 &&
      timingSafeEqual(candidate, signature(match[1], adminSigningKey))
    );
  }

  function appendSetCookie(ctx, value) {
    const prev = ctx.response.headers['set-cookie'];
    if (!prev) ctx.set('Set-Cookie', value);
    else if (Array.isArray(prev)) ctx.set('Set-Cookie', [...prev, value]);
    else ctx.set('Set-Cookie', [prev, value]);
  }

  function sendCookie(ctx, username = null) {
    const expires = String(Math.floor(Date.now() / 1000) + lifetime);
    const payload = username
      ? `${expires}.${Buffer.from(username, 'utf8').toString('base64url')}`
      : expires;
    const token = `${payload}.${signature(payload).toString('base64url')}`;
    appendSetCookie(
      ctx,
      `${cookieName}=${token}; Path=/; Max-Age=${lifetime}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`,
    );
  }

  function sendAdminCookie(ctx) {
    const expires = String(Math.floor(Date.now() / 1000) + adminLifetime);
    const token = `${expires}.${signature(expires, adminSigningKey).toString('base64url')}`;
    appendSetCookie(
      ctx,
      `${adminCookieName}=${token}; Path=/; Max-Age=${adminLifetime}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`,
    );
  }

  function clearCookie(ctx, name) {
    appendSetCookie(
      ctx,
      `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`,
    );
  }

  function resolveAllowedGames(username = null) {
    if (!username || username === adminUser) return null;
    const user = authStore.users[username];
    if (!user) return null;
    if (Array.isArray(user.allowedGames)) return user.allowedGames;
    if (Array.isArray(authStore.defaultAllowedGames)) {
      return authStore.defaultAllowedGames;
    }
    return null;
  }

  function grantedBody(username = null) {
    const allowedGames = resolveAllowedGames(username);
    return {
      allowed: true,
      ...(username ? { username } : {}),
      allowedGames,
      ...(avalonPath ? { avalonPath } : {}),
    };
  }

  function address(request) {
    const direct =
      request.socket.remoteAddress?.replace(/^::ffff:/, '') || 'unknown';
    const forwarded = request.headers['x-forwarded-for'];
    return trustedProxyPrefix &&
      direct.startsWith(trustedProxyPrefix) &&
      typeof forwarded === 'string'
      ? forwarded.split(',').at(-1).trim() || direct
      : direct;
  }

  function isRateLimited(ip, ctx) {
    const entry = failures.get(ip);
    if (entry && entry.count >= attemptsPerIP && entry.expires > Date.now()) {
      ctx.set(
        'Retry-After',
        String(Math.max(1, Math.ceil((entry.expires - Date.now()) / 1000))),
      );
      ctx.status = 429;
      ctx.body = { allowed: false };
      return true;
    }
    return false;
  }

  function recordFailure(ip, ctx, extraBody = {}) {
    const now = Date.now();
    let entry = failures.get(ip);
    if (!entry || entry.expires <= now) {
      if (failures.size >= 10000) failures.delete(failures.keys().next().value);
      entry = { count: 0, expires: now + retryWindow };
      failures.set(ip, entry);
    }
    entry.count++;
    if (entry.count >= attemptsPerIP) {
      ctx.set(
        'Retry-After',
        String(Math.max(1, Math.ceil((entry.expires - now) / 1000))),
      );
      ctx.status = 429;
      ctx.body = { allowed: false, ...extraBody };
    } else {
      ctx.status = 401;
      ctx.body = { allowed: false, ...extraBody };
    }
  }

  const cleanup = setInterval(() => {
    for (const [ip, entry] of failures) {
      if (entry.expires <= Date.now()) failures.delete(ip);
    }
  }, retryWindow);
  cleanup.unref();

  server.transport.io.engine.use((request, _response, next) => {
    if (
      !validCookie(request) ||
      (origin && request.headers.origin && request.headers.origin !== origin)
    ) {
      return next(new Error('Tabletop access required'));
    }
    next();
  });

  server.app.use(async (ctx, next) => {
    const path = ctx.path;

    // 1. 通用访问校验与账号/密码登录
    if (path === '/access') {
      ctx.set('Cache-Control', 'no-store');
      const entry = parseEntryCookie(ctx.req);
      const allowed = Boolean(entry);
      if (ctx.method === 'GET') {
        if (allowed) sendCookie(ctx, entry.username);
        ctx.body = allowed ? grantedBody(entry.username) : { allowed: false };
        return;
      }
      if (ctx.method !== 'POST') ctx.throw(405);
      if (origin && ctx.get('Origin') && ctx.get('Origin') !== origin)
        ctx.throw(403);
      if (allowed) {
        ctx.body = grantedBody(entry.username);
        return;
      }
      const ip = address(ctx.req);
      if (isRateLimited(ip, ctx)) return;

      await parse(ctx, () => {
        const username =
          typeof ctx.request.body?.username === 'string'
            ? ctx.request.body.username.trim()
            : '';
        const candidate = ctx.request.body?.password;
        if (typeof candidate !== 'string' || !candidate) {
          recordFailure(ip, ctx);
          return;
        }

        // 若填写了账号：校验注册用户（或管理员账号也允许进入游戏厅）
        if (username) {
          if (
            timingSafeEqual(digest(username), adminUserDigest) &&
            timingSafeEqual(digest(candidate), adminPasswordDigest)
          ) {
            failures.delete(ip);
            sendCookie(ctx, adminUser);
            ctx.body = grantedBody(adminUser);
            return;
          }
          const user = authStore.users[username];
          if (
            user &&
            !user.disabled &&
            verifyUserPassword(candidate, user.passwordHash)
          ) {
            failures.delete(ip);
            user.lastLoginAt = new Date().toISOString();
            saveStore();
            sendCookie(ctx, username);
            ctx.body = grantedBody(username);
            return;
          }
          recordFailure(ip, ctx, {
            message: user?.disabled
              ? '该账号已被停用，请联系管理员。'
              : '账号或密码不正确。',
          });
          return;
        }

        // 未填账号：兼容原全局访问密码登录
        if (timingSafeEqual(digest(candidate), passwordDigest)) {
          failures.delete(ip);
          sendCookie(ctx, null);
          ctx.body = grantedBody(null);
          return;
        }
        recordFailure(ip, ctx);
      });
      return;
    }

    // 2. 邀请码注册
    if (path === '/access/register') {
      ctx.set('Cache-Control', 'no-store');
      if (ctx.method !== 'POST') ctx.throw(405);
      if (origin && ctx.get('Origin') && ctx.get('Origin') !== origin)
        ctx.throw(403);
      const ip = address(ctx.req);
      if (isRateLimited(ip, ctx)) return;

      await parse(ctx, () => {
        const username =
          typeof ctx.request.body?.username === 'string'
            ? ctx.request.body.username.trim()
            : '';
        const userPassword =
          typeof ctx.request.body?.password === 'string'
            ? ctx.request.body.password
            : '';
        const inviteCode =
          typeof ctx.request.body?.inviteCode === 'string'
            ? ctx.request.body.inviteCode.trim().toUpperCase()
            : '';

        if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{2,20}$/.test(username)) {
          ctx.status = 400;
          ctx.body = {
            allowed: false,
            message: '用户名需为 2–20 位中英文、数字或下划线。',
          };
          return;
        }
        if (
          username.toLowerCase() === adminUser.toLowerCase() ||
          authStore.users[username]
        ) {
          ctx.status = 409;
          ctx.body = {
            allowed: false,
            message: '该用户名已被注册，请换一个。',
          };
          return;
        }
        if (userPassword.length < 6 || userPassword.length > 64) {
          ctx.status = 400;
          ctx.body = { allowed: false, message: '密码长度需在 6–64 位之间。' };
          return;
        }
        const invite = authStore.invites[inviteCode];
        if (!invite || invite.revoked) {
          recordFailure(ip, ctx, { message: '邀请码无效或已作废。' });
          return;
        }
        const maxUses = Number(invite.maxUses ?? 1);
        const usedCount = Number(invite.usedCount ?? 0);
        if (maxUses > 0 && usedCount >= maxUses) {
          ctx.status = 400;
          ctx.body = {
            allowed: false,
            message: '该邀请码已达到使用次数上限。',
          };
          return;
        }

        const nowIso = new Date().toISOString();
        authStore.users[username] = {
          username,
          passwordHash: hashUserPassword(userPassword),
          inviteCode,
          disabled: false,
          allowedGames: Array.isArray(authStore.defaultAllowedGames)
            ? [...authStore.defaultAllowedGames]
            : null,
          createdAt: nowIso,
          lastLoginAt: nowIso,
        };
        invite.usedCount = usedCount + 1;
        if (!Array.isArray(invite.usedBy)) invite.usedBy = [];
        invite.usedBy.push({ username, at: nowIso });
        saveStore();

        failures.delete(ip);
        sendCookie(ctx, username);
        ctx.body = grantedBody(username);
      });
      return;
    }

    // 3. 退出登录
    if (path === '/access/logout') {
      ctx.set('Cache-Control', 'no-store');
      if (ctx.method !== 'POST') ctx.throw(405);
      clearCookie(ctx, cookieName);
      ctx.body = { ok: true };
      return;
    }

    // 4. 管理后台会话与登录
    if (path === '/admin/session') {
      ctx.set('Cache-Control', 'no-store');
      if (ctx.method !== 'GET') ctx.throw(405);
      const isAdmin = validAdminCookie(ctx.req);
      ctx.body = {
        authenticated: isAdmin,
        ...(isAdmin ? { username: adminUser } : {}),
      };
      return;
    }

    if (path === '/admin/login') {
      ctx.set('Cache-Control', 'no-store');
      if (ctx.method !== 'POST') ctx.throw(405);
      if (origin && ctx.get('Origin') && ctx.get('Origin') !== origin)
        ctx.throw(403);
      const ip = address(ctx.req);
      if (isRateLimited(ip, ctx)) return;

      await parse(ctx, () => {
        const u =
          typeof ctx.request.body?.username === 'string'
            ? ctx.request.body.username.trim()
            : '';
        const p =
          typeof ctx.request.body?.password === 'string'
            ? ctx.request.body.password
            : '';
        if (
          u &&
          p &&
          timingSafeEqual(digest(u), adminUserDigest) &&
          timingSafeEqual(digest(p), adminPasswordDigest)
        ) {
          failures.delete(ip);
          sendAdminCookie(ctx);
          ctx.body = { authenticated: true, username: adminUser };
          return;
        }
        recordFailure(ip, ctx, {
          authenticated: false,
          message: '管理员账号或密码错误。',
        });
      });
      return;
    }

    if (path === '/admin/logout') {
      ctx.set('Cache-Control', 'no-store');
      if (ctx.method !== 'POST') ctx.throw(405);
      clearCookie(ctx, adminCookieName);
      ctx.body = { ok: true };
      return;
    }

    // 5. 管理后台数据与邀请码操作（均需管理员 Cookie）
    if (path.startsWith('/admin/')) {
      ctx.set('Cache-Control', 'no-store');
      if (!validAdminCookie(ctx.req)) {
        ctx.status = 401;
        ctx.body = { error: 'Admin authentication required' };
        return;
      }

      if (path === '/admin/overview' && ctx.method === 'GET') {
        const invites = Object.values(authStore.invites).sort((a, b) =>
          String(b.createdAt).localeCompare(String(a.createdAt)),
        );
        const users = Object.values(authStore.users)
          .map(({ passwordHash: _h, ...rest }) => rest)
          .sort((a, b) =>
            String(b.createdAt).localeCompare(String(a.createdAt)),
          );
        ctx.body = {
          invites,
          users,
          gameCatalog: GAME_CATALOG,
          defaultAllowedGames: authStore.defaultAllowedGames ?? null,
        };
        return;
      }

      if (path === '/admin/users/games' && ctx.method === 'POST') {
        if (origin && ctx.get('Origin') && ctx.get('Origin') !== origin)
          ctx.throw(403);
        await parse(ctx, () => {
          const username =
            typeof ctx.request.body?.username === 'string'
              ? ctx.request.body.username.trim()
              : '';
          const nextGames = sanitizeAllowedGames(
            ctx.request.body?.allowedGames,
          );
          if (username === '__default__') {
            authStore.defaultAllowedGames = nextGames;
            saveStore();
            ctx.body = { defaultAllowedGames: nextGames };
            return;
          }
          const user = authStore.users[username];
          if (!user) {
            ctx.status = 404;
            ctx.body = { message: '未找到该用户' };
            return;
          }
          user.allowedGames = nextGames;
          saveStore();
          const { passwordHash: _h, ...safeUser } = user;
          ctx.body = { user: safeUser };
        });
        return;
      }

      if (path === '/admin/invites' && ctx.method === 'POST') {
        if (origin && ctx.get('Origin') && ctx.get('Origin') !== origin)
          ctx.throw(403);
        await parse(ctx, () => {
          const count = Math.min(
            20,
            Math.max(1, Number(ctx.request.body?.count) || 1),
          );
          const maxUsesRaw = Number(ctx.request.body?.maxUses);
          const maxUses =
            Number.isFinite(maxUsesRaw) && maxUsesRaw >= 0
              ? Math.min(999, maxUsesRaw)
              : 1;
          const note =
            typeof ctx.request.body?.note === 'string'
              ? ctx.request.body.note.trim().slice(0, 40)
              : '';
          const created = [];
          const nowIso = new Date().toISOString();
          for (let i = 0; i < count; i++) {
            let code = generateInviteCode();
            while (authStore.invites[code]) {
              code = generateInviteCode();
            }
            const item = {
              code,
              maxUses,
              usedCount: 0,
              usedBy: [],
              note,
              revoked: false,
              createdAt: nowIso,
            };
            authStore.invites[code] = item;
            created.push(item);
          }
          saveStore();
          ctx.body = { created };
        });
        return;
      }

      if (path === '/admin/invites/revoke' && ctx.method === 'POST') {
        if (origin && ctx.get('Origin') && ctx.get('Origin') !== origin)
          ctx.throw(403);
        await parse(ctx, () => {
          const code =
            typeof ctx.request.body?.code === 'string'
              ? ctx.request.body.code.trim().toUpperCase()
              : '';
          const inv = authStore.invites[code];
          if (!inv) {
            ctx.status = 404;
            ctx.body = { message: '未找到该邀请码' };
            return;
          }
          inv.revoked = !inv.revoked;
          saveStore();
          ctx.body = { invite: inv };
        });
        return;
      }

      if (path === '/admin/users/toggle' && ctx.method === 'POST') {
        if (origin && ctx.get('Origin') && ctx.get('Origin') !== origin)
          ctx.throw(403);
        await parse(ctx, () => {
          const username =
            typeof ctx.request.body?.username === 'string'
              ? ctx.request.body.username.trim()
              : '';
          const user = authStore.users[username];
          if (!user) {
            ctx.status = 404;
            ctx.body = { message: '未找到该用户' };
            return;
          }
          user.disabled = !user.disabled;
          saveStore();
          const { passwordHash: _h, ...safeUser } = user;
          ctx.body = { user: safeUser };
        });
        return;
      }

      ctx.throw(404);
    }

    const gameMatch = /^\/games\/([a-z0-9-]+)(?:\/|$)/i.exec(path);
    if (gameMatch) {
      const entry = parseEntryCookie(ctx.req);
      if (!entry) {
        ctx.status = 401;
        ctx.set('Cache-Control', 'no-store');
        ctx.body = { error: 'Tabletop access required' };
        return;
      }
      const allowedGames = resolveAllowedGames(entry.username);
      if (Array.isArray(allowedGames) && !allowedGames.includes(gameMatch[1])) {
        ctx.status = 403;
        ctx.set('Cache-Control', 'no-store');
        ctx.body = { error: '暂无该游戏的访问权限，请联系管理员' };
        return;
      }
    }
    await next();
  });
}
