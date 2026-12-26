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
  bidLabels,
  classifyDdzHand,
  findAllDdzHints,
  smartPickDdzFromSelection,
} from './doudizhu';
import { playAudioFile } from '../../shared/gameAudio';
import { getGameAudioVolume } from '../../gameAudioMix';
import { DecisionActions, PlayActions, TurnClock } from './TableActions';
import { TableMusic, useTableMusic } from './TableMusic';
import { TableScenery, TableTheme, useTableTheme } from './TableTheme';
import {
  isVoiceSpeaker,
  useVoiceSpeakers,
} from '../../shared/useVoiceSpeakers';
import {
  InteractionLayer,
  InteractionMenu,
  useTablePopup,
} from './TableInteractions';
import { PlayEffect } from './PlayEffect';
import { usePlayFeedback } from './usePlayFeedback';
import { useCounter } from './useCounter';
import Settlement from './Settlement';
import { CardSettings } from '../../shared/CardTools';
import { FullscreenButton } from '../../shared/FullscreenButton';
import { CardArt, CardArtFilters } from './CardArt';

const rankLabels = new Map(DDZ_COUNTER_RANKS.map(({ rank, label }) => [rank, label]));
const bombLabels = { soft: '软炸', hard: '硬炸', pure: '纯癞炸' };

function modeLabel(options, wildRank) {
  const labels = [];
  if (options?.noShuffle) labels.push('不洗牌');
  if (options?.laizi) {
    labels.push(wildRank == null ? '癞子' : `癞子 ${rankLabels.get(wildRank)}`);
  }
  return labels.join(' · ');
}

function playLabel(pattern) {
  const name = bombLabels[pattern.bombKind] ?? DDZ_TYPE_LABEL[pattern.type];
  const ranks = pattern.wildAs?.map((rank) => rankLabels.get(rank));
  return ranks?.length ? `${name} · 癞子作 ${ranks.join('、')}` : name;
}

function LandlordBanner() {
  return (
    <svg className="ddz-landlord-banner" viewBox="0 0 64 136" aria-hidden="true">
      <defs>
        <linearGradient id="ddz-banner-gold" x2="0" y2="1">
          <stop stopColor="#fff9b5" />
          <stop offset=".48" stopColor="#ffb327" />
          <stop offset="1" stopColor="#ffea83" />
        </linearGradient>
        <linearGradient id="ddz-banner-red" x2="0" y2="1">
          <stop stopColor="#fa4622" />
          <stop offset=".52" stopColor="#c9160a" />
          <stop offset="1" stopColor="#840800" />
        </linearGradient>
      </defs>
      <path d="M3 36 32 25 61 36V116L32 133 3 116Z" fill="url(#ddz-banner-red)"
        stroke="url(#ddz-banner-gold)" strokeWidth="4" strokeLinejoin="round" />
      <path d="M9 42V112L32 125 55 112V42" fill="none" stroke="#ffbe57" strokeWidth="1.5" />
      <path d="M11 36 5 12 21 22 32 5 43 22 59 12 53 36Z" fill="url(#ddz-banner-gold)"
        stroke="#98430a" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 36H52" stroke="#fff8bb" strokeWidth="4" strokeLinecap="round" />
      <path d="M32 18 38 25 32 32 26 25Z" fill="#cf1709" />
      <g fill="#fff5ad">
        <circle cx="5" cy="12" r="4" />
        <circle cx="32" cy="5" r="4" />
        <circle cx="59" cy="12" r="4" />
      </g>
      <text fill="#fff8bf" textAnchor="middle" fontWeight="900" fontSize="38">
        <tspan x="32" y="73">地</tspan>
        <tspan x="32" y="111">主</tspan>
      </text>
    </svg>
  );
}

export function DoudizhuOptions({ options, setOptions }) {
  return (
    <fieldset className="tt-options ddz-room-rules">
      <legend>附加玩法（可多选）</legend>
      <div>
        <label>
          <input
            type="checkbox"
            name="laizi"
            checked={options.laizi}
            onChange={({ target }) =>
              setOptions({ ...options, laizi: target.checked })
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
        底牌加倍只取最高一项。单王、对子 ×2，顺子、同花 ×3，双王、三条、同花顺 ×4。
      </p>
      {options.laizi && <p>癞子可代替除王以外的点数，单出按原点数算。</p>}
      {options.noShuffle && <p>整叠切牌发放，更容易拿到炸弹。</p>}
    </fieldset>
  );
}

function playDdzTick(kind) {
  const mix = getGameAudioVolume(1);
  if (!mix) return;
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
    gain.gain.exponentialRampToValueAtTime(0.075 * mix, now + 0.01);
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
  theme,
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
      <CardArt theme={theme} card={card} />
      {isWild && <span className="ddz-wild-tag">{asLabel ?? '癞'}</span>}
    </button>
  );
}

