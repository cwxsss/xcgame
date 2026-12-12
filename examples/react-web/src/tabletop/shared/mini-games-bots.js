import { chooseGomokuMove } from '../games/gomoku/bot';
import { chooseXiangqiMove } from '../games/xiangqi/bot';
import { chooseCodenamesMove } from '../games/codenames/bot';
import { chooseLoveLetterMove } from '../games/love-letter/bot';
import { chooseRummikubMove } from '../games/rummikub/bot';
import { chooseImTheBossMove } from '../games/im-the-boss/bot';
import { chooseLifeboatMove } from '../games/lifeboat/bot';
import { chooseDoudizhuMove } from '../games/doudizhu/bot';
import { chooseGuandanMove } from '../games/guandan/bot';
import { cardEngines } from './card-engines';
import { chooseMahjongMove } from '../games/mahjong/bot';

export function chooseMiniGameBotMove(gameName, state) {
  const { G, ctx } = state;
  const bots = G.bots ?? [];
  if (!bots.length || ctx.gameover) return null;

  if (gameName === 'codenames') return chooseCodenamesMove(G);
  if (gameName === 'im-the-boss') return chooseImTheBossMove(G);
  if (Object.hasOwn(cardEngines, gameName))
    return G.started ? cardEngines[gameName].bot(state) : null;
  if (gameName === 'mahjong') return chooseMahjongMove(G, ctx);

  const pid = String(ctx.currentPlayer);
  if (!bots.includes(pid)) return null;

  if (gameName === 'gomoku' && ctx.phase === 'play')
    return chooseGomokuMove(G, pid);
  if (gameName === 'xiangqi') return chooseXiangqiMove(G, pid);
  if (gameName === 'love-letter') return chooseLoveLetterMove(G, pid);
  if (gameName === 'rummikub') return chooseRummikubMove(G, pid);
  if (gameName === 'lifeboat') return chooseLifeboatMove(G, pid);
  if (gameName === 'doudizhu') return chooseDoudizhuMove(G, pid);
  if (gameName === 'guandan') return chooseGuandanMove(G, pid);
  return null;
}
