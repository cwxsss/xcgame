export function buildLobbyMoves() {
  return {
    readyUp: {
      client: false,
      ignoreStaleStateID: true,
      move({ G, playerID }) {
        const idx = Number(playerID);
        if (!G.ready || idx < 0 || idx >= G.ready.length || G.ready[idx])
          return;
        G.ready[idx] = true;
      },
    },
    unready: {
      client: false,
      ignoreStaleStateID: true,
      move({ G, playerID }) {
        const idx = Number(playerID);
        if (G.started || !G.ready || !G.ready[idx]) return;
        G.ready[idx] = false;
      },
    },
  };
}
