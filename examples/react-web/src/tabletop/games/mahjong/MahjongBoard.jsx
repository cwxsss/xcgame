import { VoiceSpeakerBadge } from '../../shared/VoiceSpeakerBadge';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SharedGameLobby,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import {
  TurnCueToast,
  TurnProgressBar,
  useTurnCue,
} from '../../shared/TurnCueSupport';
import { evaluateMahjongWin, getWaitingTiles } from './mahjong';
import { useGameBgm } from '../../shared/gameAudio';
import { getGameAudioVolume } from '../../gameAudioMix';
import { playMahjongVoice } from './audio';

function playMjSound(kind) {
  const mix = getGameAudioVolume(1);
  if (!mix) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    if (kind === 'tick' || kind === 'tickFinal') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(kind === 'tickFinal' ? 1046.5 : 880, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.07 * mix, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
      window.setTimeout(() => ctx.close().catch(() => {}), 250);
      return;
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'hu' ? 'triangle' : 'sine';
    const f =
      kind === 'hu' ? 660 : kind === 'gang' || kind === 'peng' ? 587 : 440;
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(
      kind === 'hu' ? 987 : 310,
      now + (kind === 'hu' ? 0.25 : 0.07),
    );
    gain.gain.setValueAtTime(0.06 * mix, now);
    gain.gain.exponentialRampToValueAtTime(
      0.001,
      now + (kind === 'hu' ? 0.28 : 0.08),
    );
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
    window.setTimeout(() => ctx.close().catch(() => {}), 400);
  } catch {
    // 忽略音频异常
  }
}

function getTileFaceSrc(tile) {
  if (!tile) return null;
  const suitMap = { m: 'wan', s: 'tiao', p: 'tong', z: 'zi' };
  const prefix = suitMap[tile.suit];
  if (!prefix || !tile.rank) return null;
  return `/images/mahjong/tiles/${prefix}${tile.rank}.png`;
}

function MjTile({
  tile,
  variant = 'hand', // 'hand' | 'river-bt' | 'river-lr' | 'meld'
  selected = false,
  isNew = false,
  onClick,
  disabled = false,
}) {
  const faceSrc = getTileFaceSrc(tile);
  const bodySrc =
    variant === 'hand'
      ? '/images/mahjong/tiles/hand_bottom.png'
      : '/images/mahjong/tiles/down_show_bt.png';

  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`mj-sprite-tile is-${variant}${selected ? ' is-selected' : ''}${isNew ? ' is-new' : ''}`}
      disabled={onClick ? disabled : undefined}
      onClick={onClick}
      aria-label={tile?.label || ''}
      title={tile?.label || ''}
    >
      <img className="mj-tile-body" src={bodySrc} alt="" draggable={false} />
      {faceSrc && (
        <img className="mj-tile-face" src={faceSrc} alt={tile.label} draggable={false} />
      )}
      {isNew && variant !== 'hand' && (
        <i className="mj-tile-pointer" aria-label="最新打出" />
      )}
    </Tag>
  );
}

function MjHiddenRack({ count, side }) {
  const shown = Math.min(14, Math.max(0, Number(count) || 0));
  return (
    <div className={`mj-hidden-rack is-${side}`} aria-label={`余 ${count} 张`}>
      {Array.from({ length: shown }, (_, i) => (
        <i key={i} className="mj-hidden-tile" aria-hidden="true" />
      ))}
    </div>
  );
}

