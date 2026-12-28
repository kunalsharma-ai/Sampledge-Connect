import { apiBaseFor, type NotificationPage } from '@sampledge/contracts';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import type { LocalNotification } from '../db/store';
import { liveToJoin } from '../lib/liveAlerts';
import { onLivePush } from '../lib/push';
import { useApp } from './AppProvider';
import { refreshOtherAccount } from './useOtherAccount';

const EVERY = 15_000;
/** Older ones were for a moment that has passed. */
const FRESH = 2 * 60_000;
/** Shown once, also when the accounts swap in between. */
const seen = new Set<string>();

/**
 * Somebody goes live while your work account is on screen: VibeLive belongs to the Connect side,
 * which has no connection of its own then. It is asked every few seconds while the app is open,
 * and at once when the push arrives.
 */
export function useOtherLive(onAlert: (n: LocalNotification, me: string) => void) {
  const { sessions, space } = useApp();
  const tell = useRef(onAlert);
  tell.current = onAlert;
  useEffect(() => {
    if (space !== 'work') return;
    let on = true;
    let busy = false;
    const look = async () => {
      if (busy || AppState.currentState === 'background') return;
      busy = true;
      try {
        // The Connect account may be yours already without being loaded on this phone.
        if (!sessions.otherSpace) await refreshOtherAccount(sessions);
        const token = sessions.otherSpace === 'network' ? await sessions.otherToken() : null;
        if (!token || !sessions.serverUrl) return;
        const r = await fetch(`${apiBaseFor(sessions.serverUrl)}/v1/notifications?limit=10`, {
          headers: { authorization: `Bearer ${token}` },
        });
        if (!r.ok || !on) return;
        for (const n of ((await r.json()) as NotificationPage).items as LocalNotification[]) {
          if (seen.has(n.notificationId)) continue;
          seen.add(n.notificationId);
          if (
            liveToJoin(n) &&
            !n.readAt &&
            !n.doneAt &&
            Date.now() - Date.parse(n.createdAt) < FRESH
          )
            tell.current(n, sessions.networkSession?.user.userId ?? '');
        }
      } catch {
        // Offline: the next look finds it.
      } finally {
        busy = false;
      }
    };
    void look();
    const t = setInterval(() => void look(), EVERY);
    const back = AppState.addEventListener('change', (s) => s === 'active' && void look());
    const push = onLivePush(() => void look());
    return () => {
      on = false;
      clearInterval(t);
      back.remove();
      push();
    };
  }, [sessions, space]);
}
