import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import './card-motion.css';

// A purchase can also add a noble to the log in the same turn. Only play
// the card action once, including when the server confirms a local move.
function latestCardAction(game) {
  return game.actionLog?.find(
    ({ type }) => type === 'buy' || type === 'reserve',
  );
}

function cardFlights(root, previous, game, playerID, action) {
  const owner = action.playerID;
  const mine = String(playerID) === String(owner);
  const buying = action.type === 'buy';
  const fromHand = action.source === 'reserved';
  const tier = action.card?.tier ?? action.tier;
  const deck = root.querySelector(`[data-fx-deck="${tier}"]`);
  const hand = root.querySelector(`[data-fx-reserve="${owner}"]`);
  const player = game.players[owner];
  if (!deck || !hand || !player) return [];
  const oldRow = previous.tiers[tier - 1];
  const index = oldRow.findIndex((card) => card && card.id === action.card?.id);
  // The replacement or empty slot has the outgoing card's position, even
  // if the window scrolled or changed size since the last turn.
  const slot = index >= 0 ? deck.parentElement.children[index + 1] : null;
  let from = slot;
  let to = hand;
  let card = oldRow[index];
  if (buying) {
    card = player.lastPurchase?.card;
    if (card?.id !== action.card.id) return [];
    const area = mine ? '.splendor-mobile-self' : '.splendor-mobile-players';
    to = root.querySelector(`${area} [data-fx-bonus="${owner}-${card.color}"]`);
    if (fromHand) {
      const oldHand = previous.players[owner].reserved;
      const position = oldHand.findIndex((c) => c.id === card.id);
      from = mine ? hand.children[position] : hand;
    }
  } else {
    if (mine) to = hand.children[player.reserved.length - 1];
    if (action.blind) {
      from = deck;
      // Never create a face for someone else's blind draw.
      card = mine ? player.reserved.at(-1) : null;
    }
  }
  const moves = [];
  if (from && to) {
    moves.push({
      kind: action.type,
      from,
      to,
      card,
      tier,
      frame: slot ?? deck.parentElement.children[1],
      blind: action.blind,
      flip: action.blind && mine,
      reveal: !buying && mine,
      opponent: !mine && hand.closest('[data-fx-player]'),
    });
  }
  const replacement = game.tiers[tier - 1][index];
  if (slot && replacement && replacement.id !== action.card.id) {
    moves.push({
      kind: 'deal',
      from: deck,
      to: slot,
      frame: slot,
      card: replacement,
      tier,
      flip: true,
      reveal: true,
    });
  }
  return moves;
}

// Show the card below its owner's seat before docking it. Neighbouring
// players can act just 400ms apart, so each preview stays in its own column.
function showOpponentCard(node, move, start, source, layer, poses, duration) {
  const seat = move.opponent.getBoundingClientRect();
  const label = node.parentElement.querySelector('.splendor-action-caption');
  const center = seat.left + seat.width / 2;
  const zoom = Math.min(
    1.25,
    (seat.width - 14) / source.width,
    224 / source.width,
    128 / source.height,
  );
  const width = Math.min(
    seat.width - 4,
    Math.max(window.innerWidth > 620 ? 124 : 102, source.width * zoom + 10),
  );
  Object.assign(label.style, {
    left: `${center - layer.left - width / 2}px`,
    top: `${Math.max(seat.bottom + 7, 64) - layer.top}px`,
    width: `${width}px`,
    paddingBottom: `${source.height * zoom + 8}px`,
  });
  const x = center - start.left - start.width / 2;
  const y =
    label.getBoundingClientRect().bottom -
    5 -
    (source.height * zoom) / 2 -
    start.top -
    start.height / 2;
  const focus = `translate3d(${x}px,${y}px,0) rotate(0deg) scale(${zoom})`;
  const glow = getComputedStyle(label).boxShadow;
  const rest = getComputedStyle(move.opponent).boxShadow;
  const ease = 'cubic-bezier(.22,.8,.3,1)';
  const timing = { duration, fill: 'both' };
  return [
    node.animate(
      [
        { transform: poses.start, easing: ease },
        { offset: 0.26, transform: focus },
        { offset: 0.76, transform: focus, easing: 'cubic-bezier(.6,0,.24,1)' },
        { transform: poses.end },
      ],
      timing,
    ),
    label.animate(
      [
        { opacity: 0, transform: 'translateY(-6px)' },
        { offset: 0.18, opacity: 1, transform: 'translateY(0)' },
        { offset: 0.73, opacity: 1, transform: 'translateY(0)' },
        { offset: 0.83, opacity: 0, transform: 'translateY(-6px)' },
        { opacity: 0, transform: 'translateY(-6px)' },
      ],
      timing,
    ),
    move.opponent.animate(
      [
        { boxShadow: rest },
        { offset: 0.1, boxShadow: glow },
        { offset: 0.86, boxShadow: glow },
        { boxShadow: rest },
      ],
      duration + 250,
    ),
  ];
}

