import React, { useState } from 'react';
import { roundPoints } from './doudizhu';
import './styles/settlement.css';

const signed = (n) => (n > 0 ? '+' + n : String(n));

export default function Settlement({
  G,
  myId,
  displayName,
  renderRemainingHand,
  onRematch,
  busy,
  error,
}) {
  const [open, setOpen] = useState(true);
  const landlordWon = G.winners.includes(G.landlord);
  const won = G.winners.includes(myId);
  const rows = [...G.players].sort(
    (a, b) => roundPoints(G, b.id) - roundPoints(G, a.id),
  );
  const robs = G.bids?.filter((bid) => bid.action === 'rob').length ?? 0;
  // 已经进入出牌阶段的旧对局保留当时的基础倍率。
  let base = G.bids ? 2 ** robs : G.highestBid || 1;
  const factors = [robs ? `抢地主 ${robs} 次 ×${base}` : `基础 ×${base}`];
  if (G.kittyBonus) {
    factors.push('底牌' + G.kittyBonus.label + ' ×' + G.kittyBonus.factor);
    base *= G.kittyBonus.factor;
  }
  const doubles = G.players.reduce((n, p) => n * (p.doubleChoice || 1), 1);
  if (doubles > 1) factors.push('加倍 ×' + doubles);
  const bombs = G.multiplier / (base * doubles * (G.spring ? 2 : 1));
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
        aria-label="本局结算"
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) setOpen(false);
        }}
      >
        <header>
          <div>
            <strong>🏆 {landlordWon ? '地主' : '农民'}获胜</strong>
            <small>本局结算 · 总倍数 ×{G.multiplier}</small>
          </div>
          <b className={won ? 'is-win' : ''}>
            {signed(roundPoints(G, myId))} 分
          </b>
        </header>
        <p>{factors.join(' · ')}</p>
        <table>
          <thead>
            <tr>
              <th>玩家</th>
              <th>身份</th>
              <th>余牌</th>
              <th>本局积分</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr
                key={p.id}
                className={G.winners.includes(p.id) ? 'is-win' : ''}
              >
                <th scope="row">
                  <div>
                    {p.id === myId && <em>我</em>}
                    <span>{displayName(p.id)}</span>
                  </div>
                </th>
                <td>{p.id === G.landlord ? '地主' : '农民'}</td>
                <td>
                  <div className="ddz-settlement-hand">
                    <span>{p.handCount ?? p.hand.length} 张</span>
                    {renderRemainingHand(p)}
                  </div>
                </td>
                <td>{signed(roundPoints(G, p.id))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {error && <p role="alert">{error}</p>}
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
          {onRematch && (
            <button
              type="button"
              className="ddz-choice is-wide"
              disabled={busy}
              onClick={() => onRematch()}
            >
              {busy ? '正在准备…' : '再来一局'}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
