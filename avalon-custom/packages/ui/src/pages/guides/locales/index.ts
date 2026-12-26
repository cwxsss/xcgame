import type { TLanguage } from '@/i18n/interface';
import type { GuideLocale } from '../content';

const loaded: Partial<Record<TLanguage, GuideLocale>> = {};
const loaders = {
  'zh-CN': () => import(/* webpackChunkName: "guides-zh-cn" */ './zh-CN'),
};

export async function loadGuideLocale(language: TLanguage): Promise<void> {
  if (!loaded[language]) loaded[language] = await loaders[language as keyof typeof loaders]();
}

export function getGuideLocale(language: TLanguage): GuideLocale {
  return loaded[language]!;
}
