import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const trickster: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆欺诈师：假阵营查验与梅林视野',
    seoTeam: '坏人。查验显示好人不会改变你的真实阵营。',
    seoAbility: '本站{trickster}在阵营查验中显示为好人，包括{ladyOfLake}、{cleric}及{witch}提供的查验。',
    seoLimit: '欺诈师能躲过梅林吗？不能，{merlin}仍看到他是坏人。{troublemaker}正好相反：本身是好人，查验却显示坏人。',
    seoScenario1: '好人查验结果可以支持你的伪装，但不证明失败任务中没有坏人。',
    seoScenario2: '如果梅林的公开推理与好人查验结果冲突，不要用反应暴露私有信息：其他人不知道是否由欺诈师造成。',
    generalTipsTitle: '一般提示:',
    generalTipsCultivateTrustTitle: '培养可信的人设:',
    generalTipsCultivateTrust: `
		 成功欺骗其他玩家需要建立信誉。行为一致并帮助完成任务以获取信任。
		`,
    generalTipsCreateConfusionTitle: '制造混乱:',
    generalTipsCreateConfusion: `
		 巧妙地在其他角色上播下怀疑的种子，转移注意力，避免真正的正义方成员受怀疑。
		`,
    generalTipsMonitorInfluenceTitle: '监控你的影响力:',
    generalTipsMonitorInfluence: `
		 跟踪其他人对你的看法，并调整策略以维持你的掩饰。
		`,
  },
};
