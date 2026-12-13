import React, { useEffect, useRef, useState } from 'react';
import { InteractionFlight, InteractionIcon } from './InteractionFlight';
import {
  interactionLabels,
  interactionCooldown,
  isInteraction,
} from './interactions';

export function useTablePopup() {
  const [popup, setPopup] = useState(null);
  useEffect(() => {
    if (popup == null) return;
    const outside = (e) => {
      if (!e.target.closest?.('[data-ddz-popup]')) setPopup(null);
    };
    const escape = (e) => {
      if (e.key === 'Escape') {
        document
          .querySelector('[data-ddz-popup][aria-expanded="true"]')
          ?.focus();
        setPopup(null);
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [popup]);
  return [popup, (id) => setPopup(id === popup ? null : id)];
}

export function useInteractionCooldown() {
  const [cooling, setCooling] = useState(false);
  useEffect(() => {
    if (!cooling) return;
    const timer = setTimeout(() => setCooling(false), interactionCooldown);
    return () => clearTimeout(timer);
  }, [cooling]);
  return [cooling, () => setCooling(true)];
}

export function InteractionMenu({ target, name, close, send, cooling }) {
  return (
    <section
      className="ddz-popover ddz-reactions"
      data-ddz-popup
      aria-label="牌桌互动"
    >
      <header>
        <strong>和 {name} 互动</strong>
        {cooling && <small>稍等一下…</small>}
        <button
          type="button"
          aria-label="关闭互动"
          className="ddz-pop-close"
          onClick={close}
        >
          ×
        </button>
      </header>
      <div>
        {Object.entries(interactionLabels).map(([kind, label]) => (
          <button
            type="button"
            key={kind}
            data-action={kind}
            disabled={cooling}
            onClick={() => {
              send({ type: 'ddz-interaction', kind, target });
              close();
            }}
          >
            <InteractionIcon kind={kind} />
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

// Use layout coordinates so a CSS-rotated mobile table still aims at the seat
// on this screen. Other players may have a different left/right arrangement.
function seatCenter(arena, seat, receiving = false) {
  const anchor = arena.querySelector('[data-ddz-seat="' + seat + '"]');
  if (!anchor) return null;
  // Leave the play buttons in the middle and the countdown on the right clear.
  const ownBar = receiving && anchor.classList.contains('ddz-my-bar');
  let x = ownBar
    ? Math.min(64, anchor.offsetWidth * 0.13)
    : anchor.offsetWidth / 2;
  let y = anchor.offsetHeight / 2;
  for (let node = anchor; node && node !== arena; node = node.offsetParent) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return { x, y, ownBar };
}

export function InteractionLayer({ arena, messages = [], audio }) {
  const cursor = useRef(messages.length);
  const [flights, setFlights] = useState([]);
  const timers = useRef(new Set());
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) clearTimeout(timer);
      pending.clear();
    };
  }, []);
  useEffect(() => {
    // The sender gets the same server echo as the other seats. Do not also
    // play on click or replay buffered history on mount/reconnect.
    const start = cursor.current;
    cursor.current = messages.length;
    if (document.hidden || !arena.current) return;
    for (const message of messages.slice(start)) {
      if (!isInteraction(message)) continue;
      const {
        sender,
        payload: { kind, target },
      } = message;
      const from = seatCenter(arena.current, sender);
      const to = seatCenter(arena.current, target, true);
      if (!from || !to) continue;
      const flight = { message, from, to };
      setFlights((prev) => [...prev, flight]);
      audio?.playInteraction(kind);
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        setFlights((prev) => prev.filter((f) => f !== flight));
      }, 1800);
      timers.current.add(timer);
    }
  }, [messages, arena, audio]);

  return flights.map(({ message, from, to }) => (
    <div
      key={message.id}
      className="ddz-flight"
      data-self={to.ownBar}
      data-action={message.payload.kind}
      data-from={message.sender}
      data-to={message.payload.target}
    >
      <InteractionFlight kind={message.payload.kind} from={from} to={to} />
    </div>
  ));
}
