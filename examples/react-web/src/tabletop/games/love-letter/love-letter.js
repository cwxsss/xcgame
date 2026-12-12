import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';

export const LOVE_CARDS = {
  1: {
    value: 1,
    name: '卫兵',
    count: 5,
    desc: '指定一名玩家并猜测其手牌（不能猜卫兵），猜中则对方出局',
  },
  2: { value: 2, name: '牧师', count: 2, desc: '私下查看一名玩家的手牌' },
  3: {
    value: 3,
    name: '男爵',
    count: 2,
    desc: '与一名玩家比拼手牌点数，点数较小者出局',
  },
  4: {
    value: 4,
    name: '侍女',
    count: 2,
    desc: '直到你下回合开始前，免疫其他卡牌效果',
  },
  5: {
    value: 5,
    name: '王子',
    count: 2,
    desc: '指定一名玩家（含自己）弃牌重抽；若弃掉公主则出局',
  },
  6: { value: 6, name: '国王', count: 1, desc: '与一名玩家交换手牌' },
  7: {
    value: 7,
    name: '伯爵夫人',
    count: 1,
    desc: '若手中有国王(6)或王子(5)，必须打出此牌',
  },
  8: {
    value: 8,
    name: '公主',
    count: 1,
    desc: '无论因何原因弃掉或打出公主，立即出局',
  },
};

const TARGET_TOKENS = { 2: 7, 3: 5, 4: 4 };

function createDeck(random) {
  const deck = [];
  for (const [valStr, info] of Object.entries(LOVE_CARDS)) {
    const val = Number(valStr);
    for (let i = 0; i < info.count; i++) deck.push(val);
  }
  return random.Shuffle(deck);
}

function startRound(G, ctx, random, starter = '0') {
  G.round += 1;
  G.drawPile = createDeck(random);
  G.hiddenBurn = G.drawPile.pop();
  G.faceUpBurn =
    ctx.numPlayers === 2
      ? [G.drawPile.pop(), G.drawPile.pop(), G.drawPile.pop()]
      : [];
  for (const p of G.players) {
    p.hand = [G.drawPile.pop()];
    p.discarded = [];
    p.eliminated = false;
    p.handmaid = false;
    p.peek = null;
  }
  G.roundLog = [`第 ${G.round} 局开始`];
  G.lastRoundSummary = null;
  // 给起始玩家抽第一张牌
  const first = G.players[Number(starter)];
  if (first && G.drawPile.length) {
    first.hand.push(G.drawPile.pop());
  }
  G.currentTurnPlayer = starter;
}

function activePlayers(G) {
  return G.players.filter((p) => !p.eliminated);
}

function nextActivePlayerId(G, currentId) {
  const n = G.players.length;
  let idx = (Number(currentId) + 1) % n;
  for (let i = 0; i < n; i++) {
    if (!G.players[idx].eliminated) return String(idx);
    idx = (idx + 1) % n;
  }
  return String(currentId);
}

function finishLoveTurn(G, ctx, events, random, currentId) {
  const alive = activePlayers(G);
  if (alive.length <= 1 || G.drawPile.length === 0) {
    // 小局结算
    let roundWinners = [];
    if (alive.length === 1) {
      roundWinners = [alive[0]];
    } else {
      const maxVal = Math.max(...alive.map((p) => p.hand[0] ?? 0));
      const tied = alive.filter((p) => (p.hand[0] ?? 0) === maxVal);
      if (tied.length === 1) {
        roundWinners = tied;
      } else {
        const maxSum = Math.max(
          ...tied.map((p) => p.discarded.reduce((a, b) => a + b, 0)),
        );
        roundWinners = tied.filter(
          (p) => p.discarded.reduce((a, b) => a + b, 0) === maxSum,
        );
      }
    }
    for (const w of roundWinners) {
      w.tokens += 1;
    }
    const target = TARGET_TOKENS[ctx.numPlayers] ?? 4;
    const gameWinners = G.players.filter((p) => p.tokens >= target);
    G.roundLog = [
      `第 ${G.round} 局结束，${roundWinners.map((w) => `座位${Number(w.id) + 1}`).join('、')} 获得好感标记`,
      ...G.roundLog.slice(0, 14),
    ];
    if (gameWinners.length > 0) {
      G.winners = gameWinners.map((p) => p.id);
      return;
    }
    const nextStarter = roundWinners[0]?.id ?? '0';
    startRound(G, ctx, random, nextStarter);
    events.endTurn({ next: nextStarter });
    return;
  }

  const nextId = nextActivePlayerId(G, currentId);
  const nextPlayer = G.players[Number(nextId)];
  nextPlayer.handmaid = false;
  nextPlayer.peek = null;
  if (G.drawPile.length > 0) {
    nextPlayer.hand.push(G.drawPile.pop());
  }
  G.currentTurnPlayer = nextId;
  events.endTurn({ next: nextId });
}

