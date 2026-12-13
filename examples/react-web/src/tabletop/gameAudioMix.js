/**
 * Shared non-voice audio mixer.
 *
 * Voice playback is intentionally outside this registry. Game effects and
 * background music can be adjusted independently and music may be ducked while
 * a player is speaking.
 */
const state = {
  effects: 1,
  music: 1,
  duck: false,
  speaking: false,
};

const listeners = new Set();
const elements = new Map();

function clamp(value, fallback = 1) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(1, number)) : fallback;
}

function effectiveVolume(base, channel) {
  const factor = channel === 'music' ? state.music : state.effects;
  const duck = channel === 'music' && state.duck && state.speaking ? 0.28 : 1;
  return Math.max(0, Math.min(1, clamp(base) * factor * duck));
}

function apply(element, record) {
  if (!element) return;
  try {
    element.volume = effectiveVolume(record.base, record.channel);
  } catch {
    // Some test doubles and detached media nodes expose a read-only volume.
  }
}

function notify() {
  for (const [element, record] of elements) apply(element, record);
  for (const listener of listeners) listener({ ...state });
}

export function getGameAudioMix() {
  return { ...state };
}

export function setGameAudioMix(next = {}) {
  if (Object.prototype.hasOwnProperty.call(next, 'effects'))
    state.effects = clamp(next.effects);
  if (Object.prototype.hasOwnProperty.call(next, 'music'))
    state.music = clamp(next.music);
  if (Object.prototype.hasOwnProperty.call(next, 'duck'))
    state.duck = Boolean(next.duck);
  if (Object.prototype.hasOwnProperty.call(next, 'speaking'))
    state.speaking = Boolean(next.speaking);
  notify();
  return getGameAudioMix();
}

export function subscribeGameAudioMix(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  listener({ ...state });
  return () => listeners.delete(listener);
}

/**
 * Register a game-owned HTMLAudioElement and return an unregister function.
 * The element's requested volume remains the base value when the mix changes.
 */
export function registerGameAudioElement(element, channel = 'effects') {
  if (!element) return () => {};
  const record = {
    base: clamp(element.volume),
    channel: channel === 'music' ? 'music' : 'effects',
  };
  elements.set(element, record);
  apply(element, record);
  return () => {
    elements.delete(element);
  };
}

export function setGameAudioElementVolume(element, volume) {
  const record = elements.get(element);
  if (!record) return;
  record.base = clamp(volume);
  apply(element, record);
}

export function getGameAudioVolume(volume, channel = 'effects') {
  return effectiveVolume(volume, channel === 'music' ? 'music' : 'effects');
}
