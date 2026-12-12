import { ActivePlayers, INVALID_MOVE } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';

// 独立实现彩色牌规则。牌号按颜色分组，0 单张，1–9 和三种功能牌各两张。
const colors = ['红', '黄', '绿', '蓝'];
const hue = (id) => (id < 100 ? Math.floor(id / 25) : null);
const rank = (id) =>
  id >= 104 ? 14 : id >= 100 ? 13 : Math.ceil((id % 25) / 2);
function card(id) {
  if (id == null) return null;
  const n = rank(id);
  return {
    id,
    color: colors[hue(id)] ?? '彩',
    label: n <= 9 ? String(n) : ['跳过', '反转', '+2', '换色', '+4'][n - 10],
  };
}
export const rules = [
  '每人 7 张，先出完获胜。出与桌面同色、同数字或同功能的牌，也可打出换色牌。',
  '跳过和罚摸会跳过下家，罚摸不能叠加。反转改变顺序，两人局等同跳过。手里没有当前颜色才可打出 +4。',
  '每手可主动摸一张，之后只能打刚摸到的牌或结束本手。弃牌堆会回洗。',
  '最后一张的罚摸仍会结算。赢家获得其他人手牌分数，数字按牌面，功能牌 20 分，换色及 +4 各 50 分。',
];
function legal(G, id) {
  const hand = G.hands[G.turn];
  if (!hand.includes(id) || (G.drew && id !== G.drawn)) return false;
  if (rank(id) === 14) return !hand.some((c) => hue(c) === G.color);
  return hue(id) === null || hue(id) === G.color || rank(id) === rank(G.top);
}
function take(G, random) {
  if (!G.deck.length && G.pile.length) {
    G.deck = random.Shuffle([...G.pile]);
    G.pile = [];
  }
  const id = G.deck.pop();
  if (id !== undefined) G.hands[G.turn].push(id);
  return id ?? null;
}
function next(G) {
  const count = G.hands.length;
  do {
    G.turn = (G.turn + G.direction + count) % count;
  } while (G.out[G.turn]);
  G.drawn = null;
  G.drew = false;
}
function tell(G, text) {
  G.log.push(text);
  if (G.log.length > 30) G.log.shift();
}
function finish(G, winner, reason) {
  G.winner = winner;
  G.points =
    winner == null
      ? 0
      : G.hands.reduce(
          (sum, h, i) =>
            i === winner
              ? sum
              : sum +
                h.reduce(
                  (a, c) =>
                    a + (rank(c) < 10 ? rank(c) : rank(c) < 13 ? 20 : 50),
                  0,
                ),
          0,
        );
  G.result =
    winner == null
      ? { draw: true, winners: [], reason }
      : {
          winners: [String(winner)],
          reason: reason + ' · ' + G.points + ' 分',
        };
}
const active = (G) => G.out.filter((v) => !v).length;
const action = (move) => ({
  client: false,
  move(state, ...args) {
    if (state.playerID !== String(state.G.turn)) return INVALID_MOVE;
    return move(state, ...args);
  },
});
export const Game = {
  name: 'colorcards',
  minPlayers: 2,
  maxPlayers: 6,
  disableUndo: true,
  setup: ({ ctx }) => ({
    started: false,
    ready: Array(ctx.numPlayers).fill(false),
    log: [],
  }),
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        ...buildLobbyMoves(),
        startGame: {
          client: false,
          move({ G, playerID, events, random, ctx }) {
            if (playerID !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            const deck = random.Shuffle(
              Array.from({ length: 108 }, (_, i) => i),
            );
            const hands = G.ready.map(() => []);
            for (let i = 0; i < (G.settings?.initial ?? 7); i++)
              for (const h of hands) h.push(deck.pop());
            const top = deck.splice(
              deck.findIndex((id) => rank(id) < 10),
              1,
            )[0];
            Object.assign(G, {
              started: true,
              deck,
              hands,
              top,
              pile: [],
              color: hue(top),
              turn: random.Die(ctx.numPlayers) - 1,
              direction: 1,
              drew: false,
              drawn: null,
              out: hands.map(() => false),
              stalled: 0,
            });
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        playCard: action(({ G, random }, chosen, ids) => {
          if (!Array.isArray(ids) || ids.length !== 1 || !legal(G, ids[0]))
            return INVALID_MOVE;
          const id = ids[0],
            n = rank(id),
            who = G.turn;
          if (hue(id) === null ? !colors.includes(chosen) : chosen !== null)
            return INVALID_MOVE;
          G.hands[who].splice(G.hands[who].indexOf(id), 1);
          G.pile.push(G.top);
          G.top = id;
          G.stalled = 0;
          G.color = hue(id) ?? colors.indexOf(chosen);
          tell(
            G,
            who +
              1 +
              ' 号打出 ' +
              card(id).color +
              card(id).label +
              (chosen ? '，指定' + chosen + '色' : ''),
          );
          if (n === 11) G.direction *= -1;
          next(G);
          if (n === 12 || n === 14) {
            const count = n === 12 ? 2 : 4;
            let actual = 0;
            for (let i = 0; i < count; i++)
              if (take(G, random) != null) actual++;
            tell(G, G.turn + 1 + ' 号罚摸 ' + actual + ' 张并跳过');
            next(G);
          } else if (n === 10 || (n === 11 && active(G) === 2)) next(G);
          if (!G.hands[who].length) finish(G, who, '手牌出完');
        }),
        drawCard: action(({ G, random }) => {
          if (G.drew) return INVALID_MOVE;
          G.drawn = take(G, random);
          G.drew = true;
          G.stalled = G.drawn == null ? G.stalled + 1 : 0;
          tell(G, G.turn + 1 + (G.drawn == null ? ' 号无牌可摸' : ' 号摸一张'));
        }),
        pass: action(({ G }) => {
          if (!G.drew) return INVALID_MOVE;
          next(G);
          if (G.stalled >= active(G)) finish(G, null, '牌堆耗尽，全员过牌');
        }),
        resign: {
          client: false,
          move({ G, playerID }) {
            const id = Number(playerID);
            if (G.out[id] !== false) return INVALID_MOVE;
            G.out[id] = true;
            G.stalled = 0;
            tell(G, id + 1 + ' 号认输');
            if (active(G) === 1)
              finish(G, G.out.indexOf(false), '其余玩家认输');
            else if (G.turn === id) next(G);
          },
        },
      },
    },
  },
  endIf: ({ G }) => G.result,
  playerView({ G, playerID }) {
    if (!G.started) return G;
    const { deck, pile, drawn, hands, ...rest } = G;
    return {
      ...rest,
      remaining: deck.length,
      drawn: String(G.turn) === playerID ? drawn : null,
      hands: hands.map((h, i) =>
        String(i) === playerID || G.result ? h : Array(h.length).fill(null),
      ),
    };
  },
};
export function bot({ G, ctx }) {
  const playerID = String(G.turn);
  if (!G.started || ctx.gameover || !G.bots?.includes(playerID)) return null;
  const hand = G.hands[G.turn];
  const legalCards = hand.filter((c) => legal(G, c));
  const danger = G.hands.some(
    (h, i) => i !== G.turn && !G.out[i] && h.length <= 2,
  );
  const priority = (c) => {
    if (G.settings?.difficulty === 'easy') return 0;
    if (G.settings?.difficulty !== 'hard') return rank(c);
    if (danger && [10, 12, 14].includes(rank(c))) return -rank(c);
    return (
      (hue(c) == null ? 30 : 0) -
      hand.filter((x) => hue(x) === hue(c)).length * 2 -
      rank(c)
    );
  };
  const id = legalCards.sort((a, b) => priority(a) - priority(b))[0];
  if (id === undefined)
    return { playerID, name: G.drew ? 'pass' : 'drawCard', args: [] };
  const sizes = colors.map((_, i) => hand.filter((c) => hue(c) === i).length);
  const choice =
    hue(id) === null ? colors[sizes.indexOf(Math.max(...sizes))] : null;
  return { playerID, name: 'playCard', args: [choice, [id]] };
}
export function view(G, ctx, playerID, ids = []) {
  const actions = [],
    mine = String(G.turn) === playerID && !ctx.gameover;
  let hint = mine ? '选一张牌，或摸一张' : '等待 ' + (G.turn + 1) + ' 号出牌';
  if (mine) {
    if (G.drew)
      hint =
        G.drawn != null && legal(G, G.drawn)
          ? '可以打出刚摸的牌或过牌'
          : '没有可出的新牌，请过牌';
    const play = ids.length === 1 && legal(G, ids[0]);
    if (play) {
      const options = hue(ids[0]) === null ? colors : [null];
      options.forEach((c) =>
        actions.push({
          name: 'playCard',
          args: [c],
          select: true,
          label: c ? '换' + c : '出牌',
          color: c,
          primary: true,
        }),
      );
    } else if (ids.length)
      hint = G.drew
        ? '只能出刚摸的可用牌'
        : rank(ids[0]) === 14
          ? '手中有当前颜色，不能出 +4'
          : '请选同色、同点数或同功能的牌';
    actions.push(
      G.drew
        ? { label: '过牌', name: 'pass' }
        : { label: '摸一张', name: 'drawCard' },
    );
  }
  if (!G.out[playerID] && !ctx.gameover)
    actions.push({ label: '认输', name: 'resign', confirm: true });
  return {
    phase:
      colors[G.color] + '色 · ' + (G.direction === 1 ? '顺时针' : '逆时针'),
    hint,
    board: [card(G.top)],
    rules: rules.map((line) =>
      line.replace('每人 7 张', '每人 ' + (G.settings?.initial ?? 7) + ' 张'),
    ),
    log: G.log,
    actions,
    players: G.hands.map((h, i) => ({
      id: String(i),
      status: G.out[i] ? '已认输' : h.length + ' 张',
      active: !ctx.gameover && G.turn === i,
      score: G.winner === i ? G.points : 0,
      cards: h.map((c) =>
        c == null
          ? null
          : {
              ...card(c),
              disabled: mine && !legal(G, c),
              fresh: G.drew && G.drawn === c,
            },
      ),
    })),
  };
}
