import { ActivePlayers, INVALID_MOVE, TurnOrder } from 'boardgame.io/core';
import { buildLobbyMoves } from '../../shared/lobby-moves';
import { actionClockView, updateClocks } from '../../shared/action-clock';

const SUIT_META = [
  { suit: 'm', name: '万', order: 0 },
  { suit: 's', name: '条', order: 1 },
  { suit: 'p', name: '筒', order: 2 },
];
const CN_NUMS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const HONOR_NAMES = ['', '东', '南', '西', '北', '中', '发', '白'];

function createMahjongWall(random, withHonors = true) {
  const tiles = [];
  let id = 1;
  for (let copy = 0; copy < 4; copy++) {
    for (const s of SUIT_META) {
      for (let rank = 1; rank <= 9; rank++) {
        tiles.push({
          id: id++,
          code: `${s.suit}${rank}`,
          suit: s.suit,
          rank,
          label: `${CN_NUMS[rank]}${s.name}`,
          shortLabel: `${rank}${s.name}`,
          sortKey: s.order * 20 + rank,
        });
      }
    }
    if (withHonors) {
      for (let h = 1; h <= 7; h++) {
        tiles.push({
          id: id++,
          code: `z${h}`,
          suit: 'z',
          rank: h,
          label: HONOR_NAMES[h],
          shortLabel: HONOR_NAMES[h],
          sortKey: 60 + h,
        });
      }
    }
  }
  return random.Shuffle(tiles);
}

export function sortMahjongHand(hand) {
  return [...hand].sort((a, b) => a.sortKey - b.sortKey || a.id - b.id);
}

/** 递归校验余牌是否全可拆为面子（刻子/顺子） */
function canFormMelds(counts) {
  let first = null;
  for (const [code, cnt] of counts.entries()) {
    if (cnt > 0) {
      first = code;
      break;
    }
  }
  if (!first) return true;
  const cnt = counts.get(first);
  if (cnt >= 3) {
    counts.set(first, cnt - 3);
    if (canFormMelds(counts)) {
      counts.set(first, cnt);
      return true;
    }
    counts.set(first, cnt);
  }
  const suit = first[0];
  const rank = Number(first.slice(1));
  if (suit !== 'z' && rank <= 7) {
    const c2 = `${suit}${rank + 1}`;
    const c3 = `${suit}${rank + 2}`;
    if ((counts.get(c2) ?? 0) > 0 && (counts.get(c3) ?? 0) > 0) {
      counts.set(first, cnt - 1);
      counts.set(c2, counts.get(c2) - 1);
      counts.set(c3, counts.get(c3) - 1);
      if (canFormMelds(counts)) {
        counts.set(first, cnt);
        counts.set(c2, counts.get(c2) + 1);
        counts.set(c3, counts.get(c3) + 1);
        return true;
      }
      counts.set(first, cnt);
      counts.set(c2, counts.get(c2) + 1);
      counts.set(c3, counts.get(c3) + 1);
    }
  }
  return false;
}

/**
 * 判断手牌 + 可选附加牌是否满足胡牌，返回 { fan, labels } 或 null
 */
export function evaluateMahjongWin(
  hand,
  extraTile = null,
  melds = [],
  isSelfDraw = false,
) {
  const allHand = extraTile ? [...hand, extraTile] : [...hand];
  if (allHand.length % 3 !== 2) return null;

  const counts = new Map();
  for (const t of allHand) {
    counts.set(t.code, (counts.get(t.code) ?? 0) + 1);
  }

  let isWin = false;
  let winType = '平胡';
  let fan = 1;

  // 1. 十三幺
  if (melds.length === 0 && allHand.length === 14) {
    const terminals = [
      'm1',
      'm9',
      's1',
      's9',
      'p1',
      'p9',
      'z1',
      'z2',
      'z3',
      'z4',
      'z5',
      'z6',
      'z7',
    ];
    if (terminals.every((c) => (counts.get(c) ?? 0) >= 1)) {
      return { fan: 13, labels: ['十三幺', ...(isSelfDraw ? ['自摸'] : [])] };
    }
  }

  // 2. 七小对
  if (melds.length === 0 && allHand.length === 14) {
    const allPairs = [...counts.values()].every((c) => c === 2 || c === 4);
    if (allPairs) {
      isWin = true;
      winType = '七小对';
      fan = 4;
    }
  }

  // 3. 标准 3n + 2
  if (!isWin) {
    for (const [code, cnt] of counts.entries()) {
      if (cnt >= 2) {
        counts.set(code, cnt - 2);
        if (canFormMelds(counts)) {
          isWin = true;
          break;
        }
        counts.set(code, cnt);
      }
    }
  }

  if (!isWin) return null;

  const allTiles = [...allHand, ...melds.flatMap((m) => m.tiles)];
  const suits = new Set(
    allTiles.filter((t) => t.suit !== 'z').map((t) => t.suit),
  );
  const hasHonor = allTiles.some((t) => t.suit === 'z');
  const labels = [winType];

  if (suits.size === 1 && !hasHonor) {
    fan += 4;
    labels.push('清一色');
  } else if (suits.size <= 1 && hasHonor) {
    fan += 2;
    labels.push('混一色');
  }

  // 碰碰胡（无顺子）
  if (winType === '平胡') {
    const meldsNoChi = melds.every((m) => m.kind !== 'chi');
    const handAllTriples = [...counts.values()].every(
      (c) => c === 0 || c === 2 || c === 3,
    );
    if (meldsNoChi && handAllTriples) {
      fan += 2;
      labels[0] = '碰碰胡';
    }
  }

  if (isSelfDraw) {
    fan += 1;
    labels.push('自摸');
  }
  return { fan, labels };
}

