'use client';
import * as React from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  isRetryable,
  journeyOverview,
  overlayJourney,
  readJourneyPrefs,
  uuidv7,
  type CreateGoal,
  type CreateHabit,
  type DayPlan,
  type GoalTick,
  type HabitMark,
  type JournalFields,
  type JourneyFile,
  type JourneyState,
  type LogHabit,
  type UpdateGoal,
  type UpdateHabit,
  type UpdateJourneyPrefs,
} from '@sampledge/contracts';
import type { PendingAction } from '@sampledge/offline';
import { apiRequest } from './api';
import { DEVICE_ZONE, saveBlob } from './calendy';
import { toApiUrl } from './config';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';

/**
 * My Journey on the web (docs/my-journey.md → Offline). The state is kept in this account's
 * IndexedDB and every change goes through the engine's durable queue, drawn at once by the same
 * rules the server uses (`overlayJourney`), until the server's own copy replaces it.
 */
const CACHE = 'journey';
const KEY = 'journey|';
/** Reads about to start: MySpace draws the card in several columns, one read serves them all. */
const starting = new WeakMap<object, Promise<void>>();
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export function useJourney(on = true) {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const [error, setError] = React.useState<string | null>(null);
  const [refused, setRefused] = React.useState<string | null>(null);

  const row = useLiveQuery(() => db.meta.get(CACHE), [db]);
  const pending = useLiveQuery(
    () => db.actions.where('key').startsWith(KEY).sortBy('createdAt'),
    [db],
  );
  // Sent but not in the server's copy we hold yet: still drawn, so nothing jumps back.
  const queue = React.useRef(new Map<string, PendingAction>());
  React.useEffect(() => {
    for (const a of pending ?? []) queue.current.set(a.key, a);
  }, [pending]);
  const [sent, setSent] = React.useState<PendingAction[]>([]);
  const sentRef = React.useRef(sent);
  sentRef.current = sent;

  const request = React.useCallback(
    async <T>(method: Method, path: string, body?: unknown) =>
      apiRequest<T>(method, `/v1/journey${path}`, { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  const reload = React.useCallback(async () => {
    const before = sentRef.current;
    try {
      let next = starting.get(db);
      if (!next) {
        next = (async () => {
          await new Promise((r) => setTimeout(r, 20));
          starting.delete(db);
          const v = await request<JourneyState>('GET', `?tz=${encodeURIComponent(DEVICE_ZONE)}`);
          await db.meta.put({ key: CACHE, value: v });
        })();
        starting.set(db, next);
      }
      await next;
      setSent((l) => l.filter((a) => !before.includes(a)));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [db, request]);
  React.useEffect(() => {
    if (on && state.online) void reload();
  }, [on, state.online, reload]);
  // A new day begins while the page is open.
  React.useEffect(() => {
    if (!on) return;
    let day = new Date().toDateString();
    const t = setInterval(() => {
      const now = new Date().toDateString();
      if (now !== day) void reload();
      day = now;
    }, 60_000);
    return () => clearInterval(t);
  }, [on, reload]);
  React.useEffect(
    () =>
      engine.onChange((e) => {
        if (e.type === 'action' && e.key.startsWith(KEY)) {
          const a = queue.current.get(e.key);
          queue.current.delete(e.key);
          if (e.ok && a) sentRef.current = [...sentRef.current, a];
          setSent(sentRef.current);
          if (!e.ok && !(e.error && isRetryable(e.error.code))) {
            setRefused(e.error?.message ?? 'That change could not be saved.');
            void db.actions.delete(e.key);
          }
          if (on) void reload();
        } else if (on && (e.type === 'reconnected' || (e.type === 'journey' && e.scope === 'me')))
          void reload();
      }),
    [db, engine, on, reload],
  );

  const held = row?.value as JourneyState | undefined;
  const data = React.useMemo(
    () =>
      held
        ? overlayJourney({ ...held, prefs: readJourneyPrefs(held.prefs) }, [
            ...sent,
            ...(pending ?? []).filter((a) => !sent.some((x) => x.key === a.key)),
          ])
        : null,
    [held, pending, sent],
  );
  const overview = React.useMemo(() => (data ? journeyOverview(data) : null), [data]);

  const actions = React.useMemo(() => {
    const act = (method: Exclude<Method, 'GET'>, path: string, label: string, body?: unknown) =>
      engine.queueAction({
        key: `${KEY}${uuidv7()}`,
        method,
        path: `/v1/journey/${path}`,
        body,
        label,
      });
    return {
      createHabit: (h: CreateHabit) => act('POST', 'habits', `Add the habit “${h.name}”`, h),
      updateHabit: (id: string, p: UpdateHabit) =>
        act('PATCH', `habits/${id}`, 'Change a habit', p),
      removeHabit: (id: string) => act('DELETE', `habits/${id}`, 'Delete a habit'),
      orderHabits: (ids: string[]) => act('PUT', 'habits/order', 'Reorder habits', { ids }),
      log: (id: string, date: string, l: LogHabit) =>
        act('PUT', `habits/${id}/days/${date}`, 'Record a habit', l),
      mark: (id: string, date: string, mark: HabitMark | null) =>
        act('PUT', `habits/${id}/marks/${date}`, 'Plan a rest day', { mark }),
      rest: (date: string, rest: boolean) =>
        act('PUT', `rest/${date}`, 'Plan a rest day', { rest }),
      move: (id: string, from: string, to: string) =>
        act('POST', `habits/${id}/move`, 'Move a habit day', { from, to }),
      snooze: (id: string, minutes: number) =>
        act('POST', `habits/${id}/snooze`, 'Snooze a reminder', { minutes }),
      createGoal: (g: CreateGoal) => act('POST', 'goals', `Add the goal “${g.title}”`, g),
      updateGoal: (id: string, p: UpdateGoal) => act('PATCH', `goals/${id}`, 'Change a goal', p),
      removeGoal: (id: string) => act('DELETE', `goals/${id}`, 'Delete a goal'),
      tick: (id: string, t: GoalTick) => act('POST', `goals/${id}/tick`, 'Update a goal', t),
      note: (id: string, text: string, milestoneId: string | null = null) =>
        act('POST', `goals/${id}/notes`, 'Add a note', { noteId: uuidv7(), text, milestoneId }),
      plan: (date: string, plan: DayPlan) => act('PUT', `plans/${date}`, 'Save a day plan', plan),
      journal: (date: string, j: JournalFields) =>
        act('PUT', `journal/${date}`, 'Save a journal entry', j),
      future: (h: string, text: string, goalIds: string[]) =>
        act('PUT', `future/${h}`, 'Save Future Me', { text, goalIds }),
      prefs: (p: UpdateJourneyPrefs & { frame?: string | null }) =>
        act('PATCH', 'prefs', 'Change My Journey settings', p),
      seen: (ids: string[]) => act('POST', 'seen', 'Celebration seen', { ids }),
    };
  }, [engine]);

  return {
    s: data,
    view: overview,
    loading: !data && !error,
    error: data ? null : error,
    refused,
    clearRefused: () => setRefused(null),
    online: state.online,
    actions,
    reload,
    request,
  };
}
export type JourneyApi = ReturnType<typeof useJourney>;
/** The same once the state is there: what every section gets. */
export type Journey = JourneyApi & {
  s: JourneyState;
  view: NonNullable<JourneyApi['view']>;
};

/** One read from the server, again whenever My Journey changes. Null path = nothing to read. */
export function useJourneyData<T>(
  j: Pick<JourneyApi, 'request'>,
  path: string | null,
  scope: 'me' | 'social' | 'both' = 'me',
) {
  const { request } = j;
  const [data, setData] = React.useState<{ path: string; value: T } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const now = React.useRef(path);
  now.current = path;
  const load = React.useCallback(async () => {
    if (!path) return;
    try {
      const value = await request<T>('GET', path);
      if (now.current !== path) return;
      setData({ path, value });
      setError(null);
    } catch (e) {
      if (now.current === path) setError((e as Error).message);
    }
  }, [path, request]);
  React.useEffect(() => {
    setError(null);
    void load();
  }, [load]);
  useEngineChange(['journey', 'reconnected'], (e) => {
    if (e.type !== 'journey' || scope === 'both' || e.scope === scope) void load();
  });
  // The last answer stays while the next one loads, so charts don't blink.
  return {
    data: data?.value ?? null,
    fresh: data?.path === path,
    error,
    reload: load,
    set: (value: T) => path && setData({ path, value }),
  };
}

// ─── files ───────────────────────────────────────────────────────────────────

/** Large photos are made smaller first: quicker to open, and they fit the storage. */
async function shrink(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 700_000) return file;
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.86));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
}
export function useJourneyFiles() {
  const { getAccessToken } = useAuth();
  return React.useMemo(
    () => ({
      async upload(file: File): Promise<JourneyFile> {
        const body = await shrink(file);
        const res = await fetch(toApiUrl('/v1/journey/files'), {
          method: 'POST',
          headers: {
            authorization: `Bearer ${await getAccessToken()}`,
            'content-type': body.type || 'application/octet-stream',
            'x-file-name': encodeURIComponent(file.name),
          },
          body,
        });
        const out = (await res.json().catch(() => null)) as
          (JourneyFile & { error?: { message: string } }) | null;
        if (!res.ok || !out) throw new Error(out?.error?.message ?? 'The file could not be added');
        return out;
      },
      async save(path: string, name: string): Promise<void> {
        const res = await fetch(toApiUrl(`/v1/journey/${path}`), {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) {
          const e = (await res.json().catch(() => null)) as { error?: { message: string } } | null;
          throw new Error(e?.error?.message ?? 'The download did not work');
        }
        saveBlob(await res.blob(), name);
      },
    }),
    [getAccessToken],
  );
}
const pictures = new Map<string, Promise<string>>();
/** A picture that only its owner (or who it is shared with) may open, as a local address. */
export function useJourneyPicture(fileId: string | null): { src: string | null; failed: boolean } {
  const { getAccessToken } = useAuth();
  const [st, setSt] = React.useState<{ id: string; src: string | null } | null>(null);
  React.useEffect(() => {
    if (!fileId) return;
    let on = true;
    let p = pictures.get(fileId);
    if (!p) {
      p = (async () => {
        const res = await fetch(toApiUrl(`/v1/journey/files/${fileId}`), {
          headers: { authorization: `Bearer ${await getAccessToken()}` },
        });
        if (!res.ok) throw new Error('gone');
        return URL.createObjectURL(await res.blob());
      })();
      pictures.set(fileId, p);
      p.catch(() => pictures.delete(fileId));
    }
    p.then(
      (src) => on && setSt({ id: fileId, src }),
      () => on && setSt({ id: fileId, src: null }),
    );
    return () => {
      on = false;
    };
  }, [fileId, getAccessToken]);
  const mine = st?.id === fileId ? st : null;
  return { src: mine?.src ?? null, failed: !!mine && !mine.src };
}
