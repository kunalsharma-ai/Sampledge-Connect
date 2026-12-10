'use client';
import * as React from 'react';
import {
  DEFAULT_NOTIFICATION_PREFS,
  mergeNotificationPrefs,
  readNotificationPrefs,
  type NotificationPrefs,
  type NotificationPrefsPatch,
  type NotificationPrefsState,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/**
 * Notification settings on the web (docs/notifications.md): loaded from the account, cached
 * on this device so sounds work offline, changed optimistically and queued for the server
 * (the offline queue retries), and followed live from the person's other devices.
 */
const CACHE_KEY = 'notification-prefs';
const ACTION_KEY = 'notification-prefs';

interface Value {
  prefs: NotificationPrefs;
  save(patch: NotificationPrefsPatch): void;
}

const Ctx = React.createContext<Value | null>(null);

export function NotificationPrefsProvider({ children }: { children: React.ReactNode }) {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const [prefs, setPrefs] = React.useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const latest = React.useRef(prefs);
  latest.current = prefs;
  const online = state.connectivity === 'online';

  const apply = React.useCallback(
    (raw: unknown) => {
      const p = readNotificationPrefs(raw);
      setPrefs(p);
      void db.meta.put({ key: CACHE_KEY, value: p });
    },
    [db],
  );

  React.useEffect(() => {
    void db.meta.get(CACHE_KEY).then((row) => {
      if (row) setPrefs(readNotificationPrefs(row.value));
    });
  }, [db]);

  const refresh = React.useCallback(async () => {
    try {
      // A change still waiting in the queue wins over the server's older copy.
      if (await db.actions.get(ACTION_KEY)) return;
      const r = await apiRequest<NotificationPrefsState>('GET', '/v1/me/notification-prefs', {
        token: await getAccessToken(),
      });
      apply(r.prefs);
    } catch {
      /* offline: keep this device's copy */
    }
  }, [apply, db, getAccessToken]);

  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['notificationPrefs', 'reconnected'], (e) => {
    if (e.type === 'notificationPrefs') apply(e.prefs);
    else void refresh();
  });

  const save = React.useCallback(
    (patch: NotificationPrefsPatch) => {
      const next = mergeNotificationPrefs(latest.current, patch);
      latest.current = next;
      setPrefs(next);
      void db.meta.put({ key: CACHE_KEY, value: next });
      void engine.queueAction({
        key: ACTION_KEY,
        method: 'PUT',
        path: '/v1/me/notification-prefs',
        // The whole value, so a retry or a later change never loses a field.
        body: next,
        label: 'Change notification settings',
      });
    },
    [db, engine],
  );

  const value = React.useMemo(() => ({ prefs, save }), [prefs, save]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNotificationPrefs(): Value {
  const v = React.useContext(Ctx);
  if (!v) throw new Error('useNotificationPrefs outside NotificationPrefsProvider');
  return v;
}
