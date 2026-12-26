import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const minion: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆爪牙的规则与策略',
    seoTeam: '坏人。{minion}是普通坏人，没有莫德雷德躲过梅林视野的能力。',
    seoAbility: '开局认识坏人队友，但不包括{oberon}和{wraith}。参加任务时可选择成功或失败。',
    seoLimit:
      '梅林能看到莫德雷德的爪牙吗？能。这个称呼不会赋予{mordred}躲过{merlin}的能力。出成功也不会让爪牙变成好人。',
    seoScenario1: '队伍里有另一名坏人时，两张失败牌可能暴露多名坏人。要考虑是否有强制出失败的角色。',
    seoScenario2: '出成功可以为后续任务争取信任。这是策略选择，不是好人身份的证明。',
    strategicTipsTitle: '策略提示:',
    tipDiscreetCollaborationTitle: '谨慎合作:',
    tipDiscreetCollaborationText: '队伍里有另一名坏人时，两张失败牌可能暴露多名坏人。要考虑是否有强制出失败的角色。',
    tipDeceptionTitle: '欺骗:',
    tipDeceptionText: '精通欺骗的艺术。伪装成"正义"一员可以帮助你影响对方决策并保护你的身份。',
    tipPublicDemeanorTitle: '公共形象:',
    tipPublicDemeanorText: '注意你的公开言行。尽量避免过分防备或过于激进,以免引起他人怀疑。',
  },
};
