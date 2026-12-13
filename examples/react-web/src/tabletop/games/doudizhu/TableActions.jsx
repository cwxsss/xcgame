import React from 'react';
import { bidLabels, bidOptions } from './doudizhu';
import './styles/actions.css';

export function TurnClock({
  seconds,
  deadline,
  connected = true,
  limit,
  hideWhenMissing = false,
}) {
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    if (!deadline || !connected) return undefined;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [deadline, connected]);
  const remaining =
    deadline && connected
      ? Math.max(
          0,
          Math.min(limit ?? Infinity, Math.ceil((deadline - now) / 1000)),
        )
      : seconds;
  if (remaining == null && hideWhenMissing) return null;
  const urgent = remaining != null && remaining <= 10;
  return (
    <span
      className={`ddz-turn-clock${urgent ? ' is-urgent' : ''}`}
      role="timer"
      aria-label={remaining == null ? '不限时' : `剩余 ${remaining} 秒`}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <linearGradient id="ddz-clock-steel" x2="1" y2="0.7">
            <stop stopColor="#647480" />
            <stop offset=".26" stopColor="#fff" />
            <stop offset=".49" stopColor="#e4edf3" />
            <stop offset=".75" stopColor="#8393a4" />
            <stop offset="1" stopColor="#435467" />
          </linearGradient>
          <linearGradient id="ddz-clock-gold" x2="0" y2="1">
            <stop stopColor="#fff7ac" />
            <stop offset=".16" stopColor="#ffcf24" />
            <stop offset=".5" stopColor="#fff08a" />
            <stop offset=".76" stopColor="#ffae0e" />
            <stop offset="1" stopColor="#f69806" />
          </linearGradient>
          <radialGradient id="ddz-clock-face" cx=".5" cy=".39" r=".64">
            <stop stopColor="var(--clock-light)" />
            <stop offset=".63" stopColor="var(--clock-base)" />
            <stop offset=".82" stopColor="var(--clock-deep)" />
            <stop offset="1" stopColor="#8c4209" />
          </radialGradient>
        </defs>
        <g fill="url(#ddz-clock-steel)" stroke="#536473" strokeWidth="1">
          <path d="M47 15V7h6v8M27 80l6 3-10 13q-6 2-4-4ZM73 80l-6 3 10 13q6 2 4-4Z" />
          <rect x="40" y="2" width="20" height="6" rx="3" />
          {[false, true].map((right) => (
            <g
              key={String(right)}
              transform={right ? 'translate(100) scale(-1 1)' : undefined}
            >
              <path d="M13 17l5-5 17 18-5 5Z" />
              <path d="M8 33C-4 19 17 -3 32 11Q17 19 8 33Z" />
              <path d="M8 33Q17 19 32 11C36 18 16 38 8 33Z" fill="#778595" />
              <path
                d="M9 24Q9 15 20 11"
                stroke="#fff"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          ))}
        </g>
        <circle cx="50" cy="53" r="42" fill="#b46512" />
        <circle
          cx="50"
          cy="51"
          r="42"
          fill="url(#ddz-clock-gold)"
          stroke="#ffefa2"
          strokeWidth="1.5"
        />
        <circle
          cx="50"
          cy="51"
          r="34"
          fill="url(#ddz-clock-face)"
          stroke="#e58b08"
          strokeWidth="2"
        />
        <path d="M27 33Q45 11 69 29Q45 24 27 39Z" fill="#fff" opacity=".3" />
      </svg>
      <b>{remaining ?? '∞'}</b>
    </span>
  );
}

export function DecisionActions({ G, moves, seconds }) {
  const bidding = G.stage === 'bid';
  const [yes, no] = bidOptions(G);
  return (
    <div className="ddz-action-row ddz-decisions">
      {bidding ? (
        <button
          type="button"
          className="ddz-choice"
          onClick={() => moves.bidLandlord(yes)}
        >
          {bidLabels[yes]}
        </button>
      ) : (
        <>
          <button
            type="button"
            className="ddz-choice"
            onClick={() => moves.chooseDouble(2)}
          >
            加倍<small>×2</small>
          </button>
          <button
            type="button"
            className="ddz-choice is-wide"
            onClick={() => moves.chooseDouble(4)}
          >
            超级加倍<small>×4</small>
          </button>
        </>
      )}
      <TurnClock seconds={seconds} />
      <button
        type="button"
        className="ddz-choice is-decline"
        onClick={() =>
          bidding ? moves.bidLandlord(no) : moves.chooseDouble(1)
        }
      >
        {bidding ? bidLabels[no] : '不加倍'}
      </button>
    </div>
  );
}

export function PlayActions({
  seconds,
  canPass,
  passOnly,
  canPlay,
  onPass,
  onHint,
  onPlay,
}) {
  const hint = onHint && (
    <button type="button" className="ddz-choice" onClick={onHint}>
      提示
    </button>
  );
  return (
    <div className="ddz-action-row ddz-decisions ddz-play-actions">
      {canPass ? (
        <button
          type="button"
          className="ddz-choice is-decline"
          onClick={onPass}
        >
          不出
        </button>
      ) : (
        hint
      )}
      <TurnClock seconds={seconds} />
      {canPass && !passOnly && hint}
      {!passOnly && (
        <button
          type="button"
          className="ddz-choice"
          disabled={!canPlay}
          onClick={onPlay}
        >
          出牌
        </button>
      )}
    </div>
  );
}
