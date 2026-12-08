import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { evaluateNiuNiu } from './niuniu';
import { playAudioFile, playNiuVoice, useGameBgm } from './gameAudio';

function playNiuSound(kind) {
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
    const notes =
      kind === 'niuniu' || kind === 'win'
        ? [523.25, 659.25, 783.99, 1046.5]
        : kind === 'rob'
          ? [587.33, 783.99]
          : [523.25];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'niuniu' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.055);
      gain.gain.setValueAtTime(0.001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.055 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.18);
    });
    window.setTimeout(() => ctx.close().catch(() => {}), 500);
  } catch {
    // 忽略音频异常
  }
}

function getNiuCowImage(power) {
  if (power == null) return null;
  const idx = Math.min(13, Math.max(1, power >= 12 ? power - 1 : power + 1));
  return `/images/niuniu/cow_${idx}.png`;
}

function NiuCard({ card, hidden = false, highlight = false, mini = false, overlap = false }) {
  if (hidden || !card) {
    return (
      <span
        className={`nn-poker-card is-back${mini ? ' is-mini' : ''}${overlap ? ' is-overlap' : ''}`}
        aria-label="暗牌"
      />
    );
  }
  return (
    <span
      className={`nn-poker-card${card.red ? ' is-red' : ' is-black'}${highlight ? ' is-highlight' : ''}${mini ? ' is-mini' : ''}${overlap ? ' is-overlap' : ''}`}
    >
      <span className="nn-poker-corner">
        <b>{card.label}</b>
        <i>{card.suit}</i>
      </span>
      <span className="nn-poker-pip" aria-hidden="true">
        {card.suit}
      </span>
    </span>
  );
}

