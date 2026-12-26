import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const globalAchievements: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    title: '全球成就',
    description: '查看Avalon Game中的全球成就统计',
    openAchievements: '公开成就',
    hiddenAchievements: '隐藏成就',
    globalSummary: '全球成就统计',
    totalUsers: '总玩家数',
    globalCompletion: '{percentage}%的玩家已解锁此成就',
  },
};

export default globalAchievements;
