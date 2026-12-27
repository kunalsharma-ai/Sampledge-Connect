import {
  calendyDate,
  calendyInstant,
  calendyOccurrences,
  calendyType,
  type CalendyEvent,
  type CalendyPrefs,
  type CalendyState,
} from './calendy.js';
import { worldCategory, type WorldAudience, type WorldEvent } from './world-events.js';
import { addDaysYmd, specialDaysBetween, type SpecialDay } from './special-days.js';

import type { JourneyCalendarItem } from './journey.js';

/** What My Calendar draws, worked out the same way on web and phone (docs/my-calendy.md). */
export interface CalendyItem {
  key: string;
  kind: 'event' | 'meeting' | 'birthday' | 'special' | 'world' | 'journey';
  /** Which calendar it belongs to. */
  layer: CalendyLayer;
  title: string;
  emoji: string;
  color: string;
  allDay: boolean;
  start: Date;
  end: Date;
  /** First and last day it is on, in the viewer's time zone. */
  date: string;
  lastDate: string;
  /** Local start, "09:30"; null for all-day. */
  time: string | null;
  event?: CalendyEvent;
  /** The event's own date of this occurrence (what "only this day" removes). */
  occurrence?: string;
  special?: SpecialDay;
  meetingId?: string;
  /** Birthdays: whose. */
  userId?: string;
  /** My Journey: the goal it belongs to. */
  goalId?: string;
  /** You said no to this invitation. */
  declined?: boolean;
  /** An invitation you haven't answered. */
  asked?: boolean;
  /** A shared event (docs/global-calendar.md). */
  world?: WorldEvent;
  /** Ticked off. */
  done?: boolean;
  /** Called off by the organizer: still shown, struck through. */
  cancelled?: boolean;
}

export type CalendyLayer =
  | 'personal'
  | 'global'
  | 'organization'
  | 'team'
  | 'shared'
  | 'meetings'
  | 'birthdays'
  | 'journey'
  | 'special';
export const CALENDY_LAYERS: { id: CalendyLayer; label: string; hint: string; color: string }[] = [
  { id: 'personal', label: 'My events', hint: 'Yours, and invitations', color: '#059669' },
  { id: 'global', label: 'Global', hint: 'Public events worldwide', color: '#0369A1' },
  { id: 'organization', label: 'Organization', hint: 'For your whole company', color: '#1D4ED8' },
  { id: 'team', label: 'Team', hint: 'Your teams and departments', color: '#7C3AED' },
  { id: 'shared', label: 'Shared with me', hint: 'Events with chosen people', color: '#C2410C' },
  { id: 'meetings', label: 'Work meetings', hint: 'From Calendar & Meetings', color: '#0E7490' },
  { id: 'birthdays', label: 'Birthdays', hint: 'Of people you know', color: '#DB2777' },
  {
    id: 'journey',
    label: 'My Journey',
    hint: 'Your goals, milestones and steps',
    color: '#8B5CF6',
  },
];
export const layerOfAudience = (kind: WorldAudience): CalendyLayer =>
  kind === 'public'
    ? 'global'
    : kind === 'organization'
      ? 'organization'
      : kind === 'people'
        ? 'shared'
        : 'team';

const hm = (at: Date, zone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);

