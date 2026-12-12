import { playAudioFile } from '../../shared/gameAudio';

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
  if (
    kind === 'chi' ||
    kind === 'peng' ||
    kind === 'gang' ||
    kind === 'hu' ||
    kind === 'zimo'
  ) {
    playAudioFile(`/audio/mahjong/Action/${kind}.mp3`, {
      volume: 0.92,
      onFallback,
    });
    return;
  }
  if (kind === 'tickFinal') {
    playAudioFile('/audio/mahjong/warning.mp3', { volume: 0.72, onFallback });
    return;
  }
  onFallback?.();
}
