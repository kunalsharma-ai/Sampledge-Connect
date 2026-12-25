import {
  addDaysYmd,
  calendyInstant,
  overlayWorld,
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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActionInput } from '../db/work';
import { useApp, useWorkspace } from './AppProvider';
import { calendarFormat } from './useCalendy';

/**
 * Shared events on the phone (docs/global-calendar.md), as in the web app's lib/world.ts: my
 * answers are queued and show at once, also offline; publishing, comments and invitations reach
 * other people, so they need a connection and say so.
 */
const W = '/v1/calendy/world';
type Act = Extract<ActionInput, { kind: 'calendy.act' }>;
/** Everybody hears about a public event at once: spread the reloads over a few seconds. */
const spread = () => 300 + Math.random() * 2500;

export function useOnline() {
  return useApp().engineState?.connectivity !== 'offline';
}

/** Runs `fn` when shared events change, once for a burst of changes. */
function useWorldChange(on: boolean, fn: () => void) {
  const { engine } = useWorkspace();
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = engine.events.on('calendyWorld', () => {
      clearTimeout(timer);
      timer = setTimeout(() => latest.current(), spread());
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [engine, on]);
}

function usePending(): Act[] {
  const { engine } = useWorkspace();
  const [list, setList] = useState<Act[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => void engine.calendyPending().then((p) => live && setList(p));
    read();
    const offs = [engine.events.on('calendy', read), engine.events.on('calendyWorld', read)];
    return () => {
      live = false;
      offs.forEach((o) => o());
    };
  }, [engine]);
  return list;
}

export function useWorldActions() {
  const { engine } = useWorkspace();
  return useMemo(() => {
    const now = async <T>(method: Act['method'], path: string, body?: unknown) => {
      const r = await engine.calendyNow<T>(method, `${W}${path}`, body);
      engine.events.emit('calendyWorld', null);
      return r;
    };
    return {
      mine: (e: Pick<WorldEvent, 'eventId' | 'title'>, body: WorldMineInput) =>
        engine.calendyAct({
          method: 'PUT',
          path: `${W}/events/${e.eventId}/me`,
          label: `Answer “${e.title}”`,
          body,
        }),
      create: (e: CreateWorldEvent) => now<WorldEvent>('POST', '/events', e),
      update: (id: string, patch: UpdateWorldEvent) =>
        now<WorldEvent>('PATCH', `/events/${id}`, patch),
      cancel: (id: string, reason: string) =>
        now<WorldEvent>('POST', `/events/${id}/cancel`, { reason }),
      remove: (id: string) => now<void>('DELETE', `/events/${id}`),
      invite: (id: string, userIds: string[]) =>
        now<{ invited: number }>('POST', `/events/${id}/invite`, { userIds }),
      report: (id: string, reason: string) => now<void>('POST', `/events/${id}/report`, { reason }),
      follow: (organizerId: string, on: boolean) =>
        now<void>(on ? 'PUT' : 'DELETE', `/follows/${organizerId}`),
      image: (image: string) => now<{ url: string }>('POST', '/images', { image }),
      comment: (id: string, commentId: string, text: string) =>
        now<WorldComment>('POST', `/events/${id}/comments`, { commentId, text }),
      uncomment: (id: string, commentId: string) =>
        now<void>('DELETE', `/events/${id}/comments/${commentId}`),
    };
  }, [engine]);
}
export type WorldActions = ReturnType<typeof useWorldActions>;

/** Data from the server, read again when shared events change; `null` = not needed now. */
export function useWorldQuery<T>(path: string | null) {
  const { engine } = useWorkspace();
  const online = useOnline();
  const [r, setR] = useState<{ path: string; data?: T; error?: string } | null>(null);
  const load = useCallback(async () => {
    if (!path) return;
    try {
      const data = await engine.calendyNow<T>('GET', `${W}${path}`);
      setR({ path, data });
    } catch (e) {
      setR((old) => (old?.path === path && old.data ? old : { path, error: (e as Error).message }));
    }
  }, [engine, path]);
  useEffect(() => {
    if (online) void load();
  }, [load, online]);
  useWorldChange(!!path, () => void load());
  const same = r?.path === path;
  return {
    data: same ? r?.data : undefined,
    /** Kept while a new filter loads, so the page doesn't blink. */
    last: r?.data,
    error: same ? r?.error : undefined,
    loading: online && !!path && !(same && (r?.data || r?.error)),
    online,
    reload: load,
  };
}

/** The shared events of a stretch of the calendar; what was last seen is kept for offline. */
export function useWorldFeed(on: boolean, from: string, to: string): WorldEvent[] {
  const { engine } = useWorkspace();
  const online = useOnline();
  const pending = usePending();
  const [events, setEvents] = useState<WorldEvent[]>([]);
  const wanted = useRef('');
  const { zone } = calendarFormat;
  const path = `${W}/feed?from=${encodeURIComponent(calendyInstant(from, null, zone).toISOString())}&to=${encodeURIComponent(calendyInstant(addDaysYmd(to, 1), null, zone).toISOString())}`;
  wanted.current = path;
  const load = useCallback(async () => {
    const v = await engine.worldFeed<WorldEvent[]>(path);
    // Another month was opened meanwhile: its own answer is on the way.
    if (v && wanted.current === path) setEvents(v);
  }, [engine, path]);
  useEffect(() => {
    if (on)
      void engine.worldFeed<WorldEvent[]>().then((v) => v && setEvents((o) => (o.length ? o : v)));
  }, [engine, on]);
  useEffect(() => {
    if (on && online) void load();
  }, [on, online, load]);
  useWorldChange(on, () => void load());
  return useMemo(() => (on ? overlayWorld(events, pending) : []), [on, events, pending]);
}

/** One event, live, with my own changes already in it. */
export function useWorldEvent(id: string | null) {
  const q = useWorldQuery<WorldEvent>(id ? `/events/${id}` : null);
  const pending = usePending();
  const base = q.data;
  const event = useMemo(
    () => (base ? overlayWorld([base], pending)[0] : undefined),
    [base, pending],
  );
  return { event, error: q.error, loading: q.loading, online: q.online, reload: q.reload };
}

export const useWorldOptions = () => useWorldQuery<WorldOptions>('/options');
export const useWorldHome = () => useWorldQuery<WorldHome>('/home');
export const useHolidays = (countries: string[], from: string, to: string) =>
  useWorldQuery<WorldHolidays>(
    countries.length ? `/holidays?country=${countries.join(',')}&from=${from}&to=${to}` : null,
  );

/** A list with "Show more": pages are added, a change starts it over. */
export function useWorldList<T extends WorldEvent | WorldComment | WorldParticipant>(
  path: string | null,
) {
  const { engine } = useWorkspace();
  const first = useWorldQuery<WorldPage<T>>(path);
  const [more, setMore] = useState<{ of: WorldPage<T>; items: T[]; next: string | null }>();
  const [busy, setBusy] = useState(false);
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
        const p = await engine.calendyNow<WorldPage<T>>(
          'GET',
          `${W}${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(next)}`,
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
