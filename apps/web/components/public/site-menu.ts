import { msg } from '@sampledge/i18n';
import { FEATURE_PAGES } from '@/components/site/pages';
import type { DeskKey } from '@/components/site/screens';
import { WORLD_FEATURES, type World } from '@/components/site/world-features';

/** One line of a menu panel: where it leads, what it says and the real screen shown beside it. */
export interface MenuItem {
  href: string;
  name: string;
  line: string;
  desk: DeskKey;
}
export interface Menu {
  id: World | 'features';
  name: string;
  /** The link to everything, under the picture. */
  all: { href: string; name: string };
  first: DeskKey;
  groups: readonly { title: string; items: readonly MenuItem[] }[];
}

const of = (world: World, first: DeskKey, ids: readonly string[]): MenuItem[] =>
  ids.map((id) => {
    const f = WORLD_FEATURES.find((x) => x.id === id)!;
    return {
      href: f.href && f.href !== `/${world}` ? f.href : `/${world}#${id}`,
      name: f.name,
      line: f.line,
      desk: f.desk ?? first,
    };
  });
const PICTURE: Record<string, DeskKey> = {
  communication: 'call',
  networking: 'feed',
  communities: 'communities',
  gaming: 'games',
  'digital-notebook': 'note',
  'e-books': 'ebooks',
  learning: 'solar',
  'avatar-studio': 'avatar',
  jobs: 'jobs',
  broadcasting: 'broadcasts',
  automation: 'automation-flow',
};
const pages = (slugs: readonly string[]): MenuItem[] =>
  slugs.map((slug) => {
    const p = FEATURE_PAGES.find((x) => x.slug === slug)!;
    return { href: `/${slug}`, name: p.name, line: p.line, desk: PICTURE[slug]! };
  });

/** The four panels of the header. Every name is a feature of the app (world-features.ts). */
export const MENUS: readonly Menu[] = [
  {
    id: 'work',
    name: msg('Work'),
    all: { href: '/work', name: msg('Explore Work') },
    first: 'analytics',
    groups: [
      { title: msg('Talk'), items: of('work', 'chat', ['messages', 'calls', 'polls', 'translate']) }, // prettier-ignore
      { title: msg('Plan'), items: of('work', 'calendar', ['calendar', 'projects', 'tasks', 'approvals']) }, // prettier-ignore
      { title: msg('Know'), items: of('work', 'analytics', ['knowledge', 'vault', 'analytics', 'assistant']) }, // prettier-ignore
    ],
  },
  {
    id: 'connect',
    name: msg('Connect'),
    all: { href: '/connect', name: msg('Discover Connections') },
    first: 'feed',
    groups: [
      { title: msg('People'), items: of('connect', 'feed', ['feed', 'people', 'communities', 'live']) }, // prettier-ignore
      { title: msg('Fun'), items: of('connect', 'games', ['games', 'avatar', 'stories', 'streaks']) }, // prettier-ignore
      { title: msg('Grow'), items: of('connect', 'solar', ['jobs', 'learning', 'books', 'journey']) }, // prettier-ignore
    ],
  },
  {
    id: 'business',
    name: msg('Business'),
    all: { href: '/business', name: msg('Grow Your Business') },
    first: 'broadcasts',
    groups: [
      { title: msg('Reach'), items: of('business', 'broadcasts', ['broadcasts', 'campaigns', 'automation', 'forms']) }, // prettier-ignore
      { title: msg('Sell'), items: of('business', 'shop', ['shop', 'orders', 'bookings', 'loyalty']) }, // prettier-ignore
      { title: msg('Care'), items: of('business', 'inbox', ['inbox', 'crm', 'tickets', 'reports']) }, // prettier-ignore
    ],
  },
  {
    id: 'features',
    name: msg('Features'),
    all: { href: '/features', name: msg('Explore Features') },
    first: 'home',
    groups: [
      { title: msg('Talk and meet'), items: pages(['communication', 'networking', 'communities', 'avatar-studio']) }, // prettier-ignore
      { title: msg('Learn and play'), items: pages(['learning', 'gaming', 'digital-notebook', 'e-books']) }, // prettier-ignore
      { title: msg('Get ahead'), items: pages(['jobs', 'broadcasting', 'automation']) },
    ],
  },
];

/** The plain links beside the panels. */
export const LINKS = [
  { href: '/discover', label: msg('Explore') },
  { href: '/pricing', label: msg('Pricing') },
  { href: '/about', label: msg('About') },
  { href: '/help', label: msg('Help & Support') },
] as const;
