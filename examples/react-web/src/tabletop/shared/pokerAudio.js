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

export function pokerVoiceUrl({ game, type, rank, isPass = false } = {}) {
  if (isPass) {
    const idx = Math.floor(Math.random() * 3) + 1;
    return `/audio/poker/Female/pass${idx}.mp3`;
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
    [
      'airplane',
      'airplane_1',
      'airplane_2',
      'plane',
      'plane_single',
      'plane_pair',
      'steel_plate',
    ].includes(type)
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

  return file ? `/audio/poker/Female/${file}` : null;
}

export function playPokerVoice(options = {}) {
  const url = pokerVoiceUrl(options);
  const { isPass, onFallback } = options;
  if (url) {
    playAudioFile(url, { volume: isPass ? 0.88 : 0.9, onFallback });
  } else {
    onFallback?.();
  }
}
