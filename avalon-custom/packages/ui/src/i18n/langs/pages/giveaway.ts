import type { TLanguage } from '@/i18n/interface';

export const giveaway: Record<TLanguage, Record<string, string>> = {
  'zh-CN': {
    title: '每周 Premium 抽奖',
    bannerTitle: '每周免费 Premium',
    soloShortCTA: '我是玩家',
    groupShortCTA: '我们是群组',
    intro: '每周抽取一份玩家资料和一份群组资料，每个奖项各有一位获奖者获得终身 Premium。',
    timing: '每周抽奖：{time}（您的当地时间）',
    timingShort: '{time}（当地时间）',
    timingFallback: '每周抽奖，时间按您的时区显示',
    soloCTA: '发布玩家资料参与',
    groupCTA: '发布群组资料参与',
    rulesTitle: 'Premium 抽奖规则',
    eligibility:
      '每份已发布资料拥有一次抽奖机会。截止时须处于有效、未过期、未被管理限制的状态，作者账号须存在且未被封禁。隐藏资料不参与。无需每周重新发布：资料有效期为30天，置顶可续期。',
    premiumRule: '已有 Premium 或被封禁的玩家不能获奖。',
    partyRule:
      '群组奖项由所选成员名单中的一名符合条件的注册玩家获得。名单为空时，作者为候选人。如无符合条件的候选人，该资料不参与。',
    chancesRule:
      '玩家和群组资料分别抽奖，因此可以拥有两次机会。两个奖项必须由不同的人获得；玩家奖项的获奖者不再参与群组奖项。',
    liveRule: '资格按截止日期和处理抽奖时的实时发布状态判断。如处理延迟，不会重建历史发布状态。',
    boardNotice:
      '有效资料自动参与：每份资料一次机会，每周抽取两位终身 Premium 获奖者。已有 Premium 或被封禁的玩家不参与。群组候选人为注册成员；名单为空则为作者。两个奖项由不同的人获得，无需每周重新发布。',
    loading: '正在加载抽奖结果…',
    error: '无法加载结果，仍可发布资料参与。',
    retry: '重试',
    nextDraw: '下次抽奖：{date}',
    latestDraw: '最近完成的抽奖：{date}',
    soloPrize: '玩家奖项',
    groupPrize: '群组奖项',
    noWinner: '本次没有符合条件的获奖者。',
    noDraw: '首次抽奖尚未完成。',
    members: '已注册群组成员（可选）',
    membersHint:
      '选择已有 Avalon 账号，不超过群组人数，最多10人。名单为空时，作者为群组奖项候选人。姓名链接至公开资料。',
    memberSearch: '按姓名查找成员',
    memberSearchHint: '输入姓名开头的至少两个字符。',
    memberLoading: '正在搜索账号…',
    memberError: '账号搜索暂不可用。修改搜索内容以重试，或将名单留空。',
    memberEmpty: '没有匹配的未选账号，请尝试其他姓名开头。',
    memberResults: '匹配账号',
    addMember: '添加',
    removeMember: '移除',
    missingMember: '账号已不可用，请在保存前移除',
    membersFull: '名单已满。请移除成员或增加群组人数。',
    membersLimit: '保存前请移除成员或增加群组人数。',
  },
};
