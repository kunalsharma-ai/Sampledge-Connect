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
import { API_URL } from './config';
import { useAccountView, useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';
import { keepSoundPrefs } from './welcome';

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
  /** Uploads a tone of your own (needs a connection). */
  uploadTone(file: Blob, name: string, fallback: string): Promise<void>;
  deleteTone(id: string): Promise<void>;
}

const Ctx = React.createContext<Value | null>(null);

export function NotificationPrefsProvider({ children }: { children: React.ReactNode }) {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const [prefs, setPrefs] = React.useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const latest = React.useRef(prefs);
  latest.current = prefs;
  const online = state.online;
  // Settings lives in the work account when there is one, so its copy counts for the welcome.
  const { dual, space } = useAccountView();
  const main = !dual || space === 'work';
  const known = React.useRef(false);
  React.useEffect(() => {
    if (main && known.current) keepSoundPrefs(prefs);
    known.current = true;
  }, [main, prefs]);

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

  const uploadTone = React.useCallback(
    async (file: Blob, name: string, fallback: string) => {
      const q = new URLSearchParams({ name: name.slice(0, 40) || 'My tone', fallback });
      let res: Response;
      try {
        res = await fetch(`${API_URL}/v1/me/notification-tones?${q}`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${await getAccessToken()}`,
            'content-type': file.type || 'application/octet-stream',
          },
          body: file,
        });
      } catch {
        throw new Error('Adding a tone needs a connection. Try again when you’re online.');
      }
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
        prefs?: NotificationPrefs;
      };
      if (!res.ok) throw new Error(json.message ?? 'Couldn’t add the tone');
      if (json.prefs) apply(json.prefs);
    },
    [apply, getAccessToken],
  );

  const deleteTone = React.useCallback(
    async (id: string) => {
      const r = await apiRequest<NotificationPrefsState>(
        'DELETE',
        `/v1/me/notification-tones/${encodeURIComponent(id)}`,
        { token: await getAccessToken() },
      );
      apply(r.prefs);
    },
    [apply, getAccessToken],
  );

  const value = React.useMemo(
    () => ({ prefs, save, uploadTone, deleteTone }),
    [prefs, save, uploadTone, deleteTone],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNotificationPrefs(): Value {
  const v = React.useContext(Ctx);
  if (!v) throw new Error('useNotificationPrefs outside NotificationPrefsProvider');
  return v;
}
