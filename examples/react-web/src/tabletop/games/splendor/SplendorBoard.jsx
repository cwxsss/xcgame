import { WaitingTools } from '../../shared/WaitingTools';
import { FullscreenButton } from '../../shared/FullscreenButton';
import { VoiceSpeakerBadge } from '../../shared/VoiceSpeakerBadge';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { CardMotion } from './CardMotion';
import { ActionTimer } from '../../shared/ActionTimer';
import { COLORS, NOBLES, RESOURCES } from './splendor-data';
import {
  DEFAULT_SKIN_ID,
  SKIN_STORAGE_KEY,
  SPLENDOR_SKINS,
  getSplendorSkin,
} from './skins';
import { eligibleNobles, paymentFor, totalTokens } from './splendor';
import { rankSplendorScores } from './splendor-result';
import {
  getGameAudioVolume,
  registerGameAudioElement,
  setGameAudioElementVolume,
} from '../../gameAudioMix';
import '../../tabletop.css';
import './splendor-mobile.css';
import './splendor-desktop.css';
import './splendor-phone-layout.css';
import './splendor-tableau.css';
import './splendor-original-layout.css';
import './skins/layout.css';
import './splendor-landscapes.css';

const SplendorSkinContext = React.createContext(null);

function SkinSelector() {
  const { skinId, changeSkin } = useContext(SplendorSkinContext);
  return (
    <label className="splendor-skin-selector">
      <span>皮肤</span>
      <select
        aria-label="牌桌皮肤"
        value={skinId}
        onChange={(event) => changeSkin(event.target.value)}
      >
        {SPLENDOR_SKINS.map((skin) => (
          <option key={skin.id} value={skin.id}>
            {skin.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const TURN_VOICE_OPTIONS = [
  { id: 'xiaoxiao', label: '温婉女声', url: '/audio/common/your-turn.mp3' },
  { id: 'xiaoyi', label: '甜美女声', url: '/audio/common/your-turn-xiaoyi.mp3' },
  { id: 'chime', label: '风铃女声', url: '/audio/common/your-turn-chime.mp3', chime: true },
  { id: 'tw', label: '台湾女声', url: '/audio/common/your-turn-tw.mp3' },
  { id: 'male', label: '沉稳男声', url: '/audio/common/your-turn-male.mp3' },
];
const hurryCueUrl = '/audio/common/hurry-up.mp3';

// RoomMenu writes this preference. Missing values intentionally keep vibration
// enabled so existing players retain the current turn/timer cues.
export const SPLENDOR_VIBRATION_STORAGE_KEY = 'splendor.vibration';

function triggerSplendorVibration(pattern) {
  try {
    if (window.localStorage.getItem(SPLENDOR_VIBRATION_STORAGE_KEY) === 'off') {
      return;
    }
    navigator.vibrate?.(pattern);
  } catch {
    // Vibration and local storage are both optional on desktop browsers.
  }
}

function playWindChimePing() {
  const mix = getGameAudioVolume(1);
  if (!mix) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [1318.5, 1760].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(
        0.06 * mix,
        now + idx * 0.09 + 0.012,
      );
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.26);
    });
    window.setTimeout(() => ctx.close().catch(() => {}), 450);
  } catch {
    // 忽略音频异常
  }
}

function drawFaviconWithBadge(withDot) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.arc(16, 16, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('◆', 16, 17);
    if (withDot) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(25, 7, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

const colorName = {
  white: '白钻',
  blue: '蓝宝石',
  green: '祖母绿',
  red: '红宝石',
  black: '玛瑙',
  gold: '黄金',
};

const splendorColorOrder = ['black', 'red', 'green', 'blue', 'white', 'gold'];
const splendorDiscountOrder = ['black', 'red', 'green', 'blue', 'white'];

function shortfallFor(player, card) {
  const missing = {};
  let totalMissing = 0;
  const missingColors = [];
  for (const color of COLORS) {
    const cost = Math.max(
      0,
      (card.requirements[color] ?? 0) - (player.bonuses[color] ?? 0),
    );
    const gap = Math.max(0, cost - (player.tokens[color] ?? 0));
    if (gap > 0) {
      missing[color] = gap;
      totalMissing += gap;
      missingColors.push(color);
    }
  }
  const gold = player.tokens.gold ?? 0;
  if (missingColors.length === 1 && gold > 0) {
    const onlyColor = missingColors[0];
    const netGap = Math.max(0, missing[onlyColor] - gold);
    if (netGap === 0) return null;
    return { missing: { [onlyColor]: netGap }, gold: 0 };
  }
  if (totalMissing <= gold) return null;
  return { missing, gold };
}

function nobleProgressFor(player, noble) {
  const missing = {};
  let totalMissing = 0;
  for (const color of COLORS) {
    const gap = Math.max(
      0,
      (noble.requirements?.[color] ?? 0) - (player.bonuses?.[color] ?? 0),
    );
    if (gap > 0) {
      missing[color] = gap;
      totalMissing += gap;
    }
  }
  return { missing, totalMissing };
}

function playSoftSound(kind) {
  const mix = getGameAudioVolume(1);
  if (!mix) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    if (kind === 'tick' || kind === 'tickFinal') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(kind === 'tickFinal' ? 1046.5 : 880, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08 * mix, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
      window.setTimeout(() => ctx.close().catch(() => {}), 250);
      return;
    }
    const notes =
      kind === 'buy'
        ? [523.25, 659.25, 783.99]
        : kind === 'gem'
          ? [659.25, 880]
          : [587.33];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'buy' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);
      gain.gain.setValueAtTime(0.001, now + idx * 0.045);
      gain.gain.exponentialRampToValueAtTime(
        0.045 * mix,
        now + idx * 0.045 + 0.015,
      );
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.18);
    });
    window.setTimeout(() => ctx.close().catch(() => {}), 450);
  } catch {
    // 忽略音频上下文异常
  }
}

function formatActionText(entry, name) {
  const actor = name(entry.playerID);
  if (entry.type === 'take') {
    const counts = {};
    for (const c of entry.gems ?? []) counts[c] = (counts[c] ?? 0) + 1;
    const text = Object.entries(counts)
      .map(([c, n]) => `${mobileColorName[c] ?? c}${n}`)
      .join(' ');
    return `${actor} 拿取筹码 ${text}`;
  }
  if (entry.type === 'return') {
    const counts = {};
    for (const c of entry.gems ?? []) counts[c] = (counts[c] ?? 0) + 1;
    const text = Object.entries(counts)
      .map(([c, n]) => `${mobileColorName[c] ?? c}${n}`)
      .join(' ');
    return `${actor} 归还筹码 ${text}`;
  }
  if (entry.type === 'reserve') {
    if (entry.blind) {
      return `${actor} 盲抽预留 L${entry.tier} 发展卡${entry.gotGold ? ' +金1' : ''}`;
    }
    const c = entry.card;
    return `${actor} 预留 ${c?.points ?? 0}分·${mobileColorName[c?.color] ?? ''}卡${entry.gotGold ? ' +金1' : ''}`;
  }
  if (entry.type === 'noble') {
    return `${actor} 接待贵族 +${entry.noble?.points ?? 3}分`;
  }
  if (entry.type === 'timeout') {
    return `${actor} 操作超时，自动跳过`;
  }
  return `${actor} 进行了操作`;
}

