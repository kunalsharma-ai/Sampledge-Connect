'use client';
import * as React from 'react';
import {
  DEFAULT_NOTIFICATION_PREFS,
  readNotificationPrefs,
  type NotificationPrefs,
  type NotificationPrefsPatch,
  type NotificationPrefsState,
} from '@sampledge/contracts';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** One copy for the pop-up and Settings, so a switch works at once. */
let kept: NotificationPrefs | null = null;
const listeners = new Set<() => void>();
const keep = (p: NotificationPrefs | null) => {
  kept = p;
  listeners.forEach((f) => f());
};

/** The notification settings of a teen: the small side has no offline engine, so they are asked for here. */
export function useTeenPrefs() {
  const { getAccessToken } = useAuth();
  const prefs = React.useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => void listeners.delete(f);
    },
    () => kept,
    () => null,
  );
  const call = React.useCallback(
    async (body?: NotificationPrefsPatch) =>
      keep(
        readNotificationPrefs(
          (
            await apiRequest<NotificationPrefsState>(
              body ? 'PUT' : 'GET',
              '/v1/me/notification-prefs',
              { token: await getAccessToken(), ...(body ? { body } : {}) },
            )
          ).prefs,
        ),
      ),
    [getAccessToken],
  );
  React.useEffect(() => {
    // Without an answer everything is as at the start.
    void call().catch(() => undefined);
  }, [call]);
  return { prefs: prefs ?? DEFAULT_NOTIFICATION_PREFS, save: call };
}