/** 计算听哪些牌（手牌为 3n+1 张时返回可胡牌 code[]） */
export function getWaitingTiles(hand, melds = [], withHonors = true) {
  if (hand.length % 3 !== 1) return [];
  const allCodes = [];
  for (const s of SUIT_META) {
    for (let r = 1; r <= 9; r++) {
      allCodes.push({
        code: `${s.suit}${r}`,
        suit: s.suit,
        rank: r,
        label: `${CN_NUMS[r]}${s.name}`,
        shortLabel: `${r}${s.name}`,
      });
    }
  }
  if (withHonors) {
    for (let h = 1; h <= 7; h++) {
      allCodes.push({
        code: `z${h}`,
        suit: 'z',
        rank: h,
        label: HONOR_NAMES[h],
        shortLabel: HONOR_NAMES[h],
      });
    }
  }
  const waiting = [];
  for (const cand of allCodes) {
    if (evaluateMahjongWin(hand, cand, melds, false)) {
      waiting.push(cand);
    }
  }
  return waiting;
}

/** 根据打出的牌计算其他玩家的响应选项 */
function buildClaimOptions(G, discardPlayerId, tile) {
  const allowChi = G.rules?.allowChi ?? true;
  const allowDianpao = G.rules?.allowDianpao ?? true;
  const options = {};
  const fromIdx = Number(discardPlayerId);
  for (let offset = 1; offset <= 3; offset++) {
    const pid = String((fromIdx + offset) % 4);
    const p = G.players[Number(pid)];
    const acts = [];
    if (allowDianpao && evaluateMahjongWin(p.hand, tile, p.melds, false)) {
      acts.push('hu');
    }
    const sameCount = p.hand.filter((t) => t.code === tile.code).length;
    if (sameCount >= 3) acts.push('gang');
    if (sameCount >= 2) acts.push('peng');

    // 下家可吃
    if (allowChi && offset === 1 && tile.suit !== 'z') {
      const r = tile.rank;
      const has = (rk) =>
        p.hand.some((t) => t.suit === tile.suit && t.rank === rk);
      if (
        (has(r - 2) && has(r - 1)) ||
        (has(r - 1) && has(r + 1)) ||
        (has(r + 1) && has(r + 2))
      ) {
        acts.push('chi');
      }
    }
    if (acts.length > 0) {
      options[pid] = acts;
    }
  }
  return options;
}

function drawTileForSeat(G, pid, events) {
  if (G.wall.length === 0) {
    G.winners = [];
    G.draw = true;
    G.lastSoundKind = 'draw_end';
    G.lastAction = '牌山已空，本局流局荒庄';
    return;
  }
  const drawn = G.wall.pop();
  const p = G.players[Number(pid)];
  p.hand = sortMahjongHand([...p.hand, drawn]);
  p.lastDrawnId = drawn.id;
  G.stage = 'play';
  G.pendingDiscard = null;
  G.claimOptions = {};
  G.actionSeq = (G.actionSeq ?? 0) + 1;
  G.lastSoundKind = 'draw';
  G.lastAction = `轮到 座位${Number(pid) + 1} 摸牌出牌`;
  events.endTurn({ next: pid });
}

