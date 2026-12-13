import React, { useEffect, useState } from 'react';
import { useGameBgm } from '../../shared/gameAudio';
import { VoicePanel } from './VoicePanel';
import {
  boostTime,
  musicChoices,
  musicSection,
  sections,
  themeUrl,
} from './music';

const settingKey = 'doudizhu.music';
const initialVolume = 45;

function readMusic() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(settingKey));
  } catch {
    // Private browsing or a discarded settings record.
  }
  return {
    track: saved?.track,
    volume:
      Number.isInteger(saved?.volume) &&
      saved.volume >= 0 &&
      saved.volume <= 100
        ? saved.volume
        : initialVolume,
    enabled: saved?.enabled !== false,
  };
}

// The player stays mounted as the lobby gives way to the table, so bidding
// continues the welcome track without restarting it.
export function useTableMusic(G, soundOn, connected, finished) {
  const [music, setMusic] = useState(readMusic);
  const [visible, setVisible] = useState(() => !document.hidden);
  const [burst, setBurst] = useState(null);
  const track =
    musicChoices.find((t) => t.id === music.track) ?? musicChoices[0];
  const theme = track.dynamic ? track.id : null;
  const section = finished ? null : musicSection(G, burst != null);
  const on = music.enabled && music.volume > 0;
  const playing = Boolean(
    section && on && visible && soundOn && connected && (G.started || theme),
  );
  const url =
    !section || (!theme && !G.started)
      ? null
      : theme
        ? themeUrl(theme, section)
        : '/audio/poker/' + track.id + '.mp3';
  useGameBgm(url, playing, (track.gain * music.volume) / 100);

  useEffect(() => {
    if (burst == null) return;
    if (!connected || finished || !G.started || G.stage !== 'play') {
      setBurst(null);
      return;
    }
    const timer = setTimeout(() => setBurst(null), boostTime);
    return () => clearTimeout(timer);
  }, [burst, connected, finished, G.started, G.stage]);

  useEffect(() => {
    const visibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);

  function save(changes) {
    const next = { ...music, ...changes };
    setMusic(next);
    try {
      localStorage.setItem(settingKey, JSON.stringify(next));
    } catch {
      // Continue using this session's preferences.
    }
  }

  return {
    track,
    section,
    theme,
    playing,
    on,
    music,
    save,
    setBurst,
    resultVolume: on ? music.volume / 100 : 0,
  };
}

export function TableMusic({
  player,
  soundOn,
  open,
  toggle,
  voices,
  switchPanel,
  audio,
}) {
  const { track, section, playing, on, music, save } = player;
  return (
    <>
      <button
        type="button"
        className="ddz-music-trigger"
        data-ddz-popup
        data-section={playing && track.dynamic ? section : undefined}
        aria-expanded={open}
        aria-label="背景音乐"
        title={playing ? track.name : '背景音乐已暂停'}
        onClick={toggle}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M5 3 14 1V11a2.6 2.2 -20 1 1-1.6-2V5L6.6 6.3v6A2.6 2.2 -20 1 1 5 10.2Z" />
          {!on && <path stroke="currentColor" strokeWidth="2" d="m1 1 14 14" />}
        </svg>
        音乐
      </button>
      {voices && <VoicePanel audio={audio} back={switchPanel} close={toggle} />}
      {open && !voices && (
        <section
          className="ddz-popover ddz-music-panel"
          aria-label="音乐设置"
          data-ddz-popup
        >
          <header>
            <strong>背景音乐</strong>
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label="播放背景音乐"
              onClick={() =>
                save({ enabled: !on, volume: music.volume || initialVolume })
              }
            >
              {on ? '已开启' : '已关闭'}
            </button>
            <button
              type="button"
              className="ddz-pop-close"
              aria-label="关闭音乐设置"
              onClick={toggle}
            >
              ×
            </button>
          </header>
          {musicChoices.map((t) => (
            <button
              type="button"
              className="ddz-track"
              key={t.id}
              aria-pressed={track === t}
              onClick={() =>
                save({
                  track: t.id,
                  enabled: true,
                  volume: music.volume || initialVolume,
                })
              }
            >
              <span aria-hidden="true">{track === t ? '✓' : '♪'}</span>
              {t.name}
              <small>
                {t === track && t.dynamic && playing
                  ? '正在播放 · ' + sections[section]
                  : t.style}
              </small>
            </button>
          ))}
          <label>
            音量
            <input
              type="range"
              min="0"
              max="100"
              value={music.volume}
              aria-label="背景音乐音量"
              onChange={(e) =>
                save({ volume: Number(e.target.value), enabled: true })
              }
            />
            <output>{music.volume}%</output>
          </label>
          <button
            type="button"
            className="ddz-voices-link"
            onClick={switchPanel}
          >
            默认语音包 <small>试听 ›</small>
          </button>
          {!soundOn && <small>当前已静音，点牌桌上的喇叭恢复声音。</small>}
        </section>
      )}
    </>
  );
}
