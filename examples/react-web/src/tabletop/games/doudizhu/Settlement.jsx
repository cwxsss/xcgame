import React, { useState } from 'react';
import { roundPoints } from './doudizhu';
import { seriesRanking } from '../../shared/card-series';
import './styles/settlement.css';

const signed = (n) => (n > 0 ? '+' + n : String(n));

export default function Settlement({
  G,
  myId,
  displayName,
  renderRemainingHand,
  onRematch,
  onFinishSeries,
  busy,
  error,
}) {
  const [open, setOpen] = useState(true);
  const isPaodekuai = Boolean(G.isPaodekuai);
  const handResult = G.roundResults?.at(-1);
  const isSeriesRound = G.handResult && !G.finalResult;
  const multi = G.series && G.series.target !== 1;
  const final = multi && Boolean(G.finalResult);
  const winnerIds = G.winners;
  const landlordWon = !isPaodekuai && winnerIds.includes(G.landlord);
  const won = winnerIds.includes(myId);
  const roundScore = (id) =>
    isPaodekuai ? (handResult?.delta?.[id] ?? 0) : roundPoints(G, id);
  const ranking = seriesRanking(G.series);
  const rows = final
    ? ranking.map(({ id }) => G.players[id])
    : [...G.players].sort((a, b) => roundScore(b.id) - roundScore(a.id));
  const roundTitle = isPaodekuai
    ? '跑得快结算'
    : landlordWon
      ? '地主获胜'
      : '农民获胜';
  const robs = G.bids?.filter((bid) => bid.action === 'rob').length ?? 0;
  // 已经进入出牌阶段的旧对局保留当时的基础倍率。
  let base = G.bids ? 2 ** robs : G.highestBid || 1;
  const factors = isPaodekuai
    ? [
        `本局胜者 ${displayName(G.winner)}`,
        `我的炸弹分 ${signed(G.bombScore[myId])}`,
      ]
    : [robs ? `抢地主 ${robs} 次 ×${base}` : `基础 ×${base}`];
  if (!isPaodekuai && G.kittyBonus) {
    factors.push('底牌' + G.kittyBonus.label + ' ×' + G.kittyBonus.factor);
    base *= G.kittyBonus.factor;
  }
  const doubles = isPaodekuai
    ? 1
    : G.players.reduce((n, p) => n * (p.doubleChoice || 1), 1);
  if (doubles > 1) factors.push('加倍 ×' + doubles);
  const bombs = isPaodekuai
    ? 0
    : G.multiplier / (base * doubles * (G.spring ? 2 : 1));
  if (bombs > 1) factors.push('炸弹 / 火箭 ×' + bombs);
  if (G.spring) factors.push((landlordWon ? '春天' : '反春') + ' ×2');

  if (!open)
    return (
      <div className="ddz-action-row ddz-decisions">
        <button
          type="button"
          className="ddz-choice is-wide"
          onClick={() => setOpen(true)}
        >
          查看结算
        </button>
      </div>
    );
  return (
    <div className="ddz-settlement">
      <section
        role="dialog"
        aria-label={final ? '总排名' : '本局结算'}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) setOpen(false);
        }}
      >
        <header>
          <div>
            <strong>🏆 {final ? '总排名' : roundTitle}</strong>
            <small>
              {multi &&
                `第 ${G.series.round}${G.series.target ? '/' + G.series.target : ''} 局 · `}
              {final ? roundTitle : '本局结算'}
              {!isPaodekuai && ` · 总倍数 ×${G.multiplier}`}
            </small>
          </div>
          <b
            className={
              (final ? G.finalResult.winners.includes(myId) : won)
                ? 'is-win'
                : ''
            }
          >
            {final ? '累计 ' : ''}
            {signed(final ? G.series.totals[myId] : roundScore(myId))} 分
          </b>
        </header>
        <p>{factors.join(' · ')}</p>
        <table className={multi ? 'is-series' : ''}>
          <thead>
            <tr>
              <th>{final ? '排名 · 玩家' : '玩家'}</th>
              {!isPaodekuai && <th>身份</th>}
              {(multi || isPaodekuai) && <th>累计积分</th>}
              {multi && <th>胜局</th>}
              <th>余牌</th>
              <th>本局积分</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr
                key={p.id}
                className={
                  (final ? G.finalResult.winners : winnerIds).includes(p.id)
                    ? 'is-win'
                    : ''
                }
              >
                <th scope="row">
                  <div>
                    {final && (
                      <b>
                        {
                          ranking.find(
                            (r) =>
                              r.score === G.series.totals[p.id] &&
                              r.wins === G.series.wins[p.id],
                          ).rank
                        }
                      </b>
                    )}
                    {p.id === myId && <em>我</em>}
                    <span>{displayName(p.id)}</span>
                  </div>
                </th>
                {!isPaodekuai && (
                  <td>{p.id === G.landlord ? '地主' : '农民'}</td>
                )}
                {(multi || isPaodekuai) && (
                  <td>{signed(G.series?.totals[p.id] ?? p.score)}</td>
                )}
                {multi && <td>{G.series.wins[p.id]}</td>}
                <td>
                  <div className="ddz-settlement-hand">
                    <span>
                      {isPaodekuai
                        ? (handResult?.remaining?.[p.id] ??
                          p.handCount ??
                          p.hand.length)
                        : (p.handCount ?? p.hand.length)}{' '}
                      张
                    </span>
                    {renderRemainingHand(p)}
                  </div>
                </td>
                <td>{signed(roundScore(p.id))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {error && <p role="alert">{error}</p>}
        {isSeriesRound && !onRematch && <p>等待房主开始下一局或结束本场</p>}
        <footer className="ddz-decisions">
          <button
            type="button"
            autoFocus
            className="ddz-choice is-wide is-decline"
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            查看牌桌
          </button>
          {onFinishSeries && isSeriesRound && (
            <button
              type="button"
              className="ddz-choice is-wide is-decline"
              disabled={busy}
              onClick={() => onFinishSeries()}
            >
              {busy ? '正在结束…' : '结束系列'}
            </button>
          )}
          {onRematch && (
            <button
              type="button"
              className="ddz-choice is-wide"
              disabled={busy}
              onClick={() => onRematch()}
            >
              {busy ? '正在准备…' : isSeriesRound ? '下一局' : '再来一局'}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
