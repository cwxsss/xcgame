import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';

export const LIFEBOAT_CHARS = [
  {
    id: 'lady',
    name: '贵妇',
    maxHp: 4,
    value: 8,
    desc: '幸存得分高，但体力较低',
  },
  { id: 'sir', name: '绅士', maxHp: 5, value: 7, desc: '优雅体面的贵族先生' },
  {
    id: 'captain',
    name: '船长',
    maxHp: 6,
    value: 6,
    desc: '体力充沛，擅长掌舵与求生',
  },
  {
    id: 'mate',
    name: '大副',
    maxHp: 7,
    value: 5,
    desc: '强壮的水手长，耐力极佳',
  },
  { id: 'kid', name: '小孩', maxHp: 3, value: 9, desc: '最脆弱但幸存价值最高' },
  { id: 'bosun', name: '水手', maxHp: 6, value: 4, desc: '务实坚韧的船员' },
];

const SUPPLY_ITEMS = [
  { kind: 'water', name: '清水 💧', desc: '解渴1次，抵消口渴伤害' },
  { kind: 'medkit', name: '急救包 🩹', desc: '立即回复 1 点生命值' },
  { kind: 'oar', name: '船桨 🚣', desc: '划桨行动时额外推进 +1' },
  { kind: 'weapon', name: '鱼叉 🔱', desc: '抢劫/保护时增加威慑' },
  { kind: 'jewel', name: '财宝 💎', desc: '结算时额外 +2 分' },
];

function createSupplyDeck(random) {
  const deck = [];
  let id = 1;
  for (let i = 0; i < 8; i++) deck.push({ id: id++, ...SUPPLY_ITEMS[0] });
  for (let i = 0; i < 5; i++) deck.push({ id: id++, ...SUPPLY_ITEMS[1] });
  for (let i = 0; i < 4; i++) deck.push({ id: id++, ...SUPPLY_ITEMS[2] });
  for (let i = 0; i < 4; i++) deck.push({ id: id++, ...SUPPLY_ITEMS[3] });
  for (let i = 0; i < 5; i++) deck.push({ id: id++, ...SUPPLY_ITEMS[4] });
  return random.Shuffle(deck);
}

function createNavDeck(random, chars) {
  const nav = [];
  for (let i = 0; i < 12; i++) {
    const fell = chars[random.Die(chars.length) - 1]?.id;
    const thirsty = random.Die(2) === 1;
    nav.push({
      id: i + 1,
      title: thirsty ? '烈日当空 · 巨浪拍击' : '暗涌来袭 · 船身摇晃',
      fellCharId: fell,
      thirsty,
    });
  }
  return random.Shuffle(nav);
}

function nextAliveId(G, fromId) {
  const n = G.players.length;
  let idx = (Number(fromId) + 1) % n;
  for (let i = 0; i < n; i++) {
    if (G.players[idx].alive) return String(idx);
    idx = (idx + 1) % n;
  }
  return String(fromId);
}

function resolveDayEnd(G, ctx, events, random) {
  const nav = G.navDeck.pop();
  G.day += 1;
  G.actionsTakenThisDay = 0;
  if (nav) {
    const fellPlayer = G.players.find(
      (p) => p.char.id === nav.fellCharId && p.alive,
    );
    let fellMsg = '无人落水';
    if (fellPlayer) {
      fellPlayer.hp = Math.max(0, fellPlayer.hp - 1);
      if (fellPlayer.hp === 0) fellPlayer.alive = false;
      fellMsg = `${fellPlayer.char.name}(座位${Number(fellPlayer.id) + 1}) 落水 -1HP`;
    }
    if (nav.thirsty) {
      for (const p of G.players) {
        if (!p.alive) continue;
        const waterIdx = p.supplies.findIndex((s) => s.kind === 'water');
        if (waterIdx >= 0) {
          p.supplies.splice(waterIdx, 1);
        } else {
          p.hp = Math.max(0, p.hp - 1);
          if (p.hp === 0) p.alive = false;
        }
      }
    }
    G.log = [
      `航海日志【${nav.title}】：${fellMsg}${nav.thirsty ? '，全员消耗清水或-1HP' : ''}`,
      ...G.log.slice(0, 14),
    ];
  }

  // 每人补1张物资
  for (const p of G.players) {
    if (!p.alive) continue;
    if (G.supplyDeck.length === 0) G.supplyDeck = createSupplyDeck(random);
    if (G.supplyDeck.length) p.supplies.push(G.supplyDeck.pop());
  }

  const aliveCount = G.players.filter((p) => p.alive).length;
  if (G.distance >= 4 || aliveCount <= 1 || G.navDeck.length === 0) {
    // 计算最终得分：自己幸存+人物分 + 挚爱幸存+人物分 + 宿敌死亡+人物分 + 财宝分
    for (const p of G.players) {
      let score = p.alive ? p.char.value : 0;
      const love = G.players.find((x) => x.id === p.loveId);
      const hate = G.players.find((x) => x.id === p.hateId);
      if (love?.alive) score += love.char.value;
      if (hate && !hate.alive) score += hate.char.value;
      score += p.supplies.filter((s) => s.kind === 'jewel').length * 2;
      p.finalScore = score;
    }
    const maxScore = Math.max(...G.players.map((p) => p.finalScore));
    G.winners = G.players
      .filter((p) => p.finalScore === maxScore)
      .map((p) => p.id);
    return;
  }

  const nextId = nextAliveId(G, '0');
  events.endTurn({ next: nextId });
}

