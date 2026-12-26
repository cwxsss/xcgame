import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const about: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    supportersTitle: '感谢您的支持',
    supportersThanks: '感谢所有支持本项目的玩家，包括选择匿名的玩家。您的帮助让网站持续运行并不断发展。',
    recentSupporters: '最近支持我们的玩家：',
    supportProject: '支持本项目',
    title: '关于',
    content:
      '欢迎来到 <b>avalon-game.com</b>，这是您与朋友及爱好者一同在线上游玩 <b>"Avalon: The Resistance"</b> 的首选平台。我们的平台提供流畅且沉浸式的游戏体验，完全免费且无广告打扰。',
    description:
      '<b>"Avalon: The Resistance"</b> 是一款吸引人的策略与欺骗的桌面游戏，设置在亚瑟王和他的圆桌骑士传奇时代。适合5到10名玩家，邀请您进入一个分裂的世界，您要么是努力保护王国的亚瑟忠臣，要么是谋划其垮台的莫德雷德阴谋者。这款游戏因其导入秘密身份、策略性欺骗和辨别盟友和敌人的推理挑战而受到赞誉。',
    roles:
      '我们的网站复制了传统桌面游戏中的所有角色，包括 {merlin}, {percival}, {troublemaker}, {oberon}, {lunatic}, {brute}, {mordred}, {morgana}, {trickster}, {goodLancelot} 和 {evilLancelot}，确保真实的阿瓦隆体验。我们还整合了受欢迎的游戏扩展， {ladyOfLake} 和 {excalibur}，以丰富您的游戏体验。',
    extraRoles:
      '我们平台独有的原始游戏中未出现的附加角色 - {merlinPure}, {guinevere}, {witch}, {cleric}, {revealer} 和 {tristan} + {isolde}（恋人） - 为您和您的团队提供新的动态和策略探索。',
    features:
      '为增强您的策略游戏，我们提供历史功能，允许玩家查看过去的动作，以便更好地针对对手策略。此外，我们的剧透模式可确保您能与其他玩家在同一实体空间中游玩，而不会泄露您的角色或影响游戏结果。',
    code: '项目的代码可以在上查看 ',
    contact: '您可以通过以下方式联系我 ',
    secretAvatar: '发生错误，请勿点击此处',
    disclaimerTitle: '免责声明',
    disclaimerContent:
      '这是一个基于爱好的粉丝，非商业项目。所有内容，包括我们遵循的规则，均受原始桌面游戏启发，但所有图形和插图均由我们独自创造。本站与正式发布商无关，也未经授权。我们尊重原创作者并认识到所有相关商标和版权属于其各自所有者。',
  },
};
