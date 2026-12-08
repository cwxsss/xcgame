import React, { useEffect, useRef, useState } from 'react';

/**
 * 通用回合强提醒 Hook：
 * - 当 active 由 false 变为 true 时，触发 2 秒瞬态顶部提示 + 可选提示音回调
 * - 实时计算倒计时进度条百分比与颜色等级（ok / warn / danger）
 */
export function useTurnCue({
  active,
  endsAt,
  actionSeconds = 60,
  now = Date.now(),
  onTurnStart,
}) {
  const [toastVisible, setToastVisible] = useState(false);
  const prevActiveRef = useRef(false);
  const onTurnStartRef = useRef(onTurnStart);
  onTurnStartRef.current = onTurnStart;

  useEffect(() => {
    if (active && !prevActiveRef.current) {
      setToastVisible(true);
      onTurnStartRef.current?.();
      const timer = window.setTimeout(() => setToastVisible(false), 2000);
      prevActiveRef.current = true;
      return () => window.clearTimeout(timer);
    }
    if (!active) {
      prevActiveRef.current = false;
      setToastVisible(false);
    }
    return undefined;
  }, [active]);

  const totalMs = Math.max(1, actionSeconds * 1000);
  const remainMs = endsAt != null ? Math.max(0, endsAt - now) : null;
  const progress =
    remainMs != null
      ? (() => {
          const pct = Math.max(0, Math.min(100, (remainMs / totalMs) * 100));
          const sec = Math.ceil(remainMs / 1000);
          const level = sec <= 10 ? 'danger' : sec <= 20 ? 'warn' : 'ok';
          return { pct, level };
        })()
      : null;

  return { toastVisible, progress };
}

export function TurnCueToast({ visible, text = '✨ 轮到你行动了' }) {
  if (!visible) return null;
  return (
    <div className="splendor-turn-toast" role="status" aria-live="polite">
      {text}
    </div>
  );
}

export function TurnProgressBar({ progress }) {
  return (
    <div
      className={`splendor-turn-progress${progress ? ' is-active' : ''}`}
      aria-hidden="true"
    >
      <div
        className={`splendor-turn-progress__fill is-${progress?.level ?? 'ok'}`}
        style={{ width: `${progress ? progress.pct : 0}%` }}
      />
    </div>
  );
}