function MahjongResult({ G, result, displayName, myId, onRematch, rematchBusy, rematchError }) {
  const [collapsed, setCollapsed] = useState(false);
  const title = result.draw ? '本局流局' : G.winInfo?.selfDraw ? '自摸胡牌' : G.winInfo ? '点炮胡牌' : '对局结束';
  if (collapsed) {
    return <button className="mj-reopen mg-btn is-gold" onClick={() => setCollapsed(false)}>查看结算</button>;
  }
  return (
    <div className="mj-finale">
      <section className="mj-tally" aria-label="本局结算">
        <strong className="mj-gold-type">{title}</strong>
        <div>{result.reason}</div>
        {G.players.map((p) => (
          <div key={p.id} className="mj-score-line">
            <span>{result.winners?.includes(p.id) ? '胡' : G.winInfo?.from === p.id ? '炮' : '·'}</span>
            <b>{displayName(p.id)}{myId === p.id && '（你）'}</b>
            <strong>{p.score > 0 ? '+' : ''}{p.score} 分</strong>
          </div>
        ))}
        {rematchError && <p role="alert">{rematchError}</p>}
        <footer>
          <button className="mg-btn" onClick={() => setCollapsed(true)}>查看牌桌</button>
          {onRematch && <button className="mg-btn is-gold" disabled={rematchBusy} onClick={onRematch}>
            {rematchBusy ? '正在准备…' : '再来一局'}
          </button>}
        </footer>
      </section>
    </div>
  );
}

