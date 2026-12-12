import { INVALID_MOVE } from 'boardgame.io/core';
import { bankerGame } from '../../shared/banker-game';
import { NiuNiu as legacy } from './niuniu';
import { chooseNiuNiuMove } from './bot';

function card(id) {
  const rank = Math.floor(id / 4) + 1;
  return {
    id,
    rank,
    label: { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[rank] ?? String(rank),
    suit: ['♦', '♣', '♥', '♠'][id % 4],
  };
}
export function evaluateBull(ids) {
  const ranks = ids.map((id) => card(id).rank);
  const points = ranks.map((r) => Math.min(10, r));
  const sum = points.reduce((a, b) => a + b, 0);
  const four = ranks.find(
    (r) => ranks.filter((other) => r === other).length === 4,
  );
  let bull = 0;
  if (Math.max(...ranks) < 5 && sum <= 10) bull = 13;
  else if (ranks.every((r) => r > 10)) bull = 12;
  else if (four) bull = 11;
  else
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 5; j++) {
        if ((sum - points[i] - points[j]) % 10 === 0) bull = sum % 10 || 10;
      }
  const high = Math.max(
    ...ids.filter((id) => bull !== 11 || card(id).rank === four),
  );
  const label = [
    '没牛',
    '牛一',
    '牛二',
    '牛三',
    '牛四',
    '牛五',
    '牛六',
    '牛七',
    '牛八',
    '牛九',
    '牛牛',
    '炸弹牛',
    '五花牛',
    '五小牛',
  ][bull];
  return {
    label,
    bull,
    key: bull * 52 + high,
    multiplier: bull >= 11 ? bull - 7 : bull === 10 ? 3 : bull >= 7 ? 2 : 1,
  };
}
const modern = bankerGame({
  name: 'niuniu',
  size: 52,
  width: 5,
  card,
  evaluate: evaluateBull,
  beats: (a, b) => a.key > b.key,
  rules: [
    '暗牌抢庄，选倍后查看五张牌。任三张点数和为 10 的倍数，余两张尾数为牛数，尾数 0 为牛牛。A 算 1，J、Q、K 算 10。',
    '五小牛 6 倍、五花牛 5 倍、炸弹牛 4 倍、牛牛 3 倍、牛七至牛九 2 倍，其余 1 倍。同型比最大牌，炸弹只比四张同点牌。花色从大到小为黑桃、红桃、梅花、方块。',
  ],
});

// 老房间继续使用创建时的规则。新房间和再来一局只使用新版。
function compatiblePhase(key) {
  const current = modern.Game.phases[key],
    old = legacy.phases[key];
  const moves = {};
  for (const name of new Set([
    ...Object.keys(old.moves),
    ...Object.keys(current.moves),
  ])) {
    const move = current.moves[name] ?? old.moves[name];
    moves[name] = {
      ...move,
      move(state, ...args) {
        const chosen = (state.G.bankerV2 ? current : old).moves[name];
        return chosen ? chosen.move(state, ...args) : INVALID_MOVE;
      },
    };
  }
  const turn = { ...current.turn };
  for (const hook of ['onBegin', 'onMove']) {
    if (old.turn[hook])
      turn[hook] = (state) => {
        if (!state.G.bankerV2) return old.turn[hook](state);
      };
  }
  return { ...current, turn, moves };
}
export const Game = {
  ...modern.Game,
  phases: { lobby: compatiblePhase('lobby'), play: compatiblePhase('play') },
  endIf: (state) => (state.G.bankerV2 ? modern.Game : legacy).endIf(state),
  playerView: (state) =>
    (state.G.bankerV2 ? modern.Game : legacy).playerView(state),
};
export const bot = (state) =>
  state.G.bankerV2 ? modern.bot(state) : chooseNiuNiuMove(state.G);
export const view = modern.view;
