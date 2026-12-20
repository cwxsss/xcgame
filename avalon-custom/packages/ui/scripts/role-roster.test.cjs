const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS' } });
const { calculateRoleRoster } = require('../src/helpers/role-roster.ts');
const { aiHumanRoles } = require('@avalon/types/room/ai-roles');
const classic = { merlin: 1, percival: 1, assassin: 1, morgana: 1 };

for (const [count, servants, minions] of [
  [5, 1, 0],
  [6, 2, 0],
  [7, 2, 1],
  [8, 3, 1],
  [9, 4, 1],
  [10, 4, 2],
]) {
  test('matches the standard ' + count + '-seat deal and keeps bot tables distinct', () => {
    const { groups, invalid } = calculateRoleRoster(classic, count);
    assert.equal(invalid, false);
    const entries = groups.flatMap((group) => group.entries);
    assert.equal(entries.find((e) => e.role === 'servant').count, servants);
    assert.equal(entries.find((e) => e.role === 'minion')?.count ?? 0, minions);
    assert.equal(
      entries.reduce((sum, e) => sum + e.count, 0),
      count,
    );
    const ai = aiHumanRoles(count);
    const special = ai.filter((role) => role !== 'servant' && role !== 'minion');
    const bot = calculateRoleRoster(Object.fromEntries(special.map((role) => [role, 1])), count);
    assert.deepEqual(new Set(bot.groups.flatMap((g) => g.entries.map((e) => e.role))), new Set(ai));
  });
}

test('previews a five-seat table before quorum and fills both teams without special roles', () => {
  const { size, groups } = calculateRoleRoster({}, 2);
  assert.equal(size, 5);
  assert.deepEqual(
    groups.flatMap((g) => g.entries),
    [
      { role: 'servant', count: 3, automatic: true },
      { role: 'minion', count: 2, automatic: true },
    ],
  );
});

test('counts only enabled duplicates, enforces singletons and identifies an overfull team', () => {
  const roles = { merlin: 3, assassin: 2, witch: 2, percival: 1 };
  assert.equal(calculateRoleRoster(roles, 5).invalid, false);
  const result = calculateRoleRoster(roles, 5, true);
  assert.equal(result.invalid, true);
  assert.deepEqual(
    result.groups.map((g) => g.excess),
    [1, 0],
  );
  assert.deepEqual(
    result.groups[1].entries.map((e) => e.count),
    [1, 1],
  );
});

test('Chinese name labels match the rules and role cards', () => {
  for (const locale of ['zh_CN', 'zh_TW']) {
    const { roles } = require('../src/i18n/langs/' + locale + '/roles.ts').default;
    const { breadCrumbs } = require('../src/i18n/langs/' + locale + '/ui.ts').default;
    assert.equal(roles.assassin, '刺客');
    assert.equal(roles.servant, '忠臣');
    assert.equal(roles.minion, '爪牙');
    for (const role of ['servant', 'minion', 'trickster', 'troublemaker', 'witch', 'guinevere', 'revealer']) {
      assert.equal(roles[role], breadCrumbs[role]);
    }
  }
});
