import React, { useEffect, useRef, useState } from 'react';
import { InteractionFlight, InteractionIcon } from './InteractionFlight';
import { hasMaleChat, quickChats } from './quickChats';
import { voiceUrl } from './voicePack';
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

export function InteractionMenu({ target, name, close, send }) {
  const [cooling, setCooling] = useState(false);
  useEffect(() => {
    if (!cooling) return;
    const timer = setTimeout(() => setCooling(false), interactionCooldown);
    return () => clearTimeout(timer);
  }, [cooling]);
  if (!target) return null;
  function dispatch(payload) {
    send(payload);
    setCooling(true);
    close();
  }
  return (
    <section
      className="ddz-popover ddz-reactions"
      data-ddz-popup
      aria-label="牌桌互动"
    >
      <header>
        <strong>和 {name} 互动</strong>
        <small>{cooling ? '稍等一下…' : '全桌可见'}</small>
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
            onClick={() => dispatch({ type: 'ddz-interaction', kind, target })}
          >
            <InteractionIcon kind={kind} />
            {label}
          </button>
        ))}
      </div>
      <details className="ddz-quick-chat">
        <summary>
          快捷聊天 <small>点选后全桌可见</small>
        </summary>
        <div className="ddz-voice-list">
          {Object.entries(quickChats).map(([code, text]) => (
            <button
              type="button"
              key={code}
              disabled={cooling}
              onClick={() =>
                dispatch({ type: 'ddz-quick-chat', code: Number(code) })
              }
            >
              {text}
            </button>
          ))}
        </div>
      </details>
    </section>
  );
}

// Use layout coordinates so a CSS-rotated mobile table still aims at the seat
// on this screen. Other players may have a different left/right arrangement.
function seatCenter(arena, seat) {
  const anchor = arena.querySelector('[data-ddz-seat="' + seat + '"]');
  if (!anchor) return null;
  // The scenery fills the arena. Portraits are centered on their CSS left
  // coordinate with translateX(-50%), so offsetLeft already marks the center.
  return {
    x: anchor.offsetLeft,
    y: anchor.offsetTop + anchor.offsetHeight * 0.32,
    self: anchor.classList.contains('is-self'),
  };
}

export function InteractionLayer({
  arena,
  messages = [],
  audio,
  myId,
  displayName,
}) {
  const cursor = useRef(messages.length);
  const [flights, setFlights] = useState([]);
  const [chat, setChat] = useState(null);
  useEffect(() => {
    if (!chat) return;
    const timer = setTimeout(() => setChat(null), 4000);
    return () => clearTimeout(timer);
  }, [chat]);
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
      if (message.payload.type === 'ddz-quick-chat') {
        const { code } = message.payload;
        const male = message.sender === myId && hasMaleChat(code);
        setChat(message);
        audio?.playExtra(voiceUrl(male ? 'male' : 'female', 'chat-' + code));
        continue;
      }
      const {
        sender,
        payload: { kind, target },
      } = message;
      const from = seatCenter(arena.current, sender);
      const to = seatCenter(arena.current, target);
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
  }, [messages, arena, audio, myId]);

  return (
    <>
      {chat && (
        <div className="ddz-chat-bubble" role="status">
          <strong>{displayName(chat.sender)}</strong>
          {quickChats[chat.payload.code]}
        </div>
      )}
      {flights.map(({ message, from, to }) => (
        <div
          key={message.id}
          className="ddz-flight"
          data-self={to.self}
          data-action={message.payload.kind}
          data-from={message.sender}
          data-to={message.payload.target}
        >
          <InteractionFlight kind={message.payload.kind} from={from} to={to} />
        </div>
      ))}
    </>
  );
}
