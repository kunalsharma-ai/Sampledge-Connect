import {
  CONNECT_GROUPS,
  CONNECT_SECTIONS,
  type ConnectSection,
  type MyConnect,
} from '@sampledge/contracts';
import type { ConnectSettingsPage } from './settings';
import { NETWORK_MODULES, type ModuleDef, type ModuleId } from '../workspace/modules';

/** Which screen shows each section (docs/panel-network.md → The screen). */
export const SECTION_MODULE: Record<ConnectSection, ModuleId> = {
  'my-space': 'network-home',
  'my-calendar': 'my-calendy',
  'my-journey': 'journey',
  'streaks-rewards': 'streaks',
  rankings: 'rankings',
  'rewards-benefits': 'benefits',
  'avatar-studio': 'avatar',
  celebration: 'celebrations',
  insights: 'insights',
  games: 'games',
  'brain-arena': 'brain',
  'knowledge-hub': 'reading',
  'my-notes': 'my-notes',
  'discovery-hub': 'learning',
  'language-universe': 'languages',
  network: 'people',
  'live-now': 'live-now',
  'community-posts': 'community-posts',
  jobs: 'jobs',
  messages: 'messages',
};

/** Modules that are a page of Connect's own Settings. */
export const CONNECT_SETTINGS: Partial<Record<ModuleId, ConnectSettingsPage | null>> = {
  settings: null,
  'settings-notifications': 'notifications',
  'settings-appearance': 'look',
  'settings-icons': 'icons',
  'settings-privacy': 'privacy',
  'settings-safety': 'safety',
  'settings-shortcuts': 'shortcuts',
};

/** Reached from the profile and the bell, not listed in the menu. */
const HIDDEN: ModuleId[] = [
  'profile',
  'notifications',
  'settings',
  'settings-appearance',
  'settings-notifications',
  'settings-icons',
  'settings-privacy',
  'settings-safety',
  'settings-shortcuts',
];

/** The menu of this person: only the sections MADP left on, under the names that were asked for. */
export function connectModules(sections: MyConnect['sections']): ModuleDef[] {
  const find = (id: ModuleId) => NETWORK_MODULES.find((m) => m.id === id)!;
  return [
    ...CONNECT_SECTIONS.filter((s) => sections.includes(s.id)).map((s) => ({
      ...find(SECTION_MODULE[s.id]),
      label: s.label,
      tabLabel: undefined,
      highlight: false,
    })),
    ...HIDDEN.map((id) => ({
      ...find(id),
      ...(id === 'settings'
        ? { label: 'Settings', tabLabel: 'Your SampConnect', hint: 'Your place in SampConnect' }
        : id === 'notifications'
          ? { label: 'Notifications' }
          : {}),
    })),
  ];
}

/** The groups are only headings: a group without an open section is not drawn. */
export function connectGroups(modules: ModuleDef[]) {
  return Object.entries(CONNECT_GROUPS)
    .map(([id, label]) => ({
      id,
      label,
      items: CONNECT_SECTIONS.filter((s) => s.group === id).flatMap((s) => {
        const m = modules.find((x) => x.id === SECTION_MODULE[s.id]);
        return m ? [m] : [];
      }),
    }))
    .filter((g) => g.items.length);
}

/** Where a panel's "open this section" leads. */
export function connectTarget(section: string | null): string {
  const id =
    section && section in SECTION_MODULE ? SECTION_MODULE[section as ConnectSection] : null;
  return id ? `/app?s=${id}` : '/app';
}

/** One line under the names that need it. */
export const SECTION_HINT: Partial<Record<ModuleId, string>> = {
  people: 'Discover & connect',
  'live-now': 'Who is online right now',
  'community-posts': 'News from our team',
  rankings: 'Your place and everybody’s growth',
  benefits: 'Use your SampCoins',
  jobs: 'Find work or people',
  messages: 'Chat with your connections',
  reading: 'Daily news and e-books',
  'my-notes': 'Everything you kept from your books',
  learning: 'World, space and facts',
  languages: 'Learn a new language',
};
