import { VoiceSpeakerBadge } from '../../shared/VoiceSpeakerBadge';
import React, { useState } from 'react';
import {
  SharedGameLobby,
  SharedResultBanner,
  playerNameFromMatch,
} from '../../shared/SharedGameLobby';

const ROLE_TEXT = {
  red: '红队',
  blue: '蓝队',
  neutral: '路人',
  assassin: '刺客',
};

export function CodenamesBoard({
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
  const [clueWord, setClueWord] = useState('');
  const [clueCount, setClueCount] = useState('2');

  const myId = String(playerID);
  const myTeam = G.teams?.[myId] ?? 'red';
  const amSpymaster = G.spymasters?.[myTeam] === myId;

  if (!G.started) {
    const redCount = Object.values(G.teams ?? {}).filter((t) => t === 'red').length;
    const blueCount = Object.values(G.teams ?? {}).filter((t) => t === 'blue').length;
    const validTeams = redCount >= 2 && blueCount >= 2;
    const isMyReady = Boolean(G.ready?.[Number(playerID)]);

    return (
      <SharedGameLobby
        title="行动代号"
        subtitle="4–8 人分队猜词推理"
        symbol="🕵️"
        G={G}
        ctx={ctx}
        moves={moves}
        playerID={playerID}
        matchData={matchData}
        isActive={isActive}
        isConnected={isConnected}
        onStartWithAI={onStartWithAI}
        startingWithAI={startingWithAI}
        seatLabel={(idx) => {
          const team = G.teams?.[String(idx)] ?? 'red';
          const isSpy = G.spymasters?.[team] === String(idx);
          return `${team === 'red' ? '红队' : '蓝队'}·${isSpy ? '队长' : '队员'}`;
        }}
      >
        <div className="cn-lobby-team-tools">
          <button
            type="button"
            className={`mg-btn ${myTeam === 'red' ? 'is-red-active' : ''}`}
            disabled={isMyReady || !isConnected}
            onClick={() => moves.switchTeam('red')}
          >
            加入红队（{redCount}人）
          </button>
          <button
            type="button"
            className={`mg-btn ${myTeam === 'blue' ? 'is-blue-active' : ''}`}
            disabled={isMyReady || !isConnected}
            onClick={() => moves.switchTeam('blue')}
          >
            加入蓝队（{blueCount}人）
          </button>
          <button
            type="button"
            className="mg-btn is-gold"
            disabled={isMyReady || amSpymaster || !isConnected}
            onClick={() => moves.becomeSpymaster()}
          >
            {amSpymaster ? '我已是本队队长' : '担任本队队长'}
          </button>
        </div>
        {!validTeams && (
          <p className="mg-hint-warn">红队和蓝队需各有至少 2 名玩家（1队长 + 1队员）才能开局</p>
        )}
      </SharedGameLobby>
    );
  }

  const redLeft = G.cards.filter((c) => c.role === 'red' && !c.revealed).length;
  const blueLeft = G.cards.filter((c) => c.role === 'blue' && !c.revealed).length;
  const redTotalLeft =
    G.spymasters?.red === myId || G.spymasters?.blue === myId || G.winnerTeam
      ? redLeft
      : (G.firstTeam === 'red' ? 9 : 8) -
        G.cards.filter((c) => c.revealed && c.role === 'red').length;
  const blueTotalLeft =
    G.spymasters?.red === myId || G.spymasters?.blue === myId || G.winnerTeam
      ? blueLeft
      : (G.firstTeam === 'blue' ? 9 : 8) -
        G.cards.filter((c) => c.revealed && c.role === 'blue').length;

  const isMyTeamTurn = !ctx.gameover && G.turnTeam === myTeam;
  const canGiveClue =
    isMyTeamTurn && G.stage === 'clue' && amSpymaster && isConnected;
  const canGuess =
    isMyTeamTurn && G.stage === 'guess' && !amSpymaster && isConnected;

  function submitClue(e) {
    e.preventDefault();
    if (!canGiveClue || !clueWord.trim()) return;
    moves.giveClue(clueWord.trim(), Number(clueCount));
    setClueWord('');
  }

  return (
    <div className="mg-board-wrap cn-arena">
      <div className="cn-top-bar">
        <div className="cn-top-left">
          <span className={`mg-pill ${isConnected ? 'is-live' : 'is-warn'}`}>
            {isConnected ? '在线' : '重连中'}
          </span>
          <span className={`cn-role-badge ${myTeam === 'red' ? 'is-red' : 'is-blue'}`}>
            <span className="cn-role-dot" aria-hidden="true" />
            {myTeam === 'red' ? '红队' : '蓝队'} ·{' '}
            {amSpymaster ? '情报队长' : '外勤特工'}
          </span>
        </div>
        <div className="cn-score-rack">
          <div className={`cn-score-chip is-red${G.turnTeam === 'red' && !ctx.gameover ? ' is-active' : ''}`}>
            <span className="cn-score-label">红方待破译</span>
            <strong className="cn-score-num">{redTotalLeft}</strong>
          </div>
          <div className={`cn-score-chip is-blue${G.turnTeam === 'blue' && !ctx.gameover ? ' is-active' : ''}`}>
            <span className="cn-score-label">蓝方待破译</span>
            <strong className="cn-score-num">{blueTotalLeft}</strong>
          </div>
        </div>
      </div>

      <SharedResultBanner
        ctx={ctx}
        matchData={matchData}
        canRestart={String(playerID) === '0'}
        onRestart={() => moves.restartMatch?.()}
        resultRows={[
          { id: 'red', name: '红队', detail: `${redTotalLeft} 张未破译` },
          { id: 'blue', name: '蓝队', detail: `${blueTotalLeft} 张未破译` },
        ].sort((a, b) => Number(b.id === G.winnerTeam) - Number(a.id === G.winnerTeam))}
      />

      {/* 固定高度指令中枢，避免出题/猜词/等待状态切换导致牌桌高度跳动 */}
      <div className="cn-command-slot">
        {ctx.gameover ? (
          <div className="cn-command-idle">本局行动已归档，请查看上方结算报告</div>
        ) : G.stage === 'clue' ? (
          canGiveClue ? (
            <form className="cn-clue-form" onSubmit={submitClue}>
              <span className={`cn-stage-tag ${G.turnTeam === 'red' ? 'is-red' : 'is-blue'}`}>
                发布密令
              </span>
              <input
                value={clueWord}
                onChange={(e) => setClueWord(e.target.value)}
                placeholder="输入关联提示词（1个词）"
                maxLength={20}
                required
              />
              <select
                value={clueCount}
                onChange={(e) => setClueCount(e.target.value)}
                aria-label="关联词数量"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => (
                  <option key={n} value={String(n)}>
                    {n === 0 ? '无限 (0)' : `${n} 个词`}
                  </option>
                ))}
              </select>
              <button type="submit" className="mg-btn is-gold">
                下达密令
              </button>
            </form>
          ) : (
            <div className="cn-turn-banner">
              <span className={`cn-stage-tag ${G.turnTeam === 'red' ? 'is-red' : 'is-blue'}`}>
                加密等待
              </span>
              <span>
                等待{' '}
                <b>
                  {G.turnTeam === 'red' ? '红队' : '蓝队'}队长（
                  {playerNameFromMatch(matchData, G.spymasters?.[G.turnTeam])}<VoiceSpeakerBadge id={G.spymasters?.[G.turnTeam]} />）
                </b>{' '}
                发送接头暗号…
              </span>
            </div>
          )
        ) : (
          <div className="cn-turn-banner is-guess">
            <div className="cn-guess-info">
              <span className={`cn-stage-tag ${G.turnTeam === 'red' ? 'is-red' : 'is-blue'}`}>
                {G.turnTeam === 'red' ? '红队破译' : '蓝队破译'}
              </span>
              <strong className="cn-clue-badge">
                {G.clue?.word} × {G.clue?.count === 0 ? '∞' : G.clue?.count}
              </strong>
              <span className="cn-guess-left">
                剩余机会：{G.guessesLeft > 9 ? '不限' : `${G.guessesLeft} 次`}
              </span>
            </div>
            {canGuess && (
              <button
                type="button"
                className="mg-btn is-primary cn-end-guess-btn"
                onClick={() => moves.endGuess()}
              >
                结束本轮猜词
              </button>
            )}
          </div>
        )}
      </div>

      <div className="cn-grid" role="grid" aria-label="行动代号词卡矩阵">
        {G.cards.map((card, idx) => {
          const roleClass = card.role ? `is-role-${card.role}` : 'is-hidden';
          return (
            <button
              key={card.id}
              type="button"
              className={`cn-card ${roleClass}${card.revealed ? ' is-revealed' : ''}${amSpymaster && !card.revealed ? ' is-spy-peek' : ''}${canGuess && !card.revealed ? ' is-clickable' : ''}`}
              disabled={!canGuess || card.revealed}
              onClick={() => moves.guessCard(idx)}
            >
              <span className="cn-card-idx">#{String(idx + 1).padStart(2, '0')}</span>
              <span className="cn-card-word">{card.word}</span>
              <span className="cn-card-foot">
                {(card.revealed || amSpymaster) && card.role ? (
                  <small className="cn-card-role">{ROLE_TEXT[card.role]}</small>
                ) : (
                  <small className="cn-card-code">CLASSIFIED</small>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mg-log-box cn-log-box">
        {G.log?.length > 0 ? (
          G.log.slice(0, 8).map((item, idx) => (
            <div key={idx} className="mg-log-line">
              {item}
            </div>
          ))
        ) : (
          <div className="mg-log-line is-muted">行动记录将在此显示…</div>
        )}
      </div>
    </div>
  );
}
