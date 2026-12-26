import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';

/** The greeting on this phone: after a sign-in or sign-up, and when the app is opened. */
/** `preview` and `intro` are the two "Show me" buttons in Settings → Appearance. */
export type WelcomeKind = 'login' | 'signup' | 'open' | 'preview' | 'intro';
let pending: WelcomeKind | null = null;
/** Days since the app was last opened, for "It's been a while" (null = never, or not known). */
let away: number | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function requestWelcome(kind: WelcomeKind = 'login') {
  pending = kind;
  emit();
}
export function clearWelcome() {
  pending = null;
  emit();
}
export function useWelcome(): WelcomeKind | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pending,
  );
}
export const daysAway = () => away;

/** Coming back after this long in the background counts as opening the app again. */
export const REOPEN_AFTER_MS = 15 * 60_000;
const LAST_OPEN = 'greeting.lastOpen';
const LAST_GREETED = 'greeting.lastGreeted';
let opened = false;

/**
 * The app was opened (`resumed`: it was in the background for a while). Greets as the person
 * chose; moving between screens or accounts never does (docs/occasion-themes.md → Greeting).
 */
export function appOpened(
  show: 'open' | 'daily' | 'off',
  { resumed = false, now = new Date() }: { resumed?: boolean; now?: Date } = {},
) {
  if (opened && !resumed) return;
  opened = true;
  // In a browser, a reload isn't opening the app.
  if (Platform.OS === 'web' && !resumed) {
    if (sessionStorage.getItem(LAST_OPEN)) return;
    sessionStorage.setItem(LAST_OPEN, '1');
  }
  const last = Number(Storage.getItemSync(LAST_OPEN));
  away = last ? Math.floor((now.getTime() - last) / 86_400_000) : null;
  Storage.setItemSync(LAST_OPEN, String(now.getTime()));
  const today = now.toDateString();
  // Just signed in or up: that greeting is already on its way.
  if (!pending) {
    if (show === 'off') return;
    if (show === 'daily' && Storage.getItemSync(LAST_GREETED) === today) return;
    requestWelcome('open');
  }
  Storage.setItemSync(LAST_GREETED, today);
}

const INTRO = 'welcome.introSeen';
const TURN = 'welcome.turn';
const CHEERED = 'welcome.cheered';
function ids(key: string): string[] {
  try {
    return (JSON.parse(Storage.getItemSync(key) ?? '[]') as string[]) ?? [];
  } catch {
    return [];
  }
}
const remember = (key: string, id: string, keep: number) => {
  const list = ids(key);
  if (!list.includes(id)) Storage.setItemSync(key, JSON.stringify([id, ...list].slice(0, keep)));
};
/** The full introduction plays once per person on this phone. */
export const introSeen = (userId: string) => ids(INTRO).includes(userId);
export const markIntroSeen = (userId: string) => remember(INTRO, userId, 20);
/** Counts welcomes here, so the words change every time. */
export function nextTurn(): number {
  const n = Number(Storage.getItemSync(TURN)) || 0;
  Storage.setItemSync(TURN, String(n + 1));
  return n;
}
/** Achievements that already had their welcome. */
export const cheeredIds = () => ids(CHEERED);
export const markCheered = (id: string) => remember(CHEERED, id, 50);
