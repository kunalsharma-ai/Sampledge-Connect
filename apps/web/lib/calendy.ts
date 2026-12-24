'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  defaultCalendyPrefs,
  isRetryable,
  overlayCalendy,
  uuidv7,
  type CalendyEvent,
  type CalendyState,
  type CreateCalendyEvent,
  type UpdateCalendyEvent,
  type UpdateCalendyPrefs,
} from '@sampledge/contracts';
import type { PendingAction } from '@sampledge/offline';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine } from './engine';

/**
 * My Calendar on the web (docs/my-calendy.md). The whole calendar is kept in this account's
 * IndexedDB, so it opens at once and offline; every change goes through the engine's durable
 * queue and shows immediately (`overlayCalendy`), then the server's copy replaces it. Other
 * devices follow through `calendy:changed`.
 */
const CACHE = 'calendy';
const KEY = 'calendy|';
export const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export function useCalendy() {
  const { db, engine, state } = useEngine();
  const { getAccessToken, session } = useAuth();
  const [error, setError] = React.useState<string | null>(null);
  /** A change the server refused: the calendar goes back to what is saved. */
  const [refused, setRefused] = React.useState<string | null>(null);
  const me = session!.user.userId;
  const name = session!.user.displayName;

  const row = useLiveQuery(() => db.meta.get(CACHE), [db]);
  const pending = useLiveQuery(
    () => db.actions.where('key').startsWith(KEY).sortBy('createdAt'),
    [db],
  );
  // Sent, but not in the server's copy we hold yet: still drawn, so nothing jumps back for a
  // moment between the two.
  const queue = React.useRef(new Map<string, PendingAction>());
  React.useEffect(() => {
    for (const a of pending ?? []) queue.current.set(a.key, a);
  }, [pending]);
  const [sent, setSent] = React.useState<PendingAction[]>([]);
  const sentRef = React.useRef(sent);
  sentRef.current = sent;
  const reload = React.useCallback(async () => {
    const before = sentRef.current;
    try {
      const v = await apiRequest<CalendyState>(
        'GET',
        `/v1/calendy?tz=${encodeURIComponent(DEVICE_ZONE)}`,
        { token: await getAccessToken() },
      );
      await db.meta.put({ key: CACHE, value: v });
      setSent((l) => l.filter((a) => !before.includes(a)));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [db, getAccessToken]);
  React.useEffect(() => {
    if (state.online) void reload();
  }, [state.online, reload]);
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (e.type === 'action' && e.key.startsWith(KEY)) {
          const a = queue.current.get(e.key);
          queue.current.delete(e.key);
          if (e.ok && a) sentRef.current = [...sentRef.current, a];
          setSent(sentRef.current);
          // No connection keeps it for later; a refusal can't ever be saved.
          if (!e.ok && !(e.error && isRetryable(e.error.code))) {
            setRefused(e.error?.message ?? 'That change could not be saved.');
            void db.actions.delete(e.key);
          }
          void reload();
        } else if (
          e.type === 'reconnected' ||
          (e.type === 'calendy' && (e.scope === 'events' || e.scope === 'prefs'))
        )
          void reload();
      }),
    [db, engine, reload],
  );

  const saved = row?.value as CalendyState | undefined;
  const data = React.useMemo(
    () =>
      overlayCalendy(
        saved ?? { events: [], prefs: defaultCalendyPrefs(DEVICE_ZONE) },
        [...sent, ...(pending ?? []).filter((a) => !sent.some((x) => x.key === a.key))],
        { userId: me, name },
      ),
    [saved, pending, sent, me, name],
  );

  const actions = React.useMemo(() => {
    const act = (
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      label: string,
      body?: unknown,
    ) => engine.queueAction({ key: `${KEY}${uuidv7()}`, method, path, body, label });
    const at = (id: string) => `/v1/calendy/events/${id}`;
    return {
      create: (e: CreateCalendyEvent) =>
        act('POST', '/v1/calendy/events', `Add “${e.title}” to My Calendar`, e),
      update: (id: string, patch: UpdateCalendyEvent) =>
        act('PATCH', at(id), 'Change an event in My Calendar', patch),
      remove: (e: CalendyEvent) =>
        act('DELETE', at(e.eventId), `Delete “${e.title}” from My Calendar`),
      skip: (e: CalendyEvent, date: string) =>
        act('POST', `${at(e.eventId)}/skip`, `Remove one day of “${e.title}”`, { date }),
      rsvp: (e: CalendyEvent, response: 'accepted' | 'maybe' | 'declined') =>
        act('PUT', `${at(e.eventId)}/rsvp`, `Answer “${e.title}”`, { response }),
      prefs: (patch: UpdateCalendyPrefs) =>
        act('PUT', '/v1/calendy/prefs', 'Change My Calendar settings', patch),
    };
  }, [engine]);

  return {
    ...data,
    loading: !saved && !error,
    error: saved ? null : error,
    refused,
    clearRefused: () => setRefused(null),
    online: state.online,
    me,
    actions,
    reload,
  };
}
export type Calendy = ReturnType<typeof useCalendy>;

/** The time now, once a minute (or every second for the clock). */
export function useNow(everyMs = 60_000): Date {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const arm = () => {
      t = setTimeout(
        () => {
          setNow(new Date());
          arm();
        },
        everyMs - (Date.now() % everyMs) + 5,
      );
    };
    arm();
    return () => clearTimeout(t);
  }, [everyMs]);
  return now;
}

/** A YYYY-MM-DD said in the reader's language. */
export const dayText = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { ...o, timeZone: 'UTC' });
/** "09:30" as this device writes times (9:30 AM). */
export const clockText = (hm: string) =>
  new Date(`2000-01-01T${hm}:00`).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