function PurchaseNotice({ purchase, actionLog = [], name }) {
  const { skin } = useContext(SplendorSkinContext);
  const [expanded, setExpanded] = useState(false);
  const latest = actionLog[0];
  const hasLog = actionLog.length > 0;
  const latestCard = (latest ?? purchase)?.card;

  if (!hasLog && !purchase?.card) {
    return (
      <div className="splendor-purchase-notice is-empty" role="status">
        上一轮暂无购买记录
      </div>
    );
  }

  return (
    <div className="splendor-notice-wrap">
      <div className="splendor-purchase-notice" role="status">
        {latest && latest.type !== 'buy' ? (
          <span className="splendor-log-latest">{formatActionText(latest, name)}</span>
        ) : (
          <>
            <strong>{name((latest ?? purchase).playerID)}</strong>
            <span>花费</span>
            {(latest ?? purchase).payment && (
              <MobileCost requirements={(latest ?? purchase).payment} />
            )}
            <span>购买</span>
            <span
              {...cardFaceProps(skin, latestCard, 'splendor-purchase-card-art splendor-card-portrait')}
              aria-hidden="true"
            />
            <b>
              {(latest ?? purchase).card.points}分·
              {mobileColorName[(latest ?? purchase).card.color] ??
                colorName[(latest ?? purchase).card.color]}
              折扣牌
            </b>
          </>
        )}
        {hasLog && actionLog.length > 1 && (
          <button
            type="button"
            className="splendor-log-toggle"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
          >
            {expanded ? '收起' : `记录(${actionLog.length})`}
          </button>
        )}
      </div>
      {expanded && hasLog && (
        <div className="splendor-action-log-drawer" role="region" aria-label="最近操作记录">
          {actionLog.slice(0, 10).map((entry) => (
            <div className="splendor-action-log-item" key={entry.id}>
              <span className="splendor-action-log-turn">R{entry.turn ?? '-'}</span>
              {entry.type === 'buy' ? (
                <span>
                  <b>{name(entry.playerID)}</b> 购买 {entry.card.points}分·
                  {mobileColorName[entry.card.color] ?? entry.card.color}卡
                </span>
              ) : (
                <span>{formatActionText(entry, name)}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SplendorBoard({
  G,
  ctx,
  moves,
  playerID,
  matchData,
  isActive,
  isConnected,
  onStartWithAI,
  startingWithAI,
  onRematch,
  rematchBusy = false,
  rematchError = '',
  onSelectSeat,
  onShuffleSeats,
  onAcceptSwap,
  onSeatSwapped,
  onVoteAbandon,
  onPauseAction,
  onRename,
  onRefreshRoom,
  serverPlayers,
  seatBusy = false,
}) {
  const [skinId, setSkinId] = useState(() => {
    try {
      return getSplendorSkin(window.localStorage.getItem(SKIN_STORAGE_KEY)).id;
    } catch {
      return DEFAULT_SKIN_ID;
    }
  });
  const skin = getSplendorSkin(skinId);
  function changeSkin(nextId) {
    const next = getSplendorSkin(nextId).id;
    setSkinId(next);
    try {
      window.localStorage.setItem(SKIN_STORAGE_KEY, next);
    } catch {
      // The selection still works for this session without local storage.
    }
  }
  const [chosen, setChosen] = useState([]);
  const [returned, setReturned] = useState([]);
  const [selectionNotice, setSelectionNotice] = useState('');
  const [showResults, setShowResults] = useState(Boolean(ctx.gameover));
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return window.localStorage.getItem('splendor_sound') !== 'off';
    } catch {
      return true;
    }
  });
  const [turnVoice, setTurnVoice] = useState(() => {
    try {
      const saved = window.localStorage.getItem('splendor_turn_voice');
      return TURN_VOICE_OPTIONS.some((o) => o.id === saved) ? saved : 'xiaoxiao';
    } catch {
      return 'xiaoxiao';
    }
  });
  const activeVoiceOption =
    TURN_VOICE_OPTIONS.find((o) => o.id === turnVoice) ?? TURN_VOICE_OPTIONS[0];
  const turnCueUrl = activeVoiceOption.url;
  const turnCue = useRef(null);
  const hurryCue = useRef(null);
  useEffect(() => {
    const release = [turnCue.current, hurryCue.current].map((clip) => {
      const unregister = registerGameAudioElement(clip, 'effects');
      setGameAudioElementVolume(clip, 1);
      return unregister;
    });
    return () => release.forEach((unregister) => unregister());
  }, []);
  const lastAnnouncedTurn = useRef(null);
  const lastBannerTurnRef = useRef(null);
  const prevNobleCountRef = useRef(null);
  const prevLogIdRef = useRef(null);
  const lastTickSecRef = useRef(null);
  const [turnBannerVisible, setTurnBannerVisible] = useState(false);
  const [turnProgress, setTurnProgress] = useState(null);

  function toggleSound() {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('splendor_sound', next ? 'on' : 'off');
      } catch {
        // 忽略本地存储异常
      }
      return next;
    });
  }

  function changeTurnVoice(nextId) {
    const opt = TURN_VOICE_OPTIONS.find((o) => o.id === nextId);
    if (!opt) return;
    setTurnVoice(opt.id);
    try {
      window.localStorage.setItem('splendor_turn_voice', opt.id);
    } catch {
      // 忽略本地存储异常
    }
    if (!soundEnabled) return;
    if (opt.chime) playWindChimePing();
    window.setTimeout(
      () => {
        try {
          const preview = new Audio(opt.url);
          const unregister = registerGameAudioElement(preview, 'effects');
          setGameAudioElementVolume(preview, 1);
          preview.addEventListener('ended', unregister, { once: true });
          preview.addEventListener('error', unregister, { once: true });
          preview.play().catch(unregister);
        } catch {
          // 忽略试听异常
        }
      },
      opt.chime ? 120 : 0,
    );
  }
  const { players, pending, started } = G;
  const me = players[Number(playerID)];
  const bots = G.bots ?? [];
  const skippedPlayers = G.afkPlayers ?? [];
  const purchaseTurn = ctx.gameover ? ctx.turn : ctx.turn - 1;
  const previousPurchase = players
    .map((player) =>
      player.lastPurchase?.turn === purchaseTurn
        ? { ...player.lastPurchase, playerID: player.id }
        : null,
    )
    .filter(Boolean)
    .at(-1);
  const effectiveMatchData = serverPlayers?.length ? serverPlayers : matchData;
  const name = (id) =>
    bots.includes(id)
      ? `AI 玩家 ${Number(id) + 1}`
      : (effectiveMatchData?.find(({ id: seat }) => String(seat) === id)?.name ??
        `座位 ${Number(id) + 1}`);
  const occupied = (id) =>
    Boolean(
      effectiveMatchData?.find(({ id: seat }) => String(seat) === id)?.name,
    );
  const canAct =
    isActive && isConnected && !ctx.gameover && G.pause?.status !== 'paused';
  const ownTurn =
    started && canAct && String(ctx.currentPlayer) === String(playerID)
      ? ctx.turn
      : null;
  const canChooseAction = started && canAct && !pending;
  const available = COLORS.filter((color) => G.tokens[color] > 0).length;
  const distinct = new Set(chosen).size;
  const takeValid =
    chosen.length > 0 &&
    ((chosen.length === distinct && chosen.length === Math.min(available, 3)) ||
      (chosen.length === 2 && distinct === 1 && G.tokens[chosen[0]] >= 4));
  const tokenTotal = totalTokens(me.tokens);
  const excess = Math.max(0, tokenTotal - 10);
  const nobles = eligibleNobles(me, G.nobles);
  const canReserve = canChooseAction && me.reserved.length < 3;
  const affordableMarketCards = new Map(
    started && !ctx.gameover
      ? G.tiers
          .flat()
          .filter(Boolean)
          .flatMap((card) => {
            const payment = paymentFor(me, card);
            return payment ? [[card.id, payment]] : [];
          })
      : [],
  );
  const affordableReservedCards = new Map(
    started && !ctx.gameover
      ? me.reserved.flatMap((card) => {
          const payment = paymentFor(me, card);
          return payment ? [[card.id, payment]] : [];
        })
      : [],
  );
  const canPass =
    canChooseAction &&
    available === 0 &&
    (me.reserved.length === 3 ||
      (!G.decks.some(({ count }) => count) &&
        !G.tiers.some((tier) => tier.some(Boolean)))) &&
    affordableMarketCards.size === 0 &&
    !me.reserved.some((card) => paymentFor(me, card));

  useEffect(() => {
    if (ctx.gameover) setShowResults(true);
  }, [ctx.gameover]);

  const lastRefreshedShuffleRef = useRef(null);
  useEffect(() => {
    if (started || !G.lastSeatShuffle?.seq) return;
    const { map, seq } = G.lastSeatShuffle;
    if (lastRefreshedShuffleRef.current !== seq) {
      lastRefreshedShuffleRef.current = seq;
      onRefreshRoom?.();
    }
    const nextId = map?.[String(playerID)];
    if (nextId && String(nextId) !== String(playerID)) {
      onSeatSwapped?.(nextId, seq);
    }
  }, [G.lastSeatShuffle, started, playerID, onSeatSwapped, onRefreshRoom]);

  const lastRefreshedSwapRef = useRef(null);
  useEffect(() => {
    if (started || !G.lastSeatSwap?.seq) return;
    const { a, b, seq } = G.lastSeatSwap;
    if (lastRefreshedSwapRef.current !== seq) {
      lastRefreshedSwapRef.current = seq;
      onRefreshRoom?.();
    }
    const currentId = String(playerID);
    if (currentId !== a && currentId !== b) return;
    const nextId = currentId === a ? b : a;
    onSeatSwapped?.(nextId, seq);
  }, [G.lastSeatSwap, started, playerID, onSeatSwapped, onRefreshRoom]);

  useEffect(() => {
    setChosen([]);
    setReturned([]);
  }, [ctx.turn, started, pending]);

  useEffect(() => {
    if (!selectionNotice) return undefined;
    const timer = window.setTimeout(() => setSelectionNotice(''), 2600);
    return () => window.clearTimeout(timer);
  }, [selectionNotice]);

  useEffect(() => {
    if (!soundEnabled || ownTurn === null || lastAnnouncedTurn.current === ownTurn)
      return;
    const audio = turnCue.current;
    let active = true;
    let playing = false;

    function removeRetry() {
      window.removeEventListener('click', play);
      window.removeEventListener('keydown', play);
    }

    async function play() {
      if (!active || playing) return;
      playing = true;
      try {
        if (activeVoiceOption.chime) playWindChimePing();
        audio.currentTime = 0;
        await audio.play();
        if (!active) return;
        lastAnnouncedTurn.current = ownTurn;
        removeRetry();
      } catch (error) {
        playing = false;
        if (!active || error.name !== 'NotAllowedError') return;
        window.addEventListener('click', play);
        window.addEventListener('keydown', play);
      }
    }

    void play();
    return () => {
      active = false;
      removeRetry();
      audio.pause();
    };
  }, [ownTurn, soundEnabled]);

  useEffect(() => {
    if (ownTurn === null) {
      setTurnBannerVisible(false);
      return undefined;
    }
    if (lastBannerTurnRef.current !== ownTurn) {
      lastBannerTurnRef.current = ownTurn;
      setTurnBannerVisible(true);
      triggerSplendorVibration([120, 60, 120]);
      const hideTimer = window.setTimeout(() => setTurnBannerVisible(false), 2000);
      return () => window.clearTimeout(hideTimer);
    }
    return undefined;
  }, [ownTurn]);

  useEffect(() => {
    if (ownTurn === null) return undefined;
    const readBaseTitle = () =>
      document.title.replace(/^【轮到你了】/, '') || '宝石商人 · 小褚游戏厅';
    let link = document.querySelector("link[rel~='icon']");
    const prevHref = link?.getAttribute('href') || '';
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    const badgeHref = drawFaviconWithBadge(true);
    let toggle = false;
    const syncTitle = () => {
      const currentBase = readBaseTitle();
      if (!document.hidden) {
        if (document.title !== currentBase) {
          document.title = currentBase;
        }
        if (prevHref) link.setAttribute('href', prevHref);
        else link.removeAttribute('href');
        return;
      }
      toggle = !toggle;
      document.title = toggle ? `【轮到你了】${currentBase}` : currentBase;
      if (badgeHref) link.setAttribute('href', badgeHref);
    };
    const timer = window.setInterval(syncTitle, 900);
    document.addEventListener('visibilitychange', syncTitle);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncTitle);
      document.title = readBaseTitle();
      if (prevHref) link.setAttribute('href', prevHref);
      else link.removeAttribute('href');
    };
  }, [ownTurn]);

  const totalClaimedNobles = players.reduce(
    (sum, player) => sum + (player.nobles?.length ?? 0),
    0,
  );

  useEffect(() => {
    if (!started) {
      prevNobleCountRef.current = null;
      return;
    }
    const previous = prevNobleCountRef.current;
    prevNobleCountRef.current = totalClaimedNobles;
    if (soundEnabled && previous !== null && totalClaimedNobles > previous) {
      playNobleChime();
    }
  }, [started, totalClaimedNobles, soundEnabled]);

  useEffect(() => {
    const latest = G.actionLog?.[0];
    if (!started || !latest?.id) {
      prevLogIdRef.current = latest?.id ?? null;
      return;
    }
    if (prevLogIdRef.current && prevLogIdRef.current !== latest.id && soundEnabled) {
      if (latest.type === 'buy') playSoftSound('buy');
      else if (latest.type === 'take' || latest.type === 'reserve')
        playSoftSound('gem');
    }
    prevLogIdRef.current = latest.id;
  }, [started, G.actionLog, soundEnabled]);

  const myActiveDeadline =
    started && !ctx.gameover && canAct
      ? (G.actionClock?.endsAt ??
        (playerID != null ? G.actionDeadlines?.[String(playerID)] : null))
      : null;

  useEffect(() => {
    if (!myActiveDeadline) {
      lastTickSecRef.current = null;
      setTurnProgress(null);
      return undefined;
    }
    const totalMs = Math.max(1000, (G.actionSeconds || 60) * 1000);
    const checkTick = () => {
      const remMs = myActiveDeadline - Date.now();
      if (remMs <= 0) {
        lastTickSecRef.current = null;
        setTurnProgress({ pct: 0, level: 'danger' });
        return;
      }
      const pct = Math.max(0, Math.min(100, (remMs / totalMs) * 100));
      const sec = Math.ceil(remMs / 1000);
      const level = sec <= 5 || pct <= 20 ? 'danger' : pct <= 50 ? 'warn' : 'ok';
      setTurnProgress({ pct, level });
      if (sec >= 1 && sec <= 5 && lastTickSecRef.current !== sec) {
        lastTickSecRef.current = sec;
        if (sec === 5) {
          triggerSplendorVibration(180);
          if (soundEnabled && hurryCue.current) {
            hurryCue.current.currentTime = 0;
            hurryCue.current.play().catch(() => playSoftSound('tick'));
          }
        } else if (soundEnabled) {
          playSoftSound(sec === 1 ? 'tickFinal' : 'tick');
        }
      }
    };
    checkTick();
    const timer = window.setInterval(checkTick, 200);
    return () => window.clearInterval(timer);
  }, [soundEnabled, myActiveDeadline, G.actionSeconds]);

  function addGem(color) {
    if (!COLORS.includes(color)) {
      setSelectionNotice('黄金只能通过预留牌获得，不能直接拿取');
      return;
    }
    if (!canChooseAction || !G.tokens[color]) return;
    if (!canAdd(color)) {
      setSelectionNotice(
        chosen.length === 1 && chosen[0] === color
          ? '同色拿两枚需要该颜色至少有 4 枚'
          : chosen.length === 3
            ? '每次最多拿取三枚筹码'
            : chosen.length === 2 && chosen[0] === chosen[1]
              ? '已选两枚同色筹码，请确认拿取或清空'
              : '拿三种筹码时不能重复颜色',
      );
      return;
    }
    setChosen((current) => [...current, color]);
  }

  function canAdd(color) {
    if (!COLORS.includes(color)) return false;
    if (!canChooseAction || !G.tokens[color] || chosen.length >= 3)
      return false;
    if (chosen.includes(color))
      return chosen.length === 1 && G.tokens[color] >= 4;
    return new Set(chosen).size === chosen.length;
  }

  function removeGem(color) {
    setChosen((current) => {
      const index = current.lastIndexOf(color);
      if (index === -1) return current;
      return [...current.slice(0, index), ...current.slice(index + 1)];
    });
  }

  return (
    <SplendorSkinContext.Provider value={{ skin, skinId, changeSkin }}>
      <div className={`tabletop-shell splendor-board is-skin-${skinId}${ownTurn !== null ? ' is-my-turn' : ''}`}>
        <audio ref={turnCue} src={turnCueUrl} preload="auto" />
        <audio ref={hurryCue} src={hurryCueUrl} preload="auto" />
        {turnBannerVisible && (
          <div className="splendor-turn-toast" role="status" aria-live="polite">
            ✨ 轮到你行动了
          </div>
        )}
        <SplendorTable
          turnProgress={turnProgress}
          G={G}
          ctx={ctx}
          moves={moves}
          playerID={playerID}
          isActive={isActive}
          isConnected={isConnected}
          onStartWithAI={onStartWithAI}
          startingWithAI={startingWithAI}
          players={players}
          me={me}
          name={name}
          occupied={occupied}
          pending={pending}
          started={started}
          canAct={canAct}
          canChooseAction={canChooseAction}
          canReserve={canReserve}
          canPass={canPass}
          affordableMarketCards={affordableMarketCards}
          affordableReservedCards={affordableReservedCards}
          nobles={nobles}
          chosen={chosen}
          setChosen={setChosen}
          returned={returned}
          setReturned={setReturned}
          excess={excess}
          canAdd={canAdd}
          takeValid={takeValid}
          addGem={addGem}
          removeGem={removeGem}
          tokenTotal={tokenTotal}
          selectionNotice={selectionNotice}
          previousPurchase={previousPurchase}
          onSelectSeat={onSelectSeat}
          onShuffleSeats={onShuffleSeats}
          onAcceptSwap={onAcceptSwap}
          onVoteAbandon={onVoteAbandon}
          onPauseAction={onPauseAction}
          onRename={onRename}
          seatBusy={seatBusy}
          matchData={effectiveMatchData}
          soundEnabled={soundEnabled}
          onToggleSound={toggleSound}
          turnVoice={turnVoice}
          onChangeTurnVoice={changeTurnVoice}
        />
        {ctx.gameover && !showResults && (
          <div className="splendor-result-reopen">
            <button type="button" onClick={() => setShowResults(true)}>
              查看结算
            </button>
          </div>
        )}
        {ctx.gameover && showResults && (
          <ResultDialog
            ctx={ctx}
            players={players}
            name={name}
            skippedPlayers={skippedPlayers}
            onClose={() => setShowResults(false)}
            onRematch={onRematch}
            rematchBusy={rematchBusy}
            rematchError={rematchError}
          />
        )}
      </div>
    </SplendorSkinContext.Provider>
  );
}

function ResultDialog({
  ctx,
  players,
  name,
  skippedPlayers = [],
  onClose,
  onRematch,
  rematchBusy,
  rematchError,
}) {
  const dialogRef = useRef(null);
  const winners = new Set((ctx.gameover?.winners ?? []).map(String));
  const scores = rankSplendorScores(ctx.gameover?.scores ?? [], skippedPlayers);
  useEffect(() => {
    dialogRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);
  return (
    <div className="splendor-result-overlay" role="presentation">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="splendor-result-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="splendor-result-title"
      >
        <div className="splendor-result-heading">
          <span aria-hidden="true">🏆</span>
          <div>
            <h2 id="splendor-result-title">
              {ctx.gameover?.abandoned ? '对局已结束' : '对局结算'}
            </h2>
            <p>
              {ctx.gameover?.abandoned
                ? '本局已由在线玩家协商放弃'
                : '荣誉属于今天的宝石大师'}
            </p>
          </div>
        </div>
        <div className="splendor-result-ranking">
          {(() => {
            const maxTimeouts = Math.max(
              0,
              ...scores.map((s) => s.timeouts ?? 0),
            );
            return scores.map((score) => {
              const champion = winners.has(String(score.playerID));
              const isSkipped = score.skipped;
              const rank = score.rank;
              const isPoopKing =
                maxTimeouts > 0 && (score.timeouts ?? 0) === maxTimeouts;
              return (
                <div
                  className={`splendor-result-row${champion ? ' is-champion' : ''}${isSkipped ? ' is-skipped' : ''}`}
                  key={score.playerID}
                >
                  <strong className="splendor-result-rank">{rank}</strong>
                  <span className="splendor-result-avatar" aria-hidden="true">
                    {champion ? '👑' : isSkipped ? '⏸' : '◆'}
                  </span>
                  <span className="splendor-result-player">
                    <b>{name(score.playerID)}</b>
                    {champion && <em>冠军</em>}
                    {isSkipped && <em>已跳过</em>}
                    {isPoopKing && <em className="is-poop-tag">💩王</em>}
                  </span>
                  <span className="splendor-result-score">
                    {score.points}分 · {score.cards}卡
                    {(score.nobles ?? 0) > 0 ? ` · ${score.nobles}贵族` : ''}
                    {(score.timeouts ?? 0) > 0 ? ` · 💩×${score.timeouts}` : ''}
                  </span>
                </div>
              );
            });
          })()}
        </div>
        {rematchError && (
          <p className="splendor-result-error" role="alert">
            {rematchError}
          </p>
        )}
        <div className="splendor-result-actions">
          <button type="button" className="is-secondary" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            disabled={!onRematch || rematchBusy}
            onClick={onRematch}
          >
            {rematchBusy ? '正在准备…' : '再来一局'}
          </button>
        </div>
      </section>
    </div>
  );
}

const mobileColorName = {
  white: '白',
  blue: '蓝',
  green: '绿',
  red: '红',
  black: '黑',
  gold: '金',
};

function MobileClock({ clock, actionSeconds, compact = false, pausedAt }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!clock?.endsAt || pausedAt != null) return undefined;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [clock?.endsAt, pausedAt]);

  if (!clock?.endsAt)
    return (
      <span
        className={`splendor-mobile-clock${compact ? ' is-compact' : ''}`}
      >
        <i className="splendor-clock-icon" aria-hidden="true">
          ⏰
        </i>
        {actionSeconds === 0 ? '不限时' : '--:--'}
      </span>
    );
  const seconds = Math.min(
    actionSeconds ?? 60,
    Math.max(0, Math.ceil((clock.endsAt - (pausedAt ?? now)) / 1000)),
  );
  return (
    <span
      className={`splendor-mobile-clock${compact ? ' is-compact' : ''} ${seconds <= 10 ? 'is-danger' : ''}`}
      role="timer"
      aria-label={`${clock.label ?? '操作'}，剩余 ${seconds} 秒`}
    >
      <i className="splendor-clock-icon" aria-hidden="true">
        ⏰
      </i>
      {String(Math.floor(seconds / 60)).padStart(2, '0')}:
      {String(seconds % 60).padStart(2, '0')}
    </span>
  );
}

