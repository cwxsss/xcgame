import React from 'react';

function Picture({ children, viewBox = '-50 -50 100 100' }) {
  return (
    <svg
      viewBox={viewBox}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="#542036"
      strokeWidth="2.3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {children}
    </svg>
  );
}

function Tomato() {
  return (
    <g className="ddz-gift-fruit">
      <path
        d="M0 -19 C-30 -31 -39 15 -10 23 Q-5 25 0 23 C23 30 35 -4 20 -16 Q12 -24 0 -19Z"
        fill="#ce1638"
      />
      <path
        d="M-2 -18 C-23 -27 -32 9 -12 17 Q0 23 13 12 C26 0 21 -24 -2 -18Z"
        fill="#ff4331"
        stroke="none"
      />
      <path d="M-18 1 Q-18 -7 -12 -9" stroke="#fff3bc" strokeWidth="4" />
      <circle cx="-16" cy="7" r="1.8" fill="#ffc295" stroke="none" />
      <path
        d="M-1 -20 Q-7 -26 -18 -23 L-10 -18 -19 -12 Q-9 -10 -5 -14 L0 -6 5 -15 Q12 -10 19 -13 L11 -19 17 -25 Q8 -25 3 -21 Q3 -27 8 -30 L5 -33 Q0 -30 -1 -20Z"
        fill="#4fb446"
        stroke="#244224"
      />
      <path d="M-8 -20 -1 -17 10 -21" stroke="#cded52" />
    </g>
  );
}

