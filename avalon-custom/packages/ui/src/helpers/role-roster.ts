import type { GameOptionsRoles, TLoyalty, TRoles } from '@avalon/types';
import { goodRolesImportance, evilRolesImportance } from '@avalon/types/consts';

// Same distribution as gamesSettings in backend/src/core/game/const.ts.
const goodSeats: Record<number, number> = { 5: 3, 6: 4, 7: 4, 8: 5, 9: 6, 10: 6 };
const singletons = new Set(['witch', 'goodLancelot', 'evilLancelot', 'assassin']);

export function calculateRoleRoster(roles: GameOptionsRoles, playerCount: number, wtfMode = false) {
  // Show the smallest playable table while the first players are joining.
  const size = Math.max(5, playerCount);
  const groups = (['good', 'evil'] as const).map((loyalty: TLoyalty) => {
    const good = loyalty === 'good';
    const capacity = good ? goodSeats[size] : size - goodSeats[size];
    const order = good ? goodRolesImportance : evilRolesImportance;
    const entries: { role: TRoles; count: number; automatic: boolean }[] = [];
    let used = 0;
    for (const [name] of Object.entries(order).sort((a, b) => a[1] - b[1])) {
      const role = name as TRoles;
      if (role === 'servant' || role === 'minion') continue;
      const requested = roles[role] || 0;
      if (requested <= 0) continue;
      const count = wtfMode && !singletons.has(role) ? requested : 1;
      used += count;
      entries.push({ role, count, automatic: false });
    }
    if (used < capacity) {
      entries.push({ role: good ? 'servant' : 'minion', count: capacity - used, automatic: true });
    }
    return { loyalty, entries, capacity, excess: Math.max(0, used - capacity) };
  });
  return { groups, size, invalid: !goodSeats[size] || groups.some((group) => group.excess > 0) };
}
