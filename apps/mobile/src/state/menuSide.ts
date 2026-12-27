import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { secureStorage } from '../db/secureStorage';

/**
 * Work | Social on the phone (docs/navigation.md → "Work and Social"). Navigation only: the one
 * inbox, notification list and calls keep running whichever side is open. It decides the bottom
 * bar and the sections listed in the Work / Social tab. Remembered per person on this phone.
 */
export type MenuSide = 'work' | 'social' | 'business';

let current: MenuSide = 'work';
let person: string | null = null;
let ready = false;
const listeners = new Set<() => void>();
const keyFor = (p: string | null) => `menu.side.${p ?? 'anon'}`;

export function getMenuSide(): MenuSide {
  return current;
}

function emit() {
  listeners.forEach((l) => l());
}

export function setMenuSide(side: MenuSide) {
  if (side === current) return;
  current = side;
  emit();
  void secureStorage.set(keyFor(person), side).catch(() => undefined);
}

/**
 * Loads the side this person chose last on this phone (Work the first time). The app starts on
 * Home, so a person who left on Work is taken to Messages.
 */
export async function loadMenuSide(who: string | null, path: string) {
  if (who === person && ready) return;
  person = who;
  const v = await secureStorage.get(keyFor(who)).catch(() => null);
  // Business is only restored for people who still have it: BusinessSideGuard moves them back.
  const next: MenuSide = v === 'social' || v === 'business' ? v : 'work';
  ready = true;
  if (next !== current) {
    current = next;
    emit();
  }
  if (next !== 'social' && (path === '/' || path === '')) router.navigate(SIDE_HOME[next]);
}

export function useMenuSide(): MenuSide {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    getMenuSide,
    getMenuSide,
  );
}

/** Where each side opens: Work on Messages, Social on Home. */
export const SIDE_HOME: Record<MenuSide, Href> = {
  work: '/(tabs)/messages',
  social: '/(tabs)',
  business: '/(tabs)/inbox',
};

/**
 * The switch animation (components/SideTransition.tsx, docs/navigation.md → "Switch
 * animation"). Only a person's own tap plays it: routes followed by SideFollowsRoute switch
 * quietly.
 */
export interface SidePlay {
  id: number;
  to: MenuSide;
  /** Where the tap was on screen, or null for the middle. */
  x: number | null;
  y: number | null;
}
let playSeq = 0;
const playListeners = new Set<(p: SidePlay) => void>();
export function onSidePlay(l: (p: SidePlay) => void): () => void {
  playListeners.add(l);
  return () => {
    playListeners.delete(l);
  };
}

/** The toggle: switch and open the side's first page. */
export function chooseSide(side: MenuSide, origin?: { x: number; y: number } | null) {
  if (side !== current) {
    const p: SidePlay = { id: ++playSeq, to: side, x: origin?.x ?? null, y: origin?.y ?? null };
    playListeners.forEach((l) => l(p));
  }
  setMenuSide(side);
  router.navigate(SIDE_HOME[side]);
}

const WORK_PATHS = [
  '/messages',
  '/calls',
  '/call-records',
  '/contacts',
  '/team-status',
  '/channels',
  '/calendar',
  '/meetings',
  '/meeting',
  '/booking-pages',
  '/tasks',
  '/task',
  '/approvals',
  '/approval',
  '/work-analytics',
  '/work-insights',
  '/applications',
  '/vault',
  '/board',
  '/conversation',
  '/new-conversation',
];
const SOCIAL_PATHS = [
  '/posts',
  '/content',
  '/live',
  '/celebrations',
  '/my-calendy',
  '/journey',
  '/birthday',
  '/insights',
  '/people',
  '/network/communities',
  '/network/status',
  '/games',
  '/streaks',
  '/publishing',
  '/social',
  '/your-day',
];
const BUSINESS_PATHS = ['/inbox', '/business'];

/** The side a screen belongs to, or null when it is on both (Files, Settings, profiles...). */
export function sideOfPath(path: string): MenuSide | null {
  if (path === '/' || path === '') return 'social';
  const hit = (list: string[]) => list.some((p) => path === p || path.startsWith(`${p}/`));
  // In-chat games (/games/new) open from a chat: they stay on Work.
  if (path.startsWith('/games/new')) return null;
  if (hit(BUSINESS_PATHS)) return 'business';
  if (hit(WORK_PATHS)) return 'work';
  if (hit(SOCIAL_PATHS)) return 'social';
  return null;
}

/**
 * Mounted once: a link, notification or shortcut that opens a screen of the other side switches
 * the menu to it, so the bottom bar always matches what is on screen.
 */
export function SideFollowsRoute() {
  const path = usePathname();
  useEffect(() => {
    if (!ready) return;
    const s = sideOfPath(path);
    if (s && s !== current) setMenuSide(s);
  }, [path]);
  return null;
}
