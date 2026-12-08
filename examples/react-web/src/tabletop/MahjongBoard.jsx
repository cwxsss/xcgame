import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { evaluateMahjongWin, getWaitingTiles } from './mahjong';
import { playMahjongVoice, useGameBgm } from './gameAudio';

function playMjSound(kind) {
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
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'hu' ? 'triangle' : 'sine';
    const f =
      kind === 'hu' ? 660 : kind === 'gang' || kind === 'peng' ? 587 : 440;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(
      kind === 'hu' ? 987 : 310,
      now + (kind === 'hu' ? 0.25 : 0.07),
    );
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      now + (kind === 'hu' ? 0.28 : 0.08),
    );
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
    window.setTimeout(() => ctx.close().catch(() => {}), 400);
  } catch {
    // 忽略音频异常
  }
}

function getTileFaceSrc(tile) {
  if (!tile) return null;
  const suitMap = { m: 'wan', s: 'tiao', p: 'tong', z: 'zi' };
  const prefix = suitMap[tile.suit];
  if (!prefix || !tile.rank) return null;
  return `/images/mahjong/tiles/${prefix}${tile.rank}.png`;
}

function MjTile({
  tile,
  variant = 'hand', // 'hand' | 'river-bt' | 'river-lr' | 'meld'
  selected = false,
  isNew = false,
  onClick,
  disabled = false,
}) {
  const faceSrc = getTileFaceSrc(tile);
  const bodySrc =
    variant === 'hand'
      ? '/images/mahjong/tiles/hand_bottom.png'
      : variant === 'river-lr'
        ? '/images/mahjong/tiles/down_show_lr.png'
        : '/images/mahjong/tiles/down_show_bt.png';

  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`mj-sprite-tile is-${variant}${selected ? ' is-selected' : ''}${isNew ? ' is-new' : ''}`}
      disabled={onClick ? disabled : undefined}
      onClick={onClick}
      aria-label={tile?.label || ''}
      title={tile?.label || ''}
    >
      <img className="mj-tile-body" src={bodySrc} alt="" draggable={false} />
      {faceSrc && (
        <img className="mj-tile-face" src={faceSrc} alt={tile.label} draggable={false} />
      )}
      {isNew && variant !== 'hand' && (
        <img
          className="mj-tile-pointer"
          src="/images/mahjong/pointer_1.png"
          alt=""
          draggable={false}
        />
      )}
    </Tag>
  );
}

function MjHiddenRack({ count, side }) {
  const shown = Math.min(14, Math.max(0, Number(count) || 0));
  const src =
    side === 'top'
      ? '/images/mahjong/tiles/hand_top.png'
      : side === 'left'
        ? '/images/mahjong/tiles/hand_left.png'
        : '/images/mahjong/tiles/hand_right.png';
  return (
    <div className={`mj-hidden-rack is-${side}`} aria-label={`余 ${count} 张`}>
      {Array.from({ length: shown }, (_, i) => (
        <img key={i} className="mj-hidden-tile" src={src} alt="" draggable={false} />
      ))}
    </div>
  );
}

