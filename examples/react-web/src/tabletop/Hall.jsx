import React, { useEffect, useMemo, useState, useRef } from 'react';
import './hall-modern.css';

const FAVORITES_KEY = 'tabletop-favorite-games';
const PRESET_KEY = 'tabletop-room-presets';
import { settingsFor } from './shared/room-settings';

function safeRead(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // Private browsing and full storage must not block the lobby.
  }
}

function playerCount(counts = []) {
  if (!counts.length) return '多人';
  if (counts.length === 1 || counts[0] === counts.at(-1))
    return `${counts[0]} 人`;
  return `${counts[0]}–${counts.at(-1)} 人`;
}

function artwork(item, key) {
  if (item.art) {
    return (
      <span className="tt-modern-art-cards" aria-hidden="true">
        {item.art.slice(0, 3).map((card, index) => (
          <span
            key={index}
            className={`tt-modern-mini-card tt-modern-mini-card-${index}`}
          >
            {Array.isArray(card) ? card.join('·') : card}
          </span>
        ))}
      </span>
    );
  }
  return (
    <span className="tt-modern-symbol" aria-hidden="true">
      {item.symbol || key.slice(0, 1).toUpperCase()}
    </span>
  );
}

function featureBadges(item) {
  return (
    <span className="tt-modern-features" aria-label="支持的功能">
      {item.ai !== false && <span title="支持 AI 补位">AI</span>}
      {item.voice !== false && <span title="支持语音">语音</span>}
      {item.externalPath && <span title="独立游戏入口">独立</span>}
    </span>
  );
}

function newRequestID() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
}

