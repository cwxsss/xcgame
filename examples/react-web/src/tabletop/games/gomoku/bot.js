export function chooseGomokuMove(G, pid) {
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
    let threats = 0;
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
      if ((count >= 4 && openEnds) || (count === 3 && openEnds === 2))
        threats++;
      if (count >= 5) total += 100000;
      else if (count === 4 && openEnds === 2) total += 20000;
      else if (count === 4 && openEnds === 1) total += 4000;
      else if (count === 3 && openEnds === 2) total += 3000;
      else if (count === 3 && openEnds === 1) total += 400;
      else if (count === 2 && openEnds === 2) total += 200;
      else total += count * 10;
    }
    if (G.difficulty === 'hard' && threats >= 2) total += 15000;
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
      const score =
        G.difficulty === 'easy'
          ? atk + centerBonus + Math.random() * 90
          : Math.max(atk, def) + centerBonus + Math.random() * 2;
      if (score > bestScore) {
        bestScore = score;
        bestCell = [r, c];
      }
    }
  }
  return { playerID: pid, name: 'placeStone', args: bestCell };
}
