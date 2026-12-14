import React from 'react';

// 按座位分配，同一场的三位玩家各有固定头像。
export function AnimalAvatar({ seat }) {
  const panda = seat === '0';
  const fox = seat === '1';
  const fur = panda ? '#fff7e6' : fox ? '#fa8336' : '#9ebeed';
  const ink = '#25233c';
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="ddz-animal">
      <circle
        cx="50"
        cy="50"
        r="48"
        fill="#352031"
        stroke="#ffe598"
        strokeWidth="2"
      />
      <circle
        cx="50"
        cy="50"
        r="44"
        fill={panda ? '#247273' : fox ? '#9b3748' : '#464085'}
        stroke="#ce9244"
        strokeWidth="2"
      />
      <path d="M12 40Q50 -15 88 40Q51 8 12 40" fill="#fff" opacity=".2" />
      {[false, true].map((flip) => (
        <g
          key={String(flip)}
          transform={flip ? 'translate(100 0) scale(-1 1)' : undefined}
        >
          {panda ? (
            <circle cx="26" cy="32" r="14" fill={ink} />
          ) : (
            <>
              <path
                d="M22 49Q13 32 20 15Q36 20 42 33"
                fill={fur}
                stroke={ink}
                strokeWidth="2"
              />
              <path d="M25 40 23 23 36 34Z" fill="#feaf9b" />
            </>
          )}
        </g>
      ))}
      <path
        d="M50 25C28 25 15 42 15 59Q15 83 50 84Q85 83 85 59C85 42 72 25 50 25Z"
        fill={fur}
        stroke={ink}
        strokeWidth="2"
      />
      {fox && (
        <path
          d="M16 51Q36 51 50 66Q64 51 84 51Q89 82 50 83Q11 82 16 51"
          fill="#fff8e0"
        />
      )}
      {!fox && !panda && (
        <path
          d="M37 28 42 40 44 26 51 40 55 26 60 39 64 29Q50 23 37 28"
          fill="#526698"
        />
      )}
      {[33, 67].map((x) => (
        <g key={x}>
          {panda && (
            <ellipse
              cx={x}
              cy="52"
              rx="11"
              ry="14"
              transform={`rotate(${x < 50 ? 33 : -33} ${x} 52)`}
              fill={ink}
            />
          )}
          <ellipse cx={x} cy="52" rx="5" ry="6.5" fill="#19162c" />
          <circle cx={x - 1} cy="49" r="2.2" fill="white" />
          <ellipse
            cx={x < 50 ? 26 : 74}
            cy="64"
            rx="6"
            ry="3"
            fill="#fb817d"
            opacity=".8"
          />
        </g>
      ))}
      <ellipse cx="50" cy="67" rx="14" ry="11" fill="#fff8e6" />
      <path d="M44 61Q50 58 56 61Q56 65 50 67Q44 65 44 61" fill={ink} />
      <path
        d="M42 69Q46 74 50 67Q54 74 58 69"
        fill="none"
        stroke={ink}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M50 84 55 89 50 94 45 89Z" fill="#ffe18e" />
    </svg>
  );
}
