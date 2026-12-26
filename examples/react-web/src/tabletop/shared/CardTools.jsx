import React, { useState } from 'react';
import { seriesSettings, settingsFor } from './card-session';
import { seriesRanking } from './card-series';
import { countPlayed, estimateEquity } from './card-strategy';
import { DealProof } from './DealProof';

function CounterUses({ label, value, disabled, onChange }) {
  // 房主输入两位数时，不用第一位的服务器回包覆盖仍在编辑的第二位。
  const [draft, setDraft] = useState(null);
  return (
    <input
      aria-label={label}
      disabled={disabled}
      type="number"
      min="0"
      max="99"
      step="1"
      inputMode="numeric"
      value={draft ?? value}
      onBlur={() => setDraft(null)}
      onChange={(event) => {
        const raw = event.target.value;
        const next = Math.max(0, Math.min(99, Math.trunc(Number(raw) || 0)));
        setDraft(raw === '' ? '' : next);
        onChange('counterUses', next);
      }}
    />
  );
}

export function MatchOptions({
  options = seriesSettings,
  settings,
  disabled,
  onChange,
}) {
  return (
    <>
      {options.map(([label, key, values, text]) => (
        <label key={key}>
          {label}
          {key === 'counterUses' ? (
            <CounterUses
              label={label}
              disabled={disabled}
              value={settings?.[key] ?? values[0]}
              onChange={onChange}
            />
          ) : (
            <select
              aria-label={label}
              disabled={disabled}
              value={settings?.[key] ?? values[0]}
              onChange={(e) => onChange(key, values[e.target.selectedIndex])}
            >
              {values.map((v, i) => (
                <option key={v} value={v}>
                  {text?.[i] ?? v}
                </option>
              ))}
            </select>
          )}
        </label>
      ))}
    </>
  );
}

