import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SharedGameLobby,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import {
  TurnCueToast,
  TurnProgressBar,
  useTurnCue,
} from '../../shared/TurnCueSupport';
import {
  DDZ_COUNTER_RANKS,
  DDZ_TYPE_LABEL,
  classifyDdzHand,
  findAllDdzHints,
  smartPickDdzFromSelection,
} from './doudizhu';
import { playAudioFile } from '../../shared/gameAudio';
import { TableMusic, useTableMusic } from './TableMusic';
import {
  InteractionLayer,
  InteractionMenu,
  useInteractionCooldown,
  useTablePopup,
} from './TableInteractions';
import { PlayEffect } from './PlayEffect';
import { usePlayFeedback } from './usePlayFeedback';
import Settlement from './Settlement';
import { CardArt, CardArtFilters } from './CardArt';

const rankLabels = new Map(
  DDZ_COUNTER_RANKS.map(({ rank, label }) => [rank, label]),
);
const bombLabels = { soft: '软炸', hard: '硬炸', pure: '纯癞炸' };
const douzeroNote = '出牌优先使用 DouZero，未配置或服务异常时改用规则 AI。';

function modeLabel(options, wildRank) {
  const labels = [];
  if (options?.noShuffle) labels.push('不洗牌');
  if (options?.laizi) {
    labels.push(wildRank == null ? '癞子' : `癞子 ${rankLabels.get(wildRank)}`);
  }
  return labels.join(' · ') || '经典';
}

function playLabel(pattern) {
  const name = bombLabels[pattern.bombKind] ?? DDZ_TYPE_LABEL[pattern.type];
  const ranks = pattern.wildAs?.map((rank) => rankLabels.get(rank));
  return ranks?.length ? `${name} · 癞子作 ${ranks.join('、')}` : name;
}

export function DoudizhuOptions({ options, setOptions }) {
  return (
    <>
      <fieldset className="tt-options ddz-room-rules">
        <legend>附加玩法（可多选）</legend>
        <div>
          <label>
            <input
              type="checkbox"
              name="laizi"
              checked={options.laizi}
              onChange={({ target }) =>
                setOptions({
                  ...options,
                  laizi: target.checked,
                  botLevel: 'normal',
                })
              }
            />
            癞子
          </label>
          <label>
            <input
              type="checkbox"
              name="noShuffle"
              checked={options.noShuffle}
              onChange={({ target }) =>
                setOptions({ ...options, noShuffle: target.checked })
              }
            />
            不洗牌
          </label>
        </div>
        <p>
          底牌加倍只取最高一项。单王、对子 ×2，顺子、同花 ×3，双王、三条、同花顺
          ×4。
        </p>
        {options.laizi && <p>癞子可代替除王以外的点数，单出按原点数算。</p>}
        {options.noShuffle && <p>整叠切牌发放，更容易拿到炸弹。</p>}
      </fieldset>
      <label>
        AI 难度
        <select
          name="botLevel"
          value={options.botLevel}
          disabled={options.laizi}
          onChange={({ target }) =>
            setOptions({ ...options, botLevel: target.value })
          }
        >
          <option value="normal">普通 · 规则 AI</option>
          <option value="douzero">高难度 · DouZero</option>
        </select>
        {options.laizi && <small>癞子玩法仅支持普通难度。</small>}
        {options.botLevel === 'douzero' && <small>{douzeroNote}</small>}
      </label>
    </>
  );
}

function playDdzTick(kind) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(kind === 'tickFinal' ? 1046.5 : 880, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.075, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
    window.setTimeout(() => ctx.close().catch(() => {}), 250);
  } catch {
    // 忽略音频异常
  }
}

