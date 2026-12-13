import { PaodekuaiHand } from './PaodekuaiHand';
import { RevealHand } from './RevealHand';
import { CardTools, Clock, RoundResult, CardSettings } from './CardTools';
import React, { useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { NiuNiuBoard } from '../games/niuniu/NiuNiuBoard';
import { TurnClock } from '../games/doudizhu/TableActions';
import { cardEngines } from './card-engines';
import { cardCatalog } from './card-games';

import { evaluateHoldem } from '../games/holdem/holdem';
import { useCardEffects } from './useCardEffects';
import { isVoiceSpeaker, useVoiceSpeakers } from './useVoiceSpeakers';
import crest0 from 'url:../games/splendor/assets/web/card-art/nobles/20001.webp';
import crest1 from 'url:../games/splendor/assets/web/card-art/nobles/20002.webp';
import crest2 from 'url:../games/splendor/assets/web/card-art/nobles/20003.webp';
import crest3 from 'url:../games/splendor/assets/web/card-art/nobles/20004.webp';
import crest4 from 'url:../games/splendor/assets/web/card-art/nobles/20005.webp';
import crest5 from 'url:../games/splendor/assets/web/card-art/nobles/20006.webp';
import crest6 from 'url:../games/splendor/assets/web/card-art/nobles/20007.webp';
import crest7 from 'url:../games/splendor/assets/web/card-art/nobles/20008.webp';
const crests = [crest0, crest1, crest2, crest3, crest4, crest5, crest6, crest7];

function Portrait({ id, dealer, active, G, speaking }) {
  return (
    <span className="cr-avatar">
      <img alt="" src={crests[+id]} />
      {speaking && <i className="cr-voice-speaking" aria-label="正在说话" />}
      {active && (
        <TurnRing
          key={G.cardDeadline}
          deadline={G.cardDeadline}
          seconds={G.settings?.seconds}
        />
      )}
      <small>{+id + 1}</small>
      {dealer && <b aria-label="庄家">庄</b>}
    </span>
  );
}

// 仅在摊牌后从已公开的牌中选出最佳五张。不同底池可能各有赢家。
function winningCards(game, winners, board, players) {
  const marked = new Set();
  for (const player of players) {
    if (!winners.includes(player.id)) continue;
    const hand = player.cards.filter(Boolean);
    if (game === 'holdem') {
      if (hand.length === 2 && board.length === 5) {
        evaluateHoldem([...hand, ...board]).cards.forEach((c) => marked.add(c));
      }
    } else if (game === 'paodekuai' || game === 'colorcards') {
      if (!hand.length) board.forEach((c) => marked.add(c));
    } else hand.forEach((c) => marked.add(c));
  }
  return marked;
}

// 以自己的位置为下方，沿桌边顺时针安排其他玩家，旁观者从一号位开始。
function seatsAround(players, me) {
  const start = me ? players.indexOf(me) + 1 : 0;
  const seats = [...players.slice(start), ...players.slice(0, start)].filter(
    (p) => p !== me,
  );
  return seats;
}
// 从左下向右下沿桌边排位，预留桌心的公共牌和底部自己的操作区。
const layouts = [
  [],
  [[50, 14]],
  [
    [20, 18],
    [80, 18],
  ],
  [
    [10, 55],
    [50, 14],
    [90, 55],
  ],
  [
    [12, 72],
    [26, 15],
    [74, 15],
    [88, 72],
  ],
  [
    [11, 77],
    [13, 24],
    [50, 13],
    [87, 24],
    [89, 77],
  ],
  [
    [11, 82],
    [10, 47],
    [26, 14],
    [74, 14],
    [90, 47],
    [89, 82],
  ],
  [
    [11, 83],
    [10, 50],
    [16, 17],
    [50, 13],
    [84, 17],
    [90, 50],
    [89, 83],
  ],
  [
    [11, 83],
    [10, 50],
    [15, 17],
    [38, 13],
    [62, 13],
    [85, 17],
    [90, 50],
    [89, 83],
  ],
];
function TurnRing({ deadline, seconds }) {
  const [delay] = useState(() => deadline - Date.now() - seconds * 1000);
  if (!deadline || !seconds) return null;
  return (
    <svg className="cr-ring" viewBox="0 0 40 40" aria-hidden="true">
      <circle
        cx="20"
        cy="20"
        r="19"
        pathLength="100"
        style={{
          animationDuration: seconds + 's',
          animationDelay: Math.min(0, delay) + 'ms',
        }}
      />
    </svg>
  );
}

const spots = ['', '5', '19', '159', '1379', '13579', '134679'];
function Face({ card, won }) {
  const face = won ? 'cr-face cr-winning' : 'cr-face';
  if (!card || card.hidden)
    return (
      <span className="cr-face cr-back" aria-label="暗牌">
        ◆
      </span>
    );
  if (card.pips)
    return (
      <span
        className={face + ' cr-tile'}
        aria-label={card.pips.join('点和') + '点'}
      >
        {card.pips.map((n, i) => (
          <span key={i} className={n === 1 || n === 4 ? 'cr-red' : ''}>
            {[...spots[n]].map((pos) => (
              <i
                key={pos}
                style={{
                  gridArea:
                    Math.floor((+pos - 1) / 3) +
                    1 +
                    ' / ' +
                    (((+pos - 1) % 3) + 1),
                }}
              />
            ))}
          </span>
        ))}
      </span>
    );
  if (card.color)
    return (
      <span className={face + ' cr-color'} data-color={card.color}>
        <small>{card.color}</small>
        <b>{card.label}</b>
      </span>
    );
  return (
    <span className={face + ' ' + ('♦♥'.includes(card.suit) ? 'cr-red' : '')}>
      <b>{card.label}</b>
      <span>{card.suit}</span>
      <i>{card.suit}</i>
    </span>
  );
}
export function CardArt({ game }) {
  return (
    <span className="cr-art">
      {cardCatalog[game].art.map((item, i) => (
        <Face
          key={i}
          card={
            Array.isArray(item)
              ? { pips: item }
              : game === 'colorcards'
                ? { color: ['红', '蓝', '绿'][i], label: item }
                : { suit: item.slice(-1), label: item.slice(0, -1) }
          }
        />
      ))}
    </span>
  );
}

function Row({ cards, marked }) {
  return (
    <div
      className="cr-row"
      style={{ '--steps': Math.max(cards.length - 1, 1) }}
    >
      {cards.map((card, i) => (
        <Face key={i} card={card} won={marked.has(card)} />
      ))}
    </div>
  );
}

const hintKey = 'xcgame.colorcards.playable';
function readHints() {
  try {
    return localStorage.getItem(hintKey) !== 'off';
  } catch {
    return true;
  }
}
function CardTable({
  showHints,
  engine,
  game,
  G,
  ctx: realCtx,
  moves,
  playerID,
  matchData,
  isConnected,
  onRematch,
  rematchBusy,
  rematchError,
}) {
  const [picked, setPicked] = useState([]);
  const [raise, setRaise] = useState('');
  const [error, setError] = useState('');
  const ctx = G.handResult ? { ...realCtx, gameover: G.handResult } : realCtx;
  const model = engine.view(G, ctx, playerID, picked);
  const {
    players,
    phase,
    actions,
    hint,
    pot,
    board = [],
    log = [],
    rules,
  } = model;
  const me = players.find((p) => p.id === playerID);
  const over = !!ctx.gameover;
  const names = players.map((p) => ({
    id: p.id,
    name: G.bots?.includes(p.id)
      ? 'AI 玩家 ' + (+p.id + 1)
      : playerNameFromMatch(matchData, p.id),
  }));
  const name = (id) => playerNameFromMatch(names, id);
  const many = game === 'paodekuai' || game === 'colorcards';
  const table = React.useRef(null);
  const { sound, toggleSound, play } = useCardEffects(
    table,
    game,
    G,
    ctx,
    model,
    playerID,
  );
  const winners = ctx.gameover?.winners || [];
  const marked = winningCards(game, winners, board, players);
  const voiceSpeakers = useVoiceSpeakers();
  const dealer = G.banker ?? G.dealer;
  const others = seatsAround(players, me);
  const resign =
    game === 'colorcards' && actions.find((a) => a.name === 'resign');
  const draw = actions.find((a) => a.name === 'drawCard');
  const reveal = ['zjh', 'niuniu', 'holdem'].includes(game);
  const passOnly =
    game === 'paodekuai' &&
    actions.length === 1 &&
    actions[0].name === 'passTurn';
  const [pending, setPending] = useState(null);
  const [collapsed, setCollapsed] = useState(false);
  // 手牌、筹码与轮次以服务端为准，等待期间不允许重复提交。
  const waiting =
    pending &&
    me?.active &&
    !over &&
    pending.deadline === G.cardDeadline &&
    pending.log === log.length &&
    pending.stage === G.stage;
  React.useEffect(() => {
    if (!waiting) {
      setPending(null);
      return;
    }
    const timer = setTimeout(() => {
      setPending(null);
      setError('尚未收到确认，请检查连接和当前轮次');
    }, 6000);
    return () => clearTimeout(timer);
  }, [waiting, pending]);

  const seat = (p, index) => (
    <article
      key={p.id}
      data-seat={p.id}
      style={{
        left: layouts[others.length][index][0] + '%',
        top: layouts[others.length][index][1] + '%',
      }}
      className={[
        p.active && 'cr-active',
        winners.includes(p.id) && 'cr-winner',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="cr-profile">
        <Portrait
          G={G}
          active={p.active && !over}
          id={p.id}
          dealer={dealer === p.id}
          speaking={isVoiceSpeaker(voiceSpeakers, p.id)}
        />
        <div>
          <strong title={name(p.id)}>{name(p.id)}</strong>
          <b>{p.score} 分</b>
        </div>
      </div>
      <div className="cr-status">{p.status}</div>
      {p.cards?.length > 0 && !many && <Row cards={p.cards} marked={marked} />}
      {p.detail && <em>{p.detail}</em>}
    </article>
  );
  React.useEffect(() => {
    setPicked([]);
    setRaise('');
    setError('');
  }, [me?.active, G.series?.round]);
  const selectable = !passOnly && many && me?.active && !over && isConnected;
  const choose = (id) => {
    setError('');
    setPicked((prev) =>
      prev.includes(id)
        ? prev.filter((c) => c !== id)
        : game === 'colorcards'
          ? [id]
          : [...prev, id],
    );
  };
  function act(a) {
    if (waiting) return;
    if (a.suggest) {
      setPicked(a.suggest);
      setError('');
      return;
    }
    if (
      a.confirm &&
      !window.confirm(
        typeof a.confirm === 'string' ? a.confirm : '确定要认输吗？',
      )
    )
      return;
    const params = [...(a.args ?? [])];
    if (a.min != null) {
      const amount = raise === '' ? a.min : Number(raise);
      if (!Number.isInteger(amount) || amount < a.min || amount > a.max) {
        setError('请输入 ' + a.min + ' 到 ' + a.max + ' 的整数');
        return;
      }
      params.push(amount);
      setRaise('');
    }
    if (a.select) {
      const msg = engine.validateSelection?.(G, ctx, playerID, picked);
      if (msg) {
        setError(msg);
        return;
      }
      params.push(picked);
    }
    if (a.name === 'decide') play('select');
    if (game === 'holdem') {
      setPending({
        deadline: G.cardDeadline,
        log: log.length,
        stage: G.stage,
        label: a.label,
      });
    }
    moves[a.name](...params);
    if (a.name === 'act' && ['check', 'fold'].includes(params[0]))
      play(params[0]);
    setPicked([]);
    setError('');
  }
  return (
    <section ref={table} className="cr-table" data-game={game}>
      <header>
        <strong>{cardCatalog[game].title}</strong>
        <span>{isConnected ? (over ? '本局结算' : phase) : '重新连接中…'}</span>
        {resign && !over && (
          <button
            type="button"
            className="cr-resign"
            data-move={resign.name}
            disabled={!isConnected || !!waiting}
            onClick={() => act(resign)}
          >
            {resign.label}
          </button>
        )}
        <button
          type="button"
          className="cr-sound"
          onClick={toggleSound}
          aria-pressed={sound}
          aria-label="音效"
        >
          {sound ? '♫ 音效' : '静音'}
        </button>
        <Clock
          key={G.cardDeadline}
          limit={G.settings?.seconds}
          deadline={G.cardDeadline}
          connected={isConnected}
        />
        <CardTools {...{ game, G, playerID, name }} />
        <details>
          <summary>玩法</summary>
          <div>
            {rules.map((line) => (
              <p key={line}>{line}</p>
            ))}
            <p>仅限局内虚拟积分。</p>
          </div>
        </details>
      </header>
      {over && (
        <div
          className="cr-podium"
          data-collapsed={collapsed}
          key={realCtx.gameover ? 'final' : 'hand'}
        >
          <button
            type="button"
            className="cr-toggle-result"
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? '查看结算' : '收起结算'}
          </button>
          <SharedResultBanner
            ctx={realCtx}
            {...{ onRematch, rematchBusy, rematchError }}
            matchData={names}
            overlay={false}
            resultRows={players
              .map((p) => ({
                id: p.id,
                name: name(p.id),
                score: Number(p.score ?? 0),
                detail: `总分 ${p.score ?? 0} 分`,
              }))
              .sort((a, b) => b.score - a.score)}
          />
          {G.handResult && (
            <RoundResult {...{ game, G, playerID, moves, name, isConnected }} />
          )}
          {winners.length > 0 && (
            <div className="cr-sparks" aria-hidden="true">
              {Array.from({ length: 18 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    left: i * 5.6 + 2 + '%',
                    animationDelay: (i % 5) * 0.09 + 's',
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}
      <div className="cr-seats" data-count={others.length}>
        {others.map(seat)}
        <div className="cr-center">
          {game === 'colorcards' && (
            <>
              <div className="cr-piles">
                <button
                  type="button"
                  className="cr-deck"
                  disabled={!draw || over || !isConnected}
                  aria-label="从牌堆摸一张"
                  onClick={() => act(draw)}
                >
                  <span>摸牌</span>
                  <small>{G.remaining} 张</small>
                </button>
                <Row marked={marked} cards={board} />
              </div>
              <div className="cr-direction">
                <i data-color={phase[0]} />
                {G.direction === 1 ? '↻' : '↺'} {phase}
              </div>
            </>
          )}
          {(game === 'niuniu' || game === 'paigow') && (
            <>
              <div className="cr-emblem">
                {game === 'paigow' ? '骨牌' : '牛牛'}
              </div>
              <strong className="cr-stage">{phase}</strong>
              {!over && (
                <div className="cr-progress">
                  {players.map((p) => (
                    <i key={p.id} data-done={!p.active} />
                  ))}
                </div>
              )}
            </>
          )}
          {game === 'paodekuai' && !board.length && (
            <strong className="cr-stage">
              {me?.active ? '请先出牌' : '等待出牌'}
            </strong>
          )}
          {pot != null && (
            <div className="cr-pot">
              底池 <strong>{pot}</strong>
            </div>
          )}
          {game === 'holdem' && (
            <Row
              marked={marked}
              cards={Array.from({ length: 5 }, (_, i) => board[i])}
            />
          )}
          {game !== 'holdem' && game !== 'colorcards' && board.length > 0 && (
            <Row marked={marked} cards={board} />
          )}
          {!over && (
            <div className="cr-hint" role="status">
              {passOnly ? '没有能压过上一手的牌，请选择不出' : hint}
            </div>
          )}
          {over && (
            <strong className="cr-honour">
              {winners.length
                ? winners
                    .map((id) => players.find((p) => p.id === id)?.detail)
                    .filter(Boolean)
                    .join(' · ') || '本局胜出'
                : '平局'}
            </strong>
          )}
        </div>
      </div>
      <div className="cr-notes">
        {G.lastTimeout != null && (
          <small>上次超时 · {name(G.lastTimeout)} 已代打</small>
        )}
        {log.length > 0 && (
          <details className="cr-log">
            <summary>{log.at(-1)}</summary>
            <ol>
              {log.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          </details>
        )}
      </div>
      {me && (
        <article
          data-seat={me.id}
          className={
            'cr-me ' +
            (me.active ? 'cr-active' : '') +
            (winners.includes(me.id) ? ' cr-winner' : '')
          }
        >
          <div className="cr-line">
            <Portrait
              G={G}
              active={me.active && !over}
              id={me.id}
              dealer={dealer === me.id}
              speaking={isVoiceSpeaker(voiceSpeakers, me.id)}
            />
            <strong>{name(me.id)}（你）</strong>
            <span>{me.status}</span>
            <b>{me.score} 分</b>
          </div>
          {reveal ? (
            <RevealHand
              cards={me.cards}
              detail={me.detail}
              {...{ game, Face, marked, over }}
            />
          ) : game === 'paodekuai' ? (
            <PaodekuaiHand
              cards={me.cards}
              {...{ picked, setPicked, selectable, setError, marked, Face }}
            />
          ) : (
            <div
              className="cr-hand cr-fan"
              style={{ '--steps': Math.max(me.cards.length - 1, 1) }}
            >
              {me.cards.map((card, i) =>
                selectable && card ? (
                  <button
                    key={card.id}
                    style={{
                      '--angle':
                        Math.max(
                          -5,
                          Math.min(5, i - (me.cards.length - 1) / 2),
                        ) *
                          1.4 +
                        'deg',
                      '--arc':
                        Math.min(5, Math.abs(i - (me.cards.length - 1) / 2)) **
                          2 *
                          0.5 +
                        'px',
                    }}
                    type="button"
                    aria-pressed={picked.includes(card.id)}
                    data-playable={!card.disabled}
                    aria-label={
                      card.color +
                      card.label +
                      (showHints && !card.disabled ? '，可出' : '')
                    }
                    className={
                      showHints
                        ? card.disabled
                          ? 'cr-dim'
                          : 'cr-playable'
                        : ''
                    }
                    onClick={() => choose(card.id)}
                  >
                    <Face card={card} />
                  </button>
                ) : (
                  <Face key={i} card={card} won={marked.has(card)} />
                ),
              )}
            </div>
          )}
          {game === 'paigow' && <em>{me.detail}</em>}
          {error && (
            <p className="cr-error" role="alert">
              {error}
            </p>
          )}
          {!over && (
            <div
              className={game === 'colorcards' ? 'cr-actions' : 'cr-actions ddz-action-row ddz-decisions'}
              aria-busy={!!waiting}
            >
              {waiting && (
                <span className="cr-confirm" role="status">
                  {pending.label} · 等待确认
                </span>
              )}
              {!passOnly && picked.length > 0 && game === 'paodekuai' && (
                <button
                  type="button"
                  className="ddz-choice is-decline"
                  onClick={() => {
                    setPicked([]);
                    setError('');
                  }}
                >
                  重选
                </button>
              )}
              {game !== 'colorcards' && me?.active && (
                <TurnClock
                  deadline={G.cardDeadline}
                  connected={isConnected && !over}
                  limit={G.settings?.seconds}
                  hideWhenMissing
                />
              )}
              {actions
                .filter((a) => a !== resign)
                .map((a, i) => (
                  <React.Fragment key={i}>
                    <button
                      type="button"
                      key={i}
                      data-color={a.color}
                      data-move={a.name}
                      className={[
                        game !== 'colorcards' && 'ddz-choice',
                        a.primary && 'cr-primary',
                        ['passTurn', 'fold', 'decline', 'hint'].includes(a.name) &&
                          'is-decline',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      disabled={!isConnected || !!waiting}
                      onClick={() => act(a)}
                    >
                      {a.label}
                      {a.min != null ? raise || a.min : null}
                    </button>
                    {a.min != null && (
                      <input
                        type="number"
                        disabled={!!waiting}
                        inputMode="numeric"
                        min={a.min}
                        max={a.max}
                        aria-label="加注目标总额"
                        placeholder={String(a.min)}
                        value={raise}
                        onChange={(e) => setRaise(e.target.value)}
                      />
                    )}
                  </React.Fragment>
                ))}
            </div>
          )}
        </article>
      )}
    </section>
  );
}

function room(game, engine) {
  const meta = cardCatalog[game];
  return function Room(props) {
    const { G, moves, playerID, isConnected } = props;
    const [showHints, setShowHints] = useState(readHints);
    if (game === 'niuniu' && !G.bankerV2) return <NiuNiuBoard {...props} />;
    if (!G.started)
      return (
        <SharedGameLobby
          {...props}
          title={meta.title}
          symbol={meta.symbol}
          subtitle="好友对战 · 虚拟积分"
        >
          <div className="cr-intro">{meta.description}</div>
          {game === 'colorcards' && (
            <label className="cr-hint-switch">
              <input
                type="checkbox"
                role="switch"
                checked={showHints}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setShowHints(enabled);
                  try {
                    localStorage.setItem(hintKey, enabled ? 'on' : 'off');
                  } catch {
                    /* 当前房间仍可切换 */
                  }
                }}
              />
              轮到我时高亮可出的牌
            </label>
          )}
          <CardSettings {...{ game, G, isConnected, playerID, moves }} />
          {G.bankerV2 && (
            <div className="cr-base">
              本局底分{' '}
              {playerID === '0'
                ? [1, 2, 5].map((v) => (
                    <button
                      type="button"
                      key={v}
                      aria-pressed={G.base === v}
                      disabled={!isConnected}
                      onClick={() => moves.setBase(v)}
                    >
                      {v} 分
                    </button>
                  ))
                : G.base + ' 分'}
            </div>
          )}
        </SharedGameLobby>
      );
    return (
      <CardTable
        showHints={showHints}
        key={G.series?.round}
        {...props}
        game={game}
        engine={engine}
      />
    );
  };
}
export const cardRooms = Object.fromEntries(
  Object.entries(cardEngines).map(([key, engine]) => {
    const game = engine.Game;
    return [
      key,
      {
        ...cardCatalog[key],
        category: key === 'colorcards' ? 'strategy' : key === 'paigow' ? 'tiles' : 'poker',
        kind:
          key === 'colorcards'
            ? '休闲接龙'
            : key === 'paigow'
              ? '骨牌竞技'
              : '扑克竞技',
        counts: Array.from(
          { length: game.maxPlayers - game.minPlayers + 1 },
          (_, i) => i + game.minPlayers,
        ),
        game,
        board: room(key, engine),
        isWaiting: (G) => !G.started,
      },
    ];
  }),
);
