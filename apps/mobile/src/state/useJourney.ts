import {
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
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { ActionInput } from '../db/work';
import { openEventFile } from '../lib/calendarFiles';
import { downloadDocument } from '../lib/localFiles';
import { useApp, useWorkspace } from './AppProvider';
import { DEVICE_ZONE } from './useCalendy';

/**
 * My Journey on the phone (docs/my-journey.md → Offline): the copy kept on this phone at once,
 * with changes still waiting to be sent already in it (`overlayJourney`, the server's own rules),
 * then the server's copy.
 */
const PATH = `/v1/journey?tz=${encodeURIComponent(DEVICE_ZONE)}`;
type Act = Extract<ActionInput, { kind: 'journey.act' }>;
type Method = 'GET' | Act['method'];

export function useJourney(on = true) {
  const { engine } = useWorkspace();
  const { engineState } = useApp();
  const [saved, setSaved] = useState<JourneyState | undefined>();
  const [pending, setPending] = useState<Act[]>([]);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    if (!on) return;
    let live = true;
    let day = new Date().toDateString();
    // Both together, so a change never disappears between being sent and coming back.
    const read = async () => {
      const [v, p] = await Promise.all([
        engine.journeyCached<JourneyState>(PATH),
        engine.journeyPending(),
      ]);
      if (!live) return;
      if (v) setSaved({ ...v, prefs: readJourneyPrefs(v.prefs) });
      setPending(p);
    };
    const off = engine.events.on('journey', () => void read());
    void read()
      .then(() => engine.journeyLoad(PATH))
      .then(read)
      .then(() => live && setTried(true));
    // A new day begins while the screen is open.
    const t = setInterval(() => {
      const now = new Date().toDateString();
      if (now !== day) void engine.refreshJourney();
      day = now;
    }, 60_000);
    return () => {
      live = false;
      off();
      clearInterval(t);
    };
  }, [engine, on]);

  const data = useMemo(() => (saved ? overlayJourney(saved, pending) : null), [saved, pending]);
  const view = useMemo(() => (data ? journeyOverview(data) : null), [data]);
  const actions = useMemo(() => {
    const act = (method: Act['method'], path: string, label: string, body?: unknown) =>
      engine.journeyAct({ method, path: `/v1/journey/${path}`, label, body });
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
  const request = useCallback(
    <T>(method: Method, path: string, body?: unknown) =>
      engine.journeyNow<T>(method, `/v1/journey${path}`, body),
    [engine],
  );
  const reload = useCallback(() => engine.refreshJourney(), [engine]);
  return {
    s: data,
    view,
    /** Never opened before and no connection: there is nothing to show yet. */
    missing: !saved && tried,
    online: engineState?.connectivity !== 'offline',
    actions,
    request,
    reload,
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
  j: Pick<JourneyApi, 'request' | 'online'>,
  path: string | null,
  scope: 'me' | 'social' | 'both' = 'me',
) {
  const { engine } = useWorkspace();
  const { request, online } = j;
  const [data, setData] = useState<{ path: string; value: T } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useRef(path);
  now.current = path;
  const load = useCallback(async () => {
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
  useEffect(() => {
    setError(null);
    void load();
  }, [load, online]);
  useEffect(
    () =>
      engine.events.on('journey', (e) => {
        if (e && (scope === 'both' || e.scope === scope)) void load();
      }),
    [engine, load, scope],
  );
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

export function useJourneyFiles() {
  const { engine } = useWorkspace();
  return useMemo(
    () => ({
      upload: (name: string, mimeType: string, uri: string): Promise<JourneyFile> =>
        engine.journeyUpload(name, mimeType, uri),
      /** A photo, made smaller first: quicker to open, and it fits the storage. */
      async photo(a: { uri: string; width: number; height: number; fileName?: string | null }) {
        const ctx = ImageManipulator.manipulate(a.uri);
        const long = Math.max(a.width, a.height);
        if (long > 1800) ctx.resize(a.width >= a.height ? { width: 1800 } : { height: 1800 });
        const out = await (
          await ctx.renderAsync()
        ).saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
        const name = `${(a.fileName ?? 'photo').replace(/\.\w+$/, '')}.jpg`;
        return engine.journeyUpload(name, 'image/jpeg', out.uri);
      },
      /** Downloads a file or report and offers to save or send it. */
      save: async (path: string, name: string, mimeType: string) =>
        openEventFile(await engine.journeySource(path), name, mimeType),
    }),
    [engine],
  );
}
/** Where a picture only its owner (or who it is shared with) may open is read from. */
export function useJourneyPicture(fileId: string | null) {
  const { engine } = useWorkspace();
  const [src, setSrc] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setSrc(null);
    setFailed(false);
    if (!fileId) return;
    let on = true;
    void (async () => {
      try {
        const x = await engine.journeySource(`files/${fileId}`);
        // A browser can't send the header with a picture (web preview).
        const web =
          Platform.OS === 'web'
            ? await downloadDocument(x.url, { method: 'GET', headers: x.headers }, fileId)
            : null;
        if (on) setSrc(web ? { uri: web } : { uri: x.url, headers: x.headers });
      } catch {
        if (on) setFailed(true);
      }
    })();
    return () => {
      on = false;
    };
  }, [engine, fileId]);
  return { src, failed, fail: () => setFailed(true) };
}
