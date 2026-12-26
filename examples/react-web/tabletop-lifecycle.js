const ttl = 5 * 60 * 1000;
const hasOnlinePlayer = (metadata) =>
  Object.values(metadata.players ?? {}).some((p) => p?.name && p.isConnected);

export function createRoomCleanup({ server, gameRegistry, onRemove }) {
  let pruning = false;
  return async function pruneUnstartedMatches() {
    if (pruning) return;
    pruning = true;
    const startedAt = Date.now();
    const cutoff = startedAt - ttl;
    const candidate = (m) =>
      m &&
      gameRegistry.has(m.gameName) &&
      !m.gameover &&
      (m.updatedAt ?? m.createdAt ?? 0) <= cutoff &&
      !hasOnlinePlayer(m);
    const stats = { scanned: 0, stateReads: 0, removed: 0 };
    try {
      for (const id of await server.db.listMatches()) {
        stats.scanned++;
        const { metadata } = await server.db.fetch(id, { metadata: true });
        if (!candidate(metadata)) continue;
        // 加入和开局也进入同一个队列。复核后才能销毁，避免删除刚刚回座的房间。
        try {
          await server.transport.getMatchQueue(id).add(async () => {
            const current = await server.db.fetch(id, { metadata: true });
            if (!candidate(current.metadata)) return;
            stats.stateReads++;
            const { state } = await server.db.fetch(id, { state: true });
            if (!state?.G || state.G.started || state.ctx?.gameover) return;
            await server.db.wipe(id);
            onRemove(id);
            stats.removed++;
          });
        } finally {
          server.transport.deleteMatchQueue(id);
        }
      }
    } finally {
      pruning = false;
      stats.elapsedMs = Date.now() - startedAt;
    }
    return stats;
  };
}
