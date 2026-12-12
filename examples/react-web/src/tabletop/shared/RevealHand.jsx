import React, { useEffect, useMemo, useRef, useState } from 'react';
import './reveal-hand.css';

const MODES = [
  ['fan', '直接翻开'],
  ['sequence', '逐张展开'],
  ['scratch', '搓牌查看'],
];

function storageKey(game) {
  return `xcgame.reveal-mode.${game || 'cards'}`;
}

/**
 * A local-only presentation for games that reveal their hand in stages.
 * The server remains the source of truth. Cards that are not in `cards` are
 * never rendered here, so this component cannot reveal a hidden card early.
 */
export function RevealHand({
  cards = [],
  detail,
  game = 'cards',
  Face,
  marked = new Set(),
  over = false,
}) {
  const visible = useMemo(() => cards.filter((c) => c && !c.hidden), [cards]);
  const [mode, setMode] = useState(() => {
    try {
      return localStorage.getItem(storageKey(game)) || 'fan';
    } catch {
      return 'fan';
    }
  });
  const [revealed, setRevealed] = useState(() => (over ? visible.length : 0));
  const [scratch, setScratch] = useState(() =>
    visible.map(() => (over ? 1 : 0)),
  );
  const drag = useRef(null);

  useEffect(() => {
    setRevealed(over ? visible.length : 0);
    setScratch(visible.map(() => (over ? 1 : 0)));
    drag.current = null;
  }, [over, visible.length]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey(game), mode);
    } catch {
      // Private browsing may reject localStorage. The control still works.
    }
  }, [game, mode]);

  if (!cards.length) return null;

  const allRevealed =
    over ||
    mode === 'fan' ||
    (mode === 'sequence' && revealed >= visible.length) ||
    (mode === 'scratch' &&
      scratch.length === visible.length &&
      scratch.every((value) => value >= 1));

  const chooseMode = (next) => {
    setMode(next);
    if (next === 'fan' || over) {
      setRevealed(visible.length);
      setScratch(visible.map(() => 1));
    } else {
      setRevealed(0);
      setScratch(visible.map(() => 0));
    }
  };

  const revealNext = () =>
    setRevealed((current) => Math.min(visible.length, current + 1));

  const startScratch = (index, event) => {
    if (
      mode !== 'scratch' ||
      over ||
      scratch[index] >= 1 ||
      !event.isPrimary ||
      event.button !== 0
    )
      return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.currentTarget.classList.add('is-dragging');
    drag.current = {
      index,
      pointerId: event.pointerId,
      width: event.currentTarget.offsetWidth || 1,
      startX: event.clientX,
      start: scratch[index] ?? 0,
    };
    event.currentTarget.style.setProperty(
      '--rh-progress',
      String(scratch[index] ?? 0),
    );
  };

  const moveScratch = (event) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    const { width, startX, start } = drag.current;
    const next = Math.max(
      0,
      Math.min(1, start + (event.clientX - startX) / width),
    );
    drag.current.progress = next;
    event.currentTarget.style.setProperty('--rh-progress', String(next));
  };

  const endScratch = (event) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    const { index } = drag.current;
    const progress = drag.current.progress ?? drag.current.start ?? 0;
    const settled = event.type !== 'pointercancel' && progress >= 0.55 ? 1 : 0;
    event.currentTarget.style.setProperty('--rh-progress', String(settled));
    event.currentTarget.classList.remove('is-dragging');
    setScratch((current) =>
      current.map((value, i) => (i === index ? settled : value)),
    );
    drag.current = null;
  };

  return (
    <section className={`rh-root rh-${mode}`} aria-label="手牌翻牌方式">
      <div
        className={`rh-toolbar${over ? ' is-hidden' : ''}`}
        role="group"
        aria-label="翻牌方式"
        aria-hidden={over}
      >
        {MODES.map(([value, label]) => (
          <button
            key={value}
            className={mode === value ? 'rh-choice is-active' : 'rh-choice'}
            type="button"
            aria-pressed={mode === value}
            onClick={() => chooseMode(value)}
          >
            {label}
          </button>
        ))}
        {visible.length > 0 && mode === 'sequence' && !allRevealed && (
          <button type="button" className="rh-next" onClick={revealNext}>
            翻第 {revealed + 1} 张
          </button>
        )}
        {visible.length > 0 && mode === 'scratch' && !allRevealed && (
          <span className="rh-help">向右搓开</span>
        )}
      </div>
      <div className="cr-hand rh-hand" role="list" aria-label="手牌">
        {cards.map((card, index) => {
          if (!card || card.hidden)
            return (
              <span key={'back' + index} className="rh-card">
                <Face card={null} />
              </span>
            );
          const amount =
            mode === 'fan' || over
              ? 1
              : mode === 'sequence'
                ? index < revealed
                  ? 1
                  : 0
                : scratch[index] || 0;
          const face = (
            <span
              aria-hidden={amount < 1}
              className={`rh-face${!card || card.hidden ? ' is-hidden-card' : ''}`}
              style={
                mode === 'scratch'
                  ? {
                      clipPath:
                        'inset(0 calc((1 - var(--rh-progress, 0)) * 100%) 0 0)',
                    }
                  : undefined
              }
            >
              <Face card={card} won={marked.has(card)} />
            </span>
          );
          return (
            <span
              className={`rh-card ${amount >= 1 ? 'is-open' : ''} ${
                mode === 'sequence' && index === revealed ? 'is-current' : ''
              }`}
              style={
                mode === 'scratch' ? { '--rh-progress': amount } : undefined
              }
              key={card.id ?? index}
              role="listitem"
              onPointerDown={(event) => startScratch(index, event)}
              onPointerMove={moveScratch}
              onPointerUp={endScratch}
              onPointerCancel={endScratch}
              onLostPointerCapture={endScratch}
            >
              {face}
              {amount < 1 && (
                <span
                  className="rh-cover"
                  style={{
                    clipPath: 'inset(0 0 0 calc(var(--rh-progress, 0) * 100%))',
                  }}
                  aria-label="未翻开"
                >
                  {mode === 'scratch' && (
                    <svg
                      className="rh-gesture"
                      viewBox="0 0 32 32"
                      aria-hidden="true"
                    >
                      <path
                        fill="currentColor"
                        d="M10 18V6a2 2 0 0 1 4 0v9h1v-4a2 2 0 0 1 4 0v5h1v-3a2 2 0 0 1 4 0v5h1v-2a2 2 0 0 1 4 0v4q0 5-4 9H13L4 19a2.3 2.3 0 0 1 3-3.4Z"
                      />
                      <path
                        d="M4 6h3M2 10h5"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  )}
                </span>
              )}
              {mode === 'sequence' && index === revealed && amount < 1 && (
                <button
                  className="rh-flip"
                  type="button"
                  aria-label={`翻开第 ${index + 1} 张`}
                  onClick={revealNext}
                >
                  翻开
                </button>
              )}
            </span>
          );
        })}
      </div>
      <p className="rh-detail" aria-live="polite">
        {allRevealed && detail ? detail : '\u00a0'}
      </p>
    </section>
  );
}

export default RevealHand;
