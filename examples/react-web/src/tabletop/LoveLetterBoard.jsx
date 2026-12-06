import React, { useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { LOVE_CARDS } from './love-letter';

const TARGET_TOKENS = { 2: 7, 3: 5, 4: 4 };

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

  if (!G.started) {
    return (
      <SharedGameLobby
        title="情书"
        subtitle="2–4 人推理卡牌 · 先集齐好感标记获胜"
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

  const myId = String(playerID);
  const me = G.players[Number(myId)];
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
    <div className="mg-board-wrap">
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-status-text">
          第 {G.round} 局 · 轮到 {playerNameFromMatch(matchData, ctx.currentPlayer)}
        </span>
        <span className="mg-pill">牌库余 {G.drawPileCount}</span>
        <span className="mg-pill">目标 {targetScore} 💌</span>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
      />

      {me.peek && (
        <div className="mg-banner" role="status">
          <span>
            👁️ 牧师偷看结果：<b>{playerNameFromMatch(matchData, me.peek.targetId)}</b> 的手牌是{' '}
            <strong>
              {me.peek.card} · {LOVE_CARDS[me.peek.card]?.name}
            </strong>
          </span>
        </div>
      )}

      {G.faceUpBurn?.length > 0 && (
        <div className="ll-burn-row">
          <span>二人局明置弃牌：</span>
          {G.faceUpBurn.map((v, i) => (
            <span key={i} className="ll-mini-tag">
              {v}·{LOVE_CARDS[v]?.name}
            </span>
          ))}
        </div>
      )}

      <div className="ll-players-grid">
        {G.players.map((p) => (
          <div
            key={p.id}
            className={`ll-player-card${String(ctx.currentPlayer) === p.id ? ' is-current' : ''}${p.eliminated ? ' is-out' : ''}${p.id === myId ? ' is-self' : ''}`}
          >
            <div className="ll-player-head">
              <strong>
                {playerNameFromMatch(matchData, p.id)}
                {p.id === myId ? '·你' : ''}
              </strong>
              <span className="ll-tokens">
                {'💌'.repeat(p.tokens)} ({p.tokens}/{targetScore})
              </span>
            </div>
            <div className="ll-player-tags">
              {p.handmaid && <span className="ll-badge is-shield">🛡️ 侍女保护</span>}
              {p.eliminated && <span className="ll-badge is-out">✖ 已出局</span>}
              {!p.eliminated && <span>手牌 {p.handCount} 张</span>}
            </div>
            <div className="ll-discard-row">
              {p.discarded.map((v, i) => (
                <span key={i} className="ll-mini-tag">
                  {v}·{LOVE_CARDS[v]?.name}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {!me.eliminated && !ctx.gameover && (
        <section className="ll-hand-section">
          <div className="ll-section-title">我的手牌（点击选择打出）</div>
          <div className="ll-hand-cards">
            {me.hand.map((val, idx) => {
              const info = LOVE_CARDS[val];
              const isSel = selectedIdx === idx;
              return (
                <button
                  key={`${val}-${idx}`}
                  type="button"
                  className={`ll-card${isSel ? ' is-selected' : ''}`}
                  disabled={!isMyTurn}
                  onClick={() => {
                    setSelectedIdx(isSel ? null : idx);
                    setTargetId('');
                  }}
                >
                  <span className="ll-card-val">{val}</span>
                  <strong>{info?.name}</strong>
                  <small>{info?.desc}</small>
                </button>
              );
            })}
          </div>

          {isMyTurn && selectedIdx !== null && (
            <div className="ll-action-panel">
              {countessBlocked ? (
                <span className="mg-hint-warn">
                  ⚠️ 手中有国王或王子时，必须打出【7 · 伯爵夫人】！
                </span>
              ) : (
                <>
                  {needTarget && !canEmptyPlay && (
                    <div className="ll-target-row">
                      <span>选择目标：</span>
                      {validTargets.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className={`mg-btn${targetId === t.id ? ' is-primary' : ''}`}
                          onClick={() => setTargetId(t.id)}
                        >
                          {playerNameFromMatch(matchData, t.id)}
                          {t.id === myId ? '(自己)' : ''}
                        </button>
                      ))}
                    </div>
                  )}
                  {canEmptyPlay && (
                    <span className="mg-hint-warn">
                      其他玩家均受侍女保护，打出此牌将无效果
                    </span>
                  )}
                  {chosenCard === 1 && !canEmptyPlay && (
                    <div className="ll-guess-row">
                      <span>猜测对方手牌：</span>
                      <select
                        value={guessVal}
                        onChange={(e) => setGuessVal(e.target.value)}
                      >
                        {[2, 3, 4, 5, 6, 7, 8].map((v) => (
                          <option key={v} value={String(v)}>
                            {v} · {LOVE_CARDS[v].name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <button
                    type="button"
                    className="mg-btn is-gold"
                    disabled={needTarget && !canEmptyPlay && !targetId}
                    onClick={confirmPlay}
                  >
                    确认打出【{LOVE_CARDS[chosenCard]?.name}】
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {G.roundLog?.length > 0 && (
        <div className="mg-log-box">
          {G.roundLog.slice(0, 6).map((item, idx) => (
            <div key={idx} className="mg-log-line">
              {item}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
