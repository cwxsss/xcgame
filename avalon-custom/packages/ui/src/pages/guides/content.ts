export type GuideId = 'social_deduction_games_online' | 'games_like_secret_hitler' | 'avalon_vs_werewolf';

type Source = { label: string; url: string };
export type Guide = {
  slug: string;
  breadcrumb: string;
  title: string;
  lead: string;
  table: { caption: string; columns: string[]; rows: { title: string; cells: string[]; source?: Source }[] };
  sections: { title: string; paragraphs: string[]; source?: Source }[];
  preview?: boolean;
};

export type GuideCopy = typeof import('./locales/zh-CN').copy;
export type GuideLocale = { guides: Record<GuideId, Guide>; copy: GuideCopy };