function Splat() {
  return (
    <g className="ddz-gift-splat">
      <path
        fill="#cf1431"
        stroke="#ffab44"
        d="M-27 -14 C-38 -22 -35 -30 -23 -23 Q-2 -6 -13 -33 C-19 -49 -5 -46 -2 -34 Q3 -12 18 -27 C33 -43 40 -27 25 -19 Q7 -1 36 -7 C53 -11 49 4 36 4 Q13 5 28 18 C43 32 29 38 18 24 Q4 11 7 32 C10 46 -2 50 -5 33 Q-8 12 -20 26 C-32 37 -40 30 -28 16 Q-16 3 -37 8 C-55 14 -54 -2 -38 -3 Q-14 -4 -27 -14Z"
      />
      <path
        fill="#ff3924"
        stroke="none"
        d="M-23 -16 Q-4 -4 -7 -27 Q0 -11 18 -21 Q9 -7 33 -4 Q10 1 26 19 Q6 10 1 28 Q-5 11 -23 20 Q-11 1 -34 3 Q-15 -2 -23 -16Z"
      />
      <g stroke="#ffe082" strokeWidth="3.4">
        <path d="M-13 -4 -17 -6 M8 -10 12 -14 M10 8 14 11 M-7 8 -10 12" />
        <path d="M-20 -17 -26 -22 M-19 14 -24 19" stroke="#fffbd1" />
      </g>
      {Array.from({ length: 10 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 36 + 8})`}>
          <ellipse
            className="ddz-gift-drop"
            cy="-19"
            rx={i % 2 ? 2 : 3.4}
            ry={i % 2 ? 5 : 7}
            fill="#ff2b23"
            stroke="#ff9745"
            strokeWidth="1.1"
          />
        </g>
      ))}
    </g>
  );
}

function Pot() {
  return (
    <g className="ddz-gift-pot">
      <path d="M31 -19 Q53 -24 40 -5 L33 0" strokeWidth="6" />
      <path d="M31 -19 Q53 -24 40 -5 L33 0" stroke="#ffb453" />
      <path
        d="M8 -18 Q2 -12 -5 -15 L-12 -14 Q-6 -9 -5 -4 L5 1Z"
        fill="#ff9448"
      />
      <path
        d="M8 -22 29 -22 Q43 -4 32 5 Q18 10 5 5 Q-2 0 8 -22Z"
        fill="#bf392b"
      />
      <path
        d="M10 -21 23 -21 Q34 -4 23 4 L8 4 Q1 -3 10 -21Z"
        fill="#ff7339"
        stroke="none"
      />
      <path d="M3 0 Q17 6 35 0 M6 -16 Q18 -14 31 -16" stroke="#ffdb79" />
      <path d="M10 -10 9 -6" stroke="#fff3b8" strokeWidth="3" />
      <circle cx="18" cy="-30" r="4" fill="#ffbd3b" />
      <path d="M5 -21 Q18 -34 32 -21Z" fill="#ffd261" />
    </g>
  );
}

function Cup({ steam = '#fff6d9' }) {
  return (
    <g className="ddz-gift-cup">
      <ellipse cx="-10" cy="33" rx="26" ry="6" fill="#ffc862" />
      <path d="M7 15 Q27 10 13 25 L6 27" strokeWidth="7" />
      <path d="M7 15 Q27 10 13 25 L6 27" stroke="#fff6cc" strokeWidth="3" />
      <path d="M-29 11 Q-28 37 -10 34 Q7 36 9 11Z" fill="#ffedd0" />
      <ellipse cx="-10" cy="11" rx="19" ry="6" fill="#fffde6" />
      <ellipse
        className="ddz-gift-coffee"
        cx="-10"
        cy="12"
        rx="15"
        ry="3"
        stroke="none"
        fill="#783222"
      />
      <path
        d="M-11 29 Q-22 20 -15 20 Q-12 19 -11 22 Q-8 17 -5 21 Q-3 23 -11 29"
        fill="#ee4352"
        stroke="none"
      />
      <path
        className="ddz-gift-steam"
        d="M-18 3 C-25 -6 -12 -6 -18 -15 M-8 0 C-16 -10 -1 -11 -8 -23 M1 3 C-6 -4 6 -6 1 -11"
        stroke={steam}
        strokeWidth="3.2"
      />
    </g>
  );
}

function Bloom({ color }) {
  return (
    <g fill={color}>
      <path d="M0 -11 C10 -26 25 -9 13 -2 C29 -1 18 20 7 12 C8 26 -13 22 -9 10 C-21 17 -26 -5 -12 -4 C-24 -16 -5 -26 0 -11Z" />
      <path
        d="M-13 -10 Q-12 -15 -7 -14 M9 -13 Q14 -13 14 -8"
        stroke="#fff3cf"
        strokeWidth="2.6"
      />
      <circle r="8.5" fill="#ffb226" />
      <circle cx="-2" cy="-2" r="4" fill="#fff493" stroke="none" />
    </g>
  );
}

function Bouquet() {
  return (
    <g className="ddz-gift-bouquet">
      <path
        d="M-4 13 Q-42 15 -43 -11 Q-26 -13 -15 -4 Q-29 -21 -18 -38 Q-7 -35 -5 -25 Q1 -40 14 -44 Q21 -26 17 -13 Q29 -18 43 -16 Q38 15 -4 13Z"
        fill="#6fcb45"
      />
      <path d="M-36 -2 9 43 24 -4Z" fill="#ffe9ab" />
      <path d="M-10 38 -8 16 40 -6 10 41Z" fill="#ffbe5b" />
      <path
        d="M0 22 Q-19 9 -18 22 Q-17 35 -2 26 L-14 40 -6 40 0 29 12 42 15 36 4 26 Q19 34 19 21 Q18 9 0 22Z"
        fill="#f04860"
      />
      <circle cy="23" r="5" fill="#ffc945" />
      <g transform="translate(-24 -12) scale(.76)">
        <Bloom color="#ffb53c" />
      </g>
      <g transform="translate(23 -14) scale(.82)">
        <Bloom color="#ff9bc7" />
      </g>
    </g>
  );
}

function Glass({ pink }) {
  return (
    <g>
      <path d="M-18 5 -18 29 M-28 30 -8 30" strokeWidth="7" />
      <path
        d="M-18 5 -18 29 M-28 30 -8 30"
        stroke="#fffad4"
        strokeWidth="3.5"
      />
      <path d="M-33 -26 -3 -26 Q-4 13 -18 12 Q-32 13 -33 -26Z" fill="#c3fbff" />
      <path
        d="M-30 -16 Q-17 -11 -6 -17 Q-7 9 -18 9 Q-29 8 -30 -16Z"
        fill={pink ? '#ff526a' : '#ff991e'}
        stroke="none"
      />
      <path
        d="M-30 -16 Q-17 -11 -6 -17 M-25 -10 -23 -3"
        stroke="#fffada"
        strokeWidth="3"
      />
      <circle cx="-34" cy="-24" r="9" fill="#ffdc3b" />
      <path d="M-39 -24 -29 -24 M-34 -29 -34 -19" stroke="#fff9b8" />
      <circle cx="-14" cy="-8" r="2" fill="white" stroke="none" />
    </g>
  );
}

const gifts = {
  tomato: { flying: <Tomato />, landing: <Splat /> },
  coffee: {
    flying: <Pot />,
    landing: (
      <>
        <Cup />
        <path
          className="ddz-gift-stream"
          d="M-11 -14 Q-14 -5 -10 11"
          stroke="#bb641f"
          strokeWidth="4.5"
        />
      </>
    ),
  },
  flower: {
    flying: (
      <g transform="translate(0 -8) scale(1.14)">
        <g className="ddz-gift-bloom">
          <Bloom color="#ff4d73" />
        </g>
      </g>
    ),
    landing: <Bouquet />,
  },
  cheers: {
    flying: (
      <g className="ddz-gift-glass">
        <Glass />
      </g>
    ),
    landing: (
      <g className="ddz-gift-other-glass">
        <g transform="scale(-1 1)">
          <g className="ddz-gift-glass">
            <Glass pink />
          </g>
        </g>
      </g>
    ),
  },
};

export function InteractionIcon({ kind }) {
  if (kind === 'tomato')
    return (
      <Picture viewBox="-32 -35 64 64">
        <Tomato />
      </Picture>
    );
  if (kind === 'coffee')
    return (
      <Picture viewBox="-43 -26 68 68">
        <Cup steam="#c86b35" />
      </Picture>
    );
  const gift = gifts[kind];
  return gift ? (
    <Picture>
      {gift.landing}
      {gift.flying}
    </Picture>
  ) : null;
}

// Travel is in CSS pixels. Keep the curved lift on a separate element so that
// the artwork can scale to the table without changing the flight distance.
export function InteractionFlight({ kind, from, to }) {
  const gift = gifts[kind];
  if (!gift) return null;
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  const lift = Math.min(
    102,
    Math.hypot(dx, dy) * 0.32,
    (from.y + to.y) / 2 - 58,
  );
  return (
    <div className="ddz-interaction-flight" data-kind={kind} aria-hidden="true">
      <div
        className="ddz-gift"
        style={{
          '--to-x': to.x + 'px',
          '--to-y': to.y + 'px',
          '--dx': dx + 'px',
          '--dy': dy + 'px',
          '--lift': -Math.max(0, lift) + 'px',
          '--spin': dx > 0 ? '540deg' : '-540deg',
        }}
      >
        <Picture>
          {gift.landing}
          {kind !== 'tomato' &&
            Array.from({ length: 6 }, (_, i) => (
              <g key={i} transform={`rotate(${i * 60})`}>
                <path
                  className="ddz-gift-spark"
                  d="M0 -12 3 -3 8 0 3 3 0 12 -3 3 -8 0 -3 -3Z"
                  fill="#fffcdc"
                  stroke="#ffb128"
                  strokeWidth="1.5"
                />
              </g>
            ))}
        </Picture>
        <div className="ddz-gift-travel">
          <Picture>
            {gift.flying}
            {kind === 'cheers' && (
              <path
                className="ddz-gift-flash"
                d="M0 -42 4 -30 13 -32 7 -25 11 -17 1 -22 -8 -17 -5 -25 -13 -32 -3 -30Z"
                fill="#fffde0"
                stroke="#ffbf39"
              />
            )}
          </Picture>
        </div>
      </div>
    </div>
  );
}