function dealMahjongRound(G, random) {
  const withHonors = G.rules?.withHonors ?? true;
  const wall = createMahjongWall(random, withHonors);
  for (let i = 0; i < 4; i++) {
    G.players[i].hand = sortMahjongHand(wall.splice(0, i === 0 ? 14 : 13));
    G.players[i].melds = [];
    G.players[i].discards = [];
    G.players[i].lastDrawnId =
      i === 0 ? G.players[0].hand[G.players[0].hand.length - 1]?.id : null;
  }
  G.wall = wall;
  G.stage = 'play';
  G.pendingDiscard = null;
  G.lastDiscardTile = null;
  G.discardSeq = 0;
  G.claimOptions = {};
  G.winners = null;
  G.draw = false;
  G.winInfo = null;
  G.actionSeq = (G.actionSeq ?? 0) + 1;
  G.lastSoundKind = 'deal';
  G.lastAction = '发牌完成，由庄家（1号位）率先出牌';
}

function updateMahjongClocks({ G, ctx }) {
  const finished = Boolean(G.winners) || Boolean(G.draw);
  const unlimited = (G.actionSeconds ?? 30) === 0;
  let seats = [];
  if (!finished && !unlimited) {
    if (G.stage === 'claim') {
      seats = Object.keys(G.claimOptions ?? {}).filter(
        (id) => !G.bots?.includes(id),
      );
    } else if (
      ctx.currentPlayer != null &&
      !G.bots?.includes(String(ctx.currentPlayer))
    ) {
      seats = [String(ctx.currentPlayer)];
    }
  }
  return updateClocks(G, {
    label:
      finished || unlimited ? null : G.stage === 'claim' ? '吃碰杠胡' : '出牌',
    seats,
    key: [ctx.turn, G.stage, finished, seats.join(',')].join(':'),
  });
}

