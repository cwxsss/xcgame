import React, { useEffect, useRef, useState } from 'react';

export function RoomMenu({
  gameKey,
  candidates,
  managePlayer,
  title,
  roomCode,
  waiting,
  invite,
  recovery,
  refresh,
  orientation,
  rotate,
  exit,
  close,
}) {
  const [chosen, choose] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, feedback] = useState('');
  const [confirmExit, setConfirmExit] = useState(false);
  const [vibration, setVibration] = useState(() => {
    try {
      return localStorage.getItem('splendor.vibration') !== 'off';
    } catch {
      return true;
    }
  });
  const panel = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    panel.current.querySelector('button').focus({ preventScroll: true });
    return () => previous?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="tt-room-shade" onClick={close}>
      <section
        className="tt-room-drawer"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="房间功能菜单"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close();
          if (event.key !== 'Tab') return;
          const items = [
            ...panel.current.querySelectorAll(
              'button:not(:disabled), summary, a[href]',
            ),
          ].filter((item) => item.getClientRects().length);
          const last = items[items.length - 1];
          if (event.shiftKey && event.target === items[0]) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && event.target === last) {
            event.preventDefault();
            items[0].focus();
          }
        }}
      >
        <header>
          <strong>{title}</strong>
          <button type="button" aria-label="关闭菜单" onClick={close}>
            ×
          </button>
        </header>
        {confirmExit ? (
          <>
            <h3>退出游戏？</h3>
            <p>
              {gameKey === 'silly-killer'
                ? '退出后保留本机座位，重新进入房间即可继续。'
                : '将断开牌桌和语音连接，保留本机座位。对局和倒计时会继续，不会替你认输。'}
            </p>
            <button type="button" className="tt-exit" onClick={exit}>
              确认退出
            </button>
            <button type="button" onClick={() => setConfirmExit(false)}>
              取消
            </button>
          </>
        ) : (
          <>
            {roomCode}
            {gameKey === 'splendor' && (
              <button
                type="button"
                role="switch"
                aria-label="手机震动"
                aria-checked={vibration}
                className="tt-vibration-switch"
                onClick={() => {
                  const enabled = !vibration;
                  try {
                    localStorage.setItem(
                      'splendor.vibration',
                      enabled ? 'on' : 'off',
                    );
                  } catch {
                    return;
                  }
                  setVibration(enabled);
                  if (!enabled) navigator.vibrate?.(0);
                }}
              >
                手机震动 <span>{vibration ? '已开启' : '已关闭'}</span>
              </button>
            )}
            {waiting && (
              <button type="button" onClick={invite}>
                邀请好友
              </button>
            )}
            <button type="button" onClick={recovery}>
              生成回座密码
            </button>
            {!waiting && orientation && (
              <div className="tt-directions" role="group" aria-label="牌桌方向">
                {Object.entries({
                  auto: '自动',
                  landscape: '横屏',
                  portrait: '竖屏',
                }).map(([mode, name]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={orientation === mode}
                    onClick={() => rotate(mode)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            {managePlayer && candidates?.length > 0 && (
              <details className="tt-manage-seat">
                <summary>{waiting ? '转让房主' : '为掉线玩家开启托管'}</summary>
                <p>
                  {waiting
                    ? '开局前所有人取消准备后，可与在线玩家交换房主位。'
                    : '仅限离线真人。本人回来后可以取消托管。'}
                </p>
                {candidates.map((p) => (
                  <button
                    key={p.id}
                    disabled={busy}
                    onClick={async () => {
                      if (chosen !== p.id) {
                        choose(p.id);
                        feedback('');
                        return;
                      }
                      setBusy(true);
                      try {
                        await managePlayer(
                          waiting ? 'transfer-host' : 'takeover',
                          String(p.id),
                        );
                        feedback('已为 ' + p.name + ' 开启托管');
                      } catch (e) {
                        feedback(e.message);
                      } finally {
                        setBusy(false);
                        choose(null);
                      }
                    }}
                  >
                    {chosen === p.id
                      ? waiting
                        ? '确认转让给 '
                        : '确认托管 '
                      : +p.id + 1 + ' 号 · '}
                    {p.name}
                  </button>
                ))}
                {chosen != null && (
                  <button onClick={() => choose(null)} disabled={busy}>
                    取消
                  </button>
                )}
                {message && <p role="status">{message}</p>}
              </details>
            )}
            <button type="button" onClick={refresh}>
              同步房间信息<small>重新获取玩家列表并核对我的座位</small>
            </button>
            <a href="#/" onClick={close}>
              返回游戏大厅
            </a>
            <button
              type="button"
              className="tt-exit"
              onClick={() => setConfirmExit(true)}
            >
              退出游戏
            </button>
          </>
        )}
      </section>
    </div>
  );
}
