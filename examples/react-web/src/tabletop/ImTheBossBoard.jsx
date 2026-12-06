import React, { useEffect, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { BOSS_FAMILIES } from './im-the-boss';

export function ImTheBossBoard({
  G,
  ctx,
  moves,
  playerID,
  matchData,
  isActive,
  isConnected,
  onStartWithAI,
  startingWithAI,
}) {
  const myId = String(playerID);
  const me = G.players[Number(myId)];
  const currentDeal = G.deals?.[G.currentDealIdx];
  const [sharesDraft, setSharesDraft] = useState({});

  useEffect(() => {
    const init = {};
    for (const p of G.players ?? []) init[p.id] = 0;
    if (currentDeal && G.bossId) {
      init[G.bossId] = currentDeal.shares;
    }
    setSharesDraft(init);
  }, [G.currentDealIdx, G.bossId, G.started]);

  if (!G.started) {
    return (
      <SharedGameLobby
        title="我是大老板"
        subtitle="3–6 人商业谈判 · 争夺项目分红与主导权"
        symbol="💼"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
      />
    );
  }

  const amBoss = G.bossId === myId && !ctx.gameover;
  const totalDraftShares = Object.values(sharesDraft).reduce(
    (sum, n) => sum + Number(n || 0),
    0,
  );
  const isStakeholder = Boolean(G.proposal?.sharesMap?.[myId]);
  const myAgreed = G.proposal?.acceptedBy?.includes(myId);

  return (
    <div className="mg-board-wrap">
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-status-text">
          当前大老板：{playerNameFromMatch(matchData, G.bossId)}
        </span>
        <span className="mg-pill">
          项目 {Math.min(G.currentDealIdx + 1, G.deals.length)}/{G.deals.length}
        </span>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
      />

      {currentDeal && !ctx.gameover && (
        <section className="boss-deal-card">
          <div className="boss-deal-head">
            <strong>📈 当前项目：{currentDeal.title}</strong>
            <span className="mg-pill is-gold">
              总分红 {currentDeal.shares} 份 × ${currentDeal.valuePerShare}M = $
              {currentDeal.shares * currentDeal.valuePerShare}M
            </span>
          </div>
          <div className="boss-deal-req">
            需要财团：
            {currentDeal.req.map((fid) => {
              const fam = BOSS_FAMILIES.find((f) => f.id === fid);
              return (
                <span
                  key={fid}
                  className="boss-fam-tag"
                  style={{ background: fam?.color }}
                >
                  {fam?.name}
                </span>
              );
            })}
          </div>
        </section>
      )}

      <div className="boss-players-grid">
        {G.players.map((p) => {
          const fam = BOSS_FAMILIES.find((f) => f.id === p.clan);
          const isBoss = G.bossId === p.id;
          return (
            <div
              key={p.id}
              className={`boss-player-card${isBoss ? ' is-boss' : ''}${p.id === myId ? ' is-self' : ''}`}
            >
              <div className="boss-player-top">
                <strong>
                  {isBoss ? '👑 ' : ''}
                  {playerNameFromMatch(matchData, p.id)}
                  {p.id === myId ? '·你' : ''}
                </strong>
                <span className="boss-money">${p.money}M</span>
              </div>
              <div className="boss-player-meta">
                <span
                  className="boss-fam-tag"
                  style={{ background: fam?.color }}
                >
                  {fam?.name}
                </span>
                <span>手牌 {p.handCount}</span>
              </div>
              {amBoss && currentDeal && !G.proposal && (
                <div className="boss-share-ctrl">
                  <span>分红份数：</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSharesDraft((prev) => ({
                        ...prev,
                        [p.id]: Math.max(0, (prev[p.id] ?? 0) - 1),
                      }))
                    }
                  >
                    -
                  </button>
                  <b>{sharesDraft[p.id] ?? 0}</b>
                  <button
                    type="button"
                    onClick={() =>
                      setSharesDraft((prev) => ({
                        ...prev,
                        [p.id]: (prev[p.id] ?? 0) + 1,
                      }))
                    }
                  >
                    +
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {amBoss && currentDeal && !G.proposal && (
        <div className="mg-footer-actions">
          <button
            type="button"
            className="mg-btn is-gold"
            disabled={!isConnected || totalDraftShares !== currentDeal.shares}
            onClick={() => moves.proposeDeal(sharesDraft)}
          >
            发起分红方案（已分配 {totalDraftShares}/{currentDeal.shares} 份）
          </button>
          <button
            type="button"
            className="mg-btn"
            disabled={!isConnected}
            onClick={() => moves.passDeal()}
          >
            跳过并摸1张牌
          </button>
        </div>
      )}

      {G.proposal && !ctx.gameover && (
        <div className="mg-banner" role="status">
          <div>
            <strong>当前分红提案：</strong>
            {Object.entries(G.proposal.sharesMap).map(([pid, cnt]) => (
              <span key={pid} className="boss-proposal-item">
                {playerNameFromMatch(matchData, pid)} {cnt}份
                {G.proposal.acceptedBy.includes(pid) ? '✅' : '⏳'}
              </span>
            ))}
          </div>
          {isStakeholder && (
            <div className="mg-banner-actions">
              <button
                type="button"
                className="mg-btn is-primary"
                disabled={myAgreed || !isConnected}
                onClick={() => moves.respondProposal(true)}
              >
                {myAgreed ? '已同意' : '同意分红'}
              </button>
              <button
                type="button"
                className="mg-btn is-danger"
                disabled={!isConnected}
                onClick={() => moves.respondProposal(false)}
              >
                拒绝
              </button>
            </div>
          )}
        </div>
      )}

      {!ctx.gameover && (
        <section className="boss-hand-section">
          <div className="ll-section-title">我的影响力手牌（点击立即打出）</div>
          <div className="boss-hand-list">
            {me.hand.map((card) => (
              <button
                key={card.id}
                type="button"
                className={`boss-hand-card is-${card.kind}`}
                disabled={
                  !isConnected ||
                  (card.kind === 'stop' && !G.proposal)
                }
                onClick={() => moves.playCard(card.id)}
              >
                <strong>{card.name}</strong>
              </button>
            ))}
          </div>
        </section>
      )}

      {G.log?.length > 0 && (
        <div className="mg-log-box">
          {G.log.slice(0, 5).map((item, idx) => (
            <div key={idx} className="mg-log-line">
              {item}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
