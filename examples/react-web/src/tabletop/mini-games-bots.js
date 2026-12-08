import { Xiangqi as XiangqiEngine } from './xiangqi-engine';
import { evaluateMeld } from './rummikub';
import { findDdzHint } from './doudizhu';
import { findGuandanHint } from './guandan';
import { evaluateNiuNiu } from './niuniu';
import { evaluateMahjongWin } from './mahjong';

function chooseGomokuMove(G, pid) {
  const board = G.board;
  const size = board.length;
  const opp = pid === '0' ? '1' : '0';
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  function scorePoint(r, c, stone) {
    let total = 0;
    for (const [dr, dc] of dirs) {
      let count = 1;
      let openEnds = 0;
      for (const sign of [-1, 1]) {
        let nr = r + dr * sign;
        let nc = c + dc * sign;
        while (
          nr >= 0 &&
          nr < size &&
          nc >= 0 &&
          nc < size &&
          board[nr][nc] === stone
        ) {
          count++;
          nr += dr * sign;
          nc += dc * sign;
        }
        if (
          nr >= 0 &&
          nr < size &&
          nc >= 0 &&
          nc < size &&
          board[nr][nc] === null
        ) {
          openEnds++;
        }
      }
      if (count >= 5) total += 100000;
      else if (count === 4 && openEnds === 2) total += 20000;
      else if (count === 4 && openEnds === 1) total += 4000;
      else if (count === 3 && openEnds === 2) total += 3000;
      else if (count === 3 && openEnds === 1) total += 400;
      else if (count === 2 && openEnds === 2) total += 200;
      else total += count * 10;
    }
    return total;
  }

  let bestScore = -1;
  let bestCell = [7, 7];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] !== null) continue;
      const atk = scorePoint(r, c, pid);
      const def = scorePoint(r, c, opp) * 0.92;
      const centerBonus = 14 - (Math.abs(r - 7) + Math.abs(c - 7));
      const score = Math.max(atk, def) + centerBonus + Math.random() * 2;
      if (score > bestScore) {
        bestScore = score;
        bestCell = [r, c];
      }
    }
  }
  return { playerID: pid, name: 'placeStone', args: bestCell };
}

function chooseXiangqiMove(G, pid) {
  const engine = new XiangqiEngine(G.fen);
  const moves = engine.moves({ verbose: true });
  if (!moves.length) return null;
  const val = { p: 100, a: 200, b: 200, n: 420, c: 450, r: 900, k: 10000 };
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    let score = m.captured ? val[m.captured] ?? 100 : 0;
    const probe = new XiangqiEngine(G.fen);
    probe.move({ from: m.from, to: m.to });
    if (probe.in_checkmate()) score += 50000;
    else if (probe.in_check()) score += 120;
    score += Math.random() * 25;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return { playerID: pid, name: 'makeMove', args: [best.from, best.to] };
}

function chooseCodenamesMove(G) {
  if (G.winnerTeam) return null;
  const bots = G.bots ?? [];
  const team = G.turnTeam;
  if (G.stage === 'clue') {
    const spyId = G.spymasters?.[team];
    if (!bots.includes(spyId)) return null;
    const targetCard = G.cards.find((c) => !c.revealed && c.role === team);
    const clueWord = targetCard ? `${targetCard.word[0]}系` : '联合';
    return { playerID: spyId, name: 'giveClue', args: [clueWord, 1] };
  }
  if (G.stage === 'guess') {
    const operative = Object.keys(G.teams ?? {}).find(
      (id) =>
        G.teams[id] === team &&
        G.spymasters?.[team] !== id &&
        bots.includes(id),
    );
    if (!operative) return null;
    const unrevealed = G.cards
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) => !c.revealed);
    const friendly = unrevealed.find(({ c }) => c.role === team);
    const pick = friendly ?? unrevealed[0];
    if (!pick) return { playerID: operative, name: 'endGuess', args: [] };
    return { playerID: operative, name: 'guessCard', args: [pick.idx] };
  }
  return null;
}

function chooseLoveLetterMove(G, pid) {
  const me = G.players[Number(pid)];
  if (!me || me.eliminated || !me.hand.length) return null;
  let cardIndex = 0;
  if (me.hand.length === 2) {
    if (me.hand[0] === 7 && (me.hand[1] === 5 || me.hand[1] === 6)) cardIndex = 0;
    else if (me.hand[1] === 7 && (me.hand[0] === 5 || me.hand[0] === 6)) cardIndex = 1;
    else cardIndex = me.hand[0] <= me.hand[1] ? 0 : 1;
  }
  const card = me.hand[cardIndex];
  const validTargets = G.players.filter((p) => {
    if (p.eliminated) return false;
    if (card === 5) return p.id === pid || !p.handmaid;
    return p.id !== pid && !p.handmaid;
  });
  const target = validTargets.find((p) => p.id !== pid) ?? validTargets[0] ?? me;
  const guess = 2 + Math.floor(Math.random() * 6);
  return {
    playerID: pid,
    name: 'playCard',
    args: [cardIndex, target.id, guess],
  };
}

