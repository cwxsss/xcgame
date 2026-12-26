import React, { useEffect, useRef, useState } from 'react';
import { games } from './game-catalog';
import { readJournal, readFrames, changeEntry } from './journal';
import './styles/room-tools.css';
import './styles/history.css';

function Position({ frame }) {
  if (frame.grid)
    return (
      <div
        className="jr-grid"
        aria-label="五子棋盘面"
        style={{ '--cols': frame.grid.length }}
      >
        {frame.grid
          .join('')
          .split('')
          .map((cell, i) => (
            <i key={i} data-stone={cell} />
          ))}
      </div>
    );
  if (frame.fen) {
    const symbols = {
      r: '车',
      n: '马',
      b: '象',
      a: '士',
      k: '将',
      c: '炮',
      p: '卒',
      R: '俥',
      N: '傌',
      B: '相',
      A: '仕',
      K: '帅',
      C: '砲',
      P: '兵',
    };
    return (
      <div
        className="jr-grid jr-chess"
        aria-label="中国象棋盘面"
        style={{ '--cols': 9 }}
      >
        {frame.fen
          .replace(/\//g, '')
          .replace(/\d/g, (n) => '.'.repeat(Number(n)))
          .split('')
          .map((c, i) => (
            <i key={i} className={/[A-Z]/.test(c) ? 'red' : ''}>
              {symbols[c]}
            </i>
          ))}
      </div>
    );
  }
  return null;
}

function Replay({ entry, owner, change }) {
  const [pos, setPos] = useState(0);
  const [running, play] = useState(false);
  const frames = readFrames(owner, entry.matchID);
  const last = frames.length - 1;
  const frame = frames[pos];
  useEffect(() => {
    if (!running) return;
    if (pos === last) {
      play(false);
      return;
    }
    const id = setTimeout(() => setPos((n) => n + 1), 1100);
    return () => clearTimeout(id);
  }, [running, pos, last]);
  const jump = (n) => {
    play(false);
    setPos(n);
  };
  if (!frame) return <p>此浏览器中的回放暂时不可用。</p>;
  const highlights = entry.highlights ?? [];
  const marked = highlights.includes(frame.id);
  return (
    <section className="jr-replay">
      <small>
        操作回放　{pos + 1} / {frames.length}　·　第 {frame.round} 局
      </small>
      <Position frame={frame} />
      <h3>{frame.action}</h3>
      {frame.cards?.length > 0 && (
        <div className="jr-cards">
          {frame.cards.map((c, i) => (
            <b key={i}>{c}</b>
          ))}
        </div>
      )}
      <p>{frame.detail || '第 ' + frame.turn + ' 回合'}</p>
      <input
        type="range"
        aria-label="回放进度"
        min={0}
        max={last}
        value={pos}
        onChange={(e) => jump(+e.target.value)}
      />
      <div className="room-tool-actions">
        <button disabled={!pos} onClick={() => jump(pos - 1)}>
          上一步
        </button>
        <button
          onClick={() => {
            if (pos === last) setPos(0);
            play(!running);
          }}
        >
          {running ? '暂停' : pos === last ? '重播' : '播放'}
        </button>
        <button disabled={pos === last} onClick={() => jump(pos + 1)}>
          下一步
        </button>
      </div>
      <button
        className="jr-mark"
        aria-pressed={marked}
        onClick={() =>
          change(entry.matchID, (r) => ({
            ...r,
            saved: true,
            highlights: marked
              ? highlights.filter((id) => id !== frame.id)
              : [...highlights, frame.id],
          }))
        }
      >
        {marked ? '★ 取消标记' : '☆ 标记精彩时刻'}
      </button>
      <div className="jr-moments">
        {frames.map(
          (f, i) =>
            highlights.includes(f.id) && (
              <button key={f.id} onClick={() => jump(i)}>
                第 {i + 1} 步
              </button>
            ),
        )}
      </div>
    </section>
  );
}

export default function History({ access, close, initial }) {
  const dialog = useRef(null);
  const owner = access?.username;
  const [revision, refresh] = useState(0);
  const [selected, select] = useState(initial);
  const [filter, setFilter] = useState('all');
  const [message, setMessage] = useState('');
  const [confirm, ask] = useState(false);
  const all = readJournal(owner).filter(
    (r) => !access?.allowedGames || access.allowedGames.includes(r.game),
  );
  const rows = all.filter(
    (r) =>
      filter === 'all' || (filter === 'saved' ? r.saved : r.game === filter),
  );
  const current = all.find((r) => r.matchID === selected);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  function change(id, fn) {
    const ok = changeEntry(owner, id, fn);
    setMessage(ok ? '' : '浏览器存储不可用，无法保存更改');
    refresh(revision + 1);
  }
  function show(id) {
    select(id);
    ask(false);
    setMessage('');
  }
  return (
    <dialog
      ref={dialog}
      className="room-tool jr"
      aria-label="我的战绩"
      onCancel={close}
    >
      <div>
        <header>
          <strong>
            {current
              ? games[current.game].title + ' · ' + (current.result || '未结算')
              : '我的战绩'}
          </strong>
          <button onClick={close} aria-label="关闭战绩">
            ×
          </button>
        </header>
        {!current ? (
          <>
            <p>仅保存在本浏览器，最多 40 场。回放保留最近 200 步公开记录。</p>
            <select
              aria-label="筛选战绩"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">全部游戏</option>
              <option value="saved">精彩收藏</option>
              {[...new Set(all.map((r) => r.game))].map((id) => (
                <option key={id} value={id}>
                  {games[id].title}
                </option>
              ))}
            </select>
            <div className="jr-summary">
              <b>{rows.filter((r) => r.finished).length} 场结算</b>
              <b>{rows.filter((r) => r.result === '胜利').length} 场胜利</b>
            </div>
            {!rows.length && (
              <p className="jr-empty">暂无记录，先去开一局吧。</p>
            )}
            {rows.map((r) => (
              <button
                className="jr-row"
                key={r.matchID}
                onClick={() => show(r.matchID)}
              >
                <span>
                  {r.saved ? '★ ' : ''}
                  {games[r.game].title}
                  <small>
                    {new Date(r.at).toLocaleString('zh-CN')} · {r.steps || 0} 步
                  </small>
                </span>
                <b>{r.result || '未结算'} ›</b>
              </button>
            ))}
          </>
        ) : (
          <>
            <div className="jr-summary">
              <button onClick={() => show(null)}>‹ 全部记录</button>
              <button
                aria-pressed={!!current.saved}
                onClick={() =>
                  change(selected, (r) => ({ ...r, saved: !r.saved }))
                }
              >
                {current.saved ? '★ 已收藏' : '☆ 收藏本场'}
              </button>
            </div>
            <p>
              {new Date(current.at).toLocaleString('zh-CN')}　{current.reason}
            </p>
            {current.names?.map((name, i) => (
              <div className="jr-score" key={i}>
                <span>
                  {i + 1} 号　{name}
                  {String(i) === current.seat ? '（我）' : ''}
                </span>
                <strong>
                  {current.winners?.includes(String(i)) ? '胜　' : ''}
                  {Number.isFinite(current.totals?.[i])
                    ? current.totals[i] + ' 分'
                    : ''}
                </strong>
              </div>
            ))}
            {current.rounds?.length > 0 && (
              <details>
                <summary>每局积分（按座位顺序）</summary>
                {current.rounds.map((r) => (
                  <p key={r.round}>
                    第 {r.round} 局　{r.scores?.join(' / ')}
                  </p>
                ))}
              </details>
            )}
            {current.steps > 0 ? (
              <Replay entry={current} owner={owner} change={change} />
            ) : (
              <p>还没有可回放的行动。</p>
            )}
            {confirm ? (
              <div className="room-tool-actions">
                <button onClick={() => ask(false)}>取消</button>
                <button
                  onClick={() => {
                    change(selected, () => null);
                    select(null);
                  }}
                >
                  确认删除本机记录
                </button>
              </div>
            ) : (
              <button className="jr-delete" onClick={() => ask(true)}>
                删除本机记录
              </button>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
      </div>
    </dialog>
  );
}
