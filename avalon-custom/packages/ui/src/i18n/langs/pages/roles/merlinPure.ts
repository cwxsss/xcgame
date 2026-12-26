import type { TLanguage } from '@/i18n/interface';
import { Dictionary } from '@avalon/types';

export const merlinPure: { [key in TLanguage]: Dictionary<string> } = {
  'zh-CN': {
    seoHeading: '阿瓦隆纯净梅林：可见角色与隐藏例外',
    seoTeam: '好人。和{merlin}一样，你要帮助好人获胜，并躲过最终刺杀。',
    seoAbility: '{merlinPure}能看到对他可见的坏人的具体角色，而不只是邪恶阵营。这是本站的梅林变体。',
    seoLimit: '纯净梅林能看到所有坏人吗？不能。{mordred}与{wraith}仍然隐藏。信息更精确不代表未被标记的玩家一定是好人。',
    seoScenario1: '知道谁是{morgana}有助于理解她如何误导{percival}，但不要在讨论中暴露这份私有信息。',
    seoScenario2: '看似安全的队伍失败后，应考虑隐藏角色。用任务历史解释推理，不要直接公开自己的特殊知识。',
    generalTipsTitle: '基本提示:',
    tipDiscretionTitle: '谨慎行事:',
    tipDiscretionText: '你深厚的知识既是天赋也是负担。务必谨慎分享任何信息,以免暴露你的身份。',
    tipNuancedHintsTitle: '巧妙暗示:',
    tipNuancedHintsText: '你必须擅长用含蓄的提示来引导队友找到真相,而不是直截了当,因为你被揭露的风险更高。',
    tipAvoidAccusationsTitle: '避免直接指控:',
    tipAvoidAccusationsText: '由于你掌握了全面的信息,过于精准地指出邪恶角色会迅速暴露你作为{merlinPure}的身份。',
  },
};
