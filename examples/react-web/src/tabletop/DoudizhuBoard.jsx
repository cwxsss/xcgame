import React, { useEffect, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { canBeatDdz, findDdzHint } from './doudizhu';

function PokerCard({ card, selected, onClick, disabled, mini = false }) {
  return (
    <button
      type="button"
      className={`pk-card${card.red ? ' is-red' : ' is-black'}${selected ? ' is-selected' : ''}${mini ? ' is-mini' : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="pk-card-rank">{card.label}</span>
      <span className="pk-card-suit">{card.suit}</span>
    </button>
  );
}

export function DoudizhuBoard({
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
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  useEffect(() => {
    setSelectedIds(new Set());
  }, [ctx.turn, G.stage, G.started]);

  if (!G.started) {
    return (
      <SharedGameLobby
        title="斗地主"
        subtitle="3 人经典扑克 · 叫分抢地主，支持火箭炸弹飞机"
        symbol="🃏"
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

  const isMyTurn =
    !ctx.gameover &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId;
  const activePrevPlay = G.lastPlayer === myId ? null : G.lastPlay;
  const selectedCards = me.hand.filter((c) => selectedIds.has(c.id));
  const canPlaySelected =
    isMyTurn && G.stage === 'play' && canBeatDdz(selectedCards, activePrevPlay);
  const canPass = isMyTurn && G.stage === 'play' && Boolean(activePrevPlay);

  function toggleCard(id) {
    if (!isMyTurn || G.stage !== 'play') return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleHint() {
    const hint = findDdzHint(me.hand, activePrevPlay);
    if (hint) {
      setSelectedIds(new Set(hint));
    } else if (canPass) {
      moves.passTurn();
    }
  }

  return (
    <div className="mg-board-wrap pk-arena">
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-status-text">
          {ctx.gameover
            ? '对局已结束'
            : `轮到 ${playerNameFromMatch(matchData, ctx.currentPlayer)}`}
        </span>
        <span className="mg-pill is-gold">倍数 ×{G.multiplier}</span>
        {G.kitty?.length > 0 && (
          <div className="pk-kitty-row">
            <span>底牌：</span>
            {G.kitty.map((c) => (
              <span key={c.id} className={`pk-kitty-tag ${c.red ? 'is-red' : ''}`}>
                {c.suit}{c.label}
              </span>
            ))}
          </div>
        )}
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
      />

      <div className="pk-players-row">
        {G.players.map((p) => {
          const isTurn = !ctx.gameover && String(ctx.currentPlayer) === p.id;
          const isLandlord = G.landlord === p.id;
          return (
            <div
              key={p.id}
              className={`pk-seat-card${isTurn ? ' is-current' : ''}${p.id === myId ? ' is-self' : ''}`}
            >
              <div className="pk-seat-head">
                <strong>
                  {isLandlord ? '👑地主·' : G.landlord ? '🌾农民·' : ''}
                  {playerNameFromMatch(matchData, p.id)}
                  {p.id === myId ? '·你' : ''}
                </strong>
                <span className="mg-pill">余 {p.handCount} 张</span>
              </div>
              <div className="pk-seat-meta">
                <span>累计分：{p.score}</span>
                {p.passed && <span className="pk-pass-tag">不出</span>}
              </div>
            </div>
          );
        })}
      </div>

      <section className="pk-table-felt">
        <div className="pk-table-notice">{G.lastAction}</div>
        {G.lastPlayCards?.length > 0 ? (
          <div className="pk-played-wrap">
            <small>
              {playerNameFromMatch(matchData, G.lastPlayer)} 打出：
            </small>
            <div className="pk-played-cards">
              {G.lastPlayCards.map((c) => (
                <PokerCard key={c.id} card={c} mini disabled />
              ))}
            </div>
          </div>
        ) : (
          <div className="pk-played-empty">
            {G.stage === 'bid' ? '叫分阶段，等待确定地主…' : '桌面清空，请领出任意牌型'}
          </div>
        )}
      </section>

      {isMyTurn && G.stage === 'bid' && (
        <div className="mg-footer-actions pk-action-bar">
          {[1, 2, 3].map((s) => (
            <button
              key={s}
              type="button"
              className="mg-btn is-gold"
              disabled={s <= G.highestBid}
              onClick={() => moves.bidScore(s)}
            >
              叫 {s} 分
            </button>
          ))}
          <button
            type="button"
            className="mg-btn"
            onClick={() => moves.bidScore(0)}
          >
            不叫
          </button>
        </div>
      )}

      {isMyTurn && G.stage === 'play' && (
        <div className="mg-footer-actions pk-action-bar">
          <button
            type="button"
            className="mg-btn"
            disabled={!canPass}
            onClick={() => moves.passTurn()}
          >
            不出
          </button>
          <button
            type="button"
            className="mg-btn is-primary"
            onClick={handleHint}
          >
            提示
          </button>
          <button
            type="button"
            className="mg-btn is-gold"
            disabled={!canPlaySelected}
            onClick={() => {
              moves.playCards([...selectedIds]);
              setSelectedIds(new Set());
            }}
          >
            出牌 ({selectedCards.length})
          </button>
        </div>
      )}

      <section className="pk-hand-dock" aria-label="我的手牌">
        <div className="pk-hand-list">
          {me.hand.map((c) => (
            <PokerCard
              key={c.id}
              card={c}
              selected={selectedIds.has(c.id)}
              disabled={!isMyTurn || G.stage !== 'play'}
              onClick={() => toggleCard(c.id)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