export function MahjongBoard({
  G,
  log,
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
  const myNum = Number(myId);
  const me = G.players[myNum];
  const detail = useRef(null);
  const [riverId, setRiverId] = useState(null);

  const [selectedTileId, setSelectedTileId] = useState(null);
  const [soundOn, setSoundOn] = useState(true);
  const [now, setNow] = useState(Date.now);
  const prevSeqRef = useRef(G.actionSeq ?? 0);
  const prevDiscardSeqRef = useRef(G.discardSeq ?? 0);
  const lastTickRef = useRef(null);

  useGameBgm('/audio/mahjong/bg.mp3', soundOn && G.started && !ctx.gameover);

  useEffect(() => {
    setSelectedTileId(null);
  }, [ctx.turn, G.stage, G.started]);

  useEffect(() => {
    const dseq = G.discardSeq ?? 0;
    if (dseq > prevDiscardSeqRef.current && soundOn && G.lastDiscardTile) {
      playMahjongVoice({
        kind: 'discard',
        tile: G.lastDiscardTile,
        onFallback: () => playMjSound('discard'),
      });
    }
    prevDiscardSeqRef.current = dseq;
  }, [G.discardSeq, G.lastDiscardTile, soundOn]);

  useEffect(() => {
    const seq = G.actionSeq ?? 0;
    if (seq > prevSeqRef.current && soundOn && G.lastSoundKind && G.lastSoundKind !== 'discard') {
      playMahjongVoice({
        kind: G.lastSoundKind,
        onFallback: () => playMjSound(G.lastSoundKind),
      });
    }
    prevSeqRef.current = seq;
  }, [G.actionSeq, G.lastSoundKind, soundOn]);

  const endsAt = G.actionClock?.endsAt ?? null;
  useEffect(() => {
    if (!G.started || ctx.gameover || !endsAt) return undefined;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [G.started, ctx.gameover, endsAt]);

  const myClaims = G.stage === 'claim' ? G.claimOptions?.[myId] ?? null : null;
  const isMyPlayTurn =
    G.started &&
    !ctx.gameover &&
    G.stage === 'play' &&
    isActive &&
    isConnected &&
    String(ctx.currentPlayer) === myId;
  const needsMyAction = isMyPlayTurn || (Boolean(myClaims) && isConnected);

  const { toastVisible: turnToastVisible, progress: turnProgress } = useTurnCue({
    active: needsMyAction,
    endsAt: G.started && !ctx.gameover ? endsAt : null,
    actionSeconds: G.actionSeconds ?? 30,
    now,
  });

  useEffect(() => {
    if (!soundOn || !needsMyAction || !endsAt) {
      lastTickRef.current = null;
      return undefined;
    }
    const check = () => {
      const rem = endsAt - Date.now();
      if (rem <= 0) {
        lastTickRef.current = null;
        return;
      }
      const sec = Math.ceil(rem / 1000);
      if (sec >= 1 && sec <= 5 && lastTickRef.current !== sec) {
        lastTickRef.current = sec;
        playMjSound(sec === 1 ? 'tickFinal' : 'tick');
      }
    };
    check();
    const id = window.setInterval(check, 200);
    return () => window.clearInterval(id);
  }, [soundOn, needsMyAction, endsAt]);

  // 检测自摸与暗杠/补杠机会
  const selfWinInfo = useMemo(() => {
    if (!isMyPlayTurn || !me?.hand) return null;
    return evaluateMahjongWin(me.hand, null, me.melds, true);
  }, [isMyPlayTurn, me?.hand, me?.melds]);

  const selfGangCodes = useMemo(() => {
    if (!isMyPlayTurn || !me?.hand) return [];
    const counts = new Map();
    for (const t of me.hand) counts.set(t.code, (counts.get(t.code) ?? 0) + 1);
    const list = [];
    for (const [code, cnt] of counts.entries()) {
      if (cnt === 4) list.push(code);
      else if (me.melds?.some((m) => m.kind === 'peng' && m.tiles[0].code === code)) {
        list.push(code);
      }
    }
    return list;
  }, [isMyPlayTurn, me?.hand, me?.melds]);

  const rules = G.rules ?? {
    allowChi: true,
    allowDianpao: true,
    withHonors: true,
    baseScore: 1,
  };

  // 听牌提示：手牌 3n+1 直接听，或手牌 3n+2 且选中一张牌时计算打出该牌后的听牌
  const tingPreview = useMemo(() => {
    if (!me?.hand) return [];
    const withHonors = rules.withHonors ?? true;
    if (me.hand.length % 3 === 1) {
      return getWaitingTiles(me.hand, me.melds, withHonors);
    }
    if (me.hand.length % 3 === 2 && selectedTileId) {
      const afterDiscard = me.hand.filter((t) => t.id !== selectedTileId);
      return getWaitingTiles(afterDiscard, me.melds, withHonors);
    }
    return [];
  }, [me?.hand, me?.melds, selectedTileId, rules.withHonors]);

  // 只用本人的手牌判断听口。刚摸牌时还原摸牌前的组合，吃碰后不能自动出牌。
  const [autoReady, setAutoReady] = useState(false);
  const drawnId = isMyPlayTurn && G.lastSoundKind === 'draw' ? me?.lastDrawnId : null;
  const waits = useMemo(() => {
    if (!G.started || ctx.gameover || !me?.hand) return [];
    if (me.hand.length % 3 === 1) return tingPreview;
    if (drawnId == null || !me.hand.some(t => t.id === drawnId)) return [];
    return getWaitingTiles(me.hand.filter(t => t.id !== drawnId), me.melds, rules.withHonors);
  }, [G.started, ctx.gameover, me?.hand, me?.melds, drawnId, rules.withHonors, tingPreview]);
  const ready = waits.length > 0;
  const previewing = isMyPlayTurn && selectedTileId != null;
  const shownWaits = previewing ? tingPreview : waits;
  const autoClaim = myClaims ? (myClaims.includes('hu') ? 'hu' : 'pass') : null;
  const canWin = Boolean(selfWinInfo);
  const moveRef = useRef(moves);
  moveRef.current = moves;
  useEffect(() => {
    if (!ready) setAutoReady(false);
    if (!autoReady || !ready || !isConnected || previewing || (!autoClaim && drawnId == null)) return;
    const timer = window.setTimeout(() => {
      if (autoClaim) moveRef.current.respondClaim(autoClaim);
      else if (canWin) moveRef.current.declareSelfWin();
      else moveRef.current.discardTile(drawnId);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [ready, autoReady, isConnected, previewing, autoClaim, drawnId, canWin, G.actionSeq]);

  if (!G.started) {
    const canEdit = myId === '0' && isConnected;
    const ruleDesc = [
      rules.withHonors ? '136张含字牌' : '108张无字牌',
      rules.allowChi ? '可吃牌' : '禁吃牌',
      rules.allowDianpao ? '可点炮/自摸' : '仅自摸',
      `底分×${rules.baseScore ?? 1}`,
    ].join(' · ');
    return (
      <SharedGameLobby
        title="经典四人麻将"
        subtitle={`${ruleDesc} + 听牌提示`}
        symbol="🀅"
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
            <span>每步限时</span>
            <div className="xq-time-pills">
              {[
                { val: 20, label: '20秒' },
                { val: 30, label: '30秒' },
                { val: 60, label: '60秒' },
                { val: 0, label: '不限' },
              ].map((opt) => (
                <button
                  key={opt.val}
                  type="button"
                  className={G.actionSeconds === opt.val ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setStepSeconds?.(opt.val)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="xq-lobby-time-row">
            <span>吃牌规则</span>
            <div className="xq-time-pills">
              {[
                { val: true, label: '允许吃牌' },
                { val: false, label: '禁吃（仅碰杠胡）' },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  className={rules.allowChi === opt.val ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRules?.({ allowChi: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="xq-lobby-time-row">
            <span>胡牌方式</span>
            <div className="xq-time-pills">
              {[
                { val: true, label: '可点炮 + 自摸' },
                { val: false, label: '仅限自摸' },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  className={rules.allowDianpao === opt.val ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRules?.({ allowDianpao: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="xq-lobby-time-row">
            <span>牌库张数</span>
            <div className="xq-time-pills">
              {[
                { val: true, label: '136张（含字牌）' },
                { val: false, label: '108张（无字牌）' },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  className={rules.withHonors === opt.val ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRules?.({ withHonors: opt.val })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="xq-lobby-time-row">
            <span>底分倍率</span>
            <div className="xq-time-pills">
              {[1, 2, 5].map((val) => (
                <button
                  key={val}
                  type="button"
                  className={rules.baseScore === val ? 'is-active' : ''}
                  disabled={!canEdit}
                  onClick={() => moves.setRules?.({ baseScore: val })}
                >
                  {val}倍底分
                </button>
              ))}
            </div>
          </div>
        </div>
      </SharedGameLobby>
    );
  }

  const displayName = (id) => {
    if (G.bots?.includes(String(id))) return `🤖 AI ${Number(id) + 1}`;
    return playerNameFromMatch(matchData, id);
  };

  const secLeft =
    endsAt != null && !ctx.gameover
      ? Math.min(G.actionSeconds ?? 30, Math.max(0, Math.ceil((endsAt - now) / 1000)))
      : null;
  const oppTop = G.players[(myNum + 2) % 4];
  const oppLeft = G.players[(myNum + 3) % 4];
  const oppRight = G.players[(myNum + 1) % 4];

  const activeSeatNum =
    !ctx.gameover && G.stage === 'play' && ctx.currentPlayer != null
      ? Number(ctx.currentPlayer)
      : null;
  const relTurnIdx = activeSeatNum != null ? (activeSeatNum - myNum + 4) % 4 : null;
  const compassLabel = relTurnIdx == null
    ? (ctx.gameover ? '本局结束' : '等待吃碰杠胡')
    : `轮到${['自己', '右家', '对家', '左家'][relTurnIdx]}出牌`;

  function renderSeatBadge(p, extraClass = '') {
    const isTurn = !ctx.gameover && G.stage === 'play' && String(ctx.currentPlayer) === p.id;
    const isBanker = p.id === '0';
    return (
      <div className={`mj-player-card ${extraClass}${isTurn ? ' is-current' : ''}`}>
        <div className="mj-avatar-box">
          <span className="mj-avatar-emoji" aria-hidden="true">
            {G.bots?.includes(p.id) ? '🤖' : '🀄'}
          </span>
          {isBanker && (
            <img
              className="mj-banker-badge"
              src="/images/mahjong/banker.png"
              alt="庄"
              draggable={false}
            />
          )}
        </div>
        <div className="mj-player-meta">
          <strong className="mj-player-name">{displayName(p.id)}<VoiceSpeakerBadge id={p.id} /></strong>
          <span className="mj-player-score">
            {p.score ?? 0}分 · 余{p.handCount}张
          </span>
        </div>
      </div>
    );
  }

  // 旧房间没有 from，用实体牌 ID 关联本局公开出牌记录，避免同花色误判。
  const discardedBy = new Map();
  for (const entry of log ?? []) {
    const payload = entry.action?.payload;
    if (payload?.type === 'startGame') discardedBy.clear();
    if (payload?.type === 'discardTile' && payload.args?.[0] != null) {
      discardedBy.set(payload.args[0], payload.playerID);
    }
  }

  function renderMelds(p) {
    if (!p?.melds?.length) return null;
    return (
      <div className="mj-melds-row">
        {p.melds.map((m, idx) => {
          const kind = { peng: '碰', chi: '吃', agang: '暗杠', bgang: '补杠', mgang: '明杠' }[m.kind];
          const sourceId = m.from ?? m.tiles.map(t => discardedBy.get(t.id)).find(id => id != null);
          const from = sourceId == null ? '' : String(sourceId) === myId ? '你' : displayName(String(sourceId)).replace(/^🤖\s*/, '');
          const source = from ? `${kind} · ${from}` : kind;
          return (
            <span key={idx} className="mj-meld-group" title={source} aria-label={source}
              style={from ? { '--source-turn': [180, 90, 0, 270][(Number(sourceId) - myNum + 4) % 4] + 'deg' } : undefined}>
              {m.tiles.map((tile) => (
                <MjTile key={tile.id} tile={tile} variant="meld" />
              ))}
              {from && <i className="mj-source-pointer" aria-hidden="true" />}
              <span className="mj-meld-source">
                <span>{source}</span>
                <small>{from ? kind + (Number(sourceId) + 1) + '号' : kind}</small>
              </span>
            </span>
          );
        })}
      </div>
    );
  }

  // 仅将本轮实际摸到的牌移至末尾。发牌、吃碰和出牌后沿用已排好的手牌。
  const drawnTile = !ctx.gameover && G.lastSoundKind === 'draw'
    ? me.hand.find((tile) => tile.id === me.lastDrawnId)
    : null;
  const displayHand = drawnTile
    ? [...me.hand.filter((tile) => tile.id !== drawnTile.id), drawnTile]
    : me.hand;

  function renderRiver(p, extraClass, side = false) {
    const tiles = p.discards;
    const count = tiles.length;
    const lines = Math.max(2, Math.ceil(count / 6));
    const tileList = tiles.map((tile) => (
      <MjTile key={tile.id} tile={tile} variant="river-bt" isNew={tile.id === G.lastDiscardTile?.id} />
    ));
    return (
      <button
        type="button"
        className={`mj-river-zone ${extraClass}`}
        disabled={!count}
        aria-label={`放大查看${displayName(p.id)}的出牌，共${count}张`}
        onClick={() => {
          setRiverId(p.id);
          detail.current.showModal();
        }}
        style={{
          '--columns': side ? Math.ceil((count || 1) / 6) : Math.min(count || 1, 6),
          '--visible-rows': Math.ceil((count || 1) / 6),
          '--rows': side ? Math.min(count || 1, 6) : lines,
        }}
      >
        <span className="mj-river-grid">{tileList}</span>
      </button>
    );
  }

  return (
    <div className={`mg-board-wrap mj-arena${needsMyAction ? ' is-my-turn' : ''}`}>
      <TurnCueToast visible={turnToastVisible} />
      <div className="gd-top-bar mj-top-hud">
        <div className="gd-level-pills">
          <span className="gd-round-badge">
            {rules.withHonors ? '136张' : '108张'} ·{' '}
            {rules.allowChi ? '可吃' : '禁吃'} ·{' '}
            {rules.allowDianpao ? '可点炮' : '仅自摸'} · 底分×
            {rules.baseScore ?? 1}
          </span>
          <span className="mg-pill">我的积分 {me.score}</span>
          {G.lastAction && <span className="mj-hud-notice">{G.lastAction}</span>}
        </div>
        <div className="gd-top-actions">
          <button
            type="button"
            className="gd-mini-btn"
            onClick={() => setSoundOn((v) => !v)}
            title={soundOn ? '静音' : '开启音效'}
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
        </div>
      </div>

      {ctx.gameover && (
        <MahjongResult G={G} result={ctx.gameover} displayName={displayName} myId={myId}
          onRematch={onRematch} rematchBusy={rematchBusy} rematchError={rematchError} />
      )}

      <section className="mj-felt-table">
        <div className="mj-seat-top">
          {renderSeatBadge(oppTop, 'is-top')}
          <div className="mj-top-tiles-wrap">
            {renderMelds(oppTop)}
            <MjHiddenRack count={oppTop.handCount} side="top" />
          </div>
        </div>

        <div className="mj-response-row">
          <div className="mj-claim-bar" role="group" aria-label="麻将操作">
            {selfWinInfo && (
              <button
                type="button"
                className="mj-act-btn is-hu"
                title={selfWinInfo.labels.join(' / ')}
                onClick={() => moves.declareSelfWin()}
              >
                自摸胡
              </button>
            )}
            {selfGangCodes.map((code) => (
              <button
                key={code}
                type="button"
                className="mj-act-btn is-gang"
                onClick={() => moves.declareSelfGang(code)}
              >
                杠 {me.hand.find((tile) => tile.code === code)?.shortLabel}
              </button>
            ))}
            {myClaims?.includes('hu') && (
              <button
                type="button"
                className="mj-img-btn is-hu"
                onClick={() => moves.respondClaim('hu')}
                aria-label="胡"
              />
            )}
            {myClaims?.includes('gang') && (
              <button
                type="button"
                className="mj-img-btn is-gang"
                onClick={() => moves.respondClaim('gang')}
                aria-label="明杠" title="明杠"
              />
            )}
            {myClaims?.includes('peng') && (
              <button
                type="button"
                className="mj-img-btn is-peng"
                onClick={() => moves.respondClaim('peng')}
                aria-label="碰"
              />
            )}
            {myClaims?.includes('chi') && (
              <button
                type="button"
                className="mj-img-btn is-chi"
                onClick={() => moves.respondClaim('chi')}
                aria-label="吃"
              />
            )}
            {myClaims && (
              <button
                type="button"
                className="mj-img-btn is-guo"
                onClick={() => moves.respondClaim('pass')}
                aria-label="过"
              />
            )}
          </div>
          <span className="mj-felt-title">经典麻将</span>
          <span className="mj-last-discard" role="status">
            {G.lastDiscardTile && <>上张 <b>{G.lastDiscardTile.label}</b></>}
          </span>
        </div>

        <div className="mj-middle-row">
          <div className="mj-seat-side is-left">
            {renderSeatBadge(oppLeft, 'is-side')}
            <div className="mj-side-line">
              <MjHiddenRack count={oppLeft.handCount} side="left" />
              {renderMelds(oppLeft)}
            </div>
          </div>

          <div className="mj-wall-frame">
            <div className="mj-center-pit">
              {!ctx.gameover && G.lastSoundKind === 'deal' && (
                <div className="mj-opening" role="status">
                  <strong className="mj-gold-type">对局开始</strong>
                </div>
              )}
              {renderRiver(oppTop, 'is-top-river')}
              <div className="mj-pit-mid">
                {renderRiver(oppLeft, 'is-left-river', true)}
                <div className="mj-compass" role="group" aria-label={compassLabel + '，余牌 ' + G.wallCount + ' 张'}>
                  {['bottom', 'right', 'top', 'left'].map((side, index) => (
                    <span
                      key={side}
                      className={`mj-wind is-${side}${relTurnIdx === index ? ' is-active' : ''}`}
                      aria-hidden="true"
                    >
                      {'东南西北'[(myNum + index) % 4]}
                    </span>
                  ))}
                  <div className="mj-display">
                    <span
                      className={`mj-compass-sec${secLeft != null && secLeft <= 5 ? ' is-danger' : ''}`}
                    >
                      {secLeft != null
                        ? String(secLeft).padStart(2, '0')
                        : '--'}
                    </span>
                    <span className="mj-remaining" title="未摸牌数">
                      <i aria-hidden="true" />
                      {G.wallCount}
                    </span>
                  </div>
                </div>
                {renderRiver(oppRight, 'is-right-river', true)}
              </div>
              {renderRiver(me, 'is-bottom-river')}
            </div>
          </div>

          <div className="mj-seat-side is-right">
            {renderSeatBadge(oppRight, 'is-side')}
            <div className="mj-side-line">
              <MjHiddenRack count={oppRight.handCount} side="right" />
              {renderMelds(oppRight)}
            </div>
          </div>
        </div>
      </section>

      <div className={`mj-ting-strip${shownWaits.length === 0 ? ' is-empty' : ''}`}>
        {shownWaits.length > 0 ? (
          <>
            {previewing ? (
              <button type="button" onClick={() => {
                moves.discardTile(selectedTileId);
                setSelectedTileId(null);
              }}>打出听牌</button>
            ) : (
              <label title="能胡则胡，否则打出新摸的牌，跳过吃碰杠">
                <input type="checkbox" checked={autoReady} onChange={e => setAutoReady(e.target.checked)} />
                自动摸打/胡牌
              </label>
            )}
            <span>{previewing ? '可听' : '已听'}</span>
            {shownWaits.map((w) => (
              <em key={w.code} className="mj-ting-chip">
                {w.shortLabel}
              </em>
            ))}
          </>
        ) : (
          <span>{'\u00A0'}</span>
        )}
      </div>

      <section className="mj-my-dock" aria-label="我的麻将手牌">
        <div className="mj-my-top-row">
          {renderSeatBadge(me, 'is-me')}
          <div className="mj-my-hand-wrap">
            {renderMelds(me)}
            <div className="mj-my-hand">
              {displayHand.map((t) => {
                const isSelected = selectedTileId === t.id;
                const isNew = t === drawnTile;
                return (
                  <MjTile
                    key={t.id}
                    tile={t}
                    variant="hand"
                    selected={isSelected}
                    isNew={isNew}
                    disabled={!isMyPlayTurn}
                    onClick={() => {
                      if (!isMyPlayTurn) return;
                      setAutoReady(false);
                      if (isSelected) {
                        moves.discardTile(t.id);
                        setSelectedTileId(null);
                      } else {
                        setSelectedTileId(t.id);
                      }
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </section>
      <dialog className="mj-river-details" ref={detail} aria-label="出牌明细"
        onClick={(e) => { if (e.target === detail.current) detail.current.close(); }}>
        <header>
          {riverId !== null && <strong>{displayName(riverId)} · 出牌明细</strong>}
          <button type="button" className="mg-btn" onClick={() => detail.current.close()}>关闭</button>
        </header>
        <div>
          {G.players[riverId]?.discards.map((tile) => (
            <MjTile key={tile.id} tile={tile} variant="river-bt" isNew={tile.id === G.lastDiscardTile?.id} />
          ))}
        </div>
      </dialog>
      <TurnProgressBar progress={turnProgress} />
    </div>
  );
}
