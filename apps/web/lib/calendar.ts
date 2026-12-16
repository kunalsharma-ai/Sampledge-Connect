'use client';
import * as React from 'react';
import {
  CALENDAR_STATUS_LABELS,
  DEFAULT_CALENDAR_PREFS,
  calendarCategories,
  calendarStatus,
  type BookingFileInfo,
  type CalendarAdminOverview,
  type CalendarApiKeyIssued,
  type CalendarBlock,
  type CalendarDisplayStatus,
  type CalendarFeed,
  type CalendarFieldsInput,
  type CalendarHistoryItem,
  type CalendarPrefs,
  type CalendarPrefsInput,
  type CalendarStats,
  type CalendarSyncSummary,
  type MySampforceSync,
  type SampforceSyncNowResult,
  type ConnectCalendarRequest,
  type ConnectedCalendar,
  type CreateCalendarBlockRequest,
  type Meeting,
} from '@sampledge/contracts';
import { API_URL } from './config';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

export { CALENDAR_STATUS_LABELS, calendarCategories, calendarStatus };

export type CalendarView = 'day' | 'week' | 'month' | 'year' | 'agenda' | 'upcoming';

/** Colour and tone of each status (calendar chips, filters, legend). */
export const STATUS_STYLE: Record<
  CalendarDisplayStatus,
  { dot: string; ring: string; text: string }
> = {
  confirmed: {
    dot: 'bg-emerald-500',
    ring: 'ring-emerald-500/40',
    text: 'text-emerald-600 dark:text-emerald-400',
  },
  pending: {
    dot: 'bg-amber-400',
    ring: 'ring-amber-400/50',
    text: 'text-amber-600 dark:text-amber-300',
  },
  completed: { dot: 'bg-sky-500', ring: 'ring-sky-500/40', text: 'text-sky-600 dark:text-sky-400' },
  cancelled: {
    dot: 'bg-rose-500',
    ring: 'ring-rose-500/40',
    text: 'text-rose-600 dark:text-rose-400',
  },
  rescheduled: {
    dot: 'bg-orange-500',
    ring: 'ring-orange-500/40',
    text: 'text-orange-600 dark:text-orange-400',
  },
  missed: {
    dot: 'bg-slate-400',
    ring: 'ring-slate-400/50',
    text: 'text-slate-500 dark:text-slate-400',
  },
};