function animateCard(node, move) {
  const { kind, from, to, flip, reveal, opponent } = move;
  const start = from.getBoundingClientRect();
  const end = to.getBoundingClientRect();
  if (!start.width || !end.width) return [];
  const layer = node.parentElement.getBoundingClientRect();
  const deal = kind === 'deal';
  const duration = opponent ? 1460 : deal ? 530 : kind === 'buy' ? 540 : 600;
  const delay = deal ? 150 : 0;
  // Lay out the face at its normal market size even for tiny reserve slots.
  // Scale the complete face so its artwork and costs never reflow in flight.
  const frame = move.frame.getBoundingClientRect();
  // Deals and blind draws leave the stack as single portrait cards.
  // Only the owner sees the face of a blind draw.
  const backWidth = (frame.height * 5) / 7;
  const source = move.card ? frame : { width: backWidth, height: frame.height };
  if (!source.width || !source.height) return [];
  const dx = end.left + end.width / 2 - start.left - start.width / 2;
  const dy = end.top + end.height / 2 - start.top - start.height / 2;
  const tilt = dx >= 0 ? 1 : -1;
  const lift = Math.min(48, 14 + Math.hypot(dx, dy) * 0.06);
  const fromDeck = deal || move.blind;
  const sx = start.width / (fromDeck ? backWidth : source.width);
  const sy = fromDeck ? sx : start.height / source.height;
  const cruise = Math.min(1, Math.max(sx, sy) * 1.1);
  const landing = Math.min(
    end.width / source.width,
    end.height / source.height,
  );
  Object.assign(node.style, {
    left: `${start.left - layer.left + (start.width - source.width) / 2}px`,
    top: `${start.top - layer.top + (start.height - source.height) / 2}px`,
    width: `${source.width}px`,
    height: `${source.height}px`,
  });

  const pose = (t, rise, angle, x, y = x) =>
    `translate3d(${dx * t}px, ${dy * t - rise}px, 0) rotate(${tilt * angle}deg) scale(${x}, ${y})`;
  const timing = {
    duration,
    delay,
    fill: 'both',
    easing: 'cubic-bezier(.42,0,.38,1)',
  };
  const poses = { start: pose(0, 0, 0, sx, sy), end: pose(1, 0, 0, landing) };
  const animations = opponent
    ? showOpponentCard(node, move, start, source, layer, poses, duration)
    : [
        node.animate(
          [
            { transform: poses.start },
            {
              offset: 0.16,
              transform: pose(0.04, lift * 0.48, -4, sx * 1.04, sy * 1.04),
            },
            {
              offset: 0.57,
              transform: pose(0.52, lift, 4, flip ? 1 : cruise * 0.86),
            },
            {
              offset: 0.9,
              transform: pose(0.96, 2, -1, deal ? 1.025 : landing + 0.08),
            },
            { transform: poses.end },
          ],
          timing,
        ),
      ];
  // Keep the face opaque while it eases into the slot, then crossfade
  // in real time so the stationary card is visible before this one fades.
  const fade = node.animate(
    [
      { opacity: deal ? 0 : 1 },
      { offset: 0.1, opacity: 1 },
      { offset: opponent ? 0.92 : 0.8, opacity: 1 },
      { opacity: 0 },
    ],
    { duration, delay, fill: 'both' },
  );
  animations.push(fade);
  if (flip) {
    animations.push(
      node.firstElementChild.animate(
        [
          { transform: 'perspective(800px) rotateY(-180deg)' },
          { offset: 0.25, transform: 'perspective(800px) rotateY(-163deg)' },
          { offset: 0.8, transform: 'perspective(800px) rotateY(5deg)' },
          { transform: 'perspective(800px) rotateY(0deg)' },
        ],
        timing,
      ),
    );
  }
  // The real element keeps its normal hit area throughout the flight.
  if (reveal) {
    animations.push(
      to.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 80,
        delay: delay + duration - 125,
        fill: 'backwards',
      }),
    );
  }
  animations.push(
    to.animate(
      [
        { boxShadow: '0 0 0 2px #ffe5a2, 0 0 14px #f6be5280' },
        { boxShadow: getComputedStyle(to).boxShadow },
      ],
      { duration: 300, delay: delay + duration - 70, easing: 'ease-out' },
    ),
  );
  return animations;
}

