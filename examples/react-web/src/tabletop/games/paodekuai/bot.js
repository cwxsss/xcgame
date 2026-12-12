import { findPaodekuaiHint } from './paodekuai';

export function choosePaodekuaiMove(G, pid) {
  if (!G.bots?.includes(String(pid))) return null;
  const current = G;
  if (!current?.started) return null;
  const me = current.players[Number(pid)];
  if (!me) return null;
  const hint = findPaodekuaiHint(current, pid, G.settings?.difficulty);
  if (hint) return { playerID: String(pid), name: 'playCards', args: [hint] };
  if (!current.lastPlay) return null;
  return { playerID: String(pid), name: 'passTurn', args: [] };
}
