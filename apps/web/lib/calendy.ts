'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  calendyDate,
  defaultCalendyPrefs,
  readCalendyPrefs,
  isRetryable,
  overlayCalendy,
  uuidv7,
  type CalendyEvent,
  type CalendyFile,
  type CalendyPrefs,
  type CalendyState,
  type CreateCalendyEvent,
  type UpdateCalendyEvent,
  type UpdateCalendyPrefs,
} from '@sampledge/contracts';
import type { PendingAction } from '@sampledge/offline';
import { OPEN_CALENDAR_EVENT, apiRequest } from './api';
import { toApiUrl } from './config';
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

/**
 * How times and dates are written on this page: the person's own choices in My Calendar's
 * settings. One person is signed in per page, so `useCalendy` sets it before anything draws.
 */
export const calendarFormat = {
  zone: DEVICE_ZONE,
  hours: 'auto' as '12' | '24' | 'auto',
  dates: 'auto' as CalendyPrefs['look']['dates'],
};
const DEVICE_HOURS: '12' | '24' = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
}).resolvedOptions().hour12
  ? '12'
  : '24';
export const hoursShown = () =>
  calendarFormat.hours === 'auto' ? DEVICE_HOURS : calendarFormat.hours;
export const todayYmd = (now: Date) => calendyDate(now, calendarFormat.zone);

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

  const held = row?.value as CalendyState | undefined;
  // What this device kept may be older than the newest settings.
  const saved = React.useMemo(
    () => held && { ...held, prefs: readCalendyPrefs(held.prefs, DEVICE_ZONE) },
    [held],
  );
  const data = React.useMemo(
    () =>
      overlayCalendy(
        saved ?? { events: [], prefs: defaultCalendyPrefs(DEVICE_ZONE) },
        [...sent, ...(pending ?? []).filter((a) => !sent.some((x) => x.key === a.key))],
        { userId: me, name },
      ),
    [saved, pending, sent, me, name],
  );
  calendarFormat.zone = data.prefs.fixedZone ?? DEVICE_ZONE;
  calendarFormat.hours = data.prefs.clock.hours;
  calendarFormat.dates = data.prefs.look.dates;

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
      done: (e: CalendyEvent, date: string, done: boolean) =>
        act('PUT', `${at(e.eventId)}/done`, `Tick off “${e.title}”`, { date, done }),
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

/** A YYYY-MM-DD said in the reader's language, in the order they chose. */
export function dayText(date: string, o: Intl.DateTimeFormatOptions) {
  const { dates } = calendarFormat;
  const d = new Date(`${date}T00:00:00Z`);
  const whole = (o.day && o.month && o.year) || o.dateStyle;
  if (dates === 'ymd' && whole)
    return o.weekday || o.dateStyle === 'full'
      ? `${d.toLocaleDateString(undefined, { weekday: 'long', timeZone: 'UTC' })}, ${date}`
      : date;
  const locale = dates === 'dmy' ? 'en-GB' : dates === 'mdy' ? 'en-US' : undefined;
  return d.toLocaleDateString(locale, { ...o, timeZone: 'UTC' });
}
/** "09:30" as this person reads times (9:30 AM). */
export const clockText = (hm: string) =>
  new Date(`2000-01-01T${hm}:00`).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    ...(calendarFormat.hours === 'auto' ? {} : { hour12: calendarFormat.hours === '12' }),
  });
/** A moment's time of day in the calendar's zone. */
export const timeText = (at: Date) =>
  at.toLocaleTimeString(undefined, {
    timeZone: calendarFormat.zone,
    hour: 'numeric',
    minute: '2-digit',
    ...(calendarFormat.hours === 'auto' ? {} : { hour12: calendarFormat.hours === '12' }),
  });

/** Uploads a document for an event; it is attached when the event is saved. */
export async function uploadCalendarFile(file: File, token: string): Promise<CalendyFile> {
  const res = await fetch(toApiUrl('/v1/calendy/files'), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': file.type || 'application/octet-stream',
      'x-file-name': encodeURIComponent(file.name),
    },
    body: file,
  });
  const body = (await res.json().catch(() => null)) as
    (CalendyFile & { error?: { message: string } }) | null;
  if (!res.ok || !body) throw new Error(body?.error?.message ?? 'The file could not be uploaded');
  return body;
}
export async function openCalendarFile(f: CalendyFile, token: string): Promise<void> {
  const res = await fetch(toApiUrl(`/v1/calendy/files/${f.fileId}`), {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('This file is no longer available');
  saveBlob(await res.blob(), f.fileName);
}
export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Open an event in My Calendar from anywhere in the app (a chat, a link). */
export const openCalendarEvent = (eventId: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_CALENDAR_EVENT, { detail: eventId }));
