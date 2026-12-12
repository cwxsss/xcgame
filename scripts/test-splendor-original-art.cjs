const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require(
  require.resolve('@babel/register', {
    paths: [require.resolve('@babel/node/package.json')],
  }),
)({
  extensions: ['.js', '.ts'],
  presets: ['@babel/preset-env'],
});

const {
  COLORS,
  DECKS,
  NOBLES,
} = require('../examples/react-web/src/tabletop/games/splendor/splendor-data');
const {
  cardSceneKey,
  originalCardId,
  originalNobleId,
} = require('../examples/react-web/src/tabletop/games/splendor/splendor-original-map');

const assets = path.join(
  __dirname,
  '../examples/react-web/src/tabletop/games/splendor/assets/original-art',
);
const rows = fs
  .readFileSync(path.join(assets, 'cards.csv'), 'utf8')
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => line.split(','));

const requirements = (row) =>
  Object.fromEntries(
    COLORS.map((color, index) => [color, Number(row[4].split(';')[index])]),
  );
const costsKey = (value) =>
  COLORS.map((color) => value.requirements[color] ?? 0);
const cardKey = (card) =>
  [card.tier, card.color, card.points, ...costsKey(card)].join('|');
const nobleKey = (noble) => [noble.points, ...costsKey(noble)].join('|');

function assertPng(relative) {
  const bytes = fs.readFileSync(path.join(assets, '..', relative));
  assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a', relative);
  assert.ok(bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0, relative);
}

const sourceCards = rows.filter((row) => ['1', '2', '3'].includes(row[5]));
const sourceNobles = rows.filter(
  (row) => row[5] === 'N' && Number(row[6]) <= 20_010,
);
assert.equal(sourceCards.length, 90);
assert.equal(sourceNobles.length, 10);

const cardIds = new Map(
  sourceCards.map((row) => {
    const color =
      row[0].toLowerCase() === 'brown' ? 'black' : row[0].toLowerCase();
    return [
      cardKey({
        tier: Number(row[5]),
        color,
        points: Number(row[2]),
        requirements: requirements(row),
      }),
      row[6],
    ];
  }),
);
const nobleIds = new Map(
  sourceNobles.map((row) => [
    nobleKey({ points: Number(row[2]), requirements: requirements(row) }),
    row[6],
  ]),
);
assert.equal(cardIds.size, 90);
assert.equal(nobleIds.size, 10);

const sceneCounts = new Map();
for (const card of DECKS.flat()) {
  const expected = cardIds.get(cardKey(card));
  assert.ok(expected, `Original card missing for ${card.id}`);
  assert.equal(originalCardId(card), expected, card.id);
  assert.equal(
    originalCardId({ id: card.id }),
    expected,
    `History: ${card.id}`,
  );
  const scene = cardSceneKey(card);
  const primary = `l${card.tier}/${card.color}`;
  assert.ok(
    scene === primary || (card.tier > 1 && scene === primary + '-alt'),
    card.id,
  );
  assert.equal(cardSceneKey({ id: card.id }), scene, card.id);
  sceneCounts.set(scene, (sceneCounts.get(scene) ?? 0) + 1);
}
assert.equal(sceneCounts.size, 25);
for (const [scene, count] of sceneCounts) {
  const tier = Number(scene[1]);
  assert.equal(count, [0, 8, 3, 2][tier], scene);
  const file = path.join(assets, '../card-art', scene + '.webp');
  assert.equal(fs.readFileSync(file).toString('ascii', 8, 12), 'WEBP', file);
}
assert.equal(
  originalCardId({ ...DECKS[0][0], requirements: { black: 9 } }),
  undefined,
);

const matchedNobles = new Set();
for (const noble of NOBLES) {
  const expected = nobleIds.get(nobleKey(noble));
  assert.ok(expected, noble.id);
  assert.equal(originalNobleId(noble), expected, noble.id);
  const file = path.join(assets, '../card-art/nobles', `${expected}.webp`);
  assert.equal(fs.readFileSync(file).toString('ascii', 8, 12), 'WEBP', file);
  matchedNobles.add(expected);
}
assert.equal(matchedNobles.size, 10);
assert.equal(
  originalNobleId(NOBLES.find((noble) => noble.id === 'noble-7')),
  '20010',
);

for (const name of ['White', 'Blue', 'Green', 'Red', 'Brown', 'Gold']) {
  assertPng(path.join('tokens', `${name}Token.png`));
}
for (const name of ['L1-green', 'L2-yellow', 'L3-blue']) {
  assertPng(path.join('card-backs', 'redraw', `${name}-redraw.png`));
}

console.log(
  'Splendor art: 90 cards, 25 scenes, 10 nobles, tokens, deck backs and history mapping passed.',
);
