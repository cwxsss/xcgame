import { playAudioFile } from './gameAudio';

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
export function playPokerVoice({
  game,
  type,
  rank,
  isPass = false,
  onFallback,
} = {}) {
  if (isPass) {
    const idx = Math.floor(Math.random() * 3) + 1;
    playAudioFile(`/audio/poker/Female/pass${idx}.mp3`, {
      volume: 0.88,
      onFallback,
    });
    return;
  }
  const mappedRank = mapPokerAudioRank(game, rank);
  let file = null;
  if (type === 'single' && mappedRank >= 2 && mappedRank <= 16) {
    file = `1_${mappedRank}.mp3`;
  } else if (type === 'pair') {
    file =
      mappedRank >= 2 && mappedRank <= 14 ? `2_${mappedRank}.mp3` : 'duizi.mp3';
  } else if (type === 'triple') {
    file = 'sanzhang.mp3';
  } else if (
    type === 'triple_1' ||
    type === 'triple_2' ||
    type === 'full_house'
  ) {
    file = 'sandaier.mp3';
  } else if (type === 'straight') {
    file = 'shunzi.mp3';
  } else if (type === 'double_straight') {
    file = game === 'guandan' ? 'sanliandui.mp3' : 'liandui.mp3';
  } else if (
    type === 'plane' ||
    type === 'plane_single' ||
    type === 'plane_pair' ||
    type === 'steel_plate'
  ) {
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
