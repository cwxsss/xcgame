import type { TLanguage } from '@/i18n/interface';
import type { Dictionary } from '@avalon/types';

export const excalibur: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoIntro:
      '{excalibur}会翻转一张已提交的任务牌：成功变失败，失败变成功。它不会改变角色，也不会改变赞成或反对队伍的投票。',
    seoRule1: '队伍选定后、表决前，队长把剑交给队内另一位玩家，不能给自己。所有人都知道谁持有剑。',
    seoRule2: '任务牌全部提交后，持有者可翻转队内另一人的牌，也可放弃使用。界面不允许选择自己或不在本次任务中的玩家。',
    seoRule3:
      '每次提出队伍都要重新指定持有者。最终任务结果根据翻转后的牌，以及该任务所需的失败牌数量计算。 若启用{trapper}，队长在剑结算后排除一张牌，并私下查看经过{excalibur}效果后的结果。',
    seoLimit1:
      '谁能看到被翻转的牌？是否用剑及目标是公开的。游戏中持有者与目标知道该牌的结果，其他玩家不会获得这个私下信息。',
    seoLimit2:
      '神剑一定能救任务吗？不能：先选目标，再得知其牌。好人的成功可能变成失败；即使减少一张失败牌，剩余失败牌也可能足以让任务失败。',
    seoScenario1:
      '某任务只需一张失败牌就会失败，实际恰有一张。把它翻成成功可救任务；若翻了另一个人的成功牌，反而会增加第二张失败牌。',
    seoScenario2: '7–10人局的第4次任务需要两张失败牌。若原本有两张，其中一张变为成功后只剩一张，任务成功。',
    seoHeading: '阿瓦隆王者之剑 Excalibur：翻转任务牌规则',
  },
};