function MobileCost({ requirements }) {
  return (
    <span className="splendor-mobile-cost">
      {RESOURCES.filter((color) => requirements[color]).map((color) => (
        <span
          key={color}
          className={`splendor-mobile-cost-token is-${color}`}
          title={`${colorName[color]} ${requirements[color]}`}
        >
          <strong className="splendor-cost-num">{requirements[color]}</strong>
        </span>
      ))}
    </span>
  );
}

// The 4×4 resource sheet has three groups in COLORS order, plus the stag
// for three-point tier-two cards. No animal appears in more than one tier.
const animalOffsets = { 1: 0, 2: 5, 3: 11 };

function resourcePortrait({ tier, points, color }) {
  const index =
    tier === 2 && points === 3 ? 10 : animalOffsets[tier] + COLORS.indexOf(color);
  return {
    '--art-x': index % 4,
    '--art-y': Math.floor(index / 4),
  };
}

function originalImageStyle(image) {
  return image ? { backgroundImage: `url("${image}")` } : undefined;
}

// Both rows in the portrait sheet follow the canonical noble order, not
// the shuffled order in a match or the order in which players claim them.
function noblePortrait(noble) {
  const index = NOBLES.findIndex(({ id }) => id === noble.id);
  return {
    backgroundPosition: `${(index % 5) * 25}% ${Math.floor(index / 5) * 100}%`,
  };
}

