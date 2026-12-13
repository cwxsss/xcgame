import { readdirSync } from 'node:fs';
import path from 'node:path';
import {
  cardImage,
  themeCard,
  themeImage,
  themes,
} from '../../examples/react-web/src/tabletop/games/doudizhu/card-image';
import { DDZ_COUNTER_RANKS } from '../../examples/react-web/src/tabletop/games/doudizhu/doudizhu';

const assets = path.resolve(
  __dirname,
  '../../examples/react-web/src/tabletop/games/doudizhu/assets/cards',
);
const cards = DDZ_COUNTER_RANKS.flatMap(({ rank, label }) =>
  (rank >= 16 ? [''] : ['♠', '♥', '♣', '♦']).map((suit) => ({
    rank,
    label,
    suit,
  })),
);

const base = '/images/doudizhu/gilded/';

test('鎏金彩绘仅加载专用牌背和四种花色的人物插画', () => {
  expect(cardImage()).toBe(base + 'B.svg');
  const pictures = cards.map((card) => cardImage(card)).filter(Boolean);
  expect(pictures).toEqual(
    [
      'SK',
      'HK',
      'CK',
      'DK',
      'SQ',
      'HQ',
      'CQ',
      'DQ',
      'SJ',
      'HJ',
      'CJ',
      'DJ',
    ].map((key) => base + key + '.webp'),
  );
});

test('40 张非人物花色牌及双王由组件绘制，不请求图片', () => {
  const drawn = cards.filter(({ label }) => !['J', 'Q', 'K'].includes(label));
  expect(drawn).toHaveLength(42);
  for (const card of drawn) expect(cardImage(card)).toBeNull();
});

test('原版保留鎏金彩绘需要的图片及许可说明', () => {
  expect(readdirSync(assets).sort()).toEqual(['gilded', 'themes']);
  const images = [cardImage(), ...cards.map((card) => cardImage(card))].filter(
    Boolean,
  );
  const files = images.map((url) => path.basename(url));
  expect(readdirSync(path.join(assets, 'gilded')).sort()).toEqual(
    [...files, 'LICENSE.txt'].sort(),
  );
});

test('只载入三套装扮，每套都有场景、桌面和完整的 54 张牌', () => {
  const ids = themes.map(({ id }) => id);
  expect(ids).toEqual(['forest', 'dragon', 'angel']);
  const root = path.join(assets, 'themes');
  expect(readdirSync(root).sort()).toEqual([...ids, 'shared'].sort());
  const used = new Set();
  for (const id of ids) {
    used.add(themeImage(id, 'scene'));
    used.add(themeImage(id, 'table'));
    used.add(themeCard(id).back);
    const deck = cards.map((card) => themeCard(id, card));
    expect(new Set(deck.map((layers) => JSON.stringify(layers))).size).toBe(54);
    for (const layers of deck) {
      expect(layers.portrait || layers.art).toContain('/themes/' + id + '/');
      for (const url of Object.values(layers)) used.add(url);
    }
  }
  const files = readdirSync(root).flatMap((folder) =>
    readdirSync(path.join(root, folder)).map(
      (file) => '/images/doudizhu/themes/' + folder + '/' + file,
    ),
  );
  expect([...used].sort()).toEqual(files.sort());
});

test('点数和花色使用共享角标，记牌器只省略大花色插画', () => {
  for (const [suit, symbol, color] of [
    ['♠', 'S', 'black'],
    ['♥', 'H', 'red'],
    ['♣', 'C', 'black'],
    ['♦', 'D', 'red'],
  ]) {
    for (const [rank, numeral] of [
      [14, 1],
      [15, 2],
      [10, 10],
      [13, 13],
    ]) {
      const card = { rank, suit };
      const compact = themeCard('dragon', card, true);
      expect(compact.rank).toBe(themeImage('shared', color + '-' + numeral));
      expect(compact.suit).toBe(themeImage('shared', symbol));
      expect(compact.art).toBeUndefined();
      expect(themeCard('dragon', card)).toEqual({
        ...compact,
        art: themeImage('dragon', symbol),
      });
    }
  }
  for (const [rank, key] of [
    [16, 'small'],
    [17, 'big'],
  ]) {
    expect(themeCard('angel', { rank }, true)).toEqual({
      portrait: themeImage('angel', key),
      mark: themeImage('shared', key),
    });
  }
});
