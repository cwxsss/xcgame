import { VoiceSpeakerBadge } from '../../shared/VoiceSpeakerBadge';
import React, { useEffect, useState } from 'react';

const seats = ['0', '1'];

export function StepLimit({ seconds, canEdit, save }) {
  const [draft, setDraft] = useState(String(seconds));
  useEffect(() => setDraft(String(seconds)), [seconds]);
  const valid =
    /^\d+$/.test(draft) && (+draft === 0 || (+draft >= 5 && +draft <= 600));
  return (
    <div className="gm-limit">
      <strong>每步限时</strong>
      {canEdit ? (
        <>
          <input
            type="number"
            min="0"
            max="600"
            inputMode="numeric"
            aria-label="每步限时秒数"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              if (valid && +draft !== seconds) save(+draft);
              else setDraft(String(seconds));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
          秒
          <small>
            {!valid ? '请输入 5–600 秒，或填 0 不限时' : '5–600 秒，0 不限时'}
          </small>
        </>
      ) : (
        <b>{seconds ? seconds + ' 秒' : '不限时'}</b>
      )}
      <small>超时跳过本手，每人本局累计超时 4 次后由 AI 托管，可随时取消。</small>
    </div>
  );
}

export function Opening({ G, name, playerID, choose, connected }) {
  const choices = G.choices ?? {};
  const self = String(playerID);
  const rival = self === '0' ? '1' : '0';
  const ai = G.bots?.includes(rival);
  const status = !connected
    ? '连接中断，正在重连…'
    : ai
      ? 'AI 会接受你的选择'
      : choices[rival]
        ? '对方提议' +
          (choices[rival] === 'dice'
            ? '掷骰子'
            : choices[rival] === self
              ? '你执黑'
              : '你执白') +
          '，选择相同方案即可开局'
        : choices[self]
          ? '等待对方确认，你仍可更改选择'
          : '双方选择相同方案后开局';

  return (
    <section
      className="mg-board-wrap gm-arena gm-opening"
      aria-labelledby="gm-opening-title"
    >
      <div className="gm-scroll">
        <header>
          <div className="gm-illustration" aria-hidden="true">
            <i className="gomoku-stone is-black" />
            <i className="gomoku-stone is-white" />
            <i className="gomoku-stone is-black" />
          </div>
          <h2 id="gm-opening-title">决定先手</h2>
          <p>黑棋先行，白棋后手</p>
        </header>
        <div className="gm-methods">
          <button
            type="button"
            disabled={!connected}
            aria-pressed={choices[self] === 'dice'}
            className="gm-dice-choice"
            onClick={() => choose('dice')}
          >
            <svg aria-hidden="true" width="44" height="44" viewBox="0 0 48 48">
              <g transform="rotate(-14 24 24)">
                <rect
                  x="5"
                  y="7"
                  width="38"
                  height="38"
                  rx="9"
                  fill="#cfa673"
                />
                <rect
                  x="5"
                  y="4"
                  width="38"
                  height="38"
                  rx="9"
                  fill="#fff4de"
                />
                {[
                  [15, 14],
                  [33, 14],
                  [24, 23],
                  [15, 32],
                  [33, 32],
                ].map(([x, y]) => (
                  <circle
                    key={x + '-' + y}
                    cx={x}
                    cy={y}
                    r="3.5"
                    fill="#a63523"
                  />
                ))}
              </g>
            </svg>
            <span>
              <b>掷骰子</b>
              <small>点数大的一方执黑</small>
            </span>
          </button>
          <div className="gm-divider">或指定先手</div>
          <div className="gm-sides">
            {[self, rival].map((id) => (
              <button
                type="button"
                key={id}
                disabled={!connected}
                aria-pressed={choices[self] === id}
                onClick={() => choose(id)}
              >
                <i
                  className={
                    'gomoku-stone ' + (id === self ? 'is-black' : 'is-white')
                  }
                  aria-hidden="true"
                />
                <span>
                  <b>{id === self ? '我执黑' : '我执白'}</b>
                  <small title={name(id)}>
                    {id === self ? '我先行' : '对方先行'} · {name(id)}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <p role="status">{status}</p>
        </div>
      </div>
    </section>
  );
}

function time(ms) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

export function MatchClock({ G, ctx, name, playerID, connected }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (ctx.gameover || !G.turnStartedAt) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [ctx.gameover, G.turnStartedAt]);
  const limit = (G.stepSeconds ?? 0) * 1000;
  const elapsed =
    G.turnStartedAt && !ctx.gameover ? Math.max(0, now - G.turnStartedAt) : 0;
  const current = limit ? Math.min(elapsed, limit) : elapsed;
  const totals = seats.map(
    (id) => (G.elapsedMs?.[id] ?? 0) + (id === ctx.currentPlayer ? current : 0),
  );
  const remaining = Math.ceil((limit - current) / 1000);
  return (
    <div className="gm-clocks">
      {seats.map((id) => {
        const black = id === (G.blackID ?? '0');
        const turn = !ctx.gameover && id === ctx.currentPlayer;
        return (
          <div key={id} data-self={id === String(playerID)} className={'gm-clock' + (turn ? ' is-turn' : '')}>
            <strong>
              <i
                className={'gm-stone-dot ' + (black ? 'is-black' : 'is-white')}
              />
              <span>
                {name(id)}<VoiceSpeakerBadge id={id} />
                {id === playerID ? ' · 你' : ''}
              </span>
            </strong>
            <b>{time(totals[id])}</b>
            <small>超时 {G.timeouts?.[id] ?? 0}/4</small>
          </div>
        );
      })}
      <div className="gm-times">
        <span>{connected ? G.history.length + ' 手' : '重连中'}</span>
        <span>总用时 {time(totals[0] + totals[1])}</span>
        {!ctx.gameover && (
          <strong className={limit && remaining <= 10 ? 'is-urgent' : ''}>
            {limit ? '本手剩余 ' + remaining + ' 秒' : '本手 ' + time(current)}
          </strong>
        )}
      </div>
    </div>
  );
}
