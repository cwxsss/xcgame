import React, { useEffect, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import { VoiceSpeakerBadge } from '../../shared/VoiceSpeakerBadge';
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
    <div className="mg-board-wrap boss-arena">
      <div className="boss-top-bar">
        <div className="boss-top-left">
          <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
            {isConnected ? '在线' : '重连中'}
          </span>
          <span className="boss-crown-pill">
            👑 当前大老板：<b>{playerNameFromMatch(matchData, G.bossId)}</b>
          </span>
        </div>
        <div className="boss-top-right">
          <span className="boss-deal-counter">
            项目契约 {Math.min(G.currentDealIdx + 1, G.deals.length)} /{' '}
            {G.deals.length}
          </span>
        </div>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
        resultRows={[...G.players]
          .sort((a, b) => b.money - a.money)
          .map((p) => ({
            id: p.id,
            name: playerNameFromMatch(matchData, p.id),
            detail: `${p.money} 分`,
          }))}
      />

      {/* 常驻契约看板，避免结束时突然塌陷 */}
      <section className="boss-deal-card">
        {currentDeal && !ctx.gameover ? (
          <>
            <div className="boss-deal-head">
              <div className="boss-deal-title-wrap">
                <span className="boss-contract-seal">CONTRACT</span>
                <strong className="boss-deal-title">{currentDeal.title}</strong>
              </div>
              <div className="boss-deal-value-pill">
                <span>
                  {currentDeal.shares} 股 × ${currentDeal.valuePerShare}M
                </span>
                <b>${currentDeal.shares * currentDeal.valuePerShare}M</b>
              </div>
            </div>
            <div className="boss-deal-req">
              <span className="boss-req-label">所需参股财团：</span>
              <div className="boss-req-tags">
                {currentDeal.req.map((fid, rIdx) => {
                  const fam = BOSS_FAMILIES.find((f) => f.id === fid);
                  return (
                    <span
                      key={`${fid}-${rIdx}`}
                      className="boss-fam-tag"
                      style={{ background: fam?.color }}
                    >
                      {fam?.name}
                    </span>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <div className="boss-deal-ended">全部商业并购案已结算完毕</div>
        )}
      </section>

      <div className="boss-players-grid">
        {G.players.map((p) => {
          const fam = BOSS_FAMILIES.find((f) => f.id === p.clan);
          const isBoss = G.bossId === p.id;
          const proposedCnt = G.proposal?.sharesMap?.[p.id];
          const hasAgreed = G.proposal?.acceptedBy?.includes(p.id);
          return (
            <div
              key={p.id}
              className={`boss-player-card${isBoss ? ' is-boss' : ''}${p.id === myId ? ' is-self' : ''}`}
            >
              <div className="boss-player-strip" style={{ background: fam?.color }} />
              <div className="boss-player-top">
                <strong className="boss-player-name">
                  {isBoss && <span className="boss-crown-ico">👑</span>}
                  {playerNameFromMatch(matchData, p.id)}
                  <VoiceSpeakerBadge id={p.id} />
                  {p.id === myId ? '（你）' : ''}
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
                <span className="boss-hand-cnt">💼 手牌 {p.handCount}</span>
              </div>

              {/* 固定高度分红操作/状态槽位，确保卡片高度恒定 */}
              <div className="boss-share-slot">
                {amBoss && currentDeal && !G.proposal && !ctx.gameover ? (
                  <div className="boss-share-ctrl">
                    <span>分红配股：</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSharesDraft((prev) => ({
                          ...prev,
                          [p.id]: Math.max(0, (prev[p.id] ?? 0) - 1),
                        }))
                      }
                    >
                      −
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
                ) : G.proposal && proposedCnt ? (
                  <div className="boss-share-status">
                    拟分 {proposedCnt} 股 ·{' '}
                    {hasAgreed ? '✅ 已签署' : '⏳ 审议中'}
                  </div>
                ) : (
                  <div className="boss-share-status is-idle">
                    {isBoss ? '谈判主导权' : '等待董事会提案'}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 固定高度提案/谈判指令条 */}
      <div className="boss-action-slot">
        {ctx.gameover ? (
          <div className="boss-action-idle">董事会结算完成，请在上方查看资产排名</div>
        ) : G.proposal ? (
          <div className="boss-proposal-bar" role="status">
            <div className="boss-proposal-summary">
              <strong>📜 当前分红方案：</strong>
              {Object.entries(G.proposal.sharesMap).map(([pid, cnt]) => (
                <span key={pid} className="boss-proposal-item">
                  {playerNameFromMatch(matchData, pid)} {cnt}份
                  {G.proposal.acceptedBy.includes(pid) ? '✅' : '⏳'}
                </span>
              ))}
            </div>
            {isStakeholder ? (
              <div className="boss-proposal-btns">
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
                  否决提案
                </button>
              </div>
            ) : (
              <span className="boss-wait-note">等待股东表决或打出阻挠牌…</span>
            )}
          </div>
        ) : amBoss && currentDeal ? (
          <div className="boss-deal-actions">
            <button
              type="button"
              className="mg-btn is-gold"
              disabled={!isConnected || totalDraftShares !== currentDeal.shares}
              onClick={() => moves.proposeDeal(sharesDraft)}
            >
              发起分红方案（已配 {totalDraftShares}/{currentDeal.shares} 股）
            </button>
            <button
              type="button"
              className="mg-btn"
              disabled={!isConnected}
              onClick={() => moves.passDeal()}
            >
              跳过本轮并摸 1 张牌
            </button>
          </div>
        ) : (
          <div className="boss-action-idle">
            等待大老板 <b>{playerNameFromMatch(matchData, G.bossId)}</b>{' '}
            拟定分红方案…
          </div>
        )}
      </div>

      {/* 常驻影响力手牌坞 */}
      <section className="boss-hand-section">
        <div className="boss-section-head">
          <span>我的影响力手牌</span>
          <small>点击卡牌即可在谈判桌上打出手牌</small>
        </div>
        <div className="boss-hand-list">
          {!ctx.gameover && me.hand.length > 0 ? (
            me.hand.map((card) => (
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
                <span className="boss-card-badge">
                  {card.kind === 'stop' ? '⛔ 否决' : '💼 影响'}
                </span>
                <strong>{card.name}</strong>
              </button>
            ))
          ) : (
            <div className="boss-hand-empty">
              {ctx.gameover ? '牌局已结束' : '暂无可用影响力手牌'}
            </div>
          )}
        </div>
      </section>

      <div className="mg-log-box boss-log-box">
        {G.log?.length > 0 ? (
          G.log.slice(0, 8).map((item, idx) => (
            <div key={idx} className="mg-log-line">
              {item}
            </div>
          ))
        ) : (
          <div className="mg-log-line is-muted">董事会交易记录将在此显示…</div>
        )}
      </div>
    </div>
  );
}
