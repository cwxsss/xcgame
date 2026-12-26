import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const lovers: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆恋人：特里斯坦、伊索德与刺杀',
    seoTeam: '好人。{tristan}与{isolde}是同一阵营的两个独立角色。',
    seoAbility: '恋人开局知道彼此的身份，因此各有一名已知的好人队友，但不会得知其他玩家的信息。',
    seoLimit:
      '只猜中一名恋人就能让坏人获胜吗？不能。本站选择刺杀恋人时，必须同时认出特里斯坦和伊索德。这是变体角色，不属于经典基础角色组。',
    seoScenario1: '你可以相信伴侣的阵营，但加入第三名未知玩家仍有风险。提议队伍时用公开信息说明理由。',
    seoScenario2: '总是维护同一名玩家可能暴露两人的关系。独立说明投票理由，不要公开宣布伴侣的身份。',
    credits: "鸣谢：{'@'}Vermilion0",
    generalTips: '一般提示：',
    maintainIndividualPersonas: '<strong>保持个人身份：</strong>彼此独立行动以避免形成可能导致你们共同发现的模式。',
    protectEachOther:
      '<strong>保护彼此：</strong>注意游戏的流程，如果怀疑落在一个人的身上，另一个人应该微妙地转移注意力，而不是明显地。',
    disguiseYourGameplay: '<strong>伪装你的玩法：</strong>偶尔投票或互相争论以打消任何结盟的想法。',
  },
};
