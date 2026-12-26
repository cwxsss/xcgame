import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const guinevere: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆桂妮薇儿：兰斯洛特信息与刺杀规则',
    seoTeam: '好人。本站的{guinevere}也可以成为刺杀目标。',
    seoAbility: '桂妮薇儿知道哪两名玩家是兰斯洛特，但看不到谁是好人、谁是坏人。',
    seoLimit: '桂妮薇儿知道好兰斯洛特是谁吗？不知道。认出两人不等于知道当前阵营，阵营转换也可能改变先前的判断。',
    seoScenario1: '一名兰斯洛特参加失败任务时，要分析整个队伍，不能直接认定是他出失败。',
    seoScenario2: '阵营转换后重新评估先前判断。公开指出两名兰斯洛特前，先考虑是否会暴露自己并遭到刺杀。',
    credits: "鸣谢:{'@'}Robrun",
    generalTipsTitle: '基本提示:',
    cautiousKnowledgeTitle: '谨慎对待你的知识:',
    cautiousKnowledgeText: '{guinevere}必须利用她的洞察力,巧妙地引导盟友走向胜利,同时不暴露自己的角色。',
    useHintsTitle: '巧妙使用提示:',
    useHintsText: '为团队提供细腻提示而不过于直白,对于{guinevere}来说至关重要。',
    balanceGameplayTitle: '保持游戏平衡:',
    balanceGameplayText: '有时候,看起来过于博学并不理想。有意的失误或沉默可能会引导邪恶势力走向错误方向。',
  },
};