function findRummikubStarterMelds(hand) {
  const melds = [];
  const used = new Set();

  // 1. 找同花顺子 (至少3张连续)
  for (const color of ['red', 'blue', 'black', 'orange']) {
    const tiles = hand
      .filter((t) => !t.joker && t.color === color && !used.has(t.id))
      .sort((a, b) => a.num - b.num);
    let run = [];
    for (const t of tiles) {
      if (!run.length) {
        run = [t];
      } else if (t.num === run[run.length - 1].num + 1) {
        run.push(t);
      } else if (t.num !== run[run.length - 1].num) {
        if (run.length >= 3) {
          melds.push(run);
          run.forEach((x) => used.add(x.id));
        }
        run = [t];
      }
    }
    if (run.length >= 3) {
      melds.push(run);
      run.forEach((x) => used.add(x.id));
    }
  }

  // 2. 找同数字群组 (至少3张不同色)
  for (let num = 1; num <= 13; num++) {
    const group = [];
    const seenColor = new Set();
    for (const t of hand) {
      if (!t.joker && t.num === num && !used.has(t.id) && !seenColor.has(t.color)) {
        seenColor.add(t.color);
        group.push(t);
      }
    }
    if (group.length >= 3) {
      melds.push(group);
      group.forEach((x) => used.add(x.id));
    }
  }
  return { melds, used };
}

function chooseRummikubMove(G, pid) {
  const me = G.players[Number(pid)];
  if (!me || !me.hand.length) return null;
  const { melds, used } = findRummikubStarterMelds(me.hand);
  const totalScore = melds.reduce((s, g) => s + (evaluateMeld(g) ?? 0), 0);
  if (melds.length > 0 && (me.brokenIce || totalScore >= 30)) {
    const nextTable = [...G.table, ...melds];
    const nextHandIds = me.hand.filter((t) => !used.has(t.id)).map((t) => t.id);
    return { playerID: pid, name: 'commitPlay', args: [nextTable, nextHandIds] };
  }
  return { playerID: pid, name: 'drawTile', args: [] };
}

function chooseImTheBossMove(G) {
  const bots = G.bots ?? [];
  if (G.proposal) {
    for (const pid of Object.keys(G.proposal.sharesMap)) {
      if (bots.includes(pid) && !G.proposal.acceptedBy.includes(pid)) {
        return { playerID: pid, name: 'respondProposal', args: [true] };
      }
    }
    return null;
  }
  if (bots.includes(G.bossId)) {
    const deal = G.deals?.[G.currentDealIdx];
    if (!deal) return null;
    const sharesMap = {};
    const n = G.players.length;
    for (let i = 0; i < deal.shares; i++) {
      const targetId = String((Number(G.bossId) + i) % n);
      sharesMap[targetId] = (sharesMap[targetId] ?? 0) + 1;
    }
    return { playerID: G.bossId, name: 'proposeDeal', args: [sharesMap] };
  }
  return null;
}

function chooseLifeboatMove(G, pid) {
  const me = G.players[Number(pid)];
  if (!me || !me.alive) return null;
  if (me.hp <= 2) {
    const med = me.supplies.find((s) => s.kind === 'medkit' || s.kind === 'water');
    if (med) {
      return { playerID: pid, name: 'useSupply', args: [med.id, pid] };
    }
  }
  return { playerID: pid, name: 'rowBoat', args: [] };
}

function chooseDoudizhuMove(G, pid) {
  const me = G.players[Number(pid)];
  if (!me) return null;
  if (G.stage === 'bid') {
    const highCards = me.hand.filter((c) => c.rank >= 15).length;
    let bid = 0;
    if (highCards >= 3 && G.highestBid < 3) bid = 3;
    else if (highCards >= 2 && G.highestBid < 2) bid = 2;
    else if (highCards >= 1 && G.highestBid < 1) bid = 1;
    return { playerID: pid, name: 'bidScore', args: [bid] };
  }
  if (G.stage === 'double') {
    if (me.doubleChoice == null) {
      return { playerID: pid, name: 'chooseDouble', args: [1] };
    }
    return null;
  }
  const activePrev = G.lastPlayer === pid ? null : G.lastPlay;
  const hint = findDdzHint(me.hand, activePrev);
  if (hint) {
    return { playerID: pid, name: 'playCards', args: [hint] };
  }
  return { playerID: pid, name: 'passTurn', args: [] };
}

