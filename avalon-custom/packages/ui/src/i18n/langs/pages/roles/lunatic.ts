import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const lunatic: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆疯子：强制失败与任务策略',
    seoTeam: '坏人。你随邪恶阵营获胜。',
    seoAbility: '{lunatic}参加的每次任务都必须出失败。与普通{minion}不同，不能用成功牌换取信任。',
    seoLimit:
      '有疯子就一定任务失败吗？若任务需要两张失败牌，一张不够。强制出的牌不保证最终结果；启用的{excalibur}也可能改变任务牌。',
    seoScenario1: '只需一张失败牌的任务中，你的牌会使任务失败，除非其他已启用的机制改变了这张牌。',
    seoScenario2: '7至10人局的第4次任务需要两张失败牌。如果你是唯一的坏人，仅靠你的一张失败牌不够。',
    generalTipsHeader: '基本提示:',
    strategicFailure: '战略性地融入强制失败:',
    strategicFailureDetails: '虽然在任务中你必须始终投票"失败",但在其他方面需要采用策略以避免立即被发现。',
    deceiveWithBluff: '有效地虚张声势:',
    bluffTechnique: '通过参与讨论和策略制定,假装你有选择权,从而掩盖你被迫失败的事实,并保持一种不可预测的氛围。',
    covertSupportAllies: '巧妙地与其他爪牙协调:',
    subtleAlignment: '虽然你的角色要求明面上的破坏,但也要寻找机会以更加隐秘的方式支持其他爪牙。',
  },
};