export const Mahjong = {
  name: 'mahjong',
  minPlayers: 4,
  maxPlayers: 4,
  disableUndo: true,
  setup() {
    return {
      started: false,
      ready: [false, false, false, false],
      actionSeconds: 30,
      rules: {
        allowChi: true,
        allowDianpao: true,
        withHonors: true,
        baseScore: 1,
      },
      wall: [],
      stage: 'play', // 'play' | 'claim'
      pendingDiscard: null, // { playerID, tile }
      lastDiscardTile: null,
      discardSeq: 0,
      claimOptions: {}, // { [pid]: ['hu','gang','peng','chi'] }
      players: Array.from({ length: 4 }, (_, i) => ({
        id: String(i),
        hand: [],
        melds: [],
        discards: [],
        score: 0,
        lastDrawnId: null,
      })),
      winners: null,
      draw: false,
      winInfo: null,
      actionSeq: 0,
      lastSoundKind: null,
      lastAction: '',
    };
  },
  phases: {
    lobby: {
      start: true,
      next: 'play',
      turn: { activePlayers: ActivePlayers.ALL },
      moves: {
        ...buildLobbyMoves(),
        setStepSeconds: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, sec) {
            if (String(playerID) !== '0' || G.started) return INVALID_MOVE;
            if (![0, 20, 30, 60].includes(sec)) return INVALID_MOVE;
            G.actionSeconds = sec;
          },
        },
        setRules: {
          client: false,
          noLimit: true,
          ignoreStaleStateID: true,
          move({ G, playerID }, patch) {
            if (
              String(playerID) !== '0' ||
              G.started ||
              !patch ||
              typeof patch !== 'object'
            ) {
              return INVALID_MOVE;
            }
            const next = {
              allowChi: G.rules?.allowChi ?? true,
              allowDianpao: G.rules?.allowDianpao ?? true,
              withHonors: G.rules?.withHonors ?? true,
              baseScore: G.rules?.baseScore ?? 1,
            };
            if (typeof patch.allowChi === 'boolean')
              next.allowChi = patch.allowChi;
            if (typeof patch.allowDianpao === 'boolean')
              next.allowDianpao = patch.allowDianpao;
            if (typeof patch.withHonors === 'boolean')
              next.withHonors = patch.withHonors;
            if ([1, 2, 5].includes(patch.baseScore))
              next.baseScore = patch.baseScore;
            G.rules = next;
          },
        },
        startGame: {
          client: false,
          move({ G, playerID, random, events }) {
            if (String(playerID) !== '0' || !G.ready.every(Boolean))
              return INVALID_MOVE;
            dealMahjongRound(G, random);
            G.started = true;
            events.endPhase();
          },
        },
      },
    },
    play: {
      turn: {
        activePlayers: ActivePlayers.ALL,
        order: TurnOrder.RESET,
        onBegin: updateMahjongClocks,
        onMove: updateMahjongClocks,
      },
      moves: {
        discardTile: {
          client: false,
          move({ G, ctx, playerID, events }, tileId) {
            if (G.winners || G.draw || G.stage !== 'play') return INVALID_MOVE;
            const pid = String(playerID);
            if (String(ctx.currentPlayer) !== pid) return INVALID_MOVE;
            const p = G.players[Number(pid)];
            const tile = p.hand.find((t) => t.id === tileId);
            if (!tile) return INVALID_MOVE;

            p.hand = sortMahjongHand(p.hand.filter((t) => t.id !== tileId));
            p.lastDrawnId = null;
            p.discards.push(tile);
            G.pendingDiscard = { playerID: pid, tile };
            G.lastDiscardTile = tile;
            G.discardSeq = (G.discardSeq ?? 0) + 1;
            const claims = buildClaimOptions(G, pid, tile);
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastSoundKind = 'discard';

            if (Object.keys(claims).length > 0) {
              G.stage = 'claim';
              G.claimOptions = claims;
              G.lastAction = `座位${Number(pid) + 1} 打出【${tile.label}】，等待响应…`;
            } else {
              G.lastAction = `座位${Number(pid) + 1} 打出【${tile.label}】`;
              const nextPid = String((Number(pid) + 1) % 4);
              drawTileForSeat(G, nextPid, events);
            }
          },
        },
        declareSelfWin: {
          client: false,
          move({ G, ctx, playerID }) {
            if (G.winners || G.draw || G.stage !== 'play') return INVALID_MOVE;
            const pid = String(playerID);
            if (String(ctx.currentPlayer) !== pid) return INVALID_MOVE;
            const p = G.players[Number(pid)];
            const res = evaluateMahjongWin(p.hand, null, p.melds, true);
            if (!res) return INVALID_MOVE;
            const baseScore = G.rules?.baseScore ?? 1;
            const gain = res.fan * 10 * baseScore;
            for (const other of G.players) {
              if (other.id === pid) other.score += gain * 3;
              else other.score -= gain;
            }
            G.winners = [pid];
            G.winInfo = { winner: pid, from: pid, selfDraw: true, ...res };
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastSoundKind = 'hu';
            G.lastAction = `座位${Number(pid) + 1} 自摸胡牌！（${res.labels.join(' · ')} ${res.fan}番）`;
          },
        },
        declareSelfGang: {
          client: false,
          move({ G, ctx, playerID, events }, code) {
            if (G.winners || G.draw || G.stage !== 'play') return INVALID_MOVE;
            const pid = String(playerID);
            if (String(ctx.currentPlayer) !== pid) return INVALID_MOVE;
            const p = G.players[Number(pid)];
            const inHand = p.hand.filter((t) => t.code === code);
            const pengMeld = p.melds.find(
              (m) => m.kind === 'peng' && m.tiles[0].code === code,
            );

            if (inHand.length === 4) {
              p.hand = sortMahjongHand(p.hand.filter((t) => t.code !== code));
              p.melds.push({ kind: 'agang', tiles: inHand });
            } else if (pengMeld && inHand.length >= 1) {
              const addTile = inHand[0];
              p.hand = sortMahjongHand(
                p.hand.filter((t) => t.id !== addTile.id),
              );
              pengMeld.kind = 'bgang';
              pengMeld.tiles.push(addTile);
            } else {
              return INVALID_MOVE;
            }
            G.actionSeq = (G.actionSeq ?? 0) + 1;
            G.lastSoundKind = 'gang';
            G.lastAction = `座位${Number(pid) + 1} 杠牌！`;
            drawTileForSeat(G, pid, events);
          },
        },
        respondClaim: {
          client: false,
          noLimit: true,
          move({ G, playerID, events }, action, extraCode) {
            if (G.winners || G.draw || G.stage !== 'claim') return INVALID_MOVE;
            const pid = String(playerID);
            const allowed = G.claimOptions?.[pid];
            if (!allowed) return INVALID_MOVE;

            if (action === 'pass') {
              const nextClaims = { ...G.claimOptions };
              delete nextClaims[pid];
              G.claimOptions = nextClaims;
              if (Object.keys(nextClaims).length === 0) {
                const nextPid = String(
                  (Number(G.pendingDiscard.playerID) + 1) % 4,
                );
                drawTileForSeat(G, nextPid, events);
              }
              return;
            }

            if (!allowed.includes(action)) return INVALID_MOVE;
            const { playerID: fromPid, tile } = G.pendingDiscard;
            const p = G.players[Number(pid)];
            const fromP = G.players[Number(fromPid)];

            if (action === 'hu') {
              const res = evaluateMahjongWin(p.hand, tile, p.melds, false);
              if (!res) return INVALID_MOVE;
              p.hand = sortMahjongHand([...p.hand, tile]);
              fromP.discards.pop();
              const baseScore = G.rules?.baseScore ?? 1;
              const pts = res.fan * 15 * baseScore;
              p.score += pts;
              fromP.score -= pts;
              G.winners = [pid];
              G.winInfo = {
                winner: pid,
                from: fromPid,
                selfDraw: false,
                ...res,
              };
              G.stage = 'play';
              G.claimOptions = {};
              G.actionSeq = (G.actionSeq ?? 0) + 1;
              G.lastSoundKind = 'hu';
              G.lastAction = `座位${Number(pid) + 1} 荣胡！（${res.labels.join(' · ')} ${res.fan}番）`;
              return;
            }

            if (action === 'gang') {
              const same = p.hand
                .filter((t) => t.code === tile.code)
                .slice(0, 3);
              if (same.length < 3) return INVALID_MOVE;
              const used = new Set(same.map((t) => t.id));
              p.hand = sortMahjongHand(p.hand.filter((t) => !used.has(t.id)));
              fromP.discards.pop();
              p.melds.push({
                kind: 'mgang',
                from: fromPid,
                tiles: [...same, tile],
              });
              G.actionSeq = (G.actionSeq ?? 0) + 1;
              G.lastSoundKind = 'gang';
              G.lastAction = `座位${Number(pid) + 1} 明杠【${tile.label}】`;
              drawTileForSeat(G, pid, events);
              return;
            }

            if (action === 'peng') {
              const same = p.hand
                .filter((t) => t.code === tile.code)
                .slice(0, 2);
              if (same.length < 2) return INVALID_MOVE;
              const used = new Set(same.map((t) => t.id));
              p.hand = sortMahjongHand(p.hand.filter((t) => !used.has(t.id)));
              fromP.discards.pop();
              p.melds.push({
                kind: 'peng',
                from: fromPid,
                tiles: [...same, tile],
              });
              G.stage = 'play';
              G.pendingDiscard = null;
              G.claimOptions = {};
              G.actionSeq = (G.actionSeq ?? 0) + 1;
              G.lastSoundKind = 'peng';
              G.lastAction = `座位${Number(pid) + 1} 碰【${tile.label}】`;
              events.endTurn({ next: pid });
              return;
            }

            if (action === 'chi') {
              if (tile.suit === 'z') return INVALID_MOVE;
              const r = tile.rank;
              const combos = [
                [r - 2, r - 1],
                [r - 1, r + 1],
                [r + 1, r + 2],
              ];
              let pickedPair = null;
              for (const [r1, r2] of combos) {
                const t1 = p.hand.find(
                  (t) => t.suit === tile.suit && t.rank === r1,
                );
                const t2 = p.hand.find(
                  (t) => t.suit === tile.suit && t.rank === r2,
                );
                if (t1 && t2) {
                  pickedPair = [t1, t2];
                  if (!extraCode || extraCode === `${r1},${r2}`) break;
                }
              }
              if (!pickedPair) return INVALID_MOVE;
              const used = new Set(pickedPair.map((t) => t.id));
              p.hand = sortMahjongHand(p.hand.filter((t) => !used.has(t.id)));
              fromP.discards.pop();
              p.melds.push({
                kind: 'chi',
                from: fromPid,
                tiles: sortMahjongHand([...pickedPair, tile]),
              });
              G.stage = 'play';
              G.pendingDiscard = null;
              G.claimOptions = {};
              G.actionSeq = (G.actionSeq ?? 0) + 1;
              G.lastSoundKind = 'chi';
              G.lastAction = `座位${Number(pid) + 1} 吃【${tile.label}】`;
              events.endTurn({ next: pid });
            }
          },
        },
      },
    },
  },
  endIf({ G }) {
    if (G.draw) {
      return { winners: [], draw: true, reason: '牌山摸完，本局荒庄' };
    }
    if (G.winners) {
      return {
        winners: G.winners,
        reason: G.winInfo?.labels?.join(' · ') ?? '胡牌获胜',
      };
    }
  },
  playerView({ G, playerID }) {
    const id = String(playerID);
    const {
      wall: _wall,
      actionClocks: _actionClocks,
      resetActionClocks: _resetActionClocks,
      ...publicState
    } = G;
    return {
      ...publicState,
      wallCount: G.wall?.length ?? 0,
      players: G.players.map((p) => ({
        ...p,
        hand: p.id === id || G.winners || G.draw ? p.hand : [],
        handCount: p.hand.length,
      })),
      ...(G.winners || G.draw
        ? { actionClock: null }
        : actionClockView(G, playerID)),
    };
  },
};