export function CardMotion({
  tableRef,
  game,
  playerID,
  CardFace,
  name,
  colorNames,
}) {
  const previous = useRef(game);
  const layer = useRef(null);
  const [plays, setPlays] = useState([]);
  const finish = useCallback((play) => {
    setPlays((current) => current.filter((item) => item !== play));
  }, []);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = game;
    const action = latestCardAction(game);
    if (
      !action ||
      action.turn <= (latestCardAction(before)?.turn ?? -1) ||
      document.hidden ||
      !layer.current.animate ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const flights = cardFlights(
      tableRef.current,
      before,
      game,
      playerID,
      action,
    );
    if (!flights.length) return;
    const play = { action, flights };
    setPlays((current) => [
      ...current.filter((item) => item.action.playerID !== action.playerID),
      play,
    ]);
  }, [game, playerID, tableRef]);

  return (
    <div className="splendor-card-motion" ref={layer} aria-hidden="true">
      {plays.map((play) => (
        <CardSequence
          key={play.action.turn}
          play={play}
          finish={finish}
          CardFace={CardFace}
          actor={name(play.action.playerID)}
          colorNames={colorNames}
        />
      ))}
    </div>
  );
}

function CardSequence({ play, finish, CardFace, actor, colorNames }) {
  const { flights, action } = play;
  const layer = useRef(null);
  useLayoutEffect(() => {
    const animations = flights.flatMap((move, i) =>
      animateCard(layer.current.children[i], move),
    );
    const clear = () => finish(play);
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    window.addEventListener('resize', clear);
    document.addEventListener('visibilitychange', clear);
    media.addEventListener('change', clear);
    let active = true;
    Promise.allSettled(animations.map((animation) => animation.finished)).then(
      () => {
        if (active) clear();
      },
    );
    return () => {
      active = false;
      window.removeEventListener('resize', clear);
      document.removeEventListener('visibilitychange', clear);
      media.removeEventListener('change', clear);
      animations.forEach((animation) => animation.cancel());
    };
  }, [play, flights, finish]);

  return (
    <div className="splendor-card-sequence" ref={layer}>
      {flights.map(({ card, tier, kind, flip }) => (
        <div className={`splendor-card-flight is-${kind}`} key={kind}>
          <div className="splendor-card-turn">
            {card && <CardFace card={card} flying />}
            {(flip || !card) && (
              <span
                className={`splendor-mobile-tier-label is-level-${tier} splendor-flight-back`}
              />
            )}
          </div>
        </div>
      ))}
      {flights[0].opponent && (
        <div className={`splendor-action-caption is-${action.type}`}>
          <strong>{actor}</strong>
          <span>
            {action.blind
              ? `盲抽预留 · ${action.tier}级`
              : action.source === 'reserved'
                ? '购买预留牌'
                : `${action.type === 'buy' ? '购买' : '预留'} · ${colorNames[action.card.color]}卡`}
          </span>
        </div>
      )}
    </div>
  );
}
