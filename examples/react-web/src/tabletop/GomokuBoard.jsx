import React from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';

const STAR_POINTS = new Set([
  '3,3',
  '3,11',
  '7,7',
  '11,3',
  '11,11',
]);

export function GomokuBoard({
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
  if (!G.started) {
    return (
      <SharedGameLobby
        title="五子棋"
        subtitle="2 人对弈 · 黑先白后"
        symbol="●"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
        seatLabel={(idx) => (idx === 0 ? '1号 · 执黑先手' : '2号 · 执白后手')}
      />
    );
  }

  const isMyTurn =
    !ctx.gameover &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === String(playerID);
  const winSet = new Set(
    (G.winLine ?? []).map(([r, c]) => `${r},${c}`),
  );
  const currentName = playerNameFromMatch(matchData, ctx.currentPlayer);

  return (
    <div className="mg-board-wrap">
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-status-text">
          {ctx.gameover
            ? '对局已结束'
            : `轮到 ${currentName}（${String(ctx.currentPlayer) === '0' ? '黑棋 ●' : '白棋 ○'}）`}
        </span>
        <span className="mg-pill">第 {G.history.length} 手</span>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={String(playerID) === '0'}
        onRestart={() => moves.restartMatch?.()}
        onRematch={onRematch}
        rematchBusy={rematchBusy}
        rematchError={rematchError}
      />

      {G.undoRequest && !ctx.gameover && (
        <div className="mg-banner" role="status">
          {G.undoRequest === String(playerID) ? (
            <span>已发起悔棋请求，等待对方回应…</span>
          ) : (
            <>
              <span>
                <b>{playerNameFromMatch(matchData, G.undoRequest)}</b> 请求悔棋
              </span>
              <div className="mg-banner-actions">
                <button
                  type="button"
                  className="mg-btn is-primary"
                  onClick={() => moves.respondUndo(true)}
                >
                  同意
                </button>
                <button
                  type="button"
                  className="mg-btn"
                  onClick={() => moves.respondUndo(false)}
                >
                  拒绝
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="gomoku-board" role="grid" aria-label="15乘15五子棋盘">
        {G.board.map((rowArr, r) =>
          rowArr.map((cell, c) => {
            const key = `${r},${c}`;
            const isLast =
              G.lastMove?.row === r && G.lastMove?.col === c;
            const isWin = winSet.has(key);
            const isStar = STAR_POINTS.has(key);
            const canClick = isMyTurn && cell === null;
            return (
              <button
                key={key}
                type="button"
                className={`gomoku-cell${isStar ? ' is-star' : ''}${canClick ? ' is-clickable' : ''}${isWin ? ' is-win' : ''}`}
                disabled={!canClick}
                onClick={() => moves.placeStone(r, c)}
                aria-label={`${r + 1}行${c + 1}列${cell === '0' ? '黑子' : cell === '1' ? '白子' : '空位'}`}
              >
                {cell !== null && (
                  <span
                    className={`gomoku-stone ${cell === '0' ? 'is-black' : 'is-white'}${isLast ? ' is-last' : ''}${isWin ? ' is-win' : ''}`}
                  />
                )}
              </button>
            );
          }),
        )}
      </div>

      {!ctx.gameover && isConnected && (
        <div className="mg-footer-actions">
          <button
            type="button"
            className="mg-btn"
            disabled={!G.history.length || Boolean(G.undoRequest)}
            onClick={() => moves.requestUndo()}
          >
            请求悔棋
          </button>
          <button
            type="button"
            className="mg-btn is-danger"
            onClick={() => moves.resign()}
          >
            认输
          </button>
        </div>
      )}
    </div>
  );
}
