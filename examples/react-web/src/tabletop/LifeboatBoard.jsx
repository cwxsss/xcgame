import React from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';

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
    <div className="mg-board-wrap">
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-status-text">
          第 {G.day} 天 · 轮到 {playerNameFromMatch(matchData, ctx.currentPlayer)}
        </span>
        <span className="mg-pill is-gold">航程 {G.distance}/4 海里</span>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
      />

      <div className="lb-secret-bar">
        <span>
          ❤️ 挚爱（幸存加分）：
          <b>
            {lovePlayer
              ? `${lovePlayer.char.name}(${playerNameFromMatch(matchData, lovePlayer.id)})`
              : '—'}
          </b>
        </span>
        <span>
          💀 宿敌（死亡加分）：
          <b>
            {hatePlayer
              ? `${hatePlayer.char.name}(${playerNameFromMatch(matchData, hatePlayer.id)})`
              : '—'}
          </b>
        </span>
      </div>

      <div className="lb-players-grid">
        {G.players.map((p) => (
          <div
            key={p.id}
            className={`lb-player-card${String(ctx.currentPlayer) === p.id ? ' is-current' : ''}${!p.alive ? ' is-dead' : ''}${p.id === myId ? ' is-self' : ''}`}
          >
            <div className="lb-player-head">
              <strong>
                {p.char.name} · {playerNameFromMatch(matchData, p.id)}
                {p.id === myId ? '·你' : ''}
              </strong>
              <span className="lb-char-val">分值 {p.char.value}</span>
            </div>
            <div className="lb-hp-row">
              <span>
                ❤️ {p.hp}/{p.char.maxHp}
              </span>
              <span>🎒 物资 {p.supplyCount}</span>
              {ctx.gameover && (
                <span className="mg-pill is-gold">总分 {p.finalScore}</span>
              )}
            </div>
            {isMyTurn && p.id !== myId && p.alive && (
              <div className="lb-target-actions">
                <button
                  type="button"
                  className="mg-btn is-danger"
                  onClick={() => moves.robPlayer(p.id)}
                >
                  抢劫/袭击
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {isMyTurn && (
        <div className="mg-footer-actions">
          <button
            type="button"
            className="mg-btn is-gold"
            onClick={() => moves.rowBoat()}
          >
            🚣 奋力划桨
          </button>
          <button
            type="button"
            className="mg-btn"
            onClick={() => moves.restTurn()}
          >
            保存体力（跳过）
          </button>
        </div>
      )}

      {!ctx.gameover && me.alive && (
        <section className="lb-supply-section">
          <div className="ll-section-title">我的物资背包（点击急救包/清水可使用）</div>
          <div className="lb-supply-list">
            {me.supplies.map((s) => (
              <button
                key={s.id}
                type="button"
                className="lb-supply-item"
                disabled={
                  !isConnected || (s.kind !== 'medkit' && s.kind !== 'water')
                }
                onClick={() => moves.useSupply(s.id, myId)}
                title={s.desc}
              >
                <strong>{s.name}</strong>
                <small>{s.desc}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {G.log?.length > 0 && (
        <div className="mg-log-box">
          {G.log.slice(0, 6).map((item, idx) => (
            <div key={idx} className="mg-log-line">
              {item}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
