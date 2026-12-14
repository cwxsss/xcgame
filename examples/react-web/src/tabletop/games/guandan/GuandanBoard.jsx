import { FullscreenButton } from '../../shared/FullscreenButton';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  SharedRoundResultOverlay,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import {
  TurnProgressBar,
  useTurnCue,
} from '../../shared/TurnCueSupport';
import {
  guandanCounter,
  GD_TYPE_LABEL,
  canBeatGuandan,
  classifyGuandanHand,
  findStraightFlushes,
  isWildCard,
} from './guandan';
import { playAudioFile, useGameBgm } from '../../shared/gameAudio';
import { getGameAudioVolume } from '../../gameAudioMix';
import { GuandanFace } from './GuandanFace';
import { arrangeGuandan, guandanPlayOptions } from './arrange';
import { PlayActions, TurnClock } from '../doudizhu/TableActions';
import { playPokerVoice } from '../../shared/pokerAudio';
import {
  isVoiceSpeaker,
  useVoiceSpeakers,
} from '../../shared/useVoiceSpeakers';

const LEVEL_NAMES = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8',
  9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

function playGuandanSound(kind) {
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
      gain.gain.exponentialRampToValueAtTime(0.07 * mix, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
      window.setTimeout(() => ctx.close().catch(() => {}), 250);
      return;
    }
    const isBomb =
      kind === 'bomb' || kind === 'straight_flush' || kind === 'king_bomb';
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isBomb ? 'sawtooth' : 'triangle';
    const freq = isBomb ? 150 : kind === 'pass' ? 290 : kind === 'win' ? 660 : 520;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(
      isBomb ? 70 : kind === 'win' ? 880 : 380,
      now + (isBomb ? 0.24 : 0.09),
    );
    gain.gain.setValueAtTime((isBomb ? 0.09 : 0.05) * mix, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isBomb ? 0.26 : 0.1));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
    window.setTimeout(() => ctx.close().catch(() => {}), 350);
  } catch {
    // 忽略音频异常
  }
}

function GuandanPokerCard({
  card,
  levelRank,
  selected = false,
  onClick,
  onPointerDown,
  onPointerEnter,
  disabled = false,
  mini = false,
  stacked = false,
}) {
  const wild = isWildCard(card, levelRank);
  const isJoker = card.rank >= 16;
  return (
    <button
      type="button"
      data-gd-card-id={card.id}
      aria-label={isJoker ? card.label : (wild ? '逢人配 ' : '') + card.suit + card.label}
      className={`gd-card${card.red ? ' is-red' : ' is-black'}${isJoker ? ' is-joker' : ''}${wild ? ' is-wild' : ''}${selected ? ' is-selected' : ''}${mini ? ' is-mini' : ''}${stacked ? ' is-stacked' : ''}`}
      aria-pressed={mini ? undefined : selected}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
    >
      <GuandanFace card={card} wild={wild} mini={mini} />
    </button>
  );
}

