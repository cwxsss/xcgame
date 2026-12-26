// 压不住时仅行动人接收真实时限，其他视角从同一时刻按 30 秒倒数。
export const NO_REPLY_SECONDS = 10;
export const PUBLIC_REPLY_SECONDS = 30;
export const publicReplyDeadline = (deadline) =>
  deadline + (PUBLIC_REPLY_SECONDS - NO_REPLY_SECONDS) * 1000;

/**
 * Shared series bookkeeping for the card tables.
 *
 * The individual games keep their own hand state.  This module deliberately
 * stores only room-level, non-secret data so it can be included in a public
 * player view without leaking a deck or an opponent's cards.
 */

export const SERIES_TARGETS = [1, 5, 10, 0];
export const STEP_SECONDS = [60, 15, 30, 90, 0];

export function normalizeSeriesTarget(value) {
  const target = Number(value);
  return SERIES_TARGETS.includes(target) ? target : 1;
}

export function createSeriesState(numPlayers, target = 1) {
  const count = Math.max(0, Number(numPlayers) || 0);
  return {
    target: normalizeSeriesTarget(target),
    round: 1,
    history: [],
    totals: Array(count).fill(0),
    wins: Array(count).fill(0),
  };
}

export function ensureSeries(G, numPlayers) {
  if (!G.series || !Array.isArray(G.series.totals)) {
    G.series = createSeriesState(
      numPlayers ?? G.players?.length ?? G.hands?.length ?? 0,
      G.settings?.seriesTarget,
    );
  }
  const count = Number(numPlayers ?? G.players?.length ?? G.hands?.length ?? 0);
  if (G.series.totals.length !== count) {
    G.series.totals = Array.from({ length: count }, (_, i) =>
      Number(G.series.totals[i] ?? 0),
    );
    G.series.wins = Array.from({ length: count }, (_, i) =>
      Number(G.series.wins?.[i] ?? 0),
    );
  }
  G.settings = {
    ...(G.settings ?? {}),
    seriesTarget: normalizeSeriesTarget(
      G.settings?.seriesTarget ?? G.series.target,
    ),
  };
  G.series.target = G.settings.seriesTarget;
  return G.series;
}

function scoreOf(player, index, result) {
  if (Number.isFinite(player?.score)) return Number(player.score);
  // Poker keeps chips instead of a separate score. Every hand starts with 1000.
  if (Number.isFinite(player?.chips)) return Number(player.chips) - 1000;
  // Color cards exposes the winning hand's points. Keep the losing side
  // neutral when the engine does not expose an authoritative per-player delta.
  if (Number.isFinite(result?.points))
    return result.winners?.includes(String(index)) ? Number(result.points) : 0;
  return 0;
}

export function recordSeriesRound(G, result, players = []) {
  const series = ensureSeries(G, players.length || G.players?.length);
  if (series.recordedRound === series.round) return series;
  const round = series.round;
  const scores = players.map((player, i) => scoreOf(player, i, result));
  scores.forEach((score, i) => {
    series.totals[i] = Number(series.totals[i] ?? 0) + score;
  });
  const winners = (result?.winners ?? []).map(String);
  winners.forEach((id) => {
    const index = Number(id);
    if (Number.isInteger(index) && index >= 0)
      series.wins[index] = Number(series.wins[index] ?? 0) + 1;
  });
  series.history.push({
    round,
    winners,
    reason: result?.reason ?? '',
    scores,
    totals: [...series.totals],
  });

  series.recordedRound = round;
  series.finished = series.target > 0 && series.round >= series.target;

  return series;
}

export function seriesRanking(series, names = []) {
  if (!series) return [];
  return series.totals
    .map((score, id) => ({
      id: String(id),
      name: names[id] ?? `${id + 1}号玩家`,
      score: Number(score ?? 0),
      wins: Number(series.wins?.[id] ?? 0),
    }))
    .sort((a, b) => b.score - a.score || b.wins - a.wins || +a.id - +b.id)
    .map((item, index) => ({ ...item, rank: index + 1 }));
}

export function finishSeries(G) {
  G.series.finished = true;
  if (G.series.round === 1 && G.series.target === 1) {
    G.finalResult = G.handResult;
    return;
  }
  const sorted = seriesRanking(G.series);
  const best = sorted[0];
  G.finalResult = {
    winners: sorted
      .filter((p) => p.score === best.score && p.wins === best.wins)
      .map((p) => p.id),
    reason: '总冠军 · ' + best.score + ' 分 · ' + best.wins + ' 胜',
  };
}
