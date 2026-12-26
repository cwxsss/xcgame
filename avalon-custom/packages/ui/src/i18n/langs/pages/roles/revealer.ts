import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const revealer: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆暴露者：何时公开身份与后续玩法',
    seoTeam: '坏人。公开身份不会让你出局，也不会改变阵营。',
    seoAbility: '{revealer}在第二次任务失败后向所有人公开。这里统计全局失败的任务数量，不是你个人出的失败牌数量。',
    seoLimit: '第2次任务结束就自动公开吗？不是，必须已有两次任务失败。公开后仍可投票、当队长并选择成功或失败。',
    seoScenario1: '如果结果依次为成功、失败、失败，身份在第3次任务后公开，即使你没有参加那些失败的队伍。',
    seoScenario2: '公开后，好人可能拒绝让你上任务，但你的投票和提案仍能影响游戏。不要顺带暴露队友。',
    commonAdviceTitle: '一般建议：',
    commonAdviceTakeResponsibilityHeading: '承担责任：',
    commonAdviceTakeResponsibilityText:
      '知道在第二次失败后,您的角色将公开,请尝试在失败任务中主动出击,以保护您的盟友并确保团队整体成功。',
    commonAdviceConfuseOpponentsHeading: '即使在暴露后也要混淆对手:',
    commonAdviceConfuseOpponentsText:
      '在您的角色被揭露后,继续在对手中制造混乱,通过操控信息流来支持盟友,并在敌人中制造迷惑。',
  },
};
