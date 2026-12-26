import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const merlin: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    lossValue: '三次任务失败，邪恶阵营获胜。三次任务成功后，如果梅林被正确指认并刺杀，邪恶阵营同样获胜。',
    lossLabel: '梅林如何落败',
    percivalValue: '{percival}会看到梅林和{morgana}两名候选人，但不知道谁是谁。梅林并不知道谁是派西维尔。',
    percivalLabel: '梅林与派西维尔',
    hiddenValue: '{mordred}不会被梅林看到。因此，没有被显示为邪恶的玩家不一定是好人。',
    hiddenLabel: '梅林无法确定谁的身份',
    seesValue:
      '在经典角色配置中，梅林能看到邪恶玩家，包括{morgana}和{oberon}，但看不到{mordred}。梅林知道他们属于邪恶阵营，不知道各自的具体角色。',
    seesLabel: '梅林能看到谁',
    teamValue: '好人：帮助三次任务成功，并躲过刺杀。',
    teamLabel: '阵营',
    factsTitle: '阿瓦隆梅林：能力速览',
    generalInformationTitle: '一般信息：',
    generalInformationText:
      '扮演{merlin}时，要帮助好人选出安全的队伍，同时避免暴露自己的秘密信息。用公开讨论和任务记录解释投票。刺客可能从你过于肯定的态度中认出你，因此完成任务只是目标的一部分。',

    generalTipsTitle: '一般提示:',
    cautiousKnowledgeTitle: '对你的知识保持谨慎:',
    cautiousKnowledgeText: '虽然{merlin}知道谁是邪恶玩家，但直接揭示这一点可能会导致被暗杀。你的目标是暗中协助亚瑟方。',

    useHintsWiselyTitle: '明智地使用提示:',
    useHintsWiselyText: '掌握在不太明显的情况下给你的团队留下微妙提示的艺术对{merlin}至关重要。',

    carefulAccusationsTitle: '谨慎指控:',
    carefulAccusationsText: '过于准确或迅速地指控邪恶的手下可能会暴露你的身份。关键在于平衡。',

    maintainBalanceTitle: '保持游戏平衡:',
    maintainBalanceText: '用所有人都能讨论的证据解释决定。不必为了隐藏身份而故意破坏正确的团队决策。',

    attentionAssassinTitle: '注意刺客:',
    attentionAssassinText: '记住，如果正义一方获胜，刺客会尝试识别{merlin}。过于明显的提示可能导致你的失败。',
    strategicTipsTitle: '梅林策略：常见场景',
    strategizeSilenceTitle: '有人提议把你已知的坏人派上任务：',
    strategizeSilence: '用公开信息质疑队伍，例如失败的任务或前后矛盾的解释。立刻点出所有坏人可能暴露你的身份。',
    revealEvilsTitle: '有坏人参与的任务成功了：',
    revealEvils: '不要因此认定整队都是好人。坏人也能出成功来获取信任；再次支持同一队伍前，比较后续组队与投票。',
    utilizeAmbiguityTitle: '本局包含莫德雷德：',
    utilizeAmbiguity: '没有被你看到的玩家仍可能是莫德雷德。应根据任务结果判断这些玩家，而不是直接认为他们安全。',
    buildTrustTitle: '派西维尔正在寻找梅林：',
    buildTrust: '让解释与投票保持一致。不要为了赢得争论而公开身份，这也会给刺客提供信息。',
    supportAlliesTitle: '好人即将取得第三次任务成功：',
    supportAllies: '支持安全的队伍，但不要把每次正确判断都归功于自己。任务成功后，刺杀阶段仍然重要。',
    playingAsMerlin:
      '作为 {merlin} 游戏既具有挑战性又充满回报。通过小心的策略和巧妙的沟通，你可以在隐藏于刺客的眼皮底下带领正义的力量走向胜利。祝好运！',
  },
};
