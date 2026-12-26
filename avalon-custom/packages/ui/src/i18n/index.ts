export interface TranslationMessages {
  [key: string]: string | TranslationMessages;
}
import type { TLanguage } from './interface';

// Separate chunks: importing the language list must not load every dictionary.
export const localeLoaders: Record<TLanguage, () => Promise<TranslationMessages>> = {
  'zh-CN': () => import(/* webpackChunkName: "locale-zh-cn" */ './generated/zh-CN.json').then((m) => m.default),
};

// Full article bodies are needed only on wiki routes.
export const wikiLocaleLoaders: Record<TLanguage, () => Promise<TranslationMessages>> = {
  'zh-CN': () =>
    import(/* webpackChunkName: "wiki-locale-zh-cn" */ './generated/wiki-zh-CN.json').then((m) => m.default),
};

// This expansion's full guide is not needed on unrelated wiki pages.
export const trapperLocaleLoaders: Record<TLanguage, () => Promise<TranslationMessages>> = {
  'zh-CN': () =>
    import(/* webpackChunkName: "trapper-locale-zh-cn" */ './generated/trapper-zh-CN.json').then((m) => m.default),
};
