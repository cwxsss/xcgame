import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const rules: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    teamBalance: '好人 / 坏人',
    variantNote:
      '原版桌游中，同一任务连续五次组队遭否决，坏人立即获胜。本站通常在四次否决后，让第五位队长直接派队，不再投票；阴谋卡可能影响队伍是否通过。原版由刺客做最后指认，本站则由邪恶阵营处理刺杀。线下游玩前，请先确认采用的规则及角色。',
    variantTitle: '桌游原版与本站玩法的区别',
    roundExample:
      '队长选出两名队员。五人中至少三人同意后，这两人秘密出任务牌。两张成功牌代表任务成功；只要一张失败牌，任务就失败。任务成功不代表两人都是好人，因为坏人也能出成功牌。',
    roundExampleTitle: '示例：五人局的第一次任务',
    quickStep4: '公布任务结果后更换队长，继续组队。三次任务成功后，坏人仍可在刺杀阶段正确指认梅林，反败为胜。',
    quickStep3:
      '只有任务队员秘密提交任务牌。基本规则中，好人只能出成功，坏人可以出成功或失败。通常一张失败牌就会使任务失败；七人以上的第四次任务需要两张失败牌。',
    quickStep2: '队长依下方人数表选择任务队员，所有玩家投票。超过半数同意才通过，平票视为否决。',
    quickStep1: '由 5–10 人游玩，秘密分配角色，并依角色能力查看起始信息。好人要让三次任务成功；坏人要让三次任务失败。',
    quickStartTitle: '阿瓦隆怎么玩？新手快速入门',
    numberOfPlayers: '玩家人数',
    missionNumber: '任务 {number}',
    countPlayers: '{count} 玩家',
    servantTeam: '忠诚的亚瑟随从:',
    mordredTeam: '莫德雷德的爪牙:',
    expansions: '扩展:',
    note: '注意: ',
    title: '阿瓦隆规则与玩法：5–10 人新手指南',
    gameObjective: '游戏目标',
    gameDescription:
      '阿瓦隆（The Resistance: Avalon）是一款适合 5–10 人的隐藏身份推理桌游。先用四个步骤了解怎么玩，再查看角色配置、组队投票、任务人数表与刺杀梅林的胜负规则。原版桌游与本站玩法的区别会单独说明。',
    gameplayRules: '游戏规则',
    teamProposalAndVoting: '团队提案和投票',
    teamProposalDescription:
      '拥有领袖标记的玩家提议一个玩家团队来执行任务。团队所需的玩家数量取决于当前任务和游戏中的玩家总数。',
    votingDescription:
      '所有玩家（包括队长）都要投票。超过半数同意才通过，平票视为否决。队长标记顺时针传给下一位玩家，重新为同一次任务组队。原版连续五次否决会让坏人获胜；本站通常在四次否决后直接派出第五支队伍，阴谋卡可能影响队伍是否通过。',
    progressionOfPlayTitle: '游戏进程',
    leaderTokenMove: '在确定任务结果后，领导者标记顺时针移动到下一位玩家。',
    newRound: '重复组队与执行任务，直到累计三次成功或三次失败。最多进行五次任务，达到上述条件后不再执行剩余任务。',
    playersUseSkills: '玩家必须运用他们的说服力、推理能力和虚张声势来影响团队选择、投票和讨论，以推进他们一方的目标。',
    missionPhaseTitle: '任务阶段',
    teamApproved:
      '只有通过组队投票的队员秘密出任务牌。基本规则中，好人只能出成功 { goodLoyaltyIcon }；坏人可以出成功或失败 { evilLoyaltyIcon }。',
    submitCardsToLeader: '实体桌游中，队长收齐任务队员出的牌，洗匀后再翻开，避免大家知道每张牌是谁出的。',
    cardsRevealed:
      '通常只要一张失败 { evilLoyaltyIcon } 牌，任务就失败；没有失败牌则成功 { goodLoyaltyIcon }。例外是 7–10 人局的第四次任务：至少两张失败牌才会失败，因此只有一张失败牌仍算成功。',
    conclusionOfGameplayTitle: '游戏结束',
    gameplayEndsCondition:
      '累计三次任务失败，坏人立即获胜。累计三次成功后停止任务，进入刺杀：原版由刺客与坏人讨论后，指认一名好人。如果对方是{merlin}，坏人获胜；猜错则好人获胜。本站由邪恶阵营处理刺杀，自定义角色配置也可能加入其他刺杀目标。 三次任务成功后，若坏人选择刺杀牧师，必须依次猜中两名玩家：先找出牧师，再从可选列表中选择另一名好人的具体角色，并指出持有该角色的玩家。两次都猜对，坏人才获胜；任一阶段猜错，好人获胜。',
    strategicDiscussion:
      '通过战略讨论、仔细观察和聪明的战术，每一方都必须尽力实现他们的目标，而不暴露他们的真实效忠，使每一轮《阿瓦隆：反抗组织》的游戏过程独特而充满悬念。',
    assassinNote:
      '原版由独立角色<b>刺客</b>与坏人讨论后做最后指认。上方配置采用本站由邪恶阵营处理刺杀的玩法；若按原版桌游规则游玩，请在坏人名额中安排刺客。',
    objectiveArthur: '{goodLoyaltyIcon} 亚瑟王的忠臣的目标',
    objectiveMordred: '{evilLoyaltyIcon} 莫德雷德爪牙的目标',
    missionObjective:
      '忠诚的{ servant }必须成功完成五个任务中的三个。他们必须共同合作，为每个任务提议小组，并对小组构成进行投票，始终努力将叛徒排除在团队之外，以防止任务失败。',
    minionObjective:
      '{ minion }要设法加入任务队伍，让三次任务失败，并在讨论中误导{ servant }。可以说谎或假装其他角色，但游戏中不能展示角色牌。',
    additionalObjectivesTitle: '附加目标',
    additionalObjectivesDescription:
      '{ merlin }在开局时能看见坏人，但看不见莫德雷德等对他隐藏身份的角色。他必须帮助好人又不暴露自己，因为三次任务成功后，坏人仍可通过刺杀梅林获胜。',
    twoFailsNote: '在标有星号 (*) 的任务中，需要两张失败 { evilLoyaltyIcon } 卡才能导致任务失败。',
    missionSizes: '任务小组人数',
    excaliburHint: '我们建议将{excalibur}加入任意玩家数量的游戏中，但仅限于有经验玩家的陪伴下使用。',
    recommendTitle: '推荐角色设置',
    generalTipsTitle: '一般提示',
    generalTipsText:
      '阿瓦隆适合 <strong>5–10 人</strong>游玩。以下是本站的推荐配置，包含自定义角色，并非原版桌游的必要配置。',
    newcomersAdvice:
      '原版基本游戏使用<strong>梅林和刺客</strong>，其余名额按好坏人比例补入忠臣与爪牙。熟悉组队、投票和任务流程后，再逐步加入可选角色。',
    recommendationAfterFirstGames: '熟悉基本规则后，可以尝试以下角色与变体；特里斯坦和伊索尔德属于本站自定义角色：',
    offlineSetup: '离线游戏设置：',
    defaultSetup:
      '默认设置包括角色：{ merlin }、{ percival } 和 { morgana }。不过，您可以灵活定制游戏，选择最适合您团队的角色。',
    closeEyesExtendHand: '所有人闭上眼睛，并将手伸出形成拳头放在前面。',
    except: '除了',
    seeAllAgentsOfEvil: '睁开眼睛，环顾四周，以便认识所有的邪恶代理。',
    extendYourThumb: '将你的拇指翘起',
    extendYourThumbSo: '将你的拇指翘起以便',
    willKnowOfYou: '会知道你',
    closeEyes: '闭上眼睛',
    guinevereLookAround: '睁开眼睛，环顾四周，以便认识两个兰斯洛特。',
    allPlayersShouldHaveEyedClosed: '所有玩家都应该闭上眼睛，手握成拳头放在前面',
    putYourThumbDown: '放下拇指，重新将手握成拳头',
    merlinOpenEyes: '睁开眼睛，看到邪恶代理',
    gameSetupNote: '为了游戏设置，{minion}一词指的是所有的邪恶代理，除非另有说明',
    ordinaryMinion: '普通（没有额外角色）',
    everyoneOpenEyes: '所有人睁开眼睛',
    percivalOpenEyes: '睁开眼睛和看',
    loversOpenEyes: '睁开眼睛，环顾四周以认识彼此',
    faqTitle: '阿瓦隆规则常见问题',
    faqPlayersQuestion: '阿瓦隆几个人可以玩？好坏人怎么分？',
    faqPlayersAnswer:
      '适合 5–10 人。好人／坏人人数依次为：5 人局 3／2、6 人局 4／2、7 人局 4／3、8 人局 5／3、9 人局 6／3、10 人局 6／4。特殊角色也计入所属阵营的人数。',
    faqTieQuestion: '组队投票平票怎么办？',
    faqTieAnswer:
      '平票视为否决，必须超过半数同意才通过，例如六人局需要四票同意。下一位队长重新为同一次任务组队；否决队伍本身不算任务失败。',
    faqMerlinQuestion: '三次任务成功，好人就赢了吗？',
    faqMerlinAnswer:
      '一般有梅林的游戏还要进入刺杀阶段。原版由刺客最后猜一次谁是梅林：猜中则坏人获胜，猜错则好人获胜。本站由邪恶阵营处理这个阶段。',
  },
};
