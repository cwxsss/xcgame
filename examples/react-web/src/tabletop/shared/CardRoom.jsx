import { CardTools, Clock, RoundResult, CardSettings } from './CardTools';
import React, { useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from './SharedGameLobby';
import { NiuNiuBoard } from '../games/niuniu/NiuNiuBoard';
import { cardEngines } from './card-engines';
import { cardCatalog } from './card-games';

import { evaluateHoldem } from '../games/holdem/holdem';
import { useCardEffects } from './useCardEffects';
import crest0 from 'url:../games/splendor/assets/web/card-art/nobles/20001.webp';
import crest1 from 'url:../games/splendor/assets/web/card-art/nobles/20002.webp';
import crest2 from 'url:../games/splendor/assets/web/card-art/nobles/20003.webp';
import crest3 from 'url:../games/splendor/assets/web/card-art/nobles/20004.webp';
import crest4 from 'url:../games/splendor/assets/web/card-art/nobles/20005.webp';
import crest5 from 'url:../games/splendor/assets/web/card-art/nobles/20006.webp';
import crest6 from 'url:../games/splendor/assets/web/card-art/nobles/20007.webp';
import crest7 from 'url:../games/splendor/assets/web/card-art/nobles/20008.webp';
const crests = [crest0, crest1, crest2, crest3, crest4, crest5, crest6, crest7];

function Portrait({ id, dealer }) {
  return (
    <span className="cr-avatar">
      <img alt="" src={crests[+id]} />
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
  const side = seats.length < 3 ? 0 : Math.floor((seats.length - 1) / 2);
  const left = Math.min(side, 2),
    right = seats.length === 8 ? 3 : left;
  return [
    seats.slice(0, left).reverse(),
    seats.slice(left, seats.length - right),
    seats.slice(seats.length - right),
  ];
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
    <div className="cr-row">
      {cards.map((card, i) => (
        <Face key={i} card={card} won={marked.has(card)} />
      ))}
    </div>
  );
}

function CardTable({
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
  const dealer = G.banker ?? G.dealer;
  const [left, top, right] = seatsAround(players, me);
  const seat = (p) => (
    <article
      key={p.id}
      data-seat={p.id}
      className={[
        p.active && 'cr-active',
        winners.includes(p.id) && 'cr-winner',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="cr-profile">
        <Portrait id={p.id} dealer={dealer === p.id} />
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
  const selectable = many && me?.active && !over && isConnected;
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
    if (a.name === 'act' && ['check', 'fold'].includes(params[0]))
      play(params[0]);
    moves[a.name](...params);
    setPicked([]);
    setError('');
  }
  return (
    <section ref={table} className="cr-table" data-game={game}>
      <header>
        <strong>{cardCatalog[game].title}</strong>
        <span>{isConnected ? (over ? '本局结算' : phase) : '重新连接中…'}</span>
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
        <div className="cr-podium" key={realCtx.gameover ? 'final' : 'hand'}>
          <SharedResultBanner
            ctx={realCtx}
            {...{ onRematch, rematchBusy, rematchError }}
            matchData={names}
          />
          {G.handResult && (
            <RoundResult {...{ G, playerID, moves, name, isConnected }} />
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
      <div className={'cr-seats' + (left.length ? ' cr-sides' : '')}>
        <div className="cr-north">{top.map(seat)}</div>
        <div className="cr-west">{left.map(seat)}</div>
        <div className="cr-east">{right.map(seat)}</div>
        <div className="cr-center">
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
          {game !== 'holdem' && board.length > 0 && (
            <Row marked={marked} cards={board} />
          )}
          {!over && (
            <div className="cr-hint" role="status">
              {hint}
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
            <Portrait id={me.id} dealer={dealer === me.id} />
            <strong>{name(me.id)}（你）</strong>
            <span>{me.status}</span>
            <b>{me.score} 分</b>
          </div>
          <div className={'cr-hand ' + (me.cards.length > 8 ? 'cr-many' : '')}>
            {me.cards.map((card, i) =>
              selectable && card ? (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={picked.includes(card.id)}
                  className={
                    (card.disabled ? 'cr-dim ' : '') +
                    (card.fresh ? 'cr-fresh' : '')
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
          {me.detail && <em>{me.detail}</em>}
          {error && <p role="alert">{error}</p>}
          {!over && (
            <div className="cr-actions">
              {picked.length > 0 && game === 'paodekuai' && (
                <button
                  type="button"
                  onClick={() => {
                    setPicked([]);
                    setError('');
                  }}
                >
                  重选
                </button>
              )}
              {actions.map((a, i) => (
                <React.Fragment key={i}>
                  <button
                    type="button"
                    key={i}
                    data-color={a.color}
                    data-move={a.name}
                    className={a.primary ? 'cr-primary' : ''}
                    disabled={!isConnected}
                    onClick={() => act(a)}
                  >
                    {a.label}
                    {a.min != null ? raise || a.min : null}
                  </button>
                  {a.min != null && (
                    <input
                      type="number"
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
      <CardTable key={G.series?.round} {...props} game={game} engine={engine} />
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
        category: 'board',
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
