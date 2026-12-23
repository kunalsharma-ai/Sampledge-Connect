import {
  calendyDate,
  calendyInstant,
  calendyOccurrences,
  calendyType,
  type CalendyEvent,
  type CalendyPrefs,
  type CalendyState,
} from './calendy.js';
import { addDaysYmd, specialDaysBetween, type SpecialDay } from './special-days.js';

/** What My Calendar draws, worked out the same way on web and phone (docs/my-calendy.md). */
export interface CalendyItem {
  key: string;
  kind: 'event' | 'meeting' | 'birthday' | 'special';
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
  /** You said no to this invitation. */
  declined?: boolean;
  /** An invitation you haven't answered. */
  asked?: boolean;
}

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
}): CalendyItem[] {
  const { zone } = o;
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
        title: s.name,
        emoji: s.emoji,
        color: s.color,
        special: s,
        ...day(s.date),
      });
  for (const e of o.events) {
    const mine = e.ownerId === o.me ? null : e.guests.find((g) => g.userId === o.me);
    for (const x of calendyOccurrences(e, a, b, zone))
      out.push({
        key: `e:${e.eventId}:${x.date}`,
        kind: 'event',
        title: e.title,
        emoji: calendyType(e.type).emoji,
        color: e.color,
        event: e,
        occurrence: x.date,
        declined: mine?.response === 'declined',
        asked: mine?.response === 'pending',
        ...place(x.start, x.end, e.allDay),
      });
  }
  if (o.prefs.layers.meetings)
    for (const m of o.meetings ?? []) {
      const start = new Date(m.startsAt);
      const end = new Date(m.endsAt);
      if (end > a && start < b)
        out.push({
          key: `m:${m.meetingId}`,
          kind: 'meeting',
          title: m.title,
          emoji: '🎥',
          color: '#0E7490',
          meetingId: m.meetingId,
          ...place(start, end, false),
        });
    }
  if (o.prefs.layers.birthdays)
    for (const p of o.birthdays ?? [])
      for (let y = Number(o.from.slice(0, 4)); y <= Number(o.to.slice(0, 4)); y++) {
        // 29 February is kept on the 28th in other years, as Celebrations does.
        const last = new Date(Date.UTC(y, p.month, 0)).getUTCDate();
        const date = `${y}-${String(p.month).padStart(2, '0')}-${String(Math.min(p.day, last)).padStart(2, '0')}`;
        if (date >= o.from && date <= o.to)
          out.push({
            key: `b:${p.userId}:${y}`,
            kind: 'birthday',
            title: `${p.displayName}’s birthday`,
            emoji: '🎂',
            color: '#DB2777',
            userId: p.userId,
            ...day(date),
          });
      }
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
    const [, id, act] = /^\/v1\/calendy\/events\/([^/]+)(?:\/(skip|rsvp))?$/.exec(p.path) ?? [];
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
    if (p.path === '/v1/calendy/prefs') prefs = { ...prefs, ...(body as Partial<CalendyPrefs>) };
    else if (p.path === '/v1/calendy/events' && p.method === 'POST') {
      const { guestIds, ...b } = body;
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
        if (act === 'rsvp')
          return {
            ...e,
            guests: e.guests.map((g) =>
              g.userId === me.userId ? { ...g, response: body.response as typeof g.response } : g,
            ),
          };
        const { guestIds, ...b } = body;
        return {
          ...e,
          ...(b as Partial<CalendyEvent>),
          ...(guestIds ? { guests: guestsOf(guestIds, e.guests) } : {}),
        };
      });
  }
  return { events, prefs };
}
