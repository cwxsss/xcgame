import React from 'react';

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
        <span className="mg-status-text">等待全员准备</span>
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
}) {
  if (!ctx.gameover) return null;
  const { winners = [], draw = false, reason = '' } = ctx.gameover;
  const winnerNames = winners
    .map((id) => playerNameFromMatch(matchData, id))
    .join('、');
  const handleRestart = onRematch ?? onRestart;
  const showRestart = Boolean(onRematch || (canRestart && onRestart));
  return (
    <section className="mg-result-banner" role="status">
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
    </section>
  );
}
