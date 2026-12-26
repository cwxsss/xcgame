import React, { useEffect, useMemo, useRef, useState } from 'react';
import qrCode from 'qrcode-generator';
import { games } from './game-catalog';

export default function Invitation({ room, url, close }) {
  const [status, setStatus] = useState('');
  const dialog = useRef(null);
  const title = games[room.game].title;
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const image = useMemo(() => {
    const code = qrCode(0, 'M');
    code.addData(url);
    code.make();
    return code.createDataURL(5, 20);
  }, [url]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('邀请链接已复制');
    } catch {
      setStatus('可长按下方链接复制');
    }
  }
  async function share() {
    try {
      await navigator.share({
        title,
        text: '来一局' + title + ' · ' + room.matchID,
        url,
      });
    } catch (err) {
      if (err.name !== 'AbortError') await copy();
    }
  }
  return (
    <dialog
      ref={dialog}
      className="room-tool invite-code"
      id="tt-room-invite"
      aria-label="房间邀请"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div>
        <header>
          <strong>邀请好友 · {title}</strong>
          <button onClick={close} aria-label="关闭">
            ×
          </button>
        </header>
        <img src={image} alt="扫描二维码加入本房间" />
        <p>扫码加入，或在大厅输入房间号</p>
        <strong className="invite-number">{room.matchID}</strong>
        <div className="room-tool-actions">
          <button onClick={copy}>复制邀请链接</button>
          {navigator.share && <button onClick={share}>分享</button>}
        </div>
        <span role="status">{status}</span>
        <a href={url} onClick={close} className="tt-invite-link">
          {url}
        </a>
      </div>
    </dialog>
  );
}
