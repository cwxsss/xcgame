import type { TLanguage } from '@/i18n/interface';
import type { Dictionary } from '@avalon/types';

export const lady: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoIntro:
      '{ladyOfLake}也常被称为湖中女神，是阿瓦隆中用于私下查验玩家显示阵营的扩展。它是会传递的标记，不是独立角色。以下介绍本站的玩法。',
    seoRule1:
      '首任队长右侧的玩家首先持有标记。若游戏仍在进行，分别在第3、4、5次任务组队前查验。队伍被否决不会增加查验次数。',
    seoRule2:
      '选择另一位从未持有过这枚标记的玩家。只有持有者看到查验结果：好人或坏人，不是具体角色。随后公开宣布一个结果，并把标记交给被查验者。',
    seoRule3: '不能查验自己或任何之前的持有者，包括最初持有者。被查验者获得下次查验权，但这并不证明其值得信任。',
    seoLimit1: '可以谎报湖中仙女的结果吗？可以。私下看到的结果与公开说法是两回事，应结合投票和任务结果判断。',
    seoLimit2:
      '湖中仙女能查到莫德雷德吗？{mordred}虽然不被梅林看见，查验仍显示坏人。{trickster}显示好人，{troublemaker}显示坏人。与{ladyOfSea}不同，它不显示具体的坏人角色。',
    seoScenario1: '任务2结束后，甲查验乙并交出标记。任务4组队前，乙必须选择从未持有过标记的人，不能回查甲。',
    seoScenario2: '查验显示好人不代表对方就是{merlin}：许多好人角色都显示好人，{trickster}也一样。',
    seoHeading: '阿瓦隆湖中仙女（湖中女神）：查验规则与传递顺序',
  },
};