function SelectField({ label, value, onChange, children, id }) {
  return (
    <label className="tt-modern-field" htmlFor={id}>
      <span>{label}</span>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

function RoomOptions({ gameKey, gameItem, options, setOptions }) {
  const patch = (key, value) =>
    setOptions((current) => ({ ...current, [key]: value }));
  const hasSeries = gameKey === 'doudizhu' || gameItem.card;
  const variant = gameItem.card ? settingsFor(gameKey).at(-1) : null;
  if (!hasSeries && !gameItem.difficulty) return null;
  return (
    <div className="tt-modern-options">
      {hasSeries && (
        <div className="tt-modern-option-grid">
          <SelectField
            label="对局局数"
            id="hall-series"
            value={String(options.seriesTarget)}
            onChange={(value) => patch('seriesTarget', Number(value))}
          >
            <option value="1">1 局</option>
            <option value="5">5 局</option>
            <option value="10">10 局</option>
            <option value="0">不限</option>
          </SelectField>
          <SelectField
            label="每步时限"
            id="hall-seconds"
            value={String(options.seconds)}
            onChange={(value) => patch('seconds', Number(value))}
          >
            <option value="60">60 秒</option>
            <option value="15">15 秒</option>
            <option value="30">30 秒</option>
            <option value="90">90 秒</option>
            <option value="0">不限</option>
          </SelectField>
        </div>
      )}
      {variant && (
        <SelectField
          label={variant[0]}
          id="hall-rule"
          value={String(options[variant[1]])}
          onChange={(value) =>
            patch(
              variant[1],
              variant[2].find((v) => String(v) === value),
            )
          }
        >
          {variant[2].map((v, i) => (
            <option key={v} value={v}>
              {variant[3]?.[i] ?? v}
            </option>
          ))}
        </SelectField>
      )}
      {gameItem.difficulty && (
        <SelectField
          label="AI 难度"
          id="hall-difficulty"
          value={options.difficulty}
          onChange={(value) => patch('difficulty', value)}
        >
          <option value="easy">简单</option>
          <option value="normal">普通</option>
          <option value="hard">困难</option>
        </SelectField>
      )}
      {['doudizhu', 'paodekuai'].includes(gameKey) && (
        <>
          {gameKey === 'doudizhu' && (
            <fieldset className="tt-modern-checks">
              <legend>附加玩法</legend>
              <label>
                <input
                  type="checkbox"
                  checked={options.laizi}
                  onChange={(event) => patch('laizi', event.target.checked)}
                />
                癞子
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={options.noShuffle}
                  onChange={(event) => patch('noShuffle', event.target.checked)}
                />
                不洗牌
              </label>
            </fieldset>
          )}
          <div className="tt-modern-option-grid tt-modern-counter-options">
            <SelectField
              label="记牌器"
              id="hall-counter-enabled"
              value={String(options.counterEnabled)}
              onChange={(value) => patch('counterEnabled', value === 'true')}
            >
              <option value="true">开启</option>
              <option value="false">关闭</option>
            </SelectField>
            <label className="tt-modern-field" htmlFor="hall-counter-uses">
              <span>每人每局记牌次数</span>
              <input
                id="hall-counter-uses"
                type="number"
                inputMode="numeric"
                min="0"
                max="99"
                step="1"
                value={options.counterUses}
                onChange={(event) => {
                  const value = Math.max(
                    0,
                    Math.min(99, Math.trunc(Number(event.target.value) || 0)),
                  );
                  patch('counterUses', value);
                }}
              />
            </label>
          </div>
          <small className="tt-modern-option-note">
            记牌器每次展开扣除一次，次数为 0 表示不限。
          </small>
        </>
      )}
    </div>
  );
}

export function Hall({
  games,
  accessInfo,
  createSeat,
  joinByCode,
  readSavedNickname,
  randomChineseNickname,
  recent = [],
  onHistory,
  openRoom,
}) {
  const [game, setGame] = useState('splendor');
  const [name, setName] = useState(() => readSavedNickname?.() || '');
  const [compact, setCompact] = useState(
    () => matchMedia('(max-width: 920px)').matches,
  );
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const owner = JSON.stringify(accessInfo?.username ?? null);
  const pending = useRef(null);
  const configuration = useRef(null);
  const presetKey = PRESET_KEY + owner;
  const [presets, setPresets] = useState(() => safeRead(presetKey, {}));
  const [notice, setNotice] = useState('');
  const [drafts, setDrafts] = useState({});
  useEffect(() => {
    const media = matchMedia('(max-width: 920px)');
    function update() {
      setCompact(media.matches);
      setShowConfig(false);
    }
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [code, setCode] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [panelTab, setPanelTab] = useState('create');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [joinError, setJoinError] = useState('');
  const [showConfig, setShowConfig] = useState(false);
  const [favorites, setFavorites] = useState(() => {
    const ids = safeRead(FAVORITES_KEY + owner, []);
    return new Set(Array.isArray(ids) ? ids : []);
  });

  const allowed = Array.isArray(accessInfo?.allowedGames)
    ? new Set(accessInfo.allowedGames)
    : null;
  const allEntries = useMemo(
    () =>
      Object.entries(games).filter(
        ([key, item]) =>
          (!allowed || allowed.has(key)) &&
          (!item.externalPath ||
            accessInfo?.[`${key}Path`] === item.externalPath),
      ),
    [games, accessInfo],
  );
  const visibleEntries = useMemo(() => {
    const text = query.trim().toLowerCase();
    return allEntries.filter(([key, item]) => {
      if (onlyFavorites && !favorites.has(key)) return false;
      if (category !== 'all' && (item.category || 'strategy') !== category)
        return false;
      if (!text) return true;
      return [item.title, item.alias, item.kind, item.description, key]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(text);
    });
  }, [allEntries, category, query, onlyFavorites, favorites]);
  const current = visibleEntries.find(([id]) => id === game)?.[1];
  const defaults = current
    ? {
        count: current.counts[0],
        ...(current.card || game === 'doudizhu'
          ? Object.fromEntries(
              settingsFor(game).map(([, key, values]) => [key, values[0]]),
            )
          : {}),
        ...(game === 'doudizhu' ? { laizi: false, noShuffle: false } : {}),
        ...(current.difficulty ? { difficulty: 'normal' } : {}),
      }
    : {};
  const options = { ...defaults, ...(drafts[game] ?? presets[game]) };
  const count = current?.counts.includes(options.count)
    ? options.count
    : defaults.count;
  const setOptions = (fn) => {
    setNotice('');
    setDrafts((prev) => ({ ...prev, [game]: fn(options) }));
  };
  function persist(reset = false) {
    const next = { ...presets };
    if (reset) {
      delete next[game];
      setOptions(() => defaults);
    } else next[game] = options;
    setPresets(next);
    setNotice(
      safeWrite(presetKey, next)
        ? reset
          ? '已恢复默认'
          : '已保存为默认'
        : '本次生效，浏览器未保存',
    );
  }
  const searchBox = (
    <input
      type="search"
      className="tt-search-input"
      value={query}
      onChange={(event) => setQuery(event.target.value)}
      placeholder="搜索游戏名或玩法…"
      aria-label="搜索游戏"
    />
  );
  const roomHistory = recent
    .filter(
      (entry, index, all) =>
        entry?.matchID &&
        all.findIndex((item) => item.matchID === entry.matchID) === index,
    )
    .slice(0, 4);

  useEffect(() => {
    if (!current) {
      setGame(visibleEntries.length === 1 ? visibleEntries[0][0] : '');
      setShowConfig(false);
    }
  }, [current, visibleEntries]);
  useEffect(() => {
    setNotice('');
    setError('');
  }, [game]);
  useEffect(() => {
    if (!compact || !showConfig) return;
    const prior = document.activeElement;
    const dialog = configuration.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      prior?.focus({ preventScroll: true });
    };
  }, [compact, showConfig]);

  function selectGame(key) {
    if (!games[key].externalPath && !navigator.connection?.saveData) {
      // 只预取用户明确选中的游戏。预取失败时，进房仍会重试。
      import('./game-clients')
        .then((module) => module.preloadGame(key))
        .catch(() => {});
    }
    setGame(key);
    setError('');
    setJoinError('');
    setShowConfig(true);
    setPanelTab('create');
  }

  function toggleFavorite(key) {
    setFavorites((value) => {
      const next = new Set(value);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      safeWrite(FAVORITES_KEY + owner, [...next]);
      return next;
    });
  }

  async function create(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy || !current) return;
    setBusy(true);
    setError('');
    const { count: _count, ...setupData } = options;
    const key = JSON.stringify([game, count, trimmed, setupData]);
    if (pending.current?.key !== key)
      pending.current = { key, id: newRequestID() };
    const requestID = pending.current.id;
    try {
      await createSeat({ game, count, name: trimmed, setupData, requestID });
    } catch (cause) {
      if (cause.status === 409) pending.current = null;
      setError(cause?.message || '创建房间失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  async function join(event) {
    event.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) return;
    setBusy(true);
    setJoinError('');
    try {
      await joinByCode(trimmed);
    } catch (cause) {
      setJoinError(cause?.message || '找不到房间，请核对房间号。');
    } finally {
      setBusy(false);
    }
  }

  const Dock = compact ? 'dialog' : 'aside';
  const categories = [
    ['all', `全部 (${allEntries.length})`],
    ['strategy', '策略桌游'],
    ['tiles', '传统牌类'],
    ['board', '休闲游戏'],
    ['poker', '扑克类'],
  ];

  return (
    <div className="tt-hall tt-modern-hall">
      {window.location.hash.startsWith('#/room/avalon/') && (
        <p className="tt-notice" role="status">
          旧版阿瓦隆房间已停用，请向房主索取新的圆桌房间链接。
          {allEntries.some(([key]) => key === 'avalon') && (
            <a href={games.avalon.externalPath}>进入阿瓦隆圆桌</a>
          )}
        </p>
      )}
      <section className="tt-modern-hero tt-hero" aria-labelledby="tt-title">
        <div>
          <span className="tt-hero-badge">
            在线桌游大厅 · 共 {allEntries.length} 款可玩
          </span>
          <h1 id="tt-title">找朋友，随时开一局。</h1>
        </div>
        <form className="tt-modern-quick-join" onSubmit={join}>
          <label htmlFor="hall-quick-code">输入房间号或邀请链接</label>
          <div>
            <input
              required
              id="hall-quick-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="输入房间号或邀请链接"
              aria-label="快速加入房间"
            />
            <button type="submit" disabled={busy}>
              加入
            </button>
          </div>
          {joinError && <small role="alert">{joinError}</small>}
        </form>
        {compact && searchBox}
      </section>
      {roomHistory.length > 0 && (
        <section className="tt-modern-recent" aria-label="最近房间">
          <strong>
            {roomHistory.some((r) => r.canResume)
              ? '继续上局'
              : roomHistory.length
                ? '最近游玩'
                : '游戏大厅'}
          </strong>
          {roomHistory.map((entry) => (
            <button
              type="button"
              key={entry.matchID}
              onClick={() =>
                entry.canResume
                  ? openRoom({ game: entry.game, matchID: entry.matchID })
                  : onHistory(entry.matchID)
              }
            >
              {games[entry.game]?.symbol || '◆'}
              <span>{games[entry.game]?.title || entry.game}</span>
              <small>{entry.canResume ? '继续进入' : '查看记录'}</small>
            </button>
          ))}
          <button
            type="button"
            className="tt-modern-history"
            onClick={() => onHistory()}
          >
            我的战绩 →
          </button>
        </section>
      )}
      <div className="tt-modern-workbench tt-workbench">
        <section
          className="tt-modern-catalog tt-catalog"
          aria-labelledby="tt-game-step"
        >
          <div className="tt-modern-toolbar tt-catalog-toolbar">
            <div
              className="tt-filter-pills"
              role="tablist"
              aria-label="游戏分类"
            >
              {categories.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={category === id}
                  className={`tt-filter-pill${category === id ? ' is-active' : ''}`}
                  onClick={() => setCategory(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {!compact && searchBox}
          </div>
          <div className="tt-modern-catalog-heading">
            <strong id="tt-game-step">
              {onlyFavorites ? '我的收藏' : '选择游戏'} ·{' '}
              {visibleEntries.length}
            </strong>
            {!roomHistory.length && (
              <button
                type="button"
                style={{ marginLeft: 'auto' }}
                onClick={() => onHistory()}
              >
                我的战绩
              </button>
            )}
            <button
              type="button"
              aria-pressed={onlyFavorites}
              onClick={() => setOnlyFavorites(!onlyFavorites)}
            >
              {onlyFavorites ? '显示全部' : '★ 只看收藏'}
            </button>
          </div>
          {visibleEntries.length === 0 ? (
            <div className="tt-empty-catalog">
              <strong>没有找到匹配的游戏</strong>
              <span>
                {onlyFavorites
                  ? '点击卡片右上角的星标收藏游戏'
                  : '试试搜索“扑克”或“策略”'}
              </span>
            </div>
          ) : (
            <div className="tt-games" aria-label="选择游戏">
              {visibleEntries.map(([key, item]) => {
                const selected = key === game;
                return (
                  <div
                    key={key}
                    className={`tt-game tt-game--${key}${selected ? ' is-selected' : ''}`}
                  >
                    <button
                      type="button"
                      className="tt-modern-choice"
                      aria-label={`选择${item.title}，${playerCount(item.counts)}`}
                      aria-pressed={selected}
                      disabled={busy}
                      onClick={() => selectGame(key)}
                    />
                    <span className="tt-game-art tt-modern-game-art">
                      {artwork(item, key)}
                      <em className="tt-game-count-badge">
                        {playerCount(item.counts)}
                      </em>
                      <button
                        type="button"
                        className={`tt-modern-star${favorites.has(key) ? ' is-favorite' : ''}`}
                        aria-label={
                          favorites.has(key)
                            ? `取消收藏${item.title}`
                            : `收藏${item.title}`
                        }
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleFavorite(key);
                        }}
                      >
                        ★
                      </button>
                    </span>
                    <span className="tt-game-info">
                      <span className="tt-game-meta">{item.kind}</span>
                      <strong>{item.title}</strong>
                      <span className="tt-game-desc">{item.description}</span>
                      <span className="tt-game-status">
                        {featureBadges(item)}
                        {selected && (
                          <span className="tt-modern-picked">已选</span>
                        )}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        {current ? (
          <Dock
            ref={configuration}
            onCancel={() => setShowConfig(false)}
            id="lobby-action-dock"
            className={`tt-modern-dock tt-dock${showConfig ? ' is-open' : ''}`}
            aria-labelledby="tt-config-step"
          >
            <div className="tt-dock-head">
              <span className="tt-dock-symbol">{current.symbol}</span>
              <div>
                <span className="tt-dock-kind">
                  {current.kind} · {playerCount(current.counts)}
                </span>
                <h2 id="tt-config-step">{current.title}</h2>
              </div>
              <button
                type="button"
                className="tt-modern-close"
                onClick={() => setShowConfig(false)}
                aria-label="关闭房间配置"
              >
                ×
              </button>
            </div>
            {current.externalPath ? (
              <div className="tt-panel tt-dock-form">
                <p className="tt-notice">{current.description}</p>
                <button
                  type="button"
                  className="tt-button tt-primary"
                  onClick={() => window.location.assign(current.externalPath)}
                >
                  进入「{current.title}」游戏 →
                </button>
              </div>
            ) : (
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
                  <form
                    className="tt-panel tt-dock-form"
                    id="create-room"
                    onSubmit={create}
                  >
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
                          onClick={() =>
                            setName(
                              (value) =>
                                randomChineseNickname?.(value) || value,
                            )
                          }
                        >
                          🎲 随机
                        </button>
                      </span>
                    </label>
                    {current.counts.length > 1 && (
                      <SelectField
                        label="游戏人数"
                        id="hall-count"
                        value={String(count)}
                        onChange={(value) =>
                          setOptions((o) => ({ ...o, count: Number(value) }))
                        }
                      >
                        {current.counts.map((value) => (
                          <option key={value} value={value}>
                            {value} 人
                          </option>
                        ))}
                      </SelectField>
                    )}
                    <RoomOptions
                      gameKey={game}
                      gameItem={current}
                      options={options}
                      setOptions={setOptions}
                    />
                    {Object.keys(defaults).length > 1 ||
                    current.counts.length > 1 ? (
                      <div className="tt-preset-tools">
                        <button type="button" onClick={() => persist()}>
                          保存为默认
                        </button>
                        <button type="button" onClick={() => persist(true)}>
                          重置
                        </button>
                        <small role="status">{notice}</small>
                      </div>
                    ) : null}
                    <button
                      className="tt-button tt-primary"
                      disabled={busy}
                      type="submit"
                    >
                      {busy ? '正在创建…' : `立即创建「${current.title}」`}
                    </button>
                    {error && (
                      <p className="tt-notice tt-error" role="alert">
                        {error}
                        <button type="submit" disabled={busy}>
                          重试
                        </button>
                      </p>
                    )}
                  </form>
                ) : (
                  <form
                    className="tt-panel tt-dock-form"
                    id="join-room"
                    onSubmit={join}
                  >
                    <label>
                      房间号
                      <input
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                        maxLength={512}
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
                      识别并加入房间
                    </button>
                    {joinError && (
                      <p className="tt-notice tt-error" role="alert">
                        {joinError}
                      </p>
                    )}
                  </form>
                )}
              </>
            )}
          </Dock>
        ) : (
          !compact &&
          visibleEntries.length > 0 && (
            <div className="tt-empty-catalog">选择左侧的游戏，开始配置房间</div>
          )
        )}
      </div>
    </div>
  );
}
