import { useLayoutEffect, useRef } from 'react';

const positionKey = 'tt.voice.position.v1';

function savedPoint() {
  try {
    const point = JSON.parse(localStorage.getItem(positionKey));
    if (Number.isFinite(point?.x) && Number.isFinite(point?.y)) return point;
  } catch {}
  return null;
}

// 竖屏时牌桌可能整体旋转 90°。保存牌桌坐标，拖动仍跟随屏幕上的指尖。
function geometry(node) {
  const site = node.closest('.tt-site');
  const rotated =
    site && new DOMMatrixReadOnly(getComputedStyle(site).transform).b > 0.9;
  const width = rotated ? innerHeight : innerWidth;
  const height = rotated ? innerWidth : innerHeight;
  const local = (x, y) => (rotated ? { x: y, y: height - x } : { x, y });
  const rect = node.getBoundingClientRect();
  const center = local(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const shift = new DOMMatrixReadOnly(getComputedStyle(node).transform);
  const clamp = (v, size, span) =>
    Math.max(size / 2 + 5, Math.min(span - size / 2 - 5, v));
  const place = (point) => {
    const x = clamp(point.x * width, node.offsetWidth, width);
    const y = clamp(point.y * height, node.offsetHeight, height);
    node.style.transform =
      'translate(' +
      (x - center.x + shift.e) +
      'px,' +
      (y - center.y + shift.f) +
      'px)';
  };
  return { width, height, local, center, place };
}

export function useVoiceDrag(enabled) {
  const controls = useRef(null);
  const drag = useRef(null);
  const moved = useRef(false);
  useLayoutEffect(() => {
    const node = controls.current;
    if (!node || !enabled) return;
    const restore = () => {
      const point = savedPoint();
      if (point && !drag.current) geometry(node).place(point);
    };
    restore();
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(restore) : null;
    observer?.observe(node);
    const table = node.closest('.tt-main');
    if (table) observer?.observe(table);
    window.addEventListener('resize', restore);
    return () => {
      drag.current = null;
      observer?.disconnect();
      window.removeEventListener('resize', restore);
      node.style.transform = '';
    };
  }, [enabled]);

  const handlers = {
    title: '点击开关麦，拖动调整位置',
    onPointerDown(event) {
      if (!event.isPrimary || event.button !== 0) return;
      const frame = geometry(controls.current);
      moved.current = false;
      drag.current = {
        ...frame,
        start: frame.local(event.clientX, event.clientY),
        id: event.pointerId,
        original: controls.current.style.transform,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event) {
      const d = drag.current;
      if (d?.id !== event.pointerId) return;
      const p = d.local(event.clientX, event.clientY);
      const dx = p.x - d.start.x,
        dy = p.y - d.start.y;
      if (!moved.current && Math.hypot(dx, dy) < 6) return;
      moved.current = true;
      d.point = {
        x: (d.center.x + dx) / d.width,
        y: (d.center.y + dy) / d.height,
      };
      d.place(d.point);
    },
    onPointerUp(event) {
      const d = drag.current;
      if (d?.id !== event.pointerId) return;
      drag.current = null;
      if (d.point) {
        try {
          localStorage.setItem(positionKey, JSON.stringify(d.point));
        } catch {}
      }
    },
    onLostPointerCapture(event) {
      const d = drag.current;
      if (d?.id !== event.pointerId) return;
      controls.current.style.transform = d.original;
      drag.current = null;
    },
    onClickCapture(event) {
      if (moved.current && event.detail !== 0) {
        event.stopPropagation();
        event.preventDefault();
      }
    },
    onContextMenu: (event) => event.preventDefault(),
  };
  return [controls, enabled ? handlers : {}];
}
