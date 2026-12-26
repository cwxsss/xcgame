import { WaitingTools } from './WaitingTools';
import { FullscreenButton } from './FullscreenButton';
import React, { useState } from 'react';

export function buildLobbyMoves() {
  return {
    readyUp: {
      client: false,
      ignoreStaleStateID: true,
      move({ G, playerID }) {
        const idx = Number(playerID);
        if (!G.ready || idx < 0 || idx >= G.ready.length || G.ready[idx]) return;
        G.ready[idx] = true;
      },
    },
    unready: {
      client: false,
      ignoreStaleStateID: true,
      move({ G, playerID }) {
        const idx = Number(playerID);
        if (G.started || !G.ready || !G.ready[idx]) return;
        G.ready[idx] = false;
      },
    },
  };
}

export function playerNameFromMatch(matchData, id) {
  const found = matchData?.find(({ id: seat }) => String(seat) === String(id));
  return found?.name || `座位 ${Number(id) + 1}`;
}

export function SharedGameLobby({
  title,
  subtitle,
  symbol,
  G,
  ctx,
  moves,
  playerID,
  matchData,
  isActive,
  isConnected,
  onStartWithAI,
  startingWithAI,
  seatLabel,
  statusText = '等待全员准备',
  children,
}) {
  const numPlayers = ctx.numPlayers;
  const ready = G.ready ?? Array(numPlayers).fill(false);
  const bots = G.bots ?? [];
  const myIndex = Number(playerID);
  const isMyReady = Boolean(ready[myIndex]);
  const allReady = ready.every(Boolean);
  const hasEmptySeat = Array.from({ length: numPlayers }, (_, idx) => {
    const seatInfo = matchData?.find(({ id }) => String(id) === String(idx));
    return !seatInfo?.name && !bots.includes(String(idx));
  }).some(Boolean);

  return (
    <div className="mg-lobby">
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-status-text">{statusText}</span>
        <FullscreenButton />
      </div>

      <section className="mg-lobby-card">
        <div className="mg-lobby-header">
          <strong>
            <span className="mg-lobby-symbol" aria-hidden="true">
              {symbol}
            </span>
            {title}
          </strong>
          <span className="mg-lobby-sub">{subtitle}</span>
        </div>

        <WaitingTools />
        <div className="mg-seat-list">
          {Array.from({ length: numPlayers }, (_, idx) => {
            const seatInfo = matchData?.find(
              ({ id }) => String(id) === String(idx),
            );
            const isBot = bots.includes(String(idx));
            const occupied = Boolean(seatInfo?.name) || isBot;
            const isSelf = String(idx) === String(playerID);
            const label = seatLabel ? seatLabel(idx) : `${idx + 1}号`;
            return (
              <div
                key={idx}
                className={`mg-seat-item ${occupied ? 'is-occupied' : 'is-empty'} ${isSelf ? 'is-self' : ''}`}
              >
                <span className={`mg-seat-tag ${idx === 0 ? 'is-host' : ''}`}>
                  {label}
                </span>
                <span className="mg-seat-name">
                  {isBot ? `🤖 AI 玩家 ${idx + 1}` : seatInfo?.name || '等待入座'}
                  {isSelf ? ' · 你' : ''}
                </span>
                <span
                  className={`mg-seat-state ${ready[idx] ? 'is-ready' : ''}`}
                >
                  {ready[idx] ? '已准备' : occupied ? '已入座' : '空座'}
                </span>
              </div>
            );
          })}
        </div>

        {children}

        <div className="mg-lobby-actions">
          <button
            type="button"
            className={`mg-btn ${isMyReady ? 'is-ready' : 'is-primary'}`}
            disabled={!isActive || !isConnected}
            onClick={() => (isMyReady ? moves.unready() : moves.readyUp())}
          >
            {isMyReady ? '取消准备' : '准备'}
          </button>
          {String(playerID) === '0' && (
            <button
              type="button"
              className="mg-btn is-gold"
              disabled={!isActive || !isConnected || !allReady}
              onClick={() => moves.startGame()}
            >
              开始游戏
            </button>
          )}
          {String(playerID) === '0' &&
            onStartWithAI &&
            !bots.length &&
            hasEmptySeat && (
              <button
                type="button"
                className="mg-btn is-primary"
                disabled={!isActive || !isConnected || startingWithAI}
                onClick={onStartWithAI}
              >
                {startingWithAI ? '正在补齐…' : '🤖 AI补齐开局'}
              </button>
            )}
        </div>
      </section>
    </div>
  );
}

