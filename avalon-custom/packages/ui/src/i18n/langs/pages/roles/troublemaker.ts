import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const troublemaker: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆捣蛋鬼：好人为何被查成坏人',
    seoTeam: '好人。{troublemaker}虽然被查为坏人，仍随好人获胜。',
    seoAbility: '本站{ladyOfLake}、{cleric}及{witch}能力提供的查验，会将捣蛋鬼显示为坏人。',
    seoLimit:
      '玩家必须说谎或出失败吗？不用。错误的查验结果由能力自动产生；玩家可以说真话，任务必须出成功。这项能力不会让{merlin}把你看成坏人。',
    seoScenario1: '被查为坏人时，如果本局启用捣蛋鬼，可以解释这种可能。但单凭声称角色不能证明清白，坏人也能这样说。',
    seoScenario2: '用投票和组队记录支持自己的解释。可对比{trickster}：他是真坏人，查验却显示好人。',
    generalTips: '一般提示：',
    generalTipsRevealTitle: '战略性揭示',
    generalTipsRevealDesc:
      '如果您的虚假对善的对立被揭露或可能受到质疑，请冷静地揭示您作为{troublemaker}的真实角色，以保持团队的信任。',
    generalTipsCounteractTitle: '对抗邪恶的冒充',
    generalTipsCounteractDesc: '如果一个邪恶玩家声称自己是{troublemaker}，请迅速挑战他们的声明并澄清情况，以防止混淆。',
  },
};
