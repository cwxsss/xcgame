import React, { useMemo, useState } from 'react';
import { FullscreenButton } from '../../shared/FullscreenButton';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import { VoiceSpeakerBadge } from '../../shared/VoiceSpeakerBadge';
import { LOVE_CARDS } from './love-letter';

const TARGET_TOKENS = { 2: 7, 3: 5, 4: 4 };

const ROLE_META = {
  1: { emblem: '⚔️', total: 5, accent: '#475569' },
  2: { emblem: '🕯️', total: 2, accent: '#0f766e' },
  3: { emblem: '🛡️', total: 2, accent: '#92400e' },
  4: { emblem: '🕊️', total: 2, accent: '#1d4ed8' },
  5: { emblem: '👑', total: 2, accent: '#6d28d9' },
  6: { emblem: '🏰', total: 1, accent: '#b45309' },
  7: { emblem: '💎', total: 1, accent: '#be185d' },
  8: { emblem: '🌹', total: 1, accent: '#b91c1c' },
};

function LoveParchmentCard({
  value,
  selected = false,
  disabled = false,
  mini = false,
  onClick,
}) {
  const info = LOVE_CARDS[value];
  const meta = ROLE_META[value] || { emblem: '💌', accent: '#991b1b' };
  if (mini) {
    return (
      <span
        className="ll-mini-card"
        style={{ '--ll-accent': meta.accent }}
        title={`${value} · ${info?.name}：${info?.desc || ''}`}
      >
        <span className="ll-mini-seal">{value}</span>
        <span className="ll-mini-emblem" aria-hidden="true">
          {meta.emblem}
        </span>
        <span className="ll-mini-name">{info?.name}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`ll-parchment-card${selected ? ' is-selected' : ''}`}
      style={{ '--ll-accent': meta.accent }}
      disabled={disabled}
      onClick={onClick}
    >
      <div className="ll-card-frame">
        <div className="ll-card-header">
          <span className="ll-wax-seal">{value}</span>
          <strong className="ll-card-title">{info?.name}</strong>
          <span className="ll-card-count-tag">×{meta.total}</span>
        </div>
        <div className="ll-card-crest" aria-hidden="true">
          <span>{meta.emblem}</span>
        </div>
        <p className="ll-card-desc">{info?.desc}</p>
      </div>
    </button>
  );
}

