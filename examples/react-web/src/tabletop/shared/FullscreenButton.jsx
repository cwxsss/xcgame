import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  enterFullscreen,
  exitFullscreen,
  isFullscreen as active,
} from './match-fullscreen';

function fullscreenHelp() {
  if (
    navigator.standalone ||
    window.matchMedia('(display-mode: standalone)').matches
  )
    return '已从主屏幕打开。当前系统不支持进一步隐藏状态栏。';
  if (/iPhone|iPad|iPod/.test(navigator.userAgent))
    return '请用 Safari 打开，点“共享”→“添加到主屏幕”，开启“作为网页 App 打开”，再从桌面进入。';
  return '当前浏览器未能进入全屏。请用系统浏览器打开，或在浏览器菜单中选择“添加到主屏幕”。';
}

export function FullscreenButton({ showLabel = false }) {
  const [full, setFull] = useState(active);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const sync = () => {
      setFull(active());
      setNotice('');
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    sync();
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 6500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function toggle() {
    try {
      if (active()) {
        await exitFullscreen();
      } else if (!(await enterFullscreen())) {
        setNotice(fullscreenHelp());
      }
    } catch {
      setNotice(
        active() ? '请使用系统返回手势或 Esc 键退出全屏。' : fullscreenHelp(),
      );
    }
  }

  const label = full ? '退出全屏' : '进入全屏';
  return (
    <>
      <button
        type="button"
        className="tt-fullscreen"
        onClick={toggle}
        aria-pressed={full}
        aria-label={label}
        title={label}
      >
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path
            d={
              full
                ? 'M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6'
                : 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6'
            }
          />
        </svg>
        {showLabel && (full ? '退出全屏' : '全屏')}
      </button>
      {notice &&
        createPortal(
          <div className="tt-fullscreen-help" role="status">
            {notice}
          </div>,
          document.body,
        )}
    </>
  );
}
