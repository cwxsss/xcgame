import React, { useEffect, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { evaluateMeld, sortHand } from './rummikub';

const COLOR_LABEL = {
  red: '红',
  blue: '蓝',
  black: '黑',
  orange: '黄',
  joker: '鬼',
};

function TileButton({ tile, selected, onClick, disabled }) {
  return (
    <button
      type="button"
      className={`rk-tile is-${tile.color}${selected ? ' is-selected' : ''}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={`${COLOR_LABEL[tile.color]}${tile.joker ? '鬼牌' : tile.num}`}
    >
      {tile.joker ? '★' : tile.num}
    </button>
  );
}

export function RummikubBoard({
  G,
  ctx,
  moves,
  playerID,
  matchData,
  isActive,
  isConnected,
}) {
  const myId = String(playerID);
  const me = G.players[Number(myId)];
  const isMyTurn =
    G.started &&
    !ctx.gameover &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId;

  const [draftTable, setDraftTable] = useState(G.table);
  const [draftHand, setDraftHand] = useState(me?.hand ?? []);
  const [selectedTile, setSelectedTile] = useState(null); // { from: 'hand'|'table', groupIdx?, tile }

  useEffect(() => {
    setDraftTable(G.table ?? []);
    setDraftHand(me?.hand ?? []);
    setSelectedTile(null);
  }, [G.table, me?.hand, ctx.turn, G.started]);

  if (!G.started) {
    return (
      <SharedGameLobby
        title="拉密（以色列麻将）"
        subtitle="2–4 人数字组合 · 破冰需≥30分，先出完手牌获胜"
        symbol="🀄"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
      />
    );
  }

  function resetDraft() {
    setDraftTable(G.table ?? []);
    setDraftHand(me?.hand ?? []);
    setSelectedTile(null);
  }

  function pickFromHand(tile) {
    if (!isMyTurn) return;
    setSelectedTile((prev) =>
      prev?.tile.id === tile.id ? null : { from: 'hand', tile },
    );
  }

  function pickFromTable(groupIdx, tile) {
    if (!isMyTurn) return;
    if (!me.brokenIce && groupIdx < G.table.length) return;
    setSelectedTile((prev) =>
      prev?.tile.id === tile.id ? null : { from: 'table', groupIdx, tile },
    );
  }

  function placeIntoGroup(targetGroupIdx) {
    if (!isMyTurn || !selectedTile) return;
    const { from, groupIdx, tile } = selectedTile;
    let nextHand = [...draftHand];
    let nextTable = draftTable.map((g) => [...g]);

    if (from === 'hand') {
      nextHand = nextHand.filter((t) => t.id !== tile.id);
    } else {
      nextTable[groupIdx] = nextTable[groupIdx].filter((t) => t.id !== tile.id);
    }

    if (targetGroupIdx === 'new') {
      nextTable.push([tile]);
    } else {
      nextTable[targetGroupIdx].push(tile);
    }
    nextTable = nextTable.filter((g) => g.length > 0);
    setDraftTable(nextTable);
    setDraftHand(nextHand);
    setSelectedTile(null);
  }

  function returnSelectedToHand() {
    if (!isMyTurn || !selectedTile || selectedTile.from !== 'table') return;
    const { groupIdx, tile } = selectedTile;
    // 只允许把本回合从手牌打出的牌拿回手牌
    const wasInMyHand = me.hand.some((t) => t.id === tile.id);
    if (!wasInMyHand) return;
    const nextTable = draftTable
      .map((g, idx) => (idx === groupIdx ? g.filter((t) => t.id !== tile.id) : g))
      .filter((g) => g.length > 0);
    setDraftTable(nextTable);
    setDraftHand(sortHand([...draftHand, tile]));
    setSelectedTile(null);
  }

  const playedCount = (me?.hand.length ?? 0) - draftHand.length;
  const allValid = draftTable.every((g) => evaluateMeld(g) !== null);
  let newMeldPoints = 0;
  if (!me?.brokenIce) {
    for (let i = G.table.length; i < draftTable.length; i++) {
      const s = evaluateMeld(draftTable[i]);
      if (s !== null) newMeldPoints += s;
    }
  }
  const canCommit =
    isMyTurn &&
    playedCount > 0 &&
    allValid &&
    (me.brokenIce || newMeldPoints >= 30);

  return (
    <div className="mg-board-wrap">
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-status-text">
          {ctx.gameover
            ? '对局已结束'
            : `轮到 ${playerNameFromMatch(matchData, ctx.currentPlayer)}`}
        </span>
        <span className="mg-pill">牌库余 {G.poolCount}</span>
        {!me?.brokenIce && <span className="mg-pill is-warn">未破冰（需≥30分）</span>}
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
      />

      <div className="rk-players-bar">
        {G.players.map((p) => (
          <div
            key={p.id}
            className={`rk-player-chip${String(ctx.currentPlayer) === p.id ? ' is-current' : ''}${p.id === myId ? ' is-self' : ''}`}
          >
            <strong>
              {playerNameFromMatch(matchData, p.id)}
              {p.id === myId ? '·你' : ''}
            </strong>
            <span>
              {p.handCount}张 · {p.brokenIce ? '已破冰' : '未破冰'}
            </span>
          </div>
        ))}
      </div>

      {G.lastAction && <div className="rk-last-action">{G.lastAction}</div>}

      <section className="rk-table-area" aria-label="公共牌桌">
        <div className="rk-table-head">
          <span>桌面牌组（点击牌选中，再点目标组移动）</span>
          {isMyTurn && selectedTile && (
            <div className="rk-quick-tools">
              <button
                type="button"
                className="mg-btn is-gold"
                onClick={() => placeIntoGroup('new')}
              >
                + 放到新牌组
              </button>
              {selectedTile.from === 'table' &&
                me.hand.some((t) => t.id === selectedTile.tile.id) && (
                  <button
                    type="button"
                    className="mg-btn"
                    onClick={returnSelectedToHand}
                  >
                    拿回手牌
                  </button>
                )}
            </div>
          )}
        </div>

        <div className="rk-groups">
          {draftTable.length === 0 && (
            <div className="rk-empty-table">
              {isMyTurn
                ? '桌面暂无牌组，点击下方手牌再点「+ 放到新牌组」开始破冰'
                : '桌面暂无牌组'}
            </div>
          )}
          {draftTable.map((group, gIdx) => {
            const meldScore = evaluateMeld(group);
            const valid = meldScore !== null;
            return (
              <div
                key={gIdx}
                className={`rk-group${valid ? ' is-valid' : ' is-invalid'}${selectedTile ? ' is-drop-ready' : ''}`}
              >
                <div className="rk-group-tiles">
                  {group.map((tile) => (
                    <TileButton
                      key={tile.id}
                      tile={tile}
                      selected={selectedTile?.tile.id === tile.id}
                      disabled={!isMyTurn || (!me.brokenIce && gIdx < G.table.length)}
                      onClick={() => pickFromTable(gIdx, tile)}
                    />
                  ))}
                  {isMyTurn && selectedTile && (
                    <button
                      type="button"
                      className="rk-add-here-btn"
                      onClick={() => placeIntoGroup(gIdx)}
                      title="放入此牌组"
                    >
                      +
                    </button>
                  )}
                </div>
                <small className="rk-group-state">
                  {valid ? `${meldScore}分` : '未成组'}
                </small>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rk-hand-area" aria-label="我的手牌">
        <div className="rk-hand-head">
          <strong>我的手牌（{draftHand.length} 张）</strong>
          {isMyTurn && (
            <div className="rk-hand-actions">
              <button
                type="button"
                className="mg-btn"
                disabled={playedCount === 0 && draftTable.length === G.table.length}
                onClick={resetDraft}
              >
                重置本回合
              </button>
              <button
                type="button"
                className="mg-btn is-primary"
                onClick={() => moves.drawTile()}
              >
                摸 1 张跳过
              </button>
              <button
                type="button"
                className="mg-btn is-gold"
                disabled={!canCommit}
                onClick={() =>
                  moves.commitPlay(
                    draftTable,
                    draftHand.map((t) => t.id),
                  )
                }
              >
                确认出牌{!me.brokenIce && playedCount > 0 ? ` (${newMeldPoints}/30分)` : ''}
              </button>
            </div>
          )}
        </div>
        <div className="rk-hand-tiles">
          {draftHand.map((tile) => (
            <TileButton
              key={tile.id}
              tile={tile}
              selected={selectedTile?.tile.id === tile.id}
              disabled={!isMyTurn}
              onClick={() => pickFromHand(tile)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
