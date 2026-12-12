import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';

export const BOSS_FAMILIES = [
  { id: 'A', name: '红心财团', color: '#ef4444' },
  { id: 'B', name: '黑桃重工', color: '#334155' },
  { id: 'C', name: '方片地产', color: '#f59e0b' },
  { id: 'D', name: '梅花航运', color: '#10b981' },
  { id: 'E', name: '皇冠金融', color: '#6366f1' },
  { id: 'F', name: '银星科技', color: '#06b6d4' },
];

function createDeals(random) {
  const baseDeals = [
    { id: 1, title: '港口扩建', shares: 3, valuePerShare: 4, req: ['A', 'B'] },
    {
      id: 2,
      title: '跨海大桥',
      shares: 4,
      valuePerShare: 3,
      req: ['B', 'C', 'D'],
    },
    { id: 3, title: '芯片研发', shares: 3, valuePerShare: 5, req: ['E', 'F'] },
    {
      id: 4,
      title: '国际航线',
      shares: 4,
      valuePerShare: 4,
      req: ['A', 'D', 'E'],
    },
    {
      id: 5,
      title: '黄金矿脉',
      shares: 5,
      valuePerShare: 3,
      req: ['C', 'E', 'F'],
    },
    {
      id: 6,
      title: '远洋油田',
      shares: 4,
      valuePerShare: 5,
      req: ['A', 'B', 'F'],
    },
    {
      id: 7,
      title: '卫星通信',
      shares: 5,
      valuePerShare: 4,
      req: ['B', 'D', 'F'],
    },
    {
      id: 8,
      title: '央行并购',
      shares: 5,
      valuePerShare: 5,
      req: ['A', 'C', 'E'],
    },
    {
      id: 9,
      title: '未来都市',
      shares: 6,
      valuePerShare: 4,
      req: ['C', 'D', 'F'],
    },
    {
      id: 10,
      title: '全球能源网',
      shares: 6,
      valuePerShare: 5,
      req: ['A', 'B', 'C', 'E'],
    },
    {
      id: 11,
      title: '深海探矿',
      shares: 4,
      valuePerShare: 6,
      req: ['B', 'D', 'E'],
    },
    {
      id: 12,
      title: '星际港湾',
      shares: 6,
      valuePerShare: 6,
      req: ['A', 'C', 'D', 'F'],
    },
  ];
  return random.Shuffle(baseDeals);
}

function createInfluenceDeck(random) {
  const cards = [];
  let id = 1;
  for (const fam of BOSS_FAMILIES) {
    cards.push({
      id: id++,
      kind: 'family',
      family: fam.id,
      name: `${fam.name}代表`,
    });
    cards.push({
      id: id++,
      kind: 'family',
      family: fam.id,
      name: `${fam.name}代表`,
    });
  }
  for (let i = 0; i < 6; i++) {
    cards.push({ id: id++, kind: 'boss', name: '我是大老板！(抢庄)' });
  }
  for (let i = 0; i < 6; i++) {
    cards.push({ id: id++, kind: 'stop', name: '否决卡！(阻挠交易)' });
  }
  for (let i = 0; i < 4; i++) {
    cards.push({ id: id++, kind: 'bonus', name: '额外分红 (+1份)' });
  }
  return random.Shuffle(cards);
}