// All development cards use live values, including the faces in flight.
function cardFaceProps(skin, card, classes) {
  const image = skin.cardImage(card);
  const art = image ? 'has-landscape' : 'has-animal-art';
  return {
    className: `${classes} is-level-${card.tier} is-bonus-${card.color} ${art}`,
    style: image
      ? { '--splendor-card-image': `url("${image}")` }
      : resourcePortrait(card),
  };
}

let nobleAudioCtx = null;

// 使用 Web Audio API 合成清脆的四音阶皇室钟声，提醒全场有玩家接待了贵族
function playNobleChime() {
  const mix = getGameAudioVolume(1);
  if (!mix) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!nobleAudioCtx) nobleAudioCtx = new AudioCtx();
    if (nobleAudioCtx.state === 'suspended') {
      void nobleAudioCtx.resume().catch(() => {});
    }
    const now = nobleAudioCtx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = nobleAudioCtx.createOscillator();
      const gain = nobleAudioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(
        0.09 * mix,
        now + idx * 0.09 + 0.02,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.36);
      osc.connect(gain);
      gain.connect(nobleAudioCtx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.38);
    });
  } catch {
    // 浏览器禁止自动播放或不支持 Web Audio 时静默忽略
  }
}

function paymentTotal(payment) {
  if (!payment) return 0;
  return RESOURCES.reduce((sum, color) => sum + (payment[color] ?? 0), 0);
}

// Keep the score slot so the bonus gem stays on the right of zero-point cards.
function cardPointsText(card, suffix = '') {
  return card.points > 0 ? `${card.points}${suffix}` : '';
}

function MobileMarketCard({
  card,
  onSelect,
  selected,
  affordable,
  payment,
  flying = false,
  helpsNoble = false,
}) {
  const { skin } = useContext(SplendorSkinContext);
  const payCount = paymentTotal(payment);
  const Face = flying ? 'span' : 'button';
  return (
    <Face
      type={flying ? undefined : 'button'}
      data-fx-card={flying ? undefined : card.id}
      {...cardFaceProps(
        skin,
        card,
        `splendor-mobile-market-card${selected ? ' is-selected' : ''}${affordable ? ' is-affordable' : ''}`,
      )}
      onClick={onSelect}
      aria-label={`${card.tier}级，${card.points}分，${colorName[card.color]}折扣，费用 ${Object.entries(
        card.requirements,
      )
        .map(([color, count]) => `${colorName[color]}${count}`)
        .join(' ')}${affordable ? `，当前资源可购买，实付 ${payCount} 枚` : ''}`}
      aria-pressed={selected}
    >
      <span className="splendor-mobile-card-top">
        <strong>{cardPointsText(card)}</strong>
        {helpsNoble && (
          <span
            className="splendor-card-noble-hint"
            title="该折扣可推进当前贵族解锁"
            aria-label="可推进贵族"
          >
            👑
          </span>
        )}
        <span
          className={`splendor-mobile-bonus is-${card.color}`}
          aria-hidden="true"
        />
      </span>
      <span
        className="splendor-card-portrait splendor-mobile-card-art"
        aria-hidden="true"
      />
      <MobileCost requirements={card.requirements} />
      {affordable && (
        <span className="splendor-affordable-badge" aria-hidden="true">
          {payCount === 0 ? '免费可买' : `可买·付${payCount}`}
        </span>
      )}
      {payment && payCount > 0 && (
        <span
          className="splendor-payment-popover"
          title="当前资源实际支付"
          aria-hidden="true"
        >
          <small>实付</small>
          <MobileCost requirements={payment} />
        </span>
      )}
    </Face>
  );
}

function MobileNoble({ noble, canClaim, onClaim, progress }) {
  const { skin } = useContext(SplendorSkinContext);
  const showProgress =
    !canClaim && progress && progress.totalMissing > 0 && progress.totalMissing <= 2;
  const original = skin.nobleImage(noble);
  return (
    <button
      type="button"
      data-fx-noble={noble.id}
      className={`splendor-mobile-noble ${canClaim ? 'is-eligible' : ''}${showProgress ? ' is-near' : ''}${original ? ' has-original-art' : ''}`}
      style={originalImageStyle(original?.image)}
      disabled={!canClaim}
      onClick={onClaim}
      aria-label={`贵族，${noble.points}分，需要 ${Object.entries(
        noble.requirements,
      )
        .map(([color, count]) => `${colorName[color]}${count}`)
        .join(' ')}`}
    >
      <span
        className="splendor-card-portrait splendor-mobile-noble-art"
        style={noblePortrait(noble)}
        aria-hidden="true"
      />
      <strong>{noble.points}</strong>
      <MobileCost requirements={noble.requirements} />
      {canClaim && <span className="splendor-mobile-noble-action">接待</span>}
      {showProgress && (
        <span
          className="splendor-mobile-noble-progress"
          title={`距离解锁还差 ${Object.entries(progress.missing)
            .map(([color, count]) => `${colorName[color]}${count}`)
            .join(' ')}`}
        >
          差
          <MobileCost requirements={progress.missing} />
        </span>
      )}
    </button>
  );
}

function MobileTokens({
  tokens,
  selectable,
  chosen,
  onSelect,
  canAdd,
  includeGold = true,
  onBlockedSelect,
  order = RESOURCES,
  fxBank = false,
}) {
  return (
    <div className="splendor-mobile-gems" aria-label="宝石供应">
      {order
        .filter((color) => includeGold || color !== 'gold')
        .map((color) => {
          const isSelected = chosen?.includes(color);
          const blocked = selectable ? !canAdd(color) : false;
          const disabled = blocked && !onBlockedSelect;
          return (
            <button
              type="button"
              key={color}
              data-fx-bank={fxBank ? color : undefined}
              data-stack={Math.min(5, tokens[color] ?? 0)}
              className={`splendor-mobile-gem is-${color} ${
                isSelected ? 'is-selected' : ''
              }${blocked && onBlockedSelect ? ' is-blocked' : ''}`}
              disabled={disabled}
              aria-disabled={disabled || undefined}
              onClick={() =>
                blocked ? onBlockedSelect?.(color) : onSelect?.(color)
              }
              aria-label={`${colorName[color]} ${tokens[color] ?? 0}枚`}
            >
              <strong>{tokens[color] ?? 0}</strong>
            </button>
          );
        })}
    </div>
  );
}

