import { chooseHoldemMove } from './bot';
import { publicSeats, button } from '../../shared/poker-hand';
export { Holdem as Game } from './holdem';
export function view(G, ctx, id) {
  const actions = [],
    p = G.players[id],
    turn = G.currentPlayer === id;
  if (turn) {
    const due = G.currentBet - p.roundBet;
    actions.push(button('弃牌', 'fold'), {
      ...button(
        due ? '跟注 ' + Math.min(due, p.chips) : '过牌',
        due ? 'call' : 'check',
      ),
      primary: true,
    });
    const max = p.roundBet + p.chips,
      min = G.currentBet + G.minRaise;
    if (
      max > G.currentBet &&
      !p.acted &&
      G.players.some((q) => q.id !== p.id && !q.allIn && !q.folded)
    ) {
      if (min < max)
        actions.push({ ...button('加注至', 'raise'), min, max: max - 1 });
      actions.push({
        ...button('全下', 'raise', max),
        confirm: '确定全下吗？',
      });
    }
  }
  return {
    phase: { preflop: '翻牌前', flop: '翻牌', turn: '转牌', river: '河牌' }[
      G.stage
    ],
    players: publicSeats(G),
    board: G.community,
    pot: G.pot,
    actions,
    log: G.history,
    hint: turn
      ? '轮到你 · 本轮已投 ' + p.roundBet + ' · 当前注额 ' + G.currentBet
      : '等待 ' + (+G.currentPlayer + 1) + ' 号行动',
    rules: [
      '每人 1000 分，小盲 ' +
        (G.settings?.blind ?? 20) / 2 +
        '、大盲 ' +
        (G.settings?.blind ?? 20) +
        '。两张手牌与五张公共牌任选最佳五张。',
      '翻牌前从大盲下家开始，此后由庄家下家开始。加注输入本轮目标总额，不能低于最小加注额，全部投入除外。',
      '摊牌按牌型与点数比大小，同牌平分，弃牌不公开。',
    ],
  };
}
export function bot({ G, ctx }) {
  return G.started && !ctx.gameover && G.bots?.includes(G.currentPlayer)
    ? chooseHoldemMove(G, G.currentPlayer)
    : null;
}
