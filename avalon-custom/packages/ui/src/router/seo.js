const { trapper } = require('../i18n/langs/pages/seo/trapper');
const {
  lobby,
  wiki,
  game,
  notFound,
  roles,
  expansions,
  lancelots,
  lady,
  ladySea,
  excalibur,
  plotCards,
  morgana,
  percival,
  rules,
  lovers,
  merlin,
  oberon,
  mordred,
  troublemaker,
  trickster,
  witch,
  brute,
  lunatic,
  guinevere,
  minion,
  servant,
  merlinPure,
  cleric,
  revealer,
  about,
} = require('../../src/i18n/langs/pages/seo');
const guides = require('../../src/i18n/langs/pages/seo/guides');
const { communitySolo, communityGroup } = require('../../src/i18n/langs/pages/seo/playerBoards');

const guideRoute = (id, path, priority = 0.6) => ({
  path,
  name: id,
  props: { guide: id },
  priority,
  meta: {
    prerender: true,
    multiLanguage: guides[id],
    // Keep the Simplified Chinese metadata on the source route as well as in
    // the locale map. The router expands the latter into localized records.
    ...guides[id]['zh-CN'],
  },
});

const contact = {
  'zh-CN': {
    title: '联系 Avalon Online',
    description: '联系 Avalon Online 阿瓦隆项目，反馈网站、对局、账号或使用问题。',
    keywords: ['阿瓦隆', '联系', '支持'],
  },
};
const privacy = {
  'zh-CN': {
    title: '隐私与数据处理 · Avalon Online',
    description: '了解 Avalon Online 阿瓦隆项目使用的账号、对局、浏览器和支持数据，以及如何提出疑问。',
    keywords: ['阿瓦隆', '隐私', '数据'],
  },
};

