import { readdirSync } from 'node:fs';
import path from 'node:path';
import { cardImage } from '../../examples/react-web/src/tabletop/games/doudizhu/card-image';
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

test('斗地主只打包鎏金彩绘需要的图片及许可说明', () => {
  expect(readdirSync(assets)).toEqual(['gilded']);
  const images = [cardImage(), ...cards.map((card) => cardImage(card))].filter(
    Boolean,
  );
  const files = images.map((url) => path.basename(url));
  expect(readdirSync(path.join(assets, 'gilded')).sort()).toEqual(
    [...files, 'LICENSE.txt'].sort(),
  );
});
