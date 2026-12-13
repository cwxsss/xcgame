import { useStoneSound } from './useStoneSound';
import { MatchClock, Opening, StepLimit } from './MatchControls';
import React from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';

const STAR_POINTS = new Set(['3,3', '3,11', '7,7', '11,3', '11,11']);
const STAR_LINES = new Set(
  [...STAR_POINTS].flatMap((point) => point.split(',').map(Number)),
);

function BoardGrid() {
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const canvas = ref.current;
    // 在设备像素上对齐全部交叉线，避免分数缩放时部分线条变粗。
    function draw() {
      const rect = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      // 使用浏览器对齐两端边界后的实际像素尺寸，避免缩放时丢失中间一行或一列。
      const span = (start, end) =>
        Math.round(end * ratio) - Math.round(start * ratio);
      const rotated = window.matchMedia('(orientation: portrait)').matches
        ? document.body.classList.contains('tt-force-landscape')
        : document.body.classList.contains('tt-force-portrait');
      const width = span(rect.left, rect.right);
      const height = span(rect.top, rect.bottom);
      canvas.width = rotated ? height : width;
      canvas.height = rotated ? width : height;
      const pen = canvas.getContext('2d');
      if (!pen) return;
      const thin = Math.max(1, Math.floor(ratio));
      const weight = (i) => (STAR_LINES.has(i) ? thin * 2 : thin);
      const offset = (size, i) =>
        Math.round(((i + 0.5) * size) / 15 - weight(i) / 2);
      const x = (i) => offset(canvas.width, i);
      const y = (i) => offset(canvas.height, i);
      pen.fillStyle = 'rgba(58, 35, 10, 0.68)';
      for (let i = 0; i < 15; i++) {
        pen.rect(x(i), y(0), weight(i), y(14) - y(0) + thin);
        pen.rect(x(0), y(i), x(14) - x(0) + thin, weight(i));
      }
      pen.fill();
    }
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    window.addEventListener('resize', draw);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', draw);
    };
  }, []);
  return <canvas className="gomoku-grid" aria-hidden="true" ref={ref} />;
}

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
  useStoneSound(G);
  const name = (id) =>
    G.bots?.includes(id)
      ? 'AI 玩家 ' + (Number(id) + 1)
      : playerNameFromMatch(matchData, id);
  const blackID = G.blackID ?? '0';
  if (!G.started) {
    return (
      <SharedGameLobby
        title="五子棋"
        subtitle="2 人对弈 · 开局协商先手"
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
      >
        <StepLimit
          seconds={G.stepSeconds ?? 60}
          canEdit={playerID === '0' && isConnected}
          save={moves.setStepSeconds}
        />
      </SharedGameLobby>
    );
  }

  if (ctx.phase === 'opening') {
    return (
      <Opening
        G={G}
        name={name}
        playerID={playerID}
        choose={moves.chooseFirst}
        connected={isConnected}
      />
    );
  }

  const isMyTurn =
    !ctx.gameover &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === String(playerID);
  const winSet = new Set((G.winLine ?? []).map(([r, c]) => `${r},${c}`));
  const currentName = name(ctx.currentPlayer);
  const blackTurn = ctx.currentPlayer === blackID;

  return (
    <div className="mg-board-wrap gm-arena">
      <MatchClock
        G={G}
        ctx={ctx}
        name={name}
        playerID={playerID}
        connected={isConnected}
      />

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        onRematch={onRematch}
        rematchBusy={rematchBusy}
        rematchError={rematchError}
        resultRows={(G.winner === '1' ? ['1', '0'] : ['0', '1']).map((id) => ({
          id,
          name: name(id),
          detail:
            String(G.winner) === id ? '胜出' : G.winner == null ? '和棋' : '未获胜',
        }))}
      />

      {/* 固定高度状态/悔棋请求槽位，避免棋盘上下跳动 */}
      <div className="gm-banner-slot">
        {G.undoRequest && !ctx.gameover ? (
          <div className="mg-banner gm-undo-banner" role="status">
            {G.undoRequest === String(playerID) ? (
              <span>已发起悔棋请求，等待对方回应…</span>
            ) : (
              <>
                <span>
                  <b>{playerNameFromMatch(matchData, G.undoRequest)}</b>{' '}
                  请求悔棋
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
        ) : (
          <div className="gm-banner-idle">
            {G.dice && G.history.length < 2 && !ctx.gameover && (
              <b>
                1号掷出 {G.dice[0]} 点，2号掷出 {G.dice[1]} 点 ·{' '}
              </b>
            )}
            {ctx.gameover
              ? '本局已结束，可在上方查看结果或再来一局'
              : `轮到 ${currentName}（${blackTurn ? '黑棋 ●' : '白棋 ○'}）落子`}
          </div>
        )}
      </div>

      <div className="gomoku-board" role="grid" aria-label="15乘15五子棋盘">
        <BoardGrid />
        {G.board.map((rowArr, r) =>
          rowArr.map((cell, c) => {
            const key = `${r},${c}`;
            const isLast = G.lastMove?.row === r && G.lastMove?.col === c;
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
                aria-label={`${r + 1}行${c + 1}列${cell === null ? '空位' : cell === blackID ? '黑子' : '白子'}`}
              >
                {canClick && (
                  <span
                    aria-hidden="true"
                    className={
                      'gm-preview ' + (blackTurn ? 'is-black' : 'is-white')
                    }
                  />
                )}
                {cell !== null && (
                  <span
                    className={`gomoku-stone ${cell === blackID ? 'is-black' : 'is-white'}${isLast ? ' is-last' : ''}${isWin ? ' is-win' : ''}`}
                  />
                )}
              </button>
            );
          }),
        )}
      </div>

      {/* 固定高度底部操作槽 */}
      <div className="gm-footer-slot">
        {!ctx.gameover && isConnected ? (
          <div className="mg-footer-actions">
            <button
              type="button"
              className="mg-btn"
              disabled={
                !G.history.some((move) => move.playerID === playerID) ||
                Boolean(G.undoRequest)
              }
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
        ) : (
          <div className="gm-footer-idle">
            {ctx.gameover ? '对局已归档' : '等待重新连接…'}
          </div>
        )}
      </div>
    </div>
  );
}
