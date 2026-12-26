import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const morgana: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    generalInformation: '一般信息：',
    playingAsMorgana:
      '扮演 {morgana} 的角色时，你需要进行欺骗，特别是让自己看起来像 {merlin} ，以迷惑善良的力量。你的目标是通过自己的行动迷惑 {percival}，同时密切注意 {merlin} 如何可能引导善良的力量。伪装成梅林可能会误导 {percival}，从而给邪恶势力带来优势。',
    generalTips: '一般提示：',
    masterArtOfDeceptionTitle: '掌握欺骗的艺术：',
    masterArtOfDeceptionDescription: '利用你的行动和言语模仿 {merlin} 的角色，引导善良玩家远离真相。',
    createConfusionTitle: '在善良玩家中制造混乱：',
    createConfusionDescription: '战略性地传播错误信息可以引发怀疑，并阻碍他们的决策。',
    coordinateEvilPlayersTitle: '秘密配合邪恶玩家：',
    coordinateEvilPlayersDescription: '与邪恶的队友合作，但请谨慎行事，以避免引起怀疑。',
    stayComposedTitle: '保持冷静：',
    stayComposedDescription: '即使怀疑落在你身上，保持冷静和镇定可以帮助打消他人对正确识别你的信任。',
    adaptStrategyTitle: '调整你的策略：',
    adaptStrategyDescription: '准备根据游戏进展做出反应，随时改变战术，以使善良的力量保持猜测。',
    strategicTips: '战略提示：',
    emphasizePlausibleDeniabilityTitle: '强调合理的否认：',
    emphasizePlausibleDeniabilityDescription: '做出有利于你的声明，但不要太过于坚定地投入到任何可能暴露你的路线。',
    divertAttentionTitle: '巧妙地转移注意力：',
    divertAttentionDescription: '如果你感觉注意力转移到你身上，巧妙地把谈话或怀疑转移到其他地方。',
    imitateMerlinsConcernTitle: '模仿梅林的关心：',
    imitateMerlinsConcernDescription: '表面上关心善良团队的成功，同时秘密地引导他们走向失败。',
    questionOthersTitle: '质疑他人：',
    questionOthersDescription: '提出战略性的问题，让他人更多地暴露他们的角色和策略，然后你可以以此为自己的优势。',
    fakeTrustworthinessTitle: '表现出信任感：',
    fakeTrustworthinessDescription: '努力看起来可靠，让他人相信你的话。',
    thrivingAsMorgana:
      '成功扮演 {morgana} 角色需要在果断和微妙之间找到平衡。你操控叙事和影响邪恶与善良玩家的能力会显著影响你团队的胜算。接受挑战，并享受在阿瓦隆的阴影中穿梭的乐趣。',
    seoTeam: '坏人。帮助任务失败，并保留最后刺杀{merlin}的机会。',
    seoAbility:
      '在{percival}眼中，{morgana}和{merlin}是无法直接区分的候选人。经典配置中，莫甘娜知道可见的邪恶玩家，但看不到{oberon}。',
    seoLimit: '{merlin}仍能看到莫甘娜是坏人。莫甘娜不知道谁是梅林或派西维尔，也不会因为伪装成候选人而获得梅林的信息。',
    seoScenario1: '想表现得像梅林时，建议应符合公开讨论。声称自己掌握全部信息，或公开指出邪恶队友，可能破坏伪装。',
    seoScenario2:
      '如果派西维尔支持你推荐的队伍，权衡出失败与维持可信度。出成功可能巩固伪装，但也会增加好人的成功任务数。',
  },
};