function MobilePlayerDetails({ player, name, onClose }) {
  const { skin } = useContext(SplendorSkinContext);
  return (
    <div
      className="splendor-mobile-overlay"
      role="presentation"
      onClick={onClose}
    >
      <section
        className="splendor-mobile-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`${name(player.id)}的资源`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="splendor-mobile-dialog-heading">
          <strong>{name(player.id)}的资源</strong>
          <button type="button" onClick={onClose} aria-label="关闭资源详情">
            ×
          </button>
        </div>
        <p className="splendor-mobile-dialog-score">
          {player.points} 分 · {player.cards.length} 张发展卡 ·{' '}
          {player.nobles?.length ?? 0} 位贵族 · 预留{' '}
          {player.reservedCount ?? player.reserved?.length ?? 0} 张
        </p>
        <div className="splendor-mobile-dialog-row">
          <span>筹码</span>
          <MobileTokens tokens={player.tokens} order={splendorColorOrder} />
        </div>
        <div className="splendor-mobile-bonus-row">
          <span>折扣</span>
          {COLORS.map((color) => (
            <span
              key={color}
              className={`splendor-mobile-mini-bonus is-${color}`}
              title={`${colorName[color]}折扣 ${player.bonuses[color] ?? 0}`}
              aria-label={`${colorName[color]}折扣 ${player.bonuses[color] ?? 0}`}
            >
              <strong>{player.bonuses[color] ?? 0}</strong>
            </span>
          ))}
        </div>
        {player.nobles?.length > 0 && (
          <div className="splendor-mobile-dialog-nobles">
            <span>已接待贵族 ({player.nobles.length})</span>
            <div className="splendor-dialog-noble-grid">
              {player.nobles.map((noble) => (
                <div
                  key={noble.id}
                  className={`splendor-dialog-noble${skin.nobleImage(noble) ? ' has-original-art' : ''}`}
                  style={originalImageStyle(skin.nobleImage(noble)?.image)}
                  title={`贵族 · ${noble.points}分`}
                >
                  <span
                    className="splendor-card-portrait splendor-dialog-noble-art"
                    style={noblePortrait(noble)}
                    aria-hidden="true"
                  />
                  <b>{noble.points}</b>
                  <MobileCost requirements={noble.requirements} />
                </div>
              ))}
            </div>
          </div>
        )}
        {player.cards?.length > 0 && (
          <div className="splendor-mobile-dialog-cards">
            <span>已购发展卡 ({player.cards.length})</span>
            <div className="splendor-dialog-card-grid">
              {[...player.cards].reverse().map((card) => (
                <div
                  key={card.id}
                  {...cardFaceProps(skin, card, 'splendor-dialog-card')}
                  title={`${card.tier}级 · ${cardPointsText(card, '分 · ')}${colorName[card.color]}折扣`}
                >
                  <span
                    className="splendor-card-portrait splendor-dialog-card-art"
                    aria-hidden="true"
                  />
                  <b>{cardPointsText(card)}</b>
                  <i
                    className={`splendor-mobile-bonus is-${card.color}`}
                    aria-hidden="true"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function MobileLobby({
  G,
  ctx,
  moves,
  playerID,
  isActive,
  isConnected,
  onStartWithAI,
  startingWithAI,
  players,
  name,
  occupied,
  onSelectSeat,
  onShuffleSeats,
  onAcceptSwap,
  onVoteAbandon,
  onRename,
  seatBusy,
  matchData,
  soundEnabled,
  onToggleSound,
  turnVoice,
  onChangeTurnVoice,
}) {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const swap = G.seatSwap;
  const myId = String(playerID);
  const isMyReady = Boolean(G.ready[Number(playerID)]);
  useEffect(() => {
    if (isMyReady) setEditingName(false);
  }, [isMyReady]);

  async function submitRename(event) {
    event.preventDefault();
    if (!onRename || !draftName.trim() || seatBusy) return;
    const ok = await onRename(draftName);
    if (ok) setEditingName(false);
  }
  const occupiedCount = players.filter((player) => occupied(player.id)).length;
  return (
    <div className="splendor-mobile-lobby">
      <div className="splendor-mobile-status">
        <span className={isConnected ? 'is-live' : 'is-warn'}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span>等待准备</span>
        {playerID === '0' &&
          !G.bots?.length &&
          occupiedCount >= 2 &&
          onShuffleSeats && (
            <button
              type="button"
              className="splendor-shuffle-seats-btn"
              disabled={seatBusy}
              onClick={onShuffleSeats}
              title="随机打乱已入座玩家的顺序并重置准备"
            >
              🎲 随机座位
            </button>
          )}
        <FullscreenButton />
      </div>
      <section className="splendor-mobile-lobby-card">
        <div className="splendor-mobile-lobby-heading">
          <strong>
            <span className="splendor-mobile-lobby-mark" aria-hidden="true">
              ◆
            </span>
            好友对战 · 宝石商人
          </strong>
          <span>{G.bots?.length ? 'AI 已补齐' : '准备后开局'}</span>
        </div>
        <WaitingTools />
        <div className="splendor-mobile-lobby-players">
          {players.map((player, index) => {
            const isOccupied = occupied(player.id);
            const isSelf = String(player.id) === myId;
            const isBot = G.bots?.includes(player.id);
            const canPickSeat =
              !isOccupied && !G.bots?.length && Boolean(onSelectSeat);
            const canRequestSwap =
              isOccupied &&
              !isSelf &&
              !isBot &&
              !G.bots?.length &&
              !swap &&
              isActive;
            return canPickSeat ? (
              <button
                type="button"
                key={player.id}
                className="is-empty is-selectable"
                disabled={seatBusy}
                onClick={() => onSelectSeat(player.id)}
                title="点击换到该座位"
              >
                <i className="splendor-mobile-seat-icon" aria-hidden="true">
                  {index + 1}
                </i>
                <span className="splendor-seat-order-tag">
                  {index === 0 ? '1号·先手' : `${index + 1}号`}
                </span>
                <b>{name(player.id)}</b> · 点击换入
              </button>
            ) : (
              <span
                key={player.id}
                className={isOccupied ? 'is-occupied' : 'is-empty'}
              >
                <i className="splendor-mobile-seat-icon" aria-hidden="true">
                  {index + 1}
                </i>
                <span
                  className={`splendor-seat-order-tag${index === 0 ? ' is-first' : ''}`}
                >
                  {index === 0 ? '1号·先手' : `${index + 1}号`}
                </span>
                <span className="splendor-seat-copy">
                  <b>
                    {name(player.id)}
                    {isSelf ? '·你' : ''}
                  </b>{' '}
                  · {G.ready[index] ? '已准备' : isOccupied ? '已入座' : '空座'}
                </span>
                {canRequestSwap && (
                  <button
                    type="button"
                    className="splendor-seat-swap-btn"
                    disabled={seatBusy}
                    onClick={() => moves.requestSwap(player.id)}
                    title={`向 ${name(player.id)} 发起换座请求`}
                  >
                    换座
                  </button>
                )}
                {isSelf && !isMyReady && onRename && !editingName && (
                  <button
                    type="button"
                    className="splendor-seat-swap-btn"
                    disabled={seatBusy}
                    onClick={() => {
                      setDraftName(name(player.id));
                      setEditingName(true);
                    }}
                    title="准备前修改我的昵称"
                  >
                    改名
                  </button>
                )}
              </span>
            );
          })}
        </div>
        {editingName && !isMyReady && (
          <form className="splendor-rename-row" onSubmit={submitRename}>
            <input
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              placeholder="输入新昵称"
              maxLength={20}
              required
              autoFocus
            />
            <button
              type="submit"
              className="is-save"
              disabled={seatBusy || !draftName.trim()}
            >
              保存
            </button>
            <button
              type="button"
              className="is-cancel"
              disabled={seatBusy}
              onClick={() => setEditingName(false)}
            >
              取消
            </button>
          </form>
        )}
        {swap && (
          <div className="splendor-swap-banner" role="status">
            {swap.to === myId ? (
              <>
                <span>
                  <b>{name(swap.from)}</b> 请求与你交换座位
                </span>
                <div className="splendor-swap-actions">
                  <button
                    type="button"
                    className="is-accept"
                    disabled={seatBusy || !onAcceptSwap}
                    onClick={onAcceptSwap}
                  >
                    同意
                  </button>
                  <button
                    type="button"
                    className="is-reject"
                    disabled={seatBusy}
                    onClick={() => moves.cancelSwap()}
                  >
                    拒绝
                  </button>
                </div>
              </>
            ) : swap.from === myId ? (
              <>
                <span>
                  已向 <b>{name(swap.to)}</b> 发起换座请求，等待对方同意…
                </span>
                <button
                  type="button"
                  className="is-reject"
                  disabled={seatBusy}
                  onClick={() => moves.cancelSwap()}
                >
                  取消
                </button>
              </>
            ) : (
              <span>
                <b>{name(swap.from)}</b> 正在请求与 <b>{name(swap.to)}</b> 换座
              </span>
            )}
          </div>
        )}
        <div className="splendor-mobile-actions tabletop-pregame-actions">
          <button
            type="button"
            className={isMyReady ? 'is-ready' : ''}
            disabled={!isActive}
            onClick={() => (isMyReady ? moves.unready() : moves.readyUp())}
          >
            {isMyReady ? '取消准备' : '准备'}
          </button>
          {playerID === '0' && (
            <button
              type="button"
              disabled={!isActive || !G.ready.every(Boolean)}
              onClick={() => moves.startGame()}
            >
              开始游戏
            </button>
          )}
          {onStartWithAI &&
            !G.bots?.length &&
            players.some(({ id }) => !occupied(id)) && (
              <button
                type="button"
                disabled={!isActive || startingWithAI}
                onClick={onStartWithAI}
              >
                {startingWithAI ? '正在补齐…' : 'AI补齐开局'}
              </button>
            )}
        </div>
      </section>
      <div className="splendor-mobile-settings-bar" aria-label="桌面设置">
        <SkinSelector />
        <button
          type="button"
          className={`splendor-sound-toggle${soundEnabled ? ' is-on' : ' is-off'}`}
          onClick={onToggleSound}
          title={soundEnabled ? '点击静音提示音' : '点击开启提示音'}
          aria-label={soundEnabled ? '静音提示音' : '开启提示音'}
        >
          {soundEnabled ? '🔊' : '🔇'}
        </button>
        <label className="splendor-voice-choice">
          <span>回合音</span>
          <select
            className="splendor-voice-select"
            value={turnVoice}
            onChange={(event) => onChangeTurnVoice?.(event.target.value)}
            title="选择回合语音音色（切换可试听）"
            aria-label="回合语音音色"
          >
            {TURN_VOICE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="splendor-lobby-settings" aria-label="房间规则设置">
        <div className="splendor-lobby-setting-row">
          <span className="splendor-lobby-setting-label">胜利目标</span>
          <div className="splendor-lobby-setting-pills">
            {[15, 18, 21].map((pts) => {
              const currentPts = G.targetPoints ?? 15;
              const active = currentPts === pts;
              return (
                <button
                  key={pts}
                  type="button"
                  className={active ? 'is-active' : ''}
                  disabled={
                    playerID !== '0' || !isActive || !isConnected || !moves.setTargetPoints
                  }
                  onClick={() => moves.setTargetPoints?.(pts)}
                >
                  {pts}分{pts === 15 ? '·标准' : ''}
                </button>
              );
            })}
          </div>
        </div>
        <div className="splendor-lobby-setting-row">
          <span className="splendor-lobby-setting-label">回合限时</span>
          <div className="splendor-lobby-setting-pills">
            {[
              { sec: 30, label: '30秒' },
              { sec: 60, label: '60秒' },
              { sec: 90, label: '90秒' },
              { sec: 0, label: '不限时' },
            ].map(({ sec, label }) => {
              const currentSec = G.actionSeconds ?? 60;
              const active = currentSec === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  className={active ? 'is-active' : ''}
                  disabled={
                    playerID !== '0' || !isActive || !isConnected || !moves.setActionSeconds
                  }
                  onClick={() => moves.setActionSeconds?.(sec)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        {playerID !== '0' && (
          <small className="splendor-lobby-setting-note">仅 1 号房主可调整房间规则</small>
        )}
      </section>
      <p className="splendor-lobby-ttl-hint">
        等待室无人在线 5 分钟后将自动清理
      </p>
    </div>
  );
}

function SplendorTable({
  turnProgress,
  G,
  ctx,
  moves,
  playerID,
  isActive,
  isConnected,
  onStartWithAI,
  startingWithAI,
  players,
  me,
  name,
  occupied,
  pending,
  started,
  canAct,
  canChooseAction,
  canReserve,
  canPass,
  affordableMarketCards,
  affordableReservedCards,
  nobles,
  chosen,
  setChosen,
  returned,
  setReturned,
  excess,
  canAdd,
  takeValid,
  addGem,
  removeGem,
  tokenTotal,
  selectionNotice,
  previousPurchase,
  onSelectSeat,
  onShuffleSeats,
  onAcceptSwap,
  onVoteAbandon,
  onPauseAction,
  onRename,
  seatBusy,
  matchData,
  soundEnabled,
  onToggleSound,
  turnVoice,
  onChangeTurnVoice,
}) {
  const { skin } = useContext(SplendorSkinContext);
  const [selected, setSelected] = useState(null);
  const [expandedPlayer, setExpandedPlayer] = useState(null);
  const [fxItems, setFxItems] = useState([]);
  const [pulsedPlayers, setPulsedPlayers] = useState(() => new Set());
  const prevFxSnapshotRef = useRef(null);
  const prevFxRectsRef = useRef(null);
  const tableRef = useRef(null);

  useEffect(() => {
    setSelected(null);
  }, [ctx.turn, pending, started]);

  useEffect(() => {
    if (!started) {
      prevFxSnapshotRef.current = null;
      prevFxRectsRef.current = null;
      setFxItems([]);
      setPulsedPlayers(new Set());
      return undefined;
    }
    const root = tableRef.current;
    const measureRects = () => {
      if (!root) return null;
      const centerOf = (el) => {
        const rect = el.getBoundingClientRect();
        if (!rect.width && !rect.height) return null;
        return {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };
      };
      const playersMap = {};
      const goldMap = {};
      root.querySelectorAll('[data-fx-player]').forEach((el) => {
        const c = centerOf(el);
        if (!c) return;
        const id = el.dataset.fxPlayer;
        playersMap[id] = c;
        const gold = el.closest('.splendor-mobile-self')
          ?.querySelector('.splendor-mobile-gem.is-gold') ??
          el.querySelector('.splendor-player-chip-strip .is-gold');
        if (gold) goldMap[id] = centerOf(gold);
      });
      const bankMap = {};
      root.querySelectorAll('[data-fx-bank]').forEach((el) => {
        const c = centerOf(el);
        if (c) bankMap[el.dataset.fxBank] = c;
      });
      const noblesMap = {};
      root.querySelectorAll('[data-fx-noble]').forEach((el) => {
        const c = centerOf(el);
        if (c) noblesMap[el.dataset.fxNoble] = c;
      });
      return {
        players: playersMap,
        gold: goldMap,
        bank: bankMap,
        nobles: noblesMap,
      };
    };

    const prevSnap = prevFxSnapshotRef.current;
    const prevRects = prevFxRectsRef.current;
    const rects = measureRects();
    const currentSnap = players.map((player) => ({
      id: String(player.id),
      tokens: { ...player.tokens },
      noblesIds: (player.nobles ?? []).map((noble) => noble.id),
    }));

    const spawned = [];
    const hitPlayers = new Set();
    if (prevSnap && prevRects && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const nowKey = Date.now();
      players.forEach((player, idx) => {
        const id = String(player.id);
        const old = prevSnap.find((item) => item.id === id);
        const to = rects.players[id];
        if (!old || !to) return;

        // 拿取筹码飞向玩家动画
        let gemIndex = 0;
        for (const color of RESOURCES) {
          const gained = (player.tokens[color] ?? 0) - (old.tokens[color] ?? 0);
          const from = rects.bank[color];
          if (gained > 0 && from) {
            spawned.push({
              id: `gem-${nowKey}-${id}-${color}-${idx}`,
              kind: 'gem',
              color,
              count: gained,
              delay: color === 'gold' ? 90 : gemIndex * 110,
              from,
              to: color === 'gold' ? rects.gold[id] ?? to : to,
            });
            gemIndex++;
            hitPlayers.add(id);
          }
        }

        // 接待贵族飞向玩家动画
        if ((player.nobles ?? []).length > old.noblesIds.length) {
          const gainedNoble = player.nobles.find(
            (noble) => !old.noblesIds.includes(noble.id),
          );
          const from = gainedNoble ? prevRects.nobles[gainedNoble.id] : null;
          if (gainedNoble && from) {
            spawned.push({
              id: `noble-${nowKey}-${id}-${gainedNoble.id}`,
              kind: 'noble',
              noble: gainedNoble,
              delay: 80,
              from,
              to,
            });
            hitPlayers.add(id);
          }
        }
      });
    }

    prevFxSnapshotRef.current = currentSnap;
    prevFxRectsRef.current = rects;

    if (!spawned.length) return undefined;
    setFxItems((current) => [...current, ...spawned]);
    setPulsedPlayers(hitPlayers);
  }, [started, players, G.tiers, G.nobles, G.tokens]);

  useEffect(() => {
    if (!fxItems.length) return undefined;
    const fxTimer = window.setTimeout(() => {
      setFxItems([]);
      setPulsedPlayers(new Set());
    }, 2150);
    return () => window.clearTimeout(fxTimer);
  }, [fxItems]);

  if (!started) {
    return (
      <MobileLobby
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        isActive={isActive}
        isConnected={isConnected}
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
        players={players}
        name={name}
        occupied={occupied}
        onSelectSeat={onSelectSeat}
        onShuffleSeats={onShuffleSeats}
        onAcceptSwap={onAcceptSwap}
        onVoteAbandon={onVoteAbandon}
        onRename={onRename}
        seatBusy={seatBusy}
        matchData={matchData}
        soundEnabled={soundEnabled}
        onToggleSound={onToggleSound}
        turnVoice={turnVoice}
        onChangeTurnVoice={onChangeTurnVoice}
      />
    );
  }

  const selectedPayment = selected ? paymentFor(me, selected.card) : null;
  const selectedShortfall =
    selected && !selectedPayment ? shortfallFor(me, selected.card) : null;
  const isSelectedMarket = selected?.source === 'market';
  const showReturn = pending === 'return' && canAct;
  const showNoble = pending === 'noble' && canAct;
  const currentPlayer = players.find(
    (player) => String(player.id) === String(ctx.currentPlayer),
  );
  const currentDeadline =
    !ctx.gameover && currentPlayer
      ? G.actionDeadlines?.[currentPlayer.id]
      : null;
  const statusClock =
    G.actionClock ??
    (currentDeadline ? { endsAt: currentDeadline, label: '操作' } : null);
  const winners = ctx.gameover?.winners ?? [];
  const finalRoundTriggers = G.finalRound
    ? players
        .filter((player) => player.points >= (G.targetPoints ?? 15))
        .map((player) => name(player.id))
    : [];

  const abandonVotes = G.abandonVotes ?? [];
  const pause = G.pause;
  const canManagePause =
    isConnected &&
    onPauseAction &&
    !G.bots?.includes(String(playerID)) &&
    !G.afkPlayers?.includes(String(playerID));
  const hasMyAbandonVote = abandonVotes.includes(String(playerID));
  const onlineHumanCount = players.filter(
    (player) =>
      !G.bots?.includes(player.id) &&
      !G.afkPlayers?.includes(player.id) &&
      matchData?.find(({ id }) => String(id) === String(player.id))
        ?.isConnected !== false,
  ).length;

  return (
    <div ref={tableRef} className="splendor-mobile" aria-label="宝石商人棋盘">
      <div className="splendor-timer-edge">
        <div
          className={`splendor-turn-progress${turnProgress ? ' is-active' : ''}`}
          aria-hidden="true"
        >
          <div
            className={`splendor-turn-progress__fill is-${turnProgress?.level ?? 'ok'}`}
            style={{ width: `${turnProgress ? turnProgress.pct : 0}%` }}
          />
        </div>
      </div>
      {fxItems.length > 0 && (
        <div className="splendor-fx-layer" aria-hidden="true">
          {fxItems.map((item) => {
            const style = {
              left: `${item.from.x}px`,
              top: `${item.from.y}px`,
              '--fx-dx': `${item.to.x - item.from.x}px`,
              '--fx-dy': `${item.to.y - item.from.y}px`,
              animationDelay: `${item.delay ?? 0}ms`,
            };
            if (item.kind === 'gem') {
              return (
                <span
                  key={item.id}
                  className={`splendor-fx-token is-${item.color}`}
                  style={style}
                >
                  {item.count > 1 && <b>+{item.count}</b>}
                </span>
              );
            }
            return (
              <span
                key={item.id}
                className={`splendor-fx-noble${skin.nobleImage(item.noble) ? ' has-original-art' : ''}`}
                style={{
                  ...style,
                  ...originalImageStyle(skin.nobleImage(item.noble)?.image),
                }}
              >
                <span
                  className="splendor-card-portrait splendor-fx-card-art"
                  style={noblePortrait(item.noble)}
                />
                <b>👑+{item.noble.points}</b>
              </span>
            );
          })}
        </div>
      )}
      <div className="splendor-mobile-status">
        <span className={isConnected ? 'is-live' : 'is-warn'}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span>
          {ctx.gameover
            ? '本局结束'
            : pause?.status === 'paused'
              ? '对局已暂停'
            : `轮到 ${currentPlayer ? name(currentPlayer.id) : '—'}`}
        </span>
        {started && !ctx.gameover && canManagePause && !pause && (
          <button
            type="button"
            className="splendor-pause-btn"
            disabled={seatBusy}
            onClick={() => onPauseAction('request')}
            title="申请暂停，其他真人同意后生效"
          >
            申请暂停
          </button>
        )}
        {G.finalRound && !ctx.gameover && (
          <span className="is-warn">最后一轮</span>
        )}
      </div>

      {started && !ctx.gameover && pause && (
        <div className="splendor-pause-banner" role="status" aria-live="polite">
          <span>
            {pause.status === 'paused'
              ? `⏸ 对局已暂停 · ${name(pause.requestedBy)} 发起`
              : `⏳ ${name(pause.requestedBy)} 申请暂停 · 已同意 ${pause.approvals.length}/${pause.required.length}，等待其他真人确认`}
          </span>
          {canManagePause && (
            <div className="splendor-swap-actions">
              {pause.status === 'paused' ? (
                <button type="button" disabled={seatBusy} onClick={() => onPauseAction('resume')}>
                  恢复游戏
                </button>
              ) : pause.requestedBy === String(playerID) ? (
                <button type="button" disabled={seatBusy} onClick={() => onPauseAction('cancel')}>
                  撤回申请
                </button>
              ) : (
                <>
                  {!pause.approvals.includes(String(playerID)) && (
                    <button type="button" disabled={seatBusy} onClick={() => onPauseAction('agree')}>
                      同意暂停
                    </button>
                  )}
                  <button type="button" disabled={seatBusy} onClick={() => onPauseAction('reject')}>
                    拒绝
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {started && !ctx.gameover && abandonVotes.length > 0 && (
        <div
          className="splendor-abandon-banner"
          role="status"
          aria-live="polite"
        >
          <span>
            🏳️ 发起结束对局（已同意 {abandonVotes.length}/
            {Math.max(abandonVotes.length, onlineHumanCount)}，掉线自动同意）
          </span>
          <div className="splendor-swap-actions">
            {!hasMyAbandonVote ? (
              <>
                <button
                  type="button"
                  className="is-accept"
                  disabled={seatBusy || !onVoteAbandon || !isConnected}
                  onClick={() => onVoteAbandon(true)}
                >
                  同意结束
                </button>
                <button
                  type="button"
                  className="is-reject"
                  disabled={seatBusy || !onVoteAbandon || !isConnected}
                  onClick={() => onVoteAbandon(false)}
                >
                  继续游戏
                </button>
              </>
            ) : (
              <button
                type="button"
                className="is-reject"
                disabled={seatBusy || !onVoteAbandon || !isConnected}
                onClick={() => onVoteAbandon(false)}
              >
                撤回
              </button>
            )}
          </div>
        </div>
      )}

      {G.finalRound && !ctx.gameover && (
        <div
          className="splendor-final-round-banner"
          role="status"
          aria-live="polite"
        >
          <span aria-hidden="true">🔥</span>
          <span>
            {finalRoundTriggers.length > 0
              ? `最后一轮！${finalRoundTriggers.join('、')} 已达 ${G.targetPoints ?? 15} 分，本轮结束后将结算`
              : '最后一轮！本轮结束后将立即结算'}
          </span>
        </div>
      )}

      {winners.length > 0 && (
        <section
          className="splendor-mobile-victory"
          role="status"
          aria-label="对局结果"
        >
          <span className="splendor-mobile-victory-icon" aria-hidden="true">
            🏆
          </span>
          <div>
            <strong>{winners.map(name).join('、')}</strong>
            <span>
              {winners.length > 1
                ? '并列获胜 · 荣耀属于你们'
                : '获得胜利 · 荣耀属于你'}
            </span>
          </div>
        </section>
      )}

      {selectionNotice && (
        <div className="splendor-mobile-selection-toast" role="status">
          {selectionNotice}
        </div>
      )}

      <div className="splendor-mobile-players" aria-label="玩家分数">
        {players.map((player) => (
          <button
            type="button"
            key={player.id}
            data-fx-player={player.id}
            className={`${
              String(player.id) === String(ctx.currentPlayer)
                ? 'is-current'
                : ''
            } ${String(player.id) === String(playerID) ? 'is-you' : ''}${
              pulsedPlayers.has(String(player.id)) ? ' is-fx-pulse' : ''
            }`}
            onClick={() => setExpandedPlayer(player)}
            title="查看该玩家筹码与折扣"
          >
            <span className="splendor-mobile-player-icon" aria-hidden="true">
              ◆
            </span>
            <strong>
              <span className="splendor-player-name-main">
                <span className="splendor-player-name-text">
                  {name(player.id)}
                  {String(player.id) === String(playerID) ? '·你' : ''}<VoiceSpeakerBadge id={player.id} />
                </span>
                {!!G.timeoutCounts?.[player.id] && (
                  <em
                    className="splendor-player-timeout-poop"
                    aria-label={`超时 ${G.timeoutCounts[player.id]} 次`}
                    title={`超时 ${G.timeoutCounts[player.id]} 次`}
                  >
                    {'💩'.repeat(Math.min(5, G.timeoutCounts[player.id]))}
                  </em>
                )}
              </span>
              {!ctx.gameover && G.actionDeadlines?.[player.id] && (
                <MobileClock
                  clock={{
                    endsAt: G.actionDeadlines[player.id],
                    label: '操作',
                  }}
                  actionSeconds={G.actionSeconds}
                  pausedAt={pause?.status === 'paused' ? pause.pausedAt : null}
                  compact
                />
              )}
            </strong>
            <span>
              {player.points}分 · {player.cards.length}卡
              {player.nobles?.length > 0 && (
                <i
                  className="splendor-player-noble-count"
                  title={`已接待 ${player.nobles.length} 位贵族`}
                >
                  {' '}
                  · 👑{player.nobles.length}
                </i>
              )}
              {G.afkPlayers?.includes(player.id) && ' · 已跳过'}
            </span>
            {player.nobles?.length > 0 && (
              <span
                className="splendor-player-nobles-strip"
                aria-label={`已获得 ${player.nobles.length} 张贵族牌`}
              >
                {player.nobles.map((noble) => (
                  <i
                    key={noble.id}
                    className={`splendor-card-portrait splendor-player-noble-badge${skin.nobleImage(noble) ? ' has-original-art' : ''}`}
                    style={originalImageStyle(skin.nobleImage(noble)?.image) ?? noblePortrait(noble)}
                    title={`贵族 ${noble.points}分`}
                  />
                ))}
              </span>
            )}
            <span className="splendor-player-chip-strip" aria-label="筹码">
              {splendorColorOrder.map((color) => (
                <i
                  key={color}
                  className={`is-${color}`}
                  title={colorName[color]}
                >
                  {' '}
                  {player.tokens[color] ?? 0}
                </i>
              ))}
            </span>
            <span className="splendor-player-bonus-row" aria-label="永久折扣">
              {splendorDiscountOrder.map((color) => (
                <i
                  key={color}
                  data-fx-bonus={`${player.id}-${color}`}
                  className={`splendor-player-mini-bonus is-${color}`}
                  title={colorName[color]}
                >
                  {' '}
                  {player.bonuses[color] ?? 0}
                </i>
              ))}
              {String(player.id) !== String(playerID) ? (
                <i
                  data-fx-reserve={player.id}
                  className="splendor-player-mini-bonus is-reserve-slot"
                  title={`预留牌 ${player.reservedCount ?? 0}/3`}
                  aria-label={`预留 ${player.reservedCount ?? 0}/3`}
                >
                  {player.reservedCount ?? 0}/3
                </i>
              ) : (
                <i
                  className="splendor-player-mini-bonus is-placeholder"
                  aria-hidden="true"
                />
              )}
            </span>
          </button>
        ))}
      </div>

      <PurchaseNotice
        purchase={previousPurchase}
        actionLog={G.actionLog ?? []}
        name={name}
      />

      {(() => {
        const nobleProgressList = G.nobles.map((noble) => ({
          noble,
          progress: nobleProgressFor(me, noble),
        }));
        const wantedNobleColors = new Set(
          nobleProgressList
            .filter(
              ({ progress }) =>
                progress.totalMissing > 0 && progress.totalMissing <= 2,
            )
            .flatMap(({ progress }) => Object.keys(progress.missing)),
        );
        return (
          <>
            <div
              className="splendor-mobile-tableau"
              style={{ '--noble-slots': players.length + 1 }}
            >
              <CardMotion
                game={G}
                playerID={playerID}
                name={name}
                colorNames={mobileColorName}
                tableRef={tableRef}
                CardFace={MobileMarketCard}
                key={skin.id}
              />
              <section className="splendor-mobile-supply" aria-label="宝石供应">
                <MobileTokens
                  tokens={G.tokens}
                  selectable
                  fxBank
                  chosen={chosen}
                  canAdd={canAdd}
                  onSelect={(color) => {
                    setSelected(null);
                    addGem(color);
                  }}
                  onBlockedSelect={(color) => {
                    setSelected(null);
                    addGem(color);
                  }}
                  order={splendorColorOrder}
                />
              </section>

              <section className="splendor-mobile-market" aria-label="发展卡市场">
                {G.tiers
                  .map((cards, tierIndex) => ({ cards, tierIndex }))
                  .reverse()
                  .map(({ cards, tierIndex }) => (
                    <div className="splendor-mobile-market-row" key={tierIndex}>
                      <button
                        type="button"
                        className={`splendor-mobile-tier-label is-level-${tierIndex + 1}${G.decks[tierIndex].count ? '' : ' is-empty'}`}
                        data-fx-deck={tierIndex + 1}
                        data-remaining={G.decks[tierIndex].count}
                        style={{ '--deck-count': G.decks[tierIndex].count }}
                        disabled={!canReserve || !G.decks[tierIndex].count}
                        onClick={() => moves.reserveCard(tierIndex + 1, -1)}
                        aria-label={`预留${tierIndex + 1}级牌堆顶牌，剩余${G.decks[tierIndex].count}张`}
                        title="点击牌背预留一张发展卡"
                      >
                        <span className="splendor-mobile-tier-sprite" aria-hidden="true" />
                      </button>
                      {cards.map((card, cardIndex) =>
                        card ? (
                          <MobileMarketCard
                            key={card.id}
                            card={card}
                            affordable={affordableMarketCards.has(card.id)}
                            payment={affordableMarketCards.get(card.id)}
                            helpsNoble={wantedNobleColors.has(card.color)}
                            selected={selected?.card.id === card.id}
                            onSelect={() =>
                              setSelected({
                                card,
                                source: 'market',
                                tier: tierIndex + 1,
                                index: cardIndex,
                              })
                            }
                          />
                        ) : (
                          <div
                            key={`empty-${tierIndex}-${cardIndex}`}
                            className={`splendor-mobile-market-empty is-level-${tierIndex + 1}`}
                            aria-label="该位置卡牌已售罄"
                          >
                            已售罄
                          </div>
                        ),
                      )}
                    </div>
                  ))}
              </section>

              <section className="splendor-mobile-nobles" aria-label="贵族">
                <div className="splendor-mobile-noble-grid">
                  {nobleProgressList.map(({ noble, progress }, index) => (
                    <MobileNoble
                      key={noble.id}
                      noble={noble}
                      progress={progress}
                      canClaim={showNoble && nobles.includes(noble)}
                      onClaim={() => moves.claimNoble(index)}
                    />
                  ))}
                </div>
              </section>
            </div>
          </>
        );
      })()}

      <section
        className={`splendor-mobile-action-panel ${showReturn || showNoble ? 'is-pending' : ''}`}
      >
        <div className="splendor-mobile-action-main">
          {showReturn ? (
            <>
              <div className="splendor-mobile-action-heading">
                归还 {excess} 枚 · 已选 {returned.length}/{excess}
              </div>
              <MobileTokens
                tokens={me.tokens}
                selectable
                chosen={returned}
                order={splendorColorOrder}
                canAdd={(color) =>
                  returned.length < excess &&
                  returned.filter((item) => item === color).length <
                    me.tokens[color]
                }
                onSelect={(color) => setReturned([...returned, color])}
              />
              {returned.length > 0 && (
                <div className="splendor-return-chosen-row">
                  {splendorColorOrder
                    .filter((color) => returned.includes(color))
                    .map((color) => {
                      const count = returned.filter((c) => c === color).length;
                      return (
                        <button
                          key={color}
                          type="button"
                          className={`splendor-mobile-cost-token is-${color} is-removable`}
                          onClick={() => {
                            const idx = returned.indexOf(color);
                            if (idx >= 0) {
                              const next = [...returned];
                              next.splice(idx, 1);
                              setReturned(next);
                            }
                          }}
                          title={`取消归还 1 枚${colorName[color]}`}
                          aria-label={`取消归还 1 枚${colorName[color]}`}
                        >
                          <strong className="splendor-cost-num">{count}</strong>
                          <span
                            className="splendor-chip-remove"
                            aria-hidden="true"
                          >
                            ×
                          </span>
                        </button>
                      );
                    })}
                </div>
              )}
              <div className="splendor-mobile-actions">
                <button
                  type="button"
                  disabled={returned.length !== excess}
                  onClick={() => moves.returnGems(returned)}
                >
                  确认归还
                </button>
                <button
                  type="button"
                  disabled={!returned.length}
                  onClick={() => setReturned([])}
                >
                  清空
                </button>
              </div>
            </>
          ) : selected || chosen.length ? (
            <>
              {selected && skin.cardImage(selected.card) && (
                <div className="splendor-selected-card-detail">
                  <img src={skin.cardImage(selected.card)} alt="" />
                  <span>
                    <strong>
                      {selected.card.tier}级 ·{' '}
                      {cardPointsText(selected.card, '分 · ')}
                      {colorName[selected.card.color]}折扣
                    </strong>
                    <MobileCost requirements={selected.card.requirements} />
                  </span>
                </div>
              )}
              <div
                className={`splendor-mobile-confirm-row${selected ? ' is-card-action' : ''}`}
              >
                {selected && isSelectedMarket && (
                  <button
                    type="button"
                    className="is-reserve"
                    disabled={!canReserve}
                    onClick={() => {
                      moves.reserveCard(selected.tier, selected.index);
                      setSelected(null);
                    }}
                  >
                    预留
                  </button>
                )}
                <button
                  type="button"
                  className="is-cancel"
                  onClick={() => {
                    setChosen([]);
                    setSelected(null);
                  }}
                >
                  取消
                </button>
                <span
                  className="splendor-mobile-confirm-chips"
                  aria-label="本次选择"
                >
                  {selected ? (
                    selectedPayment ? (
                      <MobileCost requirements={selectedPayment} />
                    ) : selectedShortfall ? (
                      <span
                        className="splendor-mobile-confirm-shortfall"
                        aria-label="距离购买还差的筹码"
                      >
                        <small>还差</small>
                        <MobileCost requirements={selectedShortfall.missing} />
                        {selectedShortfall.gold > 0 && (
                          <small className="is-gold-offset">
                            (金可抵{selectedShortfall.gold})
                          </small>
                        )}
                      </span>
                    ) : (
                      <span className="splendor-mobile-confirm-hint">
                        筹码不足
                      </span>
                    )
                  ) : (
                    <span className="splendor-mobile-chosen-list">
                      {COLORS.filter((color) => chosen.includes(color)).map(
                        (color) => {
                          const count = chosen.filter(
                            (item) => item === color,
                          ).length;
                          return (
                            <button
                              key={color}
                              type="button"
                              className={`splendor-mobile-cost-token is-${color} is-removable`}
                              onClick={() => removeGem(color)}
                              title={`点击移除 1 枚${colorName[color]}`}
                              aria-label={`移除 1 枚${colorName[color]}`}
                            >
                              <strong className="splendor-cost-num">
                                {count}
                              </strong>
                              <span
                                className="splendor-chip-remove"
                                aria-hidden="true"
                              >
                                ×
                              </span>
                            </button>
                          );
                        },
                      )}
                      {chosen.length > 0 && tokenTotal + chosen.length > 10 && (
                        <small className="splendor-overflow-warn">
                          拿后 {tokenTotal + chosen.length}/10 · 需弃{' '}
                          {tokenTotal + chosen.length - 10} 枚
                        </small>
                      )}
                    </span>
                  )}
                </span>
                {selected ? (
                  <button
                    type="button"
                    className="is-confirm"
                    disabled={!canChooseAction || !selectedPayment}
                    onClick={() => {
                      moves.buyCard(
                        selected.source,
                        selected.tier,
                        selected.index,
                      );
                      setSelected(null);
                    }}
                  >
                    购买
                  </button>
                ) : (
                  <button
                    type="button"
                    className="is-confirm"
                    disabled={!canChooseAction || !takeValid}
                    onClick={() => {
                      moves.takeGems(chosen);
                      setChosen([]);
                    }}
                  >
                    确定
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="splendor-mobile-empty-action">
              {affordableMarketCards.size > 0 ||
              affordableReservedCards.size > 0
                ? '亮框牌可买 · 点牌查看操作'
                : '点击市场牌或预留牌查看操作'}
              {canPass && (
                <button
                  type="button"
                  className="is-secondary"
                  onClick={() => moves.passTurn()}
                >
                  结束回合
                </button>
              )}
            </div>
          )}
        </div>
        <span className="splendor-mobile-turn-clock splendor-action-clock">
          <MobileClock
            clock={statusClock}
            actionSeconds={G.actionSeconds}
            pausedAt={pause?.status === 'paused' ? pause.pausedAt : null}
          />
        </span>
      </section>

      <section className="splendor-mobile-self" aria-label="我的资源">
        <div className="splendor-mobile-self-heading">
          <span className="splendor-self-title-group">
            <button
              type="button"
              className={`splendor-self-player${
                String(playerID) === String(ctx.currentPlayer) ? ' is-current' : ''
              }${pulsedPlayers.has(String(playerID)) ? ' is-fx-pulse' : ''}`}
              data-fx-player={playerID}
              onClick={() => setExpandedPlayer(me)}
              aria-label={`查看我的资源，${me.points}分${
                me.nobles?.length ? `，${me.nobles.length}位贵族` : ''
              }${
                G.timeoutCounts?.[playerID]
                  ? `，超时${G.timeoutCounts[playerID]}次`
                  : ''
              }${G.afkPlayers?.includes(String(playerID)) ? '，已跳过' : ''}`}
            >
              <span className="splendor-self-player-name">
                {name(playerID)}·你<VoiceSpeakerBadge id={playerID} />
              </span>
              <strong>{me.points}分</strong>
              {!!me.nobles?.length && <span>👑{me.nobles.length}</span>}
              {!!G.timeoutCounts?.[playerID] && (
                <span title={`超时 ${G.timeoutCounts[playerID]} 次`}>
                  💩{G.timeoutCounts[playerID]}
                </span>
              )}
              {G.afkPlayers?.includes(String(playerID)) && <span>已跳过</span>}
            </button>
            <strong className="splendor-self-title">我的资源</strong>
            <em
              className={`splendor-self-token-pill${tokenTotal > 10 ? ' is-over' : tokenTotal >= 8 ? ' is-near' : ''}`}
              title="手中筹码上限为 10 枚，超过需归还"
            >
              筹码 {tokenTotal}/10
            </em>
            <em
              className="splendor-self-card-pill"
              title={`已购发展卡 ${me.cards.length} 张`}
            >
              {me.cards.length} 卡
            </em>
          </span>
          <span>预留 {me.reserved.length}/3</span>
        </div>
        <MobileTokens
          tokens={me.tokens}
          selectable={false}
          chosen={[]}
          order={splendorColorOrder}
        />
        <div className="splendor-mobile-bonus-row" aria-label="永久折扣">
          {splendorDiscountOrder.map((color) => (
            <span
              key={color}
              data-fx-bonus={`${playerID}-${color}`}
              className={`splendor-mobile-mini-bonus is-${color}`}
              title={`${colorName[color]}折扣 ${me.bonuses[color]}`}
              aria-label={`${colorName[color]}折扣 ${me.bonuses[color]}`}
            >
              <strong>{me.bonuses[color]}</strong>
            </span>
          ))}
        </div>
        <div
          data-fx-reserve={playerID}
          className="splendor-mobile-reserved-row"
          aria-label="预留牌"
        >
          {[0, 1, 2].map((index) => {
            const card = me.reserved[index];
            const reservedPayment = card
              ? affordableReservedCards.get(card.id)
              : null;
            const reservedPayCount = paymentTotal(reservedPayment);
            return card ? (
              <button
                type="button"
                {...cardFaceProps(
                  skin,
                  card,
                  `splendor-mobile-reserved${reservedPayment ? ' is-affordable' : ''}${selected?.card.id === card.id ? ' is-selected' : ''}`,
                )}
                key={card.id}
                onClick={() =>
                  setSelected({ card, source: 'reserved', tier: 0, index })
                }
                aria-label={`预留牌 ${card.points}分，${colorName[card.color]}折扣${reservedPayment ? `，当前资源可购买，实付 ${reservedPayCount} 枚` : ''}`}
              >
                <span
                  className="splendor-card-portrait splendor-mobile-reserved-art"
                  aria-hidden="true"
                />
                <span className="splendor-mobile-reserved-head">
                  <b>{cardPointsText(card)}</b>
                  {reservedPayment && (
                    <em className="splendor-reserved-buy-tag">
                      {reservedPayCount === 0
                        ? '免费'
                        : `付${reservedPayCount}`}
                    </em>
                  )}
                  <span
                    className={`splendor-mobile-bonus is-${card.color}`}
                    title={`${colorName[card.color]}折扣`}
                    aria-hidden="true"
                  />
                </span>
                <MobileCost requirements={card.requirements} />
                {reservedPayment && reservedPayCount > 0 && (
                  <span
                    className="splendor-payment-popover"
                    title="当前资源实际支付"
                    aria-hidden="true"
                  >
                    <small>实付</small>
                    <MobileCost requirements={reservedPayment} />
                  </span>
                )}
              </button>
            ) : (
              <span
                className="splendor-mobile-reserved is-empty"
                key={`empty-${index}`}
                aria-label={`${index + 1}号预留位空闲`}
              >
                <i aria-hidden="true">＋</i>
                <small>{index + 1}号预留位</small>
              </span>
            );
          })}
        </div>
        <div className="splendor-mobile-settings-bar" aria-label="桌面设置">
          <SkinSelector />
          <button
            type="button"
            className={`splendor-sound-toggle${soundEnabled ? ' is-on' : ' is-off'}`}
            onClick={onToggleSound}
            title={soundEnabled ? '点击静音提示音' : '点击开启提示音'}
            aria-label={soundEnabled ? '静音提示音' : '开启提示音'}
          >
            {soundEnabled ? '🔊' : '🔇'}
          </button>
          <label className="splendor-voice-choice">
            <span>回合音</span>
            <select
              className="splendor-voice-select"
              value={turnVoice}
              onChange={(e) => onChangeTurnVoice?.(e.target.value)}
              title="选择回合语音音色（切换可试听）"
              aria-label="回合语音音色"
            >
              {TURN_VOICE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {expandedPlayer && (
        <MobilePlayerDetails
          player={expandedPlayer}
          name={name}
          onClose={() => setExpandedPlayer(null)}
        />
      )}
    </div>
  );
}
