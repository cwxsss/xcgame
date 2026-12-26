import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const mordred: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    generalInformation: '一般信息：',
    playingAsMordred:
      '作为{mordred}，您拥有不被{merlin}发现的独特优势，并领导邪恶的仆从。您的目标是破坏正义的力量，确保邪恶占上风，同时保持自己为忠诚盟友的伪装。',
    generalTips: '一般提示:',
    hiddenIdentity: '保持您的隐藏身份:',
    hiddenIdentityContent: '作为{mordred}，不被{merlin}发现是一个巨大的优势。通过与正派玩家融合来保持这种状态。',
    distrust: '巧妙地播下不信任的种子:',
    distrustContent: '利用您的影响力不引人注目地对他人产生怀疑。',
    commandTheShadows:
      '作为{mordred}，您从幕后操控黑暗并影响游戏。运用狡诈和欺骗，您可以引领邪恶走向胜利，并将善良的力量永远保持在黑暗中。接受您的角色并掌控大局！',
    identifyMerlin: '识别{merlin}:',
    identifyMerlinContent: '尝试找出{merlin}是谁而不暴露自己，以便让您的刺客在游戏结束时消灭他。',
    coordinateMinions: '与您的仆从进行协调:',
    coordinateMinionsContent: '与其他邪恶玩家一起制定策略，破坏正派玩家的计划。沟通和协调是关键。',
    leadShadows: '从阴影中领导:',
    leadShadowsContent: '作为邪恶的领导者，以微妙的方式领导仆从，永远不要暴露您的真实角色。不引人注目地影响结果。',
    protectIdentity: '保护您的身份:',
    protectIdentityContent: '避免给{merlin}任何关于您或您邪恶同伙的角色的线索。保持计算且隐藏的意图。',
    strategicTips: '战略提示:',
    confusePlayers: '让正派玩家困惑:',
    confusePlayersContent: '做出可以误导正派玩家的决定，使{merlin}更难引导他们。混淆他们的判断至关重要。',
    useDisinformation: '使用虚假信息:',
    useDisinformationContent: '用错误的信息误导正派玩家，使他们远离真相。可以转移他们的注意力并破坏他们的策略。',
    cultivateAlliances: '建立联盟:',
    cultivateAlliancesContent:
      '假装与正派玩家结盟以获得他们的信任，并操控游戏对邪恶有利。这种双重角色可以在决策中起到关键作用。',
    controlNarrative: '掌控叙事:',
    controlNarrativeContent: '您拥有影响讨论和决策的力量。将其明智地用于邪恶的事业。通过引导对话，您塑造了游戏的方向。',
    seoTeam: '坏人。让三次任务失败，或在三次成功后刺杀{merlin}获胜。',
    seoAbility: '{merlin}在开局时看不到莫德雷德。经典配置中，莫德雷德知道其他可见的邪恶玩家，但看不到{oberon}。',
    seoLimit:
      '不被{merlin}看到，不等于莫德雷德是好人或无法被推理识破。任务结果和投票仍可能暴露他；他可以出成功或失败。',
    seoScenario1:
      '进入受信任的队伍后，判断立刻出失败是否值得失去信任。出成功可能保住下次入队机会，但也让好人更接近三次成功。',
    seoScenario2:
      '如果有你参与的任务失败，请用公开证据解释决定。某人之前支持你，不代表他就是梅林：梅林没有得到你的邪恶身份信息。',
  },
};
