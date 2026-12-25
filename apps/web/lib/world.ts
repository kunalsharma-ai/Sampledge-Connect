'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  calendyInstant,
  isRetryable,
  overlayWorld,
  uuidv7,
  worldEventPath,
  type CreateWorldEvent,
  type UpdateWorldEvent,
  type WorldComment,
  type WorldEvent,
  type WorldHolidays,
  type WorldHome,
  type WorldMineInput,
  type WorldOptions,
  type WorldPage,
  type WorldParticipant,
} from '@sampledge/contracts';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { calendarFormat } from './calendy';
import { useEngine, useEngineChange } from './engine';

/**
 * Shared events on the web (docs/global-calendar.md). What a person does with an event (answer,
 * save, react, remind) goes through the durable queue like the rest of My Calendar, so it works
 * offline and shows at once. Publishing, comments and invitations reach other people, so they
 * need a connection and say so.
 */
const W = '/v1/calendy/world';
const CACHE = 'calendy-world';
/** Same family as My Calendar's other changes, so one list shows everything waiting. */
const KEY = 'calendy-world|';

/** Everybody hears about a public event at once: spread the reloads over a few seconds. */
const spread = () => 300 + Math.random() * 2500;

export function useWorldRequest() {
  const { getAccessToken } = useAuth();
  return React.useCallback(
    async <T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) =>
      apiRequest<T>(method, path.startsWith('/v1') ? path : `${W}${path}`, {
        token: await getAccessToken(),
        ...(body === undefined ? {} : { body }),
      }),
    [getAccessToken],
  );
}

/** My answers and the like that are still on their way. */
export function useWorldPending() {
  const { db } = useEngine();
  return useLiveQuery(() => db.actions.where('key').startsWith(KEY).sortBy('createdAt'), [db]);
}

export function useWorldActions(onRefused?: (message: string) => void) {
  const { db, engine } = useEngine();
  const request = useWorldRequest();
  const refused = React.useRef(onRefused);
  refused.current = onRefused;
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (e.type !== 'action' || !e.key.startsWith(KEY) || e.ok) return;
        if (!e.error || isRetryable(e.error.code) || !refused.current) return;
        refused.current(e.error.message);
        void db.actions.delete(e.key);
      }),
    [db, engine],
  );
  return React.useMemo(
    () => ({
      mine: (e: Pick<WorldEvent, 'eventId' | 'title'>, body: WorldMineInput) =>
        engine.queueAction({
          key: `${KEY}${uuidv7()}`,
          method: 'PUT',
          path: `${W}/events/${e.eventId}/me`,
          body,
          label: `Answer “${e.title}”`,
        }),
      create: (e: CreateWorldEvent) => request<WorldEvent>('POST', '/events', e),
      update: (id: string, patch: UpdateWorldEvent) =>
        request<WorldEvent>('PATCH', `/events/${id}`, patch),
      cancel: (id: string, reason: string) =>
        request<WorldEvent>('POST', `/events/${id}/cancel`, { reason }),
      remove: (id: string) => request<void>('DELETE', `/events/${id}`),
      invite: (id: string, userIds: string[]) =>
        request<{ invited: number }>('POST', `/events/${id}/invite`, { userIds }),
      report: (id: string, reason: string) =>
        request<void>('POST', `/events/${id}/report`, { reason }),
      follow: (organizerId: string, on: boolean) =>
        request<void>(on ? 'PUT' : 'DELETE', `/follows/${organizerId}`),
      image: (image: string) => request<{ url: string }>('POST', '/images', { image }),
    }),
    [engine, request],
  );
}
export type WorldActions = ReturnType<typeof useWorldActions>;

/** Data from the server that reloads when shared events change; `null` path = not needed. */
export function useWorldQuery<T>(path: string | null) {
  const request = useWorldRequest();
  const { state } = useEngine();
  const [r, setR] = React.useState<{ path: string; data?: T; error?: string } | null>(null);
  const load = React.useCallback(async () => {
    if (!path) return;
    try {
      const data = await request<T>('GET', path);
      setR({ path, data });
    } catch (e) {
      setR((old) => (old?.path === path && old.data ? old : { path, error: (e as Error).message }));
    }
  }, [path, request]);
  React.useEffect(() => {
    if (state.online) void load();
  }, [load, state.online]);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  useEngineChange(['calendy'], (e) => {
    if (!path || (e.type === 'calendy' && e.scope !== 'world')) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), spread());
  });
  const same = r?.path === path;
  return {
    data: same ? r?.data : undefined,
    error: same ? r?.error : undefined,
    /** Kept while a new filter loads, so the page doesn't blink. */
    last: r?.data,
    loading: !!path && (!same || (!r?.data && !r?.error)),
    online: state.online,
    reload: load,
  };
}

