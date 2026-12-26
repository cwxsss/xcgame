import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const leaderboard: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    title: 'Avalon — 排行榜',
    trueskill: 'TrueSkill',
    roles: '角色',
    error: '加载排行榜数据失败',
    player: '玩家',
    confidence: '置信度',
    winRate: '胜率',
    games: '游戏局数',
    rating: '评分',
  },
};
