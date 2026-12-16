import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import type { SessionManager, Space } from '../auth/session';
import { devicePlatform, useApp } from '../state/AppProvider';

/**
 * One app, both accounts on the phone (docs/unified-app.md): there is no Work/Network switch.
 * Opening something that belongs to the other account (an external chat, People, a call from
 * the shared log) brings that account on screen, then opens it.
 */
let pending: { space: Space; href: Href } | null = null;

export async function openInAccount(sessions: SessionManager, space: Space, href: Href) {
  if (sessions.space === space) return router.push(href);
  pending = { space, href };
  if (space === 'network')
    await sessions.openNetwork({
      name: Constants.deviceName ?? `${Platform.OS} device`,
      platform: devicePlatform,
    });
  else await sessions.openWork();
}

/**
 * Takes what is waiting to open in this account (once). Sign-in's "leave" step uses it too,
 * because swapping accounts briefly drops to that screen, which then returns to Home.
 */
export function takePendingOpen(space: Space): Href | null {
  if (!pending || pending.space !== space) return null;
  const { href } = pending;
  pending = null;
  return href;
}

/** Mounted once at the root: opens what was asked for once that account is ready. */
export function PendingAccountOpen() {
  const { space, workspace, sessionState } = useApp();
  useEffect(() => {
    if (!pending || !workspace || sessionState !== 'active' || pending.space !== space) return;
    const t = setTimeout(() => {
      const href = takePendingOpen(space);
      if (href) router.push(href);
    }, 1200);
    return () => clearTimeout(t);
  }, [space, workspace, sessionState]);
  return null;
}
