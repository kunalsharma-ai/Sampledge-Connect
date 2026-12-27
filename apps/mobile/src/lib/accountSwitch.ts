import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import type { SessionManager, Space } from '../auth/session';
import { devicePlatform, useApp } from '../state/AppProvider';
import { forgetTab, lastTab } from './tabs';

/**
 * One app, both accounts on the phone (docs/unified-app.md): there is no Work/Network switch.
 * Opening something that belongs to the other account (an external chat, People, a call from
 * the shared log) brings that account on screen, then opens it. The tab you were on stays
 * underneath, so Back returns to it (docs/navigation.md → "Phone").
 */
let pending: { space: Space; href: Href } | null = null;

/** While the accounts swap, a calm cover hides the screens closing and opening underneath. */
let swapping = false;
let failsafe: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function setSwapping(on: boolean) {
  clearTimeout(failsafe);
  // Whatever happens, the cover never stays.
  if (on) failsafe = setTimeout(() => setSwapping(false), 8000);
  if (on === swapping) return;
  swapping = on;
  listeners.forEach((l) => l());
}
export const useSwappingAccount = (): boolean =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => swapping,
    () => swapping,
  );

export async function openInAccount(sessions: SessionManager, space: Space, href: Href) {
  if (sessions.space === space) return router.push(href);
  const mine = { space, href };
  pending = mine;
  try {
    if (space === 'network') {
      // The first time, the network account is made on the server: no cover until it is there.
      if (sessions.networkSession) setSwapping(true);
      await sessions.openNetwork({
        name: Constants.deviceName ?? `${Platform.OS} device`,
        platform: devicePlatform,
      });
    } else {
      setSwapping(true);
      await sessions.openWork();
    }
  } catch (e) {
    // Nothing opens later by surprise when the account could not be reached.
    if (pending === mine) pending = null;
    setSwapping(false);
    throw e;
  }
}

/** Takes what is waiting to open in this account (once). */
export function takePendingOpen(space: Space): Href | null {
  if (!pending || pending.space !== space) return null;
  const { href } = pending;
  pending = null;
  return href;
}

/**
 * Swapping accounts closes every screen for a moment and drops to the sign-in route. This puts
 * you back on the tab you were on, with what you asked for above it.
 */
export function returnAfterSwap(space: Space): void {
  const next = takePendingOpen(space);
  router.replace(lastTab() as Href);
  if (!next) return setSwapping(false);
  setTimeout(() => {
    router.push(next);
    setTimeout(() => setSwapping(false), 120);
  }, 120);
}

/** Mounted once at the root: opens what was asked for once that account is ready. */
export function PendingAccountOpen() {
  const { space, workspace, sessionState } = useApp();
  useEffect(() => {
    if (sessionState === 'signedOut') forgetTab();
    if (!pending || !workspace || sessionState !== 'active' || pending.space !== space) return;
    const t = setTimeout(() => {
      const href = takePendingOpen(space);
      if (href) router.push(href);
      setSwapping(false);
    }, 1200);
    return () => clearTimeout(t);
  }, [space, workspace, sessionState]);
  return null;
}
