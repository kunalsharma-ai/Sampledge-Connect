import {
  CONNECT_GROUPS,
  CONNECT_SECTIONS,
  type ConnectSection,
  type MyConnect,
} from '@sampledge/contracts';
import { HeartPulse, Megaphone } from 'lucide-react';
import { NETWORK_MODULES, type ModuleDef, type ModuleId } from '../workspace/modules';

/** Which screen shows each of the 16 sections (docs/panel-network.md → The screen). */
export const SECTION_MODULE: Record<ConnectSection, ModuleId> = {
  'my-space': 'network-home',
  'my-calendar': 'my-calendy',
  'my-journey': 'journey',
  live: 'live',
  vibe: 'vibe',
  'streaks-rewards': 'streaks',
  'avatar-studio': 'avatar',
  publish: 'publish',
  celebration: 'celebrations',
  insights: 'insights',
  communities: 'communities',
  games: 'games',
  'brain-arena': 'brain',
  'learning-hub': 'learning',
  network: 'people',
  messages: 'messages',
};

const OWN: ModuleDef[] = [
  { id: 'vibe', label: 'Vibe', icon: HeartPulse, built: true },
  { id: 'publish', label: 'Publish', icon: Megaphone, built: true },
];

/** Reached from the profile and the bell, not listed in the menu. */
const HIDDEN: ModuleId[] = [
  'profile',
  'notifications',
  'settings',
  'settings-appearance',
  'settings-notifications',
  'settings-safety',
];

/** The menu of this person: only the sections MADP left on, under the names that were asked for. */
export function connectModules(sections: MyConnect['sections']): ModuleDef[] {
  const all = [...NETWORK_MODULES, ...OWN];
  const find = (id: ModuleId) => all.find((m) => m.id === id)!;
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
  messages: 'Chat & share',
  publish: 'Official updates',
};
