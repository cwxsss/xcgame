import { paodekuaiHints } from './paodekuai';

export function choosePaodekuaiMove(G, pid) {
  if (!G.bots?.includes(String(pid))) return null;
  const current = G;
  if (!current?.started) return null;
  const me = current.players[Number(pid)];
  if (!me) return null;
  const choices = paodekuaiHints(current, pid, G.settings?.difficulty);
  const hand = me.hand;
  const finish = choices.find((ids) => ids.length === hand.length);
  const rank = new Map(hand.map((c) => [c.id, c.rank]));
  const cost = (ids) => {
    const played = new Set(ids.map((id) => rank.get(id)));
    const split = new Set(
      hand
        .filter((c) => !ids.includes(c.id) && played.has(c.rank))
        .map((c) => c.rank),
    );
    const bomb = played.size === 1 && ids.length === 4;
    return (
      (bomb ? 100 : 0) +
      split.size * (ids.length === 1 ? 40 : 10) -
      ids.length * 4
    );
  };
  const hint = finish ?? choices.sort((a, b) => cost(a) - cost(b))[0];
  if (hint) return { playerID: String(pid), name: 'playCards', args: [hint] };
  if (!current.lastPlay) return null;
  return { playerID: String(pid), name: 'passTurn', args: [] };
}
