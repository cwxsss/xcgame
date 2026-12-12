/*
 * Deal commitments are created by the server signer. The browser receives a
 * digest while cards are hidden and receives the salt only once that hand is
 * public. This module intentionally does not contain a cryptographic fallback.
 */

let proofSigner = null;

export function setProofSigner(signer) {
  proofSigner = typeof signer === 'function' ? signer : null;
  return () => {
    if (proofSigner === signer) proofSigner = null;
  };
}

function cardId(card) {
  if (card && typeof card === 'object') return card.id ?? card.value ?? null;
  return card ?? null;
}

function handOf(player) {
  return (player?.hand ?? player?.cards ?? []).map(cardId);
}

function handsOf(G, game) {
  if (game === 'colorcards')
    return (G?.hands ?? []).map((hand) => hand.map(cardId));
  return (G?.players ?? []).map(handOf);
}

function publicBoard(G, game) {
  if (game !== 'holdem') return undefined;
  // The holdem integration takes the five community cards from this slice at
  // the deal boundary before consuming the deck with shift.
  return (G?.deck ?? []).slice(0, 5).map(cardId);
}

function publicHand(G, game, id, viewer) {
  const same = String(id) === String(viewer);
  if (game === 'colorcards' || game === 'paodekuai') return same;
  const player = G?.players?.find((entry) => String(entry.id) === String(id));
  if (!player) return false;
  if (game === 'niuniu' || game === 'paigow')
    return Boolean(G.result || (same && G.stage === 'reveal'));
  // A folded Hold'em / Zha Jin Hua hand is not revealed merely because the
  // game ended. `open` is the authoritative public-showdown flag.
  return Boolean(player.open || (same && player.seen));
}

function boardIsPublic(G, game) {
  return game !== 'holdem' || Boolean(G?.community?.length >= 5);
}

function proofView(G, view, playerID, game) {
  if (!view || !G?.dealProof || G.dealProof.game !== game) {
    if (view) delete view.dealProof;
    return view;
  }
  const source = G.dealProof;
  const entries = {};
  source.entries.forEach((entry) => {
    const visible = { digest: entry.digest };
    if (publicHand(G, game, entry.playerID, playerID)) {
      visible.salt = entry.salt;
      visible.hand = entry.hand;
    }
    entries[entry.playerID] = visible;
  });
  const result = {
    version: source.version,
    id: source.id,
    game: source.game,
    entries,
  };
  if (source.board)
    result.board = boardIsPublic(G, game)
      ? source.board
      : { digest: source.board.digest };
  view.dealProof = result;
  return view;
}

export function sealDeal(G, game) {
  if (!G || !game || typeof proofSigner !== 'function') return null;
  if (G.dealProof?.game === game && Array.isArray(G.dealProof.entries))
    return G.dealProof;
  const hands = handsOf(G, game);
  const entries = hands.map((hand, index) => {
    const payload = { game, playerID: String(index), hand };
    const signature = proofSigner(payload);
    if (!signature?.salt || !signature?.digest) return null;
    return {
      playerID: String(index),
      hand,
      salt: String(signature.salt),
      digest: String(signature.digest),
    };
  });
  if (entries.some((entry) => !entry)) return null;

  const board = publicBoard(G, game);
  let boardProof;
  if (board) {
    const signature = proofSigner({ game, type: 'board', cards: board });
    if (!signature?.salt || !signature?.digest) return null;
    boardProof = {
      cards: board,
      salt: String(signature.salt),
      digest: String(signature.digest),
    };
  }
  G.dealProof = {
    version: 1,
    id: `${game}-${Date.now().toString(36)}`,
    game,
    entries,
    ...(boardProof ? { board: boardProof } : {}),
  };
  return G.dealProof;
}

export function filterProof(G, view, playerID, game) {
  return proofView(G, view, playerID, game);
}

export function proofPayload(entry, game, playerID) {
  return { game, playerID: String(playerID), hand: entry?.hand ?? [] };
}

export function boardProofPayload(board, game) {
  return { game, type: 'board', cards: board?.cards ?? [] };
}
