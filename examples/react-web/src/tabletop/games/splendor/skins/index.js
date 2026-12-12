import {
  originalCardImage,
  originalNobleImage,
} from '../splendor-original-art';

// A skin supplies artwork only; the board layout and game rules stay shared.
export const DEFAULT_SKIN_ID = 'original';
export const SKIN_STORAGE_KEY = 'splendor.skin';
export const SPLENDOR_SKINS = [
  {
    id: 'original',
    label: '古典写实',
    cardImage: originalCardImage,
    nobleImage: originalNobleImage,
  },
  {
    id: 'classic',
    label: '萌兽绘本',
    cardImage: () => undefined,
    nobleImage: () => undefined,
  },
];

export function getSplendorSkin(id) {
  return SPLENDOR_SKINS.find((skin) => skin.id === id) ?? SPLENDOR_SKINS[0];
}
