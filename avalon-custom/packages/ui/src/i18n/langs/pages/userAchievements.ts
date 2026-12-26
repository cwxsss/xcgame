import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const userAchievements: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    title: '用户成就',
    description: '跟踪您在Avalon Game中的成就和进度',
    openAchievements: '公开成就',
    hiddenAchievements: '隐藏成就',
    summary: '成就摘要',
    completed: '已完成',
  },
};

export default userAchievements;
