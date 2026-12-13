import React, { useEffect, useState } from 'react';
import { voiceGroups, voiceUrl } from './voicePack';
import './styles/voices.css';

const packs = { male: voiceGroups('male'), female: voiceGroups('female') };

export function VoicePanel({ audio, back, close }) {
  const [voice, setVoice] = useState('male');
  const [category, setCategory] = useState('对局语音');
  const [playing, setPlaying] = useState(null);
  const [notice, setNotice] = useState('');
  const groups = packs[voice];

  useEffect(() => {
    setNotice('');
    return () => audio?.stopPreview();
  }, [voice, category, audio]);

  function preview(file) {
    setNotice('');
    if (playing === file) {
      audio.stopPreview();
      return;
    }
    audio.stopPreview();
    setPlaying(file);
    const started = audio.playExtra(
      voiceUrl(voice, file),
      () => setPlaying(null),
      () => setNotice('当前录音无法播放'),
    );
    if (!started) {
      setPlaying(null);
      setNotice('请等牌桌语音播完再试听');
    }
  }

  return (
    <section
      className="ddz-popover ddz-music-panel ddz-voice-panel"
      data-ddz-popup
      aria-label="默认语音包"
    >
      <header>
        <button
          type="button"
          className="ddz-pop-close"
          onClick={back}
          aria-label="返回音乐设置"
        >
          ‹
        </button>
        <strong>默认语音包</strong>
        <small>仅自己可听</small>
        <button
          type="button"
          className="ddz-pop-close"
          onClick={close}
          aria-label="关闭语音包"
        >
          ×
        </button>
      </header>
      <div className="ddz-voice-picker">
        <select
          aria-label="语音分类"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          {Object.keys(groups).map((name) => (
            <option key={name} value={name}>
              {name} · {groups[name].length}
            </option>
          ))}
        </select>
        {['male', 'female'].map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={voice === id}
            onClick={() => setVoice(id)}
          >
            {id === 'male' ? '男声' : '女声'}
          </button>
        ))}
      </div>
      {(!audio || notice) && (
        <small role="status">
          {audio ? notice : '请在联网并开启音效后试听'}
        </small>
      )}
      <div key={category + voice} className="ddz-voice-list">
        {groups[category].map(([file, label]) => (
          <button
            type="button"
            key={file}
            disabled={!audio}
            aria-pressed={playing === file}
            onClick={() => preview(file)}
          >
            <span aria-hidden="true">{playing === file ? '■' : '▶'}</span>
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
