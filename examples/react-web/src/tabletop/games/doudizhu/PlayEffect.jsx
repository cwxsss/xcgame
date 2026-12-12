import React, { useId } from 'react';

const labels = {
  straight: '顺子',
  double_straight: '连对',
  airplane: '飞机',
  bomb: '炸弹',
  rocket: '王炸',
};
const bombs = { soft: '软炸', hard: '硬炸', pure: '纯癞炸' };
const faces = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

function Card({ rank, red, royal }) {
  const ink = red ? '#c22532' : '#182346';
  return (
    <g>
      <rect
        x="-13"
        y="-22"
        width="26"
        height="44"
        rx="4"
        fill="#9b561d"
        stroke="#221531"
        strokeWidth="2"
      />
      <rect
        x="-13"
        y="-24"
        width="26"
        height="43"
        rx="4"
        fill="#fff8df"
        stroke="#ffce68"
        strokeWidth="1.6"
      />
      <text
        y="-6"
        textAnchor="middle"
        fill={ink}
        fontSize="16"
        fontWeight="900"
      >
        {royal ? '王' : (faces[rank] ?? rank)}
      </text>
      <path
        fill={ink}
        d={
          red
            ? 'M0 13 -6 6 Q-9 -2 0 2 Q9 -2 6 6Z'
            : 'M0 0 Q-13 10 -2 10 L-3 13 H3 L2 10 Q13 10 0 0Z'
        }
      />
    </g>
  );
}

function Run({ play, pairs }) {
  const count = play.len / (pairs ? 2 : 1);
  const step = Math.min(pairs ? 48 : 31, 165 / (count - 1));
  return (
    <g>
      {Array.from({ length: count }, (_, i) => {
        const x = (i - (count - 1) / 2) * step;
        const delay = i * Math.min(pairs ? 97 : 47, 280 / count);
        return (
          <g
            key={i}
            transform={`translate(${170 + x} ${56 + (x * x) / 535}) rotate(${x / 4})`}
          >
            <g
              className={pairs ? 'ddz-fx-pair' : 'ddz-fx-step'}
              style={{ animationDelay: delay + 'ms' }}
            >
              {pairs && (
                <g transform="translate(-9 -7) rotate(-9)">
                  <Card rank={play.rank + i} />
                </g>
              )}
              <g transform={pairs ? 'translate(7 2) rotate(5)' : undefined}>
                <Card rank={play.rank + i} red={pairs || i % 2 === 1} />
              </g>
            </g>
          </g>
        );
      })}
    </g>
  );
}

function Flight() {
  return (
    <g className="ddz-fx-flight">
      <g
        transform="translate(168 52) rotate(-9)"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          d="M-54 0 Q-86 -14 -132 -2 T-241 3 M-59 10 Q-105 0 -154 14"
          fill="none"
          stroke="#c1f9ff"
          strokeWidth="3"
          opacity=".8"
        />
        <g stroke="#461e32" strokeWidth="2.5">
          <path d="M-5 2 -41 -38 -18 -38 28 2" fill="#e83236" />
          <path d="M-56 5 -66 -20 -54 -20 -35 6" fill="#ff6638" />
          <path d="M-13 -4 Q-7 -35 18 -22 L30 -3" fill="#84eaff" />
          <path d="M-8 -8 Q-1 -23 10 -22 L4 -8" fill="#fff" stroke="none" />
          <path
            d="M-60 2 Q-13 -10 23 -12 Q46 -9 44 6 Q43 29 -60 9 Z"
            fill="#eb3230"
          />
          <path
            d="M-54 5 Q-9 -1 32 0 L32 6 Q7 1 -54 8"
            fill="#ffdc64"
            stroke="none"
          />
          <path d="M17 7 -16 36 -44 36 -12 9 Z" fill="#fb592a" />
          <path
            d="M-26 19 -11 30 -18 34 -32 25Z"
            fill="#ffde65"
            stroke="none"
          />
          <path d="M27 -12 Q41 -14 44 -4 L44 9 Q39 14 27 14 Z" fill="#ffa522" />
        </g>
        <ellipse cx="48" rx="7" ry="33" fill="#e7fdff" opacity=".27" />
        <g className="ddz-fx-prop">
          <rect x="46" y="-32" width="4" height="64" rx="2" fill="#fffbd0" />
        </g>
        <circle cx="48" r="6" fill="#ffc434" stroke="#72223a" strokeWidth="2" />
      </g>
    </g>
  );
}

