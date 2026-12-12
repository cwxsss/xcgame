import { ActivePlayers, INVALID_MOVE } from 'boardgame.io/core';
import { buildLobbyMoves } from './lobby-moves';

const stages = { bid: '抢庄', bet: '选倍数', reveal: '亮牌', complete: '结算' };
function pending(G, p) {
  if (G.stage === 'bid') return p.bid == null;
  if (G.stage === 'bet') return p.id !== G.banker && p.bet == null;
  return G.stage === 'reveal' && !p.revealed;
}

function resolve(G, variant) {
  const bank = G.players[Number(G.banker)];
  for (const player of G.players) player.value = variant.evaluate(player.hand);
  for (const p of G.players) {
    if (p === bank) continue;
    const win = variant.beats(p.value, bank.value);
    p.score =
      (win ? 1 : -1) *
      G.base *
      G.factor *
      p.bet *
      (win ? p : bank).value.multiplier;
    bank.score -= p.score;
  }
  G.stage = 'complete';
  const high = Math.max(...G.players.map((p) => p.score));
  G.result = {
    winners: G.players.filter((p) => p.score === high).map((p) => p.id),
    reason: '本局最高 +' + high + ' 分',
  };
}

export function bankerGame(variant) {
  const { name, size, width } = variant;
  const Game = {
    name,
    minPlayers: 2,
    maxPlayers: 6,
    disableUndo: true,
    setup: ({ ctx }) => ({
      started: false,
      bankerV2: true,
      base: 1,
      ready: Array(ctx.numPlayers).fill(false),
      players: Array.from({ length: ctx.numPlayers }, (_, i) => ({
        id: String(i),
        score: 0,
        bid: null,
        bet: null,
        revealed: false,
        hand: [],
      })),
    }),
    phases: {
      lobby: {
        start: true,
        next: 'play',
        turn: { activePlayers: ActivePlayers.ALL },
        moves: {
          ...buildLobbyMoves(),
          setBase: {
            client: false,
            move({ G, playerID }, n) {
              if (playerID !== '0' || ![1, 2, 5].includes(n))
                return INVALID_MOVE;
              G.base = n;
            },
          },
          startGame: {
            client: false,
            ignoreStaleStateID: true,
            move({ G, events, random, playerID }) {
              if (playerID !== '0' || !G.ready.every(Boolean))
                return INVALID_MOVE;
              const deck = random.Shuffle(
                Array.from({ length: size }, (_, i) => i),
              );
              G.players.forEach((p, i) => {
                p.hand = deck.slice(width * i, width * (i + 1));
              });
              G.priority = random.Shuffle(G.players.map((p) => p.id));
              G.started = true;
              G.stage = 'bid';
              if (
                G.settings?.banker === 'host' ||
                G.settings?.banker === 'random'
              ) {
                G.banker = G.settings.banker === 'host' ? '0' : G.priority[0];
                G.factor = 1;
                G.stage = 'bet';
              }
              events.endPhase();
            },
          },
        },
      },
      play: {
        turn: { activePlayers: ActivePlayers.ALL },
        moves: {
          decide: {
            client: false,
            redact: true,
            ignoreStaleStateID: true,
            move({ G, playerID }, stage, n) {
              const p = G.players[Number(playerID)];
              if (
                !p ||
                stage !== G.stage ||
                !pending(G, p) ||
                !Number.isInteger(n)
              )
                return INVALID_MOVE;
              if (stage === 'bid') {
                if (n < 0 || n > 4) return INVALID_MOVE;
                p.bid = n;
                if (G.players.every((x) => x.bid != null)) {
                  const top = Math.max(...G.players.map((x) => x.bid));
                  G.banker = G.priority.find(
                    (id) => G.players[Number(id)].bid === top,
                  );
                  G.factor = top || 1;
                  G.stage = 'bet';
                }
              } else if (stage === 'bet') {
                if (n < 1 || n > 5) return INVALID_MOVE;
                p.bet = n;
                if (G.players.every((x) => !pending(G, x))) G.stage = 'reveal';
              } else {
                if (n !== 1) return INVALID_MOVE;
                p.revealed = true;
                if (G.players.every((x) => x.revealed)) resolve(G, variant);
              }
            },
          },
        },
      },
    },
    endIf: ({ G }) => G.result,
    playerView({ G, playerID }) {
      const { priority, players, ...visible } = G;
      return {
        ...visible,
        players: players.map((p) => {
          const mine = playerID === p.id;
          return {
            ...p,
            hand:
              G.result || (mine && G.stage === 'reveal')
                ? p.hand
                : p.hand.map(() => null),
            bid: !mine && G.stage === 'bid' && p.bid != null ? 'sealed' : p.bid,
            bet: !mine && G.stage === 'bet' && p.bet != null ? 'sealed' : p.bet,
          };
        }),
      };
    },
  };
  function bot({ G, ctx }) {
    if (!G.started || ctx.gameover) return null;
    const p = G.players.find((x) => G.bots?.includes(x.id) && pending(G, x));
    if (!p) return null;
    const choice =
      G.stage === 'bid'
        ? Math.floor(Math.random() * 3)
        : G.stage === 'bet'
          ? 1 + Math.floor(Math.random() * 3)
          : 1;
    return { playerID: p.id, name: 'decide', args: [G.stage, choice] };
  }
  function view(G, ctx, id) {
    const stage = G.stage;
    const own = G.players[Number(id)];
    const waiting = own && pending(G, own);
    const steps =
      stage === 'bid'
        ? [0, 1, 2, 3, 4]
        : stage === 'bet'
          ? [1, 2, 3, 4, 5]
          : [1];
    const actions = waiting
      ? steps.map((n) => ({
          name: 'decide',
          args: [stage, n],
          primary: n === 1,
          label:
            stage === 'reveal'
              ? '亮牌'
              : !n
                ? '不抢'
                : (stage === 'bid' ? '抢 ' : '') + n + ' 倍',
        }))
      : [];
    const hint =
      stage === 'complete'
        ? '已按获胜牌型结算'
        : !waiting
          ? '等待其他玩家确认'
          : stage === 'bid'
            ? '同时暗抢，全部确认后公布'
            : stage === 'bet'
              ? '选择你与庄家比牌的倍数'
              : '确认亮牌后统一揭晓';
    const log = G.banker
      ? [Number(G.banker) + 1 + ' 号坐庄 · ' + G.factor + ' 倍']
      : ['本局底分 ' + G.base];
    return {
      phase: stages[stage],
      hint,
      actions,
      log,
      rules: [
        G.settings?.banker === 'host'
          ? '房主固定坐庄，庄倍为 1。'
          : G.settings?.banker === 'random'
            ? '随机指定 1 倍庄家。'
            : '每局暗抢，倍数最高者坐庄。同倍随机，全部不抢则随机指定 1 倍庄。',
        '闲家选 1～5 倍后才能看牌，所有人确认亮牌后公开。每笔得分为底分 × 庄倍 × 闲倍 × 获胜牌型倍数。',
        ...variant.rules,
      ],
      players: G.players.map((p) => ({
        id: p.id,
        active: pending(G, p),
        score: p.score,
        cards: p.hand.map((c) => (c == null ? null : variant.card(c))),
        status:
          (p.id === G.banker
            ? '庄 ' + G.factor + '× '
            : p.bet && stage !== 'bet'
              ? '闲 ' + p.bet + '× '
              : '') +
          (pending(G, p)
            ? '待' + stages[stage]
            : stage === 'complete'
              ? ''
              : stage === 'bet' && p.id === G.banker
                ? ''
                : '已确认'),
        detail: p.value
          ? p.value.label + ' · ' + p.value.multiplier + '倍'
          : p.id === id && stage === 'reveal'
            ? variant.evaluate(p.hand).label
            : undefined,
      })),
    };
  }
  return { Game, view, bot };
}
