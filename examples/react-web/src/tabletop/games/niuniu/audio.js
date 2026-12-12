import { playAudioFile } from '../../shared/gameAudio';

/**
 * 播放牛牛牌型人声（没牛 ~ 牛牛）与牌桌音效。
 */
export function playNiuVoice({ kind, power, onFallback } = {}) {
  if (
    (kind === 'niuniu' || kind === 'show') &&
    Number.isInteger(power) &&
    power >= 0 &&
    power <= 10
  ) {
    playAudioFile(`/audio/niuniu/cow${power}.mp3`, {
      volume: 0.92,
      onFallback,
    });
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
