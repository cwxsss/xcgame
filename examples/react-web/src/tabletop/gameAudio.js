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
  }, [url, volume]);

  useEffect(() => {
    const bgm = audioRef.current;
    if (!bgm) return;
    if (enabled) {
      const p = bgm.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else {
      bgm.pause();
    }
  }, [enabled]);
}

function mapPokerAudioRank(game, rank) {
  const r = Number(rank);
  if (!Number.isFinite(r)) return null;
  if (game === 'doudizhu') {
    if (r === 15) return 2;
    if (r === 16) return 15;
    if (r === 17) return 16;
    return r;
  }
  if (r === 16) return 15;
  if (r === 17) return 16;
  return r;
}

/**
 * 播放斗地主 / 掼蛋人声牌型与操作音效。
 */
export function playPokerVoice({ game, type, rank, isPass = false, onFallback } = {}) {
  if (isPass) {
    const idx = Math.floor(Math.random() * 3) + 1;
    playAudioFile(`/audio/poker/Female/pass${idx}.mp3`, { volume: 0.88, onFallback });
    return;
  }
  const mappedRank = mapPokerAudioRank(game, rank);
  let file = null;
  if (type === 'single' && mappedRank >= 2 && mappedRank <= 16) {
    file = `1_${mappedRank}.mp3`;
  } else if (type === 'pair') {
    file = mappedRank >= 2 && mappedRank <= 14 ? `2_${mappedRank}.mp3` : 'duizi.mp3';
  } else if (type === 'triple') {
    file = 'sanzhang.mp3';
  } else if (type === 'triple_1' || type === 'triple_2' || type === 'full_house') {
    file = 'sandaier.mp3';
  } else if (type === 'straight') {
    file = 'shunzi.mp3';
  } else if (type === 'double_straight') {
    file = game === 'guandan' ? 'sanliandui.mp3' : 'liandui.mp3';
  } else if (type === 'plane' || type === 'plane_single' || type === 'plane_pair' || type === 'steel_plate') {
    file = 'feiji.mp3';
  } else if (type === 'straight_flush') {
    file = 'tonghuashun.mp3';
  } else if (type === 'bomb') {
    file = 'zhadan.mp3';
  } else if (type === 'rocket' || type === 'king_bomb') {
    file = 'wangzha.mp3';
  } else if (type === 'four_2_single' || type === 'four_2_pair') {
    file = 'yapai.mp3';
  }

  if (file) {
    playAudioFile(`/audio/poker/Female/${file}`, { volume: 0.9, onFallback });
  } else {
    onFallback?.();
  }
}

/**
 * 播放麻将报牌与吃碰杠胡人声。
 */
export function playMahjongVoice({ kind, tile, onFallback } = {}) {
  if (kind === 'discard' && tile) {
    const suitMap = { m: 'wan', s: 'tiao', p: 'tong', z: 'zi' };
    const prefix = suitMap[tile.suit];
    if (prefix && tile.rank) {
      playAudioFile(`/audio/mahjong/Tile/${prefix}${tile.rank}.mp3`, {
        volume: 0.9,
        onFallback,
      });
      return;
    }
  }
  if (kind === 'chi' || kind === 'peng' || kind === 'gang' || kind === 'hu' || kind === 'zimo') {
    playAudioFile(`/audio/mahjong/Action/${kind}.mp3`, { volume: 0.92, onFallback });
    return;
  }
  if (kind === 'tickFinal') {
    playAudioFile('/audio/mahjong/warning.mp3', { volume: 0.72, onFallback });
    return;
  }
  onFallback?.();
}

/**
 * 播放牛牛牌型人声（没牛 ~ 牛牛）与牌桌音效。
 */
export function playNiuVoice({ kind, power, onFallback } = {}) {
  if ((kind === 'niuniu' || kind === 'show') && Number.isInteger(power) && power >= 0 && power <= 10) {
    playAudioFile(`/audio/niuniu/cow${power}.mp3`, { volume: 0.92, onFallback });
    return;
  }
  const map = {
    deal: 'sendcard.mp3',
    rob: 'on_bet.mp3',
    bet: 'betcoin.mp3',
    win: 'win.mp3',
    lose: 'lose.mp3',
    tickFinal: 'alert.mp3',
  };
  const file = map[kind];
  if (file) {
    playAudioFile(`/audio/niuniu/${file}`, { volume: 0.85, onFallback });
  } else {
    onFallback?.();
  }
}
