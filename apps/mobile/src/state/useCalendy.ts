import {
  defaultCalendyPrefs,
  overlayCalendy,
  type CalendarFeed,
  type CalendyEvent,
  type CalendyState,
  type CreateCalendyEvent,
  type UpdateCalendyEvent,
  type UpdateCalendyPrefs,
} from '@sampledge/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActionInput } from '../db/work';
import { useApp, useWorkspace } from './AppProvider';

/**
 * My Calendar on the phone (docs/my-calendy.md): the copy kept on this phone at once (offline
 * too), with changes still waiting to be sent already in it, then the server's. Re-read on
 * `calendy:changed`, after each change is sent and after a reconnect (engine.refreshCalendy).
 */
export const DEVICE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const PATH = `/v1/calendy?tz=${encodeURIComponent(DEVICE_ZONE)}`;
type Act = Extract<ActionInput, { kind: 'calendy.act' }>;

export function useCalendy() {
  const { engine, selfId } = useWorkspace();
  const { session, engineState } = useApp();
  const [saved, setSaved] = useState<CalendyState | undefined>();
  const [pending, setPending] = useState<Act[]>([]);
  const [tried, setTried] = useState(false);
  const name = session?.user.displayName ?? '';

  useEffect(() => {
    let live = true;
    // Both together, so a change never disappears between being sent and coming back.
    const read = async () => {
      const [v, p] = await Promise.all([
        engine.calendyCached<CalendyState>(PATH),
        engine.calendyPending(),
      ]);
      if (!live) return;
      if (v) setSaved(v);
      setPending(p);
    };
    const off = engine.events.on('calendy', () => void read());
    void read()
      .then(() => engine.calendyLoad(PATH))
      .then(read)
      .then(() => live && setTried(true));
    return () => {
      live = false;
      off();
    };
  }, [engine]);

  const data = useMemo(
    () =>
      overlayCalendy(saved ?? { events: [], prefs: defaultCalendyPrefs(DEVICE_ZONE) }, pending, {
        userId: selfId,
        name,
      }),
    [saved, pending, selfId, name],
  );
  const actions = useMemo(() => {
    const act = (method: Act['method'], path: string, label: string, body?: unknown) =>
      engine.calendyAct({ method, path, label, body });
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
  const reload = useCallback(() => engine.refreshCalendy(), [engine]);
  return {
    ...data,
    me: selfId,
    loading: !saved && !tried,
    /** Never opened before and no connection: there is nothing to show yet. */
    missing: !saved && tried,
    online: engineState?.connectivity !== 'offline',
    actions,
    reload,
  };
}
export type Calendy = ReturnType<typeof useCalendy>;

/** Your meetings from Calendar & Meetings, drawn as a layer (work accounts only). */
export function useCalendyMeetings(on: boolean, from: Date, to: Date): CalendarFeed['events'] {
  const { engine } = useWorkspace();
  const [list, setList] = useState<CalendarFeed['events']>([]);
  const path = `/v1/schedule/feed?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
  useEffect(() => {
    if (!on) return setList([]);
    let live = true;
    const show = (f: CalendarFeed | null | undefined) =>
      live && f && setList(f.events.filter((m) => m.status !== 'cancelled'));
    const load = () =>
      void engine
        .scheduleLoad<CalendarFeed>(path)
        .then(show)
        .catch(() => undefined);
    void engine.scheduleCached<CalendarFeed>(path).then(show);
    load();
    const off = engine.events.on('calendar', load);
    return () => {
      live = false;
      off();
    };
  }, [engine, on, path]);
  return list;
}

/** A YYYY-MM-DD said in the reader's language. */
export const dayText = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString([], { ...o, timeZone: 'UTC' });
/** "09:30" as this phone writes times (9:30 AM). */
export const clockText = (hm: string) =>
  new Date(`2000-01-01T${hm}:00`).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