export function MahjongBoard({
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
  const [selectedTileId, setSelectedTileId] = useState(null);
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now);
  const prevSeqRef = useRef(G.actionSeq ?? 0);
  const lastTickRef = useRef(null);

  useGameBgm('/audio/mahjong/bg.mp3', soundOn && G.started && !ctx.gameover);

  useEffect(() => {
    setSelectedTileId(null);
  }, [ctx.turn, G.stage, G.started]);

  useEffect(() => {
    const seq = G.actionSeq ?? 0;
    if (seq > prevSeqRef.current && soundOn && G.lastSoundKind) {
      playMahjongVoice({
        kind: G.lastSoundKind,
        tile: G.lastDiscard?.tile,
        onFallback: () => playMjSound(G.lastSoundKind),
      });
    }
    prevSeqRef.current = seq;
  }, [G.actionSeq, G.lastSoundKind, G.lastDiscard?.tile, soundOn]);

  const endsAt = G.actionClock?.endsAt ?? null;
  useEffect(() => {
    if (!G.started || ctx.gameover || !endsAt) return undefined;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [G.started, ctx.gameover, endsAt]);

  const myClaims = G.stage === 'claim' ? G.claimOptions?.[myId] ?? null : null;
  const isMyPlayTurn =
    G.started &&
    !ctx.gameover &&
    G.stage === 'play' &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId;
  const needsMyAction = isMyPlayTurn || (Boolean(myClaims) && isConnected);

  useEffect(() => {
    if (!soundOn || !needsMyAction || !endsAt) {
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
        playMjSound(sec === 1 ? 'tickFinal' : 'tick');
      }
    };
    check();
    const id = window.setInterval(check, 200);
    return () => window.clearInterval(id);
  }, [soundOn, needsMyAction, endsAt]);

  // 检测自摸与暗杠/补杠机会
  const selfWinInfo = useMemo(() => {
    if (!isMyPlayTurn || !me?.hand) return null;
    return evaluateMahjongWin(me.hand, null, me.melds, true);
  }, [isMyPlayTurn, me?.hand, me?.melds]);

  const selfGangCodes = useMemo(() => {
    if (!isMyPlayTurn || !me?.hand) return [];
    const counts = new Map();
    for (const t of me.hand) counts.set(t.code, (counts.get(t.code) ?? 0) + 1);
    const list = [];
    for (const [code, cnt] of counts.entries()) {
      if (cnt === 4) list.push(code);
      else if (me.melds?.some((m) => m.kind === 'peng' && m.tiles[0].code === code)) {
        list.push(code);
      }
    }
    return list;
  }, [isMyPlayTurn, me?.hand, me?.melds]);

  // 听牌提示：手牌 3n+1 直接听，或手牌 3n+2 且选中一张牌时计算打出该牌后的听牌
  const tingPreview = useMemo(() => {
    if (!me?.hand) return [];
    if (me.hand.length % 3 === 1) {
      return getWaitingTiles(me.hand, me.melds);
    }
    if (me.hand.length % 3 === 2 && selectedTileId) {
      const afterDiscard = me.hand.filter((t) => t.id !== selectedTileId);
      return getWaitingTiles(afterDiscard, me.melds);
    }
    return [];
  }, [me?.hand, me?.melds, selectedTileId]);

  if (!G.started) {
    return (
      <SharedGameLobby
        title="经典四人麻将"
        subtitle="136 张标准麻将 · 吃/碰/杠/胡 + 听牌提示"
        symbol="🀅"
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
            <span>每步限时</span>
            <div className="xq-time-pills">
              {[
                { val: 20, label: '20秒' },
                { val: 30, label: '30秒' },
                { val: 60, label: '60秒' },
                { val: 0, label: '不限' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={G.actionSeconds === opt.val ? 'is-active' : ''}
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
    if (G.bots?.includes(String(id))) return `🤖 AI ${Number(id) + 1}`;
    return playerNameFromMatch(matchData, id);
  };

  const secLeft =
    endsAt != null && !ctx.gameover
      ? Math.min(G.actionSeconds ?? 30, Math.max(0, Math.ceil((endsAt - now) / 1000)))
      : null;
  const oppTop = G.players[(myNum + 2) % 4];
  const oppLeft = G.players[(myNum + 3) % 4];
  const oppRight = G.players[(myNum + 1) % 4];

  const activeSeatNum =
    !ctx.gameover && ctx.currentPlayer != null ? Number(ctx.currentPlayer) : null;
  const relTurnIdx = activeSeatNum != null ? (activeSeatNum - myNum + 4) % 4 : null;
  const compassArrowSrc =
    relTurnIdx != null ? `/images/mahjong/timer_arrow${relTurnIdx + 1}.png` : null;

  function renderSeatBadge(p, extraClass = '') {
    const isTurn = !ctx.gameover && G.stage === 'play' && String(ctx.currentPlayer) === p.id;
    const isBanker = p.id === '0';
    return (
      <div className={`mj-player-card ${extraClass}${isTurn ? ' is-current' : ''}`}>
        <div className="mj-avatar-box">
          <span className="mj-avatar-emoji" aria-hidden="true">
            {G.bots?.includes(p.id) ? '🤖' : '🀄'}
          </span>
          {isBanker && (
            <img
              className="mj-banker-badge"
              src="/images/mahjong/banker.png"
              alt="庄"
              draggable={false}
            />
          )}
        </div>
        <div className="mj-player-meta">
          <strong className="mj-player-name">{displayName(p.id)}</strong>
          <span className="mj-player-score">
            {p.score ?? 0}分 · 余{p.handCount}张
          </span>
        </div>
      </div>
    );
  }

  function renderMelds(p, variant = 'meld') {
    if (!p?.melds?.length) return null;
    return (
      <div className={`mj-melds-row is-${variant}`}>
        {p.melds.map((m, idx) => (
          <span key={idx} className="mj-meld-group">
            {m.tiles.map((t, i) => (
              <MjTile key={i} tile={t} variant={variant} />
            ))}
          </span>
        ))}
      </div>
    );
  }

  function renderRiver(p, variant = 'river-bt', extraClass = '') {
    const discards = p?.discards ?? [];
    return (
      <div className={`mj-river-zone ${extraClass}`}>
        {discards.map((t, idx) => {
          const isLatest =
            G.pendingDiscard?.playerID === p.id && idx === discards.length - 1;
          return (
            <MjTile
              key={`${t.id}-${idx}`}
              tile={t}
              variant={variant}
              isNew={isLatest}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div className="mg-board-wrap mj-arena">
      <div className="gd-top-bar mj-top-hud">
        <div className="gd-level-pills">
          <span className="gd-round-badge">
            经典麻将 · 余牌山 <b>{G.wallCount}</b> 张
          </span>
          <span className="mg-pill">我的积分 {me.score}</span>
          {G.lastAction && <span className="mj-hud-notice">{G.lastAction}</span>}
        </div>
        <div className="gd-top-actions">
          {secLeft != null && (
            <span className={`gd-clock-pill${secLeft <= 5 ? ' is-danger' : ''}`}>
              ⏰ {secLeft}s
            </span>
          )}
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

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRematch={onRematch}
        rematchBusy={rematchBusy}
        rematchError={rematchError}
      />

      <section className="mj-felt-table">
        <div className="mj-seat-top">
          {renderSeatBadge(oppTop, 'is-top')}
          <div className="mj-top-tiles-wrap">
            {renderMelds(oppTop, 'river-bt')}
            <MjHiddenRack count={oppTop.handCount} side="top" />
          </div>
        </div>

        <div className="mj-middle-row">
          <div className="mj-seat-side is-left">
            {renderSeatBadge(oppLeft, 'is-side')}
            <MjHiddenRack count={oppLeft.handCount} side="left" />
            {renderMelds(oppLeft, 'river-lr')}
          </div>

          <div className="mj-center-pit">
            {renderRiver(oppTop, 'river-bt', 'is-top-river')}
            <div className="mj-pit-mid">
              {renderRiver(oppLeft, 'river-lr', 'is-left-river')}
              <div className="mj-compass" aria-label="出牌方位与倒计时">
                <img
                  className="mj-compass-bg"
                  src="/images/mahjong/timer_bg.png"
                  alt=""
                  draggable={false}
                />
                {compassArrowSrc && (
                  <img
                    className="mj-compass-arrow"
                    src={compassArrowSrc}
                    alt=""
                    draggable={false}
                  />
                )}
                <span className={`mj-compass-sec${secLeft != null && secLeft <= 5 ? ' is-danger' : ''}`}>
                  {secLeft != null ? String(secLeft).padStart(2, '0') : '--'}
                </span>
              </div>
              {renderRiver(oppRight, 'river-lr', 'is-right-river')}
            </div>
            {renderRiver(me, 'river-bt', 'is-bottom-river')}
          </div>

          <div className="mj-seat-side is-right">
            {renderSeatBadge(oppRight, 'is-side')}
            <MjHiddenRack count={oppRight.handCount} side="right" />
            {renderMelds(oppRight, 'river-lr')}
          </div>
        </div>
      </section>

      <div className="mj-claim-bar">
        {selfWinInfo && (
          <button
            type="button"
            className="mj-act-btn is-hu"
            onClick={() => moves.declareSelfWin()}
          >
            胡！（自摸 · {selfWinInfo.labels.join('/')}）
          </button>
        )}
        {selfGangCodes.map((code) => (
          <button
            key={code}
            type="button"
            className="mj-act-btn is-gang"
            onClick={() => moves.declareSelfGang(code)}
          >
            杠
          </button>
        ))}
        {myClaims?.includes('hu') && (
          <button
            type="button"
            className="mj-img-btn is-hu"
            onClick={() => moves.respondClaim('hu')}
            aria-label="胡"
          />
        )}
        {myClaims?.includes('gang') && (
          <button
            type="button"
            className="mj-img-btn is-gang"
            onClick={() => moves.respondClaim('gang')}
            aria-label="明杠"
          />
        )}
        {myClaims?.includes('peng') && (
          <button
            type="button"
            className="mj-img-btn is-peng"
            onClick={() => moves.respondClaim('peng')}
            aria-label="碰"
          />
        )}
        {myClaims?.includes('chi') && (
          <button
            type="button"
            className="mj-img-btn is-chi"
            onClick={() => moves.respondClaim('chi')}
            aria-label="吃"
          />
        )}
        {myClaims && (
          <button
            type="button"
            className="mj-img-btn is-guo"
            onClick={() => moves.respondClaim('pass')}
            aria-label="过"
          />
        )}
      </div>

      <div className={`mj-ting-strip${tingPreview.length === 0 ? ' is-empty' : ''}`}>
        {tingPreview.length > 0 ? (
          <>
            <span>听：</span>
            {tingPreview.map((w) => (
              <em key={w.code} className="mj-ting-chip">
                {w.shortLabel}
              </em>
            ))}
          </>
        ) : (
          <span>{'\u00A0'}</span>
        )}
      </div>

      <section className="mj-my-dock" aria-label="我的麻将手牌">
        <div className="mj-my-top-row">
          {renderSeatBadge(me, 'is-me')}
          <div className="mj-my-hand-wrap">
            {renderMelds(me, 'meld')}
            <div className="mj-my-hand">
              {me.hand.map((t) => {
                const isSelected = selectedTileId === t.id;
                const isNew = me.lastDrawnId === t.id;
                return (
                  <MjTile
                    key={t.id}
                    tile={t}
                    variant="hand"
                    selected={isSelected}
                    isNew={isNew}
                    disabled={!isMyPlayTurn}
                    onClick={() => {
                      if (!isMyPlayTurn) return;
                      if (isSelected) {
                        moves.discardTile(t.id);
                        setSelectedTileId(null);
                      } else {
                        setSelectedTileId(t.id);
                      }
                    }}
                  />
                );
              })}
            </div>
          </div>
          <div className="mj-discard-hint">
            <button
              type="button"
              className="mg-btn is-gold"
              disabled={!isMyPlayTurn || !selectedTileId}
              onClick={() => {
                if (!isMyPlayTurn || !selectedTileId) return;
                moves.discardTile(selectedTileId);
                setSelectedTileId(null);
              }}
            >
              {isMyPlayTurn ? (selectedTileId ? '打出此牌' : '点击选牌') : '等待回合'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
