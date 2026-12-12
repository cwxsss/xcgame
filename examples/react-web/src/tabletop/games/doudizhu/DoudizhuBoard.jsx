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
  DDZ_COUNTER_RANKS,
  DDZ_TYPE_LABEL,
  canBeatDdz,
  classifyDdzHand,
  findAllDdzHints,
  smartPickDdzFromSelection,
} from './doudizhu';
import { playAudioFile, useGameBgm } from '../../shared/gameAudio';
import { playPokerVoice } from '../../shared/pokerAudio';

function playDdzSound(kind) {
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
      gain.gain.exponentialRampToValueAtTime(0.075, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
      window.setTimeout(() => ctx.close().catch(() => {}), 250);
      return;
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'bomb' ? 'sawtooth' : 'triangle';
    const freq =
      kind === 'bomb' ? 160 : kind === 'pass' ? 300 : kind === 'win' ? 660 : 520;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(
      kind === 'bomb' ? 75 : kind === 'win' ? 880 : 380,
      now + (kind === 'bomb' ? 0.22 : 0.09),
    );
    gain.gain.setValueAtTime(kind === 'bomb' ? 0.09 : 0.055, now);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      now + (kind === 'bomb' ? 0.24 : 0.1),
    );
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
    window.setTimeout(() => ctx.close().catch(() => {}), 350);
  } catch {
    // 忽略音频异常
  }
}

