import React, { createContext, useContext, useRef } from 'react';

export const WaitingContext = createContext(null);
export function WaitingTools() {
  const tools = useContext(WaitingContext);
  const roster = useRef(null);
  if (!tools) return null;
  const { invite, roomCode, players } = tools;
  return (
    <div className="tt-waiting-tools">
      {roomCode}
      <button type="button" onClick={() => roster.current.showModal()}>
        名单
      </button>
      <button type="button" className="tt-wait-invite" onClick={invite}>
        邀请好友
      </button>
      <dialog
        className="room-tool tt-roster"
        aria-label="座位名单"
        ref={roster}
      >
        <div>
          <header>
            <strong>座位名单</strong>
            <button
              type="button"
              aria-label="关闭名单"
              onClick={() => roster.current.close()}
            >
              ×
            </button>
          </header>
          {players.map((p) => (
            <p key={p.id}>
              <b>
                {Number(p.id) + 1} 号{Number(p.id) === 0 ? ' · 房主' : ''}
              </b>
              <span>{p.name ?? '空座'}</span>
              <small>{p.name ? (p.isConnected ? '在线' : '离线') : ''}</small>
            </p>
          ))}
        </div>
      </dialog>
    </div>
  );
}
