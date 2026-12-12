export const sections = {
  welcome: '开场',
  normal: '对局',
  exciting: '高潮',
  win: '胜利',
  lose: '失败',
};
export const boostTime = 8000;
export const musicChoices = [
  {
    id: 'classic',
    name: '欢乐经典',
    style: '随牌局切换',
    gain: 0.5,
    dynamic: true,
  },
  { id: 'bg_ddz', name: '原有配乐', style: '经典牌桌', gain: 1 },
];

// Only public counts are available for the other seats. An empty hand is
// handled by the one-shot settlement cue, never by a looping track.
export function musicSection(G, boosted) {
  if (G.winners) return null;
  if (!G.started || G.stage !== 'play') return 'welcome';
  const endgame = G.players.some(
    ({ handCount }) => handCount === 1 || handCount === 2,
  );
  return boosted || endgame ? 'exciting' : 'normal';
}

export function themeUrl(theme, section) {
  return '/audio/poker/' + theme + '/' + section + '.mp3';
}