const allRoutesSeo = {
  lobby: {
    path: '/',
    name: 'lobby',
    priority: 1,
    meta: {
      prerender: true,
      multiLanguage: {
        ...lobby,
      },
    },
  },
  room: {
    path: '/room/:uuid/',
    props: true,
    name: 'room',
    meta: {
      multiLanguage: {
        ...game,
      },
      skipSiteMap: true,
    },
  },
  social_deduction_games_online: guideRoute(
    'social_deduction_games_online',
    '/guides/social-deduction-games-online/',
    0.8,
  ),
  games_like_secret_hitler: guideRoute('games_like_secret_hitler', '/guides/games-like-secret-hitler/', 0.6),
  avalon_vs_werewolf: guideRoute('avalon_vs_werewolf', '/guides/avalon-vs-werewolf/', 0.6),
  wiki: {
    path: '/wiki/',
    name: 'wiki',
    priority: 0.8,
    meta: {
      prerender: true,
      multiLanguage: {
        ...wiki,
      },
    },
  },
  about: {
    path: '/about/',
    name: 'about',
    priority: 0.4,
    meta: {
      prerender: true,
      multiLanguage: {
        ...about,
      },
    },
  },
  support: {
    path: '/support/',
    name: 'support',
    priority: 0.4,
    meta: {
      prerender: true,
      multiLanguage: {
        ...require('../../src/i18n/langs/pages/seo/support').support,
      },
    },
  },
  community: {
    path: '/community/',
    name: 'community',
    priority: 0.5,
    meta: {
      prerender: true,
      multiLanguage: {
        ...require('../../src/i18n/langs/pages/seo/community').community,
      },
    },
  },
  community_solo: {
    path: '/community/players/',
    name: 'community_solo',
    priority: 0.4,
    meta: {
      prerender: true,
      multiLanguage: {
        ...communitySolo,
      },
    },
  },
  community_group: {
    path: '/community/groups/',
    name: 'community_group',
    priority: 0.4,
    meta: {
      prerender: true,
      multiLanguage: {
        ...communityGroup,
      },
    },
  },
  contact: {
    path: '/contact/',
    name: 'contact',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: contact,
    },
  },
  privacy: {
    path: '/privacy/',
    name: 'privacy',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: privacy,
    },
  },
  rules: {
    path: '/wiki/rules/',
    name: 'rules',
    priority: 1,
    meta: {
      prerender: true,
      multiLanguage: {
        ...rules,
      },
    },
  },
  expansions: {
    path: '/wiki/expansions/',
    name: 'expansions',
    priority: 0.7,
    meta: {
      prerender: true,
      multiLanguage: {
        ...expansions,
      },
      image: 'features/lady_of_lake.webp',
    },
  },
  lady: {
    path: '/wiki/expansions/lady/',
    name: 'lady_of_lake',
    priority: 0.6,
    meta: {
      prerender: true,
      multiLanguage: {
        ...lady,
      },
      image: 'features/lady_of_lake.webp',
    },
  },
  ladySea: {
    path: '/wiki/expansions/lady_sea/',
    name: 'lady_of_sea',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: {
        ...ladySea,
      },
      image: 'features/lady_of_sea.webp',
    },
  },
  plotCards: {
    path: '/wiki/expansions/plot_cards/',
    name: 'plot_cards',
    priority: 0.5,
    meta: {
      prerender: true,
      multiLanguage: {
        ...plotCards,
      },
      image: 'features/plot_cards.webp',
    },
  },
  trapper: {
    path: '/wiki/expansions/trapper/',
    name: 'trapper',
    priority: 0.5,
    meta: { prerender: true, multiLanguage: trapper, image: 'features/trapper.webp' },
  },
  excalibur: {
    path: '/wiki/expansions/excalibur/',
    name: 'excalibur',
    priority: 0.5,
    meta: {
      prerender: true,
      multiLanguage: {
        ...excalibur,
      },
      image: 'features/excalibur.webp',
    },
  },
  roles: {
    path: '/wiki/roles/',
    name: 'roles',
    priority: 0.7,
    meta: {
      prerender: true,
      multiLanguage: {
        ...roles,
      },
    },
  },
  merlin: {
    path: '/wiki/roles/merlin/',
    name: 'merlin',
    priority: 0.7,
    meta: {
      prerender: true,
      multiLanguage: {
        ...merlin,
      },
      image: 'roles/merlin.webp',
    },
  },
  merlin_pure: {
    path: '/wiki/roles/merlin_pure/',
    name: 'merlin_pure',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: {
        ...merlinPure,
      },
      image: 'roles/merlin_pure.webp',
    },
  },
  lovers: {
    path: '/wiki/roles/lovers/',
    name: 'lovers',
    priority: 0.3,
    meta: {
      prerender: true,
      multiLanguage: {
        ...lovers,
      },
      image: 'roles/isolde.webp',
    },
  },
  lancelots: {
    path: '/wiki/roles/lancelots/',
    name: 'lancelots',
    priority: 0.6,
    meta: {
      prerender: true,
      multiLanguage: {
        ...lancelots,
      },
      image: 'roles/unknown_lancelot.webp',
    },
  },
  guinevere: {
    path: '/wiki/roles/guinevere/',
    name: 'guinevere',
    priority: 0.3,
    meta: {
      prerender: true,
      multiLanguage: {
        ...guinevere,
      },
      image: 'roles/guinevere.webp',
    },
  },
  lunatic: {
    path: '/wiki/roles/lunatic/',
    name: 'lunatic',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: {
        ...lunatic,
      },
      image: 'roles/lunatic.webp',
    },
  },
  brute: {
    path: '/wiki/roles/brute/',
    name: 'brute',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: {
        ...brute,
      },
      image: 'roles/brute.webp',
    },
  },
  percival: {
    path: '/wiki/roles/percival/',
    name: 'percival',
    priority: 0.7,
    meta: {
      prerender: true,
      multiLanguage: {
        ...percival,
      },
      image: 'roles/percival.webp',
    },
  },
  servant: {
    path: '/wiki/roles/servant/',
    name: 'servant',
    priority: 0.6,
    meta: {
      prerender: true,
      multiLanguage: {
        ...servant,
      },
      image: 'roles/servant.webp',
    },
  },
  troublemaker: {
    path: '/wiki/roles/troublemaker/',
    name: 'troublemaker',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: {
        ...troublemaker,
      },
      image: 'roles/troublemaker.webp',
    },
  },
  revealer: {
    path: '/wiki/roles/revealer/',
    name: 'revealer',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: {
        ...revealer,
      },
      image: 'roles/revealer.webp',
    },
  },
  witch: {
    path: '/wiki/roles/witch/',
    name: 'witch',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: {
        ...witch,
      },
      image: 'roles/witch.webp',
    },
  },
  mordred: {
    path: '/wiki/roles/mordred/',
    name: 'mordred',
    priority: 0.7,
    meta: {
      prerender: true,
      multiLanguage: {
        ...mordred,
      },
      image: 'roles/mordred.webp',
    },
  },
  trickster: {
    path: '/wiki/roles/trickster/',
    name: 'trickster',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: {
        ...trickster,
      },
      image: 'roles/trickster.webp',
    },
  },
  cleric: {
    path: '/wiki/roles/cleric/',
    name: 'cleric',
    priority: 0.2,
    meta: {
      prerender: true,
      multiLanguage: {
        ...cleric,
      },
      image: 'roles/cleric.webp',
    },
  },
  oberon: {
    path: '/wiki/roles/oberon/',
    name: 'oberon',
    priority: 0.6,
    meta: {
      prerender: true,
      multiLanguage: {
        ...oberon,
      },
      image: 'roles/oberon.webp',
    },
  },
  morgana: {
    path: '/wiki/roles/morgana/',
    name: 'morgana',
    priority: 0.7,
    meta: {
      prerender: true,
      multiLanguage: {
        ...morgana,
      },
      image: 'roles/morgana.webp',
    },
  },
  minion: {
    path: '/wiki/roles/minion/',
    name: 'minion',
    priority: 0.5,
    meta: {
      prerender: true,
      multiLanguage: {
        ...minion,
      },
      image: 'roles/minion.webp',
    },
  },
  notFound: {
    path: '/404/',
    name: 'notFound',
    meta: {
      prerender: true,
      multiLanguage: {
        ...notFound,
      },
      skipSiteMap: true,
    },
  },
};

// The hall bundle is an embedded game client. Keep public acquisition,
// support and community pages in the standalone site only; otherwise the
// fallback route would expose links that are not served by the hall host.
const embeddedInHall = process.env.VUE_APP_HALL_BASE === '/avalon/';
const hallExcludedRoutes = new Set([
  'social_deduction_games_online',
  'games_like_secret_hitler',
  'avalon_vs_werewolf',
  'about',
  'support',
  'community',
  'community_solo',
  'community_group',
  'contact',
  'privacy',
]);

module.exports.routesSeo = embeddedInHall
  ? Object.fromEntries(Object.entries(allRoutesSeo).filter(([name]) => !hallExcludedRoutes.has(name)))
  : allRoutesSeo;
