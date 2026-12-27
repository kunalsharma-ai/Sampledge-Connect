import type { Href } from 'expo-router';

/**
 * Where you are and where Back leads on the phone (docs/navigation.md → "Phone"). One place, so
 * no screen falls back to Home by accident: that is what threw people out of a chat before.
 */
export type TabPath =
  | '/'
  | '/connect'
  | '/messages'
  | '/calls'
  | '/people'
  | '/activity'
  | '/profile'
  | '/inbox'
  | '/business'
  | '/create';

const TABS = new Set<string>([
  '/',
  '/connect',
  '/messages',
  '/calls',
  '/people',
  '/activity',
  '/profile',
  '/inbox',
  '/business',
  '/create',
]);

export const isTabPath = (path: string): path is TabPath => TABS.has(path || '/');

/** Tabs without a button of their own: Back from one of them leads to the tab that lists it. */
const TAB_PARENT: Partial<Record<TabPath, TabPath>> = {
  '/messages': '/connect',
  '/calls': '/connect',
  '/people': '/connect',
  '/inbox': '/connect',
  '/business': '/connect',
};
/** The tab above a tab, or null on Home (Back leaves the app there). */
export const tabAbove = (path: TabPath): TabPath | null =>
  path === '/' ? null : (TAB_PARENT[path] ?? '/');

const HOMES: [TabPath, string[]][] = [
  [
    '/messages',
    [
      '/conversation',
      '/conversation-info',
      '/conversation-shared',
      '/message-info',
      '/message-reactions',
      '/pinned',
      '/new-conversation',
      '/join-group',
      '/saved',
      '/scheduled',
      '/personal-items',
    ],
  ],
  ['/calls', ['/call', '/call-records']],
  ['/people', ['/network', '/people-list']],
  ['/', ['/posts', '/content', '/birthday', '/celebrations', '/your-day', '/myspace']],
  ['/profile', ['/settings', '/profile', '/scan-profile', '/admin']],
];

/** A route as its address: no group, no query. */
export const tabPathOf = (path: string): string =>
  path.split('?')[0]!.replace('/(tabs)', '') || '/';

/** The tab a screen belongs to: what is under it when a notification or link opened it. */
export function tabOf(path: string): TabPath {
  const p = tabPathOf(path);
  if (isTabPath(p)) return p;
  for (const [tab, list] of HOMES)
    if (list.some((x) => p === x || p.startsWith(`${x}/`))) return tab;
  return '/connect';
}

export function hrefPath(href: Href): string {
  return typeof href === 'string' ? href : String((href as { pathname: string }).pathname);
}

/** The last tab on screen, kept while the two accounts swap (lib/accountSwitch.ts). */
let last: TabPath = '/';
export function rememberTab(path: string): void {
  if (isTabPath(path)) last = (path || '/') as TabPath;
}
export const lastTab = (): TabPath => last;
/** Signing in starts at Home. */
export function forgetTab(): void {
  last = '/';
}