/** Everything on the calendar from `from` to `to` (YYYY-MM-DD, both included), in order. */
export function calendyItems(o: {
  events: CalendyEvent[];
  prefs: CalendyPrefs;
  me: string;
  from: string;
  to: string;
  zone: string;
  specialDays?: boolean;
  meetings?: { meetingId: string; title: string; startsAt: string; endsAt: string }[];
  birthdays?: { userId: string; displayName: string; month: number; day: number }[];
  /** Shared events (GET /v1/calendy/world/feed). */
  world?: WorldEvent[];
  /** Read from My Journey when drawn, never copied, so nothing is there twice. */
  journey?: JourneyCalendarItem[];
}): CalendyItem[] {
  const { zone } = o;
  const { layers } = o.prefs;
  // A meeting made with a shared event is that event, not a second entry.
  const behind = new Set((o.world ?? []).flatMap((w) => (w.meetingId ? [w.meetingId] : [])));
  const a = calendyInstant(o.from, null, zone);
  const b = calendyInstant(addDaysYmd(o.to, 1), null, zone);
  const out: CalendyItem[] = [];
  const place = (start: Date, end: Date, allDay: boolean) => ({
    start,
    end,
    allDay,
    date: calendyDate(start, zone),
    lastDate: calendyDate(new Date(Math.max(start.getTime(), end.getTime() - 1)), zone),
    time: allDay ? null : hm(start, zone),
  });
  const day = (date: string) =>
    place(calendyInstant(date, null, zone), calendyInstant(addDaysYmd(date, 1), null, zone), true);
  if (o.specialDays !== false)
    for (const s of specialDaysBetween(o.from, o.to, o.prefs))
      out.push({
        key: `s:${s.id}:${s.date}`,
        kind: 'special',
        layer: 'special',
        title: s.name,
        emoji: s.emoji,
        color: s.color,
        special: s,
        ...day(s.date),
      });
  for (const e of layers.personal ? o.events : []) {
    if (e.archived) continue;
    const mine = e.ownerId === o.me ? null : e.guests.find((g) => g.userId === o.me);
    for (const x of calendyOccurrences(e, a, b, zone))
      out.push({
        key: `e:${e.eventId}:${x.date}`,
        kind: 'event',
        layer: 'personal',
        title: e.title,
        emoji: calendyType(e.type).emoji,
        color: e.color,
        event: e,
        occurrence: x.date,
        declined: mine?.response === 'declined',
        asked: mine?.response === 'pending',
        done: e.done?.includes(x.date),
        ...place(x.start, x.end, e.allDay),
      });
  }
  for (const w of o.world ?? []) {
    const layer = layerOfAudience(w.audience.kind);
    // What you said yes to or saved stays on your calendar even with its layer off.
    const kept = w.mine.answer === 'going' || w.mine.answer === 'interested' || w.mine.saved;
    if (w.mine.hidden || !(layers[layer as keyof typeof layers] || (kept && layers.personal)))
      continue;
    for (const x of calendyOccurrences(w, a, b, zone))
      out.push({
        key: `w:${w.eventId}:${x.date}`,
        kind: 'world',
        layer,
        title: w.title,
        emoji: worldCategory(w.category).emoji,
        color: w.color,
        world: w,
        occurrence: x.date,
        declined: w.mine.answer === 'declined',
        asked: !!w.mine.invitedBy && !w.mine.answer,
        cancelled: w.status === 'cancelled',
        ...place(x.start, x.end, w.allDay),
      });
  }
  if (layers.meetings)
    for (const m of o.meetings ?? []) {
      if (behind.has(m.meetingId)) continue;
      const start = new Date(m.startsAt);
      const end = new Date(m.endsAt);
      if (end > a && start < b)
        out.push({
          key: `m:${m.meetingId}`,
          kind: 'meeting',
          layer: 'meetings',
          title: m.title,
          emoji: '🎥',
          color: '#0E7490',
          meetingId: m.meetingId,
          ...place(start, end, false),
        });
    }
  if (layers.birthdays)
    for (const p of o.birthdays ?? [])
      for (let y = Number(o.from.slice(0, 4)); y <= Number(o.to.slice(0, 4)); y++) {
        // 29 February is kept on the 28th in other years, as Celebrations does.
        const last = new Date(Date.UTC(y, p.month, 0)).getUTCDate();
        const date = `${y}-${String(p.month).padStart(2, '0')}-${String(Math.min(p.day, last)).padStart(2, '0')}`;
        if (date >= o.from && date <= o.to)
          out.push({
            key: `b:${p.userId}:${y}`,
            kind: 'birthday',
            layer: 'birthdays',
            title: `${p.displayName}’s birthday`,
            emoji: '🎂',
            color: '#DB2777',
            userId: p.userId,
            ...day(date),
          });
      }
  if (layers.journey)
    for (const j of o.journey ?? [])
      if (j.date >= o.from && j.date <= o.to)
        out.push({
          key: `j:${j.id}`,
          kind: 'journey',
          layer: 'journey',
          title: j.title,
          emoji: j.kind === 'milestone' ? '🚩' : j.icon,
          color: j.color,
          goalId: j.goalId,
          ...(j.state === 'done' ? { done: true } : {}),
          ...day(j.date),
        });
  const rank = (i: CalendyItem) => (i.kind === 'special' ? 0 : i.allDay ? 1 : 2);
  return out.sort(
    (x, y) =>
      x.date.localeCompare(y.date) ||
      rank(x) - rank(y) ||
      x.start.getTime() - y.start.getTime() ||
      x.title.localeCompare(y.title),
  );
}

/** The items of each day; one that lasts several days is on all of them. */
export function calendyByDay(items: CalendyItem[]): Map<string, CalendyItem[]> {
  const out = new Map<string, CalendyItem[]>();
  for (const i of items)
    for (let d = i.date, n = 0; d <= i.lastDate && n < 62; d = addDaysYmd(d, 1), n++) {
      const l = out.get(d);
      if (l) l.push(i);
      else out.set(d, [i]);
    }
  return out;
}

/** What a new time would clash with: timed things you own, accepted or are going to. */
export function calendyConflicts(
  items: CalendyItem[],
  start: Date,
  end: Date,
  exceptEventId?: string,
): CalendyItem[] {
  return items.filter(
    (i) =>
      !i.allDay &&
      !i.declined &&
      !i.done &&
      !i.cancelled &&
      (i.kind === 'event' ||
        i.kind === 'meeting' ||
        (i.kind === 'world' && i.world!.mine.answer === 'going')) &&
      i.event?.eventId !== exceptEventId &&
      i.start < end &&
      i.end > start,
  );
}