// 只移动按钮行，保留原有网格占位。偏移按桌面高度保存，换回合仍沿用。
function useClockDrag(active, columns) {
  const slot = useRef(null);
  const offset = useRef(0);
  useLayoutEffect(() => {
    if (!active) return;
    const base = slot.current;
    const arena = base.closest('.gd-arena');
    const row = base.querySelector('.ddz-decisions');
    const clock = row.querySelector('.ddz-turn-clock');
    const site = arena.closest('.tt-site');
    let drag = null;
    let height, min, max, rotated, current;
    function place(y) {
      current = Math.max(min, Math.min(max, y));
      row.style.transform = `translateY(${current}px)`;
    }
    function measure() {
      // 竖握手机时桌面顺时针旋转 90°，桌面向下对应屏幕向左。
      rotated = getComputedStyle(site).transform !== 'none' &&
        new DOMMatrixReadOnly(getComputedStyle(site).transform).b > 0.9;
      const begin = r => rotated ? -r.right : r.top;
      const end = r => rotated ? -r.left : r.bottom;
      const bounds = base.getBoundingClientRect();
      height = arena.offsetHeight;
      const cards = arena.querySelectorAll('.gd-hand-dock .gd-card');
      const handTop = Math.min(...Array.from(cards, c => begin(c.getBoundingClientRect())));
      const partner = arena.querySelector('.gd-trick.is-top') || arena.querySelector('.gd-seat-box.is-top');
      min = Math.min(0, end(partner.getBoundingClientRect()) + 3 - begin(bounds));
      max = Math.max(0, Math.min(height * 0.3, handTop - end(bounds) - 6));
      place(offset.current * height);
    }
    const position = e => rotated ? -e.clientX : e.clientY;
    function start(e) {
      if (!e.isPrimary || e.button !== 0) return;
      measure();
      e.preventDefault();
      clock.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, origin: position(e), y: current };
    }
    function move(e) {
      if (drag?.id !== e.pointerId) return;
      place(drag.y + position(e) - drag.origin);
      offset.current = current / height;
    }
    function stop() { drag = null; }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(arena);
    window.addEventListener('resize', measure);
    clock.title = '按住计时器上下拖动操作栏';
    clock.addEventListener('pointerdown', start);
    clock.addEventListener('pointermove', move);
    clock.addEventListener('lostpointercapture', stop);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      clock.removeEventListener('pointerdown', start);
      clock.removeEventListener('pointermove', move);
      clock.removeEventListener('lostpointercapture', stop);
    };
  }, [active, columns]);
  return slot;
}

