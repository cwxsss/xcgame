import type { TLanguage } from '@/i18n/interface';
import type { Dictionary } from '@avalon/types';

export const ladySea: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoIntro:
      '{ladyOfSea}是本站中{ladyOfLake}的替代选项。它提供更详细的坏人信息：显示可见的坏人角色，而不只是坏人阵营。',
    seoRule1:
      '首任队长右侧的玩家首先持有标记。若游戏进行到相应阶段，在第3、4、5次任务组队前使用。队伍被否决不会增加查验。',
    seoRule2:
      '选择另一位从未持有过这枚标记的玩家。私下查看结果，公开宣布好人或一个坏人角色，再把标记交给被查验者。不能选择自己或之前的持有者。',
    seoRule3:
      '一般好人只显示好人，不显示具体角色；一般坏人会显示角色。公开声明可以是谎言，其他玩家看不到私下的实际结果。',
    seoLimit1:
      '海中仙女会揭示所有角色吗？不会。{trickster}显示好人。好人{troublemaker}会显示为本局所选的一个坏人角色，因此坏人角色结果并非绝对可靠。',
    seoLimit2:
      '可以同时开启两位仙女吗？房间设置中{ladyOfSea}和{ladyOfLake}只能二选一。海中版本增加角色信息，但保留标记的查验限制。',
    seoScenario1: '查验{mordred}会显示莫德雷德，尽管梅林开局看不见他。持有者仍可公开宣布别的结果。',
    seoScenario2: '查验{merlin}只显示好人，不显示梅林。这个标记无法识别所有好人的具体角色。',
    seoHeading: '阿瓦隆海中仙女：查验规则与坏人角色信息',
  },
};
