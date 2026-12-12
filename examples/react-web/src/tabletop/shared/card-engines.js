import { withCardSession } from './card-session';
import * as holdem from '../games/holdem/index';
import * as zjh from '../games/zjh/index';
import * as niuniu from '../games/niuniu/index';
import * as paigow from '../games/paigow/index';
import * as paodekuai from '../games/paodekuai/index';
import * as colorcards from '../games/colorcards/index';

export const cardEngines = {
  holdem: withCardSession(holdem),
  zjh: withCardSession(zjh),
  niuniu: withCardSession(niuniu),
  paigow: withCardSession(paigow),
  paodekuai: withCardSession(paodekuai),
  colorcards: withCardSession(colorcards),
};