export function useCalendarApi() {
  const { getAccessToken } = useAuth();
  return React.useMemo(() => {
    const req = async <T>(method: string, path: string, body?: unknown) =>
      apiRequest<T>(method, path, { token: await getAccessToken(), body });
    const range = (from: Date, to: Date) =>
      `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
    return {
      feed: (from: Date, to: Date, extra: Record<string, string | undefined> = {}) => {
        const q = Object.entries(extra)
          .filter(([, v]) => v)
          .map(([k, v]) => `&${k}=${encodeURIComponent(v!)}`)
          .join('');
        return req<CalendarFeed>('GET', `/v1/schedule/feed?${range(from, to)}${q}`);
      },
      stats: (from: Date, to: Date) =>
        req<CalendarStats>('GET', `/v1/schedule/stats?${range(from, to)}`),
      prefs: () => req<CalendarPrefs>('GET', '/v1/schedule/prefs'),
      setPrefs: (p: CalendarPrefsInput) => req<CalendarPrefs>('PUT', '/v1/schedule/prefs', p),
      updateEvent: (id: string, body: CalendarFieldsInput) =>
        req<Meeting>('PATCH', `/v1/schedule/events/${id}`, body),
      history: (email: string, except?: string) =>
        req<CalendarHistoryItem[]>(
          'GET',
          `/v1/schedule/history?email=${encodeURIComponent(email)}${except ? `&except=${except}` : ''}`,
        ),
      createBlock: (b: CreateCalendarBlockRequest) =>
        req<CalendarBlock>('POST', '/v1/schedule/blocks', b),
      deleteBlock: (id: string) => req<{ deleted: true }>('DELETE', `/v1/schedule/blocks/${id}`),
      sync: () => req<CalendarSyncSummary>('GET', '/v1/schedule/sync'),
      /** My own SampForce sync (Calendar header). */
      mySampforce: () => req<MySampforceSync>('GET', '/v1/schedule/sampforce'),
      setMySampforce: (enabled: boolean) =>
        req<MySampforceSync>('PATCH', '/v1/schedule/sampforce', { enabled }),
      syncNow: () => req<SampforceSyncNowResult>('POST', '/v1/schedule/sampforce/sync'),
      /** Outside calendars read by their private iCal address. */
      calendars: () => req<ConnectedCalendar[]>('GET', '/v1/schedule/calendars'),
      connectCalendar: (b: ConnectCalendarRequest) =>
        req<ConnectedCalendar>('POST', '/v1/schedule/calendars', b),
      refreshCalendar: (id: string) =>
        req<ConnectedCalendar>('POST', `/v1/schedule/calendars/${id}/refresh`),
      removeCalendar: (id: string) =>
        req<{ deleted: true }>('DELETE', `/v1/schedule/calendars/${id}`),
      /** Documents a client attached when booking. */
      files: (meetingId: string) =>
        req<BookingFileInfo[]>('GET', `/v1/schedule/events/${meetingId}/files`),
      downloadFile: async (f: BookingFileInfo) => {
        const res = await fetch(`${API_URL}${f.url}`, {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) throw new Error(`Download failed (${res.status})`);
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a');
        a.href = url;
        a.download = f.fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      },
      retrySync: (id: string) => req<{ queued: number }>('POST', `/v1/schedule/sync/retry/${id}`),
      /** Downloads the ICS or CSV export (with the session token). */
      download: async (kind: 'ics' | 'csv', from: Date, to: Date) => {
        const res = await fetch(`${API_URL}/v1/schedule/export.${kind}?${range(from, to)}`, {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) throw new Error(`Export failed (${res.status})`);
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sampconnect-calendar.${kind}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      },
      admin: {
        overview: () => req<CalendarAdminOverview>('GET', '/v1/admin/calendar'),
        issueKey: (name: string) =>
          req<CalendarApiKeyIssued>('POST', '/v1/admin/calendar/keys', { name }),
        revokeKey: (id: string) =>
          req<{ revoked: true }>('DELETE', `/v1/admin/calendar/keys/${id}`),
        retry: () => req<{ queued: number }>('POST', '/v1/admin/calendar/retry'),
        ping: () => req<{ ok: boolean; message: string }>('POST', '/v1/admin/calendar/ping'),
      },
    };
  }, [getAccessToken]);
}

/** My calendar preferences, kept in sync across devices (calendar:changed prefs). */
export function useCalendarPrefs() {
  const api = useCalendarApi();
  const { state } = useEngine();
  const [prefs, setPrefs] = React.useState<CalendarPrefs>(DEFAULT_CALENDAR_PREFS);
  const load = React.useCallback(() => {
    void api.prefs().then(setPrefs, () => undefined);
  }, [api]);
  React.useEffect(() => {
    if (state.connectivity === 'online') load();
  }, [state.connectivity, load]);
  useEngineChange(['calendar'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'calendar' && e.area === 'prefs')) load();
  });
  return { prefs, setPrefs, reload: load };
}

/**
 * The calendar for [from, to): meetings, blocks and holidays. Live: meeting:upsert patches it
 * in place, calendar:changed (blocks/sync) and reconnects refetch.
 */
export function useCalendarFeed(
  from: Date,
  to: Date,
  filters: { q?: string; category?: string; status?: string; source?: string },
) {
  const api = useCalendarApi();
  const { engine, state } = useEngine();
  const online = state.connectivity === 'online';
  const [feed, setFeed] = React.useState<CalendarFeed | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const fromIso = from.toISOString();
  const toIso = to.toISOString();
  const key = JSON.stringify(filters);
  const refresh = React.useCallback(async () => {
    try {
      const f = await api.feed(new Date(fromIso), new Date(toIso), JSON.parse(key));
      setFeed(f);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, fromIso, toIso, key]);

  React.useEffect(() => {
    if (!online) return;
    const t = setTimeout(() => void refresh(), 120);
    return () => clearTimeout(t);
  }, [online, refresh]);

  useEngineChange(['calendar', 'meetings'], () => void refresh());
  React.useEffect(
    () =>
      engine.onMeeting((e) => {
        if (e.type !== 'upsert') return;
        const m = e.meeting;
        setFeed((f) => {
          if (!f) return f;
          const rest = f.events.filter((x) => x.meetingId !== m.meetingId);
          const inRange = m.startsAt < toIso && m.endsAt > fromIso;
          const had = rest.length !== f.events.length;
          // Keep the organizer's room link (the broadcast copy doesn't carry it).
          const prev = f.events.find((x) => x.meetingId === m.meetingId);
          const merged =
            prev?.calendar?.joinUrl && m.calendar && !m.calendar.joinUrl
              ? { ...m, calendar: { ...m.calendar, joinUrl: prev.calendar.joinUrl } }
              : m;
          if (!inRange && !had) return f;
          return {
            ...f,
            events: inRange
              ? [...rest, merged].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
              : rest,
          };
        });
      }),
    [engine, fromIso, toIso],
  );

  const upsertLocal = React.useCallback(
    (m: Meeting) =>
      setFeed((f) =>
        f
          ? {
              ...f,
              events: [...f.events.filter((x) => x.meetingId !== m.meetingId), m].sort((a, b) =>
                a.startsAt.localeCompare(b.startsAt),
              ),
            }
          : f,
      ),
    [],
  );
  return { feed, error, refresh, online, upsertLocal };
}

export function useCalendarStats(from: Date, to: Date) {
  const api = useCalendarApi();
  const { state } = useEngine();
  const [stats, setStats] = React.useState<CalendarStats | null>(null);
  const fromIso = from.toISOString();
  const toIso = to.toISOString();
  const load = React.useCallback(() => {
    void api.stats(new Date(fromIso), new Date(toIso)).then(setStats, () => undefined);
  }, [api, fromIso, toIso]);
  React.useEffect(() => {
    if (state.connectivity === 'online') load();
  }, [state.connectivity, load]);
  const { engine } = useEngine();
  React.useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const off = engine.onMeeting(() => {
      if (t) clearTimeout(t);
      t = setTimeout(load, 800);
    });
    return () => {
      off();
      if (t) clearTimeout(t);
    };
  }, [engine, load]);
  useEngineChange(['calendar', 'meetings'], () => load());
  return stats;
}

// ---------- date helpers (local time) ----------

export const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
export const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export const addMonths = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(1);
  x.setMonth(x.getMonth() + n);
  return x;
};
export function startOfWeek(d: Date) {
  const x = startOfDay(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
export const startOfMonth = (d: Date) => {
  const x = startOfDay(d);
  x.setDate(1);
  return x;
};
export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();
export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The range a view shows around `anchor`. */
export function viewRange(view: CalendarView, anchor: Date): { from: Date; to: Date } {
  switch (view) {
    case 'day':
      return { from: startOfDay(anchor), to: addDays(startOfDay(anchor), 1) };
    case 'week':
      return { from: startOfWeek(anchor), to: addDays(startOfWeek(anchor), 7) };
    case 'month': {
      const first = startOfWeek(startOfMonth(anchor));
      return { from: first, to: addDays(first, 42) };
    }
    case 'year': {
      const y = new Date(anchor.getFullYear(), 0, 1);
      return { from: y, to: new Date(anchor.getFullYear() + 1, 0, 1) };
    }
    case 'agenda':
      return { from: startOfDay(anchor), to: addDays(startOfDay(anchor), 31) };
    case 'upcoming': {
      const now = new Date();
      return { from: new Date(now.getTime() - 60 * 60_000), to: addDays(now, 60) };
    }
  }
}

export function stepView(view: CalendarView, anchor: Date, dir: 1 | -1): Date {
  switch (view) {
    case 'day':
      return addDays(anchor, dir);
    case 'week':
      return addDays(anchor, 7 * dir);
    case 'month':
      return addMonths(anchor, dir);
    case 'year':
      return new Date(anchor.getFullYear() + dir, anchor.getMonth(), 1);
    case 'agenda':
      return addDays(anchor, 31 * dir);
    case 'upcoming':
      return anchor;
  }
}