function chooseGuandanMove(G, pid) {
  if (G.roundWinners) return null;
  const me = G.players[Number(pid)];
  if (!me || !me.hand.length) return null;
  if (G.stage === 'double') {
    if (me.doubleChoice == null) {
      return { playerID: pid, name: 'chooseDouble', args: [1] };
    }
    return null;
  }
  const activePrev = G.lastPlayer === pid ? null : G.lastPlay;
  const hint = findGuandanHint(me.hand, activePrev, G.levelRank);
  if (hint) {
    return { playerID: pid, name: 'playCards', args: [hint] };
  }
  return { playerID: pid, name: 'passTurn', args: [] };
}

function chooseNiuNiuMove(G) {
  const bots = G.bots ?? [];
  if (G.stage === 'rob') {
    for (const pid of bots) {
      const p = G.players[Number(pid)];
      if (p && p.robMult == null) {
        const maxRob = G.rules?.maxRob ?? 3;
        const isBlind = (G.rules?.dealMode ?? 'four') === 'five_blind';
        const high = p.hand.slice(0, 4).filter((c) => c.rank >= 10).length;
        const rawMult = isBlind ? (Math.random() < 0.45 ? 1 : 0) : high >= 3 ? 2 : high >= 2 ? 1 : 0;
        const mult = Math.min(maxRob, rawMult);
        return { playerID: pid, name: 'chooseRob', args: [mult] };
      }
    }
  } else if (G.stage === 'bet') {
    for (const pid of bots) {
      if (pid === G.banker) continue;
      const p = G.players[Number(pid)];
      if (p && p.betMult == null) {
        const high = p.hand.slice(0, 4).filter((c) => c.rank >= 10).length;
        return { playerID: pid, name: 'chooseBet', args: [high >= 2 ? 2 : 1] };
      }
    }
  } else if (G.stage === 'show') {
    for (const pid of bots) {
      const p = G.players[Number(pid)];
      if (p && !p.shown) {
        return { playerID: pid, name: 'showCards', args: [] };
      }
    }
  }
  return null;
}

function chooseMahjongMove(G, ctx) {
  const bots = G.bots ?? [];
  if (G.draw || G.winners) return null;
  if (G.stage === 'claim') {
    for (const pid of bots) {
      const opts = G.claimOptions?.[pid];
      if (!opts || opts.length === 0) continue;
      if (opts.includes('hu')) return { playerID: pid, name: 'respondClaim', args: ['hu'] };
      if (opts.includes('gang')) return { playerID: pid, name: 'respondClaim', args: ['gang'] };
      if (opts.includes('peng')) return { playerID: pid, name: 'respondClaim', args: ['peng'] };
      return { playerID: pid, name: 'respondClaim', args: ['pass'] };
    }
    return null;
  }
  const pid = String(ctx.currentPlayer);
  if (!bots.includes(pid)) return null;
  const p = G.players[Number(pid)];
  if (!p || !p.hand.length) return null;
  if (evaluateMahjongWin(p.hand, null, p.melds, true)) {
    return { playerID: pid, name: 'declareSelfWin', args: [] };
  }
  // 优先打出孤张字牌或边张
  const counts = new Map();
  for (const t of p.hand) counts.set(t.code, (counts.get(t.code) ?? 0) + 1);
  const isolated =
    p.hand.find((t) => t.suit === 'z' && counts.get(t.code) === 1) ??
    p.hand.find((t) => counts.get(t.code) === 1) ??
    p.hand[p.hand.length - 1];
  return { playerID: pid, name: 'discardTile', args: [isolated.id] };
}

export function chooseMiniGameBotMove(gameName, state) {
  const { G, ctx } = state;
  const bots = G.bots ?? [];
  if (!bots.length || ctx.gameover) return null;

  if (gameName === 'codenames') return chooseCodenamesMove(G);
  if (gameName === 'im-the-boss') return chooseImTheBossMove(G);
  if (gameName === 'niuniu') return chooseNiuNiuMove(G);
  if (gameName === 'mahjong') return chooseMahjongMove(G, ctx);

  const pid = String(ctx.currentPlayer);
  if (!bots.includes(pid)) return null;

  if (gameName === 'gomoku') return chooseGomokuMove(G, pid);
  if (gameName === 'xiangqi') return chooseXiangqiMove(G, pid);
  if (gameName === 'love-letter') return chooseLoveLetterMove(G, pid);
  if (gameName === 'rummikub') return chooseRummikubMove(G, pid);
  if (gameName === 'lifeboat') return chooseLifeboatMove(G, pid);
  if (gameName === 'doudizhu') return chooseDoudizhuMove(G, pid);
  if (gameName === 'guandan') return chooseGuandanMove(G, pid);
  return null;
}