/** The shared events of a stretch of the calendar; what was last seen is kept for offline. */
export function useWorldFeed(on: boolean, from: string, to: string): WorldEvent[] {
  const { db, state } = useEngine();
  const request = useWorldRequest();
  const pending = useWorldPending();
  const row = useLiveQuery(() => db.meta.get(CACHE), [db]);
  const wanted = React.useRef('');
  const load = React.useCallback(async () => {
    const at = (d: string, end = false) =>
      encodeURIComponent(
        new Date(
          calendyInstant(d, null, calendarFormat.zone).getTime() + (end ? 86_400_000 : 0),
        ).toISOString(),
      );
    const key = `${from}|${to}`;
    wanted.current = key;
    try {
      const events = await request<WorldEvent[]>(
        'GET',
        `/feed?from=${at(from)}&to=${at(to, true)}`,
      );
      if (wanted.current === key) await db.meta.put({ key: CACHE, value: events });
    } catch {
      /* offline or switched off: what was there stays */
    }
  }, [db, request, from, to]);
  React.useEffect(() => {
    if (on && state.online) void load();
  }, [on, state.online, load]);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  useEngineChange(['calendy', 'action'], (e) => {
    if (!on) return;
    const mine = e.type === 'action' && e.key.startsWith(KEY);
    if (!mine && e.type !== 'reconnected' && !(e.type === 'calendy' && e.scope === 'world')) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), mine ? 0 : spread());
  });
  return React.useMemo(
    () => (on ? overlayWorld((row?.value as WorldEvent[] | undefined) ?? [], pending ?? []) : []),
    [on, row, pending],
  );
}

/** One event, live: what the list already knows first, then the server's answer. */
export function useWorldEvent(id: string | null, known?: WorldEvent) {
  const q = useWorldQuery<WorldEvent>(id ? `/events/${id}` : null);
  const pending = useWorldPending();
  const base = q.data ?? (known?.eventId === id ? known : undefined);
  const { reload } = q;
  useEngineChange(['action'], (e) => {
    if (id && e.type === 'action' && e.key.startsWith(KEY)) void reload();
  });
  return {
    event: React.useMemo(
      () => (base ? overlayWorld([base], pending ?? [])[0] : undefined),
      [base, pending],
    ),
    error: q.error,
    reload,
  };
}

export const useWorldOptions = (on: boolean) => useWorldQuery<WorldOptions>(on ? '/options' : null);
export const useWorldHome = (on: boolean) => useWorldQuery<WorldHome>(on ? '/home' : null);
export const useHolidays = (countries: string[], from: string, to: string) =>
  useWorldQuery<WorldHolidays>(
    countries.length ? `/holidays?country=${countries.join(',')}&from=${from}&to=${to}` : null,
  );

/** A list with "Show more": pages are added, a change starts it over. */
export function useWorldList<T extends WorldEvent | WorldComment | WorldParticipant>(
  path: string | null,
) {
  const first = useWorldQuery<WorldPage<T>>(path);
  const request = useWorldRequest();
  const [more, setMore] = React.useState<{ of: WorldPage<T>; items: T[]; next: string | null }>();
  const [busy, setBusy] = React.useState(false);
  const base = first.data ?? (first.loading ? first.last : undefined);
  const mine = more && more.of === base ? more : null;
  const next = mine ? mine.next : (base?.next ?? null);
  return {
    items: base ? [...base.items, ...(mine?.items ?? [])] : undefined,
    next,
    busy: busy || first.loading,
    error: first.error,
    online: first.online,
    reload: first.reload,
    more: async () => {
      if (!base || !next || busy || !path) return;
      setBusy(true);
      try {
        const p = await request<WorldPage<T>>(
          'GET',
          `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}`,
        );
        setMore({ of: base, items: [...(mine?.items ?? []), ...p.items], next: p.next });
      } catch {
        /* the button stays */
      } finally {
        setBusy(false);
      }
    },
  };
}

export const eventLink = (id: string) => `${window.location.origin}${worldEventPath(id)}`;
