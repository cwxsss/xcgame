import { useCallback, useEffect, useRef, useState } from 'react';
import { getGameAudioVolume } from '../gameAudioMix';

// Card tables keep their effects local so opening several rooms in different
// tabs does not create a shared audio channel or leak private hand data.
const SOUND_KEY = 'tabletop-card-sound';
const THEME_PITCH = {
  holdem: 0,
  zjh: 55,
  niuniu: -35,
  paigow: -70,
  paodekuai: 80,
  colorcards: 125,
};
const colors = ['#f6c85f', '#65d6c0', '#ec7070', '#79a9ef'];

function readSoundPreference() {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

function cardSignature(card) {
  if (!card) return '-';
  if (card.hidden) return 'hidden';
  return [card.id, card.label, card.suit, card.color, card.pips?.join('.')]
    .filter((part) => part != null)
    .join(':');
}

function tableState(model, ctx, game) {
  const players = model?.players ?? [];
  const board = model?.board ?? [];
  return {
    phase: model?.phase ?? '',
    pot: Number(model?.pot ?? 0),
    boardCount: board.length,
    board: board.map(cardSignature).join('|'),
    hands: players
      .map((player) =>
        [player.id, (player.cards ?? []).map(cardSignature).join(',')].join(
          ':',
        ),
      )
      .join('|'),
    active: players.find((player) => player.active)?.id ?? '',
    over: Boolean(ctx?.gameover),
    game,
  };
}

function animationAllowed() {
  return (
    typeof window !== 'undefined' &&
    typeof Element !== 'undefined' &&
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

function playTone(audioRef, enabled, game, eventName) {
  if (!enabled || typeof window === 'undefined') return;
  const mix = getGameAudioVolume(1);
  if (!mix) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  try {
    if (!audioRef.current) audioRef.current = new AudioContext();
    const audio = audioRef.current;
    const now = audio.currentTime;
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const base = 240 + (THEME_PITCH[game] ?? 0);
    const notes = {
      deal: [base, base * 1.25],
      flip: [base * 1.4],
      chip: [base * 1.9],
      select: [base * 1.2, base * 1.6],
      check: [base * 0.9, base * 0.9],
      fold: [base, base * 0.65],
      turn: [base * 1.5, base * 1.9],
      win: [base, base * 1.25, base * 1.5, base * 2],
      lose: [base * 1.15, base * 0.9],
    }[eventName] ?? [base];
    notes.forEach((frequency, index) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const start = now + index * (eventName === 'win' ? 0.09 : 0.06);
      oscillator.type = eventName === 'chip' ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(
        (eventName === 'chip' ? 0.035 : 0.055) * mix,
        start + 0.012,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.14);
    });
  } catch {
    // Audio is an enhancement. Browsers may reject it before a gesture.
  }
}

function animate(node, keyframes, options, activeAnimations) {
  if (!animationAllowed() || !node?.animate) return;
  try {
    const animation = node.animate(keyframes, {
      duration: 420,
      easing: 'cubic-bezier(.22,.8,.28,1)',
      fill: 'backwards',
      ...options,
    });
    activeAnimations.add(animation);
    animation.finished
      .catch(() => {})
      .finally(() => activeAnimations.delete(animation));
  } catch {
    // Web Animations is unavailable in some embedded browsers.
  }
}

function animateCards(table, activeAnimations, flip = false) {
  const cards = table.querySelectorAll(
    '.cr-hand .cr-face, [data-seat] .cr-row .cr-face',
  );
  const center = table.querySelector('.cr-center').getBoundingClientRect();
  cards.forEach((card, index) => {
    const r = card.getBoundingClientRect();
    const dx = center.left + center.width / 2 - r.left - r.width / 2;
    const dy = center.top + center.height / 2 - r.top - r.height / 2;
    animate(
      card,
      [
        {
          opacity: 0,
          transform: flip
            ? 'rotateY(90deg)'
            : 'translate(' + dx + 'px,' + dy + 'px) rotate(-20deg) scale(.5)',
        },
        { opacity: 1, transform: 'translateY(0) rotate(0)' },
      ],
      { delay: Math.min(index * 35, 280), duration: 360 },
      activeAnimations,
    );
  });
}

function animateBoard(table, activeAnimations, previousCount) {
  const cards = table.querySelectorAll('.cr-center .cr-row .cr-face');
  const fast = table.dataset.game === 'holdem';
  cards.forEach((card, index) => {
    if (fast && (index < previousCount || card.classList.contains('cr-back')))
      return;
    animate(
      card,
      [
        { opacity: 0.5, transform: 'rotateY(90deg) scale(.82)' },
        { opacity: 1, transform: 'rotateY(0) scale(1)' },
      ],
      fast
        ? { delay: (index - previousCount) * 25, duration: 180 }
        : { delay: index * 80, duration: 400 },
      activeAnimations,
    );
  });
}

function animateResult(table, winners, playerID, activeAnimations) {
  const winnerSet = new Set((winners ?? []).map(String));

  animate(
    table,
    [
      { filter: 'brightness(1)' },
      { filter: 'brightness(1.22)' },
      { filter: 'brightness(1)' },
    ],
    { duration: 720, easing: 'ease-out' },
    activeAnimations,
  );
  table.querySelectorAll('.cr-me, .cr-seats article').forEach((seat) => {
    animate(
      seat,
      winnerSet.has(seat.dataset.seat)
        ? [
            { boxShadow: '0 0 0 1px #ffd578' },
            { boxShadow: '0 0 0 3px #ffe99b, 0 0 24px #ffd76b99' },
            { boxShadow: '0 0 0 1px #ffd578' },
          ]
        : [{ opacity: 1 }, { opacity: 0.74 }, { opacity: 1 }],
      { duration: 820 },
      activeAnimations,
    );
  });
}

function animateChips(table, delta, activeAnimations, actor) {
  const pot = table.querySelector('.cr-pot');
  if (!pot || !animationAllowed()) return;
  const source =
    table.querySelector('[data-seat="' + actor + '"] .cr-avatar') ||
    table.querySelector('.cr-seats article.cr-active') ||
    table.querySelector('.cr-me');
  const tableRect = table.getBoundingClientRect();
  const sourceRect = (source ?? table).getBoundingClientRect();
  const targetRect = pot.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '7',
    overflow: 'hidden',
  });
  if (getComputedStyle(table).position === 'static')
    table.style.position = 'relative';
  table.append(layer);
  const count = Math.max(1, Math.min(5, Math.abs(delta) || 1));
  for (let index = 0; index < count; index += 1) {
    const chip = document.createElement('span');
    chip.textContent = '';
    Object.assign(chip.style, {
      position: 'absolute',
      left: `${sourceRect.left - tableRect.left + sourceRect.width / 2 - 8}px`,
      top: `${sourceRect.top - tableRect.top + sourceRect.height / 2 - 8}px`,
      borderRadius: '50%',
      border: '2px dashed white',
      background: colors[index % colors.length],
      boxShadow: '0 2px 4px #1119',
      width: '16px',
      height: '16px',
      color: colors[index % colors.length],
      fontSize: '14px',
      lineHeight: '16px',
      textAlign: 'center',
      textShadow: '0 1px 3px #001b19',
    });
    layer.append(chip);
    const drift = (index - (count - 1) / 2) * 16;
    animate(
      chip,
      [
        { transform: 'translate(0, 0) scale(.7)', opacity: 0.15 },
        {
          transform: `translate(${drift}px, -8px) scale(1.15)`,
          opacity: 1,
          offset: 0.28,
        },
        {
          transform: `translate(${targetRect.left - sourceRect.left + (targetRect.width - sourceRect.width) / 2 + drift}px, ${targetRect.top - sourceRect.top + (targetRect.height - sourceRect.height) / 2}px) scale(.75)`,
          opacity: 0,
        },
      ],
      table.dataset.game === 'holdem'
        ? { duration: 160, delay: index * 12 }
        : { duration: 560, delay: index * 45 },
      activeAnimations,
    );
  }
  window.setTimeout(() => layer.remove(), 850);
}

