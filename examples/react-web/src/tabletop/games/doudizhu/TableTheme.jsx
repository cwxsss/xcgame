import React, { useState } from 'react';
import { themeImage, themes } from './card-image';
import { AnimalAvatar } from './AnimalAvatar';

const settingKey = 'doudizhu.theme';
const portraitKey = 'doudizhu.portrait';

export function useTableTheme() {
  const [avatars, setAvatars] = useState(() => {
    try {
      return localStorage.getItem(portraitKey) === 'animals';
    } catch {
      return false;
    }
  });
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(settingKey);
      if (saved === 'gilded' || themes.some(({ id }) => id === saved)) {
        return saved;
      }
    } catch {
      // 浏览器禁用存储时只在本局使用。
    }
    return themes[0].id;
  });
  function save(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // 不影响当前牌局切换装扮。
    }
  }
  return {
    theme,
    avatars,
    onChange(id) {
      setTheme(id);
      save(settingKey, id);
    },
    onPortraitChange(enabled) {
      setAvatars(enabled);
      save(portraitKey, enabled ? 'animals' : 'people');
    },
  };
}

export function TableScenery({ theme, lobby = false, seats, avatars }) {
  const original = theme === 'gilded';
  if (original && !seats) return null;
  return (
    <div
      className={`ddz-scenery${lobby ? ' is-lobby' : ''}`}
      aria-hidden="true"
    >
      {!original && <img src={themeImage(theme, 'scene')} alt="" />}
      {!original && !lobby && <img src={themeImage(theme, 'table')} alt="" />}
      {seats &&
        Object.entries(seats).map(([side, id]) => (
          <span
            key={side}
            className={`ddz-portrait is-${side}${avatars ? ' is-avatar' : ''}`}
            data-ddz-seat={id}
          >
            {avatars && <AnimalAvatar seat={String(id)} />}
          </span>
        ))}
    </div>
  );
}

export function TableTheme({
  theme,
  onChange,
  avatars,
  onPortraitChange,
  open,
  toggle,
}) {
  function choose(id) {
    onChange(id);
    toggle();
  }
  return (
    <>
      <button
        type="button"
        className="ddz-theme-trigger"
        data-ddz-popup
        aria-expanded={open}
        aria-label="牌桌装扮"
        onClick={toggle}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8 3a4 4 0 0 0 8 0l6 3-2 6-3-1v10H7V11l-3 1-2-6Z" />
        </svg>
        装扮
      </button>
      {open && (
        <section
          className="ddz-popover ddz-theme-panel"
          aria-label="选择整套装扮"
          data-ddz-popup
        >
          <header>
            <strong>牌桌装扮</strong>
            <button
              type="button"
              disabled={theme === 'gilded'}
              onClick={() => choose('gilded')}
            >
              恢复原版
            </button>
            <button
              type="button"
              className="ddz-pop-close"
              aria-label="关闭装扮"
              onClick={toggle}
            >
              ×
            </button>
          </header>
          <div
            className="ddz-portrait-choices"
            role="group"
            aria-label="角色外观"
          >
            <button
              type="button"
              aria-pressed={!avatars}
              onClick={() => onPortraitChange(false)}
            >
              人物立绘
            </button>
            <button
              type="button"
              aria-pressed={avatars}
              onClick={() => onPortraitChange(true)}
            >
              <span>
                {['0', '1', '2'].map((id) => (
                  <AnimalAvatar key={id} seat={id} />
                ))}
              </span>
              动物头像
            </button>
          </div>
          <div className="ddz-theme-choices">
            {themes.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                data-choice={id}
                aria-pressed={theme === id}
                onClick={() => choose(id)}
              >
                <span className="ddz-theme-sample">
                  <TableScenery theme={id} />
                  <img src={themeImage(id, 'small')} alt="" />
                  <img src={themeImage(id, 'big')} alt="" />
                </span>
                {name}
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