function KittyCards({ theme, G, compact, children }) {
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
                <CardArt theme={theme} card={card} compact={compact} />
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
              <CardArt theme={theme} />
            </span>
          ))}
    </div>
  );
}

export function DoudizhuBoard({
  G,
  rules,
  ctx,
  moves,
  playerID,
  matchID,
  credentials,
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
  const voiceSpeakers = useVoiceSpeakers();
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const counter = useCounter(G, matchID, myId, credentials, isConnected);
  const showCounter = counter.open;
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now);
  const dragRef = useRef(null);
  const hintIdxRef = useRef(0);
  const lastTickSecRef = useRef(null);
  const music = useTableMusic(G, soundOn, isConnected, Boolean(ctx.gameover || G.winners));
  const { effect, audio, handRef, dealing } = usePlayFeedback(
    G,
    myId,
    isConnected,
    soundOn,
    music,
  );
  const arena = useRef(null);
  const [popup, togglePopup] = useTablePopup();
  const appearance = useTableTheme();
  const { theme, avatars } = appearance;
  const canInteract = isConnected && !ctx.gameover && !G.winners && Boolean(sendChatMessage);
  const target = canInteract && G.players.some((p) => p.id === popup) ? popup : null;

  useEffect(() => {
    setSelectedIds(new Set());
    hintIdxRef.current = 0;
    dragRef.current = null;
  }, [ctx.turn, G.stage, G.started, G.wildRank, G.series?.round]);

  useEffect(() => {
    const endDrag = () => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (!drag?.adding || !drag.moved || drag.ids.size < 3) return;
      const selCards = drag.hand.filter((c) => drag.ids.has(c.id));
      const smartIds = drag.smartPick ? drag.smartPick(selCards) : smartPickDdzFromSelection(selCards, drag.prevPlay, drag.wildRank);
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
    return (rules?.counterRanks ?? DDZ_COUNTER_RANKS).map((item) => {
      const left = Math.max(
        0,
        item.total -
          (myCounts.get(item.rank) ?? 0) -
          (playedCounts.get(item.rank) ?? 0),
      );
      return { ...item, left };
    });
  }, [me?.hand, G.playedCards, rules]);

  const isMyTurn =
    Boolean(G.started) &&
    !ctx.gameover && !G.winners &&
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

  const { toastVisible: turnToastVisible, progress: turnProgress } = useTurnCue({
    active: isMyTurn,
    endsAt: G.started && !ctx.gameover ? endsAt : null,
    actionSeconds: G.actionSeconds ?? 60,
    now,
  });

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

  const mode = G.isPaodekuai ? '跑得快' : modeLabel(G.options, G.wildRank);
  const series = G.series;
  const between = G.handResult && !G.finalResult;
  const host = myId === '0';
  const score = (p) => series?.totals[p.id] ?? p.score;
  const bonus = G.kittyBonus;
  const bonusText = bonus && `底牌${bonus.label} ×${bonus.factor}`;
  const activePrevPlay = G.lastPlayer === myId ? null : G.lastPlay;
  // 癞子组合的计算不随倒计时刷新。跟牌预览采用与服务端相同的解释。
  const selection = useMemo(() => {
    const cards = (me?.hand ?? []).filter((c) => selectedIds.has(c.id));
    if (!cards.length) return null;
    return {
      count: cards.length,
      pattern: rules ? rules.classify(cards) : classifyDdzHand(cards, G.wildRank, activePrevPlay),
    };
  }, [me?.hand, selectedIds, G.wildRank, activePrevPlay, rules]);

  const replies = useMemo(
    () => isMyTurn && G.stage === 'play' && activePrevPlay && me
      ? (rules ? rules.hints() : findAllDdzHints(me.hand, activePrevPlay, G.wildRank))
      : null,
    [isMyTurn, G.stage, me?.hand, activePrevPlay, G.wildRank, rules],
  );
  const passOnly = replies?.length === 0;

  const themePicker = (
    <TableTheme
      {...appearance}
      open={popup === 'theme'}
      toggle={() => togglePopup('theme')}
    />
  );
  const musicPicker = (
    <TableMusic
      player={music}
      soundOn={soundOn}
      open={popup === 'music' || popup === 'voices'}
      toggle={() => togglePopup(popup === 'voices' ? null : 'music')}
      voices={popup === 'voices'}
      switchPanel={() => togglePopup(popup === 'voices' ? 'music' : 'voices')}
      audio={isConnected && soundOn ? audio : null}
    />
  );

  if (!G.started) {
    return (
      <SharedGameLobby
        title={G.isPaodekuai ? "跑得快" : "斗地主"}
        subtitle={G.isPaodekuai ? "3 人 · 48 张 · 黑桃 3 首出" : `3 人 · ${mode || '经典'} · 叫抢地主`}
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
        <div className="ddz-lobby-tools">
          <TableScenery theme={theme} lobby />
          {themePicker}
          {musicPicker}
        </div>
        <CardSettings
          game={G.isPaodekuai ? 'paodekuai' : 'doudizhu'}
          {...{ G, moves, playerID, isConnected }}
        />
      </SharedGameLobby>
    );
  }

  const displayName = (id) => {
    if (G.bots?.includes(String(id))) return `AI 玩家 ${Number(id) + 1}`;
    return playerNameFromMatch(matchData, id);
  };

  // 按座次逆时针排列：左家(上家) = (myIdx + 2) % 3, 右家(下家) = (myIdx + 1) % 3
  const myIdx = Number(myId);
  const leftPlayer = G.players[(myIdx + 2) % 3];
  const rightPlayer = G.players[(myIdx + 1) % 3];

  const canPlaySelected = isMyTurn && G.stage === 'play' && Boolean(selection?.pattern);
  const canPass = isMyTurn && G.stage === 'play' && Boolean(activePrevPlay);

  function toggleCard(index, startDrag = false) {
    if (passOnly || !isMyTurn || G.stage !== 'play') return;
    hintIdxRef.current = 0;
    const id = me.hand[index].id;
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
        hand: me.hand,
        prevPlay: activePrevPlay,
        smartPick: rules?.smartPick,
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
    const all = replies ?? rules?.hints() ?? findAllDdzHints(me.hand, activePrevPlay, G.wildRank);
    if (all.length > 0) {
      const pick = all[hintIdxRef.current % all.length];
      hintIdxRef.current += 1;
      setSelectedIds(new Set(pick));
    } else if (canPass) {
      moves.passTurn();
    }
  }

  function renderCardFan(cards, { remainingLabel, substitutions, arriving }) {
    return (
      <div
        className={`ddz-mini-fan${remainingLabel ? ' ddz-remaining-hand' : ''}${arriving ? ' is-arriving' : ''}`}
        role={remainingLabel ? 'group' : undefined}
        aria-label={remainingLabel}
        style={{ '--ddz-gaps': Math.max(1, cards.length - 1) }}
      >
        {cards.map((card) => (
          <RealisticPokerCard
            key={card.id}
            theme={theme}
            card={card}
            wildRank={G.wildRank}
            wildAs={substitutions?.get(card.id)}
            mini
            disabled
          />
        ))}
      </div>
    );
  }

  function renderRemainingHand(player) {
    if (!G.winners || !player.hand.length) return null;
    return renderCardFan(player.hand, {
      remainingLabel: `${displayName(player.id)} 的剩余手牌，共 ${player.hand.length} 张`,
    });
  }

  function renderDeskCards(player) {
    // 农民获胜时，队友也可能有余牌。自己未出完的牌仍在下方手牌区。
    if (G.winners && player.hand.length) {
      return player.id === myId ? null : renderRemainingHand(player);
    }
    if (G.stage === 'bid') {
      if (ctx.currentPlayer === player.id) return null;
      const bid = G.bids?.find((entry) => entry.playerID === player.id);
      return bid ? (
        <span className="ddz-pass-bubble is-decision">{bidLabels[bid.action]}</span>
      ) : null;
    }
    if (G.stage === 'double' && player.doubleChoice != null) {
      const choice = player.doubleChoice;
      return (
        <span className="ddz-pass-bubble is-decision">
          {choice === 4 ? '超级加倍' : choice === 2 ? '加倍' : '不加倍'}
        </span>
      );
    }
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
    return renderCardFan(player.tableCards, {
      substitutions,
      arriving: effect?.seat === player.id,
    });
  }

  function renderOpponentSeat(player, side) {
    const isTurn =
      !ctx.gameover && !G.winners &&
      (G.stage === 'double'
        ? player.doubleChoice == null
        : String(ctx.currentPlayer) === player.id);
    const isLandlord = G.landlord === player.id;
    const deadline = !ctx.gameover ? G.actionDeadlines?.[player.id] : null;
    const showPlayClock =
      !G.isPaodekuai && G.stage === 'play' && isTurn && isConnected && deadline != null;
    const sec =
      deadline != null
        ? Math.min(G.actionSeconds ?? 60, Math.max(0, Math.ceil((deadline - now) / 1000)))
        : null;

    return (
      <div className={`ddz-side-seat is-${side}${isTurn ? ' is-turn' : ''}`}>
        {isLandlord && !G.isPaodekuai && <LandlordBanner />}
        <button
          type="button"
          className={`ddz-avatar-card${isLandlord ? ' is-landlord' : ''}${isVoiceSpeaker(voiceSpeakers, player.id) ? ' is-voice-speaking' : ''}`}
          data-ddz-popup
          disabled={!canInteract}
          aria-expanded={target === player.id}
          title={`和 ${displayName(player.id)} 互动`}
          onClick={() => togglePopup(player.id)}
        >
          <span className="ddz-avatar-top">
            {G.landlord != null ? (
              <span className={`ddz-role-flag ${isLandlord ? 'is-dizhu' : 'is-farmer'}`}>
                {isLandlord ? '地主' : '农民'}
              </span>
            ) : (
              <span className="ddz-role-flag" aria-hidden="true">👤</span>
            )}
            <strong>{displayName(player.id)}</strong>
            {canInteract && <span className="ddz-interact-mark">互动</span>}
          </span>
          <span className="ddz-avatar-stats">
            <span>积分 {score(player)}</span>
            {player.doubleChoice > 1 && (
              <em className="ddz-double-tag">×{player.doubleChoice}</em>
            )}
            {sec != null && !showPlayClock && (
              <em className={`ddz-clock-mini${sec <= 10 ? ' is-urgent' : ''}`}>
                {sec}s
              </em>
            )}
          </span>
        </button>
        <span
          className={`ddz-card-back-badge${player.handCount <= 3 ? ' is-alert' : ''}`}
          role="img"
          aria-label={`${displayName(player.id)} 剩余 ${player.handCount} 张`}
        >
          {player.handCount}
        </span>
        <div className="ddz-side-desk">
          {showPlayClock ? <TurnClock seconds={sec} /> : renderDeskCards(player)}
        </div>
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
    <div ref={arena} data-theme={theme} className={`mg-board-wrap ddz-arena${isMyTurn ? ' is-my-turn' : ''}${G.winners ? ' is-finished' : ''}`}>
      <TableScenery
        theme={theme}
        avatars={avatars}
        seats={{ left: leftPlayer.id, right: rightPlayer.id, self: myId }}
      />
      <CardArtFilters />
      <TurnCueToast visible={turnToastVisible} />
      <div className={`mg-status-bar${showCounter ? ' has-counter' : ''}`}>
        <div className="ddz-round-info">
          {!isConnected && <span className="mg-pill is-warn">重连中</span>}
          {mode && (
            <span className="mg-pill ddz-mode-label">
              {mode}
            </span>
          )}
          {series && (series.target !== 1 || G.isPaodekuai) && (
            <span className="ddz-round-count">
              {series.round}{series.target ? `/${series.target}` : ''} 局
            </span>
          )}
          <span className="mg-pill is-gold">
            <span>
              {G.isPaodekuai ? `炸弹 ${G.settings?.bomb ?? 5} 分` : <><span className="ddz-total-label">总倍数&nbsp;</span>×{G.multiplier}</>}
            </span>
            {showCounter && bonusBadge}
          </span>
        </div>
        {showCounter ? (
          <div className="ddz-counter-bar" style={G.isPaodekuai ? {gridTemplateColumns:'repeat(13,minmax(0,1fr))'} : undefined} role="group" aria-label="实时记牌器（外牌剩余张数）">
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
            {!G.isPaodekuai && <KittyCards theme={theme} G={G} compact />}
          </div>
        ) : (
          G.isPaodekuai ? <span className="ddz-kitty-box">{G.played.length ? '逆时针出牌' : '♠ 3 首出'}</span> : <KittyCards theme={theme} G={G}>
            {bonusBadge || <span className="ddz-kitty-label">底牌</span>}
          </KittyCards>
        )}
        <div className="ddz-table-tools">
          {counter.enabled && <button
            type="button"
            className={`xq-sound-btn ddz-counter-toggle${showCounter ? ' is-active' : ''}`}
            aria-label="记牌器"
            aria-pressed={showCounter}
            disabled={counter.disabled}
            title={counter.title}
            onClick={counter.toggle}
          >
            📋<span> 记牌器</span>
            {counter.badge != null && <b aria-live="polite">{counter.badge}</b>}
          </button>}
          {themePicker}
          {musicPicker}
          <button
            type="button"
            className="xq-sound-btn"
            onClick={() => setSoundOn((v) => !v)}
            title={soundOn ? '静音' : '开启音效'}
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
          <FullscreenButton />
        </div>
      </div>

      {G.winners && (
        <Settlement
          key={G.finalResult ? 'final' : 'round'}
          G={G}
          myId={myId}
          displayName={displayName}
          renderRemainingHand={renderRemainingHand}
          onRematch={between ? (host ? moves.nextHand : null) : onRematch}
          onFinishSeries={between && host ? () => {
            if (window.confirm('结束本场并按累计积分排名？')) moves.finishSeries();
          } : null}
          busy={rematchBusy || !isConnected}
          error={rematchError}
        />
      )}

      <section className="ddz-felt-table">
        {effect && (
          <PlayEffect key={effect.id} effect={effect} self={effect.seat === myId} />
        )}
        <div className="ddz-opponents-row">
          {renderOpponentSeat(leftPlayer, 'left')}
          {renderOpponentSeat(rightPlayer, 'right')}
        </div>
        <div className="ddz-center-stage">
          <div className="ddz-stage-status">
            {(G.lastPlay?.wildAs?.length || G.lastPlay?.bombKind) && !G.passCount && !G.winners
              ? playLabel(G.lastPlay)
              : dealing ? '正在发牌…' : G.lastAction}
            {!G.isPaodekuai && !G.passCount && !G.winners && ['bomb', 'rocket'].includes(G.lastPlay?.type) && ' · 倍数 ×2'}
          </div>

          <div className="ddz-my-desk">
            {isMyTurn && G.stage === 'play' ? null : renderDeskCards(me)}
          </div>
        </div>
      </section>
      <InteractionMenu
        target={target}
        name={target && displayName(target)}
        send={sendChatMessage}
        close={() => togglePopup(null)}
      />
      {canInteract && (
        <InteractionLayer
          messages={chatMessages}
          arena={arena}
          audio={soundOn ? audio : null}
          myId={myId}
          displayName={displayName}
        />
      )}

      <div className="ddz-action-slot">
      {isMyTurn && (G.stage === 'bid' || G.stage === 'double') && (
        <DecisionActions G={G} seconds={mySec} moves={moves} />
      )}

        {isMyTurn && G.stage === 'play' && (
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
            <PlayActions
              seconds={mySec}
              canPass={canPass}
              passOnly={passOnly}
              canPlay={canPlaySelected}
              onPass={() => moves.passTurn()}
              onHint={handleHint}
              onPlay={() => {
                moves.playCards([...selectedIds]);
                setSelectedIds(new Set());
              }}
            />
          </div>
        )}
      </div>

      <section className="ddz-hand-area" aria-label="我的手牌">
        <div className="ddz-my-bar">
          <span className="ddz-my-identity">
            {G.isPaodekuai ? '跑得快' : G.landlord == null ? '等待叫地主' : (
              <span className={`ddz-role-flag ${G.landlord === myId ? 'is-dizhu' : 'is-farmer'}`}>
                {G.landlord === myId ? '地主' : '农民'}
              </span>
            )}
            <b title={displayName(myId)}>{displayName(myId)}</b>
            <span className="ddz-my-score">积分 {score(me)}</span>
            {me.doubleChoice > 1 && <span className="ddz-double-tag">×{me.doubleChoice}</span>}
          </span>
          <span className="ddz-hand-count">余 {me.hand.length} 张</span>
        </div>
        <div
          ref={handRef}
          className="ddz-hand-fan"
          style={{ '--ddz-gaps': Math.max(0, me.hand.length - 1) }}
          onTouchMove={(e) => {
            if (!dragRef.current) return;
            const touch = e.touches[0];
            if (!touch) return;
            // elementFromPoint 已包含牌桌旋转。滑出手牌区时忽略桌上的已出牌。
            const el = document.elementFromPoint(touch.clientX, touch.clientY);
            const cardBtn = el?.closest?.('[data-ddz-card-id]');
            if (cardBtn && e.currentTarget.contains(cardBtn)) {
              const cid = Number(cardBtn.dataset.ddzCardId);
              extendDrag(me.hand.findIndex((card) => card.id === cid));
            }
          }}
        >
          {me.hand.map((c, index) => (
            <RealisticPokerCard
              key={c.id}
              theme={theme}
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
