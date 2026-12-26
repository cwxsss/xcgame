import type { TLanguage } from '@/i18n/interface';
import type { Dictionary } from '@avalon/types';

export const expansions: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆扩展规则：仙女、神剑与剧情卡比较',
    intro: '想了解阿瓦隆扩展包或额外卡牌？本指南比较本站提供的五种可选模块，它们增加信息或改变任务流程。',
    chooseTitle: '该选择哪种扩展？',
    chooseText:
      '想私下查验阵营可选{ladyOfLake}；想改变任务牌可选{excalibur}；想增加多种行动可选{plotCards}；想知道更多坏人角色信息可选{ladyOfSea}。想多派一名队员并排除一张已打出的任务牌可选{trapper}。先学会基础规则，再加入适合你们的机制。',
    compatibilityTitle: '扩展可以一起使用吗？',
    compatibilityText:
      '房间设置中{ladyOfLake}与{ladyOfSea}只能二选一，任一均可搭配{excalibur}和{plotCards}。{trapper}仅适用于8–10人局，不能与{plotCards}同时使用。指南说明本站实现，实体版本或其他平台的规则可能不同。',
    ladyText: '私下查验好坏阵营后传递标记，不能查验之前的持有者。',
    ladySeaText: '可揭示坏人角色的另一种仙女，不显示好人具体角色，并有误导阵营的例外。',
    excaliburText: '任务牌提交后翻转另一位参与者的成功或失败，也可选择不用剑。',
    plotCardsText: '7张或15张牌组增加阵营查验、否决队伍、更换队长和公开投票。',
    trapperText: '每次任务多派一人。队长排除一张已打出的任务牌，并私下查看其结果。',
  },
};
