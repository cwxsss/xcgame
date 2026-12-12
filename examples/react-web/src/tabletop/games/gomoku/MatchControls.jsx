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
      <small>超时跳过本手，每人本局累计超时 5 次自动认输。</small>
    </div>
  );
}

export function Opening({ G, name, playerID, choose, connected }) {
  const choices = G.choices ?? {};
  const label = (id) => (id === 'dice' ? '掷骰子' : name(id) + ' 执黑');
  const rival = playerID === '0' ? '1' : '0';
  return (
    <section className="mg-board-wrap gm-arena gm-opening">
      <h2>决定先手</h2>
      <p>黑棋先行。双方选择相同方案后开局，掷骰子时点数大的一方执黑。</p>
      {['dice', ...seats].map((id) => (
        <button
          type="button"
          key={id}
          disabled={!connected}
          aria-pressed={choices[playerID] === id}
          className={'mg-btn' + (choices[playerID] === id ? ' is-gold' : '')}
          onClick={() => choose(id)}
        >
          {id === 'dice'
            ? '⚄  掷骰子'
            : label(id) + (id === playerID ? '（你）' : '')}
        </button>
      ))}
      <p role="status">
        {!connected
          ? '正在重连…'
          : G.bots?.includes(rival)
            ? 'AI 将接受你的选择'
            : choices[rival]
              ? '对方选择了「' +
                label(choices[rival]) +
                '」，你可以选择同一方案或提议其他方案。'
              : choices[playerID]
                ? '等待对方确认，可重新选择'
                : '等待双方选择'}
      </p>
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
          <div key={id} className={'gm-clock' + (turn ? ' is-turn' : '')}>
            <strong>
              <i
                className={'gm-stone-dot ' + (black ? 'is-black' : 'is-white')}
              />
              <span>
                {name(id)}
                {id === playerID ? ' · 你' : ''}
              </span>
            </strong>
            <b>{time(totals[id])}</b>
            <small>超时 {G.timeouts?.[id] ?? 0}/5</small>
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