export function CardSettings({ game, G, isConnected, playerID, moves }) {
  return (
    <div className="cr-config">
      <MatchOptions
        options={settingsFor(game)}
        settings={G.settings}
        disabled={!isConnected || playerID !== '0'}
        onChange={moves.configureTable}
      />
      <small>
        {game === 'doudizhu' &&
          '记牌器每展开一次扣一次，0 表示不限。压不住时等待 10 秒。'}
        单局累计超时 4 次后由 AI
        托管，可随时取消。不限局数时，房主可在局间结算。
      </small>
    </div>
  );
}
export function Clock({ deadline, connected, limit }) {
  const [now, set] = useState(Date.now);
  React.useEffect(() => {
    if (!deadline) return;
    set(Date.now());
    const id = setInterval(() => set(Date.now()), 500);
    return () => clearInterval(id);
  }, [deadline]);
  if (!deadline || !connected) return null;
  const sec = Math.max(
    0,
    Math.min(limit ?? Infinity, Math.ceil((deadline - now) / 1000)),
  );
  return (
    <b className="cr-clock" data-last={sec <= 10}>
      {sec ? sec + 's' : '托管中'}
    </b>
  );
}
function Scoreboard({ series, name }) {
  const rows = seriesRanking(series);
  return (
    <div className="cr-score">
      <div>
        <span>玩家</span>
        <span>单局分</span>
        <span>累计</span>
        <span>胜场</span>
      </div>
      {rows.map((p, i) => (
        <div key={p.id}>
          <strong>
            {series.finished &&
            p.score === rows[0].score &&
            p.wins === rows[0].wins
              ? '🏆'
              : i + 1 + ' · '}
            {name(p.id)}
          </strong>
          <span>{series.history.at(-1)?.scores[p.id] ?? '—'}</span>
          <b>{p.score}</b>
          <span>{p.wins}</span>
        </div>
      ))}
    </div>
  );
}
export function RoundResult({ game, G, playerID, moves, name, isConnected }) {
  const final = G.series.finished;
  const expanded = game === 'zjh';
  const Panel = expanded ? 'section' : 'details';
  const Heading = expanded ? 'strong' : 'summary';
  return (
    <Panel
      className="cr-ranks"
      open={expanded ? undefined : !final || G.series.round > 1}
    >
      <Heading>
        第 {G.series.round} 局 ·{' '}
        {G.handResult.winners?.map(name).join('、') || '平局'} ·{' '}
        {final ? '总排名' : '小结算'} {G.handResult.reason}
      </Heading>
      <Scoreboard series={G.series} name={name} />
      {!final &&
        (playerID === '0' ? (
          <div className="cr-actions">
            <button
              disabled={!isConnected}
              onClick={() => {
                if (window.confirm('结束本场并按累计积分排名？'))
                  moves.finishSeries();
              }}
            >
              结束本场
            </button>
            <button
              disabled={!isConnected}
              className="cr-primary"
              onClick={() => moves.nextHand()}
            >
              下一局
            </button>
          </div>
        ) : (
          <p>等待房主开始下一局</p>
        ))}
    </Panel>
  );
}
function Insights({ game, G, playerID }) {
  const [estimate, set] = useState(null);
  const hand = G.players?.[playerID]?.cards;
  const opponents = G.players?.filter(
    (p) => !p.folded && p.id !== playerID,
  ).length;
  const stats = countPlayed(game, G);
  return (
    <>
      {game === 'holdem' &&
        hand?.every(Boolean) &&
        hand.length === 2 &&
        opponents > 0 &&
        !G.players[playerID].folded &&
        !G.handResult && (
          <p>
            <button
              onClick={() => set(estimateEquity(hand, G.community, opponents))}
            >
              估算胜率
            </button>{' '}
            {estimate != null && '约 ' + (estimate * 100).toFixed(1) + '%'}
            <br />按 {opponents} 名对手随机手牌模拟，平局按份额计算。
          </p>
        )}
      <p>已公开 {stats.total} 张 · 不含其他玩家暗牌</p>
      <div className="cr-counts">
        {Object.entries(stats.byRank).map(([rank, n]) => (
          <span key={rank}>
            {game === 'colorcards'
              ? rank
              : ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 1: 'A', 15: '2' }[
                  rank
                ] ?? rank)}{' '}
            × {n}
          </span>
        ))}
      </div>
      {game === 'paodekuai' && (
        <p>
          未出的大牌（含自己）：
          {[15, 14, 13, 12, 11]
            .map(
              (r, i) =>
                ['2', 'A', 'K', 'Q', 'J'][i] +
                '×' +
                ([1, 3, 4, 4, 4][i] - (stats.byRank[r] ?? 0)),
            )
            .join(' · ')}
        </p>
      )}
    </>
  );
}
export function CardTools({ game, G, playerID, name }) {
  const [opened, set] = useState(false);
  return (
    <details className="cr-tools" onToggle={(e) => set(e.currentTarget.open)}>
      <summary>战绩</summary>
      <div>
        <b>
          第 {G.series?.round ?? 1} 局 / {G.series?.target || '不限'}
        </b>
        {opened && (
          <Insights
            key={[
              G.series?.round,
              G.stage,
              G.community?.length,
              G.players?.filter((p) => p.folded).length,
            ].join('-')}
            {...{ game, G, playerID }}
          />
        )}
        <DealProof {...{ G, game, playerID }} />
        {G.series && (
          <>
            <h4>累计积分</h4>
            <Scoreboard name={name} series={G.series} />
            {[...G.series.history].reverse().map((h) => (
              <p key={h.round}>
                第 {h.round} 局 · {h.winners.map(name).join('、') || '平局'} ·{' '}
                {h.reason}
                <br />
                {h.scores
                  .map((v, i) => name(String(i)) + ' ' + (v > 0 ? '+' : '') + v)
                  .join('　')}
              </p>
            ))}
          </>
        )}
      </div>
    </details>
  );
}
