import { useEffect, useRef } from 'react';

const audioTemplateCache = new Map();

/**
 * 播放静态音频文件；若浏览器拦截自动播放或加载失败则静默/回退。
 */
export function playAudioFile(url, { volume = 0.85, onFallback } = {}) {
  if (!url || typeof Audio === 'undefined') {
    onFallback?.();
    return;
  }
  try {
    let base = audioTemplateCache.get(url);
    if (!base) {
      base = new Audio(url);
      base.preload = 'auto';
      audioTemplateCache.set(url, base);
    }
    const inst = base.cloneNode();
    inst.volume = volume;
    const p = inst.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        onFallback?.();
      });
    }
  } catch {
    onFallback?.();
  }
}

/**
 * 管理牌桌循环背景音乐（BGM），并在浏览器拦截首次自动播放时监听交互自动解锁。
 */
export function useGameBgm(url, enabled, volume = 0.22) {
  const audioRef = useRef(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!url || typeof Audio === 'undefined') return undefined;
    const bgm = new Audio(url);
    bgm.loop = true;
    bgm.volume = volume;
    audioRef.current = bgm;

    let unlocked = false;
    const tryPlay = () => {
      if (!enabledRef.current || !audioRef.current) return;
      const p = audioRef.current.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          unlocked = true;
        }).catch(() => {});
      }
    };

    if (enabled) {
      tryPlay();
    }

    const onGesture = () => {
      if (!unlocked && enabledRef.current) {
        tryPlay();
      }
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      bgm.pause();
      bgm.src = '';
      if (audioRef.current === bgm) {
        audioRef.current = null;
      }
    };
  }, [url]);

  // Moving a volume slider must not restart the current track.
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [url, volume]);

  useEffect(() => {
    const bgm = audioRef.current;
    if (!bgm) return;
    if (enabled) {
      // Changing both URL and enabled in one render already starts this clip.
      if (!bgm.paused) return;
      const p = bgm.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else {
      bgm.pause();
    }
  }, [enabled]);
}
