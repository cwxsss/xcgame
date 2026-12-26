import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const wiki: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    gameGuides: '游戏指南',
    guideSocialDeduction: '在线社交推理游戏',
    guideSecretHitler: '类似 Secret Hitler 的游戏',
    guideWerewolf: '阿瓦隆与狼人杀比较',
    compareGames: '比较阿瓦隆、Secret Hitler 和狼人杀，为朋友聚会选择游戏。',
    introduction:
      '第一次玩阿瓦隆？先阅读规则和任务人数表，再查看本局使用的角色。熟悉基本玩法后，再选择适合你们的扩展。',
    rules: '规则',
    roles: '角色',
    rolesTitle: '桌游《阿瓦隆》的所有角色',
    rolesInfo:
      '这里收录本站支持的角色，包括可选角色和自定义角色。每局只使用开局设置中选择的角色，新手不需要一次加入所有角色。',
    addons: '插件',
    addonsTitle: '桌游《阿瓦隆》的扩展包',
    addonsInfo:
      '添加像 {ladyOfLake}、{excalibur} 和 {plotCards} 这样的元素加深了战略可能性，并为游戏过程带来更多的阴谋。以下是每个扩展包的介绍页。',
    title: '阿瓦隆维基：规则、角色与扩展',
    setup: '游戏设置',
    playerAssignment: '<b>1. 玩家分配</b>: 给每位玩家分配一个随机角色，决定他们的阵营。',
    revealPhase: '<b>2. 揭示阶段</b>: 玩家根据自己角色的能力获得信息。',
    missionSelection: '任务选择',
    leaderSelection: '<b>3. 领袖选择</b>: 在玩家之间轮流担任领袖角色。',
    teamProposal: '<b>4. 队伍提议</b>: 当前领袖提议一个任务队伍。',
    voteTeam: '<b>5. 投票</b>: 所有玩家投票决定是否批准任务队伍。',
    missionPhase: '任务阶段',
    missionOutcome: '<b>6. 任务结果</b>: 分配的队伍成员秘密选择任务的结果。',
    revealMissionResult: '<b>7. 揭示任务结果</b>: 宣布任务的成功或失败。',
    specialRolesInteractions: '特殊角色互动',
    usingSpecialAbilities: '<b>8. 使用特殊能力</b>: 特殊角色在指定时刻使用他们的能力。',
    assassinationPhase: '<b>9. 刺杀阶段</b>: 如果好的一方完成三个任务，刺客有机会识别梅林来让坏的一方获胜。',
    victoryConditions: '胜利条件',
    determineWinner: '<b>10. 确定胜者</b>: 当一方完成三个任务或刺客在好的一方获胜后正确识别梅林时，游戏结束。',
    roleFacts: '角色能力速览',
    roleTeam: '阵营与目标',
    roleAbility: '能力与信息',
    roleLimit: '能力限制',
    roleScenarios: '实战场景',
  },
};
