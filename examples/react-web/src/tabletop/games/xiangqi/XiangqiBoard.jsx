import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import { Xiangqi as XiangqiEngine } from './xiangqi-engine';

const FILES = 'abcdefghi';
const PAD = 34;
const CELL = 58;
const SVG_W = PAD * 2 + 8 * CELL;
const SVG_H = PAD * 2 + 9 * CELL;

const PIECE_LABELS = {
  r: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
  b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' },
};

const STAR_POSITIONS = [
  [2, 1], [2, 7],
  [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
  [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
  [7, 1], [7, 7],
];

function squareName(row, col) {
  return `${FILES[col]}${9 - row}`;
}

function parseSquare(sq) {
  if (!sq || sq.length < 2) return null;
  const col = FILES.indexOf(sq[0]);
  const rank = Number(sq.slice(1));
  if (col < 0 || Number.isNaN(rank)) return null;
  return { row: 9 - rank, col };
}

function formatMs(ms) {
  if (ms == null) return '不限';
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function playChessSound(kind) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'check' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(
      kind === 'check' ? 784 : kind === 'capture' ? 330 : 480,
      now,
    );
    osc.frequency.exponentialRampToValueAtTime(
      kind === 'check' ? 520 : 190,
      now + 0.09,
    );
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
    window.setTimeout(() => ctx.close().catch(() => {}), 300);
  } catch {
    // 忽略音频上下文异常
  }
}

export function XiangqiBoard({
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
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [soundOn, setSoundOn] = useState(true);
  const prevHistoryLenRef = useRef(G.history?.length ?? 0);
  const claimedTimeoutRef = useRef(false);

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

  useEffect(() => {
    if (!G.started || ctx.gameover || !G.clocks) return undefined;
    claimedTimeoutRef.current = false;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [G.started, ctx.gameover, ctx.turn, G.clocks?.turnStartedAt]);

  useEffect(() => {
    const len = G.history?.length ?? 0;
    if (len > prevHistoryLenRef.current && soundOn) {
      const last = G.history[len - 1];
      if (G.inCheck) playChessSound('check');
      else if (last?.captured) playChessSound('capture');
      else playChessSound('move');
    }
    prevHistoryLenRef.current = len;
  }, [G.history?.length, G.inCheck, soundOn]);

  // 超时自动上报裁判
  const currentTurnId = String(ctx.currentPlayer);
  const elapsed = G.clocks ? Math.max(0, now - (G.clocks.turnStartedAt ?? now)) : 0;
  const totalLeft = (id) => {
    const base = G.clocks?.totalMs?.[id];
    if (base == null) return null;
    if (!ctx.gameover && currentTurnId === id) {
      return Math.max(0, base - elapsed);
    }
    return base;
  };
  const stepLeftMs =
    !ctx.gameover && G.clocks?.stepDeadlineAt != null
      ? Math.max(0, G.clocks.stepDeadlineAt - now)
      : null;

  useEffect(() => {
    if (!G.started || ctx.gameover || !G.clocks || claimedTimeoutRef.current) return;
    const curTotal = totalLeft(currentTurnId);
    const expired =
      (curTotal != null && curTotal <= 0) ||
      (stepLeftMs != null && stepLeftMs <= 0);
    if (expired && isConnected) {
      claimedTimeoutRef.current = true;
      moves.claimTimeout?.();
    }
  }, [G.started, ctx.gameover, now, currentTurnId, isConnected]);

  if (!G.started) {
    const curTotalSec = G.totalSeconds ?? 600;
    const curStepSec = G.stepSeconds ?? 60;
    return (
      <SharedGameLobby
        title="中国象棋"
        subtitle="2 人对弈 · 红先黑后 · 正统九宫楚河"
        symbol="帥"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
        seatLabel={(idx) => (idx === 0 ? '1号 · 红方先手' : '2号 · 黑方后手')}
      >
        <div className="xq-lobby-time-box">
          <div className="xq-lobby-time-row">
            <span>局时设置</span>
            <div className="xq-time-pills">
              {[
                { val: 300, label: '5分' },
                { val: 600, label: '10分' },
                { val: 900, label: '15分' },
                { val: 1200, label: '20分' },
                { val: 0, label: '不限' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={curTotalSec === opt.val ? 'is-active' : ''}
                  disabled={String(playerID) !== '0' || !isConnected}
                  onClick={() => moves.setTimeControl?.(opt.val, curStepSec)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="xq-lobby-time-row">
            <span>步时设置</span>
            <div className="xq-time-pills">
              {[
                { val: 30, label: '30秒' },
                { val: 60, label: '60秒' },
                { val: 90, label: '90秒' },
                { val: 0, label: '不限' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={curStepSec === opt.val ? 'is-active' : ''}
                  disabled={String(playerID) !== '0' || !isConnected}
                  onClick={() => moves.setTimeControl?.(curTotalSec, opt.val)}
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

  const myId = String(playerID);
  const oppId = myId === '0' ? '1' : '0';
  const myColor = myId === '0' ? 'r' : 'b';
  const flipped = myId === '1';

  const toXY = (r, c) => {
    const vr = flipped ? 9 - r : r;
    const vc = flipped ? 8 - c : c;
    return { x: PAD + vc * CELL, y: PAD + vr * CELL };
  };

  function handlePointClick(r, c, piece) {
    if (!isMyTurn) return;
    const sq = squareName(r, c);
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

  const lastFromPos = parseSquare(G.lastMove?.from);
  const lastToPos = parseSquare(G.lastMove?.to);
  const checkedColor = G.inCheck ? engine.turn() : null;

  function renderPlayerHud(pid, position) {
    const isRed = pid === '0';
    const isTurn = !ctx.gameover && currentTurnId === pid;
    const tot = totalLeft(pid);
    const step = isTurn ? stepLeftMs : null;
    const isLowTime =
      (tot != null && tot <= 30000) || (step != null && step <= 15000);
    const capturedList = G.captured?.[pid] ?? [];
    const capturedColor = isRed ? 'b' : 'r';

    return (
      <div
        className={`xq-player-hud is-${position}${isTurn ? ' is-turn' : ''}${isLowTime && isTurn ? ' is-danger' : ''}`}
      >
        <div className="xq-hud-left">
          <span className={`xq-side-badge ${isRed ? 'is-red' : 'is-black'}`}>
            {isRed ? '红' : '黑'}
          </span>
          <div className="xq-hud-name-col">
            <strong>
              {playerNameFromMatch(matchData, pid)}
              {pid === myId ? '（你）' : ''}
            </strong>
            <div className="xq-captured-row">
              {capturedList.length > 0 ? (
                capturedList.map((type, idx) => (
                  <span key={idx} className="xq-captured-chip">
                    {PIECE_LABELS[capturedColor][type]}
                  </span>
                ))
              ) : (
                <span className="xq-captured-empty">尚无吃子</span>
              )}
            </div>
          </div>
        </div>
        <div className="xq-hud-clocks">
          <div className="xq-clock-item">
            <small>局时</small>
            <b>{formatMs(tot)}</b>
          </div>
          <div className={`xq-clock-item${isTurn && step != null && step <= 15000 ? ' is-urgent' : ''}`}>
            <small>步时</small>
            <b>{isTurn ? formatMs(step) : G.stepSeconds ? `${G.stepSeconds}秒` : '不限'}</b>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mg-board-wrap xq-arena">
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-status-text">
          {ctx.gameover
            ? '对局已结束'
            : `轮到 ${playerNameFromMatch(matchData, ctx.currentPlayer)}（${currentTurnId === '0' ? '红方' : '黑方'}）`}
        </span>
        {G.inCheck && !ctx.gameover && (
          <span className="mg-pill is-danger">将军！</span>
        )}
        <span className="mg-pill">第 {G.history.length} 步</span>
        <button
          type="button"
          className="xq-sound-btn"
          onClick={() => setSoundOn((v) => !v)}
          title={soundOn ? '关闭音效' : '开启音效'}
        >
          {soundOn ? '🔊' : '🔇'}
        </button>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
        onRematch={onRematch}
        rematchBusy={rematchBusy}
        rematchError={rematchError}
      />

      {/* 固定高度悔棋/提和/状态槽位，杜绝棋盘上下跳动 */}
      <div className="xq-banner-slot">
        {G.undoRequest && !ctx.gameover ? (
          <div className="mg-banner xq-inline-banner" role="status">
            {G.undoRequest === myId ? (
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
        ) : G.drawOffer && !ctx.gameover ? (
          <div className="mg-banner xq-inline-banner" role="status">
            {G.drawOffer === myId ? (
              <span>已发出和棋请求，等待对方回应…</span>
            ) : (
              <>
                <span>
                  <b>{playerNameFromMatch(matchData, G.drawOffer)}</b> 请求和棋
                </span>
                <div className="mg-banner-actions">
                  <button
                    type="button"
                    className="mg-btn is-primary"
                    onClick={() => moves.respondDraw(true)}
                  >
                    同意和棋
                  </button>
                  <button
                    type="button"
                    className="mg-btn"
                    onClick={() => moves.respondDraw(false)}
                  >
                    继续对弈
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className={`xq-banner-idle${G.inCheck && !ctx.gameover ? ' is-check' : ''}`}>
            {ctx.gameover
              ? '对局已结束，请在上方查看胜负结算'
              : G.inCheck
                ? '⚠️ 将军！请注意应将'
                : `${currentTurnId === '0' ? '红方' : '黑方'}回合 · 点击棋子查看可走落点`}
          </div>
        )}
      </div>

      {renderPlayerHud(oppId, 'top')}

      <div className="xq-svg-shell">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="xq-svg-board"
          role="img"
          aria-label="中国象棋棋盘"
        >
          <defs>
            <linearGradient id="xqWoodBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FCEFD4" />
              <stop offset="100%" stopColor="#F2D9A8" />
            </linearGradient>
            <radialGradient id="xqPieceFace" cx="0.38" cy="0.25" r="0.82">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="52%" stopColor="#FFFBF0" />
              <stop offset="88%" stopColor="#F3E0B8" />
              <stop offset="100%" stopColor="#DFC492" />
            </radialGradient>
            <filter id="xqShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow
                dx="0"
                dy="3"
                stdDeviation="2.2"
                floodColor="#5A360D"
                floodOpacity="0.35"
              />
            </filter>
          </defs>

          <rect
            x="0"
            y="0"
            width={SVG_W}
            height={SVG_H}
            rx="16"
            fill="url(#xqWoodBg)"
            stroke="#8B5A2B"
            strokeWidth="3"
          />

          {/* 棋盘线 */}
          <g stroke="#8C5820" strokeWidth="1.75" strokeLinecap="round">
            {Array.from({ length: 9 }, (_, c) => {
              const x = PAD + c * CELL;
              if (c === 0 || c === 8) {
                return (
                  <line
                    key={`v${c}`}
                    x1={x}
                    y1={PAD}
                    x2={x}
                    y2={PAD + 9 * CELL}
                  />
                );
              }
              return (
                <g key={`v${c}`}>
                  <line x1={x} y1={PAD} x2={x} y2={PAD + 4 * CELL} />
                  <line x1={x} y1={PAD + 5 * CELL} x2={x} y2={PAD + 9 * CELL} />
                </g>
              );
            })}
            {Array.from({ length: 10 }, (_, r) => (
              <line
                key={`h${r}`}
                x1={PAD}
                y1={PAD + r * CELL}
                x2={PAD + 8 * CELL}
                y2={PAD + r * CELL}
              />
            ))}
            <rect
              x={PAD - 4}
              y={PAD - 4}
              width={8 * CELL + 8}
              height={9 * CELL + 8}
              fill="none"
              strokeWidth="3"
              rx="3"
            />
            {/* 上下九宫斜线 */}
            <line x1={PAD + 3 * CELL} y1={PAD} x2={PAD + 5 * CELL} y2={PAD + 2 * CELL} />
            <line x1={PAD + 5 * CELL} y1={PAD} x2={PAD + 3 * CELL} y2={PAD + 2 * CELL} />
            <line x1={PAD + 3 * CELL} y1={PAD + 7 * CELL} x2={PAD + 5 * CELL} y2={PAD + 9 * CELL} />
            <line x1={PAD + 5 * CELL} y1={PAD + 7 * CELL} x2={PAD + 3 * CELL} y2={PAD + 9 * CELL} />

            {/* 兵/炮十字准星标记 */}
            {STAR_POSITIONS.map(([r, c]) => {
              const { x, y } = toXY(r, c);
              const d = 5;
              const l = 9;
              const drawLeft = c > 0;
              const drawRight = c < 8;
              return (
                <g key={`star-${r}-${c}`} strokeWidth="1.4" opacity="0.75">
                  {drawLeft && (
                    <>
                      <polyline points={`${x - d - l},${y - d} ${x - d},${y - d} ${x - d},${y - d - l}`} fill="none" />
                      <polyline points={`${x - d - l},${y + d} ${x - d},${y + d} ${x - d},${y + d + l}`} fill="none" />
                    </>
                  )}
                  {drawRight && (
                    <>
                      <polyline points={`${x + d + l},${y - d} ${x + d},${y - d} ${x + d},${y - d - l}`} fill="none" />
                      <polyline points={`${x + d + l},${y + d} ${x + d},${y + d} ${x + d},${y + d + l}`} fill="none" />
                    </>
                  )}
                </g>
              );
            })}
          </g>

          {/* 楚河汉界 */}
          <g fill="#7C4D18" fontSize="24" fontWeight="800" opacity="0.7" letterSpacing="8">
            <text x={PAD + 1.8 * CELL} y={PAD + 4.5 * CELL + 8} textAnchor="middle">
              楚 河
            </text>
            <text x={PAD + 6.2 * CELL} y={PAD + 4.5 * CELL + 8} textAnchor="middle">
              漢 界
            </text>
          </g>

          {/* 上一步高亮框 */}
          {[lastFromPos, lastToPos].map((pos, idx) => {
            if (!pos) return null;
            const { x, y } = toXY(pos.row, pos.col);
            return (
              <rect
                key={`last-${idx}`}
                x={x - 24}
                y={y - 24}
                width="48"
                height="48"
                rx="8"
                fill="rgba(56, 189, 248, 0.14)"
                stroke="#0284c7"
                strokeWidth="2"
                strokeDasharray={idx === 0 ? '4 4' : undefined}
              />
            );
          })}

          {/* 交叉点点击区 & 棋子 */}
          {board.map((rowArr, r) =>
            rowArr.map((piece, c) => {
              const sq = squareName(r, c);
              const { x, y } = toXY(r, c);
              const isSelected = selectedSquare === sq;
              const isTarget = legalTargets.has(sq);
              const isCheckedKing =
                checkedColor && piece?.type === 'k' && piece.color === checkedColor;
              const clickable =
                isMyTurn && (isTarget || (piece && piece.color === myColor));

              return (
                <g
                  key={sq}
                  className={clickable ? 'xq-node is-clickable' : 'xq-node'}
                  onClick={() => handlePointClick(r, c, piece)}
                >
                  <circle cx={x} cy={y} r={26} fill="transparent" />

                  {isCheckedKing && (
                    <circle
                      cx={x}
                      cy={y}
                      r={27}
                      fill="rgba(239, 68, 68, 0.22)"
                      stroke="#ef4444"
                      strokeWidth="3"
                    />
                  )}

                  {piece && (
                    <g
                      filter="url(#xqShadow)"
                      transform={isSelected ? `translate(${x}, ${y}) scale(1.08) translate(${-x}, ${-y})` : undefined}
                    >
                      <circle cx={x} cy={y + 2.5} r={23} fill="#C69E63" />
                      <circle
                        cx={x}
                        cy={y}
                        r={23}
                        fill="url(#xqPieceFace)"
                        stroke={
                          isSelected
                            ? '#0284c7'
                            : piece.color === 'r'
                              ? '#B91C1C'
                              : '#1E293B'
                        }
                        strokeWidth={isSelected ? '3' : '2'}
                      />
                      <circle
                        cx={x}
                        cy={y}
                        r={19}
                        fill="none"
                        stroke={piece.color === 'r' ? '#DC2626' : '#334155'}
                        strokeWidth="1"
                        opacity="0.55"
                      />
                      <text
                        x={x}
                        y={y + 8}
                        textAnchor="middle"
                        fontSize="23"
                        fontWeight="900"
                        fill={piece.color === 'r' ? '#B91C1C' : '#0F172A'}
                        style={{ userSelect: 'none', pointerEvents: 'none' }}
                      >
                        {PIECE_LABELS[piece.color][piece.type]}
                      </text>
                    </g>
                  )}

                  {isTarget && !piece && (
                    <circle
                      cx={x}
                      cy={y}
                      r={8}
                      fill="#16a34a"
                      opacity="0.88"
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                  )}
                  {isTarget && piece && (
                    <circle
                      cx={x}
                      cy={y}
                      r={25}
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth="3"
                      strokeDasharray="5 3"
                    />
                  )}
                </g>
              );
            }),
          )}
        </svg>
      </div>

      {renderPlayerHud(myId, 'bottom')}

      {/* 固定高度底部操作槽 */}
      <div className="xq-footer-slot">
        {!ctx.gameover && isConnected ? (
          <div className="mg-footer-actions xq-footer-actions">
            <button
              type="button"
              className="mg-btn xq-action-btn"
              disabled={!G.history.length || Boolean(G.undoRequest)}
              onClick={() => moves.requestUndo()}
            >
              请求悔棋
            </button>
            <button
              type="button"
              className="mg-btn xq-action-btn"
              disabled={Boolean(G.drawOffer)}
              onClick={() => moves.requestDraw()}
            >
              提和
            </button>
            <button
              type="button"
              className="mg-btn xq-action-btn is-danger"
              onClick={() => moves.resign()}
            >
              认输
            </button>
          </div>
        ) : (
          <div className="xq-footer-idle">
            {ctx.gameover ? '本局弈棋已归档' : '正在重连…'}
          </div>
        )}
      </div>
    </div>
  );
}
