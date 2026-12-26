import type { TLanguage } from '@/i18n/interface';

type WikiPlayMessages = { title: string; description: string; play: string; playAi: string; rules: string };

export const wikiPlay: Record<TLanguage, WikiPlayMessages> = {
  'zh-CN': {
    title: '准备好玩阿瓦隆了吗？',
    description: '和5–10位朋友在浏览器中免费游玩，或尝试独自与AI对局。游玩需要账号。',
    play: '在线玩阿瓦隆',
    playAi: '与AI游玩',
    rules: '阅读规则',
  },
};
