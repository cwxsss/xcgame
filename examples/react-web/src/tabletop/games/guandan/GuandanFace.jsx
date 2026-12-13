import React from 'react';

const symbols = {
  '♠': 'M50 1C40 18 5 39 5 61C5 87 33 91 46 73Q44 91 32 98H68Q56 91 54 73C67 91 95 87 95 61C95 39 60 18 50 1Z',
  '♥': 'M50 97C42 84 4 58 4 31C4 3 35 -3 50 22C65 -3 96 3 96 31C96 58 58 84 50 97Z',
  '♣': 'M36 44A23 23 0 1 1 64 44A23 23 0 1 1 54 74Q56 91 67 98H33Q44 91 46 74A23 23 0 1 1 36 44Z',
  '♦': 'M50 1L92 50L50 99L8 50Z',
  star: 'M50 4L64 34L97 39L73 62L79 95L50 79L21 95L27 62L3 39L36 34Z',
};

function Jester({ red }) {
  const gold = red ? '#ffbf35' : '#c3cbd5';
  return (
    <>
      <text
        x="17 17 17 17 17"
        y="29 57 85 113 141"
        fontSize="36"
        textAnchor="middle"
      >
        JOKER
      </text>
      <g
        transform="translate(28 24) scale(.68)"
        stroke="#241c25"
        strokeLinejoin="round"
        strokeWidth="3"
      >
        <path
          d="M15 113L4 139L33 134L50 151L68 134L96 139L84 113L50 102Z"
          fill={gold}
        />
        <path
          d="M22 71Q5 61 13 86L24 91Q28 112 51 119Q76 112 78 91L87 86Q95 61 78 71L76 53H22Z"
          fill="#fff4dc"
        />
        <path d="M23 77Q36 68 48 81Q40 97 23 77M77 77Q64 68 52 81Q60 97 77 77" />
        <path d="M33 95Q50 105 67 95Q51 121 33 95Z" fill="#fff" />
        <circle cx="50" cy="91" r="5" fill={gold} stroke="none" />
        <path d="M16 67Q21 24 3 43Q8 12 34 32Q31 8 57 4Q48 11 65 35Q89 6 97 43Q80 24 84 67Z" />
        <path
          d="M34 32Q50 39 57 62L68 60L65 35Q47 12 57 4Q31 8 34 32Z"
          fill={gold}
        />
        <path d="M15 59Q50 49 85 59L84 71Q50 61 16 71Z" fill="#fff4dc" />
        <path d="M50 51L58 60L50 69L42 60Z" />
        <g fill={gold}>
          <circle cx="4" cy="44" r="6" />
          <circle cx="57" cy="4" r="6" />
          <circle cx="96" cy="44" r="6" />
        </g>
      </g>
    </>
  );
}

export function GuandanFace({ card, wild, mini }) {
  const ten = card.rank === 10;
  const suit = symbols[card.suit];
  return (
    <svg
      className="gd-face"
      viewBox="0 0 100 150"
      aria-hidden="true"
      fill="currentColor"
    >
      {card.rank >= 16 ? (
        <Jester red={card.rank === 17} />
      ) : (
        <>
          <text
            x="4"
            y="37"
            fontSize="47"
            textLength={ten ? 43 : 29}
            lengthAdjust="spacingAndGlyphs"
          >
            {card.label}
          </text>
          <g
            transform={
              mini
                ? 'translate(5 42) scale(.28)'
                : ten
                  ? 'translate(50 7) scale(.31)'
                  : 'translate(37 6) scale(.33)'
            }
          >
            {wild ? (
              <path
                d={symbols.star}
                stroke="currentColor"
                strokeWidth="9"
                fill="#ffe599"
              />
            ) : (
              <path d={suit} />
            )}
          </g>
          <path d={suit} transform="translate(26 77) scale(.61)" />
        </>
      )}
    </svg>
  );
}