function RealisticPokerCard({
  card,
  wildRank,
  wildAs,
  selected = false,
  onClick,
  onPointerEnter,
  onPointerDown,
  disabled = false,
  mini = false,
}) {
  const isJoker = card.rank >= 16;
  const isWild = card.rank === wildRank;
  const asLabel = wildAs !== wildRank ? rankLabels.get(wildAs) : null;
  const cardLabel = `${card.suit}${card.label}${isWild ? ' 癞子' : ''}${asLabel ? `作 ${asLabel}` : ''}`;
  return (
    <button
      type="button"
      data-ddz-card-id={card.id}
      className={`ddz-card${card.red ? ' is-red' : ' is-black'}${isJoker ? ' is-joker' : ''}${isWild ? ' is-wild' : ''}${selected ? ' is-selected' : ''}${mini ? ' is-mini' : ''}`}
      aria-label={cardLabel}
      title={isWild ? cardLabel : undefined}
      aria-pressed={mini ? undefined : selected}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
    >
      <CardArt card={card} />
      {isWild && <span className="ddz-wild-tag">{asLabel ?? '癞'}</span>}
    </button>
  );
}

function KittyCards({ G, compact, children }) {
  return (
    <div className="ddz-kitty-box" role="group" aria-label="底牌">
      {children}
      {G.kitty?.length
        ? G.kitty.map((card) => {
            const wild = card.rank === G.wildRank;
            const played =
              compact && G.playedCards?.some((c) => c.id === card.id);
            return (
              <span
                key={card.id}
                className={`ddz-kitty-chip${wild ? ' is-wild' : ''}${played ? ' is-played' : ''}`}
                role="img"
                aria-label={`${card.suit}${card.label}${wild ? ' 癞子' : ''}${played ? ' 已出' : ''}`}
              >
                <CardArt card={card} compact={compact} />
              </span>
            );
          })
        : [0, 1, 2].map((position) => (
            <span
              key={position}
              className="ddz-kitty-back"
              role="img"
              aria-label="未揭晓"
            >
              <CardArt />
            </span>
          ))}
    </div>
  );
}

const actionIcons = {
  重选: 'M4 4v6h6 M4 10a8 8 0 1 1 1 7',
  不出: 'M4 12h15 M13 6l6 6-6 6 M22 5v14',
  提示: 'M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8z M10 21h4',
  出牌: 'M12 17V3 M6 9l6-6 6 6 M4 15v5h16v-5',
};

function PlayLabel({ action }) {
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d={actionIcons[action]} />
      </svg>
      {action}
    </>
  );
}