function RealisticPokerCard({
  card,
  selected = false,
  onClick,
  onPointerEnter,
  onPointerDown,
  disabled = false,
  overlap = false,
  mini = false,
}) {
  const isJoker = card.rank >= 16;
  return (
    <button
      type="button"
      data-ddz-card-id={card.id}
      className={`ddz-card${card.red ? ' is-red' : ' is-black'}${isJoker ? ' is-joker' : ''}${selected ? ' is-selected' : ''}${overlap ? ' is-overlap' : ''}${mini ? ' is-mini' : ''}`}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
    >
      <span className="ddz-card-corner">
        <b>{isJoker ? (card.rank === 17 ? '王' : '王') : card.label}</b>
        <i>{card.suit}</i>
      </span>
      <span className="ddz-card-center" aria-hidden="true">
        {isJoker ? (card.rank === 17 ? '👑' : '🃏') : card.suit}
      </span>
    </button>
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
  onStartWithAI,
  startingWithAI,
  onRematch,
  rematchBusy,
  rematchError,
}) {
  const myId = String(playerID);
  const me = G.players[Number(myId)];
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showCounter, setShowCounter] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now);
  const dragSelectModeRef = useRef(null); // 'add' | 'remove' | null
  const dragMovedCountRef = useRef(0);
  const swipeStateRef = useRef({ hand: [], selectedIds: new Set(), prevPlay: null, active: false });
  const hintIdxRef = useRef(0);
  const lastTickSecRef = useRef(null);
  const prevSeqRef = useRef(G.actionSeq ?? 0);

  useGameBgm('/audio/poker/bg_ddz.mp3', soundOn && G.started && !ctx.gameover);

  useEffect(() => {
    setSelectedIds(new Set());
    hintIdxRef.current = 0;
  }, [ctx.turn, G.stage, G.started]);

  useEffect(() => {
    const endDrag = () => {
      const wasAdding = dragSelectModeRef.current === 'add';
      const movedCount = dragMovedCountRef.current;
      dragSelectModeRef.current = null;
      dragMovedCountRef.current = 0;
      if (!wasAdding || movedCount < 2) return;
      const st = swipeStateRef.current;
      if (!st.active || st.selectedIds.size < 3) return;
      const selCards = st.hand.filter((c) => st.selectedIds.has(c.id));
      const smartIds = smartPickDdzFromSelection(selCards, st.prevPlay);
      if (smartIds && smartIds.length > 0) {
        setSelectedIds(new Set(smartIds));
      }
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('touchend', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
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

  useEffect(() => {
    const seq = G.actionSeq ?? 0;
    if (seq > prevSeqRef.current && soundOn) {
      if (G.winners) {
        const iWon = Array.isArray(G.winners) && G.winners.includes(myId);
        playAudioFile(iWon ? '/audio/poker/win.mp3' : '/audio/poker/lose.mp3', {
          volume: 0.85,
          onFallback: () => playDdzSound('win'),
        });
      } else if (G.lastVoice) {
        playAudioFile(`/audio/poker/Female/${G.lastVoice}.mp3`, {
          volume: 0.9,
          onFallback: () => playDdzSound('play'),
        });
      } else if (G.lastAction?.includes('不出')) {
        playPokerVoice({
          game: 'doudizhu',
          isPass: true,
          onFallback: () => playDdzSound('pass'),
        });
      } else if (G.lastPlay?.type) {
        playPokerVoice({
          game: 'doudizhu',
          type: G.lastPlay.type,
          rank: G.lastPlay.rank,
          onFallback: () =>
            playDdzSound(
              G.lastPlay.type === 'bomb' || G.lastPlay.type === 'rocket' ? 'bomb' : 'play',
            ),
        });
      } else {
        playAudioFile('/audio/poker/deal.ogg', {
          volume: 0.72,
          onFallback: () => playDdzSound('play'),
        });
      }
    }
    prevSeqRef.current = seq;
  }, [G.actionSeq, G.winners, G.lastVoice, G.lastPlay, G.lastAction, soundOn, myId]);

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
          onFallback: () => playDdzSound('tickFinal'),
        });
      } else {
        playDdzSound('tick');
      }
    }
  }, [G.started, soundOn, isMyTurn, mySec]);

  if (!G.started) {
    const curStep = G.actionSeconds ?? 60;
    return (
      <SharedGameLobby
        title="斗地主"
        subtitle="3 人经典扑克 · 叫分加倍 · 含记牌器与春天判定"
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

  const activePrevPlay = G.lastPlayer === myId ? null : G.lastPlay;
  const selectedCards = me.hand.filter((c) => selectedIds.has(c.id));
  const selectedPattern = classifyDdzHand(selectedCards);
  swipeStateRef.current = {
    hand: me.hand ?? [],
    selectedIds,
    prevPlay: activePrevPlay,
    active: Boolean(isMyTurn && G.stage === 'play'),
  };
  const canPlaySelected =
    isMyTurn && G.stage === 'play' && canBeatDdz(selectedCards, activePrevPlay);
  const canPass = isMyTurn && G.stage === 'play' && Boolean(activePrevPlay);

  function toggleCard(id, forceMode = null) {
    if (!isMyTurn || G.stage !== 'play') return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const shouldAdd = forceMode ? forceMode === 'add' : !next.has(id);
      if (shouldAdd) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function handleHint() {
    const all = findAllDdzHints(me.hand, activePrevPlay);
    if (all.length > 0) {
      const pick = all[hintIdxRef.current % all.length];
      hintIdxRef.current += 1;
      setSelectedIds(new Set(pick));
    } else if (canPass) {
      moves.passTurn();
    }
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
        ? Math.min(G.actionSeconds ?? 60, Math.max(0, Math.ceil((deadline - now) / 1000)))
        : null;

    return (
      <div className={`ddz-side-seat is-${side}${isTurn ? ' is-turn' : ''}`}>
        <div className={`ddz-avatar-card${isLandlord ? ' is-landlord' : ''}`}>
          <div className="ddz-avatar-top">
            {G.landlord ? (
              <span
                className={`ddz-role-flag ${isLandlord ? 'is-dizhu' : 'is-farmer'}`}
                aria-label={isLandlord ? '地主' : '农民'}
              />
            ) : (
              <span className="ddz-role-icon" aria-hidden="true">👤</span>
            )}
            <strong>{displayName(player.id)}</strong>
          </div>
          <div className="ddz-avatar-stats">
            <span className={`ddz-card-back-badge${player.handCount <= 3 ? ' is-alert' : ''}`}>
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
          </div>
        </div>
        <div className="ddz-side-desk">
          {player.passed ? (
            <span className="ddz-pass-bubble">不出</span>
          ) : player.tableCards?.length > 0 ? (
            <div className="ddz-mini-fan">
              {player.tableCards.map((c) => (
                <RealisticPokerCard key={c.id} card={c} mini disabled />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className={`mg-board-wrap ddz-arena${isMyTurn ? ' is-my-turn' : ''}`}>
      <TurnCueToast visible={turnToastVisible} />
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-pill is-gold">总倍数 ×{G.multiplier}</span>
        <div className="ddz-kitty-box">
          <span>底牌</span>
          {G.kitty?.length > 0 ? (
            G.kitty.map((c) => (
              <span
                key={c.id}
                className={`ddz-kitty-chip${c.red ? ' is-red' : ''}`}
              >
                {c.suit}
                {c.rank >= 16 ? (c.rank === 17 ? '大' : '小') : c.label}
              </span>
            ))
          ) : (
            <>
              <span className="ddz-kitty-back">?</span>
              <span className="ddz-kitty-back">?</span>
              <span className="ddz-kitty-back">?</span>
            </>
          )}
        </div>
        <button
          type="button"
          className={`xq-sound-btn${showCounter ? ' is-active' : ''}`}
          onClick={() => setShowCounter((v) => !v)}
        >
          📋 记牌器
        </button>
        <button
          type="button"
          className="xq-sound-btn"
          onClick={() => setSoundOn((v) => !v)}
          title={soundOn ? '静音' : '开启音效'}
        >
          {soundOn ? '🔊' : '🔇'}
        </button>
      </div>

      {showCounter && (
        <div className="ddz-counter-bar" aria-label="实时记牌器（外牌剩余张数）">
          {counterData.map((item) => (
            <div
              key={item.rank}
              className={`ddz-counter-cell${item.left === 0 ? ' is-zero' : item.left === 4 ? ' is-bomb-risk' : ''}`}
            >
              <span>{item.label}</span>
              <b>{item.left}</b>
            </div>
          ))}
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

      <section className="ddz-felt-table">
        <div className="ddz-opponents-row">
          {renderOpponentCorner(leftPlayer, 'left')}
          {renderOpponentCorner(rightPlayer, 'right')}
        </div>

        <div className="ddz-center-stage">
          {G.lastPlay && (G.lastPlay.type === 'bomb' || G.lastPlay.type === 'rocket') && (
            <div className="ddz-fx-banner">
              {G.lastPlay.type === 'rocket' ? '🚀 王炸！！倍数 ×2' : '💣 炸弹！倍数 ×2'}
            </div>
          )}
          <div className="ddz-stage-status">{G.lastAction}</div>

          <div className="ddz-my-desk">
            {me.passed ? (
              <span className="ddz-pass-bubble">不出</span>
            ) : me.tableCards?.length > 0 ? (
              <div className="ddz-mini-fan">
                {me.tableCards.map((c) => (
                  <RealisticPokerCard key={c.id} card={c} mini disabled />
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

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

      {isMyTurn && G.stage === 'play' && (
        <div className="ddz-action-wrap">
          <div className={`ddz-sel-preview${selectedCards.length === 0 ? ' is-hidden' : ''}`}>
            {selectedCards.length > 0
              ? selectedPattern
                ? `已选：${DDZ_TYPE_LABEL[selectedPattern.type] ?? '合法牌型'} (${selectedCards.length}张)`
                : `已选 ${selectedCards.length} 张（暂不成合法牌型）`
              : '\u00A0'}
          </div>
          <div className="ddz-action-row">
            <button
              type="button"
              className="mg-btn"
              disabled={selectedIds.size === 0}
              onClick={() => setSelectedIds(new Set())}
            >
              重选
            </button>
            <button
              type="button"
              className="mg-btn"
              disabled={!canPass}
              onClick={() => moves.passTurn()}
            >
              不出
            </button>
            <button
              type="button"
              className="mg-btn is-primary"
              onClick={handleHint}
            >
              提示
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
              出牌
            </button>
          </div>
        </div>
      )}
      </div>

      <section className="ddz-hand-area" aria-label="我的手牌">
        <div className="ddz-my-bar">
          <span>
            {G.landlord === myId ? '👑 地主' : G.landlord ? '🌾 农民' : '等待叫地主'} ·{' '}
            <b>{displayName(myId)}</b> · 积分 {me.score}
            {me.doubleChoice > 1 ? ` · ×${me.doubleChoice}` : ''}
          </span>
          <span>
            余 {me.hand.length} 张
            {mySec != null && (
              <em className={`ddz-clock-mini${mySec <= 10 ? ' is-urgent' : ''}`}>
                {' '}
                ⏰ {mySec}s
              </em>
            )}
          </span>
        </div>
        <div
          className="ddz-hand-fan"
          onTouchMove={(e) => {
            if (!dragSelectModeRef.current || !isMyTurn || G.stage !== 'play') return;
            const touch = e.touches[0];
            if (!touch) return;
            const el = document.elementFromPoint(touch.clientX, touch.clientY);
            const cardBtn = el?.closest?.('[data-ddz-card-id]');
            if (cardBtn) {
              const cid = Number(cardBtn.dataset.ddzCardId);
              if (cid) {
                dragMovedCountRef.current += 1;
                toggleCard(cid, dragSelectModeRef.current);
              }
            }
          }}
        >
          {me.hand.map((c, idx) => (
            <RealisticPokerCard
              key={c.id}
              card={c}
              overlap={idx > 0}
              selected={selectedIds.has(c.id)}
              disabled={!isMyTurn || G.stage !== 'play'}
              onPointerDown={() => {
                if (!isMyTurn || G.stage !== 'play') return;
                const mode = selectedIds.has(c.id) ? 'remove' : 'add';
                dragSelectModeRef.current = mode;
                dragMovedCountRef.current = 1;
                toggleCard(c.id, mode);
              }}
              onPointerEnter={() => {
                if (dragSelectModeRef.current) {
                  dragMovedCountRef.current += 1;
                  toggleCard(c.id, dragSelectModeRef.current);
                }
              }}
            />
          ))}
        </div>
      </section>
      <TurnProgressBar progress={turnProgress} />
    </div>
  );
}
