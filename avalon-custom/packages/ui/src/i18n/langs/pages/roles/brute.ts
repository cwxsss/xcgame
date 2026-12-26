import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const brute: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆野蛮人：任务限制与玩法策略',
    seoTeam: '坏人。后期必须出成功牌并不改变你的阵营。',
    seoAbility: '{brute}在第1至3次任务可选失败或成功，第4和5次任务只能出成功。',
    seoLimit:
      '野蛮人能破坏后期任务吗？不能。限制按全局任务编号计算，不是按你参加任务的次数计算。与{lunatic}不同，早期也不强制出失败。',
    seoScenario1: '第2次任务时，权衡立即出失败与出成功换取信任，也要考虑队伍里是否有另一名坏人。',
    seoScenario2: '第4次任务你必须出成功，但另一名坏人仍可出失败。任务成功不代表所有队员都是好人。',
    generalTips: '一般提示：',
    earlyMissionFlexibility: '利用早期任务的灵活性：',
    earlyMissionFlexibilityDescription:
      '由于 {brute} 可以在初始任务中投票选择两种方式，利用这一点来迷惑忠臣关于您的忠诚。',
    maintainUnpredictability: '保持不可预测性：',
    maintainUnpredictabilityDescription: '在早期任务中不一致地行动可以帮助掩盖您的身份，使其他人难以推断您是 {brute}。',
    strategicSuccessLater: '在后期任务中争取战略成功：',
    strategicSuccessLaterDescription:
      '在后期任务中，{brute} 只被允许投票 "成功"，集中精力赢得信任，并为邪恶的爪牙有利地影响游戏方向。',
  },
};
