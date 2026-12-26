import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const percival: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    generalInformation: '一般信息：',
    percivalRole:
      '派西维尔的角色是保护并正确识别{merlin}，以防止{merlin}被莫德雷德的爪牙刺杀。派西维尔在游戏开始时会看到{merlin}和{morgana}，但必须辨别谁是谁而不暴露他们的身份。',
    generalTips: '一般提示：',
    understandYourRole: '理解你的角色：',
    youAreProtector: '知道你是{merlin}的主要保护者之一，你的主要目标是隐藏{merlin}的身份。',
    payAttentionToBehavior: '注意行为：',
    observeBehaviors:
      '观察被标识为{merlin}和{morgana}的两名玩家的行为和建议。尝试根据他们如何指导团队来推断谁是真正的{merlin}。',
    beSubtle: '保持低调：',
    beCarefulWithDefense:
      '在为你相信是{merlin}的人辩护或接受其建议时，请保持低调。直接保护{merlin}可能会导致{morgana}和莫德雷德的爪牙识别并随后刺杀{merlin}。',
    strategicTips: '战略提示：',
    createAmbiguity: '制造模糊：',
    actingUnsure:
      '有时，表现得不确定或怀疑可以帮助保护{merlin}的身份。如果邪恶的玩家不确定谁是{merlin}，他们就更难通过刺杀{merlin}来赢得游戏。',
    communicateThroughVotes: '通过投票沟通：',
    votingPatterns:
      '投票模式可以是细微的沟通方式。派西维尔可以通过投票显示对{merlin}怀疑选择的同意或不同意，而无需公开讨论。',
    guideQuietly: '悄悄指引：',
    subtlyGuide:
      '派西维尔看不到其他玩家的阵营，也不能阻止刺杀。在不含{morgana}的经典配置中，显示的梅林候选人没有真假之分。',
    protectMerlinToTheEnd: '保护梅林到底：',
    takingSuspicion:
      '在游戏的最后阶段，要准备好承担怀疑，以保护{merlin}的身份，尤其是当你已经确立自己是一个值得信赖的好人时。',
    playingAsPercival:
      '在Avalon中扮演派西维尔是一个独特的挑战，需要结合细微技巧、洞察力和战略误导。你的角色对于保护{merlin}并确保正义力量的胜利至关重要。保持警惕，制定策略，最重要的是，务必不惜一切代价保护{merlin}。',
    seoTeam: '好人。帮助三次任务成功，并保护{merlin}免遭刺杀。',
    seoAbility: '在包含{morgana}的经典配置中，派西维尔看到{merlin}和{morgana}两名候选人，但无法直接区分。',
    seoLimit:
      '派西维尔看不到其他玩家的阵营，也不能阻止刺杀。在不含{morgana}的经典配置中，显示的梅林候选人没有真假之分。',
    seoScenario1:
      '如果两名候选人推荐不同的队伍，请结合任务结果和投票比较理由。自信并不能证明谁是梅林；不要公开指出你相信的候选人。',
    seoScenario2: '任务成功不代表所有队员都是好人，坏人也能出成功。第三次成功后仍要保护梅林，因为刺杀仍可能改变胜负。',
  },
};
