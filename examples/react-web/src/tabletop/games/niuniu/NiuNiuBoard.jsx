import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FullscreenButton } from '../../shared/FullscreenButton';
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
import { evaluateNiuNiu } from './niuniu';
import { playAudioFile, useGameBgm } from '../../shared/gameAudio';
import { getGameAudioVolume } from '../../gameAudioMix';
import { playNiuVoice } from './audio';

function playNiuSound(kind) {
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
      gain.gain.exponentialRampToValueAtTime(0.075 * mix, now + 0.01);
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
      gain.gain.exponentialRampToValueAtTime(
        0.055 * mix,
        now + idx * 0.055 + 0.015,
      );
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

function NiuCard({
  card,
  hidden = false,
  highlight = false,
  mini = false,
  overlap = false,
  onClick,
}) {
  if (hidden || !card) {
    return (
      <span
        className={`nn-poker-card is-back${mini ? ' is-mini' : ''}${overlap ? ' is-overlap' : ''}${onClick ? ' is-clickable' : ''}`}
        aria-label={onClick ? '点击翻开暗牌' : '暗牌'}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={
          onClick
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onClick();
                }
              }
            : undefined
        }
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
  const [revealedSlots, setRevealedSlots] = useState(() => new Set());
  const prevSeqRef = useRef(G.actionSeq ?? 0);
  const lastTickRef = useRef(null);

  useEffect(() => {
    setRevealedSlots(new Set());
  }, [G.round, G.started]);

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

  const { toastVisible: turnToastVisible, progress: turnProgress } = useTurnCue({
    active: myNeedsAct,
    endsAt: G.started && !ctx.gameover && G.stage !== 'settle' ? endsAt : null,
    actionSeconds: G.actionSeconds ?? 20,
    now,
  });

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

  const rules = G.rules ?? {
    dealMode: 'four',
    multMode: 'classic',
    specialTypes: true,
    maxRob: 3,
    baseScore: 10,
    allowPush: true,
  };

  const myPreviewNiu = useMemo(() => {
    if (me?.hand?.length === 5) return evaluateNiuNiu(me.hand, rules);
    return null;
  }, [me?.hand, rules]);

  if (!G.started) {
    const canEdit = myId === '0' && isConnected;
    const modeLabel =
      rules.dealMode === 'five_blind'
        ? '五张全暗盲抢'
        : rules.dealMode === 'rotate'
          ? '轮流坐庄'
          : '明牌抢庄(看4张)';
    return (
      <SharedGameLobby
        title="抢庄牛牛"
        subtitle={`2–6 人 · ${modeLabel} · 底分 ${rules.baseScore} 分`}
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
            <span>玩法模式</span>
            <div className="xq-time-pills">
              {[
                { val: 'four', label: '看4张抢庄' },
                { val: 'five_blind', label: '5张全暗抢庄' },
                { val: 'rotate', label: '轮流坐庄' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={rules.dealMode === opt.val ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRules?.({ dealMode: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="xq-lobby-time-row">
            <span>翻倍规则</span>
            <div className="xq-time-pills">
              {[
                { val: 'classic', label: '经典倍数' },
                { val: 'high', label: '加大倍数' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={rules.multMode === opt.val ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRules?.({ multMode: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="xq-lobby-time-row">
            <span>特殊牌型</span>
            <div className="xq-time-pills">
              {[
                { val: true, label: '开启(五花/炸弹/五小)' },
                { val: false, label: '仅算到牛牛' },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  className={rules.specialTypes === opt.val ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRules?.({ specialTypes: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {rules.dealMode !== 'rotate' && (
            <div className="xq-lobby-time-row">
              <span>最大抢庄</span>
              <div className="xq-time-pills">
                {[1, 3, 4].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={rules.maxRob === m ? 'is-active' : ''}
                    disabled={!canEdit}
                    onClick={() => moves.setRules?.({ maxRob: m })}
                  >
                    最高 {m} 倍
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="xq-lobby-time-row">
            <span>基础底分</span>
            <div className="xq-time-pills">
              {[1, 5, 10].map((b) => (
                <button
                  key={b}
                  type="button"
                  className={rules.baseScore === b ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRules?.({ baseScore: b })}
                >
                  {b} 分
                </button>
              ))}
            </div>
          </div>

          <div className="xq-lobby-time-row">
            <span>闲家推注</span>
            <div className="xq-time-pills">
              {[
                { val: true, label: '赢后可推注(×8)' },
                { val: false, label: '关闭推注' },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  className={rules.allowPush === opt.val ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRules?.({ allowPush: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="xq-lobby-time-row">
            <span>对局局数</span>
            <div className="xq-time-pills">
              {[5, 8, 12, 16].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={G.maxRounds === r ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRounds?.(r)}
                >
                  {r} 局
                </button>
              ))}
            </div>
          </div>

          <div className="xq-lobby-time-row">
            <span>每步限时</span>
            <div className="xq-time-pills">
              {[
                { val: 15, label: '15秒' },
                { val: 20, label: '20秒' },
                { val: 30, label: '30秒' },
                { val: 0, label: '不限' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={G.actionSeconds === opt.val ? 'is-active' : ''}
                  disabled={!canEdit}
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
    <div className={`mg-board-wrap nn-arena${myNeedsAct ? ' is-my-turn' : ''}`}>
      <TurnCueToast visible={turnToastVisible} />
      <div className="gd-top-bar nn-top-hud">
        <div className="gd-level-pills">
          <span className="gd-round-badge">
            抢庄牛牛 · 第{' '}
            <b>
              {G.round}/{G.maxRounds}
            </b>{' '}
            局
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
          <FullscreenButton />
        </div>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRematch={onRematch}
        rematchBusy={rematchBusy}
        rematchError={rematchError}
        resultRows={[...G.players]
          .sort((a, b) => b.score - a.score)
          .map((p) => ({
            id: p.id,
            name: displayName(p.id),
            detail: `${p.score ?? 0} 分${p.niuResult?.label ? ` · ${p.niuResult.label}` : ''}`,
          }))}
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
                const needBlindPeep =
                  rules.dealMode === 'five_blind' &&
                  G.stage === 'show' &&
                  !me.shown &&
                  !revealedSlots.has(idx);
                return (
                  <NiuCard
                    key={idx}
                    card={card}
                    hidden={!card || needBlindPeep}
                    highlight={card && !needBlindPeep && highlightSet.has(card.id)}
                    overlap={idx > 0}
                    onClick={
                      needBlindPeep && card
                        ? () =>
                            setRevealedSlots((prev) => {
                              const next = new Set(prev);
                              next.add(idx);
                              return next;
                            })
                        : undefined
                    }
                  />
                );
              })}
            </div>
            {myPreviewNiu &&
              (rules.dealMode !== 'five_blind' || me.shown || revealedSlots.size >= 5) && (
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
              {Array.from({ length: (rules.maxRob ?? 3) + 1 }, (_, m) => (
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
              {(rules.allowPush ?? true) && me.canPush && (
                <button
                  type="button"
                  className="nn-act-btn is-gold"
                  disabled={!isActive || !isConnected}
                  onClick={() => moves.chooseBet(8)}
                >
                  🔥 推注 ×8
                </button>
              )}
            </>
          )}
          {G.stage === 'show' && !me.shown && (
            <>
              {rules.dealMode === 'five_blind' && revealedSlots.size < 5 && (
                <button
                  type="button"
                  className="nn-act-btn"
                  onClick={() => setRevealedSlots(new Set([0, 1, 2, 3, 4]))}
                >
                  翻开全部
                </button>
              )}
              <button
                type="button"
                className="nn-act-btn is-gold"
                disabled={!isActive || !isConnected}
                onClick={() => moves.showCards()}
              >
                亮牌（{myPreviewNiu?.name ?? '开牌'}）
              </button>
            </>
          )}
        </div>
      </section>
      <TurnProgressBar progress={turnProgress} />
    </div>
  );
}