export function SharedResultBanner({
  ctx,
  matchData,
  summaryText,
  onRestart,
  onRematch,
  rematchBusy,
  rematchError,
  canRestart,
  resultRows = [],
  overlay = true,
}) {
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  if (!ctx.gameover) return null;
  const { winners = [], draw = false, reason = '' } = ctx.gameover;
  const winnerNames = winners
    .map((id) => playerNameFromMatch(matchData, id))
    .join('、');
  const handleRestart = onRematch ?? onRestart;
  const showRestart = Boolean(onRematch || (canRestart && onRestart));
  if (overlay && collapsed) {
    return (
      <button
        type="button"
        className="mg-result-collapsed"
        aria-label="查看结算"
        onClick={() => setCollapsed(false)}
      >
        查看结算
      </button>
    );
  }
  const section = (
    <section className="mg-result-banner" role="status">
      {overlay && (
        <button
          type="button"
          className="mg-result-collapse"
          aria-label="收起结算"
          onClick={() => setCollapsed(true)}
        >
          ×
        </button>
      )}
      <div className="mg-result-main">
        <span className="mg-result-icon" aria-hidden="true">
          {draw ? '🤝' : '🏆'}
        </span>
        <div>
          <strong>
            {draw
              ? '双方平局'
              : winnerNames
                ? `${winnerNames} 获胜`
                : '对局结束'}
          </strong>
          {(reason || summaryText || rematchError) && (
            <p>{[reason, summaryText, rematchError].filter(Boolean).join(' · ')}</p>
          )}
        </div>
      </div>
      {showRestart && (
        <button
          type="button"
          className="mg-btn is-gold"
          disabled={Boolean(rematchBusy)}
          onClick={handleRestart}
        >
          {rematchBusy ? '正在准备…' : '再来一局'}
        </button>
      )}
      {resultRows.length > 0 && (
        <div className="mg-result-details">
          <button
            type="button"
            className="mg-result-toggle"
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen((open) => !open)}
          >
            {detailsOpen ? '收起成绩' : '查看成绩'}
          </button>
          {detailsOpen && (
            <ol className="mg-result-rows" aria-label="最终成绩">
              {resultRows.map((row, index) => (
                <li key={row.id ?? index}>
                  <span className="mg-result-rank">{draw ? '和' : row.rank ?? (index + 1)}</span>
                  <strong>{row.name}</strong>
                  <span>{row.detail}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
  return overlay ? (
    <div className="mg-result-overlay" role="dialog" aria-label="对局结算">
      {section}
    </div>
  ) : (
    section
  );
}

export function SharedRoundResultOverlay({
  title,
  summary,
  rows = [],
  onContinue,
  continueLabel = '进入下一局',
}) {
  const [collapsed, setCollapsed] = useState(false);
  if (collapsed) {
    return (
      <button
        type="button"
        className="mg-result-collapsed"
        onClick={() => setCollapsed(false)}
      >
        查看结算
      </button>
    );
  }
  return (
    <div className="mg-result-overlay" role="dialog" aria-label="局间结算">
      <section className="mg-result-banner mg-round-result" role="status">
        <button
          type="button"
          className="mg-result-collapse"
          aria-label="收起结算"
          onClick={() => setCollapsed(true)}
        >
          ×
        </button>
        <div className="mg-result-main">
          <span className="mg-result-icon" aria-hidden="true">
            🏆
          </span>
          <div>
            <strong>{title}</strong>
            {summary && <p>{summary}</p>}
          </div>
        </div>
        {rows.length > 0 && (
          <ol className="mg-result-rows" aria-label="局间成绩">
            {rows.map((row, index) => (
              <li key={row.id ?? index}>
                <span className="mg-result-rank">{index + 1}</span>
                <strong>{row.name}</strong>
                <span>{row.detail}</span>
              </li>
            ))}
          </ol>
        )}
        {onContinue && (
          <button type="button" className="mg-btn is-gold" onClick={onContinue}>
            {continueLabel}
          </button>
        )}
      </section>
    </div>
  );
}
