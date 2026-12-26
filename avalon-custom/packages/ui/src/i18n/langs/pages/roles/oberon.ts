import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const oberon: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    generalInformation: '一般信息：',
    playingAsOberon:
      '作为 {oberon} 进行游戏会带来独特的挑战，因为你是邪恶的爪牙，但你不知道其他爪牙的身份，他们也不知道你。你的任务是以有限的信息破坏善良势力。',
    archetypes: '原型：',
    archetypesDescription: '{oberon}有一些变体，它们共享其对其他玩家未知的核心机制：',
    wraithArchetype: '幽灵：',
    wraithDescription: '{wraith} 是{oberon}的一个原型，它对{merlin}也是未知的，使其完全对双方隐藏。',
    generalTips: '一般技巧:',
    playingСonclusion:
      '作为 {oberon} 进行游戏需要狡猾、适应性和骗局的技巧。你的不可预测性是一种资产，如果用得当，可以改变游戏的潮流。迷惑、欺骗和策划以为邪恶争取胜利！',
    embraceMystery: '接受你的神秘:',
    useUnknownStatus: '利用你的未知状态在所有玩家中造成混乱，无论是善良还是邪恶。',
    observeClosely: '仔细观察:',
    payAttention: '注意其他玩家的行为和决策，尝试推测你同伴的身份。',
    actIndependently: '独立行动:',
    withoutCoordination: '在没有其他爪牙直接配合的情况下，采取你认为会有利于邪恶方的行动。',
    misleadSubtly: '巧妙地误导:',
    makeStatements: '发表言论并采取行动，在善良玩家中产生怀疑，而不透露你的真实立场。',
    takeRisks: '承担风险:',
    needToMakeBoldMoves: '你可能需要采取大胆的行动来获得任一方的信任并破坏善良玩家的计划。',
    strategicTips: '战略技巧:',
    createUncertainty: '制造不确定性:',
    aimToDestabilize: '总是旨在破坏善良玩家之间的信任感。',
    beUnpredictable: '保持不可预测: ',
    varyGameplay: '改变你的游戏方式，以避免任何可能暴露你是 {oberon} 的模式。',
    listenForClues: '倾听线索:',
    useToAdvantage: '你的邪恶同伴可能会不小心暴露自己；利用这一点间接合作。',
    avoidDrawingAttention: '避免引起注意:',
    focusOnKeyPlays: '过于活跃的游戏风格可能会引起怀疑。相反，专注于改变游戏结果的关键游戏。',
    seoTeam: '坏人。即使不知道队友是谁，你仍与邪恶阵营共享胜利。',
    seoAbility: '经典配置中，{oberon}看不到其他坏人，其他坏人也看不到他。但{merlin}仍能看到奥伯伦是坏人。',
    seoLimit: '奥伯伦不是{mordred}：梅林能看到他。本站的独立变体{wraith}还会对梅林隐藏；这不是普通奥伯伦的能力。',
    seoScenario1: '任务中可能有另一名坏人时，你们没有共同的开局信息可供协调。两张失败牌可能暴露队伍中有多名坏人。',
    seoScenario2:
      '为了信任而出成功时，记住自己仍属于邪恶阵营。根据后续投票和任务结果推测队友，但不要把推测当成已确认的身份。',
  },
};
