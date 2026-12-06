import React, { useMemo, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { Xiangqi as XiangqiEngine } from './xiangqi-engine';

const FILES = 'abcdefghi';

const PIECE_LABELS = {
  r: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
  b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' },
};

function squareName(row, col) {
  return `${FILES[col]}${9 - row}`;
}

export function XiangqiBoard({
  G,
  ctx,
  moves,
  playerID,
  matchData,
  isActive,
  isConnected,
}) {
  const [selectedSquare, setSelectedSquare] = useState(null);

  const engine = useMemo(() => new XiangqiEngine(G.fen), [G.fen]);
  const board = useMemo(() => engine.board(), [engine]);
  const isMyTurn =
    G.started &&
    !ctx.gameover &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === String(playerID);

  const legalTargets = useMemo(() => {
    if (!isMyTurn || !selectedSquare) return new Set();
    const list = engine.moves({ square: selectedSquare, verbose: true });
    return new Set(list.map((m) => m.to));
  }, [engine, isMyTurn, selectedSquare]);

  if (!G.started) {
    return (
      <SharedGameLobby
        title="中国象棋"
        subtitle="2 人对弈 · 红先黑后"
        symbol="帥"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
        seatLabel={(idx) => (idx === 0 ? '1号 · 红方先手' : '2号 · 黑方后手')}
      />
    );
  }

  const myColor = String(playerID) === '0' ? 'r' : 'b';
  const flipped = String(playerID) === '1';

  const rowOrder = flipped
    ? [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
    : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const colOrder = flipped
    ? [8, 7, 6, 5, 4, 3, 2, 1, 0]
    : [0, 1, 2, 3, 4, 5, 6, 7, 8];

  function handleCellClick(row, col, piece) {
    if (!isMyTurn) return;
    const sq = squareName(row, col);
    if (selectedSquare && legalTargets.has(sq)) {
      moves.makeMove(selectedSquare, sq);
      setSelectedSquare(null);
      return;
    }
    if (piece && piece.color === myColor) {
      setSelectedSquare((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSquare(null);
    }
  }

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
            : `轮到 ${currentName}（${String(ctx.currentPlayer) === '0' ? '红方' : '黑方'}）`}
        </span>
        {G.inCheck && !ctx.gameover && (
          <span className="mg-pill is-danger">将军！</span>
        )}
        <span className="mg-pill">第 {G.history.length} 步</span>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={String(playerID) === '0'}
        onRestart={() => moves.restartMatch?.()}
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

      <div className="xq-board-shell">
        <div className="xq-river-label" aria-hidden="true">
          <span>楚 河</span>
          <span>汉 界</span>
        </div>
        <div className="xq-board" role="grid" aria-label="中国象棋棋盘">
          {rowOrder.map((r) =>
            colOrder.map((c) => {
              const piece = board[r][c];
              const sq = squareName(r, c);
              const isSelected = selectedSquare === sq;
              const isTarget = legalTargets.has(sq);
              const isLastFrom = G.lastMove?.from === sq;
              const isLastTo = G.lastMove?.to === sq;
              const canClick =
                isMyTurn && (isTarget || (piece && piece.color === myColor));
              return (
                <button
                  key={sq}
                  type="button"
                  className={`xq-cell${isSelected ? ' is-selected' : ''}${isTarget ? ' is-target' : ''}${isLastFrom || isLastTo ? ' is-last' : ''}`}
                  disabled={!canClick}
                  onClick={() => handleCellClick(r, c, piece)}
                  aria-label={`${sq}${piece ? (piece.color === 'r' ? '红' : '黑') + PIECE_LABELS[piece.color][piece.type] : '空位'}`}
                >
                  {piece ? (
                    <span
                      className={`xq-piece is-${piece.color === 'r' ? 'red' : 'black'}${isSelected ? ' is-selected' : ''}`}
                    >
                      {PIECE_LABELS[piece.color][piece.type]}
                    </span>
                  ) : isTarget ? (
                    <span className="xq-target-dot" />
                  ) : null}
                </button>
              );
            }),
          )}
        </div>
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