function Burst({ royal, gold }) {
  return (
    <g>
      <g className="ddz-fx-impact">
        <circle
          cx="170"
          cy="69"
          r="51"
          fill="none"
          stroke="var(--spark)"
          strokeWidth="3"
        />
        <circle
          cx="170"
          cy="69"
          r="43"
          fill="none"
          stroke="#fffad3"
          strokeWidth="1"
        />
      </g>
      {royal ? (
        <g>
          <path
            className="ddz-fx-bolt"
            d="M12 74 84 41 72 65 128 52 50 93 70 69ZM328 74 256 41 268 65 212 52 290 93 270 69Z"
            fill="#e8ccff"
            stroke="#a663ff"
            strokeWidth="3"
          />
          {[-1, 1].map((side) => (
            <g
              key={side}
              transform={`translate(${170 + side * 31} 64) rotate(${side * 20}) scale(1.36)`}
            >
              <g
                className="ddz-fx-king"
                style={{ '--start': side * 67 + 'px' }}
              >
                <Card royal red={side === 1} />
              </g>
            </g>
          ))}
          <g
            className="ddz-fx-crown"
            stroke="#682163"
            strokeWidth="2.5"
            strokeLinejoin="round"
          >
            <path
              d="M145 56 137 19 157 33 170 9 183 33 203 19 195 56 Q170 49 145 56Z"
              fill={gold}
            />
            <path d="M146 58 Q170 51 194 58" stroke="#ffe99b" strokeWidth="5" />
            <path
              d="M170 26 178 37 170 48 162 37Z"
              fill="#d82769"
              stroke="#fff5ba"
            />
            {[137, 170, 203].map((x) => (
              <circle
                key={x}
                cx={x}
                cy={x === 170 ? 10 : 19}
                r="4"
                fill="#ffed7e"
              />
            ))}
          </g>
        </g>
      ) : (
        <g>
          <path
            className="ddz-fx-blast"
            d="M48 85 95 64 60 24 127 47 143 5 173 38 225 8 214 51 298 34 239 74 276 110 199 92 162 133 120 93 70 117 101 86Z"
            fill="#ff5b2c"
            stroke="#ffbe31"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <g className="ddz-fx-orb">
            <path
              d="M180 33 Q184 7 206 23"
              fill="none"
              stroke="#fff5c1"
              strokeWidth="4"
            />
            <path
              d="M206 8 210 18 222 15 214 24 221 33 210 29 204 39 203 28 191 26 201 21Z"
              fill="#fff9ad"
              stroke="#ffba16"
              strokeWidth="2"
            />
            <path
              d="M165 38 173 24 192 32 187 46"
              fill="#514772"
              stroke="#201633"
              strokeWidth="3"
            />
            <circle
              cx="166"
              cy="66"
              r="31"
              fill="#221632"
              stroke="#ffda69"
              strokeWidth="3"
            />
            <ellipse cx="159" cy="57" rx="22" ry="18" fill="#4d4676" />
            <path
              d="M145 59 Q150 45 163 46"
              fill="none"
              stroke="#fff"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </g>
        </g>
      )}
    </g>
  );
}

export function PlayEffect({ effect: { kind, play, ms }, self }) {
  const id = useId().replaceAll(':', '');
  const gold = 'url(#' + id + '-gold)';
  const power = kind === 'bomb' || kind === 'rocket';
  const title = bombs[play.bombKind] ?? labels[kind];
  return (
    <div
      className="ddz-play-fx"
      data-kind={kind}
      data-self={self}
      aria-hidden="true"
      style={{ '--fx-ms': ms + 'ms' }}
    >
      <svg viewBox="0 0 340 150" focusable="false">
        <defs>
          <linearGradient id={id + '-gold'} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="#fffde2" />
            <stop offset=".46" stopColor="#ffe182" />
            <stop offset="1" stopColor="#ff9923" />
          </linearGradient>
          <radialGradient id={id + '-glow'}>
            <stop stopColor="var(--spark)" stopOpacity=".94" />
            <stop offset="1" stopColor="var(--spark)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="170" cy="70" rx="155" ry="72" fill={`url(#${id}-glow)`} />
        <g transform="translate(170 70)">
          {Array.from({ length: power ? 20 : 12 }, (_, i) => (
            <g key={i} transform={`rotate(${(i * 360) / (power ? 20 : 12)})`}>
              <path
                className="ddz-fx-spark"
                style={{ animationDelay: 60 + (i % 4) * 44 + 'ms' }}
                d={
                  i % 3
                    ? 'M-1 0 0 -28 2 0Z'
                    : 'M0 -10 2 -2 6 0 2 2 0 10 -2 2 -6 0 -2 -2Z'
                }
                fill={i % 2 ? '#ffec95' : 'white'}
              />
            </g>
          ))}
        </g>
        {power ? (
          <Burst royal={kind === 'rocket'} gold={gold} />
        ) : kind === 'airplane' ? (
          <Flight />
        ) : (
          <Run play={play} pairs={kind === 'double_straight'} />
        )}
        <g className="ddz-fx-title">
          <path
            d="M60 93 110 85 104 109 46 119 65 104ZM280 93 230 85 236 109 294 119 275 104Z"
            fill="var(--ribbon)"
            stroke="#ffcb67"
            strokeWidth="2"
          />
          <path
            d="M82 86 Q170 72 258 86 L247 119 Q170 106 93 119Z"
            fill="var(--ribbon)"
            stroke={gold}
            strokeWidth="3"
          />
          <path
            d="M85 89 Q170 76 255 89"
            stroke="white"
            opacity=".42"
            fill="none"
            strokeWidth="2"
          />
          <g
            transform="translate(170 106) skewX(-10)"
            textAnchor="middle"
            fill={gold}
            stroke="#431729"
            strokeWidth="5"
            paintOrder="stroke"
            fontWeight="1000"
          >
            <text
              x={power ? -17 : 0}
              fontSize={title.length > 2 ? 29 : 34}
              letterSpacing="3"
            >
              {title}
            </text>
            {power && (
              <text x={title.length > 2 ? 52 : 43} fontSize="23">
                ×2
              </text>
            )}
          </g>
        </g>
      </svg>
    </div>
  );
}
