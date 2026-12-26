import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const cleric: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆牧师：首任任务队长查验与刺杀',
    seoTeam: '好人。本站牧师角色有特殊的刺杀条件。',
    seoAbility: '第1次任务后，{cleric}得知该任务队长的显示阵营。如果牧师自己是队长，就不会获得新信息。',
    seoLimit:
      '查验会显示具体角色吗？不会。{trickster}显示为好人，{troublemaker}显示为坏人。 三次任务成功后，若坏人选择刺杀牧师，必须依次猜中两名玩家：先找出牧师，再从可选列表中选择另一名好人的具体角色，并指出持有该角色的玩家。两次都猜对，坏人才获胜；任一阶段猜错，好人获胜。 第二个目标的角色必须是本局存在的好人角色，但不能是牧师或好兰斯洛特。只有没有其他符合条件的好人角色时，才可选择梅林、纯净梅林或桂妮薇儿。例如，选择忠臣就必须指出真正的忠臣，随便猜中一名好人并不够。',
    seoScenario1: '如果首任任务队长显示为好人，在把对方当成确定的好人前，先考虑本局是否有欺诈师。',
    seoScenario2: '如果你自己带领第1次任务，不能改查另一名玩家。要根据投票和任务结果推理。',
    generalTipsHeader: '一般提示：',
    generalTipsRoleUnderstandingHeading: '对角色的清晰理解:',
    generalTipsRoleUnderstandingText:
      '请记住,你的主要任务是支持光明势力,通过收集对手忠诚度的信息并确认盟友的友好意图。',
    generalTipsLoyaltyCautionHeading: '揭露忠诚度时的谨慎:',
    generalTipsLoyaltyCautionText:
      '利用首次探险中获得的领袖忠诚度信息,但切勿急于公开发表声明或指责,因为这可能会引来黑暗势力的不必要关注。',
    generalTipsStealthHeading: '在关键时刻前保持隐秘:',
    generalTipsStealthText:
      '请以谨慎且低调的方式行事。只有在能防止失利或拯救团队免受对手危险行动时,才揭露你的角色身份。',
  },
};