export const ImTheBoss = {
  name: 'im-the-boss',
  minPlayers: 3,
  maxPlayers: 6,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      deals: [],
      currentDealIdx: 0,
      deck: [],
      players: Array.from({ length: ctx.numPlayers }, (_, i) => ({
        id: String(i),
        money: 0,
        clan: BOSS_FAMILIES[i % BOSS_FAMILIES.length].id,
        hand: [],
      })),
      bossId: '0',
      proposal: null, // { by, sharesMap: { [pid]: count }, acceptedBy: [] }
      log: [],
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
            G.deals = createDeals(random);
            G.currentDealIdx = 0;
            G.deck = createInfluenceDeck(random);
            for (const p of G.players) {
              p.money = 0;
              p.hand = G.deck.splice(0, 5);
            }
            G.bossId = '0';
            G.proposal = null;
            G.started = true;
            G.log = ['商业帝国开张！轮流担任大老板发起项目分红'];
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: {
        activePlayers: ActivePlayers.ALL,
        order: TurnOrder.RESET,
      },
      moves: {
        proposeDeal: {
          client: false,
          noLimit: true,
          move({ G, playerID }, sharesMap) {
            if (G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            if (pid !== G.bossId || !sharesMap || typeof sharesMap !== 'object')
              return INVALID_MOVE;
            const deal = G.deals[G.currentDealIdx];
            if (!deal) return INVALID_MOVE;
            let total = 0;
            const clean = {};
            for (const p of G.players) {
              const s = Number(sharesMap[p.id] ?? 0);
              if (!Number.isInteger(s) || s < 0) return INVALID_MOVE;
              if (s > 0) {
                clean[p.id] = s;
                total += s;
              }
            }
            if (total !== deal.shares) return INVALID_MOVE;
            G.proposal = {
              by: pid,
              sharesMap: clean,
              acceptedBy: [pid],
              rejectedBy: [],
            };
            G.log = [
              `大老板（座位${Number(pid) + 1}）发起【${deal.title}】分红方案`,
              ...G.log.slice(0, 14),
            ];
          },
        },
        respondProposal: {
          client: false,
          noLimit: true,
          move({ G, playerID, random }, agree) {
            if (G.winners || !G.proposal) return INVALID_MOVE;
            const pid = String(playerID);
            if (agree) {
              if (!G.proposal.acceptedBy.includes(pid)) {
                G.proposal.acceptedBy.push(pid);
              }
              G.proposal.rejectedBy = G.proposal.rejectedBy.filter(
                (x) => x !== pid,
              );
            } else {
              if (!G.proposal.rejectedBy.includes(pid)) {
                G.proposal.rejectedBy.push(pid);
              }
              G.proposal.acceptedBy = G.proposal.acceptedBy.filter(
                (x) => x !== pid,
              );
            }

            // 检查所有被分配份额的股东是否全部同意（或半数以上同意也可成交，这里要求被分股且同意人数>=参与方）
            const stakeholders = Object.keys(G.proposal.sharesMap);
            const allAgreed = stakeholders.every((id) =>
              G.proposal.acceptedBy.includes(id),
            );
            if (allAgreed) {
              const deal = G.deals[G.currentDealIdx];
              for (const [id, count] of Object.entries(G.proposal.sharesMap)) {
                const target = G.players[Number(id)];
                if (target) target.money += count * deal.valuePerShare;
              }
              G.log = [
                `交易达成！【${deal.title}】完成分红（每股 $${deal.valuePerShare}M）`,
                ...G.log.slice(0, 14),
              ];
              G.proposal = null;
              G.currentDealIdx += 1;
              if (G.currentDealIdx >= G.deals.length) {
                const maxMoney = Math.max(...G.players.map((p) => p.money));
                G.winners = G.players
                  .filter((p) => p.money === maxMoney)
                  .map((p) => p.id);
                return;
              }
              const nextBoss = String(
                (Number(G.bossId) + 1) % G.players.length,
              );
              G.bossId = nextBoss;
              // 每轮给新大老板补1张手牌
              if (G.deck.length === 0) G.deck = createInfluenceDeck(random);
              G.players[Number(nextBoss)].hand.push(G.deck.pop());
            }
          },
        },
        playCard: {
          client: false,
          noLimit: true,
          move({ G, playerID, random }, cardId) {
            if (G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            const player = G.players[Number(pid)];
            const idx = player.hand.findIndex((c) => c.id === cardId);
            if (idx < 0) return INVALID_MOVE;
            const card = player.hand[idx];

            if (card.kind === 'boss') {
              player.hand.splice(idx, 1);
              G.bossId = pid;
              G.proposal = null;
              G.log = [
                `座位${Number(pid) + 1} 打出【我是大老板！】强行夺取主导权！`,
                ...G.log.slice(0, 14),
              ];
            } else if (card.kind === 'stop') {
              if (!G.proposal) return INVALID_MOVE;
              player.hand.splice(idx, 1);
              G.proposal = null;
              G.log = [
                `座位${Number(pid) + 1} 打出【否决卡！】叫停了当前谈判！`,
                ...G.log.slice(0, 14),
              ];
            } else if (card.kind === 'bonus') {
              player.hand.splice(idx, 1);
              player.money += 3;
              G.log = [
                `座位${Number(pid) + 1} 打出【额外分红】，获得 $3M 奖金`,
                ...G.log.slice(0, 14),
              ];
            } else {
              // 家族代表卡可直接用于套现 $2M 或作为谈判筹码
              player.hand.splice(idx, 1);
              player.money += 2;
              G.log = [
                `座位${Number(pid) + 1} 派出【${card.name}】游说成功，入账 $2M`,
                ...G.log.slice(0, 14),
              ];
            }
            if (G.deck.length === 0) G.deck = createInfluenceDeck(random);
            if (player.hand.length < 3 && G.deck.length) {
              player.hand.push(G.deck.pop());
            }
          },
        },
        passDeal: {
          client: false,
          noLimit: true,
          move({ G, playerID, random }) {
            if (G.winners || String(playerID) !== G.bossId) return INVALID_MOVE;
            G.proposal = null;
            const pid = String(playerID);
            if (G.deck.length === 0) G.deck = createInfluenceDeck(random);
            if (G.deck.length) G.players[Number(pid)].hand.push(G.deck.pop());
            G.bossId = String((Number(pid) + 1) % G.players.length);
            G.log = [
              `座位${Number(pid) + 1} 跳过谈判并摸1张牌，大老板顺延`,
              ...G.log.slice(0, 14),
            ];
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, playerID, random }) {
            if (!G.winners || String(playerID) !== '0') return INVALID_MOVE;
            G.deals = createDeals(random);
            G.currentDealIdx = 0;
            G.deck = createInfluenceDeck(random);
            for (const p of G.players) {
              p.money = 0;
              p.hand = G.deck.splice(0, 5);
            }
            G.bossId = '0';
            G.proposal = null;
            G.winners = null;
            G.log = ['新一局商业谈判开始！'];
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (!G.winners) return;
    return { winners: G.winners, reason: '12 轮投资结束，资产最多者胜出' };
  },
  playerView({ G, playerID }) {
    const id = String(playerID);
    return {
      ...G,
      deckCount: G.deck?.length ?? 0,
      deck: [],
      players: G.players.map((p) => ({
        ...p,
        hand: p.id === id || G.winners ? p.hand : [],
        handCount: p.hand.length,
      })),
    };
  },
};