export function DoudizhuBoard({
  G,
  ctx,
  moves,
  playerID,
  matchData,
  isActive,
  isConnected,
  chatMessages,
  sendChatMessage,
  onStartWithAI,
  startingWithAI,
  onRematch,
  rematchBusy,
  rematchError,
}) {
  const myId = String(playerID);
  const me = G.players[Number(myId)];
  const orderedHand = useMemo(() => {
    const hand = [...(me?.hand ?? [])];
    if (G.wildRank == null) return hand;
    return hand.sort(
      (a, b) =>
        (a.rank === G.wildRank ? -1 : 0) - (b.rank === G.wildRank ? -1 : 0),
    );
  }, [me?.hand, G.wildRank]);
  const [wildReveal, setWildReveal] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showCounter, setShowCounter] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now);
  const dragRef = useRef(null);
  const hintIdxRef = useRef(0);
  const lastTickSecRef = useRef(null);
  const music = useTableMusic(G, soundOn, isConnected, Boolean(ctx.gameover));
  const { effect, audio, handRef, dealing } = usePlayFeedback(
    G,
    myId,
    isConnected,
    soundOn,
    music,
  );
  const arena = useRef(null);
  const [cooling, startCooldown] = useInteractionCooldown();
  const [popup, togglePopup] = useTablePopup();
  const canInteract = isConnected && !ctx.gameover && Boolean(sendChatMessage);
  const target = canInteract && popup !== 'music' ? popup : null;

  useEffect(() => {
    if (!G.options?.laizi || G.wildRank == null || G.stage !== 'bid' || G.bidCount) return;
    setWildReveal(true);
    const timer = window.setTimeout(() => setWildReveal(false), 2300);
    return () => window.clearTimeout(timer);
  }, [G.dealSeq, G.options?.laizi, G.wildRank]);

  useEffect(() => {
    setSelectedIds(new Set());
    hintIdxRef.current = 0;
    dragRef.current = null;
  }, [ctx.turn, G.stage, G.started, G.wildRank]);

  useEffect(() => {
    const endDrag = () => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (!drag?.adding || !drag.moved || drag.ids.size < 3) return;
      const selCards = drag.hand.filter((c) => drag.ids.has(c.id));
      const smartIds = smartPickDdzFromSelection(
        selCards,
        drag.prevPlay,
        drag.wildRank,
      );
      if (smartIds && smartIds.length > 0) {
        setSelectedIds(new Set(smartIds));
      }
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    window.addEventListener('touchend', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      window.removeEventListener('touchend', endDrag);
    };
  }, []);

  const currentDeadline =
    !ctx.gameover && ctx.currentPlayer != null
      ? G.actionDeadlines?.[String(ctx.currentPlayer)]
      : null;
  const endsAt = G.actionClock?.endsAt ?? currentDeadline ?? null;

  useEffect(() => {
    if (!G.started || ctx.gameover || !endsAt) return undefined;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [G.started, ctx.gameover, ctx.turn, endsAt]);

  const counterData = useMemo(() => {
    const myCounts = new Map();
    for (const c of me?.hand ?? []) {
      myCounts.set(c.rank, (myCounts.get(c.rank) ?? 0) + 1);
    }
    const playedCounts = new Map();
    for (const c of G.playedCards ?? []) {
      playedCounts.set(c.rank, (playedCounts.get(c.rank) ?? 0) + 1);
    }
    return DDZ_COUNTER_RANKS.map((item) => {
      const left = Math.max(
        0,
        item.total -
          (myCounts.get(item.rank) ?? 0) -
          (playedCounts.get(item.rank) ?? 0),
      );
      return { ...item, left };
    });
  }, [me?.hand, G.playedCards]);

  const isMyTurn =
    Boolean(G.started) &&
    !ctx.gameover &&
    isActive &&
    isConnected &&
    (G.stage === 'double'
      ? me?.doubleChoice == null
      : String(ctx.currentPlayer) === myId);

  const mySec =
    G.started && !ctx.gameover && G.actionDeadlines?.[myId] != null
      ? Math.min(
          G.actionSeconds ?? 60,
          Math.max(0, Math.ceil((G.actionDeadlines[myId] - now) / 1000)),
        )
      : null;

  const { toastVisible: turnToastVisible, progress: turnProgress } = useTurnCue(
    {
      active: isMyTurn,
      endsAt: G.started && !ctx.gameover ? endsAt : null,
      actionSeconds: G.actionSeconds ?? 60,
      now,
    },
  );

  useEffect(() => {
    if (!G.started || !soundOn || !isMyTurn || mySec == null || mySec <= 0) {
      lastTickSecRef.current = null;
      return;
    }
    if (mySec >= 1 && mySec <= 5 && lastTickSecRef.current !== mySec) {
      lastTickSecRef.current = mySec;
      if (mySec === 1) {
        playAudioFile('/audio/poker/warning.mp3', {
          volume: 0.72,
          onFallback: () => playDdzTick('tickFinal'),
        });
      } else {
        playDdzTick('tick');
      }
    }
  }, [G.started, soundOn, isMyTurn, mySec]);

  const mode = modeLabel(G.options, G.wildRank);
  const bonus = G.kittyBonus;
  const bonusText = bonus && `底牌${bonus.label} ×${bonus.factor}`;
  const highDifficulty = G.options?.botLevel === 'douzero';
  const activePrevPlay = G.lastPlayer === myId ? null : G.lastPlay;
  // 癞子组合的计算不随倒计时刷新。跟牌预览采用与服务端相同的解释。
  const selection = useMemo(() => {
    const cards = (me?.hand ?? []).filter((c) => selectedIds.has(c.id));
    if (!cards.length) return null;
    return {
      count: cards.length,
      pattern: classifyDdzHand(cards, G.wildRank, activePrevPlay),
    };
  }, [me?.hand, selectedIds, G.wildRank, activePrevPlay]);

  const replies = useMemo(
    () =>
      isMyTurn && G.stage === 'play' && activePrevPlay && me
        ? findAllDdzHints(orderedHand, activePrevPlay, G.wildRank)
        : null,
    [isMyTurn, G.stage, orderedHand, activePrevPlay, G.wildRank],
  );
  const passOnly = replies?.length === 0;

  const musicPicker = (
    <TableMusic
      player={music}
      soundOn={soundOn}
      open={popup === 'music'}
      toggle={() => togglePopup('music')}
    />
  );

  if (!G.started) {
    const curStep = G.actionSeconds ?? 60;
    return (
      <SharedGameLobby
        title="斗地主"
        subtitle={`3 人 · ${mode} · 叫分加倍 · ${highDifficulty ? '高难度 AI' : '普通 AI'}`}
        symbol="🃏"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
      >
        {highDifficulty && <span className="mg-lobby-sub">{douzeroNote}</span>}
        <div className="ddz-lobby-tools">{musicPicker}</div>
        <div className="xq-lobby-time-box">
          <div className="xq-lobby-time-row">
            <span>回合限时</span>
            <div className="xq-time-pills">
              {[
                { val: 30, label: '30秒' },
                { val: 60, label: '60秒' },
                { val: 90, label: '90秒' },
                { val: 0, label: '不限' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={curStep === opt.val ? 'is-active' : ''}
                  disabled={myId !== '0' || !isConnected}
                  onClick={() => moves.setStepSeconds?.(opt.val)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </SharedGameLobby>
    );
  }

  const displayName = (id) => {
    if (G.bots?.includes(String(id))) return `🤖 AI 玩家 ${Number(id) + 1}`;
    return playerNameFromMatch(matchData, id);
  };

  // 按座次逆时针排列：左家(上家) = (myIdx + 2) % 3, 右家(下家) = (myIdx + 1) % 3
  const myIdx = Number(myId);
  const leftPlayer = G.players[(myIdx + 2) % 3];
  const rightPlayer = G.players[(myIdx + 1) % 3];

  const canPlaySelected =
    isMyTurn && G.stage === 'play' && Boolean(selection?.pattern);
  const canPass = isMyTurn && G.stage === 'play' && Boolean(activePrevPlay);

  function toggleCard(index, startDrag = false) {
    if (passOnly || !isMyTurn || G.stage !== 'play') return;
    hintIdxRef.current = 0;
    const id = orderedHand[index].id;
    const ids = new Set(selectedIds);
    const adding = !ids.has(id);
    if (adding) ids.add(id);
    else ids.delete(id);
    if (startDrag) {
      dragRef.current = {
        index,
        adding,
        ids,
        moved: false,
        hand: orderedHand,
        prevPlay: activePrevPlay,
        wildRank: G.wildRank,
      };
    }
    setSelectedIds(ids);
  }

  function extendDrag(index) {
    const drag = dragRef.current;
    if (!drag || !isMyTurn || G.stage !== 'play') return;
    if (index < 0 || index >= drag.hand.length || index === drag.index) return;
    // 紧密叠牌时，相邻触摸事件可能跨过几张牌。按手牌顺序补齐这段距离。
    const ids = new Set(drag.ids);
    const start = Math.min(index, drag.index);
    const end = Math.max(index, drag.index);
    for (let i = start; i <= end; i++) {
      const id = drag.hand[i].id;
      if (drag.adding) ids.add(id);
      else ids.delete(id);
    }
    drag.index = index;
    drag.ids = ids;
    drag.moved = true;
    setSelectedIds(ids);
  }

  function handleHint() {
    const all =
      replies ?? findAllDdzHints(orderedHand, activePrevPlay, G.wildRank);
    if (all.length > 0) {
      const pick = all[hintIdxRef.current % all.length];
      hintIdxRef.current += 1;
      setSelectedIds(new Set(pick));
    } else if (canPass) {
      moves.passTurn();
    }
  }

  function renderPlayedCards(player) {
    if (player.passed) return <span className="ddz-pass-bubble">不出</span>;
    if (!player.tableCards?.length) return null;
    const wildAs = G.lastPlayer === player.id && G.lastPlay?.wildAs;
    const substitutions = new Map();
    if (wildAs?.length) {
      player.tableCards
        .filter((card) => card.rank === G.wildRank)
        .sort((a, b) => a.id - b.id)
        .forEach((card, i) => substitutions.set(card.id, wildAs[i]));
    }
    return (
      <div
        className={`ddz-mini-fan${effect?.seat === player.id ? ' is-arriving' : ''}`}
        style={{ '--ddz-gaps': Math.max(1, player.tableCards.length - 1) }}
      >
        {player.tableCards.map((card) => (
          <RealisticPokerCard
            key={card.id}
            card={card}
            wildRank={G.wildRank}
            wildAs={substitutions.get(card.id)}
            mini
            disabled
          />
        ))}
      </div>
    );
  }

  function renderOpponentCorner(player, side) {
    const isTurn =
      !ctx.gameover &&
      (G.stage === 'double'
        ? player.doubleChoice == null
        : String(ctx.currentPlayer) === player.id);
    const isLandlord = G.landlord === player.id;
    const deadline = !ctx.gameover ? G.actionDeadlines?.[player.id] : null;
    const sec =
      deadline != null
        ? Math.min(
            G.actionSeconds ?? 60,
            Math.max(0, Math.ceil((deadline - now) / 1000)),
          )
        : null;

    return (
      <div className={`ddz-side-seat is-${side}${isTurn ? ' is-turn' : ''}`}>
        <div className="ddz-seat-anchor">
          <button
            type="button"
            className={`ddz-avatar-card${isLandlord ? ' is-landlord' : ''}`}
            data-ddz-seat={player.id}
            data-ddz-popup
            disabled={!canInteract}
            aria-expanded={target === player.id}
            title={`和 ${displayName(player.id)} 互动`}
            onClick={() => togglePopup(player.id)}
          >
            <span className="ddz-avatar-top">
              {G.landlord ? (
                <span
                  className={`ddz-role-flag ${isLandlord ? 'is-dizhu' : 'is-farmer'}`}
                  aria-label={isLandlord ? '地主' : '农民'}
                />
              ) : (
                <span className="ddz-role-icon" aria-hidden="true">
                  👤
                </span>
              )}
              <strong>{displayName(player.id)}</strong>
              {canInteract && <span className="ddz-interact-mark">互动</span>}
            </span>
            <span className="ddz-avatar-stats">
              <span
                className={`ddz-card-back-badge${player.handCount <= 3 ? ' is-alert' : ''}`}
              >
                🂠 {player.handCount}张
              </span>
              <span>分 {player.score}</span>
              {player.doubleChoice > 1 && (
                <em className="ddz-double-tag">×{player.doubleChoice}</em>
              )}
              {sec != null && (
                <em className={`ddz-clock-mini${sec <= 10 ? ' is-urgent' : ''}`}>
                  {sec}s
                </em>
              )}
            </span>
          </button>
          {target === player.id && (
            <InteractionMenu
              target={target}
              name={displayName(target)}
              cooling={cooling}
              send={(message) => {
                sendChatMessage(message);
                startCooldown();
              }}
              close={() => togglePopup(null)}
            />
          )}
        </div>
        <div className="ddz-side-desk">{renderPlayedCards(player)}</div>
      </div>
    );
  }

  const bonusBadge = bonus && (
    <span
      className="ddz-kitty-bonus"
      role="img"
      aria-label={bonusText}
      title={`${bonusText}，已计入总倍数`}
    >
      {bonus.label}
      <b>×{bonus.factor}</b>
    </span>
  );

  return (
    <div
      ref={arena}
      className={`mg-board-wrap ddz-arena${isMyTurn ? ' is-my-turn' : ''}`}
    >
      <CardArtFilters />
      <TurnCueToast visible={turnToastVisible} />
      {wildReveal && !G.winners && (
        <div key={G.dealSeq} className="ddz-wild-reveal" role="status" aria-live="polite">
          <div className="ddz-wild-reveal-card" aria-hidden="true">
            <div className="ddz-wild-window">
              <div className="ddz-wild-strip">
                {[7, 6, 5, 4, 3, 2, 1, 0].map((offset) => (
                  <span key={offset}>{rankLabels.get(3 + ((G.wildRank - 3 + offset * 5) % 13))}</span>
                ))}
              </div>
            </div>
            <b>癞</b>
          </div>
          <div>
            <strong>癞子揭晓</strong>
            <small>本局 {rankLabels.get(G.wildRank)} 为癞子</small>
          </div>
        </div>
      )}
      <div className={`mg-status-bar${showCounter ? ' has-counter' : ''}`}>
        <div className="ddz-round-info">
          <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
            {isConnected ? '在线' : '重连中'}
          </span>
          <span
            className="mg-pill ddz-mode-label"
            title={highDifficulty ? douzeroNote : undefined}
          >
            {mode}
            {highDifficulty && (showCounter ? ' · 高难' : ' · 优先 DouZero')}
          </span>
          <span className="mg-pill is-gold">
            <span>
              <span className="ddz-total-label">总倍数&nbsp;</span>×
              {G.multiplier}
            </span>
            {showCounter && bonusBadge}
          </span>
        </div>
        {showCounter ? (
          <div
            className="ddz-counter-bar"
            role="group"
            aria-label="实时记牌器（外牌剩余张数）"
          >
            {counterData.map((item) => (
              <div
                key={item.rank}
                data-rank={item.rank}
                className={`ddz-counter-cell${item.rank === G.wildRank ? ' is-wild' : ''}${item.left === 0 ? ' is-zero' : item.left === 4 ? ' is-bomb-risk' : ''}`}
              >
                <span>{item.label}</span>
                <b>{item.left}</b>
              </div>
            ))}
            <KittyCards G={G} compact />
          </div>
        ) : (
          <KittyCards G={G}>
            {bonusBadge || <span className="ddz-kitty-label">底牌</span>}
          </KittyCards>
        )}
        <div className="ddz-table-tools">
          <button
            type="button"
            className={`xq-sound-btn${showCounter ? ' is-active' : ''}`}
            aria-label="记牌器"
            aria-pressed={showCounter}
            onClick={() => setShowCounter((v) => !v)}
          >
            📋<span> 记牌器</span>
          </button>
          {musicPicker}
          <button
            type="button"
            className="xq-sound-btn"
            onClick={() => setSoundOn((v) => !v)}
            title={soundOn ? '静音' : '开启音效'}
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
        </div>
      </div>

      {G.winners && (
        <Settlement
          G={G}
          myId={myId}
          displayName={displayName}
          onRematch={onRematch ?? (myId === '0' ? moves.restartMatch : null)}
          busy={rematchBusy}
          error={rematchError}
        />
      )}

      <section className="ddz-felt-table">
        {effect && (
          <PlayEffect
            key={effect.id}
            effect={effect}
            self={effect.seat === myId}
          />
        )}
        <div className="ddz-opponents-row">
          {renderOpponentCorner(leftPlayer, 'left')}
          {renderOpponentCorner(rightPlayer, 'right')}
        </div>

        <div className="ddz-center-stage">
          <div className="ddz-stage-status">
            {(G.lastPlay?.wildAs?.length || G.lastPlay?.bombKind) &&
            !G.passCount &&
            !G.winners
              ? playLabel(G.lastPlay)
              : dealing
                ? '正在发牌…'
                : G.lastAction}
            {!G.passCount &&
              !G.winners &&
              ['bomb', 'rocket'].includes(G.lastPlay?.type) &&
              ' · 倍数 ×2'}
          </div>

          <div className="ddz-my-desk">
            {G.stage === 'play' && !ctx.gameover && String(ctx.currentPlayer) === myId
              ? null
              : renderPlayedCards(me)}
          </div>
        </div>
      </section>
      {canInteract && (
        <InteractionLayer
          messages={chatMessages}
          arena={arena}
          audio={soundOn ? audio : null}
        />
      )}

      <div className="ddz-action-slot">
        {isMyTurn && G.stage === 'bid' && (
          <div className="ddz-action-row">
            {[1, 2, 3].map((s) => (
              <button
                key={s}
                type="button"
                className="mg-btn is-gold"
                disabled={s <= G.highestBid}
                onClick={() => moves.bidScore(s)}
              >
                叫 {s} 分
              </button>
            ))}
            <button
              type="button"
              className="mg-btn"
              onClick={() => moves.bidScore(0)}
            >
              不叫
            </button>
          </div>
        )}

        {isMyTurn && G.stage === 'double' && (
          <div className="ddz-action-row">
            <button
              type="button"
              className="mg-btn"
              onClick={() => moves.chooseDouble(1)}
            >
              不加倍
            </button>
            <button
              type="button"
              className="mg-btn is-primary"
              onClick={() => moves.chooseDouble(2)}
            >
              加倍 ×2
            </button>
            <button
              type="button"
              className="mg-btn is-gold"
              onClick={() => moves.chooseDouble(4)}
            >
              超级加倍 ×4
            </button>
          </div>
        )}

        {passOnly && (
          <div className="ddz-action-row ddz-play-controls">
            <button
              type="button"
              className="mg-btn"
              onClick={() => moves.passTurn()}
            >
              <PlayLabel action="不出" />
            </button>
          </div>
        )}
        {isMyTurn && G.stage === 'play' && !passOnly && (
          <div className="ddz-action-wrap">
            <div
              className={`ddz-sel-preview${selection ? '' : ' is-hidden'}`}
              role="status"
            >
              {selection
                ? selection.pattern
                  ? `${playLabel(selection.pattern)} · ${selection.count} 张`
                  : `已选 ${selection.count} 张 · ${activePrevPlay ? '无法压过上家' : '暂不成牌型'}`
                : '\u00A0'}
            </div>
            <div className="ddz-action-row ddz-play-controls">
              <button
                type="button"
                className="mg-btn"
                disabled={selectedIds.size === 0}
                onClick={() => {
                  setSelectedIds(new Set());
                  hintIdxRef.current = 0;
                }}
              >
                <PlayLabel action="重选" />
              </button>
              <button
                type="button"
                className="mg-btn"
                disabled={!canPass}
                onClick={() => moves.passTurn()}
              >
                <PlayLabel action="不出" />
              </button>
              <button
                type="button"
                className="mg-btn is-primary"
                onClick={handleHint}
              >
                <PlayLabel action="提示" />
              </button>
              <button
                type="button"
                className="mg-btn is-gold"
                disabled={!canPlaySelected}
                onClick={() => {
                  moves.playCards([...selectedIds]);
                  setSelectedIds(new Set());
                }}
              >
                <PlayLabel action="出牌" />
              </button>
            </div>
          </div>
        )}
      </div>

      <section className="ddz-hand-area" aria-label="我的手牌">
        <div className="ddz-my-bar" data-ddz-seat={myId}>
          <span>
            {G.landlord === myId
              ? '👑 地主'
              : G.landlord
                ? '🌾 农民'
                : '等待叫地主'}{' '}
            · <b>{displayName(myId)}</b> · 积分 {me.score}
            {me.doubleChoice > 1 ? ` · ×${me.doubleChoice}` : ''}
          </span>
          <span>
            余 {orderedHand.length} 张
            {mySec != null && (
              <em
                className={`ddz-clock-mini${mySec <= 10 ? ' is-urgent' : ''}`}
              >
                {' '}
                ⏰ {mySec}s
              </em>
            )}
          </span>
        </div>
        <div
          ref={handRef}
          className="ddz-hand-fan"
          style={{ '--ddz-gaps': Math.max(0, orderedHand.length - 1) }}
          onTouchMove={(e) => {
            if (!dragRef.current) return;
            const touch = e.touches[0];
            if (!touch) return;
            // elementFromPoint 已包含牌桌旋转。滑出手牌区时忽略桌上的已出牌。
            const el = document.elementFromPoint(touch.clientX, touch.clientY);
            const cardBtn = el?.closest?.('[data-ddz-card-id]');
            if (cardBtn && e.currentTarget.contains(cardBtn)) {
              const cid = Number(cardBtn.dataset.ddzCardId);
              extendDrag(orderedHand.findIndex((card) => card.id === cid));
            }
          }}
        >
          {orderedHand.map((c, index) => (
            <RealisticPokerCard
              key={c.id}
              card={c}
              wildRank={G.wildRank}
              selected={selectedIds.has(c.id)}
              disabled={passOnly || !isMyTurn || G.stage !== 'play'}
              onClick={(event) => {
                if (event.detail === 0) toggleCard(index);
              }}
              onPointerDown={() => toggleCard(index, true)}
              onPointerEnter={() => extendDrag(index)}
            />
          ))}
        </div>
      </section>
      <TurnProgressBar progress={turnProgress} />
    </div>
  );
}