export function useCardEffects(ref, game, G, ctx, model, playerID) {
  const [sound, setSound] = useState(readSoundPreference);
  const audioRef = useRef(null);
  const previousRef = useRef(null);
  const activeAnimations = useRef(new Set());
  const lastSoundRef = useRef({});

  const play = useCallback(
    (eventName) => {
      const now = Date.now();
      if (now - (lastSoundRef.current[eventName] ?? 0) < 80) return;
      lastSoundRef.current[eventName] = now;
      playTone(audioRef, sound, game, eventName);
    },
    [game, sound],
  );
  const toggleSound = useCallback(() => {
    setSound((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
      } catch {
        // Private browsing may deny localStorage.
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const table = ref?.current;
    if (!table) return undefined;
    const current = tableState(model, ctx, game);
    const previous = previousRef.current;
    previousRef.current = current;
    if (!previous || previous.game !== current.game) {
      if (!current.over) {
        animateCards(table, activeAnimations.current);
        play('deal');
      }
      return;
    }

    const handChanged = previous.hands !== current.hands;
    const boardChanged = previous.board !== current.board;
    const potChanged = previous.pot !== current.pot;
    const activeChanged = previous.active !== current.active;
    const gameEnded = !previous.over && current.over;
    if (handChanged && !['colorcards', 'paodekuai'].includes(game)) {
      animateCards(table, activeAnimations.current, true);
      play('flip');
    }
    if (
      (boardChanged &&
        previous.board &&
        ['paodekuai', 'colorcards'].includes(game)) ||
      gameEnded
    ) {
      const dest = table.querySelector('.cr-center').getBoundingClientRect();
      const back = document.createElement('span');
      back.className = 'cr-face cr-back';
      Object.assign(back.style, {
        position: 'fixed',
        left: dest.left + dest.width / 2 - 16 + 'px',
        top: dest.top + dest.height / 2 - 20 + 'px',
        width: '32px',
        pointerEvents: 'none',
        zIndex: 10,
      });
      if (animationAllowed()) {
        document.body.append(back);
        animate(
          back,
          [
            { opacity: 1 },
            {
              opacity: 0,
              transform: 'translate(55px,-22px) rotate(20deg) scale(.45)',
            },
          ],
          { duration: 300 },
          activeAnimations.current,
        );
        window.setTimeout(() => back.remove(), 310);
      }
    }
    if (game === 'colorcards' && handChanged && !boardChanged) play('deal');
    if (boardChanged) {
      animateBoard(table, activeAnimations.current, previous.boardCount);
      play('flip');
    }
    if (potChanged && current.pot > previous.pot) {
      animateChips(
        table,
        current.pot - previous.pot,
        activeAnimations.current,
        previous.active,
      );
      play('chip');
    }
    if (activeChanged && current.active === String(playerID)) play('turn');
    if (gameEnded) {
      const winners = ctx.gameover?.winners ?? [];
      animateResult(table, winners, playerID, activeAnimations.current);
      play(
        ctx.gameover?.draw
          ? 'turn'
          : winners.map(String).includes(String(playerID))
            ? 'win'
            : 'lose',
      );
    }
    return undefined;
  }, [G, ctx, game, model, playerID, play, ref]);

  useEffect(
    () => () => {
      activeAnimations.current.forEach((animation) => animation.cancel());
      activeAnimations.current.clear();
      audioRef.current?.close?.().catch?.(() => {});
      audioRef.current = null;
    },
    [],
  );

  return { sound, toggleSound, play };
}

export default useCardEffects;
