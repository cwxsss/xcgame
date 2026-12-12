// Source artwork IDs keyed by the game properties printed on each card.
import { COLORS, DECKS } from './splendor-data';

const cardIds = {
  '1|white|1|0|0|4|0|0': '01',
  '1|blue|1|0|0|0|4|0': '02',
  '1|green|1|0|0|0|0|4': '03',
  '1|red|1|4|0|0|0|0': '04',
  '1|black|1|0|4|0|0|0': '05',
  '1|white|0|3|1|0|0|1': '06',
  '1|blue|0|0|1|3|1|0': '07',
  '1|green|0|1|3|1|0|0': '08',
  '1|red|0|1|0|0|1|3': '09',
  '1|black|0|0|0|1|3|1': '010',
  '1|white|0|0|3|0|0|0': '011',
  '1|blue|0|0|0|0|0|3': '012',
  '1|green|0|0|0|0|3|0': '013',
  '1|red|0|3|0|0|0|0': '014',
  '1|black|0|0|0|3|0|0': '015',
  '1|white|0|0|2|2|0|1': '016',
  '1|blue|0|1|0|2|2|0': '017',
  '1|green|0|0|1|0|2|2': '018',
  '1|red|0|2|0|1|0|2': '019',
  '1|black|0|2|2|0|1|0': '020',
  '1|white|0|0|2|0|0|2': '021',
  '1|blue|0|0|0|2|0|2': '022',
  '1|green|0|0|2|0|2|0': '023',
  '1|red|0|2|0|0|2|0': '024',
  '1|black|0|2|0|2|0|0': '025',
  '1|white|0|0|1|2|1|1': '026',
  '1|blue|0|1|0|1|2|1': '027',
  '1|green|0|1|1|0|1|2': '028',
  '1|red|0|2|1|1|0|1': '029',
  '1|black|0|1|2|1|1|0': '030',
  '1|white|0|0|0|0|2|1': '031',
  '1|blue|0|1|0|0|0|2': '032',
  '1|green|0|2|1|0|0|0': '033',
  '1|red|0|0|2|1|0|0': '034',
  '1|black|0|0|0|2|1|0': '035',
  '1|white|0|0|1|1|1|1': '036',
  '1|blue|0|1|0|1|1|1': '037',
  '1|green|0|1|1|0|1|1': '038',
  '1|red|0|1|1|1|0|1': '039',
  '1|black|0|1|1|1|1|0': '040',
  '2|white|1|0|0|3|2|2': '041',
  '2|blue|1|0|2|2|3|0': '042',
  '2|green|1|2|3|0|0|2': '043',
  '2|red|1|2|0|0|2|3': '044',
  '2|black|1|3|2|2|0|0': '045',
  '2|white|1|2|3|0|3|0': '046',
  '2|blue|1|0|2|3|0|3': '047',
  '2|green|1|3|0|2|3|0': '048',
  '2|red|1|0|3|0|2|3': '049',
  '2|black|1|3|0|3|0|2': '050',
  '2|white|3|6|0|0|0|0': '051',
  '2|blue|3|0|6|0|0|0': '052',
  '2|green|3|0|0|6|0|0': '053',
  '2|red|3|0|0|0|6|0': '054',
  '2|black|3|0|0|0|0|6': '055',
  '2|white|2|0|0|1|4|2': '056',
  '2|blue|2|2|0|0|1|4': '057',
  '2|green|2|4|2|0|0|1': '058',
  '2|red|2|1|4|2|0|0': '059',
  '2|black|2|0|1|4|2|0': '060',
  '2|white|2|0|0|0|5|0': '061',
  '2|blue|2|0|5|0|0|0': '062',
  '2|green|2|0|0|5|0|0': '063',
  '2|red|2|0|0|0|0|5': '064',
  '2|black|2|5|0|0|0|0': '065',
  '2|white|2|0|0|0|5|3': '066',
  '2|blue|2|5|3|0|0|0': '067',
  '2|green|2|0|5|3|0|0': '068',
  '2|red|2|3|0|0|0|5': '069',
  '2|black|2|0|0|5|3|0': '070',
  '3|white|3|0|3|3|5|3': '071',
  '3|blue|3|3|0|3|3|5': '072',
  '3|green|3|5|3|0|3|3': '073',
  '3|red|3|3|5|3|0|3': '074',
  '3|black|3|3|3|5|3|0': '075',
  '3|white|4|0|0|0|0|7': '076',
  '3|blue|4|7|0|0|0|0': '077',
  '3|green|4|0|7|0|0|0': '078',
  '3|red|4|0|0|7|0|0': '079',
  '3|black|4|0|0|0|7|0': '080',
  '3|white|4|3|0|0|3|6': '081',
  '3|blue|4|6|3|0|0|3': '082',
  '3|green|4|3|6|3|0|0': '083',
  '3|red|4|0|3|6|3|0': '084',
  '3|black|4|0|0|3|6|3': '085',
  '3|white|5|3|0|0|0|7': '086',
  '3|blue|5|7|3|0|0|0': '087',
  '3|green|5|0|7|3|0|0': '088',
  '3|red|5|0|0|7|3|0': '089',
  '3|black|5|0|0|0|7|3': '090',
};

const nobleIds = {
  '3|4|4|0|0|0': '20001',
  '3|0|4|4|0|0': '20002',
  '3|0|0|4|4|0': '20003',
  '3|0|0|0|4|4': '20004',
  '3|4|0|0|0|4': '20005',
  '3|3|3|0|0|3': '20006',
  '3|3|3|3|0|0': '20007',
  '3|0|3|3|3|0': '20008',
  '3|0|0|3|3|3': '20009',
  '3|3|0|0|3|3': '20010',
};

const costsKey = (value) =>
  COLORS.map((color) => value?.requirements?.[color] ?? 0);
const cardKey = (card) =>
  [card.tier, card.color, card.points, ...costsKey(card)].join('|');
const nobleKey = (noble) => [noble.points, ...costsKey(noble)].join('|');

// Some cards with the same tier, bonus and score use different paintings.
// Keep each variation tied to the source card, including in the action log.
const alternateScenes = new Set([
  '051',
  '052',
  '053',
  '054',
  '055',
  '057',
  '061',
  '062',
  '063',
  '064',
  '065',
  '066',
  '068',
  '069',
  '070',
  '076',
  '078',
  '080',
  '081',
  '082',
  '083',
  '084',
  '085',
  '087',
  '089',
]);
const cardIdsByLocalId = {};
const scenesByCardId = {};
for (const card of DECKS.flat()) {
  const id = cardIds[cardKey(card)];
  cardIdsByLocalId[card.id] = id;
  const suffix = alternateScenes.has(id) ? '-alt' : '';
  scenesByCardId[id] = `l${card.tier}/${card.color}${suffix}`;
}

export function originalCardId(card) {
  if (!card) return undefined;
  return card.requirements ? cardIds[cardKey(card)] : cardIdsByLocalId[card.id];
}

export function cardSceneKey(card) {
  return scenesByCardId[originalCardId(card)];
}

export function originalNobleId(noble) {
  return noble ? nobleIds[nobleKey(noble)] : undefined;
}
