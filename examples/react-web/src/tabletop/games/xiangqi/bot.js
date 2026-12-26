import { Xiangqi as XiangqiEngine } from './xiangqi-engine';

export function chooseXiangqiMove(G, pid) {
  const engine = new XiangqiEngine(G.fen);
  const moves = engine.moves({ verbose: true });
  if (!moves.length) return null;
  if (G.difficulty === 'easy') {
    const m = moves[Math.floor(Math.random() * moves.length)];
    return { playerID: pid, name: 'makeMove', args: [m.from, m.to] };
  }
  const val = { p: 100, a: 200, b: 200, n: 420, c: 450, r: 900, k: 10000 };
  let best = moves[0];
  let bestScore = -Infinity;
  for (const m of moves) {
    let score = m.captured ? (val[m.captured] ?? 100) : 0;
    const probe = new XiangqiEngine(G.fen);
    probe.move({ from: m.from, to: m.to });
    if (probe.in_checkmate()) score += 50000;
    else if (probe.in_check()) score += 120;
    if (G.difficulty === 'hard' && score < 50000) {
      // 检查对手下一手可吃掉的最大子力，减少只贪吃子的走法。
      let risk = 0;
      for (const reply of probe.moves({ verbose: true })) {
        if (reply.captured) risk = Math.max(risk, val[reply.captured] ?? 100);
      }
      score -= risk * 0.9;
    }
    score += Math.random() * 25;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return { playerID: pid, name: 'makeMove', args: [best.from, best.to] };
}