export interface CalendySlot {
  item: CalendyItem;
  /** Minutes from local midnight. */
  top: number;
  bottom: number;
  /** Side by side: which column, of how many. */
  lane: number;
  lanes: number;
}

/** Timed items of one day placed so that none covers another. */
export function calendySlots(items: CalendyItem[], date: string, zone: string): CalendySlot[] {
  const from = calendyInstant(date, null, zone).getTime();
  const slots = items
    .filter((i) => !i.allDay && i.date <= date && i.lastDate >= date)
    .map((item) => {
      const top = item.date < date ? 0 : (item.start.getTime() - from) / 60_000;
      const end = item.lastDate > date ? 1440 : (item.end.getTime() - from) / 60_000;
      // Even a 5-minute event needs room for its title.
      return { item, top, bottom: Math.min(1440, Math.max(end, top + 25)), lane: 0, lanes: 1 };
    })
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  let group: CalendySlot[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const s of group) s.lanes = ends.length;
    group = [];
    ends = [];
  };
  for (const s of slots) {
    if (group.length && s.top >= Math.max(...ends)) close();
    const free = ends.findIndex((e) => e <= s.top);
    s.lane = free < 0 ? ends.length : free;
    ends[s.lane] = s.bottom;
    group.push(s);
  }
  close();
  return slots;
}

/** The six weeks a month view shows. */
export function calendyMonthDays(date: string, weekStart: number): string[] {
  const first = `${date.slice(0, 8)}01`;
  const back = (new Date(`${first}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7;
  return Array.from({ length: 42 }, (_, i) => addDaysYmd(first, i - back));
}
export function calendyWeekDays(date: string, weekStart: number): string[] {
  const back = (new Date(`${date}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7;
  return Array.from({ length: 7 }, (_, i) => addDaysYmd(date, i - back));
}
/** The same day some months away (31 January + 1 = 28 February). */
export function addMonthsYmd(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** A change waiting to be sent (the offline queue). */
export interface CalendyPending {
  method: string;
  path: string;
  body?: unknown;
}

/** Your calendar with the changes still waiting on this device already in it. */
export function overlayCalendy(
  state: CalendyState,
  pending: CalendyPending[],
  me: { userId: string; name: string },
): CalendyState {
  if (!pending.length) return state;
  let { events, prefs } = state;
  const now = new Date().toISOString();
  for (const p of pending) {
    const body = (p.body ?? {}) as Record<string, unknown>;
    const [, id, act] =
      /^\/v1\/calendy\/events\/([^/]+)(?:\/(skip|rsvp|done))?$/.exec(p.path) ?? [];
    const guestsOf = (ids: unknown, had: CalendyEvent['guests']) =>
      (ids as string[]).map(
        (userId) =>
          had.find((g) => g.userId === userId) ?? {
            userId,
            name: '',
            avatarUrl: null,
            response: 'pending' as const,
          },
      );
    if (p.path === '/v1/calendy/prefs') {
      const patch = body as Partial<CalendyPrefs>;
      prefs = { ...prefs, ...patch, layers: { ...prefs.layers, ...patch.layers } };
    } else if (p.path === '/v1/calendy/events' && p.method === 'POST') {
      const { guestIds, fileIds, ...b } = body;
      void fileIds;
      if (!events.some((e) => e.eventId === b.eventId))
        events = [
          ...events,
          {
            color: calendyType(String(b.type)).color,
            description: '',
            location: '',
            link: null,
            time: null,
            durationMinutes: 30,
            days: 1,
            repeat: null,
            reminders: [],
            ...b,
            ownerId: me.userId,
            ownerName: me.name,
            skipped: [],
            guests: guestsOf(guestIds ?? [], []),
            createdAt: now,
            updatedAt: now,
          } as unknown as CalendyEvent,
        ];
    } else if (id && p.method === 'DELETE') events = events.filter((e) => e.eventId !== id);
    else if (id)
      events = events.map((e) => {
        if (e.eventId !== id) return e;
        if (act === 'skip') return { ...e, skipped: [...e.skipped, String(body.date)] };
        if (act === 'done') {
          const rest = (e.done ?? []).filter((d) => d !== body.date);
          return { ...e, done: body.done ? [...rest, String(body.date)] : rest };
        }
        if (act === 'rsvp')
          return {
            ...e,
            guests: e.guests.map((g) =>
              g.userId === me.userId ? { ...g, response: body.response as typeof g.response } : g,
            ),
          };
        const { guestIds, fileIds, ...b } = body;
        void fileIds;
        return {
          ...e,
          ...(b as Partial<CalendyEvent>),
          ...(guestIds ? { guests: guestsOf(guestIds, e.guests) } : {}),
        };
      });
  }
  return { events, prefs };
}
