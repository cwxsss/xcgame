import React, { useEffect, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import {
  canBeatGuandan,
  findGuandanHint,
  isWildCard,
} from './guandan';

const LEVEL_NAMES = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8',
  9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

function GuandanCard({ card, levelRank, selected, onClick, disabled, mini = false }) {
  const wild = isWildCard(card, levelRank);
  return (
    <button
      type="button"
      className={`pk-card${card.red ? ' is-red' : ' is-black'}${wild ? ' is-wild' : ''}${selected ? ' is-selected' : ''}${mini ? ' is-mini' : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="pk-card-rank">{card.label}</span>
      <span className="pk-card-suit">{card.suit}</span>
      {wild && <em className="pk-wild-badge">配</em>}
    </button>
  );
}

export function GuandanBoard({
  G,
  ctx,
  moves,
  playerID,
  matchData,
  isActive,
  isConnected,
  onStartWithAI,
  startingWithAI,
  onRematch,
  rematchBusy,
  rematchError,
}) {
  const myId = String(playerID);
  const me = G.players[Number(myId)];
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  useEffect(() => {
    setSelectedIds(new Set());
  }, [ctx.turn, G.round, G.started]);

  if (!G.started) {
    return (
      <SharedGameLobby
        title="掼蛋"
        subtitle="4 人 2v2 对家配合 · 1&3红队 vs 2&4蓝队"
        symbol="🂡"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
        seatLabel={(idx) =>
          `${idx + 1}号 · ${idx % 2 === 0 ? '红队' : '蓝队'}`
        }
      >
        <div className="xq-lobby-time-box">
          <div className="xq-lobby-time-row">
            <span>赛制选择</span>
            <div className="xq-time-pills">
              <button
                type="button"
                className={G.mode === 'quick' ? 'is-active' : ''}
                disabled={myId !== '0' || !isConnected}
                onClick={() => moves.setMode?.('quick')}
              >
                单局快打
              </button>
              <button
                type="button"
                className={G.mode === 'upgrade' ? 'is-active' : ''}
                disabled={myId !== '0' || !isConnected}
                onClick={() => moves.setMode?.('upgrade')}
              >
                传统升级（打过A）
              </button>
            </div>
          </div>
        </div>
      </SharedGameLobby>
    );
  }

  const isMyTurn =
    !ctx.gameover &&
    !G.roundWinners &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId;
  const activePrevPlay = G.lastPlayer === myId ? null : G.lastPlay;
  const selectedCards = me.hand.filter((c) => selectedIds.has(c.id));
  const canPlaySelected =
    isMyTurn && canBeatGuandan(selectedCards, activePrevPlay, G.levelRank);
  const canPass = isMyTurn && Boolean(activePrevPlay);

  function toggleCard(id) {
    if (!isMyTurn) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleHint() {
    const hint = findGuandanHint(me.hand, activePrevPlay, G.levelRank);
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
          第 {G.round} 局 · 打 {LEVEL_NAMES[G.levelRank]}
        </span>
        <span className="mg-pill is-red">
          红队 {LEVEL_NAMES[G.levels?.red ?? 2]}
        </span>
        <span className="mg-pill is-blue">
          蓝队 {LEVEL_NAMES[G.levels?.blue ?? 2]}
        </span>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
        onRematch={onRematch}
        rematchBusy={rematchBusy}
        rematchError={rematchError}
      />

      {G.roundWinners && !ctx.gameover && (
        <div className="mg-banner" role="status">
          <span>{G.lastAction}</span>
          {myId === '0' && (
            <button
              type="button"
              className="mg-btn is-gold"
              onClick={() => moves.nextRound()}
            >
              进入下一局
            </button>
          )}
        </div>
      )}

      <div className="pk-players-row">
        {G.players.map((p) => {
          const isTurn =
            !ctx.gameover && !G.roundWinners && String(ctx.currentPlayer) === p.id;
          const finishRank = G.finishOrder.indexOf(p.id);
          return (
            <div
              key={p.id}
              className={`pk-seat-card${isTurn ? ' is-current' : ''}${p.id === myId ? ' is-self' : ''}`}
            >
              <div className="pk-seat-head">
                <strong>
                  <span className={`gd-team-dot is-${p.team}`} />
                  {playerNameFromMatch(matchData, p.id)}
                  {p.id === myId ? '·你' : ''}
                </strong>
                <span className="mg-pill">
                  {finishRank >= 0
                    ? `${finishRank + 1}游`
                    : `余 ${p.handCount} 张`}
                </span>
              </div>
              <div className="pk-seat-meta">
                <span>{p.team === 'red' ? '红队' : '蓝队'}</span>
                {p.passed && <span className="pk-pass-tag">不要</span>}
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
                <GuandanCard
                  key={c.id}
                  card={c}
                  levelRank={G.levelRank}
                  mini
                  disabled
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="pk-played-empty">桌面清空，请领出任意合法牌型</div>
        )}
      </section>

      {isMyTurn && (
        <div className="mg-footer-actions pk-action-bar">
          <button
            type="button"
            className="mg-btn"
            disabled={!canPass}
            onClick={() => moves.passTurn()}
          >
            不要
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
            <GuandanCard
              key={c.id}
              card={c}
              levelRank={G.levelRank}
              selected={selectedIds.has(c.id)}
              disabled={!isMyTurn}
              onClick={() => toggleCard(c.id)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
