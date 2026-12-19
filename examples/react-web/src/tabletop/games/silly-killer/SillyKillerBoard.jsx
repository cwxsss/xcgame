import React, { useEffect, useState } from 'react';
import {
  SharedGameLobby,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';
import { MISS_LIMIT } from './silly-killer';
import './board.css';

const seat = (id) => `${Number(id) + 1} 号`;

function Rules({ goal }) {
  return (
    <ol className="sk-rules">
      <li>
        每人一部手机，挡住屏幕看身份。全程坐在原位，只用动作交流，幅度越小越好。
      </li>
      <li>
        老板开局从三个动作里选一个，确认后杀手就能在身份卡上看到。整局沿用这个暗号。
      </li>
      <li>
        老板和杀手靠相同的动作相认。只有老板知道目标，用眼神或手势暗示杀手。好人可以模仿动作，观察谁在传递目标。
      </li>
      <li>
        杀手在胸前轻指目标方向，再从身份卡选择座号并确认。第一枪公开杀手。命中后目标出局，大家重新看卡。失手不换目标，累计失手{' '}
        {MISS_LIMIT} 次好人胜。
      </li>
      <li>
        命中 {goal}{' '}
        人后，剩下的好人和老板直接匿名投票，不能自投。最高票是老板则全体好人胜，否则搭档胜。平票只在并列者中加投一次，再平则搭档胜。
      </li>
    </ol>
  );
}

function Record({ G }) {
  return (
    <>
      {!G.shots.length && <p>杀手还没出手。先看看谁在偷偷打暗号。</p>}
      {G.shots.map(({ id, hit }, i) => (
        <p key={i}>
          第 {i + 1} 枪 · {seat(id)}　{hit ? '命中出局' : '失手'}
        </p>
      ))}
      {G.tallies.map((counts, i) => (
        <p key={i}>
          {i ? '加投' : '首投'} ·{' '}
          {Object.entries(counts)
            .map(([id, count]) => `${seat(id)} ${count} 票`)
            .join('，')}
        </p>
      ))}
    </>
  );
}

function SignalPicker({ choices, chooseSignal, isConnected }) {
  const [choice, setChoice] = useState(null);
  return (
    <>
      <p>选一个坐着就能做的小动作当暗号。</p>
      <div className="sk-options" role="group" aria-label="暗号三选一">
        {choices.map((label, index) => (
          <button
            type="button"
            key={label}
            aria-pressed={choice === index}
            onClick={() => setChoice(index)}
          >
            <span aria-hidden="true">{choice === index ? '✓' : index + 1}</span>
            {label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="sk-primary"
        disabled={choice == null || !isConnected}
        onClick={() => chooseSignal(choice)}
      >
        {isConnected ? '确认暗号' : '等待重连'}
      </button>
      <small>确认后仅杀手会收到，整局不能更改。</small>
    </>
  );
}

function Dossier({
  G,
  onCall,
  onClose,
  onCueKiller,
  chooseSignal,
  isConnected,
}) {
  const { role, target, signal } = G.card;
  const hunting = !G.voters.length;
  const aiPartner = Boolean(G.card.aiPartner);
  const cueSent = Boolean(G.card.cueSent);
  if (!signal) {
    return (
      <>
        <div className="sk-role">{role}</div>
        {G.card.choices ? (
          <SignalPicker
            choices={G.card.choices}
            chooseSignal={chooseSignal}
            isConnected={isConnected}
          />
        ) : (
          <>
            <p role="status">老板正在选择暗号</p>
            <p>选好后会自动显示在这里。身份卡收起后，可以再次打开查看。</p>
            <button className="sk-primary" onClick={onClose}>
              稍后再看
            </button>
          </>
        )}
        <small>15 秒后自动收起</small>
      </>
    );
  }
  return (
    <>
      <div className="sk-role">{role}</div>
      <p>{role === '好人' ? '你的掩护动作' : '你和搭档的暗号'}</p>
      <strong className="sk-signal" aria-live="polite">
        {signal}
      </strong>
      <div className="sk-task">
        {role === '好人' && (
          <p>自然地做出动作，也可以模仿别人。留意谁在偷偷指定目标。</p>
        )}
        {role === '老板' && hunting && (
          <p>
            本次目标 <b className="sk-target">{seat(target)}</b>
            {aiPartner
              ? '。点击下方按钮让 AI 杀手按目标行动。'
              : '，用眼神或胸前的小手势暗示杀手。'}
          </p>
        )}
        {role === '杀手' && hunting && (
          <p>
            {aiPartner
              ? `AI 老板提示目标 ${seat(target)}。选中座号后确认，首次出手会公开你的身份。`
              : '看懂老板的暗示后，坐着轻指目标方向，再在手机上确认座号。首次出手会公开你的身份。'}
          </p>
        )}
        {role !== '好人' && !hunting && <p>隐藏老板的身份，避开大家的指认。</p>}
      </div>
      {role === '老板' && hunting && aiPartner ? (
        <button
          className="sk-primary"
          disabled={cueSent || !isConnected}
          onClick={onCueKiller}
        >
          {cueSent ? '已示意 AI 杀手' : '示意 AI 杀手'}
        </button>
      ) : role === '杀手' && hunting ? (
        <button className="sk-primary" onClick={onCall}>
          选择目标
        </button>
      ) : (
        <button className="sk-primary" onClick={onClose}>
          记住了
        </button>
      )}
      <small>15 秒后自动收起</small>
    </>
  );
}

function SeatBoard({
  G,
  playerID,
  matchData,
  moves,
  isConnected,
  onRematch,
  rematchBusy,
  rematchError,
}) {
  const [panel, setPanel] = useState(G.result ? '结算' : '');
  const [calling, setCalling] = useState(false);
  const [selected, setSelected] = useState(null);
  const voting = G.voters.length > 0 && !G.result;
  const eligible = voting && G.voters.includes(playerID);
  const picking = calling || (eligible && !G.hasVoted);
  const seated = G.seats.includes(playerID);
  const name = (id) =>
    G.bots?.includes(id)
      ? `AI 玩家 ${Number(id) + 1}`
      : playerNameFromMatch(matchData, id);
  const last = G.shots.at(-1);
  const winner = G.result?.goodWon ? '好人获胜' : '老板和杀手获胜';
  const phase = G.result
    ? '身份揭晓'
    : voting
      ? G.tallies.length
        ? '平票加投'
        : '指认老板'
      : '现场行动';

  // Cover the card without sending a network event or announcing who looked.
  useEffect(() => {
    if (!panel) return;
    const close = () => setPanel('');
    const escape = (event) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', escape);
    let timer;
    if (panel === '我的身份') {
      timer = window.setTimeout(close, 15000);
      window.addEventListener('blur', close);
      window.addEventListener('pagehide', close);
      document.addEventListener('visibilitychange', close);
    }
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', escape);
      window.removeEventListener('blur', close);
      window.removeEventListener('pagehide', close);
      document.removeEventListener('visibilitychange', close);
    };
  }, [panel, G.card?.signal]);

  function hint() {
    if (!isConnected) return '连接中断，正在重连…';
    if (G.result) return G.result.reason;
    if (calling)
      return G.card?.aiPartner
        ? '根据 AI 老板的提示，选择目标座号并确认。'
        : '在胸前轻指目标方向，再选择对应座号并确认。';
    if (voting) {
      if (!eligible) return '你已进入旁观席，等待投票结果。';
      if (G.hasVoted) return '已匿名投票，等待其他人。';
      return G.tallies.length
        ? '首轮平票，请在并列者中重新选择老板。'
        : '选出你认为的老板。不能自投。';
    }
    if (!last)
      return G.bots?.length
        ? '先查看身份卡。与 AI 搭档时，请按卡片提示行动。'
        : '先看身份卡。老板选好暗号后，用小动作接头。';
    return last.hit
      ? `${seat(last.id)} 命中出局。目标更新，请大家重新看卡。`
      : `${seat(last.id)} 安全！目标不变，继续观察暗号。`;
  }

  function confirm() {
    if (calling) moves.callTarget(selected);
    else moves.vote(selected, G.tallies.length);
    setSelected(null);
    setCalling(false);
  }

  return (
    <section className="sk-table" aria-label="笨蛋杀手牌桌">
      <header className="sk-head">
        <strong>笨蛋杀手</strong>
        <span>{phase}</span>
        <button onClick={() => setPanel('玩法')}>玩法</button>
      </header>
      <div className="sk-case">
        <div className="sk-art">
          <span>{seated ? '我的座号' : '旁观席'}</span>
          <strong>
            {seated ? String(Number(playerID) + 1).padStart(2, '0') : '—'}
          </strong>
          <b>
            {!seated
              ? '观战中'
              : G.result
                ? G.reveal[playerID]
                : G.killer === playerID
                  ? '杀手'
                  : G.out.includes(playerID)
                    ? '已出局'
                    : '身份保密'}
          </b>
        </div>
        <div className="sk-stats">
          <span>
            命中{' '}
            <b>
              {G.out.length} / {G.goal}
            </b>
          </span>
          <span>
            失手{' '}
            <b>
              {G.shots.length - G.out.length} / {MISS_LIMIT}
            </b>
          </span>
        </div>
      </div>
      <div className="sk-roster">
        <div className="sk-sub">
          <strong>
            {G.result ? winner : voting ? '谁是老板？' : '在场玩家'}
          </strong>
          <span>
            {voting
              ? `已投 ${G.voteCount} / ${G.voters.length}`
              : `在场 ${G.seats.length - G.out.length} / ${G.seats.length}`}
          </span>
        </div>
        <div className="sk-seats">
          {G.seats.map((id) => {
            const out = G.out.includes(id);
            const self = playerID === id;
            const canPick =
              picking &&
              !self &&
              !out &&
              (calling || G.candidates.includes(id));
            const label =
              G.reveal?.[id] ??
              (out ? '出局' : G.killer === id ? '杀手' : self ? '我' : '');
            return (
              <button
                key={id}
                className="sk-seat"
                data-id={id}
                data-out={out}
                data-self={self}
                aria-pressed={selected === id}
                disabled={!canPick || !isConnected}
                onClick={() => setSelected(id)}
              >
                <b>{Number(id) + 1}</b>
                <span title={name(id)}>{name(id)}</span>
                {label && <small>{label}</small>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="sk-hint" role="status">
        {hint()}
      </div>
      <div className="sk-actions">
        {calling ? (
          <button
            onClick={() => {
              setSelected(null);
              setCalling(false);
            }}
          >
            取消
          </button>
        ) : (
          <button onClick={() => setPanel('行动记录')}>记录</button>
        )}
        {picking ? (
          <button
            className="sk-primary"
            disabled={selected == null || !isConnected}
            onClick={confirm}
          >
            {selected != null
              ? `确认${calling ? '指向' : '投给'} ${seat(selected)}`
              : calling
                ? '请选择目标'
                : '请选择老板'}
          </button>
        ) : !seated && !G.result ? (
          <button className="sk-primary" onClick={() => setPanel('玩法')}>
            查看玩法
          </button>
        ) : (
          <button
            className="sk-primary"
            onClick={() => setPanel(G.result ? '结算' : '我的身份')}
          >
            {G.result ? '查看结算' : '查看我的身份'}
          </button>
        )}
      </div>
      {panel && (
        <div className="sk-shade" onClick={() => setPanel('')}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={panel}
            className="sk-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sk-sub">
              <strong>{panel}</strong>
              <span className="sk-modal-tools">
                {panel === '行动记录' && voting && seated && (
                  <button onClick={() => setPanel('我的身份')}>我的身份</button>
                )}
                <button onClick={() => setPanel('')}>收起</button>
              </span>
            </div>
            {panel === '玩法' && <Rules goal={G.goal} />}
            {panel === '行动记录' && <Record G={G} />}
            {panel === '我的身份' && (
              <Dossier
                G={G}
                chooseSignal={moves.chooseSignal}
                onCueKiller={() => moves.cueKiller(G.shots.length)}
                isConnected={isConnected}
                onClose={() => setPanel('')}
                onCall={() => {
                  setPanel('');
                  setCalling(true);
                }}
              />
            )}
            {panel === '结算' && (
              <>
                <div className="sk-role">{winner}</div>
                <p>{G.result.reason}</p>
                <p>
                  老板 {seat(G.seats.find((id) => G.reveal[id] === '老板'))}
                  　杀手 {seat(G.killer)}
                </p>
                <p>接头暗号 · {G.signal}</p>
                <Record G={G} />
                {seated && (
                  <button
                    className="sk-primary"
                    disabled={rematchBusy}
                    onClick={onRematch}
                  >
                    再来一局
                  </button>
                )}
                {rematchError && <p role="alert">{rematchError}</p>}
                <a href="#/">返回游戏大厅</a>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function PartyLobby(props) {
  const { G, playerID, moves, isConnected, isActive, onStartWithAI } = props;
  const [roles, setRoles] = useState(G.myApplications ?? []);
  const ready = G.ready[playerID];
  function toggle(role) {
    setRoles((current) =>
      current.includes(role)
        ? current.filter((r) => r !== role)
        : [...current, role],
    );
  }
  return (
    <SharedGameLobby
      {...props}
      moves={{ ...moves, readyUp: () => moves.readyUp(roles) }}
      statusText={G.ready.every(Boolean) ? '全员已准备' : undefined}
      onStartWithAI={onStartWithAI ? () => onStartWithAI(roles) : undefined}
      title="笨蛋杀手"
      subtitle="线下聚会 · 可用 AI 补位"
      symbol="🕶️"
    >
      <section className="sk-apply" aria-label="身份申请">
        <strong>身份申请</strong>
        <span>仅自己可见</span>
        {ready ? (
          <p role="status">
            {G.ready.every(Boolean)
              ? '全员已准备，等待房主开局。'
              : '选择已保密，取消准备可修改。'}
          </p>
        ) : (
          <>
            <p>可多选，再点取消。准备或补齐开局时提交，空缺身份随机分配。</p>
            {['boss', 'killer'].map((role) => (
              <button
                key={role}
                type="button"
                aria-pressed={roles.includes(role)}
                disabled={!isConnected || !isActive}
                onClick={() => toggle(role)}
              >
                申请为{role === 'boss' ? '老板' : '杀手'}
              </button>
            ))}
          </>
        )}
      </section>
      <details className="sk-intro">
        <summary>怎么玩？本局命中 {G.goal} 人后投票</summary>
        <p>
          老板和杀手优先从对应的申请人中随机抽取，一人最多当选一种身份。空缺身份从其余玩家中随机抽取，其他人都是好人。
        </p>
        <p>
          房主可以用 AI 补齐空座。真人全部准备后自动开局。与 AI
          搭档时，打开身份卡示意杀手或查看老板提示。
        </p>
        <Rules goal={G.goal} />
      </details>
    </SharedGameLobby>
  );
}

export function SillyKillerBoard(props) {
  const { G } = props;
  if (!G.started) return <PartyLobby {...props} />;
  // A new shot or ballot closes any card, including the previous boss target.
  return <SeatBoard key={`${G.shots.length}/${G.tallies.length}`} {...props} />;
}
