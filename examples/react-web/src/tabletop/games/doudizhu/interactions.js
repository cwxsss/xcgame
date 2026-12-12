export const interactionLabels = {
  tomato: '扔番茄',
  coffee: '倒咖啡',
  flower: '送花',
  cheers: '碰杯',
};

export const interactionCooldown = 2000;

const seats = new Set(['0', '1', '2']);

// Chat is broadcast verbatim by boardgame.io. Only accept a fixed card-table
// gesture, never free text, URLs, client coordinates or arbitrary fields.
export function isInteraction(message) {
  const payload = message?.payload;
  return (
    typeof message?.id === 'string' &&
    /^[a-zA-Z0-9_-]{7}$/.test(message.id) &&
    Object.keys(message).length === 3 &&
    seats.has(message.sender) &&
    payload?.type === 'ddz-interaction' &&
    Object.keys(payload).length === 3 &&
    typeof payload.kind === 'string' &&
    Object.hasOwn(interactionLabels, payload.kind) &&
    seats.has(payload.target) &&
    payload.target !== message.sender
  );
}

// Per connection. The master also checks the current seat credentials before
// broadcasting, including in the event of a seat change.
export function createInteractionGate() {
  let readyAt = 0;
  return (client, args, now = Date.now()) => {
    const [matchID, message, credentials] = args;
    if (
      now < readyAt ||
      args.length !== 3 ||
      !client ||
      client.matchID !== matchID ||
      !credentials ||
      client.credentials !== credentials ||
      !isInteraction(message) ||
      client.playerID !== message.sender
    )
      return false;
    readyAt = now + interactionCooldown;
    return true;
  };
}