export const LoveLetter = {
  name: 'love-letter',
  minPlayers: 2,
  maxPlayers: 4,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      round: 0,
      drawPile: [],
      hiddenBurn: null,
      faceUpBurn: [],
      players: Array.from({ length: ctx.numPlayers }, (_, i) => ({
        id: String(i),
        tokens: 0,
        hand: [],
        discarded: [],
        eliminated: false,
        handmaid: false,
        peek: null,
      })),
      currentTurnPlayer: '0',
      roundLog: [],
      winners: null,
    };
  },
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        ...buildLobbyMoves(),
        startGame: {
          client: false,
          move({ G, ctx, playerID, random, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            G.started = true;
            startRound(G, ctx, random, '0');
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: { order: TurnOrder.RESET },
      moves: {
        playCard: {
          client: false,
          move(
            { G, ctx, playerID, random, events },
            cardIndex,
            targetId,
            guessValue,
          ) {
            if (G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            const me = G.players[Number(pid)];
            if (!me || me.eliminated) return INVALID_MOVE;
            const card = me.hand[cardIndex];
            if (!card) return INVALID_MOVE;

            // 伯爵夫人强制规则：手有 5 或 6 时必须出 7
            const otherCard = me.hand[cardIndex === 0 ? 1 : 0];
            if ((card === 5 || card === 6) && otherCard === 7) {
              return INVALID_MOVE;
            }

            me.hand.splice(cardIndex, 1);
            me.discarded.push(card);
            me.peek = null;
            const actorLabel = `座位${Number(pid) + 1}`;

            // 8 公主：打出立即出局
            if (card === 8) {
              me.eliminated = true;
              if (me.hand.length) {
                me.discarded.push(...me.hand);
                me.hand = [];
              }
              G.roundLog = [
                `${actorLabel} 打出【公主】，直接出局`,
                ...G.roundLog.slice(0, 14),
              ];
              finishLoveTurn(G, ctx, events, random, pid);
              return;
            }

            // 4 侍女 / 7 伯爵夫人：无需目标
            if (card === 4 || card === 7) {
              if (card === 4) me.handmaid = true;
              G.roundLog = [
                `${actorLabel} 打出【${LOVE_CARDS[card].name}】`,
                ...G.roundLog.slice(0, 14),
              ];
              finishLoveTurn(G, ctx, events, random, pid);
              return;
            }

            // 需要目标的牌 (1, 2, 3, 5, 6)
            const otherTargets = G.players.filter(
              (p) => p.id !== pid && !p.eliminated && !p.handmaid,
            );

            if (card !== 5 && otherTargets.length === 0) {
              // 所有其他存活玩家都有侍女保护，空放
              G.roundLog = [
                `${actorLabel} 打出【${LOVE_CARDS[card].name}】（其他玩家受侍女保护，无效果）`,
                ...G.roundLog.slice(0, 14),
              ];
              finishLoveTurn(G, ctx, events, random, pid);
              return;
            }

            const target = G.players[Number(targetId)];
            if (
              !target ||
              target.eliminated ||
              (target.id !== pid && target.handmaid)
            ) {
              return INVALID_MOVE;
            }
            if (card !== 5 && target.id === pid) return INVALID_MOVE;
            const targetLabel = `座位${Number(target.id) + 1}`;

            if (card === 1) {
              const gVal = Number(guessValue);
              if (!Number.isInteger(gVal) || gVal < 2 || gVal > 8)
                return INVALID_MOVE;
              if (target.hand[0] === gVal) {
                target.eliminated = true;
                target.discarded.push(...target.hand);
                target.hand = [];
                G.roundLog = [
                  `${actorLabel} 用【卫兵】猜中 ${targetLabel} 是【${LOVE_CARDS[gVal].name}】，${targetLabel} 出局！`,
                  ...G.roundLog.slice(0, 14),
                ];
              } else {
                G.roundLog = [
                  `${actorLabel} 用【卫兵】猜 ${targetLabel} 为【${LOVE_CARDS[gVal].name}】，未猜中`,
                  ...G.roundLog.slice(0, 14),
                ];
              }
            } else if (card === 2) {
              me.peek = { targetId: target.id, card: target.hand[0] };
              G.roundLog = [
                `${actorLabel} 用【牧师】查看了 ${targetLabel} 的手牌`,
                ...G.roundLog.slice(0, 14),
              ];
            } else if (card === 3) {
              const myVal = me.hand[0] ?? 0;
              const oppVal = target.hand[0] ?? 0;
              if (myVal > oppVal) {
                target.eliminated = true;
                target.discarded.push(...target.hand);
                target.hand = [];
                G.roundLog = [
                  `${actorLabel} 与 ${targetLabel} 用【男爵】比拼，${targetLabel} 点数较小出局！`,
                  ...G.roundLog.slice(0, 14),
                ];
              } else if (oppVal > myVal) {
                me.eliminated = true;
                me.discarded.push(...me.hand);
                me.hand = [];
                G.roundLog = [
                  `${actorLabel} 与 ${targetLabel} 用【男爵】比拼，${actorLabel} 点数较小出局！`,
                  ...G.roundLog.slice(0, 14),
                ];
              } else {
                G.roundLog = [
                  `${actorLabel} 与 ${targetLabel} 用【男爵】比拼，点数相同平手`,
                  ...G.roundLog.slice(0, 14),
                ];
              }
            } else if (card === 5) {
              const dropped = target.hand.pop();
              if (dropped !== undefined) target.discarded.push(dropped);
              if (dropped === 8) {
                target.eliminated = true;
                G.roundLog = [
                  `${actorLabel} 对 ${targetLabel} 使用【王子】，弃掉了【公主】，${targetLabel} 出局！`,
                  ...G.roundLog.slice(0, 14),
                ];
              } else {
                const nextCard = G.drawPile.length
                  ? G.drawPile.pop()
                  : G.hiddenBurn;
                if (nextCard != null) target.hand.push(nextCard);
                if (nextCard === G.hiddenBurn) G.hiddenBurn = null;
                G.roundLog = [
                  `${actorLabel} 对 ${targetLabel} 使用【王子】，弃牌重抽`,
                  ...G.roundLog.slice(0, 14),
                ];
              }
            } else if (card === 6) {
              const tmp = me.hand;
              me.hand = target.hand;
              target.hand = tmp;
              G.roundLog = [
                `${actorLabel} 用【国王】与 ${targetLabel} 交换了手牌`,
                ...G.roundLog.slice(0, 14),
              ];
            }

            finishLoveTurn(G, ctx, events, random, pid);
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, ctx, playerID, random, events }) {
            if (!G.winners || String(playerID) !== '0') return INVALID_MOVE;
            for (const p of G.players) p.tokens = 0;
            G.round = 0;
            G.winners = null;
            startRound(G, ctx, random, '0');
            events.endTurn({ next: '0' });
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (!G.winners) return;
    return { winners: G.winners, reason: '集齐好感标记获胜' };
  },
  playerView({ G, playerID }) {
    const id = String(playerID);
    return {
      ...G,
      drawPileCount: G.drawPile?.length ?? 0,
      drawPile: [],
      hiddenBurn: G.winners ? G.hiddenBurn : null,
      players: G.players.map((p) => ({
        ...p,
        hand: p.id === id || G.winners ? p.hand : [],
        handCount: p.hand.length,
        peek: p.id === id ? p.peek : null,
      })),
    };
  },
};
