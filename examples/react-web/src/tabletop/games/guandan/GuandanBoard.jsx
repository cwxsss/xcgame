import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import {
  TurnCueToast,
  TurnProgressBar,
  useTurnCue,
} from '../../shared/TurnCueSupport';
import {
  GD_COUNTER_RANKS,
  GD_TYPE_LABEL,
  canBeatGuandan,
  classifyGuandanHand,
  findAllGuandanHints,
  findStraightFlushes,
  isWildCard,
} from './guandan';
import { playAudioFile, useGameBgm } from '../../shared/gameAudio';
import { playPokerVoice } from '../../shared/pokerAudio';

const LEVEL_NAMES = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8',
  9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

function playGuandanSound(kind) {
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
      gain.gain.exponentialRampToValueAtTime(0.07, now + 0.01);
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
    gain.gain.setValueAtTime(isBomb ? 0.09 : 0.05, now);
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
      className={`gd-card${card.red ? ' is-red' : ' is-black'}${isJoker ? ' is-joker' : ''}${wild ? ' is-wild' : ''}${selected ? ' is-selected' : ''}${mini ? ' is-mini' : ''}${stacked ? ' is-stacked' : ''}`}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
    >
      <span className="gd-card-corner">
        <b>{isJoker ? (card.rank === 17 ? '大' : '小') : card.label}</b>
        <i>{isJoker ? '王' : card.suit}</i>
      </span>
      <span className="gd-card-center" aria-hidden="true">
        {isJoker ? (card.rank === 17 ? '👑' : '🃏') : card.suit}
      </span>
      {wild && <em className="gd-wild-badge">配</em>}
    </button>
  );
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

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [stackedView, setStackedView] = useState(true); // 同点数纵向叠牌
  const [customCols, setCustomCols] = useState([]); // 「理成一列」自定义牌组
  const [showCounter, setShowCounter] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now);
  const [playedHistory, setPlayedHistory] = useState([]);

  const hintIdxRef = useRef(0);
  const sfIdxRef = useRef(0);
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
      setPlayedHistory([]);
      setCustomCols([]);
      prevRoundRef.current = G.round;
    }
  }, [G.started, G.round]);

  // 记录出牌历史供记牌器使用 + 播放音效
  useEffect(() => {
    const seq = G.actionSeq ?? 0;
    if (seq > prevSeqRef.current) {
      if (G.lastPlayCards?.length > 0 && G.lastPlayKind !== 'pass') {
        setPlayedHistory((prev) => [...prev, ...G.lastPlayCards]);
      }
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
  const endsAt = G.actionClock?.endsAt ?? null;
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

  const { toastVisible: turnToastVisible, progress: turnProgress } = useTurnCue({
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
  const counterCounts = useMemo(() => {
    const map = new Map();
    for (const r of GD_COUNTER_RANKS) map.set(r.rank, r.total);
    for (const c of me?.hand ?? []) {
      map.set(c.rank, Math.max(0, (map.get(c.rank) ?? 0) - 1));
    }
    const countedIds = new Set((me?.hand ?? []).map((c) => c.id));
    for (const c of playedHistory) {
      if (countedIds.has(c.id)) continue;
      countedIds.add(c.id);
      map.set(c.rank, Math.max(0, (map.get(c.rank) ?? 0) - 1));
    }
    return map;
  }, [me?.hand, playedHistory]);

  // 纵向叠牌分组：先排自定义「理成一列」，其余按点数（大小王 -> 级牌 -> A..2）归列
  const stackedColumns = useMemo(() => {
    const hand = me?.hand ?? [];
    const cardById = new Map(hand.map((c) => [c.id, c]));
    const usedIds = new Set();
    const cols = [];

    for (const colIds of customCols) {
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
    return cols;
  }, [me?.hand, customCols, G.levelRank]);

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

  const activePrevPlay = G.lastPlayer === myId ? null : G.lastPlay;
  const selectedCards = me.hand.filter((c) => selectedIds.has(c.id));
  const selectedKind = classifyGuandanHand(selectedCards, G.levelRank);
  const canPlaySelected =
    isMyTurn && canBeatGuandan(selectedCards, activePrevPlay, G.levelRank);
  const canPass = isMyTurn && Boolean(activePrevPlay);
  const secLeft =
    endsAt != null && !ctx.gameover && !G.roundWinners
      ? Math.min(G.actionSeconds ?? 30, Math.max(0, Math.ceil((endsAt - now) / 1000)))
      : null;

  const partnerSeat = G.players[(myNum + 2) % 4];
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
    const all = findAllGuandanHints(me.hand, activePrevPlay, G.levelRank);
    if (all.length > 0) {
      const chosen = all[hintIdxRef.current % all.length];
      hintIdxRef.current += 1;
      setSelectedIds(new Set(chosen));
    } else if (canPass) {
      moves.passTurn();
    }
  }

  function handleHighlightStraightFlush() {
    const sfs = findStraightFlushes(me.hand, G.levelRank);
    if (sfs.length === 0) return;
    const pick = sfs[sfIdxRef.current % sfs.length];
    sfIdxRef.current += 1;
    setSelectedIds(new Set(pick));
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
    if (selectedIds.size > 0) {
      let matched = false;
      setCustomCols((prev) => {
        const next = prev
          .map((col) => {
            const filtered = col.filter((id) => !selectedIds.has(id));
            if (filtered.length !== col.length) matched = true;
            return filtered;
          })
          .filter((col) => col.length > 0);
        return matched ? next : prev.slice(1);
      });
      setSelectedIds(new Set());
      return;
    }
    setCustomCols((prev) => prev.slice(1));
    setSelectedIds(new Set());
  }

  function handleRemoveCustomCol(colIds) {
    const rmSet = new Set(colIds);
    setCustomCols((prev) =>
      prev
        .map((col) => col.filter((id) => !rmSet.has(id)))
        .filter((col) => col.length > 0),
    );
  }

  function renderSeatBadge(p, posLabel) {
    const isTurn =
      !ctx.gameover && !G.roundWinners && String(ctx.currentPlayer) === p.id;
    const finishRank = G.finishOrder.indexOf(p.id);
    return (
      <div
        className={`gd-seat-box is-${posLabel}${isTurn ? ' is-current' : ''}${p.team === me.team ? ' is-ally' : ''}`}
      >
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
          {p.passed && <span className="pk-pass-tag">不要</span>}
          {isTurn && secLeft != null && (
            <span className={`gd-seat-clock${secLeft <= 5 ? ' is-danger' : ''}`}>
              ⏰ {secLeft}s
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`mg-board-wrap gd-arena${isMyTurn ? ' is-my-turn' : ''}`}>
      <TurnCueToast visible={turnToastVisible} />
      <div className="gd-top-bar">
        <div className="gd-level-pills">
          <span className="gd-round-badge">
            第 {G.round} 局 · 打 <b>{LEVEL_NAMES[G.levelRank]}</b>
          </span>
          <span className="mg-pill is-red">红 {LEVEL_NAMES[G.levels?.red ?? 2]}</span>
          <span className="mg-pill is-blue">蓝 {LEVEL_NAMES[G.levels?.blue ?? 2]}</span>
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
        </div>
      </div>

      {showCounter && (
        <div className="gd-counter-strip" aria-label="双副牌记牌器">
          {GD_COUNTER_RANKS.map((item) => {
            const left = counterCounts.get(item.rank) ?? 0;
            return (
              <div
                key={item.rank}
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
      />

      {G.roundWinners && !ctx.gameover && (
        <div className="mg-banner" role="status">
          <span>{G.lastAction}</span>
          {myId === '0' && (
            <button
              type="button"
              className="mg-btn is-gold"
              onClick={() => moves.nextRound()}
            >
              进入下一局
            </button>
          )}
        </div>
      )}

      <section className="gd-felt-table">
        <div className="gd-partner-row">{renderSeatBadge(partnerSeat, 'top')}</div>
        <div className="gd-middle-stage">
          {renderSeatBadge(leftSeat, 'left')}
          <div className="gd-center-stage">
            <div className="gd-table-notice">{G.lastAction}</div>
            {G.lastPlayCards?.length > 0 ? (
              <div className="gd-played-wrap">
                <div className="gd-played-meta">
                  <span>{playerNameFromMatch(matchData, G.lastPlayer)}</span>
                  {G.lastPlay?.type && (
                    <em
                      className={`gd-type-badge${['bomb', 'straight_flush', 'king_bomb'].includes(G.lastPlay.type) ? ' is-boom' : ''}`}
                    >
                      {GD_TYPE_LABEL[G.lastPlay.type] ?? '出牌'}
                    </em>
                  )}
                </div>
                <div className="gd-played-cards">
                  {G.lastPlayCards.map((c) => (
                    <GuandanPokerCard
                      key={c.id}
                      card={c}
                      levelRank={G.levelRank}
                      mini
                      disabled
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="gd-played-empty">桌面清空 · 请领出任意合法牌型</div>
            )}
          </div>
          {renderSeatBadge(rightSeat, 'right')}
        </div>
      </section>

      <div className="gd-action-capsule">
        {isMyTurn ? (
          <>
            <button
              type="button"
              className="gd-act-btn is-pass"
              disabled={!canPass}
              onClick={() => moves.passTurn()}
            >
              不要
            </button>
            {secLeft != null && (
              <span className={`gd-clock-pill${secLeft <= 5 ? ' is-danger' : ''}`}>
                ⏰ {secLeft}
              </span>
            )}
            <button
              type="button"
              className="gd-act-btn is-hint"
              onClick={handleHint}
            >
              提示
            </button>
            <button
              type="button"
              className="gd-act-btn is-play"
              disabled={!canPlaySelected}
              onClick={() => {
                moves.playCards([...selectedIds]);
                setSelectedIds(new Set());
              }}
            >
              {selectedKind && canPlaySelected
                ? `出 ${GD_TYPE_LABEL[selectedKind.type] ?? ''}`
                : `出牌 (${selectedCards.length})`}
            </button>
          </>
        ) : (
          <span className="gd-wait-hint">等待其他玩家出牌…</span>
        )}
      </div>

      <section
        className="gd-hand-dock"
        aria-label="我的手牌"
        onTouchMove={handleTouchMoveDock}
      >
        <div className="gd-hand-toolbar">
          <span className="gd-my-tag">
            <span className={`gd-team-dot is-${me.team}`} />
            <b>我（余 {me.hand.length} 张）</b>
          </span>
          <div className="gd-sort-tools">
            <button
              type="button"
              onClick={handleHighlightStraightFlush}
              title="查找并选中手中的同花顺"
            >
              同花顺
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={handleMakeCustomCol}
              title="将选中的牌单独理成一列"
            >
              理成一列
            </button>
            <button
              type="button"
              disabled={customCols.length === 0}
              onClick={handleUndoCustomCols}
              title="撤销最近一列（或撤销选中的牌）"
            >
              撤销理牌
            </button>
            <button
              type="button"
              className={stackedView ? 'is-active' : ''}
              onClick={() => setStackedView((v) => !v)}
            >
              {stackedView ? '纵叠' : '横排'}
            </button>
          </div>
        </div>

        {stackedView ? (
          <div className="gd-stacked-hand">
            {stackedColumns.map((col) => (
              <div
                key={col.key}
                className={`gd-stack-col${col.isCustom ? ' is-custom-col' : ''}`}
              >
                {col.isCustom && (
                  <button
                    type="button"
                    className="gd-col-undo"
                    onClick={() => handleRemoveCustomCol(col.cards.map((c) => c.id))}
                    title="单独撤销此列理牌"
                    aria-label="单独撤销此列理牌"
                  >
                    ×
                  </button>
                )}
                {col.cards.length > 1 && (
                  <span className="gd-col-count">×{col.cards.length}</span>
                )}
                <div className="gd-stack-col-cards">
                  {col.cards.map((c) => (
                    <GuandanPokerCard
                      key={c.id}
                      card={c}
                      levelRank={G.levelRank}
                      selected={selectedIds.has(c.id)}
                      stacked
                      onPointerDown={(e) => startSwipeSelect(e, c.id)}
                      onPointerEnter={() => enterSwipeSelect(c.id)}
                      onClick={() => toggleCard(c.id)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="gd-flat-hand">
            {me.hand.map((c) => (
              <GuandanPokerCard
                key={c.id}
                card={c}
                levelRank={G.levelRank}
                selected={selectedIds.has(c.id)}
                onPointerDown={(e) => startSwipeSelect(e, c.id)}
                onPointerEnter={() => enterSwipeSelect(c.id)}
                onClick={() => toggleCard(c.id)}
              />
            ))}
          </div>
        )}
      </section>
      <TurnProgressBar progress={turnProgress} />
    </div>
  );
}
