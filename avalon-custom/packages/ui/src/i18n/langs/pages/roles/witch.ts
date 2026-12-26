import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const witch: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆女巫：隐藏任务结果与阵营查验',
    seoTeam: '坏人。本站{witch}每局只能使用一次特殊能力。',
    seoAbility: '女巫可以隐藏一次任务的结果。随后，女巫以外的一名随机玩家获得查验某位玩家显示阵营的权利。',
    seoLimit: '女巫能把失败变成成功吗？不能，只隐藏信息，不改变实际结果。随机选中的是查验者，不是被查验的目标。',
    seoScenario1: '当缺少公开任务信息有利于坏人时，可以考虑隐藏，但要权衡新查验可能给全桌带来的信息。',
    seoScenario2: '查验为好人可能是{trickster}，为坏人可能是{troublemaker}。结合本局启用的角色和任务历史判断。',
    generalTipsTitle: '一般提示：',
    sowSeedsTitle: '播下困惑的种子：',
    sowSeedsText: '利用你的技能让玩家对任务结果产生不确定性，在善良力量的行列中引起怀疑和犹豫。',
    collaborateTitle: '与其他邪恶势力合作：',
    collaborateText: '隐藏任务前务必权衡后果，仅在对己方有利时使用此能力。',
    utilizePowerTitle: '战略性地使用你的能力：',
    utilizePowerText:
      '时机决定一切——你只能使用一次能力。隐藏任务结果时，会触发其他玩家的忠诚检验。选择最能制造混乱并保护盟友的时机。',
  },
};
