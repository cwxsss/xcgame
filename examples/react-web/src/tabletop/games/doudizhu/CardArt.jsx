import React, { useState } from 'react';
import { cardImage, themeCard } from './card-image';

// 使用相同的矢量花色绘制角标和主图，避免手机将花色替换成彩色表情。
const suitPaths = {
  '♠': 'M50 2C38 22 6 37 6 61C6 83 32 91 46 73Q45 86 34 97H66Q55 86 54 73C68 91 94 83 94 61C94 37 62 22 50 2Z',
  '♥': 'M50 95C40 79 4 57 4 31C4 4 37 -3 50 22C63 -3 96 4 96 31C96 57 60 79 50 95Z',
  '♦': 'M50 1Q67 30 91 50Q67 70 50 99Q33 70 9 50Q33 30 50 1Z',
  '♣': 'M38 44A23 23 0 1 1 62 44A23 23 0 1 1 54 73Q55 86 66 97H34Q45 86 46 73A23 23 0 1 1 38 44Z',
};

// 最密叠牌只露出左侧 36%。五个大写字母各自居中，金冠留在右侧。
// 冠形与星饰改自 vinish.dev 的 Playing Card Deck，见 assets/cards/gilded/LICENSE.txt。
function JokerArt() {
  return (
    <>
      <text
        fontFamily="'Times New Roman', Georgia, serif"
        fontWeight="bold"
        fontSize="36"
        textAnchor="middle"
        x="17.5 17.5 17.5 17.5 17.5"
        y="28 54.5 81 107.5 134"
      >
        JOKER
      </text>
      <g
        transform="translate(65 60) scale(.65)"
        fill="url(#ddz-joker-gold)"
        stroke="#6a4a10"
        strokeWidth="2"
        strokeLinejoin="round"
      >
        <path
          d="M-44 26c4-26 10-44 22-58 6 14 10 30 22 40 12-10 16-26 22-40 12 14 18 32 22 58z"
          fill="currentColor"
          stroke="#1e2230"
          strokeWidth="3"
        />
        <path d="M-44 26c12-8 76-8 88 0v10h-88z" strokeWidth="2.5" />
        <circle cx="-22" cy="-32" r="7" />
        <circle cy="-10" r="7" />
        <circle cx="22" cy="-32" r="7" />
        <path d="M0 40 4.4 51.9 17.1 52.4 7.2 60.3 10.6 72.6 0 65.6 -10.6 72.6 -7.2 60.3 -17.1 52.4 -4.4 51.9Z" />
      </g>
    </>
  );
}

export function CardArt({ theme, card, compact = false }) {
  const [failed, setFailed] = useState(null);
  if (!theme || theme === 'gilded' || failed === theme) {
    return <GildedArt card={card} compact={compact} />;
  }

  const layers = themeCard(theme, card, compact);
  const onError = () => setFailed(theme);
  if (layers.back) {
    return (
      <img
        className="ddz-art-image"
        src={layers.back}
        alt=""
        draggable={false}
        onError={onError}
      />
    );
  }
  return (
    <span className={`ddz-theme-card${compact ? ' is-compact' : ''}`}>
      {['face', 'art', 'portrait'].map((part) =>
        layers[part] ? (
          <img
            key={part}
            className={`ddz-layer-${part}`}
            src={layers[part]}
            alt=""
            draggable={false}
            onError={onError}
          />
        ) : null,
      )}
      <svg
        className="ddz-corner"
        viewBox={compact && !layers.portrait ? '0 0 37 72' : '0 0 100 140'}
        fill={card.red || card.rank === 17 ? '#bb100e' : '#191527'}
        aria-hidden="true"
      >
        {layers.portrait ? (
          <g>
            <rect width="33" height="140" fill="#fff" opacity=".92" />
            <text x="16 16 16 16 16" y="27 53 79 105 131" fontSize="31">
              JOKER
            </text>
          </g>
        ) : (
          <>
            <text
              x="18"
              y="37"
              fontSize="44"
              textLength={card.rank === 10 ? 32 : 28}
              lengthAdjust="spacingAndGlyphs"
            >
              {card.label}
            </text>
            <path
              transform="translate(5 45) scale(.26)"
              d={suitPaths[card.suit]}
            />
          </>
        )}
      </svg>
    </span>
  );
}

function GildedArt({ card, compact }) {
  // 记牌器里放大左上角的点数和花色，双王仍保留完整的竖排字和金冠。
  const cornerOnly = compact && card?.rank < 16;
  const image = cornerOnly ? null : cardImage(card);
  const [failed, setFailed] = useState(null);
  const src = failed === image ? null : image;
  const onError = () => setFailed(image);
  if (!card) {
    return src ? (
      <img
        className="ddz-art-image"
        src={src}
        alt=""
        draggable={false}
        onError={onError}
      />
    ) : (
      <span className="ddz-plain-back">?</span>
    );
  }

  const suit = suitPaths[card.suit];
  return (
    <span
      className={`ddz-gilded${card.red ? ' is-red' : ''}`}
      data-suit={card.suit}
    >
      {src && (
        <img
          className="ddz-court"
          src={src}
          alt=""
          draggable={false}
          onError={onError}
        />
      )}
      <svg
        viewBox={cornerOnly ? '0 0 34 60' : '0 0 100 140'}
        fill="currentColor"
      >
        {card.rank >= 16 ? (
          <JokerArt />
        ) : (
          <>
            <text
              x="17"
              y="29"
              textAnchor="middle"
              fontSize={33}
              letterSpacing="-1"
              textLength={card.rank === 10 ? 30 : undefined}
              lengthAdjust="spacingAndGlyphs"
            >
              {card.label}
            </text>
            <path transform="translate(6 33) scale(.22)" d={suit} />
            {!cornerOnly && !src && (
              <g className="ddz-center-pip">
                <path
                  d="M63 48 96 89 63 130 30 89Z"
                  fill="none"
                  stroke="#c9a15b"
                />
                <path transform="translate(40 66) scale(.46)" d={suit} />
              </g>
            )}
            {!cornerOnly && (
              <path fill="#b98b42" d="M17 60l3 4-3 4-3-4zm67-51 3 5-3 5-3-5z" />
            )}
          </>
        )}
      </svg>
    </span>
  );
}

// 全桌共用金冠渐变和红心滤镜。
export function CardArtFilters() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      style={{ position: 'absolute' }}
    >
      <defs>
        <linearGradient id="ddz-joker-gold" x2="1" y2="1">
          <stop stopColor="#ffe680" />
          <stop offset=".5" stopColor="#e0a82a" />
          <stop offset="1" stopColor="#9a6a10" />
        </linearGradient>
        <filter id="ddz-heart-ink" colorInterpolationFilters="sRGB">
          <feColorMatrix
            in="SourceGraphic"
            values="0 0 0 0 .71
                    0 0 0 0 .13
                    0 0 0 0 .21
                    2 -2 -2 0 -1"
          />
          <feComposite in2="SourceGraphic" operator="atop" />
        </filter>
      </defs>
    </svg>
  );
}