export function GuandanBoard({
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
  rematchBusy,
  rematchError,
}) {
  const myId = String(playerID);
  const myNum = Number(myId);
  const me = G.players[myNum];
  const voiceSpeakers = useVoiceSpeakers();
  const partnerSeat = G.players[(myNum + 2) % 4];
  const watchingPartner = G.started && !G.winners && !G.roundWinners &&
    G.finishOrder.includes(myId) && me?.hand.length === 0 && partnerSeat?.hand.length > 0;
  const visibleHand = watchingPartner ? partnerSeat.hand : me?.hand;

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [customCols, setCustomCols] = useState([]); // 「锁牌」自定义牌组
  const [sortNotice, setSortNotice] = useState('');
  const [autoArrange, setAutoArrange] = useState(false);
  useEffect(() => {
    if (!sortNotice) return;
    const timer = setTimeout(() => setSortNotice(''), 1600);
    return () => clearTimeout(timer);
  }, [sortNotice]);
  const [showCounter, setShowCounter] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now);

  const hintIdxRef = useRef(0);

  const dragModeRef = useRef(null); // 'add' | 'remove' | null
  const dragMovedRef = useRef(false);
  const prevSeqRef = useRef(G.actionSeq ?? 0);
  const prevRoundRef = useRef(G.round ?? 1);
  const lastTickRef = useRef(null);

  useGameBgm('/audio/poker/bg_gd.mp3', soundOn && G.started && !ctx.gameover);

  // 回合/新局清空选择、记牌历史与提示游标
  useEffect(() => {
    setSelectedIds(new Set());
    hintIdxRef.current = 0;
  }, [ctx.turn, G.round, G.started]);

  useEffect(() => {
    if (!G.started || prevRoundRef.current !== G.round) {
      setCustomCols([]);
      setAutoArrange(false);
      prevRoundRef.current = G.round;
    }
  }, [G.started, G.round]);

  // 播放出牌音效
  useEffect(() => {
    const seq = G.actionSeq ?? 0;
    if (seq > prevSeqRef.current) {
      if (soundOn) {
        if (G.winners) {
          const iWon = Array.isArray(G.winners) && G.winners.includes(myId);
          playAudioFile(iWon ? '/audio/poker/win.mp3' : '/audio/poker/lose.mp3', {
            volume: 0.85,
            onFallback: () => playGuandanSound('win'),
          });
        } else if (G.lastPlayKind === 'pass') {
          playPokerVoice({
            game: 'guandan',
            isPass: true,
            onFallback: () => playGuandanSound('pass'),
          });
        } else if (G.lastPlay?.type) {
          playPokerVoice({
            game: 'guandan',
            type: G.lastPlay.type,
            rank: G.lastPlay.rank,
            onFallback: () => playGuandanSound(G.lastPlayKind || 'play'),
          });
        } else {
          playAudioFile('/audio/poker/deal.ogg', {
            volume: 0.72,
            onFallback: () => playGuandanSound('play'),
          });
        }
      }
    }
    prevSeqRef.current = seq;
  }, [G.actionSeq, G.lastPlayCards, G.lastPlay, G.lastPlayKind, G.winners, soundOn, myId]);

  // 清理不在当前手牌里的自定义列
  useEffect(() => {
    const handSet = new Set((me?.hand ?? []).map((c) => c.id));
    setCustomCols((prev) =>
      prev
        .map((col) => col.filter((id) => handSet.has(id)))
        .filter((col) => col.length > 0),
    );
  }, [me?.hand]);

  useEffect(() => {
    const endDrag = () => {
      dragModeRef.current = null;
      window.setTimeout(() => {
        dragMovedRef.current = false;
      }, 60);
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  // 倒计时刷新与最后 5 秒提示音
  const endsAt = G.actionDeadlines?.[ctx.currentPlayer] ?? G.actionClock?.endsAt ?? G.botTurnEndsAt ?? null;
  useEffect(() => {
    if (!G.started || ctx.gameover || G.roundWinners || !endsAt) return undefined;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [G.started, ctx.gameover, G.roundWinners, endsAt]);

  const isMyTurn =
    G.started &&
    !ctx.gameover &&
    !G.roundWinners &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId;

  const { progress: turnProgress } = useTurnCue({
    active: isMyTurn,
    endsAt: G.started && !ctx.gameover && !G.roundWinners ? endsAt : null,
    actionSeconds: G.actionSeconds ?? 30,
    now,
  });

  useEffect(() => {
    if (!soundOn || !isMyTurn || !endsAt) {
      lastTickRef.current = null;
      return undefined;
    }
    const check = () => {
      const rem = endsAt - Date.now();
      if (rem <= 0) {
        lastTickRef.current = null;
        return;
      }
      const sec = Math.ceil(rem / 1000);
      if (sec >= 1 && sec <= 5 && lastTickRef.current !== sec) {
        lastTickRef.current = sec;
        playGuandanSound(sec === 1 ? 'tickFinal' : 'tick');
      }
    };
    check();
    const id = window.setInterval(check, 200);
    return () => window.clearInterval(id);
  }, [soundOn, isMyTurn, endsAt]);

  // 双副牌记牌器统计
  const counterCounts = useMemo(
    () => guandanCounter(G.levelRank, visibleHand ?? [], G.playedRanks, G.playedWilds),
    [G.levelRank, visibleHand, G.playedRanks, G.playedWilds],
  );

  const available = useMemo(() => {
    const locked = new Set(customCols.flat());
    return (me?.hand ?? []).filter(c => !locked.has(c.id));
  }, [me?.hand, customCols]);
  const autoCols = useMemo(
    () => autoArrange ? arrangeGuandan(available, G.levelRank) : [],
    [autoArrange, available, G.levelRank],
  );
  const lockedCols = useMemo(() => [...autoCols, ...customCols], [autoCols, customCols]);
  const activePrevPlay = G.lastPlayer === myId ? null : G.lastPlay;
  const options = useMemo(
    () => isMyTurn ? guandanPlayOptions(me.hand, activePrevPlay, G.levelRank, lockedCols) : null,
    [isMyTurn, me?.hand, activePrevPlay, G.levelRank, lockedCols],
  );
  const flushes = useMemo(() => {
    const free = available;
    const choices = new Map(['♠', '♥', '♣', '♦'].map((suit) => [suit, []]));
    for (const ids of findStraightFlushes(free, G.levelRank)) {
      // 逢人配可以补其他花色，以自然牌确定同花顺花色。
      const natural = free.find((c) => ids.includes(c.id) && !isWildCard(c, G.levelRank));
      choices.get(natural.suit).push(ids);
    }
    return choices;
  }, [available, G.levelRank]);

  // 纵向叠牌分组：先排自定义「锁牌」，其余按点数（大小王 -> 级牌 -> A..2）归列
  const stackedColumns = useMemo(() => {
    const hand = visibleHand ?? [];
    const cardById = new Map(hand.map((c) => [c.id, c]));
    const usedIds = new Set();
    const cols = [];

    for (const colIds of watchingPartner ? [] : lockedCols) {
      const cards = colIds.map((id) => cardById.get(id)).filter(Boolean);
      if (cards.length > 0) {
        cols.push({ key: `custom-${colIds[0]}`, cards, isCustom: true });
        cards.forEach((c) => usedIds.add(c.id));
      }
    }

    const groups = new Map();
    for (const c of hand) {
      if (usedIds.has(c.id)) continue;
      const gKey = c.rank >= 16 ? c.rank : c.rank === G.levelRank ? 15 : c.rank;
      if (!groups.has(gKey)) groups.set(gKey, []);
      groups.get(gKey).push(c);
    }
    const keysDesc = [...groups.keys()].sort((a, b) => b - a);
    for (const k of keysDesc) {
      cols.push({ key: `rank-${k}`, cards: groups.get(k), isCustom: false });
    }
    // 过高的牌组分成相邻列，每一张都留出选牌区域。
    return cols.flatMap((col) => {
      const size = col.cards.length <= 6 ? 6 : 4;
      const play = col.cards.length >= 4 && col.cards.length <= 10
        ? classifyGuandanHand(col.cards, G.levelRank) : null;
      const label = play?.type === 'bomb' ? col.cards.length + '炸'
        : play?.type === 'king_bomb' ? '王炸'
        : play ? GD_TYPE_LABEL[play.type] : '';
      return Array.from(
      { length: Math.ceil(col.cards.length / size) },
      (_, i) => ({
        ...col, key: col.key + '-' + i, group: col.cards,
        label, cards: col.cards.slice(i * size, (i + 1) * size),
      }),
    );
    });
  }, [visibleHand, watchingPartner, lockedCols, G.levelRank]);

  const actionSlot = useClockDrag(isMyTurn, stackedColumns);

  if (!G.started) {
    return (
      <SharedGameLobby
        title="掼蛋"
        subtitle="4 人 2v2 对家配合 · 1&3红队 vs 2&4蓝队"
        symbol="🂡"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
        seatLabel={(idx) =>
          `${idx + 1}号 · ${idx % 2 === 0 ? '红队' : '蓝队'}`
        }
      >
        <div className="xq-lobby-time-box">
          <div className="xq-lobby-time-row">
            <span>出牌限时</span>
            <div className="xq-time-pills">
              {[15, 30, 60, 90, 0].map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  className={
                    (G.actionSeconds ?? 30) === seconds ? 'is-active' : ''
                  }
                  disabled={myId !== '0' || !isConnected}
                  onClick={() => moves.setActionSeconds?.(seconds)}
                >
                  {seconds ? `${seconds} 秒` : '不限时'}
                </button>
              ))}
            </div>
          </div>
          <div className="xq-lobby-time-row">
            <span>赛制选择</span>
            <div className="xq-time-pills">
              <button
                type="button"
                className={G.mode === 'quick' ? 'is-active' : ''}
                disabled={myId !== '0' || !isConnected}
                onClick={() => moves.setMode?.('quick')}
              >
                单局快打
              </button>
              <button
                type="button"
                className={G.mode === 'upgrade' ? 'is-active' : ''}
                disabled={myId !== '0' || !isConnected}
                onClick={() => moves.setMode?.('upgrade')}
              >
                传统升级（打过A）
              </button>
            </div>
          </div>
        </div>
      </SharedGameLobby>
    );
  }

  const selectedCards = me.hand.filter((c) => selectedIds.has(c.id));
  const canPlaySelected =
    isMyTurn && canBeatGuandan(selectedCards, activePrevPlay, G.levelRank);
  const canPass = isMyTurn && Boolean(activePrevPlay);
  const secLeft =
    endsAt != null && !ctx.gameover && !G.roundWinners
      ? Math.min(G.actionSeconds ?? 30, Math.max(0, Math.ceil((endsAt - now) / 1000)))
      : null;

  const leftSeat = G.players[(myNum + 3) % 4];
  const rightSeat = G.players[(myNum + 1) % 4];

  function toggleCard(id) {
    if (dragMovedRef.current) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function startSwipeSelect(e, id) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const willSelect = !selectedIds.has(id);
    dragModeRef.current = willSelect ? 'add' : 'remove';
    dragMovedRef.current = false;
  }

  function enterSwipeSelect(id) {
    const mode = dragModeRef.current;
    if (!mode) return;
    dragMovedRef.current = true;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (mode === 'add') next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function handleTouchMoveDock(e) {
    if (!dragModeRef.current || e.touches.length === 0) return;
    const touch = e.touches[0];
    const el = document.elementFromPoint(touch.clientX, touch.clientY);
    const btn = el?.closest?.('[data-gd-card-id]');
    if (btn) {
      const id = Number(btn.dataset.gdCardId);
      if (id) enterSwipeSelect(id);
    }
  }

  function handleHint() {
    const all = options.hints;
    if (all.length > 0) {
      const chosen = all[hintIdxRef.current % all.length];
      hintIdxRef.current += 1;
      setSelectedIds(new Set(chosen));
    }
  }

  function chooseFlush(choices) {
    const current = choices.findIndex((ids) =>
      ids.length === selectedIds.size && ids.every((id) => selectedIds.has(id)),
    );
    const next = current + 1;
    setSelectedIds(new Set(choices.length === 1 && next === 1 ? [] : choices[next % choices.length]));
  }

  function arrangeHand() {
    const groups = autoArrange ? autoCols : arrangeGuandan(available, G.levelRank);
    setAutoArrange(true);
    setSelectedIds(new Set());
    setSortNotice(groups.length ? '已锁定 ' + groups.length + ' 组牌' : '暂无可自动锁定的组合');
  }

  function handleMakeCustomCol() {
    if (selectedIds.size === 0) return;
    const selList = me.hand.filter((c) => selectedIds.has(c.id)).map((c) => c.id);
    const selSet = new Set(selList);
    setCustomCols((prev) => [
      selList,
      ...prev.map((col) => col.filter((id) => !selSet.has(id))).filter((c) => c.length > 0),
    ]);
    setSelectedIds(new Set());
  }

  function handleUndoCustomCols() {
    if (autoArrange) {
      setAutoArrange(false);
      setSortNotice('已恢复手动分组');
    } else {
      setCustomCols(prev => prev.slice(1));
    }
    setSelectedIds(new Set());
  }

  function handleRemoveCustomCol(colIds) {
    // 手动拆组后保留其他列，防止自动理牌立即重新锁回。
    const removed = new Set(colIds);
    setCustomCols(lockedCols.filter(ids => !ids.some(id => removed.has(id))));
    setAutoArrange(false);
  }

  function renderPlay(p, side) {
    if (String(ctx.currentPlayer) === p.id && !ctx.gameover && !G.roundWinners) {
      return side !== 'self' && secLeft != null ? (
        <div className={`gd-trick gd-active-clock is-${side}`}>
          <TurnClock seconds={secLeft} />
        </div>
      ) : null;
    }
    if (!G.lastPlay) return null;
    const leading = G.lastPlayer === p.id;
    const cards = leading ? G.lastPlayCards : G.tablePlays?.[p.id];
    if (!cards) return null;
    return (
      <div className={`gd-trick is-${side}${leading ? ' is-leading' : ''}`}
           aria-label={playerNameFromMatch(matchData, p.id) + '出牌'}>
        {cards.length ? (
          <div className="gd-played-cards" style={{ '--gaps': Math.max(1, cards.length - 1) }}>
            {cards.map((card) => (
              <GuandanPokerCard key={card.id} card={card} levelRank={G.levelRank} mini disabled />
            ))}
          </div>
        ) : <b className="gd-pass">不出</b>}
      </div>
    );
  }

  function renderSeatBadge(p, posLabel) {
    const isTurn =
      !ctx.gameover && !G.roundWinners && String(ctx.currentPlayer) === p.id;
    const finishRank = G.finishOrder.indexOf(p.id);
    return (
      <div
        className={`gd-seat-box is-${posLabel}${isTurn ? ' is-current' : ''}${p.team === me.team ? ' is-ally' : ''}${isVoiceSpeaker(voiceSpeakers, p.id) ? ' is-voice-speaking' : ''}`}
      >
        <span className={`gd-crest is-${p.team}`} aria-hidden="true">{['♥','♠','♦','♣'][Number(p.id)]}</span>
        <div className="gd-seat-head">
          <span className={`gd-team-dot is-${p.team}`} />
          <strong>
            {playerNameFromMatch(matchData, p.id)}
            {p.team === me.team ? ' (友)' : ''}
          </strong>
        </div>
        <div className="gd-seat-sub">
          <span className="gd-count-chip">
            {finishRank >= 0 ? `第${finishRank + 1}游` : `余 ${p.handCount}`}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`mg-board-wrap gd-arena${isMyTurn ? ' is-my-turn' : ''}`}>
      <div className="gd-top-bar">
        <div className="gd-level-pills">
          <span className="gd-round-badge">
            本局打 <b>{LEVEL_NAMES[G.levelRank]}</b>
          </span>
          <span className="gd-round-num">第 {G.round} 局</span>
          <span className="mg-pill is-red">红 {LEVEL_NAMES[G.levels?.red ?? 2]}</span>
          <span className="mg-pill is-blue">蓝 {LEVEL_NAMES[G.levels?.blue ?? 2]}</span>
        </div>
        <div className="gd-table-notice" role="status" title={G.lastAction}>
          {sortNotice || (G.lastPlay ? GD_TYPE_LABEL[G.lastPlay.type] : '红心' + LEVEL_NAMES[G.levelRank] + '为逢人配')}
          {!sortNotice && isMyTurn && (G.lastPlay ? ' · 请跟牌' : ' · 请领出')}
        </div>
        <div className="gd-top-actions">
          <button
            type="button"
            className={`gd-mini-btn${showCounter ? ' is-active' : ''}`}
            onClick={() => setShowCounter((v) => !v)}
          >
            🃏 记牌器
          </button>
          <button
            type="button"
            className="gd-mini-btn"
            onClick={() => setSoundOn((v) => !v)}
            title={soundOn ? '静音' : '开启音效'}
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
          <FullscreenButton />
        </div>
      </div>

      {showCounter && (
        <div className="gd-counter-strip" aria-label="双副牌记牌器">
          {counterCounts.map((item) => {
            const left = item.left;
            return (
              <div
                key={item.rank}
                title={item.rank === 'wild' ? '逢人配' : item.label}
                className={`gd-counter-cell${left === 0 ? ' is-zero' : ''}${item.rank === G.levelRank ? ' is-level' : ''}`}
              >
                <span>{item.label}</span>
                <b>{left}</b>
              </div>
            );
          })}
        </div>
      )}

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
        onRematch={onRematch}
        rematchBusy={rematchBusy}
        rematchError={rematchError}
        summaryText={G.lastAction}
        resultRows={G.finishOrder.map((id, index) => {
          const team = G.players[Number(id)].team;
          return {
            id,
            name: playerNameFromMatch(matchData, id),
            detail: `第 ${index + 1} 游 · ${team === 'red' ? '红队' : '蓝队'} · 打 ${LEVEL_NAMES[G.levels[team]]}`,
          };
        })}
      />

      {G.roundWinners && !ctx.gameover && (
        <SharedRoundResultOverlay
          title="本局结算完成"
          summary={G.lastAction}
          rows={G.finishOrder.map((id, index) => ({
            id,
            name: playerNameFromMatch(matchData, id),
            detail: `第 ${index + 1} 游 · ${G.players[Number(id)]?.team === 'red' ? '红队' : '蓝队'}`,
          }))}
          onContinue={myId === '0' ? () => moves.nextRound() : null}
        />
      )}

      <section className="gd-felt-table">
        {renderSeatBadge(partnerSeat, 'top')}
        {renderSeatBadge(leftSeat, 'left')}
        {renderSeatBadge(rightSeat, 'right')}
        {renderPlay(partnerSeat, 'top')}
        {renderPlay(leftSeat, 'left')}
        {renderPlay(rightSeat, 'right')}
      </section>

      <div className="gd-action-capsule" ref={actionSlot}>
        {isMyTurn ? (
          <PlayActions
            seconds={secLeft}
            canPass={canPass}
            passOnly={options.passOnly && !canPlaySelected}
            canPlay={canPlaySelected}
            onPass={() => moves.passTurn()}
            onHint={options.hints.length ? handleHint : null}
            onPlay={() => {
              moves.playCards([...selectedIds]);
              setSelectedIds(new Set());
            }}
          />
        ) : G.lastPlay && G.tablePlays?.[myId] ? (
          renderPlay(me, 'self')
        ) : (
          <span className="gd-wait-hint">
            {G.roundWinners || G.winners
              ? '本局结束'
              : playerNameFromMatch(matchData, ctx.currentPlayer) + ' 出牌中'}
          </span>
        )}
      </div>

      <section
        className="gd-hand-dock"
        aria-label={watchingPartner ? '对家手牌' : '我的手牌'}
        data-watching={watchingPartner}
        onTouchMove={handleTouchMoveDock}
      >
        <div className="gd-hand-toolbar">
          {watchingPartner ? (
            <strong className="gd-partner-label">
              对家手牌 · {playerNameFromMatch(matchData, partnerSeat.id)} · 余{' '}
              {visibleHand.length} 张
            </strong>
          ) : (
            <>
              <span className="gd-my-tag">
                <span className={`gd-team-dot is-${me.team}`} />
                <b>我（余 {me.hand.length} 张）</b>
              </span>
              <div className="gd-sort-tools">
                <div className="gd-flushes" role="group" aria-label="同花顺">
                  <span>同花顺</span>
                  {Array.from(flushes, ([suit, choices], i) => {
                    const label =
                      ['黑桃', '红心', '梅花', '方块'][i] + '同花顺';
                    const picked = choices.some(
                      (ids) =>
                        ids.length === selectedIds.size &&
                        ids.every((id) => selectedIds.has(id)),
                    );
                    return (
                      <button
                        key={suit}
                        type="button"
                        disabled={!choices.length}
                        aria-label={label}
                        aria-pressed={picked}
                        title={label + ' · ' + choices.length + ' 组'}
                        onClick={() => chooseFlush(choices)}
                      >
                        {suit}
                      </button>
                    );
                  })}
                </div>
                {selectedIds.size || (!autoArrange && !customCols.length) ? (
                  <button
                    type="button"
                    disabled={!selectedIds.size}
                    onClick={handleMakeCustomCol}
                    className="gd-lock"
                    title="锁定所选牌组"
                  >
                    锁牌
                  </button>
                ) : (
                  <button
                    type="button"
                    className="gd-lock"
                    onClick={handleUndoCustomCols}
                    title="恢复自动理牌前的分组或撤销最近一次锁牌"
                  >
                    恢复
                  </button>
                )}
                <button
                  type="button"
                  className="gd-arrange"
                  aria-pressed={autoArrange}
                  onClick={arrangeHand}
                >
                  一键理牌
                </button>
              </div>
            </>
          )}
        </div>

        <div
          className="gd-stacked-hand"
          style={{ '--cols': Math.max(1, stackedColumns.length) }}
        >
          {stackedColumns.map((col) => (
            <div
              key={col.key}
              style={{ '--depth': Math.max(1, col.cards.length - 1) }}
              className={`gd-stack-col${col.isCustom ? ' is-custom-col' : ''}`}
            >
              {col.isCustom && (
                <button
                  type="button"
                  className="gd-col-undo"
                  onClick={() =>
                    handleRemoveCustomCol(col.group.map((c) => c.id))
                  }
                  title="单独撤销此列理牌"
                  aria-label="单独撤销此列理牌"
                >
                  ×
                </button>
              )}
              {col.label && col.cards[0] === col.group[0] && (
                <span className="gd-col-count">{col.label}</span>
              )}
              <div className="gd-stack-col-cards">
                {col.cards.map((c) => (
                  <GuandanPokerCard
                    key={c.id}
                    card={c}
                    levelRank={G.levelRank}
                    disabled={watchingPartner}
                    selected={!watchingPartner && selectedIds.has(c.id)}
                    stacked
                    onPointerDown={
                      watchingPartner
                        ? undefined
                        : (e) => startSwipeSelect(e, c.id)
                    }
                    onPointerEnter={() => enterSwipeSelect(c.id)}
                    onClick={() => toggleCard(c.id)}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
      <TurnProgressBar progress={turnProgress} />
    </div>
  );
}
