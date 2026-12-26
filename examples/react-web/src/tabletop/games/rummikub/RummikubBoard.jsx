import React, { useEffect, useRef, useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import { VoiceSpeakerBadge } from '../../shared/VoiceSpeakerBadge';
import {
  analyzeMeld,
  evaluateMeld,
  smartArrangePlay,
  sortHand,
} from './rummikub';
import { getGameAudioVolume } from '../../gameAudioMix';

const COLOR_LABEL = {
  red: '红',
  blue: '蓝',
  black: '黑',
  orange: '绿',
  joker: '鬼',
};

function playTileSound(kind) {
  const mix = getGameAudioVolume(1);
  if (!mix) return;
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
    gain.gain.setValueAtTime(0.06 * mix, now);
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
  onPointerDown,
}) {
  return (
    <button
      type="button"
      onPointerDown={onPointerDown}
      className={`rk-tile-3d is-${tile.color}${selected ? ' is-selected' : ''}${inTable ? ' is-table' : ''}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={`${COLOR_LABEL[tile.color]}${tile.joker ? '鬼牌' : tile.num}`}
    >
      <span className="rk-tile-num">{tile.joker ? '☺' : tile.num}</span>
    </button>
  );
}

function syncCompactHand(prevTiles, hand) {
  const handMap = new Map(hand.map((t) => [t.id, t]));
  const next = [];
  const placed = new Set();

  // 尽量保留原有相对顺序
  for (const t of prevTiles) {
    if (t && handMap.has(t.id)) {
      next.push(handMap.get(t.id));
      placed.add(t.id);
    }
  }
  // 新摸进来的牌追加到末尾
  for (const t of hand) {
    if (!placed.has(t.id)) {
      next.push(t);
      placed.add(t.id);
    }
  }
  return next;
}

const realTiles = (group) => (group || []).filter((t) => t && !t._isPlaceholder);

function removeTileFromGroup(group, tileId, keepGap) {
  if (!keepGap) return group.filter((t) => t.id !== tileId);
  return group.map((t) =>
    t.id === tileId
      ? {
          id: `__gap_${tileId}_${Math.random().toString(36).slice(2, 7)}`,
          _isPlaceholder: true,
        }
      : t,
  );
}

function insertTilesIntoGroup(group, incoming) {
  const next = [...group];
  const rest = [];
  for (const tile of incoming) {
    const gapIdx = next.findIndex((t) => t._isPlaceholder);
    if (gapIdx >= 0) {
      next[gapIdx] = tile;
    } else {
      rest.push(tile);
    }
  }
  return [...next, ...rest];
}

function mergeTableKeepingOrder(prevDraft, serverTable) {
  if (!Array.isArray(serverTable) || serverTable.length === 0) return [];
  if (!Array.isArray(prevDraft) || prevDraft.length === 0) return serverTable;

  // 为服务端每个牌组建立签名和 ID 集合，优先按玩家本地调整后的位置顺序保留
  const remaining = serverTable.map((group, idx) => ({
    idx,
    group,
    sig: group.map((t) => t.id).sort().join(','),
    idSet: new Set(group.map((t) => t.id)),
  }));
  const used = new Set();

  // 第一轮：精确匹配同签名牌组，完全保持玩家排好的网格下标位置（含空方格占位）
  const ordered = new Array(prevDraft.length).fill(null).map(() => []);
  for (let i = 0; i < prevDraft.length; i++) {
    const cleanOld = realTiles(prevDraft[i]);
    if (cleanOld.length === 0) continue;
    const oldSig = cleanOld.map((t) => t.id).sort().join(',');
    const match = remaining.find((item) => !used.has(item.idx) && item.sig === oldSig);
    if (match) {
      ordered[i] = match.group;
      used.add(match.idx);
    } else {
      const oldIds = cleanOld.map((t) => t.id);
      const partial = remaining.find(
        (item) =>
          !used.has(item.idx) &&
          oldIds.filter((id) => item.idSet.has(id)).length >= Math.min(2, oldIds.length),
      );
      if (partial) {
        ordered[i] = partial.group;
        used.add(partial.idx);
      }
    }
  }

  // 新出现的牌组优先填入靠前的空方格，不足再追加到末尾
  for (const item of remaining) {
    if (!used.has(item.idx)) {
      const emptyIdx = ordered.findIndex((g) => g.length === 0);
      if (emptyIdx >= 0) {
        ordered[emptyIdx] = item.group;
      } else {
        ordered.push(item.group);
      }
    }
  }
  return ordered;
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
  onRematch,
  rematchBusy,
  rematchError,
}) {
  const myId = String(playerID);
  const me = G.players[Number(myId)];
  const isMyTurn =
    G.started &&
    !ctx.gameover &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId;

  const [sortMode, setSortMode] = useState('custom'); // 'color' | 'num' | 'custom'
  const [dragPayload, setDragPayload] = useState(null);
  const [dragOverTarget, setDragOverTarget] = useState(null); // 'table' | number(groupIdx) | null

  const [draftTable, setDraftTable] = useState(G.table ?? []);
  const [rackSlots, setRackSlots] = useState(() =>
    syncCompactHand([], me?.hand ?? []),
  );
  const [selectedHandIds, setSelectedHandIds] = useState(() => new Set());
  const [selectedTableItem, setSelectedTableItem] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [soundOn, setSoundOn] = useState(true);
  const [smartHint, setSmartHint] = useState('');
  const [ghostDrag, setGhostDrag] = useState(null);
  const [historyStack, setHistoryStack] = useState([]);
  const [showBuffer, setShowBuffer] = useState(false);
  const [bufferGroups, setBufferGroups] = useState([]);
  const [freeGroupMove, setFreeGroupMove] = useState(false);
  const [tableLocked, setTableLocked] = useState(true);
  const [gridCols, setGridCols] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('rk-grid-cols'));
      return [3, 4, 5, 6, 7, 8].includes(saved) ? saved : 4;
    } catch {
      return 4;
    }
  });
  const [rowCols, setRowCols] = useState(() => {
    try {
      const raw = window.localStorage.getItem('rk-row-cols');
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const updateGridCols = (cols) => {
    setGridCols(cols);
    setRowCols([]);
    try {
      window.localStorage.setItem('rk-grid-cols', String(cols));
      window.localStorage.removeItem('rk-row-cols');
    } catch {
      // 忽略存储限制
    }
  };
  const updateRowCol = (rowIdx, cols) => {
    setRowCols((prev) => {
      const next = [...prev];
      while (next.length <= rowIdx) next.push(gridCols);
      next[rowIdx] = cols;
      try {
        window.localStorage.setItem('rk-row-cols', JSON.stringify(next));
      } catch {
        // 忽略存储限制
      }
      return next;
    });
  };
  const [turnBannerVisible, setTurnBannerVisible] = useState(false);
  const prevMyTurnRef = useRef(false);
  const [layoutMode, setLayoutMode] = useState(() => {
    try {
      const saved = window.localStorage.getItem('rk-layout-mode');
      return saved === 'classic' ? 'classic' : 'round';
    } catch {
      return 'round';
    }
  });
  const [showDropPad, setShowDropPad] = useState(() => {
    try {
      return window.localStorage.getItem('rk-hide-drop-pad') !== '1';
    } catch {
      return true;
    }
  });
  const toggleLayoutMode = () => {
    setLayoutMode((prev) => {
      const next = prev === 'round' ? 'classic' : 'round';
      try {
        window.localStorage.setItem('rk-layout-mode', next);
      } catch {
        // 忽略存储限制
      }
      return next;
    });
  };
  const toggleDropPad = () => {
    setShowDropPad((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('rk-hide-drop-pad', next ? '0' : '1');
      } catch {
        // 忽略存储限制
      }
      return next;
    });
  };
  const prevSeqRef = useRef(G.actionSeq ?? 0);
  const timeoutClaimedRef = useRef(false);
  const pointerDragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const dropHandlersRef = useRef(null);

  const serverTableSig = (G.table ?? [])
    .map((g) => (g ?? []).map((t) => t.id).join(','))
    .join('|');
  const serverHandSig = (me?.hand ?? []).map((t) => t.id).join(',');

  useEffect(() => {
    const nextTable = G.table ?? [];
    setDraftTable((prevDraft) => mergeTableKeepingOrder(prevDraft, nextTable));
    const baseHand = me?.hand ?? [];
    const handMap = new Map(baseHand.map((t) => [t.id, t]));
    const tableTileIds = new Set(nextTable.flat().map((t) => t.id));
    setBufferGroups((prevBuf) => {
      const nextBuf = prevBuf
        .map((g) =>
          g
            .map((t) => {
              if (t._borrowedFromTable) {
                return tableTileIds.has(t.id) ? t : null;
              }
              return handMap.get(t.id) ?? null;
            })
            .filter(Boolean),
        )
        .filter((g) => g.length > 0);
      const bufHandIds = new Set(
        nextBuf
          .flat()
          .filter((t) => !t._borrowedFromTable)
          .map((t) => t.id),
      );
      setRackSlots((prevRack) =>
        syncCompactHand(
          prevRack,
          baseHand.filter((t) => !bufHandIds.has(t.id)),
        ),
      );
      return nextBuf;
    });
    setSelectedHandIds(new Set());
    setSelectedTableItem(null);
    setSmartHint('');
    setHistoryStack([]);
  }, [serverTableSig, serverHandSig, ctx.turn, G.started]);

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
    if (isMyTurn && !prevMyTurnRef.current) {
      setTurnBannerVisible(true);
      if (soundOn) playTileSound('commit');
      const timer = window.setTimeout(() => setTurnBannerVisible(false), 2000);
      prevMyTurnRef.current = true;
      return () => window.clearTimeout(timer);
    }
    if (!isMyTurn) {
      prevMyTurnRef.current = false;
      setTurnBannerVisible(false);
    }
    return undefined;
  }, [isMyTurn, soundOn]);

  const totalActionMs = Math.max(1, (G.actionSeconds ?? 60) * 1000);
  const turnRemainMs =
    G.started && !ctx.gameover && endsAt != null
      ? Math.max(0, endsAt - now)
      : null;
  const turnProgress =
    turnRemainMs != null
      ? (() => {
          const pct = Math.max(
            0,
            Math.min(100, (turnRemainMs / totalActionMs) * 100),
          );
          const sec = Math.ceil(turnRemainMs / 1000);
          const level = sec <= 10 ? 'danger' : sec <= 20 ? 'warn' : 'ok';
          return { pct, level };
        })()
      : null;

  useEffect(() => {
    const seq = G.actionSeq ?? 0;
    if (seq > prevSeqRef.current && soundOn) {
      playTileSound(G.lastAction?.includes('打出') ? 'commit' : 'draw');
    }
    prevSeqRef.current = seq;
  }, [G.actionSeq, G.lastAction, soundOn]);

  useEffect(() => {
    function detectTarget(x, y) {
      const el = document.elementFromPoint(x, y);
      if (!el) return null;
      const meldEl = el.closest('[data-drop-meld]');
      if (meldEl) {
        return { kind: 'meld', groupIdx: Number(meldEl.dataset.dropMeld) };
      }
      const bufEl = el.closest('[data-drop-buffer]');
      if (bufEl) {
        const raw = bufEl.dataset.dropBuffer;
        return { kind: 'buffer', bufIdx: raw === 'new' ? 'new' : Number(raw) };
      }
      const rackEl = el.closest('[data-drop-rack]');
      if (rackEl) {
        return { kind: 'rack', slotIdx: Number(rackEl.dataset.dropRack) };
      }
      const tableEl = el.closest('[data-drop-table]');
      if (tableEl) {
        return { kind: 'table' };
      }
      return null;
    }

    function onPointerMove(e) {
      const d = pointerDragRef.current;
      if (!d) return;
      const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      if (!d.active) {
        if (dist < 8) return;
        d.active = true;
        setDragPayload(d.payload);
      }
      const handlers = dropHandlersRef.current;
      const count =
        d.payload.count ??
        (d.payload.source === 'rack' &&
        handlers?.selectedHandIds?.has(d.payload.tile.id) &&
        handlers.selectedHandIds.size > 1
          ? handlers.selectedHandIds.size
          : 1);
      setGhostDrag({
        tile: d.payload.tile,
        count,
        x: e.clientX,
        y: e.clientY,
      });

      const target = detectTarget(e.clientX, e.clientY);
      if (target?.kind === 'meld') {
        setDragOverTarget(target.groupIdx);
      } else if (target?.kind === 'buffer') {
        setDragOverTarget(`buf:${target.bufIdx}`);
      } else if (target?.kind === 'table') {
        setDragOverTarget('table');
      } else {
        setDragOverTarget(null);
      }
    }

    function onPointerUp(e) {
      const d = pointerDragRef.current;
      if (!d) return;
      pointerDragRef.current = null;
      if (d.active) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);
        const target = detectTarget(e.clientX, e.clientY);
        const handlers = dropHandlersRef.current;
        if (target && handlers) {
          if (target.kind === 'meld') {
            handlers.handleDropToTable(target.groupIdx, d.payload);
          } else if (target.kind === 'buffer') {
            handlers.handleDropToBuffer(target.bufIdx, d.payload);
          } else if (target.kind === 'table') {
            handlers.handleDropToTable('new', d.payload);
          } else if (target.kind === 'rack') {
            handlers.handleDropToRackSlot(target.slotIdx, d.payload);
          }
        }
      }
      setGhostDrag(null);
      setDragPayload(null);
      setDragOverTarget(null);
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const secLeft =
    endsAt != null && !ctx.gameover
      ? Math.min(G.actionSeconds ?? 60, Math.max(0, Math.ceil((endsAt - now) / 1000)))
      : null;

  if (!G.started) {
    const curStep = G.actionSeconds ?? 60;
    return (
      <SharedGameLobby
        title="拉密（以色列麻将）"
        subtitle="2–4 人 · 破冰需 30 分，先出完手牌获胜。牌库空后全员连续跳过，余分最低者胜，同分并列，鬼牌每张 30 分。"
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
          <div className="xq-lobby-time-row">
            <span>智能理牌次数</span>
            <div className="xq-time-pills">
              {[
                { val: 3, label: '3次' },
                { val: 5, label: '5次' },
                { val: 10, label: '10次' },
                { val: 20, label: '20次' },
                { val: 0, label: '不限次' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={(G.smartArrangeLimit ?? 0) === opt.val ? 'is-active' : ''}
                  disabled={String(playerID) !== '0' || !isConnected}
                  onClick={() => moves.setSmartArrangeLimit?.(opt.val)}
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

  function applySort(mode) {
    setSortMode(mode);
    setRackSlots((prev) => sortHand(prev.filter(Boolean), mode));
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

  function handleDropToTable(targetGroupIdx, payloadOverride) {
    const activePayload = payloadOverride ?? dragPayload;
    if (!activePayload) return;
    if (activePayload.source === 'meld-group') {
      if (!freeGroupMove) return;
      const fromIdx = activePayload.groupIdx;
      const nextTable = draftTable.map((g) => [...g]);
      if (targetGroupIdx === 'new') {
        const moved = nextTable[fromIdx];
        if (!moved || moved.length === 0) return;
        nextTable[fromIdx] = [];
        nextTable.push(moved);
      } else if (
        Number.isInteger(targetGroupIdx) &&
        targetGroupIdx !== fromIdx &&
        targetGroupIdx >= 0
      ) {
        while (nextTable.length <= targetGroupIdx) {
          nextTable.push([]);
        }
        const tmp = nextTable[fromIdx] ?? [];
        nextTable[fromIdx] = nextTable[targetGroupIdx] ?? [];
        nextTable[targetGroupIdx] = tmp;
      } else {
        setDragPayload(null);
        setDragOverTarget(null);
        return;
      }
      if (isMyTurn) pushUndoSnapshot();
      setDraftTable(nextTable);
      if (soundOn) playTileSound('place');
      setDragPayload(null);
      setDragOverTarget(null);
      return;
    }
    if (!isMyTurn) return;
    if (activePayload.source === 'rack') {
      const batch =
        selectedHandIds.has(activePayload.tile.id) && selectedHandIds.size > 1
          ? rackSlots.filter((t) => t && selectedHandIds.has(t.id))
          : [activePayload.tile];
      const batchIdSet = new Set(batch.map((t) => t.id));
      const nextSlots = rackSlots.filter((t) => t && !batchIdSet.has(t.id));
      const nextTable = draftTable.map((g) => [...g]);
      if (targetGroupIdx === 'new') {
        if (tableLocked) {
          nextTable.push(batch);
        } else {
          const res = analyzeMeld(batch);
          nextTable.push(res ? res.sorted : batch);
        }
      } else {
        if (!me.brokenIce && targetGroupIdx < G.table.length) return;
        const merged = tableLocked
          ? insertTilesIntoGroup(nextTable[targetGroupIdx], batch)
          : [...nextTable[targetGroupIdx], ...batch];
        if (tableLocked) {
          nextTable[targetGroupIdx] = merged;
        } else {
          const res = analyzeMeld(merged);
          nextTable[targetGroupIdx] = res ? res.sorted : merged;
        }
      }
      pushUndoSnapshot();
      setDraftTable(tableLocked ? nextTable : nextTable.filter((g) => g.length > 0));
      setRackSlots(nextSlots);
      setSelectedHandIds(new Set());
      if (soundOn) playTileSound('place');
    } else if (activePayload.source === 'table') {
      const { groupIdx, tile } = activePayload;
      if (groupIdx === targetGroupIdx) return;
      if (!me.brokenIce && groupIdx < G.table.length) return;
      if (
        targetGroupIdx !== 'new' &&
        !me.brokenIce &&
        targetGroupIdx < G.table.length
      ) {
        return;
      }
      const nextTable = draftTable.map((g) => [...g]);
      nextTable[groupIdx] = removeTileFromGroup(
        nextTable[groupIdx],
        tile.id,
        tableLocked,
      );
      if (targetGroupIdx === 'new') {
        nextTable.push([tile]);
      } else {
        const merged = tableLocked
          ? insertTilesIntoGroup(nextTable[targetGroupIdx], [tile])
          : [...nextTable[targetGroupIdx], tile];
        if (tableLocked) {
          nextTable[targetGroupIdx] = merged;
        } else {
          const res = analyzeMeld(merged);
          nextTable[targetGroupIdx] = res ? res.sorted : merged;
        }
      }
      pushUndoSnapshot();
      setDraftTable(tableLocked ? nextTable : nextTable.filter((g) => g.length > 0));
      setSelectedTableItem(null);
      if (soundOn) playTileSound('place');
    } else if (activePayload.source === 'buffer') {
      const { groupIdx, tile } = activePayload;
      if (targetGroupIdx !== 'new' && !me.brokenIce && targetGroupIdx < G.table.length) {
        return;
      }
      pushUndoSnapshot();
      const cleanTile = tile._borrowedFromTable
        ? (() => {
            const { _borrowedFromTable, ...rest } = tile;
            return rest;
          })()
        : tile;
      const nextBuf = bufferGroups
        .map((g, idx) =>
          idx === groupIdx ? g.filter((t) => t.id !== tile.id) : g,
        )
        .filter((g) => g.length > 0);
      const nextTable = draftTable.map((g) => [...g]);
      if (tile._borrowedFromTable) {
        for (let i = 0; i < nextTable.length; i++) {
          nextTable[i] = removeTileFromGroup(
            nextTable[i],
            cleanTile.id,
            tableLocked,
          );
        }
      }
      if (targetGroupIdx === 'new' || targetGroupIdx >= nextTable.length) {
        nextTable.push([cleanTile]);
      } else {
        const merged = tableLocked
          ? insertTilesIntoGroup(nextTable[targetGroupIdx], [cleanTile])
          : [...nextTable[targetGroupIdx], cleanTile];
        if (tableLocked) {
          nextTable[targetGroupIdx] = merged;
        } else {
          const res = analyzeMeld(merged);
          nextTable[targetGroupIdx] = res ? res.sorted : merged;
        }
      }
      setBufferGroups(nextBuf);
      setDraftTable(tableLocked ? nextTable : nextTable.filter((g) => g.length > 0));
      if (soundOn) playTileSound('place');
    }
    setDragPayload(null);
    setDragOverTarget(null);
  }

  function handleDropToBuffer(targetBufIdx, payloadOverride) {
    const activePayload = payloadOverride ?? dragPayload;
    if (!activePayload) return;
    if (activePayload.source === 'rack') {
      const batch =
        selectedHandIds.has(activePayload.tile.id) && selectedHandIds.size > 1
          ? rackSlots.filter((t) => t && selectedHandIds.has(t.id))
          : [activePayload.tile];
      const batchIdSet = new Set(batch.map((t) => t.id));
      pushUndoSnapshot();
      setRackSlots((prev) => prev.filter((t) => t && !batchIdSet.has(t.id)));
      setBufferGroups((prev) => {
        const next = prev.map((g) => [...g]);
        if (targetBufIdx === 'new' || targetBufIdx >= next.length) {
          const res = analyzeMeld(batch);
          next.push(res ? res.sorted : batch);
        } else {
          const merged = [...next[targetBufIdx], ...batch];
          const res = analyzeMeld(merged);
          next[targetBufIdx] = res ? res.sorted : merged;
        }
        return next.filter((g) => g.length > 0);
      });
      setSelectedHandIds(new Set());
      if (soundOn) playTileSound('place');
    } else if (activePayload.source === 'buffer') {
      const { groupIdx, tile } = activePayload;
      if (groupIdx === targetBufIdx) return;
      pushUndoSnapshot();
      setBufferGroups((prev) => {
        const next = prev.map((g) => [...g]);
        next[groupIdx] = next[groupIdx].filter((t) => t.id !== tile.id);
        if (targetBufIdx === 'new' || targetBufIdx >= next.length) {
          next.push([tile]);
        } else {
          const merged = [...next[targetBufIdx], tile];
          const res = analyzeMeld(merged);
          next[targetBufIdx] = res ? res.sorted : merged;
        }
        return next.filter((g) => g.length > 0);
      });
      if (soundOn) playTileSound('place');
    } else if (activePayload.source === 'table') {
      const { groupIdx, tile } = activePayload;
      const locked = !me?.brokenIce && groupIdx < G.table.length;
      if (locked) return;
      if (isMyTurn) {
        pushUndoSnapshot();
        setDraftTable((prev) =>
          prev.map((g, idx) =>
            idx === groupIdx
              ? removeTileFromGroup(g, tile.id, tableLocked)
              : g,
          ),
        );
        setBufferGroups((prev) => {
          const next = prev.map((g) => [...g]);
          if (targetBufIdx === 'new' || targetBufIdx >= next.length) {
            next.push([tile]);
          } else {
            const merged = [...next[targetBufIdx], tile];
            const res = analyzeMeld(merged);
            next[targetBufIdx] = res ? res.sorted : merged;
          }
          return next.filter((g) => g.length > 0);
        });
        setSelectedTableItem(null);
        if (soundOn) playTileSound('place');
      } else {
        // 对方回合：借用桌面牌到缓冲区做预组合演练，不改变公开牌桌
        const alreadyInBuf = bufferGroups.flat().some((t) => t.id === tile.id);
        if (alreadyInBuf) return;
        const previewTile = { ...tile, _borrowedFromTable: true };
        pushUndoSnapshot();
        setBufferGroups((prev) => {
          const next = prev.map((g) => [...g]);
          if (targetBufIdx === 'new' || targetBufIdx >= next.length) {
            next.push([previewTile]);
          } else {
            const merged = [...next[targetBufIdx], previewTile];
            const res = analyzeMeld(merged);
            next[targetBufIdx] = res ? res.sorted : merged;
          }
          return next.filter((g) => g.length > 0);
        });
        if (soundOn) playTileSound('place');
      }
    }
    setDragPayload(null);
    setDragOverTarget(null);
  }

  function playBufferGroupToTable(bufIdx) {
    if (!isMyTurn) return;
    const group = bufferGroups[bufIdx];
    if (!group || group.length === 0) return;
    pushUndoSnapshot();
    const borrowedIds = new Set(
      group.filter((t) => t._borrowedFromTable).map((t) => t.id),
    );
    const cleanGroup = group.map((t) => {
      if (!t._borrowedFromTable) return t;
      const { _borrowedFromTable, ...rest } = t;
      return rest;
    });
    const nextTable = draftTable.map((g) =>
      g.filter((t) => !borrowedIds.has(t.id)),
    );
    setDraftTable([...nextTable, cleanGroup]);
    setBufferGroups((prev) => prev.filter((_, idx) => idx !== bufIdx));
    if (soundOn) playTileSound('place');
  }

  function runSmartTableGroup() {
    const groups = draftTable
      .map((g) => realTiles(g))
      .filter((g) => g.length > 0)
      .map((g) => analyzeMeld(g)?.sorted ?? g);
    if (groups.length === 0) return;

    // 先按牌组张数归类（3张 -> 4张 -> 5张及以上），同长度内按同号群组/花色/起始点排序
    const sortedGroups = [...groups].sort((a, b) => {
      if (a.length !== b.length) return a.length - b.length;
      const a0 = a[0] ?? {};
      const b0 = b[0] ?? {};
      if ((a0.num ?? 99) !== (b0.num ?? 99)) return (a0.num ?? 99) - (b0.num ?? 99);
      return String(a0.color ?? '').localeCompare(String(b0.color ?? ''));
    });

    const colsForLen = (len) => {
      if (len <= 3) return 6;
      if (len === 4) return 4;
      return 3;
    };

    const nextRowCols = [];
    const nextTable = [];
    let cursor = 0;

    while (cursor < sortedGroups.length) {
      const targetCols = colsForLen(sortedGroups[cursor].length);
      nextRowCols.push(targetCols);
      const rowBucket = [];
      while (
        cursor < sortedGroups.length &&
        rowBucket.length < targetCols &&
        colsForLen(sortedGroups[cursor].length) >= targetCols
      ) {
        rowBucket.push(sortedGroups[cursor]);
        cursor++;
      }
      // 补齐该行末尾空方格，使下一行从行首对齐
      while (rowBucket.length < targetCols) {
        rowBucket.push([]);
      }
      nextTable.push(...rowBucket);
    }

    // 去掉末尾纯空方格（若非自由移组模式）或保留整齐行边界
    if (isMyTurn) pushUndoSnapshot();
    setRowCols(nextRowCols);
    try {
      window.localStorage.setItem('rk-row-cols', JSON.stringify(nextRowCols));
    } catch {
      // 忽略存储限制
    }
    setDraftTable(nextTable);
    setSmartHint(
      `已按牌组长度智能分行（短牌 ${nextRowCols.includes(6) ? '6组/行' : ''}${nextRowCols.includes(4) ? ' · 4张牌 4组/行' : ''}${nextRowCols.includes(3) ? ' · 长牌 3组/行' : ''}）`,
    );
    if (soundOn) playTileSound('place');
  }

  function clearBuffer() {
    const allBuf = bufferGroups.flat();
    if (allBuf.length === 0) return;
    pushUndoSnapshot();
    const ownBack = [];
    const tableBack = [];
    for (const t of allBuf) {
      if (t._borrowedFromTable) continue;
      if (myHandIdSet.has(t.id)) {
        ownBack.push(t);
      } else {
        tableBack.push(t);
      }
    }
    if (ownBack.length > 0) {
      setRackSlots((prev) => [...prev, ...ownBack]);
    }
    if (tableBack.length > 0) {
      setDraftTable((prev) => [...prev, tableBack]);
    }
    setBufferGroups([]);
    if (soundOn) playTileSound('place');
  }

  function handleDropToRackSlot(slotIdx, payloadOverride) {
    const activePayload = payloadOverride ?? dragPayload;
    if (!activePayload) return;
    if (activePayload.source === 'rack') {
      if (activePayload.slotIdx !== slotIdx) {
        pushUndoSnapshot();
        swapRackSlots(activePayload.slotIdx, slotIdx);
      }
    } else if (activePayload.source === 'buffer') {
      const { groupIdx, tile } = activePayload;
      const isOwnHandTile =
        !tile._borrowedFromTable && me?.hand?.some((t) => t.id === tile.id);
      if (!isOwnHandTile) {
        // 借用或来自桌面的牌不能放进手牌架，直接从缓冲区移除即可
        pushUndoSnapshot();
        setBufferGroups((prev) =>
          prev
            .map((g, idx) =>
              idx === groupIdx ? g.filter((t) => t.id !== tile.id) : g,
            )
            .filter((g) => g.length > 0),
        );
        if (!tile._borrowedFromTable && isMyTurn) {
          setDraftTable((prev) => [...prev, [tile]]);
        }
        setDragPayload(null);
        setDragOverTarget(null);
        return;
      }
      pushUndoSnapshot();
      setBufferGroups((prev) =>
        prev
          .map((g, idx) =>
            idx === groupIdx ? g.filter((t) => t.id !== tile.id) : g,
          )
          .filter((g) => g.length > 0),
      );
      setRackSlots((prev) => {
        const next = [...prev];
        if (slotIdx >= 0 && slotIdx <= next.length) {
          next.splice(slotIdx, 0, tile);
        } else {
          next.push(tile);
        }
        return next;
      });
      if (soundOn) playTileSound('place');
    } else if (activePayload.source === 'table' && isMyTurn) {
      const { groupIdx, tile } = activePayload;
      if (!me.hand.some((t) => t.id === tile.id)) {
        setDragPayload(null);
        return;
      }
      pushUndoSnapshot();
      const nextTable = draftTable.map((g, idx) =>
        idx === groupIdx ? removeTileFromGroup(g, tile.id, tableLocked) : g,
      );
      setDraftTable(nextTable);
      setRackSlots((prev) => {
        const next = [...prev];
        if (slotIdx >= 0 && slotIdx <= next.length) {
          next.splice(slotIdx, 0, tile);
        } else {
          next.push(tile);
        }
        return next;
      });
      setSelectedTableItem(null);
      if (soundOn) playTileSound('place');
    }
    setDragPayload(null);
    setDragOverTarget(null);
  }

  dropHandlersRef.current = {
    handleDropToTable,
    handleDropToRackSlot,
    handleDropToBuffer,
    isMyTurn,
    brokenIce: Boolean(me?.brokenIce),
    tableLen: G.table.length,
    selectedHandIds,
  };

  function startPointerDrag(e, payload) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerDragRef.current = {
      payload,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
    };
  }

  function pushUndoSnapshot(
    prevTable = draftTable,
    prevRack = rackSlots,
    prevBuf = bufferGroups,
  ) {
    setHistoryStack((prev) => [
      ...prev,
      {
        draftTable: prevTable.map((g) => [...g]),
        rackSlots: [...prevRack],
        bufferGroups: prevBuf.map((g) => [...g]),
      },
    ]);
  }

  function undoLastStep() {
    if (historyStack.length === 0) return;
    const last = historyStack[historyStack.length - 1];
    setHistoryStack((prev) => prev.slice(0, -1));
    setDraftTable(last.draftTable);
    setRackSlots(last.rackSlots);
    if (last.bufferGroups) setBufferGroups(last.bufferGroups);
    setSelectedHandIds(new Set());
    setSelectedTableItem(null);
    setSmartHint('');
  }

  const smartLimit = G.smartArrangeLimit ?? 0;
  const smartUsed = G.smartArrangeUsed?.[myId] ?? 0;
  const smartLeft =
    smartLimit > 0 ? Math.max(0, smartLimit - smartUsed) : null;

  function runSmartArrange() {
    if (!isMyTurn) return;
    if (smartLeft !== null && smartLeft <= 0) {
      setSmartHint(`本局智能理牌次数（${smartLimit}次）已用完`);
      return;
    }
    const cleanBase = draftTable
      .map((g) => realTiles(g))
      .filter((g) => g.length > 0);
    const res = smartArrangePlay(rackSlots, cleanBase, Boolean(me?.brokenIce));
    setSmartHint(res.message);
    if (res.playedCount > 0) {
      pushUndoSnapshot();
      setDraftTable((prevDraft) =>
        mergeTableKeepingOrder(prevDraft, res.nextTable),
      );
      setRackSlots(res.remainingHand);
      setSelectedHandIds(new Set());
      setSelectedTableItem(null);
      moves.useSmartArrange?.();
      if (soundOn) playTileSound('place');
    }
  }

  function resetDraft() {
    setDraftTable(G.table ?? []);
    const baseHand = me?.hand ?? [];
    const bufIds = new Set(bufferGroups.flat().map((t) => t.id));
    setRackSlots((prev) =>
      syncCompactHand(
        prev,
        baseHand.filter((t) => !bufIds.has(t.id)),
      ),
    );
    setSelectedHandIds(new Set());
    setSelectedTableItem(null);
    setSmartHint('');
    setHistoryStack([]);
  }

  function handleSlotClick(tile) {
    if (suppressClickRef.current || !isMyTurn || !tile) return;
    setSelectedTableItem(null);
    setSelectedHandIds((prev) => {
      const next = new Set(prev);
      if (next.has(tile.id)) next.delete(tile.id);
      else next.add(tile.id);
      return next;
    });
  }

  function pickFromTable(groupIdx, tile) {
    if (suppressClickRef.current || !isMyTurn) return;
    if (!me.brokenIce && groupIdx < G.table.length) return;
    setSelectedHandIds(new Set());
    setSelectedTableItem((prev) =>
      prev?.tile.id === tile.id ? null : { groupIdx, tile },
    );
  }

  function placeSelectedInto(targetGroupIdx) {
    if (!isMyTurn) return;
    if (selectedHandIds.size > 0) {
      pushUndoSnapshot();
      const moving = rackSlots.filter((t) => t && selectedHandIds.has(t.id));
      const nextSlots = rackSlots.filter((t) => t && !selectedHandIds.has(t.id));
      const nextTable = draftTable.map((g) => [...g]);
      if (targetGroupIdx === 'new') {
        nextTable.push(moving);
      } else {
        nextTable[targetGroupIdx] = tableLocked
          ? insertTilesIntoGroup(nextTable[targetGroupIdx], moving)
          : [...nextTable[targetGroupIdx], ...moving];
      }
      setDraftTable(tableLocked ? nextTable : nextTable.filter((g) => g.length > 0));
      setRackSlots(nextSlots);
      setSelectedHandIds(new Set());
      if (soundOn) playTileSound('place');
      return;
    }

    if (selectedTableItem) {
      pushUndoSnapshot();
      const { groupIdx, tile } = selectedTableItem;
      const nextTable = draftTable.map((g) => [...g]);
      nextTable[groupIdx] = removeTileFromGroup(
        nextTable[groupIdx],
        tile.id,
        tableLocked,
      );
      if (targetGroupIdx === 'new') {
        nextTable.push([tile]);
      } else {
        nextTable[targetGroupIdx] = tableLocked
          ? insertTilesIntoGroup(nextTable[targetGroupIdx], [tile])
          : [...nextTable[targetGroupIdx], tile];
      }
      setDraftTable(tableLocked ? nextTable : nextTable.filter((g) => g.length > 0));
      setSelectedTableItem(null);
      if (soundOn) playTileSound('place');
    }
  }

  function returnTableTileToHand() {
    if (!isMyTurn || !selectedTableItem) return;
    const { groupIdx, tile } = selectedTableItem;
    if (!me.hand.some((t) => t.id === tile.id)) return;
    pushUndoSnapshot();
    const nextTable = draftTable.map((g, idx) =>
      idx === groupIdx ? removeTileFromGroup(g, tile.id, tableLocked) : g,
    );
    setDraftTable(nextTable);
    setRackSlots((prev) => [...prev, tile]);
    setSelectedTableItem(null);
  }

  const myHandIdSet = new Set((me?.hand ?? []).map((t) => t.id));
  const bufferOwnTiles = bufferGroups
    .flat()
    .filter((t) => !t._borrowedFromTable && myHandIdSet.has(t.id));
  const bufferHasUnreturnedTableTile = bufferGroups
    .flat()
    .some((t) => !t._borrowedFromTable && !myHandIdSet.has(t.id));
  const draftHandTiles = [...rackSlots.filter(Boolean), ...bufferOwnTiles];
  const hasSelection = selectedHandIds.size > 0 || Boolean(selectedTableItem);
  const playedCount = (me?.hand.length ?? 0) - draftHandTiles.length;
  const activeDraftGroups = draftTable
    .map((g) => realTiles(g))
    .filter((g) => g.length > 0);
  const allValid = activeDraftGroups.every((g) => evaluateMeld(g) !== null);
  let newMeldPoints = 0;
  if (!me?.brokenIce) {
    for (let i = G.table.length; i < draftTable.length; i++) {
      const cleanG = realTiles(draftTable[i]);
      if (cleanG.length === 0) continue;
      const s = evaluateMeld(cleanG);
      if (s !== null) newMeldPoints += s;
    }
  }
  const canCommit =
    isMyTurn &&
    playedCount > 0 &&
    allValid &&
    !bufferHasUnreturnedTableTile &&
    (me.brokenIce || newMeldPoints >= 30);

  const renderPlayerSeat = (p, posClass = '') => {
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
        className={`rk-player-seat${posClass ? ` ${posClass}` : ''}${isTurn ? ' is-current' : ''}${p.id === myId ? ' is-self' : ''}${isAfk ? ' is-afk' : ''}`}
      >
        <div className="rk-seat-top">
          <span className="splendor-player-name-main">
            <strong className="splendor-player-name-text">
              {playerNameFromMatch(matchData, p.id)}
              <VoiceSpeakerBadge id={p.id} />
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
              {G.scores?.[p.id] != null && <span>剩余 {G.scores[p.id]} 分</span>}
          <span className={`rk-ice-tag ${isAfk ? 'is-afk' : p.brokenIce ? 'is-done' : ''}`}>
            {isAfk ? '已跳过' : p.brokenIce ? '已破冰' : '未破冰'}
          </span>
        </div>
      </div>
    );
  };

  const myIndex = Math.max(
    0,
    G.players.findIndex((p) => p.id === myId),
  );
  const totalSeats = G.players.length;
  const seatByPos = { top: null, left: null, right: null, bottom: null };
  G.players.forEach((p, idx) => {
    const offset = (idx - myIndex + totalSeats) % totalSeats;
    if (offset === 0) {
      seatByPos.bottom = p;
    } else if (totalSeats === 2) {
      seatByPos.top = p;
    } else if (totalSeats === 3) {
      if (offset === 1) seatByPos.left = p;
      else seatByPos.right = p;
    } else {
      if (offset === 1) seatByPos.left = p;
      else if (offset === 2) seatByPos.top = p;
      else seatByPos.right = p;
    }
  });

  const feltTableNode = (
    <section
      className={`rk-felt-table${dragOverTarget === 'table' ? ' is-drag-over' : ''}`}
      aria-label="公共牌桌"
      data-drop-table="new"
    >
      <div className="rk-felt-header">
        <div className="rk-felt-left-tools">
          <button
            type="button"
            className={`rk-layout-toggle${freeGroupMove ? ' is-active-on' : ''}`}
            onClick={() => setFreeGroupMove((v) => !v)}
            title={
              freeGroupMove
                ? '已开启自由移组（非你的回合也可按住 ⠿ 拖动牌组换位），点击关闭'
                : '默认关闭，开启后在非你的回合也可自由移动桌面牌组位置'
            }
          >
            {freeGroupMove ? '✋ 自由移组：开' : '✋ 自由移组：关'}
          </button>
          <span className="rk-felt-title">
            {smartHint || G.lastAction || '可直接拖拽手牌到桌面出牌（支持多选）'}
          </span>
        </div>
        <div className="rk-felt-meta">
          <span className="rk-felt-pool">牌库 {G.poolCount}</span>
          <button
            type="button"
            className="rk-layout-toggle"
            onClick={toggleLayoutMode}
            title={layoutMode === 'round' ? '切换为经典视图' : '切换为圆牌桌视图'}
          >
            {layoutMode === 'round' ? '📋 经典' : '⭕ 圆桌'}
          </button>
          <select
            className="rk-cols-select"
            value={gridCols}
            onChange={(e) => updateGridCols(Number(e.target.value))}
            aria-label="默认每行牌组数量"
            title="设置默认每行牌组数（3–8 组，也可逐行单独微调）"
          >
            {[3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                默认 {n} 组
              </option>
            ))}
          </select>
          <button
            type="button"
            className="rk-layout-toggle is-smart-group"
            disabled={activeDraftGroups.length === 0}
            onClick={runSmartTableGroup}
            title="按牌组张数自动归类排布（3张放6组/行，4张放4组/行，5+张放3组/行）"
          >
            ✨ 智能分组
          </button>
          <button
            type="button"
            className="rk-layout-toggle"
            onClick={toggleDropPad}
            title={showDropPad ? '隐藏桌面空白区提示框' : '显示桌面空白区提示框'}
          >
            {showDropPad ? '🙈 隐藏空白区' : '👁 显示空白区'}
          </button>
          <button
            type="button"
            className={`rk-layout-toggle${tableLocked ? ' is-active-on' : ''}`}
            onClick={() => {
              setTableLocked((prev) => {
                const next = !prev;
                if (!next) {
                  setDraftTable((cur) =>
                    cur.map((g) => realTiles(g)).filter((g) => g.length > 0),
                  );
                }
                return next;
              });
            }}
            title={
              tableLocked
                ? '已开启锁桌面：你的回合可自由移牌组合，其他牌组位置固定不变'
                : '已关闭锁桌面：拆移牌时自动合并清理空位并排序'
            }
          >
            {tableLocked ? '🔒 锁桌面：开' : '🔓 锁桌面：关'}
          </button>
          <button
            type="button"
            className="rk-sound-mini"
            onClick={() => setSoundOn((v) => !v)}
            title={soundOn ? '静音' : '开启音效'}
            aria-label={soundOn ? '静音' : '开启音效'}
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
        </div>
        {isMyTurn && hasSelection && (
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

      <div
        className={`rk-felt-groups is-grid-rows${freeGroupMove ? ' is-grid-visible' : ''}`}
      >
        {activeDraftGroups.length === 0 && !freeGroupMove && (
          <div
            className={`rk-felt-empty${hasSelection && isMyTurn ? ' is-tap-ready' : ''}`}
            onClick={() => {
              if (isMyTurn && hasSelection) {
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
        {(() => {
          const lastUsed = draftTable.reduce(
            (acc, g, idx) => (realTiles(g).length > 0 ? idx : acc),
            -1,
          );
          const rows = [];
          let cursor = 0;
          let rIdx = 0;
          // 逐行切片直到覆盖所有有牌的槽位
          while (
            cursor <= lastUsed ||
            (freeGroupMove && rows.length < 2)
          ) {
            const cols = [3, 4, 5, 6, 7, 8].includes(rowCols[rIdx])
              ? rowCols[rIdx]
              : gridCols;
            rows.push({ rowIdx: rIdx, cols, startIdx: cursor });
            cursor += cols;
            rIdx += 1;
          }
          // 开启自由移组时，在最后一行下方额外新增一整行空方格
          if (freeGroupMove) {
            const extraCols = [3, 4, 5, 6, 7, 8].includes(rowCols[rIdx])
              ? rowCols[rIdx]
              : gridCols;
            rows.push({ rowIdx: rIdx, cols: extraCols, startIdx: cursor });
          }

          return rows.map((row) => (
            <div key={row.rowIdx} className="rk-grid-row-wrap">
              {freeGroupMove && (
                <div className="rk-row-ctrl-strip">
                  <span>第 {row.rowIdx + 1} 行</span>
                  <select
                    className="rk-row-cols-select"
                    value={row.cols}
                    onChange={(e) =>
                      updateRowCol(row.rowIdx, Number(e.target.value))
                    }
                    aria-label={`第 ${row.rowIdx + 1} 行组数`}
                    title={`设置第 ${row.rowIdx + 1} 行显示几组`}
                  >
                    {[3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n} 组
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div
                className="rk-grid-row-cells"
                style={{ '--rk-row-cols': row.cols }}
              >
                {Array.from({ length: row.cols }, (_, offset) => {
                  const gIdx = row.startIdx + offset;
                  const group = draftTable[gIdx] ?? [];
                  if (group.length === 0) {
                    if (!freeGroupMove && !tableLocked) {
                      return (
                        <div
                          key={gIdx}
                          className="rk-meld-box is-empty-slot is-hidden-cell"
                          aria-hidden="true"
                        />
                      );
                    }
                    return (
                      <div
                        key={gIdx}
                        data-drop-meld={gIdx}
                        className={`rk-meld-box is-empty-slot${freeGroupMove ? ' is-grid-cell' : ' is-quiet-cell'}${dragOverTarget === gIdx ? ' is-drag-over' : ''}`}
                        onClick={() => {
                          if (isMyTurn && hasSelection) {
                            placeSelectedInto(gIdx);
                          }
                        }}
                      >
                        <span className="rk-empty-slot-hint">
                          {freeGroupMove ? `方格 #${gIdx + 1}` : '空牌位'}
                        </span>
                      </div>
                    );
                  }
                  const cleanTiles = realTiles(group);
                  const res =
                    cleanTiles.length > 0 ? analyzeMeld(cleanTiles) : null;
                  const valid = Boolean(res);
                  const locked = !me.brokenIce && gIdx < G.table.length;
                  const leadReal = cleanTiles[0] || group[0];
                  return (
                    <div
                      key={gIdx}
                      data-drop-meld={locked ? undefined : gIdx}
                      className={`rk-meld-box${cleanTiles.length === 0 ? ' is-all-gaps' : valid ? ' is-valid' : ' is-invalid'}${locked ? ' is-locked' : ''}${dragOverTarget === gIdx ? ' is-drag-over' : ''}`}
                    >
                      <div className="rk-meld-tiles">
                        {freeGroupMove && (
                          <span
                            className="rk-group-drag-handle"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              startPointerDrag(e, {
                                source: 'meld-group',
                                groupIdx: gIdx,
                                tile: leadReal,
                                count: cleanTiles.length,
                              });
                            }}
                            title="按住拖动整组牌到任意虚线方格或与其他牌组互换"
                          >
                            ⠿
                          </span>
                        )}
                        {group.map((tile) =>
                          tile._isPlaceholder ? (
                            <span
                              key={tile.id}
                              className="rk-tile-gap-slot"
                              title="已移出牌占位（可直接拖入新牌填补）"
                            />
                          ) : (
                            <TileButton
                              key={tile.id}
                              tile={tile}
                              inTable
                              onPointerDown={
                                !locked && (isMyTurn || showBuffer)
                                  ? (e) =>
                                      startPointerDrag(e, {
                                        source: 'table',
                                        groupIdx: gIdx,
                                        tile,
                                      })
                                  : undefined
                              }
                              selected={selectedTableItem?.tile.id === tile.id}
                              disabled={locked || (!isMyTurn && !showBuffer)}
                              onClick={() => pickFromTable(gIdx, tile)}
                            />
                          ),
                        )}
                        {isMyTurn && hasSelection && !locked && (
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
                      {cleanTiles.length > 0 &&
                        (!valid || (!me.brokenIce && gIdx >= G.table.length)) && (
                          <small className="rk-meld-badge">
                            {valid ? `${res.score}分` : '未成组'}
                          </small>
                        )}
                    </div>
                  );
                })}
              </div>
            </div>
          ));
        })()}
        {draftTable.length > 0 && showDropPad && (
          <div
            data-drop-table="new"
            className={`rk-table-drop-pad${isMyTurn && hasSelection ? ' is-tap-ready' : ''}${dragOverTarget === 'table' ? ' is-drag-over' : ''}`}
            onClick={() => {
              if (isMyTurn && hasSelection) {
                placeSelectedInto('new');
              }
            }}
          >
            {isMyTurn
              ? hasSelection
                ? '+ 点击或拖到这里组成新牌组'
                : '空白区 · 拖到这里组成新牌组'
              : ''}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div
      className={`mg-board-wrap rk-arena${layoutMode === 'round' ? ' is-round-table' : ''}${isMyTurn ? ' is-my-turn' : ''}`}
    >
      {turnBannerVisible && (
        <div className="splendor-turn-toast" role="status" aria-live="polite">
          ✨ 轮到你行动了
        </div>
      )}
      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={myId === '0'}
        onRestart={() => moves.restartMatch?.()}
        onRematch={onRematch}
        rematchBusy={rematchBusy}
        rematchError={rematchError}
        resultRows={[...G.players]
          .sort((a, b) =>
            G.scores
              ? G.scores[a.id] - G.scores[b.id]
              : (a.handCount ?? a.hand.length) - (b.handCount ?? b.hand.length),
          )
          .map((p) => ({
            id: p.id,
            name: playerNameFromMatch(matchData, p.id),
            detail: G.scores?.[p.id] != null
              ? `剩余 ${G.scores[p.id]} 分（${p.handCount ?? p.hand.length} 张）`
              : `剩余 ${p.handCount ?? p.hand.length} 张`,
          }))}
      />

      {layoutMode === 'round' ? (
        <div className="rk-round-stage">
          <div className="rk-round-opponents">
            {seatByPos.left && renderPlayerSeat(seatByPos.left, 'is-pos-left')}
            {seatByPos.top && renderPlayerSeat(seatByPos.top, 'is-pos-top')}
            {seatByPos.right && renderPlayerSeat(seatByPos.right, 'is-pos-right')}
          </div>
          <div className="rk-round-center-row">
            {seatByPos.left && renderPlayerSeat(seatByPos.left, 'is-pos-left is-desktop-side')}
            {feltTableNode}
            {seatByPos.right && renderPlayerSeat(seatByPos.right, 'is-pos-right is-desktop-side')}
          </div>
          {seatByPos.bottom && (
            <div className="rk-round-bottom-seat">
              {renderPlayerSeat(seatByPos.bottom, 'is-pos-bottom')}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="rk-players-grid">
            {G.players.map((p) => renderPlayerSeat(p))}
          </div>
          {feltTableNode}
        </>
      )}

      <section className="rk-wood-rack" aria-label="我的木质牌架">
        <div className="rk-rack-top">
          <div className="rk-rack-title">
            <strong>我的牌架（{draftHandTiles.length} 张）</strong>
            <div className="rk-sort-pills">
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
                className="is-smart"
                disabled={!isMyTurn || (smartLeft !== null && smartLeft <= 0)}
                onClick={runSmartArrange}
                title={
                  smartLeft !== null
                    ? `自动将手牌中可出的牌型预打出到桌面供确认（本局剩余 ${smartLeft}/${smartLimit} 次）`
                    : '自动将手牌中可出的牌型预打出到桌面供确认（本局不限次）'
                }
              >
                {smartLeft !== null
                  ? `✨ 智能理牌 (${smartLeft}/${smartLimit})`
                  : '✨ 智能理牌'}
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
                className="mg-btn"
                disabled={historyStack.length === 0}
                onClick={undoLastStep}
                title="恢复到上一步操作"
              >
                撤销
              </button>
              <button
                type="button"
                className="mg-btn is-primary"
                onClick={() => moves.drawTile()}
              >
                {G.poolCount > 0 ? '摸 1 张并跳过' : '牌库已空，跳过'}
              </button>
              <button
                type="button"
                className="mg-btn is-gold"
                disabled={!canCommit}
                onClick={() =>
                  moves.commitPlay(
                    draftTable
                      .map((g) => realTiles(g))
                      .filter((g) => g.length > 0)
                      .map((g) => analyzeMeld(g)?.sorted ?? g),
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

        <div className="rk-rack-rows" data-drop-rack={rackSlots.length}>
          <div className="rk-rack-row-ledge rk-rack-compact-grid">
            {rackSlots.map((tile, slotIdx) => {
              const isPlaySel = tile && selectedHandIds.has(tile.id);
              return (
                <div
                  key={tile.id}
                  data-drop-rack={slotIdx}
                  className="rk-rack-slot has-tile"
                >
                  <TileButton
                    tile={tile}
                    onPointerDown={(e) =>
                      startPointerDrag(e, { source: 'rack', slotIdx, tile })
                    }
                    selected={isPlaySel}
                    onClick={() => handleSlotClick(tile)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </section>
      {showBuffer && (
        <section
          className={`rk-buffer-zone${dragOverTarget === 'buf:new' ? ' is-drag-over' : ''}`}
          aria-label="自由组合缓冲区"
          data-drop-buffer="new"
        >
          <div className="rk-buffer-header">
            <div className="rk-buffer-title-left">
              <strong>🧩 自由组合缓冲区（{bufferGroups.flat().length} 张）</strong>
              <button
                type="button"
                className="rk-buffer-clear-btn"
                disabled={bufferGroups.flat().length === 0}
                onClick={clearBuffer}
                title="将缓冲区的牌退回牌架或牌桌"
              >
                清空缓冲区
              </button>
            </div>
            <span className="rk-buffer-tip">
              {isMyTurn ? '可随时拖动组合，点「出到桌」快速打出' : '对方回合中可提前在此自由组合'}
            </span>
          </div>
          <div className="rk-buffer-groups">
            {bufferGroups.length === 0 ? (
              <div className="rk-buffer-empty" data-drop-buffer="new">
                把上方牌架的牌拖到这里即可自由预组合
              </div>
            ) : (
              bufferGroups.map((group, bIdx) => {
                const res = analyzeMeld(group);
                const valid = Boolean(res);
                return (
                  <div
                    key={bIdx}
                    data-drop-buffer={bIdx}
                    className={`rk-meld-box rk-buffer-box${valid ? ' is-valid' : ' is-invalid'}${dragOverTarget === `buf:${bIdx}` ? ' is-drag-over' : ''}`}
                  >
                    <div className="rk-meld-tiles">
                      {group.map((tile) => (
                        <TileButton
                          key={tile.id}
                          tile={tile}
                          inTable
                          onPointerDown={(e) =>
                            startPointerDrag(e, {
                              source: 'buffer',
                              groupIdx: bIdx,
                              tile,
                            })
                          }
                        />
                      ))}
                    </div>
                    <div className="rk-buffer-box-foot">
                      <small className="rk-meld-badge">
                        {valid ? `${res.score}分` : '未成组'}
                      </small>
                      {isMyTurn && (
                        <button
                          type="button"
                          className="rk-buffer-play-btn"
                          onClick={() => playBufferGroupToTable(bIdx)}
                          title="把这组牌直接出到牌桌"
                        >
                          ↗ 出到桌
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            {bufferGroups.length > 0 && (
              <div
                data-drop-buffer="new"
                className={`rk-buffer-new-slot${dragOverTarget === 'buf:new' ? ' is-drag-over' : ''}`}
              >
                + 新建缓冲组
              </div>
            )}
          </div>
        </section>
      )}
      <button
        type="button"
        className={`rk-buffer-toggle-btn${showBuffer ? ' is-active' : ''}`}
        onClick={() => setShowBuffer((v) => !v)}
        aria-expanded={showBuffer}
        title={showBuffer ? '隐藏缓冲区' : '显示自由组合缓冲区'}
      >
        🧩 缓冲区
        {bufferGroups.flat().length > 0 && (
          <em className="rk-buffer-count">{bufferGroups.flat().length}</em>
        )}
      </button>
      {ghostDrag && (
        <div
          className="rk-drag-ghost"
          style={{ left: ghostDrag.x, top: ghostDrag.y }}
          aria-hidden="true"
        >
          <span className={`rk-tile-3d is-${ghostDrag.tile.color}`}>
            <span className="rk-tile-num">
              {ghostDrag.tile.joker ? '☺' : ghostDrag.tile.num}
            </span>
          </span>
          {ghostDrag.count > 1 && (
            <em className="rk-drag-ghost-badge">×{ghostDrag.count}</em>
          )}
        </div>
      )}
      {/* 桌面最下方固定占位倒计时进度条，避免高度跳动 */}
      <div
        className={`splendor-turn-progress${turnProgress ? ' is-active' : ''}`}
        aria-hidden="true"
      >
        <div
          className={`splendor-turn-progress__fill is-${turnProgress?.level ?? 'ok'}`}
          style={{ width: `${turnProgress ? turnProgress.pct : 0}%` }}
        />
      </div>
    </div>
  );
}
