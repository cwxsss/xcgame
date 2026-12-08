import React from 'react';

/**
 * 小褚游戏厅专属品牌图标组件（矢量 SVG，适配顶栏、登录门控与弹窗）
 */
export function BrandLogo({ size = 26, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="xcBrandBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#0b1220" />
        </linearGradient>
        <linearGradient id="xcBrandGold" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="50%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="15"
        fill="url(#xcBrandBg)"
        stroke="url(#xcBrandGold)"
        strokeWidth="3"
      />
      <path
        d="M32 13L46 25L41 44H23L18 25L32 13Z"
        fill="url(#xcBrandGold)"
      />
      <path d="M32 19L40 27L32 39L24 27L32 19Z" fill="#0f172a" />
      <circle cx="32" cy="27.5" r="3" fill="#fde68a" />
      <rect x="21" y="47" width="22" height="4" rx="2" fill="url(#xcBrandGold)" />
    </svg>
  );
}
