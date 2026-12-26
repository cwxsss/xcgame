import {
  paodekuaiHints,
  TYPE_LABEL,
  Paodekuai,
  canBeatPaodekuai,
  classifyPaodekuai,
  findPaodekuaiHint,
  playerCanPlay,
} from './paodekuai';
import { choosePaodekuaiMove } from './bot';
import { NO_REPLY_SECONDS } from '../../shared/card-series';

export {
  Paodekuai,
  choosePaodekuaiMove,
  canBeatPaodekuai,
  classifyPaodekuai,
  findPaodekuaiHint,
  playerCanPlay,
};
export const Game = Paodekuai;

export function turnSeconds(G, playerID) {
  const configured = G.settings?.seconds ?? 60;
  if (!G.lastPlay || String(G.lastPlayer) === String(playerID))
    return configured;
  return paodekuaiHints(G, String(playerID)).length === 0
    ? NO_REPLY_SECONDS
    : configured;
}

const RULES = [
  '3 人跑得快，使用 48 张牌，每人 16 张。',
  '黑桃 3 持有者先出，顺子不可带 2，炸弹可压过其他牌型。',
  '逆时针出牌。首手含黑桃 3，炸弹不能拆，下家剩一张时单张须出最大可用牌。三带二和飞机最后一手可少带，飞机不能带 2。',
  '炸弹每家收 5 分，输家每剩一张扣 1 分，未出过牌扣 32 分。',
  '同牌型同张数比较最大牌，其他玩家都过后由上一手出牌者重新出牌。',
];

export function validateSelection(G, ctx, playerID, ids) {
  if (!G?.started) return '游戏尚未开始';
  if (String(ctx?.currentPlayer) !== String(playerID)) return '还没轮到你出牌';
  if (!Array.isArray(ids) || ids.length === 0) return '请选择要出的牌';
  const player = G.players?.[Number(playerID)];
  if (!player) return '玩家不存在';
  const cards = ids.map((id) => player.hand.find((card) => card.id === id));
  if (cards.some((card) => !card) || new Set(ids).size !== ids.length)
    return '选择的牌不在你的手牌中';
  if (!G.played.length && !ids.includes(0)) return '首手必须包含黑桃 3';
  if (
    cards.some(
      (c) =>
        player.hand.filter((k) => k.rank === c.rank).length === 4 &&
        cards.filter((k) => k.rank === c.rank).length !== 4,
    )
  )
    return '炸弹不能拆开出';
  if (
    cards.length === 1 &&
    !playerCanPlay(G, playerID, ids) &&
    G.players[(Number(playerID) + 2) % 3].handCount === 1
  )
    return '下家报单，必须出最大的可用单牌';
  if (!playerCanPlay(G, playerID, ids))
    return G.lastPlay ? '牌型或牌张数不符合，必须压过上一手' : '这组牌型不合法';
  return null;
}

export function view(G, ctx, playerID, picked = []) {
  const id = String(playerID ?? '');
  const active = String(ctx?.currentPlayer ?? '') === id && !ctx?.gameover;
  const phase = ctx?.gameover ? '已结束' : !G?.started ? '等待开始' : '出牌';
  const players = (G?.players ?? []).map((p) => {
    const isMe = p.id === id;
    const count = isMe
      ? (p.hand?.length ?? 0)
      : (p.handCount ?? p.hand?.length ?? 0);
    const hidden = isMe ? (p.hand ?? []) : Array(count).fill(null);
    return {
      id: p.id,
      score: p.score ?? 0,
      status:
        G?.winner === p.id
          ? '获胜'
          : G?.lastPlayer === p.id
            ? '上一手'
            : `剩余 ${count} 张`,
      active: String(ctx?.currentPlayer ?? '') === p.id && !ctx?.gameover,
      cards: hidden,
      ...(ctx?.gameover
        ? {
            detail:
              p.id === G?.winner ? '率先出完全部手牌' : `剩余 ${count} 张`,
          }
        : {}),
    };
  });
  const actions = [];
  if (active) {
    const hints = paodekuaiHints(G, id);
    const following = G.lastPlay && G.lastPlayer !== id;
    if (!following || hints.length)
      actions.push({
        label: '出牌',
        name: 'playCards',
        primary: true,
        select: true,
      });
    if (following)
      actions.push({ label: '不出', name: 'passTurn', primary: !hints.length });
    const current = hints.findIndex(
      (ids) =>
        ids.length === picked.length && ids.every((i) => picked.includes(i)),
    );
    if (hints.length)
      actions.push({
        label: '提示',
        name: 'hint',
        suggest: hints[(current + 1) % hints.length],
      });
  }
  return {
    phase,
    hint: ctx?.gameover
      ? G?.winner === id
        ? '恭喜你获胜！'
        : '本局结束'
      : G?.lastAction ||
        (active
          ? '轮到你出牌'
          : `等待 ${Number(ctx?.currentPlayer ?? 0) + 1} 号玩家`),
    players,
    board: G?.lastPlay?.cards ?? [],
    actions,
    log: (G?.played ?? []).map(
      (play) =>
        `${Number(play.playerID) + 1}号出了${TYPE_LABEL[play.shape?.type] ?? '牌'}`,
    ),
    rules: RULES.map((line) =>
      line.replace('每家收 5 分', '每家收 ' + (G.settings?.bomb ?? 5) + ' 分'),
    ),
  };
}

export const bot = ({ G, ctx }) =>
  choosePaodekuaiMove(G, String(ctx?.currentPlayer ?? ''));
