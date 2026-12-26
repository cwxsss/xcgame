import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const lancelots: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆兰斯洛特：换边规则与任务玩法',
    seoTeam: '一名初始为好人，一名初始为坏人。各自随当前阵营获胜；转换时两人的阵营同时交换。',
    seoAbility:
      '本站在第3、4、5次任务开始前各抽一张牌，前提是游戏进行到该阶段。洗混的五张牌含两张转换和三张空白。转换牌交换两人阵营，空白牌不改变阵营。',
    seoLimit:
      '坏兰斯洛特能出成功吗？本站不能：当前坏人必须出失败，当前好人必须出成功。两人开局不知道对方或坏人队友是谁。实体桌游的不同变体规则可能不同。',
    seoScenario1: '第3次任务前抽到转换，原本的好兰斯洛特变成坏人，必须出失败。以前出过成功不能证明现在是好人。',
    seoScenario2:
      '{guinevere}知道两名兰斯洛特但不知道阵营。{merlin}只看到初始坏兰斯洛特是坏人，转换后该标记不会更新。能看到具体兰斯洛特角色的玩家，包括{merlinPure}及能认出他的其他坏人，会收到更新后的阵营信息。',
    generalTipsTitle: '一般提示：',
    embraceUnpredictabilityTitle: '接受不可预测性：',
    embraceUnpredictabilityDescription: '作为兰斯洛特，不可预测性是你的元素。利用可能的换边来为自己谋利。',
    dualityOfRolesTitle: '角色的二重性：',
    dualityOfRolesDescription:
      '记住你的初始角色，但如果抽到了忠诚变化的卡片，请迅速适应。你的新角色需要扮演得逼真，以避免怀疑。',
    observeAndAdaptTitle: '观察和适应：',
    observeAndAdaptDescription: '两位兰斯洛特都必须密切关注游戏的叙述，以在忠诚度改变后有效调整他们的策略。',
  },
};
