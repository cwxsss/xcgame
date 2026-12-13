import './paodekuai-hand.css';
import React, { useCallback, useMemo, useRef } from 'react';

// 跑得快的牌按牌点从大到小排列，较大的牌始终靠左，方便手机上快速找牌。
const suitOrder = { '♠': 4, '♥': 3, '♣': 2, '♦': 1 };

function compareCards(a, b) {
  return (
    (Number(b?.rank) || 0) - (Number(a?.rank) || 0) ||
    (suitOrder[b?.suit] || 0) - (suitOrder[a?.suit] || 0) ||
    String(a?.id ?? '').localeCompare(String(b?.id ?? ''))
  );
}

function cardLabel(card) {
  return [card?.label, card?.suit].filter(Boolean).join('') || '未知牌';
}

/**
 * 跑得快专用手牌。
 *
 * 除了点击外，按住一张牌后横向滑过其他牌，会选择/取消这一段牌。
 * picked 和 setPicked 由牌桌持有，组件只负责顺序、手势及视觉反馈。
 */
export function PaodekuaiHand({
  cards = [],
  picked = [],
  setPicked,
  selectable = false,
  setError,
  marked,
  Face,
}) {
  const dragging = useRef(null);

  const buttons = useRef(new Map());
  const ordered = useMemo(() => [...cards].sort(compareCards), [cards]);

  const toggle = useCallback(
    (card) => {
      if (!selectable || !setPicked) return;
      setError?.('');
      setPicked((current) =>
        current.includes(card.id)
          ? current.filter((id) => id !== card.id)
          : [...current, card.id],
      );
    },
    [selectable, setError, setPicked],
  );

  // 捕获指针后事件始终发给起点，用每张牌的可见左边缘计算滑选范围。
  const onPointerDown = (event, index, card) => {
    if (!selectable || event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    // 横向牌桌在竖屏设备上顺时针旋转，牌列沿屏幕 Y 轴展开。
    const boxes = ordered.map((c) =>
      buttons.current.get(c.id).getBoundingClientRect(),
    );
    const vertical =
      boxes.length > 1 &&
      Math.abs(boxes[1].top - boxes[0].top) >
        Math.abs(boxes[1].left - boxes[0].left);
    dragging.current = {
      id: event.pointerId,
      start: index,
      last: index,
      original: picked,
      remove: picked.includes(card.id),
      vertical,
      edges: boxes.map((box) => (vertical ? box.top : box.left)),
    };
    toggle(card);
  };
  const onPointerMove = (event) => {
    const d = dragging.current;
    if (!d || d.id !== event.pointerId) return;
    const coordinate = d.vertical ? event.clientY : event.clientX;
    let to = 0;
    while (to + 1 < d.edges.length && coordinate >= d.edges[to + 1]) to++;
    if (to === d.last) return;
    d.last = to;
    const next = new Set(d.original);
    for (const card of ordered.slice(
      Math.min(to, d.start),
      Math.max(to, d.start) + 1,
    )) {
      if (d.remove) next.delete(card.id);
      else next.add(card.id);
    }
    setPicked([...next]);
  };
  const stopDragging = (event) => {
    const d = dragging.current;
    if (d?.id !== event.pointerId) return;
    if (event.type === 'pointercancel') setPicked(d.original);
    dragging.current = null;
  };
  const onKeyDown = (event, index, card) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggle(card);
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = index + (event.key === 'ArrowLeft' ? -1 : 1);
    const target = buttons.current.get(ordered[next]?.id);
    target?.focus();
  };

  return (
    <div
      className="cr-hand cr-pdk-hand"
      role="group"
      aria-label="跑得快手牌，左侧为大牌"
      style={{ '--steps': Math.max(ordered.length - 1, 1) }}
      onPointerMove={onPointerMove}
      onLostPointerCapture={stopDragging}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
    >
      {ordered.map((card, index) => {
        const selected = picked.includes(card.id);
        const content = <Face card={card} won={marked?.has?.(card)} />;
        if (!selectable) return React.cloneElement(content, { key: card.id });
        return (
          <button
            key={card.id}
            ref={(node) => {
              if (node) buttons.current.set(card.id, node);
              else buttons.current.delete(card.id);
            }}
            type="button"
            data-card-index={index}
            aria-label={`选择${cardLabel(card)}`}
            aria-pressed={selected}
            className={card.disabled ? 'cr-dim' : ''}
            onPointerDown={(event) => onPointerDown(event, index, card)}
            onKeyDown={(event) => onKeyDown(event, index, card)}
            onClick={(event) => {
              if (event.detail === 0) toggle(card);
            }}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}

export default PaodekuaiHand;
