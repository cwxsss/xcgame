import React, { useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Client } from 'boardgame.io/react';
import { SocketIO } from 'boardgame.io/multiplayer';
import { Avalon } from './games/avalon/avalon';
import { Splendor } from './games/splendor/splendor';
import { AvalonBoard } from './games/avalon/AvalonBoard';
import {
  AVALON_MODES,
  AVALON_ROLE_OPTIONS,
  resolveAvalonOptions,
} from './games/avalon/avalon-options';
import { SplendorBoard } from './games/splendor/SplendorBoard';
import { Gomoku } from './games/gomoku/gomoku';
import { GomokuBoard } from './games/gomoku/GomokuBoard';
import { Xiangqi } from './games/xiangqi/xiangqi';
import { XiangqiBoard } from './games/xiangqi/XiangqiBoard';
import { Codenames } from './games/codenames/codenames';
import { CodenamesBoard } from './games/codenames/CodenamesBoard';
import { LoveLetter } from './games/love-letter/love-letter';
import { LoveLetterBoard } from './games/love-letter/LoveLetterBoard';
import { Rummikub } from './games/rummikub/rummikub';
import { RummikubBoard } from './games/rummikub/RummikubBoard';
import { ImTheBoss } from './games/im-the-boss/im-the-boss';
import { ImTheBossBoard } from './games/im-the-boss/ImTheBossBoard';
import { Lifeboat } from './games/lifeboat/lifeboat';
import { LifeboatBoard } from './games/lifeboat/LifeboatBoard';
import { Doudizhu } from './games/doudizhu/doudizhu';
import { DoudizhuBoard, DoudizhuOptions } from './games/doudizhu/DoudizhuBoard';
import { Guandan } from './games/guandan/guandan';
import { GuandanBoard } from './games/guandan/GuandanBoard';
import { cardRooms, CardArt } from './shared/CardRoom';
import { Mahjong } from './games/mahjong/mahjong';
import { MahjongBoard } from './games/mahjong/MahjongBoard';
import { VoicePanel } from './VoicePanel';
import { EntryAccessContext } from './EntryGate';
import { BrandLogo } from './BrandLogo';
import './lobby.css';
import './tabletop.css';
import './mini-games.css';
import './shared/card-room.css';
import './shared/styles/stable-games.css';

const games = {
  splendor: {
    title: '宝石商人',
    kind: '资源策略',
    symbol: '◆',
    counts: [2, 3, 4],
    description: '收集宝石、购买发展卡，用永久折扣赢得贵族的青睐。',
    game: Splendor,
    board: SplendorBoard,
    isWaiting: (G) => !G.started,
  },
  avalon: {
    title: '阿瓦隆',
    kind: '阵营推理',
    symbol: '⚔️',
    counts: [5, 6, 7, 8, 9, 10],
    description: '秘密领取身份，组队执行任务，在投票与发言中识别敌友。',
    game: Avalon,
    board: AvalonBoard,
    isWaiting: (G) => G.phase === 'waiting',
  },
  gomoku: {
    title: '五子棋',
    kind: '经典棋类',
    category: 'board',
    symbol: '●',
    counts: [2],
    description: '黑白双方轮流落子，率先在横、竖或斜向连成五子者获胜。',
    game: Gomoku,
    board: GomokuBoard,
    isWaiting: (G) => !G.started,
  },
  xiangqi: {
    title: '中国象棋',
    kind: '经典棋类',
    category: 'board',
    symbol: '帥',
    counts: [2],
    description: '楚河汉界双雄对弈，完整规则校验，支持将军提示与悔棋认输。',
    game: Xiangqi,
    board: XiangqiBoard,
    isWaiting: (G) => !G.started,
  },
  codenames: {
    title: '行动代号',
    kind: '组队猜词',
    category: 'party',
    symbol: '🕵️',
    counts: [4, 5, 6, 7, 8],
    description: '红蓝双队队长给词提示，队员默契破译所有代号，小心避开刺客。',
    game: Codenames,
    board: CodenamesBoard,
    isWaiting: (G) => !G.started,
  },
  'love-letter': {
    title: '情书',
    kind: '推理卡牌',
    category: 'party',
    symbol: '💌',
    counts: [2, 3, 4],
    description: '16 张宫廷角色牌快速博弈，猜身份、比大小，把情书送达公主手中。',
    game: LoveLetter,
    board: LoveLetterBoard,
    isWaiting: (G) => !G.started,
  },
  rummikub: {
    title: '拉密（以色列麻将）',
    kind: '数字组合',
    category: 'strategy',
    symbol: '🀄',
    counts: [2, 3, 4],
    description: '组合同色顺子与同数群组，破冰后自由拆组桌面，率先出完手牌获胜。',
    game: Rummikub,
    board: RummikubBoard,
    isWaiting: (G) => !G.started,
  },
  'im-the-boss': {
    title: '我是大老板',
    kind: '商业谈判',
    category: 'strategy',
    symbol: '💼',
    counts: [3, 4, 5, 6],
    description: '轮流坐庄洽谈商业大单，用否决、抢庄和分红方案谈判赚取最多资产。',
    game: ImTheBoss,
    board: ImTheBossBoard,
    isWaiting: (G) => !G.started,
  },
  lifeboat: {
    title: '海浪求生',
    kind: '心理求生',
    category: 'party',
    symbol: '⛵',
    counts: [4, 5, 6],
    description: '海上漂流抢夺物资、划桨靠岸，保护你的秘密挚爱并提防宿敌。',
    game: Lifeboat,
    board: LifeboatBoard,
    isWaiting: (G) => !G.started,
  },
  doudizhu: {
    title: '斗地主',
    kind: '扑克竞技',
    category: 'board',
    symbol: '🃏',
    counts: [3],
    description: '3 人叫分斗地主，支持癞子、不洗牌和智能出牌提示。',
    game: Doudizhu,
    board: DoudizhuBoard,
    isWaiting: (G) => !G.started,
  },
  guandan: {
    title: '掼蛋',
    kind: '扑克竞技',
    category: 'board',
    symbol: '🂡',
    counts: [4],
    description: '4 人 2v2 对家配合，含级牌、红心逢人配百搭、同花顺、接风与升级赛制。',
    game: Guandan,
    board: GuandanBoard,
    isWaiting: (G) => !G.started,
  },
  ...cardRooms,
  mahjong: {
    title: '经典麻将',
    kind: '麻将棋牌',
    category: 'board',
    symbol: '🀅',
    counts: [4],
    description: '136 张经典四人麻将，支持吃/碰/明暗杠/抢杠胡与实时听牌提示。',
    game: Mahjong,
    board: MahjongBoard,
    isWaiting: (G) => !G.started,
  },
};