export const Lifeboat = {
  name: 'lifeboat',
  minPlayers: 4,
  maxPlayers: 6,
  disableUndo: true,
  setup({ ctx }) {
    return {
      started: false,
      ready: Array(ctx.numPlayers).fill(false),
      day: 1,
      distance: 0,
      supplyDeck: [],
      navDeck: [],
      actionsTakenThisDay: 0,
      players: Array.from({ length: ctx.numPlayers }, (_, i) => ({
        id: String(i),
        char: LIFEBOAT_CHARS[i % LIFEBOAT_CHARS.length],
        hp: LIFEBOAT_CHARS[i % LIFEBOAT_CHARS.length].maxHp,
        alive: true,
        loveId: null,
        hateId: null,
        supplies: [],
        finalScore: 0,
      })),
      winners: null,
      log: [],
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
            const chars = random
              .Shuffle([...LIFEBOAT_CHARS])
              .slice(0, ctx.numPlayers);
            const supplyDeck = createSupplyDeck(random);
            const ids = G.players.map((p) => p.id);
            const loveList = random.Shuffle([...ids]);
            const hateList = random.Shuffle([...ids]);

            G.players.forEach((p, idx) => {
              p.char = chars[idx];
              p.hp = chars[idx].maxHp;
              p.alive = true;
              p.loveId = loveList[idx];
              p.hateId =
                hateList[idx] === loveList[idx]
                  ? ids[(idx + 1) % ids.length]
                  : hateList[idx];
              p.supplies = supplyDeck.splice(0, 2);
              p.finalScore = 0;
            });
            G.supplyDeck = supplyDeck;
            G.navDeck = createNavDeck(random, chars);
            G.day = 1;
            G.distance = 0;
            G.actionsTakenThisDay = 0;
            G.started = true;
            G.log = ['海难发生！大家登上救生艇，航行 4 海里即可获救'];
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: { order: TurnOrder.RESET },
      moves: {
        rowBoat: {
          client: false,
          move({ G, ctx, playerID, events, random }) {
            if (G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            const p = G.players[Number(pid)];
            if (!p?.alive) return INVALID_MOVE;
            const hasOar = p.supplies.some((s) => s.kind === 'oar');
            const gain = hasOar ? 2 : 1;
            G.distance = Math.min(4, G.distance + gain);
            G.actionsTakenThisDay += 1;
            G.log = [
              `${p.char.name}(座位${Number(pid) + 1}) 奋力划桨，救生艇前进 ${gain} 海里`,
              ...G.log.slice(0, 14),
            ];
            const aliveCount = G.players.filter((x) => x.alive).length;
            if (G.actionsTakenThisDay >= aliveCount) {
              resolveDayEnd(G, ctx, events, random);
            } else {
              events.endTurn({ next: nextAliveId(G, pid) });
            }
          },
        },
        robPlayer: {
          client: false,
          move({ G, ctx, playerID, events, random }, targetId) {
            if (G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            const me = G.players[Number(pid)];
            const target = G.players[Number(targetId)];
            if (!me?.alive || !target?.alive || target.id === pid)
              return INVALID_MOVE;
            if (target.supplies.length > 0) {
              const stolen = target.supplies.pop();
              me.supplies.push(stolen);
              G.log = [
                `${me.char.name} 抢走了 ${target.char.name} 的【${stolen.name}】！`,
                ...G.log.slice(0, 14),
              ];
            } else {
              target.hp = Math.max(0, target.hp - 1);
              if (target.hp === 0) target.alive = false;
              G.log = [
                `${me.char.name} 袭击了 ${target.char.name}（无物资可抢，对方-1HP）`,
                ...G.log.slice(0, 14),
              ];
            }
            G.actionsTakenThisDay += 1;
            const aliveCount = G.players.filter((x) => x.alive).length;
            if (G.actionsTakenThisDay >= aliveCount) {
              resolveDayEnd(G, ctx, events, random);
            } else {
              events.endTurn({ next: nextAliveId(G, pid) });
            }
          },
        },
        useSupply: {
          client: false,
          noLimit: true,
          move({ G, playerID }, supplyId, targetId) {
            if (G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            const me = G.players[Number(pid)];
            const idx = me.supplies.findIndex((s) => s.id === supplyId);
            if (!me?.alive || idx < 0) return INVALID_MOVE;
            const item = me.supplies[idx];
            if (item.kind !== 'medkit' && item.kind !== 'water')
              return INVALID_MOVE;
            const target = G.players[Number(targetId ?? pid)] ?? me;
            if (!target.alive) return INVALID_MOVE;
            me.supplies.splice(idx, 1);
            target.hp = Math.min(target.char.maxHp, target.hp + 1);
            G.log = [
              `${me.char.name} 使用【${item.name}】为 ${target.char.name} 恢复 1HP`,
              ...G.log.slice(0, 14),
            ];
          },
        },
        restTurn: {
          client: false,
          move({ G, ctx, playerID, events, random }) {
            if (G.winners) return INVALID_MOVE;
            const pid = String(playerID);
            const me = G.players[Number(pid)];
            if (!me?.alive) return INVALID_MOVE;
            G.actionsTakenThisDay += 1;
            G.log = [
              `${me.char.name}(座位${Number(pid) + 1}) 本回合保持体力未行动`,
              ...G.log.slice(0, 14),
            ];
            const aliveCount = G.players.filter((x) => x.alive).length;
            if (G.actionsTakenThisDay >= aliveCount) {
              resolveDayEnd(G, ctx, events, random);
            } else {
              events.endTurn({ next: nextAliveId(G, pid) });
            }
          },
        },
        restartMatch: {
          client: false,
          noLimit: true,
          move({ G, ctx, playerID, random, events }) {
            if (!G.winners || String(playerID) !== '0') return INVALID_MOVE;
            const chars = random
              .Shuffle([...LIFEBOAT_CHARS])
              .slice(0, ctx.numPlayers);
            const supplyDeck = createSupplyDeck(random);
            const ids = G.players.map((p) => p.id);
            const loveList = random.Shuffle([...ids]);
            const hateList = random.Shuffle([...ids]);
            G.players.forEach((p, idx) => {
              p.char = chars[idx];
              p.hp = chars[idx].maxHp;
              p.alive = true;
              p.loveId = loveList[idx];
              p.hateId =
                hateList[idx] === loveList[idx]
                  ? ids[(idx + 1) % ids.length]
                  : hateList[idx];
              p.supplies = supplyDeck.splice(0, 2);
              p.finalScore = 0;
            });
            G.supplyDeck = supplyDeck;
            G.navDeck = createNavDeck(random, chars);
            G.day = 1;
            G.distance = 0;
            G.actionsTakenThisDay = 0;
            G.winners = null;
            G.log = ['新一局海浪求生开始！'];
            events.endTurn({ next: '0' });
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (!G.winners) return;
    return {
      winners: G.winners,
      reason: '成功靠岸或航海结束，按隐藏关系总分结算',
    };
  },
  playerView({ G, playerID }) {
    const id = String(playerID);
    return {
      ...G,
      supplyDeck: [],
      navDeck: [],
      players: G.players.map((p) => ({
        ...p,
        loveId: p.id === id || G.winners ? p.loveId : null,
        hateId: p.id === id || G.winners ? p.hateId : null,
        supplies: p.id === id || G.winners ? p.supplies : [],
        supplyCount: p.supplies.length,
      })),
    };
  },
};
