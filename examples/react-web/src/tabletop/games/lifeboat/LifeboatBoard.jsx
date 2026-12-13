import React from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import { VoiceSpeakerBadge } from '../../shared/VoiceSpeakerBadge';

export function LifeboatBoard({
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
  if (!G.started) {
    return (
      <SharedGameLobby
        title="海浪求生（救生艇）"
        subtitle="4–6 人海上心理博弈 · 保护挚爱，提防宿敌"
        symbol="⛵"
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

  const myId = String(playerID);
  const me = G.players[Number(myId)];
  const isMyTurn =
    !ctx.gameover &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId &&
    me.alive;
  const lovePlayer = G.players.find((p) => p.id === me.loveId);
  const hatePlayer = G.players.find((p) => p.id === me.hateId);

  return (
    <div className="mg-board-wrap lb-arena">
      <div className="lb-top-bar">
        <div className="lb-top-left">
          <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
            {isConnected ? '在线' : '重连中'}
          </span>
          <span className="lb-day-badge">🌊 第 {G.day} 天</span>
          <span className="lb-turn-pill">
            轮到 <b>{playerNameFromMatch(matchData, ctx.currentPlayer)}</b>
          </span>
        </div>
        <div className="lb-voyage-gauge" aria-label={`航程 ${G.distance} / 4 海里`}>
          <span className="lb-voyage-label">🧭 距陆地</span>
          <div className="lb-voyage-dots">
            {[1, 2, 3, 4].map((step) => (
              <span
                key={step}
                className={`lb-voyage-dot${G.distance >= step ? ' is-reached' : ''}`}
              />
            ))}
          </div>
          <strong className="lb-voyage-num">{G.distance}/4 海里</strong>
        </div>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
        resultRows={[...G.players]
          .sort((a, b) => b.finalScore - a.finalScore)
          .map((p) => ({
            id: p.id,
            name: playerNameFromMatch(matchData, p.id),
            detail: `${p.finalScore ?? 0} 分${p.alive ? ' · 生还' : ' · 未生还'}`,
          }))}
      />

      <div className="lb-secret-bar">
        <div className="lb-secret-pill is-love">
          <span className="lb-secret-tag">❤️ 挚爱 · 幸存加分</span>
          <b>
            {lovePlayer
              ? `${lovePlayer.char.name} (${playerNameFromMatch(matchData, lovePlayer.id)})`
              : '—'}
          </b>
        </div>
        <div className="lb-secret-pill is-hate">
          <span className="lb-secret-tag">💀 宿敌 · 死亡加分</span>
          <b>
            {hatePlayer
              ? `${hatePlayer.char.name} (${playerNameFromMatch(matchData, hatePlayer.id)})`
              : '—'}
          </b>
        </div>
      </div>

      <div className="lb-players-grid">
        {G.players.map((p) => {
          const isCurrent = String(ctx.currentPlayer) === p.id && !ctx.gameover;
          const hpRatio = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.char.maxHp)) * 100));
          return (
            <div
              key={p.id}
              className={`lb-player-card${isCurrent ? ' is-current' : ''}${!p.alive ? ' is-dead' : ''}${p.id === myId ? ' is-self' : ''}`}
            >
              <div className="lb-player-head">
                <strong className="lb-player-title">
                  {p.char.name}
                  <small>
                    {' '}
                    · {playerNameFromMatch(matchData, p.id)}
                    {p.id === myId ? ' (你)' : ''}
                    <VoiceSpeakerBadge id={p.id} />
                  </small>
                </strong>
                <span className="lb-char-val">分值 {p.char.value}</span>
              </div>

              <div className="lb-hp-bar-wrap">
                <div className="lb-hp-bar">
                  <div className="lb-hp-fill" style={{ width: `${hpRatio}%` }} />
                </div>
                <div className="lb-hp-meta">
                  <span>❤️ {p.hp}/{p.char.maxHp}</span>
                  <span>🎒 物资 {p.supplyCount}</span>
                </div>
              </div>

              {/* 固定高度目标操作槽位，避免轮到自己时卡片高度变化 */}
              <div className="lb-target-slot">
                {ctx.gameover ? (
                  <span className="lb-final-badge">最终得分 {p.finalScore}</span>
                ) : !p.alive ? (
                  <span className="lb-dead-badge">☠️ 已落水身亡</span>
                ) : isMyTurn && p.id !== myId ? (
                  <button
                    type="button"
                    className="mg-btn is-danger lb-rob-btn"
                    onClick={() => moves.robPlayer(p.id)}
                  >
                    ⚔️ 抢劫 / 袭击
                  </button>
                ) : (
                  <span className="lb-seat-idle">
                    {isCurrent ? '⛵ 正在决策行动…' : '🛟 救生艇上待命'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 固定高度行动操作条 */}
      <div className="lb-action-slot">
        {ctx.gameover ? (
          <div className="lb-action-idle">航程结束，请在上方查看幸存结算总分</div>
        ) : isMyTurn ? (
          <div className="lb-action-btns">
            <button
              type="button"
              className="mg-btn is-gold"
              onClick={() => moves.rowBoat()}
            >
              🚣 奋力划桨（推进航程）
            </button>
            <button
              type="button"
              className="mg-btn"
              onClick={() => moves.restTurn()}
            >
              🛟 保存体力（跳过回合）
            </button>
          </div>
        ) : (
          <div className="lb-action-idle">
            {me.alive
              ? `等待 ${playerNameFromMatch(matchData, ctx.currentPlayer)} 执行海上行动…`
              : '你已落水淘汰，正在观战剩余幸存者…'}
          </div>
        )}
      </div>

      {/* 常驻物资背包坞 */}
      <section className="lb-supply-section">
        <div className="lb-section-head">
          <span>🎒 我的物资背包</span>
          <small>点击「急救包 / 清水」可立即恢复状态</small>
        </div>
        <div className="lb-supply-list">
          {!ctx.gameover && me.alive && me.supplies.length > 0 ? (
            me.supplies.map((s) => {
              const usable = s.kind === 'medkit' || s.kind === 'water';
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`lb-supply-item${usable ? ' is-usable' : ''}`}
                  disabled={!isConnected || !usable}
                  onClick={() => moves.useSupply(s.id, myId)}
                  title={s.desc}
                >
                  <div className="lb-supply-top">
                    <strong>{s.name}</strong>
                    {usable && <span className="lb-use-tag">可使用</span>}
                  </div>
                  <small>{s.desc}</small>
                </button>
              );
            })
          ) : (
            <div className="lb-supply-empty">
              {ctx.gameover
                ? '航程已结束'
                : !me.alive
                  ? '已出局，物资背包已清空'
                  : '背包空空如也，可尝试向他人抢劫物资'}
            </div>
          )}
        </div>
      </section>

      <div className="mg-log-box lb-log-box">
        {G.log?.length > 0 ? (
          G.log.slice(0, 8).map((item, idx) => (
            <div key={idx} className="mg-log-line">
              {item}
            </div>
          ))
        ) : (
          <div className="mg-log-line is-muted">航海日志将在此记录…</div>
        )}
      </div>
    </div>
  );
}
