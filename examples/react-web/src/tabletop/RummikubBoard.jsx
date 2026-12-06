import React, { useEffect, useRef, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { analyzeMeld, evaluateMeld, sortHand } from './rummikub';

const COLOR_LABEL = {
  red: '红',
  blue: '蓝',
  black: '黑',
  orange: '黄',
  joker: '鬼',
};

const RACK_COLS = 14;

function playTileSound(kind) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(
      kind === 'commit' ? 660 : kind === 'draw' ? 420 : 540,
      now,
    );
    osc.frequency.exponentialRampToValueAtTime(
      kind === 'commit' ? 880 : 320,
      now + 0.08,
    );
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
    window.setTimeout(() => ctx.close().catch(() => {}), 250);
  } catch {
    // 忽略音频异常
  }
}

function TileButton({
  tile,
  selected,
  onClick,
  disabled,
  inTable = false,
  draggable = false,
  onDragStart,
}) {
  return (
    <button
      type="button"
      draggable={draggable}
      onDragStart={onDragStart}
      className={`rk-tile-3d is-${tile.color}${selected ? ' is-selected' : ''}${inTable ? ' is-table' : ''}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={`${COLOR_LABEL[tile.color]}${tile.joker ? '鬼牌' : tile.num}`}
    >
      <span className="rk-tile-num">{tile.joker ? '☺' : tile.num}</span>
      <i className="rk-tile-dot" aria-hidden="true" />
    </button>
  );
}

function syncSlotsWithHand(prevSlots, hand, totalSlots) {
  const handMap = new Map(hand.map((t) => [t.id, t]));
  const next = Array(totalSlots).fill(null);
  const placed = new Set();

  // 尽量保留原有槽位位置
  for (let i = 0; i < Math.min(prevSlots.length, totalSlots); i++) {
    const t = prevSlots[i];
    if (t && handMap.has(t.id)) {
      next[i] = handMap.get(t.id);
      placed.add(t.id);
    }
  }
  // 新摸进来的牌填入空位
  let cursor = 0;
  for (const t of hand) {
    if (placed.has(t.id)) continue;
    while (cursor < next.length && next[cursor] !== null) cursor++;
    if (cursor < next.length) {
      next[cursor] = t;
    } else {
      next.push(t);
    }
    placed.add(t.id);
  }
  return next;
}

export function RummikubBoard({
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
  const isMyTurn =
    G.started &&
    !ctx.gameover &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId;

  const [rackRows, setRackRows] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('rk_rack_rows'));
      return saved === 3 ? 3 : 2;
    } catch {
      return 2;
    }
  });
  const [sortMode, setSortMode] = useState('custom'); // 'color' | 'num' | 'custom'
  const [arrangeMode, setArrangeMode] = useState(false); // 自由点选移动排序模式
  const [arrangeFromIdx, setArrangeFromIdx] = useState(null);
  const [dragPayload, setDragPayload] = useState(null);
  const [dragOverTarget, setDragOverTarget] = useState(null); // 'table' | number(groupIdx) | null

  const [draftTable, setDraftTable] = useState(G.table ?? []);
  const [rackSlots, setRackSlots] = useState(() =>
    syncSlotsWithHand([], me?.hand ?? [], 2 * RACK_COLS),
  );
  const [selectedHandIds, setSelectedHandIds] = useState(() => new Set());
  const [selectedTableItem, setSelectedTableItem] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [soundOn, setSoundOn] = useState(true);
  const prevSeqRef = useRef(G.actionSeq ?? 0);
  const timeoutClaimedRef = useRef(false);

  const minSlots = Math.max(rackRows * RACK_COLS, (me?.hand?.length ?? 0) + 4);
  const effectiveRows = Math.ceil(minSlots / RACK_COLS);
  const totalSlots = effectiveRows * RACK_COLS;

  useEffect(() => {
    setDraftTable(G.table ?? []);
    const baseHand = me?.hand ?? [];
    setRackSlots((prev) => syncSlotsWithHand(prev, baseHand, totalSlots));
    setSelectedHandIds(new Set());
    setSelectedTableItem(null);
    setArrangeFromIdx(null);
  }, [G.table, me?.hand, ctx.turn, G.started, totalSlots]);

  const currentDeadline =
    !ctx.gameover && ctx.currentPlayer != null
      ? G.actionDeadlines?.[String(ctx.currentPlayer)]
      : null;
  const endsAt = G.actionClock?.endsAt ?? currentDeadline ?? null;

  useEffect(() => {
    if (!G.started || ctx.gameover || !endsAt) return undefined;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [G.started, ctx.gameover, ctx.turn, endsAt]);

  useEffect(() => {
    const seq = G.actionSeq ?? 0;
    if (seq > prevSeqRef.current && soundOn) {
      playTileSound(G.lastAction?.includes('打出') ? 'commit' : 'draw');
    }
    prevSeqRef.current = seq;
  }, [G.actionSeq, G.lastAction, soundOn]);

  const secLeft =
    endsAt != null && !ctx.gameover
      ? Math.min(G.actionSeconds ?? 60, Math.max(0, Math.ceil((endsAt - now) / 1000)))
      : null;

  if (!G.started) {
    const curStep = G.actionSeconds ?? 60;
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
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
      >
        <div className="xq-lobby-time-box">
          <div className="xq-lobby-time-row">
            <span>回合限时</span>
            <div className="xq-time-pills">
              {[
                { val: 30, label: '30秒' },
                { val: 60, label: '60秒' },
                { val: 90, label: '90秒' },
                { val: 0, label: '不限' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={curStep === opt.val ? 'is-active' : ''}
                  disabled={String(playerID) !== '0' || !isConnected}
                  onClick={() => moves.setStepSeconds?.(opt.val)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </SharedGameLobby>
    );
  }

  function changeRackRows(rows) {
    setRackRows(rows);
    try {
      window.localStorage.setItem('rk_rack_rows', String(rows));
    } catch {
      // 忽略存储异常
    }
    const nextTotal = Math.max(rows * RACK_COLS, rackSlots.filter(Boolean).length);
    const currentTiles = rackSlots.filter(Boolean);
    setRackSlots((prev) => syncSlotsWithHand(prev, currentTiles, nextTotal));
  }

  function applySort(mode) {
    setSortMode(mode);
    setArrangeFromIdx(null);
    const currentTiles = sortHand(rackSlots.filter(Boolean), mode);
    const next = Array(totalSlots).fill(null);
    currentTiles.forEach((t, i) => {
      next[i] = t;
    });
    setRackSlots(next);
  }

  function swapRackSlots(fromIdx, toIdx) {
    if (fromIdx === toIdx || fromIdx == null || toIdx == null) return;
    setSortMode('custom');
    setRackSlots((prev) => {
      const next = [...prev];
      const temp = next[fromIdx] ?? null;
      next[fromIdx] = next[toIdx] ?? null;
      next[toIdx] = temp;
      return next;
    });
  }

  function handleDropToTable(targetGroupIdx) {
    if (!isMyTurn || !dragPayload) return;
    if (dragPayload.source === 'rack') {
      const batch =
        selectedHandIds.has(dragPayload.tile.id) && selectedHandIds.size > 1
          ? rackSlots.filter((t) => t && selectedHandIds.has(t.id))
          : [dragPayload.tile];
      const batchIdSet = new Set(batch.map((t) => t.id));
      const nextSlots = rackSlots.map((t) =>
        t && batchIdSet.has(t.id) ? null : t,
      );
      const nextTable = draftTable.map((g) => [...g]);
      if (targetGroupIdx === 'new') {
        const res = analyzeMeld(batch);
        nextTable.push(res ? res.sorted : batch);
      } else {
        if (!me.brokenIce && targetGroupIdx < G.table.length) return;
        const merged = [...nextTable[targetGroupIdx], ...batch];
        const res = analyzeMeld(merged);
        nextTable[targetGroupIdx] = res ? res.sorted : merged;
      }
      setDraftTable(nextTable.filter((g) => g.length > 0));
      setRackSlots(nextSlots);
      setSelectedHandIds(new Set());
      if (soundOn) playTileSound('place');
    } else if (dragPayload.source === 'table') {
      const { groupIdx, tile } = dragPayload;
      if (groupIdx === targetGroupIdx) return;
      if (!me.brokenIce && groupIdx < G.table.length) return;
      if (
        targetGroupIdx !== 'new' &&
        !me.brokenIce &&
        targetGroupIdx < G.table.length
      ) {
        return;
      }
      let nextTable = draftTable.map((g) => [...g]);
      nextTable[groupIdx] = nextTable[groupIdx].filter((t) => t.id !== tile.id);
      if (targetGroupIdx === 'new') {
        nextTable.push([tile]);
      } else {
        const merged = [...nextTable[targetGroupIdx], tile];
        const res = analyzeMeld(merged);
        nextTable[targetGroupIdx] = res ? res.sorted : merged;
      }
      setDraftTable(nextTable.filter((g) => g.length > 0));
      setSelectedTableItem(null);
      if (soundOn) playTileSound('place');
    }
    setDragPayload(null);
    setDragOverTarget(null);
  }

  function handleDropToRackSlot(slotIdx) {
    if (!dragPayload) return;
    if (dragPayload.source === 'rack') {
      swapRackSlots(dragPayload.slotIdx, slotIdx);
    } else if (dragPayload.source === 'table' && isMyTurn) {
      const { groupIdx, tile } = dragPayload;
      if (!me.hand.some((t) => t.id === tile.id)) {
        setDragPayload(null);
        return;
      }
      const nextTable = draftTable
        .map((g, idx) =>
          idx === groupIdx ? g.filter((t) => t.id !== tile.id) : g,
        )
        .filter((g) => g.length > 0);
      setDraftTable(nextTable);
      setRackSlots((prev) => {
        const next = [...prev];
        if (!next[slotIdx]) {
          next[slotIdx] = tile;
        } else {
          const emptyIdx = next.findIndex((x) => x === null);
          if (emptyIdx >= 0) next[emptyIdx] = tile;
          else next.push(tile);
        }
        return next;
      });
      setSelectedTableItem(null);
      if (soundOn) playTileSound('place');
    }
    setDragPayload(null);
    setDragOverTarget(null);
  }

  function resetDraft() {
    setDraftTable(G.table ?? []);
    const baseHand = me?.hand ?? [];
    setRackSlots((prev) => syncSlotsWithHand(prev, baseHand, totalSlots));
    setSelectedHandIds(new Set());
    setSelectedTableItem(null);
    setArrangeFromIdx(null);
  }

  function handleSlotClick(slotIdx, tile) {
    // 非自己回合，或者开启了「自由排序」模式时，点击直接用于牌架自定义排序
    if (!isMyTurn || arrangeMode) {
      if (arrangeFromIdx === null) {
        if (tile) setArrangeFromIdx(slotIdx);
      } else {
        swapRackSlots(arrangeFromIdx, slotIdx);
        setArrangeFromIdx(null);
      }
      return;
    }

    if (!tile) return;
    setSelectedTableItem(null);
    setSelectedHandIds((prev) => {
      const next = new Set(prev);
      if (next.has(tile.id)) next.delete(tile.id);
      else next.add(tile.id);
      return next;
    });
  }

  function pickFromTable(groupIdx, tile) {
    if (!isMyTurn || arrangeMode) return;
    if (!me.brokenIce && groupIdx < G.table.length) return;
    setSelectedHandIds(new Set());
    setSelectedTableItem((prev) =>
      prev?.tile.id === tile.id ? null : { groupIdx, tile },
    );
  }

  function placeSelectedInto(targetGroupIdx) {
    if (!isMyTurn) return;
    if (selectedHandIds.size > 0) {
      const moving = rackSlots.filter((t) => t && selectedHandIds.has(t.id));
      const nextSlots = rackSlots.map((t) =>
        t && selectedHandIds.has(t.id) ? null : t,
      );
      const nextTable = draftTable.map((g) => [...g]);
      if (targetGroupIdx === 'new') {
        const res = analyzeMeld(moving);
        nextTable.push(res ? res.sorted : moving);
      } else {
        const merged = [...nextTable[targetGroupIdx], ...moving];
        const res = analyzeMeld(merged);
        nextTable[targetGroupIdx] = res ? res.sorted : merged;
      }
      setDraftTable(nextTable.filter((g) => g.length > 0));
      setRackSlots(nextSlots);
      setSelectedHandIds(new Set());
      if (soundOn) playTileSound('place');
      return;
    }

    if (selectedTableItem) {
      const { groupIdx, tile } = selectedTableItem;
      let nextTable = draftTable.map((g) => [...g]);
      nextTable[groupIdx] = nextTable[groupIdx].filter((t) => t.id !== tile.id);
      if (targetGroupIdx === 'new') {
        nextTable.push([tile]);
      } else {
        const merged = [...nextTable[targetGroupIdx], tile];
        const res = analyzeMeld(merged);
        nextTable[targetGroupIdx] = res ? res.sorted : merged;
      }
      nextTable = nextTable.filter((g) => g.length > 0);
      setDraftTable(nextTable);
      setSelectedTableItem(null);
      if (soundOn) playTileSound('place');
    }
  }

  function returnTableTileToHand() {
    if (!isMyTurn || !selectedTableItem) return;
    const { groupIdx, tile } = selectedTableItem;
    if (!me.hand.some((t) => t.id === tile.id)) return;
    const nextTable = draftTable
      .map((g, idx) =>
        idx === groupIdx ? g.filter((t) => t.id !== tile.id) : g,
      )
      .filter((g) => g.length > 0);
    setDraftTable(nextTable);
    setRackSlots((prev) => {
      const next = [...prev];
      const emptyIdx = next.findIndex((x) => x === null);
      if (emptyIdx >= 0) next[emptyIdx] = tile;
      else next.push(tile);
      return next;
    });
    setSelectedTableItem(null);
  }

  const draftHandTiles = rackSlots.filter(Boolean);
  const hasSelection = selectedHandIds.size > 0 || Boolean(selectedTableItem);
  const playedCount = (me?.hand.length ?? 0) - draftHandTiles.length;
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
    <div className="mg-board-wrap rk-arena">
      <div className="mg-status-bar">
        <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
          {isConnected ? '在线' : '重连中'}
        </span>
        <span className="mg-status-text">
          {ctx.gameover
            ? '对局已结束'
            : `轮到 ${playerNameFromMatch(matchData, ctx.currentPlayer)}`}
        </span>
        {secLeft != null && (
          <span
            className={`mg-pill ${secLeft <= 10 ? 'is-danger' : 'is-gold'}`}
          >
            ⏰ {String(Math.floor(secLeft / 60)).padStart(2, '0')}:
            {String(secLeft % 60).padStart(2, '0')}
          </span>
        )}
        <span className="mg-pill">牌库 {G.poolCount} 张</span>
        {!me?.brokenIce && (
          <span className="mg-pill is-warn">未破冰 (需≥30分)</span>
        )}
        <button
          type="button"
          className="xq-sound-btn"
          onClick={() => setSoundOn((v) => !v)}
          title={soundOn ? '静音' : '开启音效'}
        >
          {soundOn ? '🔊' : '🔇'}
        </button>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
      />

      <div className="rk-players-grid">
        {G.players.map((p) => {
          const isTurn = !ctx.gameover && String(ctx.currentPlayer) === p.id;
          const isAfk = G.afkPlayers?.includes(p.id);
          const poopCount = G.timeoutCounts?.[p.id] ?? 0;
          const seatDeadline = !ctx.gameover ? G.actionDeadlines?.[p.id] : null;
          const seatSec =
            seatDeadline != null
              ? Math.min(
                  G.actionSeconds ?? 60,
                  Math.max(0, Math.ceil((seatDeadline - now) / 1000)),
                )
              : null;
          return (
            <div
              key={p.id}
              className={`rk-player-seat${isTurn ? ' is-current' : ''}${p.id === myId ? ' is-self' : ''}${isAfk ? ' is-afk' : ''}`}
            >
              <div className="rk-seat-top">
                <span className="splendor-player-name-main">
                  <strong className="splendor-player-name-text">
                    {playerNameFromMatch(matchData, p.id)}
                    {p.id === myId ? '·你' : ''}
                  </strong>
                  {poopCount > 0 && (
                    <em
                      className="splendor-player-timeout-poop"
                      title={`超时 ${poopCount} 次`}
                      aria-label={`超时 ${poopCount} 次`}
                    >
                      {'💩'.repeat(Math.min(5, poopCount))}
                    </em>
                  )}
                </span>
                {seatSec != null && (
                  <span
                    className={`splendor-mobile-clock is-compact${seatSec <= 10 ? ' is-danger' : ''}`}
                  >
                    ⏰ {String(Math.floor(seatSec / 60)).padStart(2, '0')}:
                    {String(seatSec % 60).padStart(2, '0')}
                  </span>
                )}
              </div>
              <div className="rk-seat-count">
                <span>余牌 {p.handCount} 张</span>
                <span className={`rk-ice-tag ${isAfk ? 'is-afk' : p.brokenIce ? 'is-done' : ''}`}>
                  {isAfk ? '已跳过' : p.brokenIce ? '已破冰' : '未破冰'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <section
        className={`rk-felt-table${dragOverTarget === 'table' ? ' is-drag-over' : ''}`}
        aria-label="公共牌桌"
        onDragOver={(e) => {
          if (!isMyTurn || !dragPayload) return;
          e.preventDefault();
          setDragOverTarget('table');
        }}
        onDragLeave={() => {
          if (dragOverTarget === 'table') setDragOverTarget(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          handleDropToTable('new');
        }}
      >
        <div className="rk-felt-header">
          <span className="rk-felt-title">
            {G.lastAction || '可直接拖拽手牌到桌面出牌（支持多选）'}
          </span>
          {isMyTurn && hasSelection && !arrangeMode && (
            <div className="rk-quick-tools">
              <button
                type="button"
                className="mg-btn is-gold"
                onClick={() => placeSelectedInto('new')}
              >
                + 组成新牌组 ({selectedHandIds.size || 1})
              </button>
              {selectedTableItem &&
                me.hand.some((t) => t.id === selectedTableItem.tile.id) && (
                  <button
                    type="button"
                    className="mg-btn"
                    onClick={returnTableTileToHand}
                  >
                    拿回牌架
                  </button>
                )}
            </div>
          )}
        </div>

        <div className="rk-felt-groups">
          {draftTable.length === 0 && (
            <div
              className={`rk-felt-empty${hasSelection && isMyTurn ? ' is-tap-ready' : ''}`}
              onClick={() => {
                if (isMyTurn && hasSelection && !arrangeMode) {
                  placeSelectedInto('new');
                }
              }}
            >
              {isMyTurn
                ? hasSelection
                  ? '点击这里把选中的牌放到桌面组成新牌组'
                  : '直接把下方手牌拖到桌面，或点选多张后点这里出牌'
                : '牌桌空置中，等待玩家破冰出牌…'}
            </div>
          )}
          {draftTable.map((group, gIdx) => {
            const res = analyzeMeld(group);
            const valid = Boolean(res);
            const locked = !me.brokenIce && gIdx < G.table.length;
            return (
              <div
                key={gIdx}
                className={`rk-meld-box${valid ? ' is-valid' : ' is-invalid'}${locked ? ' is-locked' : ''}${dragOverTarget === gIdx ? ' is-drag-over' : ''}`}
                onDragOver={(e) => {
                  if (!isMyTurn || !dragPayload || locked) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverTarget(gIdx);
                }}
                onDragLeave={() => {
                  if (dragOverTarget === gIdx) setDragOverTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleDropToTable(gIdx);
                }}
              >
                <div className="rk-meld-tiles">
                  {group.map((tile) => (
                    <TileButton
                      key={tile.id}
                      tile={tile}
                      inTable
                      draggable={isMyTurn && !locked && !arrangeMode}
                      onDragStart={() =>
                        setDragPayload({ source: 'table', groupIdx: gIdx, tile })
                      }
                      selected={selectedTableItem?.tile.id === tile.id}
                      disabled={!isMyTurn || locked || arrangeMode}
                      onClick={() => pickFromTable(gIdx, tile)}
                    />
                  ))}
                  {isMyTurn && hasSelection && !locked && !arrangeMode && (
                    <button
                      type="button"
                      className="rk-add-here-btn"
                      onClick={() => placeSelectedInto(gIdx)}
                      title="放入此牌组"
                    >
                      +
                    </button>
                  )}
                </div>
                {(!valid || (!me.brokenIce && gIdx >= G.table.length)) && (
                  <small className="rk-meld-badge">
                    {valid ? `${res.score}分` : '未成组'}
                  </small>
                )}
              </div>
            );
          })}
          {draftTable.length > 0 && isMyTurn && hasSelection && !arrangeMode && (
            <button
              type="button"
              className="rk-new-meld-drop"
              onClick={() => placeSelectedInto('new')}
            >
              + 放到新牌组
            </button>
          )}
        </div>
      </section>

      <section className="rk-wood-rack" aria-label="我的木质牌架">
        <div className="rk-rack-top">
          <div className="rk-rack-title">
            <strong>我的牌架（{draftHandTiles.length} 张）</strong>
            <div className="rk-sort-pills">
              <button
                type="button"
                className={rackRows === 2 ? 'is-active' : ''}
                onClick={() => changeRackRows(2)}
                title="切换为 2 排牌架"
              >
                2 排
              </button>
              <button
                type="button"
                className={rackRows === 3 ? 'is-active' : ''}
                onClick={() => changeRackRows(3)}
                title="切换为 3 排牌架"
              >
                3 排
              </button>
              <button
                type="button"
                className={sortMode === 'color' ? 'is-active' : ''}
                onClick={() => applySort('color')}
                title="按同色顺子理牌"
              >
                789 理牌
              </button>
              <button
                type="button"
                className={sortMode === 'num' ? 'is-active' : ''}
                onClick={() => applySort('num')}
                title="按同数字群组理牌"
              >
                777 理牌
              </button>
              <button
                type="button"
                className={arrangeMode || !isMyTurn ? 'is-active' : ''}
                onClick={() => {
                  setArrangeMode((v) => !v);
                  setArrangeFromIdx(null);
                  setSelectedHandIds(new Set());
                }}
                title="点击或拖拽牌到任意空槽/牌位自定义排序"
              >
                ↕ {arrangeMode || !isMyTurn ? '自定义排序中' : '自定义排序'}
              </button>
            </div>
          </div>

          {isMyTurn && (
            <div className="rk-rack-actions">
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
                    draftHandTiles.map((t) => t.id),
                  )
                }
              >
                确认出牌
                {!me.brokenIce && playedCount > 0 ? ` (${newMeldPoints}/30分)` : ''}
              </button>
            </div>
          )}
        </div>

        {arrangeMode && (
          <div className="rk-arrange-hint">
            点击两张牌/空槽或直接拖拽即可调整位置
          </div>
        )}

        <div className="rk-rack-rows">
          {Array.from({ length: effectiveRows }, (_, rowIdx) => (
            <div key={rowIdx} className="rk-rack-row-ledge">
              {Array.from({ length: RACK_COLS }, (_, colIdx) => {
                const slotIdx = rowIdx * RACK_COLS + colIdx;
                const tile = rackSlots[slotIdx] ?? null;
                const isArrangeSel = arrangeFromIdx === slotIdx;
                const isPlaySel = tile && selectedHandIds.has(tile.id);
                return (
                  <div
                    key={slotIdx}
                    className={`rk-rack-slot${tile ? ' has-tile' : ' is-empty'}${isArrangeSel ? ' is-arrange-src' : ''}`}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropToRackSlot(slotIdx);
                    }}
                    onClick={() => {
                      if (!tile && (arrangeMode || !isMyTurn)) {
                        handleSlotClick(slotIdx, null);
                      }
                    }}
                  >
                    {tile ? (
                      <TileButton
                        tile={tile}
                        draggable
                        onDragStart={() =>
                          setDragPayload({ source: 'rack', slotIdx, tile })
                        }
                        selected={isPlaySel || isArrangeSel}
                        onClick={() => handleSlotClick(slotIdx, tile)}
                      />
                    ) : (
                      <span className="rk-slot-placeholder" aria-hidden="true" />
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
