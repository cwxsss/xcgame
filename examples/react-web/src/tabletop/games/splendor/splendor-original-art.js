import { cardSceneKey, originalNobleId } from './splendor-original-map';

import l1White from 'url:./assets/web/card-art/l1/white.webp';
import l1Blue from 'url:./assets/web/card-art/l1/blue.webp';
import l1Green from 'url:./assets/web/card-art/l1/green.webp';
import l1Red from 'url:./assets/web/card-art/l1/red.webp';
import l1Black from 'url:./assets/web/card-art/l1/black.webp';
import l2White from 'url:./assets/web/card-art/l2/white.webp';
import l2Blue from 'url:./assets/web/card-art/l2/blue.webp';
import l2Green from 'url:./assets/web/card-art/l2/green.webp';
import l2Red from 'url:./assets/web/card-art/l2/red.webp';
import l2Black from 'url:./assets/web/card-art/l2/black.webp';
import l2WhiteAlt from 'url:./assets/web/card-art/l2/white-alt.webp';
import l2BlueAlt from 'url:./assets/web/card-art/l2/blue-alt.webp';
import l2GreenAlt from 'url:./assets/web/card-art/l2/green-alt.webp';
import l2RedAlt from 'url:./assets/web/card-art/l2/red-alt.webp';
import l2BlackAlt from 'url:./assets/web/card-art/l2/black-alt.webp';
import l3White from 'url:./assets/web/card-art/l3/white.webp';
import l3Blue from 'url:./assets/web/card-art/l3/blue.webp';
import l3Green from 'url:./assets/web/card-art/l3/green.webp';
import l3Red from 'url:./assets/web/card-art/l3/red.webp';
import l3Black from 'url:./assets/web/card-art/l3/black.webp';
import l3WhiteAlt from 'url:./assets/web/card-art/l3/white-alt.webp';
import l3BlueAlt from 'url:./assets/web/card-art/l3/blue-alt.webp';
import l3GreenAlt from 'url:./assets/web/card-art/l3/green-alt.webp';
import l3RedAlt from 'url:./assets/web/card-art/l3/red-alt.webp';
import l3BlackAlt from 'url:./assets/web/card-art/l3/black-alt.webp';
import noble_20001 from 'url:./assets/web/card-art/nobles/20001.webp';
import noble_20002 from 'url:./assets/web/card-art/nobles/20002.webp';
import noble_20003 from 'url:./assets/web/card-art/nobles/20003.webp';
import noble_20004 from 'url:./assets/web/card-art/nobles/20004.webp';
import noble_20005 from 'url:./assets/web/card-art/nobles/20005.webp';
import noble_20006 from 'url:./assets/web/card-art/nobles/20006.webp';
import noble_20007 from 'url:./assets/web/card-art/nobles/20007.webp';
import noble_20008 from 'url:./assets/web/card-art/nobles/20008.webp';
import noble_20009 from 'url:./assets/web/card-art/nobles/20009.webp';
import noble_20010 from 'url:./assets/web/card-art/nobles/20010.webp';

const cardImages = {
  'l1/white': l1White,
  'l1/blue': l1Blue,
  'l1/green': l1Green,
  'l1/red': l1Red,
  'l1/black': l1Black,
  'l2/white': l2White,
  'l2/blue': l2Blue,
  'l2/green': l2Green,
  'l2/red': l2Red,
  'l2/black': l2Black,
  'l2/white-alt': l2WhiteAlt,
  'l2/blue-alt': l2BlueAlt,
  'l2/green-alt': l2GreenAlt,
  'l2/red-alt': l2RedAlt,
  'l2/black-alt': l2BlackAlt,
  'l3/white': l3White,
  'l3/blue': l3Blue,
  'l3/green': l3Green,
  'l3/red': l3Red,
  'l3/black': l3Black,
  'l3/white-alt': l3WhiteAlt,
  'l3/blue-alt': l3BlueAlt,
  'l3/green-alt': l3GreenAlt,
  'l3/red-alt': l3RedAlt,
  'l3/black-alt': l3BlackAlt,
};

const nobleImages = {
  20_001: noble_20001,
  20_002: noble_20002,
  20_003: noble_20003,
  20_004: noble_20004,
  20_005: noble_20005,
  20_006: noble_20006,
  20_007: noble_20007,
  20_008: noble_20008,
  20_009: noble_20009,
  20_010: noble_20010,
};

export function originalCardImage(card) {
  return cardImages[cardSceneKey(card)];
}

export function originalNobleImage(noble) {
  const id = originalNobleId(noble);
  return id ? { image: nobleImages[id] } : undefined;
}
