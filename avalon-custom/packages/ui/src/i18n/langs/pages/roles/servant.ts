import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const servant: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆忠臣的规则与策略',
    seoTeam: '好人。{servant}是亚瑟王的忠臣，帮助完成三次成功任务，并让好人躲过本局启用的刺杀。',
    seoAbility: '忠臣开局不获得其他角色的秘密信息。根据队伍提案、投票和任务结果寻找可信玩家。',
    seoLimit: '忠臣能出失败吗？不能，好人必须出成功。但任务成功不证明全员好人，因为大多数坏人也能选择成功。',
    seoScenario1: '任务失败后，将队员与之前的队伍进行比较。证据不足时，不要声称已确定是谁出的失败。',
    seoScenario2: '如果某人显得特别知情，公开说他是{merlin}可能帮助坏人。讨论队伍选择本身，而不是揭露身份。',
    strategicTipsTitle: '策略提示:',
    tipActiveObservationTitle: '积极观察:',
    tipActiveObservationText: '密切关注其他玩家的行为和举止。观察他们如何投票或对团队提议发表评论,可以提供重要线索。',
    tipCommunicationTitle: '沟通:',
    tipCommunicationText:
      '与其他玩家进行有效沟通,但要谨慎,避免向"邪恶"透露有价值的信息。参与对话、提问,并表达你对某些玩家的疑虑或信任。',
    tipVotingStrategyTitle: '投票策略:',
    tipVotingStrategyText:
      '利用你的投票来表达对团队组成的信任或不信任。反对团队提议的投票可能会引发更多讨论,并帮助揭露可疑迹象。',
  },
};
