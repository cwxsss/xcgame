export function chooseLifeboatMove(G, pid) {
  const me = G.players[Number(pid)];
  if (!me || !me.alive) return null;
  if (me.hp <= 2) {
    const med = me.supplies.find(
      (s) => s.kind === 'medkit' || s.kind === 'water',
    );
    if (med) {
      return { playerID: pid, name: 'useSupply', args: [med.id, pid] };
    }
  }
  return { playerID: pid, name: 'rowBoat', args: [] };
}
