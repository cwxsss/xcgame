import { prices, evaluateZjh } from './zjh';
import { chooseZjhMove } from './bot';
import { button, publicSeats } from '../../shared/poker-hand';
export { Zjh as Game } from './zjh';
export function bot({ G, ctx }) {
  return G.started && !ctx.gameover && G.bots?.includes(G.currentPlayer)
    ? chooseZjhMove(G, G.currentPlayer)
    : null;
}
export function view(G, ctx, id) {
  const p = G.players[id],
    turn = id === G.currentPlayer,
    actions = [];
  if (turn) {
    const price = prices(G, p);
    if (!p.seen) actions.push(button('看牌', 'see'));
    actions.push({
      ...button((p.seen ? '跟注 ' : '闷跟 ') + price.call, 'call'),
      primary: true,
    });
    if (G.level < 100) actions.push(button('加注 ' + price.raise, 'raise'));
    if (G.round >= 2)
      for (const q of G.players)
        if (q.id !== id && !q.folded)
          actions.push(
            button(
              '比 ' + (+q.id + 1) + ' 号 · ' + price.compare,
              'compare',
              q.id,
            ),
          );
    actions.push(button('弃牌', 'fold'));
  }
  const players = publicSeats(G);
  players.forEach((q, i) => {
    const s = G.players[i];
    if (s.lost) q.status = '比牌出局';
    else if (!s.folded)
      q.status = (s.seen ? '已看' : '闷牌') + ' · 投入 ' + s.totalBet;
    if (q.id === id && s.seen) q.detail = evaluateZjh(s.cards).name;
  });
  return {
    phase: '第 ' + G.round + ' / ' + (G.settings?.rounds ?? 3) + ' 轮',
    pot: G.pot,
    players,
    actions,
    log: G.history,
    hint: turn
      ? '轮到你 · 闷牌 ' + G.level + ' 分，看牌后翻倍'
      : '等待 ' + (+G.currentPlayer + 1) + ' 号行动',
    rules: [
      '每人 1000 分，底分 10。闷牌按当前等级跟注，看牌后支付双倍。加注每次升一级，闷牌上限 100。',
      '第二轮起可花两倍跟注分比牌，费用不超过单注上限，平手发起方输。第 ' +
        (G.settings?.rounds ?? 3) +
        ' 轮结束统一开牌。',
      '豹子 > 顺金 > 金花 > 顺子 > 对子 > 单张。顺子 QKA 最大，A23 第二。杂色 235 只克豹子，循环克制时按常规牌型结算。',
    ],
  };
}