export function NiuNiuBoard({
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
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now);
  const prevSeqRef = useRef(G.actionSeq ?? 0);
  const lastTickRef = useRef(null);

  useGameBgm('/audio/niuniu/bg.mp3', soundOn && G.started && !ctx.gameover);

  useEffect(() => {
    const seq = G.actionSeq ?? 0;
    if (seq > prevSeqRef.current && soundOn && G.lastSoundKind) {
      if (G.lastSoundKind === 'win' && G.winners) {
        const iWon = Array.isArray(G.winners) && G.winners.includes(myId);
        playAudioFile(iWon ? '/audio/niuniu/win.mp3' : '/audio/niuniu/lose.mp3', {
          volume: 0.85,
          onFallback: () => playNiuSound('win'),
        });
      } else if (G.lastSoundKind === 'niuniu' || G.lastSoundKind === 'show') {
        const shownPower =
          me?.niuResult?.power ??
          G.players?.find((p) => p?.shown && p?.niuResult)?.niuResult?.power;
        playNiuVoice({
          kind: G.lastSoundKind,
          power: shownPower,
          onFallback: () => playNiuSound(G.lastSoundKind),
        });
      } else {
        playNiuVoice({
          kind: G.lastSoundKind,
          onFallback: () => playNiuSound(G.lastSoundKind),
        });
      }
    }
    prevSeqRef.current = seq;
  }, [G.actionSeq, G.lastSoundKind, G.winners, G.players, me?.niuResult?.power, soundOn, myId]);

  const endsAt = G.actionClock?.endsAt ?? null;
  useEffect(() => {
    if (!G.started || ctx.gameover || G.stage === 'settle' || !endsAt) return undefined;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [G.started, ctx.gameover, G.stage, endsAt]);

  const myNeedsAct =
    G.started &&
    !ctx.gameover &&
    isActive &&
    isConnected &&
    ((G.stage === 'rob' && me?.robMult == null) ||
      (G.stage === 'bet' && myId !== G.banker && me?.betMult == null) ||
      (G.stage === 'show' && !me?.shown));

  useEffect(() => {
    if (!soundOn || !myNeedsAct || !endsAt) {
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
        playNiuSound(sec === 1 ? 'tickFinal' : 'tick');
      }
    };
    check();
    const id = window.setInterval(check, 200);
    return () => window.clearInterval(id);
  }, [soundOn, myNeedsAct, endsAt]);

  const myPreviewNiu = useMemo(() => {
    if (me?.hand?.length === 5) return evaluateNiuNiu(me.hand);
    return null;
  }, [me?.hand]);

  if (!G.started) {
    return (
      <SharedGameLobby
        title="抢庄牛牛"
        subtitle="2–6 人经典抢庄牛牛 · 看前4张抢庄，第5张比牛"
        symbol="🐂"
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
            <span>对局局数</span>
            <div className="xq-time-pills">
              {[5, 8, 12].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={G.maxRounds === r ? 'is-active' : ''}
                  disabled={myId !== '0' || !isConnected}
                  onClick={() => moves.setRounds?.(r)}
                >
                  {r} 局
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
    endsAt != null && !ctx.gameover && G.stage !== 'settle'
      ? Math.min(G.actionSeconds ?? 20, Math.max(0, Math.ceil((endsAt - now) / 1000)))
      : null;
  const highlightSet = new Set(myPreviewNiu?.groupIds ?? []);

  const totalPlayers = G.players.length;
  const myIdx = Number(myId);
  const opponents = [];
  for (let off = 1; off < totalPlayers; off++) {
    opponents.push(G.players[(myIdx + off) % totalPlayers]);
  }
  const slotNames =
    opponents.length <= 1
      ? ['pos-top-center']
      : opponents.length === 2
        ? ['pos-top-left', 'pos-top-right']
        : opponents.length === 3
          ? ['pos-left', 'pos-top-center', 'pos-right']
          : opponents.length === 4
            ? ['pos-left', 'pos-top-left', 'pos-top-right', 'pos-right']
            : ['pos-right', 'pos-top-right', 'pos-top-center', 'pos-top-left', 'pos-left'];

  return (
    <div className="mg-board-wrap nn-arena">
      <div className="gd-top-bar nn-top-hud">
        <div className="gd-level-pills">
          <span className="gd-round-badge">
            抢庄牛牛 · 第 <b>{G.round}/{G.maxRounds}</b> 局
          </span>
          {G.banker != null && (
            <span className="mg-pill is-gold">
              👑 庄：{displayName(G.banker)} (×{G.bankerMult})
            </span>
          )}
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

      <section className="nn-ring-stage">
        <div className="nn-center-hub">
          <div className="nn-notice-pill">{G.lastAction || '请抢庄'}</div>
          {G.stage === 'settle' && !ctx.gameover && (
            <div className="nn-settle-cta">
              <span>第 {G.round} 局结算完成</span>
              {myId === '0' && (
                <button
                  type="button"
                  className="mg-btn is-gold"
                  onClick={() => moves.nextRound()}
                >
                  下一局 ({G.round + 1}/{G.maxRounds})
                </button>
              )}
            </div>
          )}
        </div>

        {opponents.map((p, sIdx) => {
          const isBanker = G.banker === p.id;
          const pHighlight = new Set(p.niuResult?.groupIds ?? []);
          const cowImg = p.niuResult ? getNiuCowImage(p.niuResult.power) : null;
          const posClass = slotNames[sIdx] || 'pos-top-center';
          return (
            <div
              key={p.id}
              className={`nn-ring-seat ${posClass}${isBanker ? ' is-banker' : ''}`}
            >
              <div className="nn-seat-profile">
                <div className="nn-seat-avatar">
                  <span>{G.bots?.includes(p.id) ? '🤖' : '👤'}</span>
                  {isBanker && (
                    <img
                      className="nn-banker-icon"
                      src="/images/niuniu/banker_icon.png"
                      alt="庄"
                      draggable={false}
                    />
                  )}
                </div>
                <div className="nn-seat-info">
                  <strong>{displayName(p.id)}</strong>
                  <span className="nn-score-val">{p.score}分</span>
                </div>
                {G.stage === 'rob' && p.robMult != null && (
                  <span className={`nn-chip-tag${p.robMult > 0 ? ' is-gold' : ''}`}>
                    {p.robMult === 0 ? '不抢' : `抢×${p.robMult}`}
                  </span>
                )}
                {G.stage === 'bet' && !isBanker && p.betMult != null && (
                  <span className="nn-chip-tag is-gold">
                    <img src="/images/niuniu/bet_gold.png" alt="" draggable={false} />
                    ×{p.betMult}
                  </span>
                )}
                {G.stage === 'settle' && (
                  <span className={`nn-delta-badge ${p.roundDelta >= 0 ? 'is-win' : 'is-lose'}`}>
                    {p.roundDelta >= 0 ? `+${p.roundDelta}` : p.roundDelta}
                  </span>
                )}
              </div>

              <div className="nn-seat-hand-wrap">
                <div className="nn-seat-cards-fan">
                  {Array.from({ length: 5 }, (_, idx) => {
                    const card = p.hand?.[idx];
                    return (
                      <NiuCard
                        key={idx}
                        card={card}
                        hidden={!card}
                        highlight={card && pHighlight.has(card.id)}
                        mini
                        overlap={idx > 0}
                      />
                    );
                  })}
                </div>
                {cowImg && (
                  <img
                    className="nn-cow-badge is-mini"
                    src={cowImg}
                    alt={p.niuResult.name}
                    draggable={false}
                  />
                )}
              </div>
            </div>
          );
        })}
      </section>

      <section className="nn-my-dock">
        <div className="nn-my-hand-stage">
          <div className="nn-my-profile">
            <div className="nn-seat-avatar is-me">
              <span>🀄</span>
              {G.banker === myId && (
                <img
                  className="nn-banker-icon"
                  src="/images/niuniu/banker_icon.png"
                  alt="庄"
                  draggable={false}
                />
              )}
            </div>
            <div className="nn-seat-info">
              <strong>我</strong>
              <span className="nn-score-val">{me.score}分</span>
            </div>
            {G.stage === 'settle' && (
              <span className={`nn-delta-badge ${me.roundDelta >= 0 ? 'is-win' : 'is-lose'}`}>
                {me.roundDelta >= 0 ? `+${me.roundDelta}` : me.roundDelta}
              </span>
            )}
          </div>

          <div className="nn-my-cards-wrap">
            <div className="nn-my-cards">
              {Array.from({ length: 5 }, (_, idx) => {
                const card = me.hand?.[idx];
                return (
                  <NiuCard
                    key={idx}
                    card={card}
                    hidden={!card}
                    highlight={card && highlightSet.has(card.id)}
                    overlap={idx > 0}
                  />
                );
              })}
            </div>
            {myPreviewNiu && (
              <img
                className="nn-cow-badge is-me"
                src={getNiuCowImage(myPreviewNiu.power)}
                alt={myPreviewNiu.name}
                draggable={false}
              />
            )}
          </div>
        </div>

        <div className="nn-actions-row">
          {G.stage === 'rob' && me.robMult == null && (
            <>
              {[0, 1, 2, 3].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`nn-act-btn${m === 0 ? '' : ' is-gold'}`}
                  disabled={!isActive || !isConnected}
                  onClick={() => moves.chooseRob(m)}
                >
                  {m === 0 ? '不抢' : `抢 ${m} 倍`}
                </button>
              ))}
            </>
          )}
          {G.stage === 'bet' && myId !== G.banker && me.betMult == null && (
            <>
              {[1, 2, 3, 5].map((m) => (
                <button
                  key={m}
                  type="button"
                  className="nn-act-btn is-gold"
                  disabled={!isActive || !isConnected}
                  onClick={() => moves.chooseBet(m)}
                >
                  下注 {m} 倍
                </button>
              ))}
            </>
          )}
          {G.stage === 'show' && !me.shown && (
            <button
              type="button"
              className="nn-act-btn is-gold"
              disabled={!isActive || !isConnected}
              onClick={() => moves.showCards()}
            >
              亮牌（{myPreviewNiu?.name ?? '开牌'}）
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
