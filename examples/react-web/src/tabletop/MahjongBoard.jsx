import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { evaluateMahjongWin, getWaitingTiles } from './mahjong';
import mjChiUrl from './assets/niuma/mj_btn_chi.png';
import mjPengUrl from './assets/niuma/mj_btn_peng.png';
import mjGangUrl from './assets/niuma/mj_btn_gang.png';
import mjHuUrl from './assets/niuma/mj_btn_hu.png';
import mjGuoUrl from './assets/niuma/mj_btn_guo.png';

const mjBtnUrls = {
  chi: mjChiUrl,
  peng: mjPengUrl,
  gang: mjGangUrl,
  hu: mjHuUrl,
  guo: mjGuoUrl,
};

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

function MjTile({
  tile,
  selected = false,
  isNew = false,
  mini = false,
  onClick,
  disabled = false,
}) {
  const colorClass =
    tile.suit === 'm'
      ? 'is-wan'
      : tile.suit === 's'
        ? 'is-tiao'
        : tile.suit === 'p'
          ? 'is-tong'
          : 'is-zi';
  const topText = tile.suit === 'z' ? tile.label : String(tile.rank);
  const subText =
    tile.suit === 'm'
      ? '万'
      : tile.suit === 's'
        ? '条'
        : tile.suit === 'p'
          ? '筒'
          : '';
  return (
    <button
      type="button"
      className={`mj-tile ${colorClass}${selected ? ' is-selected' : ''}${isNew ? ' is-new' : ''}${mini ? ' is-mini' : ''}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={tile.label}
    >
      <span className="mj-tile-top">{topText}</span>
      {subText && <span className="mj-tile-sub">{subText}</span>}
    </button>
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

  useEffect(() => {
    setSelectedTileId(null);
  }, [ctx.turn, G.stage, G.started]);

  useEffect(() => {
    const seq = G.actionSeq ?? 0;
    if (seq > prevSeqRef.current && soundOn && G.lastSoundKind) {
      playMjSound(G.lastSoundKind);
    }
    prevSeqRef.current = seq;
  }, [G.actionSeq, G.lastSoundKind, soundOn]);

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

  function renderSeatInfo(p) {
    const isTurn = !ctx.gameover && G.stage === 'play' && String(ctx.currentPlayer) === p.id;
    return (
      <div className={`mj-seat-box${isTurn ? ' is-current' : ''}`}>
        <div className="mj-seat-head">
          <strong>
            {p.id === '0' ? '庄 · ' : ''}
            {displayName(p.id)}
          </strong>
          <span>余 {p.handCount} 张</span>
        </div>
        {p.melds?.length > 0 && (
          <div className="mj-seat-melds">
            {p.melds.map((m, idx) => (
              <span key={idx} className="mj-meld-chip">
                {m.tiles.map((t, i) => (
                  <MjTile key={i} tile={t} mini disabled />
                ))}
              </span>
            ))}
          </div>
        )}
        <div className="mj-river">
          {p.discards?.map((t, idx) => {
            const isLatest =
              G.pendingDiscard?.playerID === p.id && idx === p.discards.length - 1;
            return (
              <MjTile
                key={`${t.id}-${idx}`}
                tile={t}
                mini
                isNew={isLatest}
                disabled
              />
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="mg-board-wrap mj-arena">
      <div className="gd-top-bar">
        <div className="gd-level-pills">
          <span className="gd-round-badge">
            经典麻将 · 余牌山 <b>{G.wallCount}</b> 张
          </span>
          <span className="mg-pill">我的积分 {me.score}</span>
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
        <div className="mj-notice-pill">{G.lastAction}</div>
        <div className="mj-top-seat">{renderSeatInfo(oppTop)}</div>
        <div className="mj-mid-seats">
          {renderSeatInfo(oppLeft)}
          <div className="mj-center-discard">
            {G.pendingDiscard?.tile ? (
              <div className="mj-focus-tile">
                <small>{displayName(G.pendingDiscard.playerID)} 打出</small>
                <MjTile tile={G.pendingDiscard.tile} isNew disabled />
              </div>
            ) : (
              <span className="mj-center-hint">
                {isMyPlayTurn ? '请出牌（点击选牌，再点一次打出）' : '等待出牌…'}
              </span>
            )}
          </div>
          {renderSeatInfo(oppRight)}
        </div>
      </section>

      {(myClaims || selfWinInfo || selfGangCodes.length > 0) && (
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
              className="mj-img-btn"
              onClick={() => moves.respondClaim('hu')}
              aria-label="胡"
            >
              <img src={mjBtnUrls.hu} alt="胡" />
            </button>
          )}
          {myClaims?.includes('gang') && (
            <button
              type="button"
              className="mj-img-btn"
              onClick={() => moves.respondClaim('gang')}
              aria-label="明杠"
            >
              <img src={mjBtnUrls.gang} alt="杠" />
            </button>
          )}
          {myClaims?.includes('peng') && (
            <button
              type="button"
              className="mj-img-btn"
              onClick={() => moves.respondClaim('peng')}
              aria-label="碰"
            >
              <img src={mjBtnUrls.peng} alt="碰" />
            </button>
          )}
          {myClaims?.includes('chi') && (
            <button
              type="button"
              className="mj-img-btn"
              onClick={() => moves.respondClaim('chi')}
              aria-label="吃"
            >
              <img src={mjBtnUrls.chi} alt="吃" />
            </button>
          )}
          {myClaims && (
            <button
              type="button"
              className="mj-img-btn"
              onClick={() => moves.respondClaim('pass')}
              aria-label="过"
            >
              <img src={mjBtnUrls.guo} alt="过" />
            </button>
          )}
        </div>
      )}

      {tingPreview.length > 0 && (
        <div className="mj-ting-strip">
          <span>听牌提示：</span>
          {tingPreview.map((w) => (
            <em key={w.code} className="mj-ting-chip">
              {w.shortLabel}
            </em>
          ))}
        </div>
      )}

      <section className="mj-my-dock" aria-label="我的麻将手牌">
        {me.melds?.length > 0 && (
          <div className="mj-my-melds">
            {me.melds.map((m, idx) => (
              <span key={idx} className="mj-meld-chip">
                {m.tiles.map((t, i) => (
                  <MjTile key={i} tile={t} mini disabled />
                ))}
              </span>
            ))}
          </div>
        )}
        <div className="mj-my-hand">
          {me.hand.map((t) => {
            const isSelected = selectedTileId === t.id;
            const isNew = me.lastDrawnId === t.id;
            return (
              <MjTile
                key={t.id}
                tile={t}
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
        {isMyPlayTurn && selectedTileId && (
          <div className="mj-discard-hint">
            <button
              type="button"
              className="mg-btn is-gold"
              onClick={() => {
                moves.discardTile(selectedTileId);
                setSelectedTileId(null);
              }}
            >
              打出选中的牌
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