const clients = Object.fromEntries(
  Object.entries(games).map(([key, { game, board: Board, isWaiting }]) => [
    key,
    Client({
      game,
      board: function RoomBoard({ onWaitingChange, ...props }) {
        const waiting = !props.ctx.gameover && isWaiting(props.G);
        useEffect(() => {
          onWaitingChange(waiting);
        }, [onWaitingChange, waiting]);
        return <Board {...props} />;
      },
      multiplayer: SocketIO({
        socketOpts: {
          transports: ['websocket', 'polling'],
          reconnectionDelay: 600,
          reconnectionDelayMax: 4000,
          timeout: 20000,
        },
        ...(key === 'splendor' || key === 'rummikub'
          ? { onSeatLost: announceSeatLost }
          : {}),
      }),
      loading: () => (
        <p className="tt-notice" role="status">
          正在连接房间…
        </p>
      ),
      debug: false,
    }),
  ]),
);

const roomCode = /^[A-Za-z0-9_-]{1,80}$/;
const seats = new Map();

function readRoom() {
  const [, path, game, matchID, extra] = window.location.hash.split('/');
  return path === 'room' &&
    Object.hasOwn(games, game) &&
    matchID &&
    !extra &&
    roomCode.test(matchID)
    ? { game, matchID }
    : null;
}

function seatKey({ game, matchID }) {
  return `tabletop-seat:${game}:${matchID}`;
}

function readSeat(room) {
  const key = seatKey(room);
  try {
    return seats.get(key) ?? JSON.parse(localStorage.getItem(key));
  } catch {
    return seats.get(key) ?? null;
  }
}