export function LoveLetterBoard({
  G,
  ctx,
  moves,
  playerID,
  matchData,
  isActive,
  isConnected,
  onStartWithAI,
  startingWithAI,
}) {
  const [selectedIdx, setSelectedIdx] = useState(null);
  const [targetId, setTargetId] = useState('');
  const [guessVal, setGuessVal] = useState('2');
  const [showRef, setShowRef] = useState(false);

  const myId = String(playerID);
  const me = G.players?.[Number(myId)];

  const remainingByRank = useMemo(() => {
    const counts = {};
    for (let r = 1; r <= 8; r++) counts[r] = ROLE_META[r].total;
    for (const v of G.faceUpBurn ?? [])
      counts[v] = Math.max(0, (counts[v] ?? 0) - 1);
    for (const p of G.players ?? []) {
      for (const v of p.discarded ?? [])
        counts[v] = Math.max(0, (counts[v] ?? 0) - 1);
    }
    for (const v of me?.hand ?? [])
      counts[v] = Math.max(0, (counts[v] ?? 0) - 1);
    return counts;
  }, [G.faceUpBurn, G.players, me?.hand]);

  if (!G.started) {
    return (
      <SharedGameLobby
        title="情书"
        subtitle="2–4 人宫廷推理卡牌 · 先集齐好感蜡封获胜"
        symbol="💌"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
      />
    );
  }

  const isMyTurn =
    !ctx.gameover &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId;
  const targetScore = TARGET_TOKENS[ctx.numPlayers] ?? 4;

  const chosenCard = selectedIdx !== null ? me.hand[selectedIdx] : null;
  const otherCard =
    selectedIdx !== null ? me.hand[selectedIdx === 0 ? 1 : 0] : null;
  const countessBlocked =
    (chosenCard === 5 || chosenCard === 6) && otherCard === 7;

  const needTarget = chosenCard && [1, 2, 3, 5, 6].includes(chosenCard);
  const validTargets = G.players.filter((p) => {
    if (p.eliminated) return false;
    if (chosenCard === 5) return p.id === myId || !p.handmaid;
    return p.id !== myId && !p.handmaid;
  });
  const validTargetIds = new Set(validTargets.map((t) => t.id));
  const canEmptyPlay =
    chosenCard && chosenCard !== 5 && validTargets.length === 0;

  function confirmPlay() {
    if (!isMyTurn || selectedIdx === null || countessBlocked) return;
    if (needTarget && !canEmptyPlay && !targetId) return;
    moves.playCard(
      selectedIdx,
      canEmptyPlay ? myId : targetId || myId,
      Number(guessVal),
    );
    setSelectedIdx(null);
    setTargetId('');
  }

  return (
    <div className="mg-board-wrap ll-arena">
      <div className="ll-top-bar">
        <div className="ll-top-left">
          <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
            {isConnected ? '在线' : '重连中'}
          </span>
          <span className="ll-turn-badge">
            第 <b>{G.round}</b> 局 · 轮到{' '}
            <b>{playerNameFromMatch(matchData, ctx.currentPlayer)}</b>
          </span>
        </div>
        <div className="ll-top-right">
          <span className="ll-goal-pill">目标 {targetScore} 💌</span>
          <button
            type="button"
            className={`ll-ref-btn${showRef ? ' is-active' : ''}`}
            onClick={() => setShowRef((v) => !v)}
          >
            📜 角色速查
          </button>
          <FullscreenButton />
        </div>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
        resultRows={[...G.players]
          .sort((a, b) => b.tokens - a.tokens)
          .map((p) => ({
            id: p.id,
            name: playerNameFromMatch(matchData, p.id),
            detail: `${p.tokens} 好感标记${p.eliminated ? ' · 淘汰' : ''}`,
          }))}
      />

      {showRef && (
        <div className="ll-ref-drawer" aria-label="角色张数速查表">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((r) => (
            <div key={r} className="ll-ref-item">
              <span className="ll-ref-emblem">{ROLE_META[r].emblem}</span>
              <div className="ll-ref-meta">
                <strong>
                  {r}·{LOVE_CARDS[r].name}
                </strong>
                <small>
                  共{ROLE_META[r].total}张 · 未知余<b>{remainingByRank[r]}</b>
                </small>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="ll-peek-slot">
        {me.peek ? (
          <div className="ll-peek-banner" role="status">
            👁️ 牧师偷看结果：
            <b>{playerNameFromMatch(matchData, me.peek.targetId)}</b> 的手牌是{' '}
            <strong>
              【{me.peek.card} · {LOVE_CARDS[me.peek.card]?.name}】
            </strong>
          </div>
        ) : null}
      </div>

      <section className="ll-royal-table">
        <div className="ll-center-deck-row">
          <div className="ll-deck-stack" title="剩余牌库">
            <div className="ll-deck-card">
              <span>💌</span>
              <b>余 {G.drawPileCount} 张</b>
            </div>
            <div className="ll-burn-hidden" title="每局暗置扣底 1 张牌">
              <span>🗝️</span>
              <small>神秘底牌</small>
            </div>
          </div>

          {G.faceUpBurn?.length > 0 && (
            <div className="ll-burn-tray">
              <span className="ll-burn-label">二人局明置弃牌</span>
              <div className="ll-burn-cards">
                {G.faceUpBurn.map((v, i) => (
                  <LoveParchmentCard key={i} value={v} mini />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="ll-seats-grid">
          {G.players.map((p) => {
            const isCurrent = String(ctx.currentPlayer) === p.id;
            const canPickAsTarget =
              isMyTurn &&
              needTarget &&
              !canEmptyPlay &&
              validTargetIds.has(p.id);
            const isTargetPicked = targetId === p.id;
            return (
              <div
                key={p.id}
                role={canPickAsTarget ? 'button' : undefined}
                tabIndex={canPickAsTarget ? 0 : undefined}
                onClick={canPickAsTarget ? () => setTargetId(p.id) : undefined}
                className={`ll-seat-card${isCurrent ? ' is-current' : ''}${p.eliminated ? ' is-out' : ''}${p.id === myId ? ' is-self' : ''}${canPickAsTarget ? ' is-targetable' : ''}${isTargetPicked ? ' is-target-picked' : ''}`}
              >
                <div className="ll-seat-top">
                  <strong>
                    {playerNameFromMatch(matchData, p.id)}
                    <VoiceSpeakerBadge id={p.id} />
                    {p.id === myId ? '（你）' : ''}
                  </strong>
                  <span className="ll-seat-tokens">
                    {'💌'.repeat(p.tokens)}{' '}
                    <b>
                      {p.tokens}/{targetScore}
                    </b>
                  </span>
                </div>

                <div className="ll-seat-mid">
                  {p.eliminated ? (
                    <span className="ll-badge is-out">✖ 已出局</span>
                  ) : (
                    <div className="ll-hand-backs">
                      {Array.from({ length: p.handCount }, (_, i) => (
                        <span
                          key={i}
                          className="ll-card-back"
                          aria-hidden="true"
                        >
                          💌
                        </span>
                      ))}
                      <span className="ll-hand-cnt">手牌 {p.handCount}</span>
                    </div>
                  )}
                  {p.handmaid && (
                    <span className="ll-badge is-shield">🛡️ 侍女保护</span>
                  )}
                  {canPickAsTarget && (
                    <span className="ll-pick-hint">
                      {isTargetPicked ? '✓ 已选目标' : '点击选为目标'}
                    </span>
                  )}
                </div>

                <div className="ll-seat-discards">
                  {p.discarded.length === 0 ? (
                    <span className="ll-no-discard">暂未出牌</span>
                  ) : (
                    p.discarded.map((v, i) => (
                      <LoveParchmentCard key={i} value={v} mini />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="ll-hand-dock">
        <div className="ll-dock-head">
          <span>
            {me.eliminated
              ? '本局已出局（观战中）'
              : ctx.gameover
                ? '对局已结束'
                : '我的手牌（点击选择要寄出的信件）'}
          </span>
        </div>
        <div className="ll-hand-cards">
          {me.eliminated ? (
            <span className="ll-eliminated-note">
              ✖ 您在本局已被淘汰，请等待其他玩家决出胜负
            </span>
          ) : (
            me.hand.map((val, idx) => (
              <LoveParchmentCard
                key={`${val}-${idx}`}
                value={val}
                selected={selectedIdx === idx}
                disabled={!isMyTurn}
                onClick={() => {
                  setSelectedIdx(selectedIdx === idx ? null : idx);
                  setTargetId('');
                }}
              />
            ))
          )}
        </div>

        <div className="ll-action-slot">
          {!me.eliminated &&
          !ctx.gameover &&
          isMyTurn &&
          selectedIdx !== null ? (
            countessBlocked ? (
              <span className="ll-warn-pill">
                ⚠️ 手中有国王(6)或王子(5)时，必须打出【7 · 伯爵夫人】！
              </span>
            ) : (
              <div className="ll-action-controls">
                {needTarget && !canEmptyPlay && (
                  <div className="ll-target-row">
                    <span>目标：</span>
                    {validTargets.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        className={`ll-choice-btn${targetId === t.id ? ' is-active' : ''}`}
                        onClick={() => setTargetId(t.id)}
                      >
                        {playerNameFromMatch(matchData, t.id)}
                        {t.id === myId ? '(自己)' : ''}
                      </button>
                    ))}
                  </div>
                )}
                {canEmptyPlay && (
                  <span className="ll-warn-pill">
                    对手均受侍女保护，此牌将空打无效果
                  </span>
                )}
                {chosenCard === 1 && !canEmptyPlay && (
                  <div className="ll-guess-row">
                    <span>猜测手牌：</span>
                    <div className="ll-guess-pills">
                      {[2, 3, 4, 5, 6, 7, 8].map((v) => (
                        <button
                          key={v}
                          type="button"
                          className={`ll-guess-btn${guessVal === String(v) ? ' is-active' : ''}`}
                          onClick={() => setGuessVal(String(v))}
                        >
                          {v}·{LOVE_CARDS[v].name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  className="ll-confirm-btn"
                  disabled={needTarget && !canEmptyPlay && !targetId}
                  onClick={confirmPlay}
                >
                  💌 打出【{LOVE_CARDS[chosenCard]?.name}】
                </button>
              </div>
            )
          ) : (
            <span className="ll-wait-text">
              {me.eliminated
                ? '观战等待本局结算…'
                : ctx.gameover
                  ? '本局对局已结束'
                  : isMyTurn
                    ? '请选择一张手牌打出'
                    : '等待其他玩家行动…'}
            </span>
          )}
        </div>
      </section>

      <div className="ll-chronicle-log">
        {G.roundLog?.length > 0 ? (
          G.roundLog.slice(0, 5).map((item, idx) => (
            <div key={idx} className="ll-log-item">
              {item}
            </div>
          ))
        ) : (
          <div className="ll-log-item">等待对局记录…</div>
        )}
      </div>
    </div>
  );
}
