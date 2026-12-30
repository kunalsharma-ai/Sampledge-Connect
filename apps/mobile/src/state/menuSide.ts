import { usePathname } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { secureStorage } from '../db/secureStorage';

/**
 * Work | Social on the phone (docs/navigation.md → "Work and Social"). Navigation only: the one
 * inbox, notification list and calls keep running whichever side is open. It decides which
 * sections the Connect tab lists; the bottom bar is the same five tabs on every side, and changing
 * sides never moves you to another screen. Remembered per person on this phone.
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

/** Loads the side this person chose last on this phone (Work the first time). */
export async function loadMenuSide(who: string | null) {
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

/** The toggle: the sections of that side, right where you are. */
export function chooseSide(side: MenuSide, origin?: { x: number; y: number } | null) {
  if (side !== current) {
    const p: SidePlay = { id: ++playSeq, to: side, x: origin?.x ?? null, y: origin?.y ?? null };
    playListeners.forEach((l) => l(p));
  }
  setMenuSide(side);
}

const WORK_PATHS = [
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
  '/projects',
  '/project',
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
  '/rankings',
  '/benefits',
  '/publishing',
  '/social',
  '/your-day',
];
const BUSINESS_PATHS = ['/inbox', '/business'];

/** The side a screen belongs to, or null when it is on both (Home, chats, Settings...). */
export function sideOfPath(path: string): MenuSide | null {
  const hit = (list: string[]) => list.some((p) => path === p || path.startsWith(`${p}/`));
  // In-chat games (/games/new) open from a chat: they stay on Work.
  if (path.startsWith('/games/new')) return null;
  if (hit(BUSINESS_PATHS)) return 'business';
  if (hit(WORK_PATHS)) return 'work';
  if (hit(SOCIAL_PATHS)) return 'social';
  return null;
}

/**
 * Mounted once: a link, notification or shortcut that opens a section of the other side switches
 * the Connect tab to it, so Back finds that section in the list.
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