function saveSeat(room, { playerID, playerCredentials }) {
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

function clearSeat(room, expectedCredentials) {
  const key = seatKey(room);
  if (!expectedCredentials || seats.get(key)?.credentials === expectedCredentials) seats.delete(key);
  try {
    if (!expectedCredentials || JSON.parse(localStorage.getItem(key))?.credentials === expectedCredentials) {
      localStorage.removeItem(key);
    }
  } catch {
    // Storage can be unavailable in a private browsing context.
  }
}

const NICKNAME_KEY = 'tabletop-nickname';

const NICKNAME_PREFIXES = [
  '清风', '星海', '云端', '月影', '翡翠', '南山', '晓雾', '琥珀', '青衫', '长空',
  '听雪', '逐浪', '墨羽', '银杏', '初夏', '晚风', '松间', '流萤', '丹枫', '微光',
];
const NICKNAME_ROLES = [
  '旅人', '棋手', '剑客', '船长', '学者', '大师', '隐士', '少侠', '掌柜', '游侠',
  '大亨', '侦探', '诗人', '画师', '领主', '水手', '骑士', '狐狸', '熊猫', '飞鸟',
];
const NICKNAME_SOLO = [
  '小司', '文仙', '阿洛', '清欢', '星辰', '长安', '知秋', '南风', '望舒', '云深',
];

function randomChineseNickname(current = '') {
  for (let i = 0; i < 8; i++) {
    const mode = Math.random();
    let candidate = '';
    if (mode < 0.2) {
      candidate = NICKNAME_SOLO[Math.floor(Math.random() * NICKNAME_SOLO.length)];
    } else if (mode < 0.85) {
      const p = NICKNAME_PREFIXES[Math.floor(Math.random() * NICKNAME_PREFIXES.length)];
      const r = NICKNAME_ROLES[Math.floor(Math.random() * NICKNAME_ROLES.length)];
      candidate = `${p}${r}`;
    } else {
      const p = NICKNAME_PREFIXES[Math.floor(Math.random() * NICKNAME_PREFIXES.length)];
      const r = NICKNAME_ROLES[Math.floor(Math.random() * NICKNAME_ROLES.length)];
      candidate = `快乐的${p}${r}`.slice(0, 6);
    }
    if (candidate.length >= 2 && candidate.length <= 6 && candidate !== current) {
      return candidate;
    }
  }
  return '星海旅人';
}

function readSavedNickname() {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveNickname(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return;
  try {
    localStorage.setItem(NICKNAME_KEY, trimmed);
  } catch {
    // 浏览器禁用本地存储时静默跳过，不影响正常游玩
  }
}

function announceSeatLost(matchID, playerID, credentials, replaced) {
  window.dispatchEvent(new CustomEvent('tabletop-seat-revoked', {
    detail: { matchID, playerID, credentials, replaced },
  }));
}

function AvalonSeatChoices({
  players,
  currentID,
  selectedID,
  onSelect,
  disabled,
}) {
  return (
    <div className="tt-avalon-seat-choices" role="group" aria-label="选择座位">
      {players.map((player) => {
        const id = String(player.id);
        return (
          <button
            key={id}
            className="tt-button tt-secondary"
            type="button"
            aria-pressed={id === selectedID}
            disabled={disabled || Boolean(player.name) || id === '0'}
            onClick={() => onSelect(id)}
          >
            {Number(id) + 1}号 ·{' '}
            {id === currentID
              ? '你'
              : (player.name ?? (id === '0' ? '房主位' : '空座'))}
          </button>
        );
      })}
    </div>
  );
}

async function request(path, data) {
  const response = await fetch(
    path,
    data === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
  );
  if (!response.ok) {
    const messages = {
      400: '请检查房间信息后重试。',
      403: '当前座位无法执行这项操作。',
      404: '找不到这个房间，请核对游戏和房间号。',
      409: '这个房间没有空位了。',
    };
    throw new Error(
      messages[response.status] ?? '服务器暂时无法处理，请稍后重试。',
    );
  }
  return response.json();
}

function roomPath({ game, matchID }) {
  return `/games/${game}/${matchID}`;
}

function roomHash({ game, matchID }) {
  return `#/room/${game}/${matchID}`;
}

function openRoom(room) {
  window.location.hash = roomHash(room);
}

function playerCount(counts) {
  if (counts.length === 1 || counts[0] === counts.at(-1)) {
    return `${counts[0]} 人`;
  }
  return `${counts[0]}–${counts.at(-1)} 人`;
}

function safeGamePath(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return null;
  try {
    const target = new URL(path, window.location.origin);
    if (target.origin !== window.location.origin) return null;
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return null;
  }
}

function Home() {
  const accessInfo = useContext(EntryAccessContext);
  const [game, setGame] = useState('splendor');
  const [count, setCount] = useState(games.splendor.counts[0]);
  const [name, setName] = useState(readSavedNickname);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [joinError, setJoinError] = useState('');
  const [options, setOptions] = useState({ mode: 'base', customRoles: [] });
  const [ddzOptions, setDdzOptions] = useState({
    laizi: false,
    noShuffle: false,
    botLevel: 'normal',
  });
  const [category, setCategory] = useState('all');
  const [searchText, setSearchText] = useState('');
  const [panelTab, setPanelTab] = useState('create');

  function configurationPath(key) {
    return safeGamePath(accessInfo?.[`${key}Path`]);
  }

  function selectGame(key) {
    setGame(key);
    if (game !== key) setCount(games[key].counts[0]);
    setError('');
    setJoinError('');
    if (window.innerWidth < 920) {
      window.setTimeout(() => {
        document
          .getElementById('lobby-action-dock')
          ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  }

  const allowedGameSet = Array.isArray(accessInfo?.allowedGames)
    ? new Set(accessInfo.allowedGames)
    : null;
  const allEntries = Object.entries(games).filter(
    ([key]) => !allowedGameSet || allowedGameSet.has(key),
  );

  useEffect(() => {
    if (allEntries.length > 0 && !allEntries.some(([k]) => k === game)) {
      const firstKey = allEntries[0][0];
      setGame(firstKey);
      setCount(games[firstKey].counts[0]);
    }
  }, [accessInfo?.allowedGames]);

  const filteredEntries = allEntries.filter(([key, item]) => {
    const cat =
      item.category ?? (key === 'avalon' ? 'party' : 'strategy');
    if (category !== 'all' && cat !== category) return false;
    const q = searchText.trim().toLowerCase();
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.alias?.toLowerCase().includes(q) ||
      item.kind.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  async function create(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    saveNickname(trimmed);
    setError('');
    setBusy(true);
    try {
      if (game === 'avalon') resolveAvalonOptions(options, count);
      const { matchID } = await request(`/games/${game}/create`, {
        numPlayers: count,
        unlisted: true,
        ...(game === 'avalon' ? { setupData: options } : {}),
        ...(game === 'doudizhu' ? { setupData: ddzOptions } : {}),
      });
      const room = { game, matchID };
      try {
        const joined = await request(`${roomPath(room)}/join`, {
          playerID: '0',
          playerName: trimmed,
        });
        saveSeat(room, joined);
      } finally {
        openRoom(room);
      }
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  function join(event) {
    event.preventDefault();
    const matchID = code.trim();
    if (/^\d{4}$/.test(matchID)) {
      setJoinError(
        `${matchID} 是 4 位回座密码而非房间号；请先输入原房间号（或点好友发来的房间链接）进入房间，再在页面下方「恢复我的座位」中输入该密码。`,
      );
      return;
    }
    if (!roomCode.test(matchID)) {
      setJoinError('请输入有效的房间号。');
      return;
    }
    openRoom({ game, matchID });
  }

  return (
    <div className="tt-hall">
      <section className="tt-hero" aria-labelledby="tt-title">
        <div className="tt-hero-copy">
          <span className="tt-hero-badge">在线桌游大厅 · 共 {allEntries.length} 款可玩</span>
          <h1 id="tt-title">找朋友，随时开一局。</h1>
          <p>
            点选左侧任意游戏，在右侧面板填好昵称即可一键建房，把邀请链接发给好友即刻开黑。
          </p>
        </div>
        <button
          type="button"
          className="tt-hero-jump"
          onClick={() =>
            document
              .getElementById('lobby-action-dock')
              ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
          }
        >
          立即开房 · {games[game]?.title ?? ''} ↓
        </button>
      </section>

      <div className="tt-workbench">
        <section className="tt-catalog" aria-labelledby="tt-game-step">
          <div className="tt-catalog-toolbar">
            <div className="tt-filter-pills" role="tablist" aria-label="游戏分类">
              {[
                { id: 'all', label: `全部 (${allEntries.length})` },
                { id: 'strategy', label: '策略与组合' },
                { id: 'party', label: '推理与聚会' },
                { id: 'board', label: '棋牌竞技' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={category === tab.id}
                  className={`tt-filter-pill${category === tab.id ? ' is-active' : ''}`}
                  onClick={() => setCategory(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              className="tt-search-input"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="搜索游戏名或玩法…"
              aria-label="搜索游戏"
            />
          </div>

          {filteredEntries.length === 0 ? (
            <div className="tt-empty-catalog">
              没有找到匹配「{searchText}」的游戏
            </div>
          ) : (
            <div className="tt-games" aria-label="选择游戏">
              {filteredEntries.map(([key, item]) => {
                const path = configurationPath(key);
                const selected = game === key;
                return (
                  <button
                    className={`tt-game tt-game--${key}${selected ? ' is-selected' : ''}`}
                    key={key}
                    type="button"
                    aria-pressed={selected}
                    disabled={busy}
                    onClick={() => selectGame(key)}
                  >
                    <span className="tt-game-art" aria-hidden="true">
                      {item.art ? <CardArt game={key} /> : <span>{item.symbol}</span>}
                      <em className="tt-game-count-badge">
                        {playerCount(item.counts)}
                      </em>
                      {selected && <em className="tt-game-selected-badge">✓ 已选</em>}
                    </span>
                    <span className="tt-game-info">
                      <span className="tt-game-meta">{item.kind}</span>
                      <strong>{item.title}</strong>
                      <span className="tt-game-desc">{item.description}</span>
                      <span className="tt-game-status">
                        {selected
                          ? path
                            ? '右侧进入游戏'
                            : '右侧直接开房'
                          : '点击选择'}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {game && (
          <aside
            id="lobby-action-dock"
            className="tt-dock"
            aria-labelledby="tt-config-step"
          >
            <div className="tt-dock-head">
              <span className="tt-dock-symbol" aria-hidden="true">
                {games[game].symbol}
              </span>
              <div>
                <span className="tt-dock-kind">
                  {games[game].kind} · {playerCount(games[game].counts)}
                </span>
                <h2 id="tt-config-step">{games[game].title}</h2>
              </div>
            </div>

            {(() => {
              const dockPath = configurationPath(game);
              if (dockPath) {
                return (
                  <div className="tt-panel tt-dock-form">
                    <p className="tt-notice">
                      {games[game].description}
                    </p>
                    <button
                      type="button"
                      className="tt-button tt-primary"
                      onClick={() => window.location.assign(dockPath)}
                    >
                      进入「{games[game].title}」游戏 →
                    </button>
                  </div>
                );
              }
              return (
                <>
                  <div className="tt-dock-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={panelTab === 'create'}
                      className={panelTab === 'create' ? 'is-active' : ''}
                      onClick={() => setPanelTab('create')}
                    >
                      创建房间
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={panelTab === 'join'}
                      className={panelTab === 'join' ? 'is-active' : ''}
                      onClick={() => setPanelTab('join')}
                    >
                      加入房间
                    </button>
                  </div>

                  {panelTab === 'create' ? (
              <form className="tt-panel tt-dock-form" id="create-room" onSubmit={create}>
                <label>
                  你的昵称
                  <span className="tt-nickname-row">
                    <input
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="请输入昵称"
                      autoComplete="nickname"
                      maxLength={20}
                      required
                    />
                    <button
                      type="button"
                      className="tt-random-name-btn"
                      onClick={() => setName((prev) => randomChineseNickname(prev))}
                      title="随机生成 2–6 个汉字的昵称"
                    >
                      🎲 随机
                    </button>
                  </span>
                </label>
                {game === 'avalon' && (
                  <AvalonOptions
                    options={options}
                    setOptions={setOptions}
                    setCount={setCount}
                  />
                )}
                <label>
                  游戏人数
                  <select
                    value={count}
                    onChange={(event) => setCount(Number(event.target.value))}
                  >
                    {games[game].counts.map((value) => (
                      <option value={value} key={value}>
                        {value} 人
                      </option>
                    ))}
                  </select>
                </label>
                {game === 'doudizhu' && (
                  <DoudizhuOptions options={ddzOptions} setOptions={setDdzOptions} />
                )}
                <button
                  className="tt-button tt-primary"
                  disabled={busy}
                  type="submit"
                >
                  {busy ? '正在创建…' : `立即创建「${games[game].title}」`}
                </button>
                {error && (
                  <p className="tt-notice tt-error" role="alert">
                    {error}
                  </p>
                )}
              </form>
            ) : (
              <form className="tt-panel tt-dock-form" id="join-room" onSubmit={join}>
                <label>
                  房间号
                  <input
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    maxLength={80}
                    placeholder="输入朋友分享的房间号"
                    spellCheck={false}
                    required
                  />
                </label>
                <button
                  className="tt-button tt-secondary"
                  disabled={busy}
                  type="submit"
                >
                  {`加入「${games[game].title}」房间`}
                </button>
                {joinError && (
                  <p className="tt-notice tt-error" role="alert">
                    {joinError}
                  </p>
                )}
              </form>
            )}
                </>
              );
            })()}
          </aside>
        )}
      </div>
    </div>
  );
}

function AvalonOptions({ options, setOptions, setCount }) {
  function toggleRole(role, enabled) {
    setOptions((current) => ({
      ...current,
      customRoles: enabled
        ? [...current.customRoles, role]
        : current.customRoles.filter((value) => value !== role),
    }));
  }
  return (
    <>
      <label>
        对局模式
        <select
          value={options.mode}
          onChange={(event) => {
            const mode = event.target.value;
            setOptions({ mode, customRoles: [] });
            if (AVALON_MODES[mode].min) setCount(AVALON_MODES[mode].min);
          }}
        >
          {Object.entries(AVALON_MODES).map(([value, { name, min }]) => (
            <option value={value} key={value}>
              {name}
              {min ? `（${min} 人）` : ''}
            </option>
          ))}
        </select>
      </label>
      <p className="tt-mode-description">{AVALON_MODES[options.mode].detail}</p>
      {options.mode === 'custom' && (
        <fieldset className="tt-options">
          <legend>额外角色</legend>
          {Object.entries(AVALON_ROLE_OPTIONS).map(([value, label]) => (
            <label key={value}>
              <input
                type="checkbox"
                checked={options.customRoles.includes(value)}
                onChange={(event) => toggleRole(value, event.target.checked)}
              />
              {label}
            </label>
          ))}
        </fieldset>
      )}
      <details className="tt-options">
        <summary>自定义对局规则</summary>
        {Object.entries({
          dice: '掷骰决定首任队长',
          lady: '湖中仙女验人',
          leaderOnTeam: '队长必须随队出征',
          earlyAssassin: '允许刺客提前刺杀',
        }).map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={options[key] ?? AVALON_MODES[options.mode][key] ?? false}
              onChange={(event) =>
                setOptions({ ...options, [key]: event.target.checked })
              }
            />
            {label}
          </label>
        ))}
      </details>
    </>
  );
}

function Room({ room, roomCodeButton }) {
  const [info, setInfo] = useState(null);
  const [seat, setSeat] = useState(() => readSeat(room));
  const [seatVerified, setSeatVerified] = useState(false);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [name, setName] = useState(readSavedNickname);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inviteStatus, setInviteStatus] = useState('');
  const [retry, setRetry] = useState(0);
  const [showInvite, setShowInvite] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [showRoomMenu, setShowRoomMenu] = useState(false);
  const [landscapeMode, setLandscapeMode] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const invitePanel = React.useRef(null);
  useEffect(() => {
    if (showInvite && waiting) {
      invitePanel.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [showInvite, waiting]);
  const [startingWithAI, setStartingWithAI] = useState(false);
  const [rematchBusy, setRematchBusy] = useState(false);
  const [rematchError, setRematchError] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryStatus, setRecoveryStatus] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [issuedRecovery, setIssuedRecovery] = useState(null);
  const [recoverySeconds, setRecoverySeconds] = useState(0);
  const [recoveryTargetID, setRecoveryTargetID] = useState('');
  const handledSwapSeqRef = React.useRef(null);
  const game = games[room.game];
  const GameClient = clients[room.game];
  const isAvalon = room.game === 'avalon';
  const isDoudizhu = room.game === 'doudizhu';
  const seatingOpen = Boolean(info?.seatingOpen);
  const canChangeSeat = seatingOpen && waiting && seat && seat.playerID !== '0';
  const inviteUrl = new URL(roomHash(room), window.location.origin).href;

  useEffect(() => {
    const handleSeatRevoked = (event) => {
      const detail = event.detail;
      if (
        (room.game !== 'splendor' && room.game !== 'rummikub') || !seat || detail?.matchID !== room.matchID ||
        detail.playerID !== seat.playerID || detail.credentials !== seat.credentials
      ) return;
      clearSeat(room, seat.credentials);
      setSeat(null);
      setWaiting(false);
      setIssuedRecovery(null);
      setRecoveryCode('');
      setRecoverySeconds(0);
      setRecoveryStatus('');
      setError(detail.replaced
        ? '这个座位已在另一台设备恢复，当前设备已退出座位。如需回到该座位，请让当前持有该座位的设备点击右上角「生成回座密码」再在此输入。'
        : '当前设备的座位凭证已失效。请让当前持有该座位的设备生成 4 位回座密码并在此输入。');
    };
    window.addEventListener('tabletop-seat-revoked', handleSeatRevoked);
    return () => window.removeEventListener('tabletop-seat-revoked', handleSeatRevoked);
  }, [room, seat]);

  React.useLayoutEffect(() => {
    const inGame = Boolean(seat && !waiting);
    document.body.classList.toggle('tt-in-game', inGame);
    document.body.classList.toggle(
      'tt-force-landscape',
      isDoudizhu || (inGame && landscapeMode),
    );
    return () => {
      document.body.classList.remove('tt-in-game');
      document.body.classList.remove('tt-force-landscape');
    };
  }, [seat, waiting, landscapeMode, isDoudizhu]);

  function toggleLandscapeMode() {
    setLandscapeMode((prev) => {
      const next = !prev;
      try {
        if (next) {
          void window.screen?.orientation?.lock?.('landscape')?.catch?.(() => {});
        } else {
          window.screen?.orientation?.unlock?.();
        }
      } catch {
        // 部分浏览器不支持原生方向锁定，走 CSS 横屏布局
      }
      return next;
    });
  }

  useEffect(() => {
    if (!issuedRecovery?.expiresAt) {
      setRecoverySeconds(0);
      return undefined;
    }
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((issuedRecovery.expiresAt - Date.now()) / 1000));
      setRecoverySeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [issuedRecovery]);

  useEffect(() => {
    let active = true;
    request(roomPath(room))
      .then((match) => {
        if (active) setInfo(match);
      })
      .catch((cause) => {
        if (active) setError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [room.game, room.matchID, retry]);

  useEffect(() => {
    if (!seat?.credentials) {
      setSeatVerified(true);
      return undefined;
    }
    let active = true;
    fetch(`${roomPath(room)}/resolve-seat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credentials: seat.credentials }),
    })
      .then(async (response) => {
        if (!active) return;
        if (response.status === 403) {
          clearSeat(room, seat.credentials);
          setSeat(null);
          setWaiting(false);
          setError('当前设备的座位凭证已失效。请让当前持有该座位的设备生成 4 位回座密码并在此输入。');
          setSeatVerified(true);
          return;
        }
        if (response.ok) {
          const resolved = await response.json();
          if (active && resolved?.playerID && String(resolved.playerID) !== String(seat.playerID)) {
            setSeat(
              saveSeat(room, {
                playerID: String(resolved.playerID),
                playerCredentials: seat.credentials,
              }),
            );
          }
        }
        if (active) setSeatVerified(true);
      })
      .catch(() => {
        if (active) setSeatVerified(true);
      });
    return () => {
      active = false;
    };
  }, [room, seat?.credentials, seat?.playerID, retry]);

  useEffect(() => {
    if (!seatingOpen || (seat && !waiting)) return undefined;
    let active = true;
    let pending = false;
    const timer = window.setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const match = await request(roomPath(room));
        if (active) setInfo(match);
      } catch {
        // The next refresh can recover a temporary network failure.
      } finally {
        pending = false;
      }
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [room, seatingOpen, seat, waiting]);

  async function changeSeat(targetID) {
    if (!canChangeSeat || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await request(roomPath(room) + '/seat', {
        playerID: seat.playerID,
        credentials: seat.credentials,
        targetID,
      });
      if (targetID === null) {
        clearSeat(room);
        setSeat(null);
      } else {
        setSeat(saveSeat(room, result));
      }
      setSelectedSeat(null);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setRetry((value) => value + 1);
      setBusy(false);
    }
  }

  async function shuffleSeats() {
    if (busy || !seat || seat.playerID !== '0' || room.game !== 'splendor')
      return;
    setBusy(true);
    setError('');
    try {
      const result = await request(`${roomPath(room)}/shuffle-seats`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
      });
      if (result?.seq) {
        handledSwapSeqRef.current = result.seq;
      }
      if (result?.playerID && String(result.playerID) !== String(seat.playerID)) {
        setSeat(
          saveSeat(room, {
            playerID: String(result.playerID),
            playerCredentials: seat.credentials,
          }),
        );
      }
      setRetry((value) => value + 1);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function renamePlayer(nextName) {
    const trimmed = typeof nextName === 'string' ? nextName.trim() : '';
    if (busy || !seat || !trimmed || room.game !== 'splendor') return false;
    setBusy(true);
    setError('');
    try {
      await request(`${roomPath(room)}/rename`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
        playerName: trimmed,
      });
      saveNickname(trimmed);
      setName(trimmed);
      setRetry((value) => value + 1);
      return true;
    } catch (cause) {
      setError(cause.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function voteAbandon(agree) {
    if (busy || !seat || room.game !== 'splendor') return;
    setBusy(true);
    setError('');
    try {
      await request(`${roomPath(room)}/vote-abandon`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
        agree: Boolean(agree),
      });
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function changePause(action) {
    if (busy || !seat || room.game !== 'splendor') return;
    setBusy(true);
    setError('');
    try {
      await request(`${roomPath(room)}/pause`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
        action,
      });
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function acceptSwap() {
    if (busy || !seat || room.game !== 'splendor') return;
    setBusy(true);
    setError('');
    try {
      const result = await request(`${roomPath(room)}/swap-seats`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
      });
      if (result?.seq) {
        handledSwapSeqRef.current = result.seq;
      }
      setSeat(saveSeat(room, result));
      setRetry((value) => value + 1);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  function handleSeatSwapped(nextPlayerID, seq) {
    if (!seat || !nextPlayerID || handledSwapSeqRef.current === seq) return;
    if (String(seat.playerID) === String(nextPlayerID)) return;
    handledSwapSeqRef.current = seq;
    setSeat(
      saveSeat(room, {
        playerID: String(nextPlayerID),
        playerCredentials: seat.credentials,
      }),
    );
    setRetry((value) => value + 1);
  }

  async function reclaimByNickname(trimmedName) {
    const result = await request(`${roomPath(room)}/reclaim-seat`, {
      playerName: trimmedName,
    });
    setSeat(saveSeat(room, result));
    setSelectedSeat(null);
    setError('');
  }

  async function join(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (
      !trimmed ||
      busy ||
      (isAvalon && (!seatingOpen || selectedSeat === null))
    )
      return;
    saveNickname(trimmed);
    setBusy(true);
    setError('');
    try {
      const result = await request(`${roomPath(room)}/join`, {
        playerName: trimmed,
        ...(selectedSeat !== null ? { playerID: selectedSeat } : {}),
      });
      setSeat(saveSeat(room, result));
      setSelectedSeat(null);
    } catch (cause) {
      const hasSameName = info?.players?.some(
        (p) => String(p?.name ?? '').trim() === trimmed,
      );
      if (hasSameName) {
        try {
          await reclaimByNickname(trimmed);
          return;
        } catch (reclaimErr) {
          setError(reclaimErr.message);
          return;
        }
      }
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteStatus('链接已复制，可以发给朋友。');
    } catch {
      setInviteStatus('可长按或右键点击上方链接，复制链接地址。');
    }
  }

  async function rematch() {
    if (rematchBusy) return;
    setRematchBusy(true);
    setRematchError('');
    try {
      const result = await request(`${roomPath(room)}/rematch`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
      });
      const nextRoom = { game: room.game, matchID: result.matchID };
      saveSeat(nextRoom, result);
      openRoom(nextRoom);
    } catch {
      setRematchError('暂时无法进入新一局，请重试。');
    } finally {
      setRematchBusy(false);
    }
  }
  async function startWithAI() {
    if (startingWithAI) return;
    setStartingWithAI(true);
    setError('');
    try {
      await request(`${roomPath(room)}/start-ai`, {
        credentials: seat.credentials,
      });
    } catch (cause) {
      setError(cause.message);
    } finally {
      setStartingWithAI(false);
    }
  }

  async function issueRecoveryCode() {
    if (
      recoveryBusy ||
      !seat ||
      (room.game !== 'splendor' && room.game !== 'rummikub')
    )
      return;
    setRecoveryBusy(true);
    setRecoveryError('');
    setRecoveryStatus('');
    try {
      const targetID = recoveryTargetID || seat.playerID;
      const result = await request(`${roomPath(room)}/seat-recovery-code`, {
        playerID: seat.playerID,
        credentials: seat.credentials,
        targetPlayerID: targetID,
      });
      setIssuedRecovery(result);
      setRecoverySeconds(Math.max(0, Math.ceil((result.expiresAt - Date.now()) / 1000)));
    } catch (cause) {
      setRecoveryError(cause.message);
    } finally {
      setRecoveryBusy(false);
    }
  }

  async function recoverSeat(event) {
    event.preventDefault();
    const code = recoveryCode.trim();
    if (recoveryBusy || !code) return;
    setRecoveryBusy(true);
    setRecoveryError('');
    try {
      const result = await request(`${roomPath(room)}/recover-seat`, {
        recoveryCode: code,
      });
      setSeat(saveSeat(room, result));
      setRecoveryCode('');
      setRetry((value) => value + 1);
    } catch (cause) {
      setRecoveryError(cause.message);
    } finally {
      setRecoveryBusy(false);
    }
  }

  const showRecoveryTrigger =
    info && seat && (room.game === 'splendor' || room.game === 'rummikub');
  const [headerRightSlot, setHeaderRightSlot] = useState(null);

  useEffect(() => {
    setHeaderRightSlot(document.getElementById('tt-header-right-slot'));
  }, []);

  const headerActionButtons =
    showRecoveryTrigger || waiting ? (
      <div className="tt-room-header-actions tt-in-topbar">
        {showRecoveryTrigger && (
          <button
            type="button"
            className="tt-button tt-secondary tt-topbar-action-btn"
            onClick={() => {
              setShowRecovery(true);
              setRecoveryError('');
              setRecoveryStatus('');
            }}
          >
            生成回座密码
          </button>
        )}
        {waiting && (
          <button
            type="button"
            className="tt-button tt-primary tt-topbar-action-btn"
            onClick={() => {
              setShowInvite(!showInvite);
              setInviteStatus('');
            }}
            aria-controls="tt-room-invite"
            aria-expanded={showInvite}
          >
            邀请好友
          </button>
        )}
      </div>
    ) : null;

  return (
    <>
      {headerRightSlot && headerActionButtons
        ? createPortal(headerActionButtons, headerRightSlot)
        : null}
      {seat && !waiting && (
        <button
          type="button"
          className="tt-floating-menu-btn"
          onClick={() => setShowRoomMenu(true)}
          title="房间功能菜单（返回大厅 / 回座密码）"
          aria-label="打开房间功能菜单"
        >
          ☰
        </button>
      )}
      {showRoomMenu && (
        <div
          className="splendor-mobile-overlay"
          role="presentation"
          onClick={() => setShowRoomMenu(false)}
        >
          <section
            className="splendor-mobile-dialog tt-room-menu-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="房间功能菜单"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="splendor-mobile-dialog-heading">
              <strong>{game.title} · 房间菜单</strong>
              <button
                type="button"
                onClick={() => setShowRoomMenu(false)}
                aria-label="关闭菜单"
              >
                ×
              </button>
            </div>
            <p className="tt-recovery-desc">
              {isDoudizhu ? (
                roomCodeButton
              ) : (
                <>房间号：<code>{room.matchID}</code></>
              )}
            </p>
            <div className="tt-room-menu-actions">
              {!isDoudizhu && (
                <button
                  type="button"
                  className="tt-button tt-secondary"
                  onClick={() => {
                    toggleLandscapeMode();
                    setShowRoomMenu(false);
                  }}
                >
                  {landscapeMode ? '📱 恢复竖屏模式' : '📱 切换横屏模式'}
                </button>
              )}
              {info && seat && (room.game === 'splendor' || room.game === 'rummikub') && (
                <button
                  type="button"
                  className="tt-button tt-secondary"
                  onClick={() => {
                    setShowRoomMenu(false);
                    setShowRecovery(true);
                    setRecoveryError('');
                    setRecoveryStatus('');
                  }}
                >
                  🔑 生成回座密码
                </button>
              )}
              <button
                type="button"
                className="tt-button tt-secondary"
                onClick={() => {
                  setShowRoomMenu(false);
                  setRetry((value) => value + 1);
                }}
              >
                🔄 刷新同步房间
              </button>
              <a
                href="#/"
                className="tt-button tt-primary"
                onClick={() => setShowRoomMenu(false)}
              >
                ← 返回游戏大厅
              </a>
            </div>
          </section>
        </div>
      )}
      {showRecovery && info && seat && (room.game === 'splendor' || room.game === 'rummikub') && (
        <div
          className="splendor-mobile-overlay"
          role="presentation"
          onClick={() => setShowRecovery(false)}
        >
          <section
            className="splendor-mobile-dialog tt-recovery-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="生成回座密码"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="splendor-mobile-dialog-heading">
              <strong>换设备回座 · 生成回座密码</strong>
              <button
                type="button"
                onClick={() => setShowRecovery(false)}
                aria-label="关闭弹窗"
              >
                ×
              </button>
            </div>
            <p className="tt-recovery-desc">
              先选择需要回座的玩家，为其生成一次性 4 位回座密码（10 分钟内有效，使用后立即失效）。
            </p>
            <label className="tt-recovery-target-label">
              选择玩家
              <select
                value={recoveryTargetID || seat.playerID}
                onChange={(event) => {
                  setRecoveryTargetID(event.target.value);
                  setIssuedRecovery(null);
                  setRecoveryStatus('');
                  setRecoveryError('');
                }}
              >
                {(info?.players ?? [])
                  .filter((p) => p?.name)
                  .map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      座位 {Number(p.id) + 1} · {p.name}
                      {String(p.id) === String(seat.playerID) ? '（我）' : ''}
                    </option>
                  ))}
              </select>
            </label>
            {!issuedRecovery ? (
              <button
                type="button"
                className="tt-button tt-primary tt-recovery-generate"
                disabled={recoveryBusy}
                onClick={issueRecoveryCode}
              >
                {recoveryBusy ? '正在生成…' : '为该玩家生成一次性回座密码'}
              </button>
            ) : (
              <div className="tt-seat-recovery-code" role="status">
                <strong>{issuedRecovery.recoveryCode}</strong>
                <span>
                  已为「{issuedRecovery.targetName ?? '目标玩家'}」生成回座密码，使用后对应原设备会退出该座位。
                  {recoverySeconds > 0
                    ? ` 有效期还剩 ${Math.floor(recoverySeconds / 60)}:${String(recoverySeconds % 60).padStart(2, '0')}。`
                    : ' 回座密码已过期，请重新生成。'}
                </span>
                <div className="tt-seat-recovery-actions">
                  <button
                    type="button"
                    className="tt-button tt-primary"
                    disabled={recoveryBusy || recoverySeconds === 0}
                    onClick={async () => {
                      setRecoveryError('');
                      setRecoveryStatus('');
                      try {
                        const roomUrl = `${window.location.origin}/#/room/${room.game}/${room.matchID}`;
                        await navigator.clipboard.writeText(
                          `请先打开「${game.title}」房间链接：${roomUrl}\n然后在页面下方「恢复我的座位」输入 4 位回座密码：${issuedRecovery.recoveryCode}`,
                        );
                        setRecoveryStatus('已复制房间链接与回座密码，发给好友即可直接回座。');
                      } catch {
                        setRecoveryError('复制失败，请长按密码手动复制。');
                      }
                    }}
                  >
                    复制回座链接+密码
                  </button>
                  <button
                    type="button"
                    className="tt-button tt-secondary"
                    disabled={recoveryBusy || recoverySeconds === 0}
                    onClick={async () => {
                      setRecoveryError('');
                      setRecoveryStatus('');
                      try {
                        await navigator.clipboard.writeText(
                          issuedRecovery.recoveryCode,
                        );
                        setRecoveryStatus('回座密码已复制（需先进入原房间再输入）。');
                      } catch {
                        setRecoveryError('复制失败，请长按密码手动复制。');
                      }
                    }}
                  >
                    仅复制密码
                  </button>
                  <button
                    type="button"
                    className="tt-button tt-secondary"
                    disabled={recoveryBusy}
                    onClick={issueRecoveryCode}
                  >
                    {recoveryBusy ? '正在生成…' : '重新生成'}
                  </button>
                </div>
              </div>
            )}
            {recoveryStatus && (
              <p className="tt-recovery-status" role="status">
                {recoveryStatus}
              </p>
            )}
            {recoveryError && (
              <p className="tt-notice tt-error" role="alert">
                {recoveryError}
              </p>
            )}
          </section>
        </div>
      )}
      {error && (
        <p className="tt-notice tt-error" role="alert">
          {error}
        </p>
      )}
      {!info &&
        (error ? (
          <button
            className="tt-button tt-secondary"
            type="button"
            onClick={() => {
              setError('');
              setRetry((value) => value + 1);
            }}
          >
            重新连接
          </button>
        ) : (
          <p className="tt-notice" role="status">
            正在查找房间…
          </p>
        ))}
      {info && seatVerified &&
        (seat ? (
          <>
            {canChangeSeat && isAvalon && (
              <details className="tt-panel tt-avalon-seat-controls">
                <summary>换座或离座</summary>
                <AvalonSeatChoices
                  players={info.players}
                  currentID={seat.playerID}
                  disabled={busy}
                  onSelect={changeSeat}
                />
                <button
                  type="button"
                  className="tt-button tt-secondary"
                  disabled={busy}
                  onClick={() => changeSeat(null)}
                >
                  离开座位
                </button>
              </details>
            )}
            <GameClient
              key={`board:${seat.playerID}`}
              matchID={room.matchID}
              playerID={seat.playerID}
              credentials={seat.credentials}
              onWaitingChange={setWaiting}
              onRematch={rematch}
              rematchBusy={rematchBusy}
              rematchError={rematchError}
              {...(room.game === 'splendor'
                ? {
                    onSelectSeat: canChangeSeat ? changeSeat : undefined,
                    onShuffleSeats:
                      waiting && seat.playerID === '0'
                        ? shuffleSeats
                        : undefined,
                    onAcceptSwap: waiting ? acceptSwap : undefined,
                    onSeatSwapped: handleSeatSwapped,
                    onVoteAbandon: voteAbandon,
                    onPauseAction: changePause,
                    onRename: renamePlayer,
                    onRefreshRoom: () => setRetry((value) => value + 1),
                    serverPlayers: info?.players,
                    seatBusy: busy,
                  }
                : {})}
              {...(seat.playerID === '0'
                ? { onStartWithAI: startWithAI, startingWithAI }
                : {})}
            />
            <VoicePanel
              key={`voice:${seat.playerID}`}
              gameName={room.game}
              matchID={room.matchID}
              onSeatReplaced={
                room.game === 'splendor' || room.game === 'rummikub'
                  ? announceSeatLost
                  : undefined
              }
              {...seat}
            />
          </>
        ) : (
          <>
            <form className="tt-panel tt-join" onSubmit={join}>
              <h2>在这张桌上入座</h2>
              <p>{info.players.length} 人房间</p>
              {seatingOpen ? (
                <AvalonSeatChoices
                  players={info.players}
                  selectedID={selectedSeat}
                  disabled={busy}
                  onSelect={(id) =>
                    setSelectedSeat((current) =>
                      !isAvalon && current === id ? null : id,
                    )
                  }
                />
              ) : (
                isAvalon && <p>当前房间已停止入座。</p>
              )}
              <label>
                你的昵称
                <span className="tt-nickname-row">
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="请输入昵称"
                    autoComplete="nickname"
                    maxLength={20}
                    required
                  />
                  <button
                    type="button"
                    className="tt-random-name-btn"
                    onClick={() => setName((prev) => randomChineseNickname(prev))}
                    title="随机生成 2–6 个汉字的昵称"
                  >
                    🎲 随机
                  </button>
                </span>
              </label>
              <button
                className="tt-button tt-primary"
                disabled={
                  busy || (isAvalon && (!seatingOpen || selectedSeat === null))
                }
                type="submit"
              >
                {busy ? '正在加入…' : '加入房间'}
              </button>
              {info?.players?.some(
                (p) => String(p?.name ?? '').trim() === name.trim() && name.trim(),
              ) && (
                <button
                  type="button"
                  className="tt-button tt-secondary"
                  disabled={busy}
                  onClick={async () => {
                    const trimmed = name.trim();
                    if (!trimmed || busy) return;
                    setBusy(true);
                    setError('');
                    try {
                      await reclaimByNickname(trimmed);
                    } catch (cause) {
                      setError(cause.message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  🪑 直接回到「{name.trim()}」的座位
                </button>
              )}
            </form>
            {(room.game === 'splendor' || room.game === 'rummikub') && (
              <form className="tt-panel tt-seat-recovery tt-join-recovery" onSubmit={recoverSeat}>
                <h2>已有{games[room.game]?.title ?? ''}座位？</h2>
                <p>输入当前设备生成的一次性回座码，恢复原来的座位与游戏进度。</p>
                <label>
                  一次性回座码
                  <input
                    value={recoveryCode}
                    onChange={(event) =>
                      setRecoveryCode(event.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                    placeholder="输入 4 位数字回座密码"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={4}
                    pattern="[0-9]{4}"
                    required
                  />
                </label>
                <button
                  type="button"
                  className="tt-button tt-secondary"
                  disabled={recoveryBusy}
                  onClick={async () => {
                    try {
                      const pasted = await navigator.clipboard.readText();
                      if (pasted) {
                        setRecoveryCode(pasted.replace(/\D/g, '').slice(0, 4));
                      }
                    } catch {
                      setRecoveryError('无法读取剪贴板，请手动输入回座密码。');
                    }
                  }}
                >
                  从剪贴板粘贴
                </button>
                <button
                  type="submit"
                  className="tt-button tt-secondary"
                  disabled={recoveryBusy || recoveryCode.trim().length !== 4}
                >
                  {recoveryBusy ? '正在恢复…' : '恢复我的座位'}
                </button>
                {recoveryError && (
                  <p className="tt-notice tt-error" role="alert">
                    {recoveryError}
                  </p>
                )}
              </form>
            )}
          </>
        ))}
      {waiting && showInvite && (
        <section
          ref={invitePanel}
          id="tt-room-invite"
          className="tt-invite-popover"
          aria-label="房间邀请"
        >
          <div>
            房间号 <code>{room.matchID}</code>
          </div>
          <a className="tt-invite-link" href={inviteUrl}>
            {inviteUrl}
          </a>
          <div className="tt-invite-actions">
            <button
              className="tt-button tt-primary"
              type="button"
              onClick={copy}
            >
              复制邀请链接
            </button>
            <button
              className="tt-button tt-secondary"
              type="button"
              onClick={() => setShowInvite(false)}
            >
              关闭
            </button>
          </div>
          {inviteStatus && <span role="status">{inviteStatus}</span>}
        </section>
      )}
    </>
  );
}

export function TabletopApp() {
  const [room, setRoom] = useState(readRoom);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    const listener = () => setRoom(readRoom());
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
  }, []);

  const currentGame = room ? games[room.game] : null;

  useEffect(() => {
    if (currentGame) {
      document.title = `${currentGame.title} · 小褚游戏厅`;
    } else {
      document.title = '小褚游戏厅';
    }
    setCopiedId(false);
  }, [currentGame, room?.matchID]);

  async function handleCopyRoomId() {
    if (!room?.matchID) return;
    try {
      await navigator.clipboard.writeText(room.matchID);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // 忽略剪贴板权限拒绝
    }
  }

  const roomCodeButton = room && (
    <button
      type="button"
      className="tt-header-room-code"
      onClick={handleCopyRoomId}
      title="点击复制房间号"
    >
      <span>房间号</span>
      <code>{room.matchID}</code>
      <em className="tt-header-copy-tip">{copiedId ? '已复制' : '复制'}</em>
    </button>
  );

  return (
    <div className="tt-site" data-game={room?.game}>
      <header className={`tt-site-header${room ? ' is-in-room' : ''}`}>
        <div className="tt-header-left">
          <a
            href="#/"
            className="tt-brand"
            title={room ? '点击返回游戏大厅' : '小褚游戏厅'}
          >
            <BrandLogo size={28} className="tt-brand-logo" />
            <span className="tt-brand-name">小褚游戏厅</span>
            {room && <span className="tt-brand-back-hint">← 返回大厅</span>}
          </a>
        </div>

        <div className="tt-header-center">
          {room && currentGame && (
            <div className="tt-header-room-pill">
              <span className="tt-header-game-symbol" aria-hidden="true">
                {currentGame.symbol}
              </span>
              <strong className="tt-header-game-title">{currentGame.title}</strong>
              <span className="tt-header-room-sep" aria-hidden="true" />
              {roomCodeButton}
            </div>
          )}
        </div>

        <div className="tt-header-right" id="tt-header-right-slot" />
      </header>
      <main className="tt-main">
        {room ? (
          <Room key={seatKey(room)} room={room} roomCodeButton={roomCodeButton} />
        ) : (
          <Home />
        )}
      </main>
    </div>
  );
}
