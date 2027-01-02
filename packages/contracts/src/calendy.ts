import { z } from 'zod';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import { safeTimeZone, zonedParts, zonedTime } from './celebrations.js';
import {
  HOLIDAY_COUNTRY_CODES,
  INDIA_REGION_IDS,
  SPECIAL_DAY_CATEGORY_IDS,
  addDaysYmd,
  countryOfTimeZone,
  daysBetweenYmd,
  specialDaysBetween,
  type SpecialDay,
} from './special-days.js';

/**
 * My Calendar (docs/my-calendy.md): a person's own calendar on the Connect side. Events belong
 * to the person, repeat by one rule and are kept once; every screen (and the reminder sweep on
 * the server) works out the occurrences with `calendyOccurrences`, so all devices agree and the
 * calendar opens offline. Times are wall-clock times in the event's time zone, so "every day at
 * 9:00" stays 9:00 across daylight saving; all-day events are plain dates.
 */

export const CALENDY_TYPES = [
  { id: 'meeting', label: 'Meeting', emoji: '🤝', color: '#0B7A54' },
  { id: 'appointment', label: 'Appointment', emoji: '🩺', color: '#0D9488' },
  { id: 'birthday', label: 'Birthday', emoji: '🎂', color: '#DB2777' },
  { id: 'anniversary', label: 'Anniversary', emoji: '💞', color: '#E11D48' },
  { id: 'deadline', label: 'Deadline', emoji: '⏰', color: '#DC2626' },
  { id: 'personal', label: 'Personal', emoji: '🌿', color: '#059669' },
  { id: 'occasion', label: 'Special occasion', emoji: '🎉', color: '#D97706' },
  { id: 'reminder', label: 'Reminder', emoji: '🔔', color: '#A16207' },
  { id: 'custom', label: 'Something else', emoji: '📌', color: '#475569' },
] as const;
export type CalendyType = (typeof CALENDY_TYPES)[number]['id'];
const TYPE_IDS = CALENDY_TYPES.map((t) => t.id) as [CalendyType, ...CalendyType[]];
export const calendyType = (id: string) =>
  CALENDY_TYPES.find((t) => t.id === id) ?? CALENDY_TYPES[CALENDY_TYPES.length - 1]!;

/** Colours offered in the editor (an event starts with its type's colour). */
export const CALENDY_COLORS = [
  '#2563EB',
  '#0891B2',
  '#059669',
  '#65A30D',
  '#D97706',
  '#EA580C',
  '#DC2626',
  '#DB2777',
  '#7C3AED',
  '#475569',
] as const;

const YMD = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'use YYYY-MM-DD')
  .refine((v) => {
    const t = Date.parse(`${v}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
  }, 'That date does not exist');
const HM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use HH:MM');
const Zone = z
  .string()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Unknown time zone');

export const CALENDY_FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export const CalendyRepeatSchema = z
  .object({
    frequency: z.enum(CALENDY_FREQUENCIES),
    interval: z.number().int().min(1).max(99).default(1),
    /** Weekly only: 0 = Sunday. Missing = the first day's weekday. */
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    /** Last date, included. */
    endsOn: YMD.optional(),
    endsAfter: z.number().int().min(2).max(999).optional(),
  })
  .strict()
  .refine((r) => !(r.endsOn && r.endsAfter), {
    message: 'Choose an end date or a number of times, not both',
    path: ['endsOn'],
  });
export type CalendyRepeat = z.infer<typeof CalendyRepeatSchema>;

export const CALENDY_MAX_REMINDERS = 5;
export const CALENDY_MAX_GUESTS = 50;
export const CALENDY_MAX_EVENTS = 5000;
/** Longest reminder: 4 weeks before. */
export const CALENDY_MAX_LEAD_MINUTES = 40_320;
/** All-day events are reminded about at this local hour (minus the lead time). */
export const CALENDY_ALL_DAY_HOUR = 9;
export const CALENDY_REMINDER_PRESETS = [0, 5, 15, 30, 60, 1440, 2880, 10_080] as const;

const Link = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => {
    try {
      return ['http:', 'https:'].includes(new URL(v).protocol);
    } catch {
      return false;
    }
  }, 'Use a full link starting with https://');

/** What every calendar event has, personal or shared (world-events.ts). */
export const CalendyFields = z
  .object({
    title: z.string().trim().min(1, 'Give it a title').max(200),
    type: z.enum(TYPE_IDS),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    description: z.string().trim().max(5000),
    location: z.string().trim().max(300),
    link: Link.nullable(),
    allDay: z.boolean(),
    /** First day (local). */
    date: YMD,
    /** Local start time; null for all-day. */
    time: HM.nullable(),
    /** Timed: 5 minutes to 7 days. Ignored for all-day. */
    durationMinutes: z.number().int().min(5).max(10_080),
    /** All-day: how many days. */
    days: z.number().int().min(1).max(60),
    timeZone: Zone,
    repeat: CalendyRepeatSchema.nullable(),
    /** Minutes before the start (all-day: before 9:00 on the day). */
    reminders: z
      .array(z.number().int().min(0).max(CALENDY_MAX_LEAD_MINUTES))
      .max(CALENDY_MAX_REMINDERS)
      .transform((r) => [...new Set(r)].sort((a, b) => b - a)),
    guestIds: z
      .array(ServerIdSchema)
      .max(CALENDY_MAX_GUESTS)
      .transform((g) => [...new Set(g)]),
  })
  .strict();

export const CALENDY_MAX_FILES = 5;
export const CALENDY_FILE_MAX_BYTES = 10 * 1024 * 1024;
const FileIds = z
  .array(ServerIdSchema)
  .max(CALENDY_MAX_FILES)
  .transform((f) => [...new Set(f)]);
/** A document on an event: GET /v1/calendy/files/:id for whoever can see the event. */
export interface CalendyFile {
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

/** A timed event needs its time. */
export const calendyTimeRule = (v: { allDay?: boolean; time?: string | null }) =>
  v.allDay === true || v.allDay === undefined || !!v.time;

/** POST /v1/calendy/events. The device makes the id, so an offline event is saved once. */
export const CreateCalendyEventSchema = CalendyFields.partial({
  color: true,
  description: true,
  location: true,
  link: true,
  time: true,
  durationMinutes: true,
  days: true,
  repeat: true,
  reminders: true,
  guestIds: true,
})
  .extend({ eventId: ClientIdSchema, fileIds: FileIds.optional() })
  .strict()
  .refine(calendyTimeRule, { message: 'Pick a start time', path: ['time'] });
export type CreateCalendyEvent = z.input<typeof CreateCalendyEventSchema>;

/** PATCH /v1/calendy/events/:id: only what changed. */
export const UpdateCalendyEventSchema = CalendyFields.partial()
  .extend({
    /** Put away: off the calendar, kept in the archive. */
    archived: z.boolean().optional(),
    fileIds: FileIds.optional(),
  })
  .strict();
export type UpdateCalendyEvent = z.input<typeof UpdateCalendyEventSchema>;

export const CALENDY_RESPONSES = ['pending', 'accepted', 'maybe', 'declined'] as const;
export type CalendyResponse = (typeof CALENDY_RESPONSES)[number];
export const CalendyRsvpSchema = z
  .object({ response: z.enum(['accepted', 'maybe', 'declined']) })
  .strict();
/** POST /v1/calendy/events/:id/skip: remove one day of a repeating event. */
export const CalendySkipSchema = z.object({ date: YMD }).strict();
/** PUT /v1/calendy/events/:id/done: tick off one day of an event (or take the tick back). */
export const CalendyDoneSchema = z.object({ date: YMD, done: z.boolean() }).strict();

export interface CalendyGuest {
  userId: string;
  name: string;
  avatarUrl: string | null;
  response: CalendyResponse;
}

export interface CalendyEvent {
  eventId: string;
  ownerId: string;
  ownerName: string;
  title: string;
  type: CalendyType;
  color: string;
  description: string;
  location: string;
  link: string | null;
  allDay: boolean;
  date: string;
  time: string | null;
  durationMinutes: number;
  days: number;
  timeZone: string;
  repeat: CalendyRepeat | null;
  /** Days of a repeating event that were removed. */
  skipped: string[];
  /** Days that were ticked off. Missing on copies kept by older apps. */
  done?: string[];
  archived?: boolean;
  files?: CalendyFile[];
  reminders: number[];
  guests: CalendyGuest[];
  createdAt: string;
  updatedAt: string;
}

/** When a new event on `date` starts unless you say otherwise: today, at the next full hour. */
export function nextFullHour(date: string, now: Date, zone: string, otherwise = '10:00'): string {
  if (date !== calendyDate(now, zone)) return otherwise;
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(
      now,
    ),
  );
  return `${String(Math.min(23, hour + 1)).padStart(2, '0')}:00`;
}

/** What `calendyOccurrences` needs of an event. */
export type CalendySchedule = Pick<
  CalendyEvent,
  'allDay' | 'date' | 'time' | 'durationMinutes' | 'days' | 'timeZone' | 'repeat' | 'skipped'
>;

export interface CalendyOccurrence {
  /** Local date it starts on, in the event's time zone. Names the occurrence. */
  date: string;
  /** Start instant (all-day: local midnight in `zone`). */
  start: Date;
  end: Date;
}

const partsOf = (date: string) => date.split('-').map(Number) as [number, number, number];
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** The instant of a local date and time. */
export function calendyInstant(date: string, time: string | null, tz: string): Date {
  const [y, m, d] = partsOf(date);
  const [h, min] = (time ?? '00:00').split(':').map(Number) as [number, number];
  const hour = zonedTime(y, m, d, h, tz);
  return new Date(hour.getTime() + min * 60_000);
}

/** YYYY-MM-DD of an instant in a time zone. */
export function calendyDate(at: Date, tz: string): string {
  const p = zonedParts(at, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * The local start dates of an event from `from` to `to` (both included), in order. Days that
 * don't exist in a month (31st, 29 February) are skipped for monthly and moved to the 28th for
 * yearly, like birthdays. Jumps straight to the range, so an old daily event costs nothing.
 */
export function calendyDates(
  s: Pick<CalendySchedule, 'date' | 'repeat' | 'skipped'>,
  from: string,
  to: string,
): string[] {
  const r = s.repeat;
  if (!r) return s.date >= from && s.date <= to ? [s.date] : [];
  const last = r.endsOn && r.endsOn < to ? r.endsOn : to;
  if (last < s.date) return [];
  const step = Math.max(1, r.interval ?? 1);
  const skipped = new Set(s.skipped);
  const out: string[] = [];
  // With "ends after N times" the count starts at the first day; otherwise start near `from`.
  let count = 0;
  const push = (d: string): boolean => {
    if (d < s.date) return true;
    if (d > last) return false;
    count++;
    if (r.endsAfter && count > r.endsAfter) return false;
    if (d >= from && !skipped.has(d)) out.push(d);
    return true;
  };
  const jump = (unitsToFrom: number) =>
    r.endsAfter ? 0 : Math.max(0, Math.floor(unitsToFrom / step) - 1);
  if (r.frequency === 'daily') {
    for (let i = jump(daysBetweenYmd(s.date, from)); ; i++)
      if (!push(addDaysYmd(s.date, i * step))) break;
  } else if (r.frequency === 'weekly') {
    const order = (d: number) => (d + 6) % 7; // Monday first
    const days = [...new Set(r.weekdays?.length ? r.weekdays : [weekdayOf(s.date)])]
      .map(order)
      .sort((a, b) => a - b);
    const monday = addDaysYmd(s.date, -order(weekdayOf(s.date)));
    weeks: for (let i = jump(daysBetweenYmd(monday, from) / 7); ; i++)
      for (const d of days) if (!push(addDaysYmd(monday, i * step * 7 + d))) break weeks;
  } else {
    const [y, m, d] = partsOf(s.date);
    const [fy, fm] = partsOf(from);
    const months = r.frequency === 'yearly' ? 12 : 1;
    for (let i = jump(((fy - y) * 12 + (fm - m)) / months); ; i++) {
      const total = m - 1 + i * step * months;
      const yy = y + Math.floor(total / 12);
      const mm = total % 12;
      const len = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
      const first = `${yy}-${String(mm + 1).padStart(2, '0')}-01`;
      if (first > last) break;
      if (d > len && r.frequency === 'monthly') continue;
      if (!push(`${first.slice(0, 8)}${String(Math.min(d, len)).padStart(2, '0')}`)) break;
    }
  }
  return out;
}

/** The occurrences of an event that touch [from, to). All-day ones use the viewer's `zone`. */
export function calendyOccurrences(
  s: CalendySchedule,
  from: Date,
  to: Date,
  zone: string,
): CalendyOccurrence[] {
  const tz = s.allDay ? zone : s.timeZone;
  const back = s.allDay ? s.days : Math.ceil(s.durationMinutes / 1440) + 1;
  const a = addDaysYmd(calendyDate(from, tz), -back);
  const b = calendyDate(to, tz);
  return calendyDates(s, a, b)
    .map((date) => {
      const start = calendyInstant(date, s.allDay ? null : s.time, tz);
      const end = s.allDay
        ? calendyInstant(addDaysYmd(date, s.days), null, tz)
        : new Date(start.getTime() + s.durationMinutes * 60_000);
      return { date, start, end };
    })
    .filter((o) => o.end > from && o.start < to);
}

export interface CalendyDue {
  /** When to remind. */
  at: Date;
  /** The occurrence it is about. */
  date: string;
  minutes: number;
}

/** The first reminder strictly after `after`, or null when none is left. */
export function nextCalendyReminder(
  s: CalendySchedule & { reminders: number[] },
  after: Date,
): CalendyDue | null {
  if (!s.reminders.length) return null;
  const longest = Math.max(...s.reminders);
  const near = addDaysYmd(calendyDate(after, s.timeZone), -1);
  const from = near > s.date ? near : s.date;
  // Widen the look-ahead until something repeats inside it (yearly on 29 February included).
  for (const span of [Math.ceil(longest / 1440) + 40, 800, 366 * 100]) {
    let best: CalendyDue | null = null;
    // An "every 99 years" rule still ends the loop: each span is finite.
    for (const date of calendyDates(s, from, addDaysYmd(from, span))) {
      const base = calendyInstant(
        date,
        s.allDay ? `${String(CALENDY_ALL_DAY_HOUR).padStart(2, '0')}:00` : s.time,
        s.timeZone,
      ).getTime();
      if (best && base - longest * 60_000 > best.at.getTime()) break;
      for (const minutes of s.reminders) {
        const at = base - minutes * 60_000;
        if (at > after.getTime() && (!best || at < best.at.getTime()))
          best = { at: new Date(at), date, minutes };
      }
    }
    if (best) return best;
    if (!s.repeat) return null;
  }
  return null;
}

/** "At the start", "15 minutes before", "1 day before", "On the day at 9:00". */
export function calendyReminderLabel(minutes: number, allDay = false): string {
  const unit = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (minutes === 0) return allDay ? 'On the day at 9:00' : 'At the start';
  const text =
    minutes % 10_080 === 0
      ? unit(minutes / 10_080, 'week')
      : minutes % 1440 === 0
        ? unit(minutes / 1440, 'day')
        : minutes % 60 === 0
          ? unit(minutes / 60, 'hour')
          : unit(minutes, 'minute');
  return `${text} before${allDay && minutes % 1440 === 0 ? ' at 9:00' : ''}`;
}

/** How far away something is, as a reminder says it: "now", "in 30 minutes", "tomorrow". */
export function calendyWhen(
  s: Pick<CalendySchedule, 'allDay' | 'time' | 'timeZone'>,
  date: string,
  now: Date,
): string {
  const days = daysBetweenYmd(calendyDate(now, s.timeZone), date);
  if (s.allDay) return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
  const mins = Math.round(
    (calendyInstant(date, s.time, s.timeZone).getTime() - now.getTime()) / 60_000,
  );
  if (mins <= 0) return 'now';
  if (mins < 60) return `in ${mins} minute${mins === 1 ? '' : 's'}`;
  if (days === 0) {
    const h = Math.round(mins / 60);
    return `in ${h} hour${h === 1 ? '' : 's'}, at ${s.time}`;
  }
  return days === 1 ? `tomorrow at ${s.time}` : `in ${days} days, at ${s.time}`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** "Every year", "Every 2 weeks on Mon, Thu, until 2027-03-31". */
export function describeCalendyRepeat(r: CalendyRepeat, date: string): string {
  const n = r.interval ?? 1;
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[r.frequency];
  let text = n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`;
  if (r.frequency === 'weekly') {
    const days = [...new Set(r.weekdays?.length ? r.weekdays : [weekdayOf(date)])].sort(
      (a, b) => ((a + 6) % 7) - ((b + 6) % 7),
    );
    if (n === 1 && days.length === 7) text = 'Every day';
    else if (n === 1 && days.join() === '1,2,3,4,5') text = 'Every weekday';
    else
      text += ` on ${days.length === 1 ? WEEKDAYS[days[0]!] : days.map((d) => WEEKDAYS[d]!.slice(0, 3)).join(', ')}`;
  } else if (r.frequency === 'monthly') text += ` on day ${Number(date.slice(8))}`;
  if (r.endsAfter) text += `, ${r.endsAfter} times`;
  if (r.endsOn) text += `, until ${r.endsOn}`;
  return text;
}

// ── Settings ──

/** Which calendars are drawn. Switching one off hides it; nothing is deleted. */
const Layers = z
  .object({
    personal: z.boolean(),
    global: z.boolean(),
    organization: z.boolean(),
    team: z.boolean(),
    shared: z.boolean(),
    meetings: z.boolean(),
    birthdays: z.boolean(),
    /** Goals and milestones of My Journey (docs/my-journey.md). */
    journey: z.boolean(),
  })
  .strict();
export type CalendyLayers = z.infer<typeof Layers>;

export const CLOCK_STYLES = [
  { id: 'digital', label: 'Digital' },
  { id: 'rings', label: 'Rings' },
  { id: 'analog', label: 'Analog' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'flip', label: 'Flip' },
  { id: 'glass', label: 'Glass' },
] as const;
export type ClockStyle = (typeof CLOCK_STYLES)[number]['id'];
export const CALENDY_LOOKS = [
  { id: 'sky', label: 'Living sky', colors: null },
  { id: 'emerald', label: 'Emerald', colors: ['#064E3B', '#0F766E', '#B45309'] },
  { id: 'ocean', label: 'Ocean', colors: ['#0C4A6E', '#0369A1', '#0F766E'] },
  { id: 'sunset', label: 'Sunset', colors: ['#7C2D12', '#BE185D', '#6D28D9'] },
  { id: 'berry', label: 'Berry', colors: ['#831843', '#9D174D', '#5B21B6'] },
  { id: 'graphite', label: 'Graphite', colors: ['#111827', '#1F2937', '#374151'] },
] as const;
export type CalendyLook = (typeof CALENDY_LOOKS)[number]['id'];
export const CALENDY_BACKDROPS = ['plain', 'dots', 'glow', 'paper'] as const;
export const CALENDY_DATE_FORMATS = ['auto', 'dmy', 'mdy', 'ymd'] as const;
export const CALENDY_MAX_CITIES = 12;

const PrefsBase = z
  .object({
    /** Special day categories shown (missing = shown). */
    categories: z.partialRecord(z.enum(SPECIAL_DAY_CATEGORY_IDS), z.boolean()),
    /** Whose public holidays count as official for you; the first decides regional dates. */
    countries: z.array(z.enum(HOLIDAY_COUNTRY_CODES)).min(1).max(7),
    regions: z.array(z.enum(INDIA_REGION_IDS)).max(5),
    hidden: z.array(z.string().max(40)).max(200),
    layers: Layers,
    /** Reminders about special days. */
    specialReminders: z
      .object({
        scope: z.enum(['major', 'all', 'off']),
        /** Days before (0 = on the day). */
        daysBefore: z.array(z.number().int().min(0).max(14)).max(4),
        hour: z.number().int().min(0).max(23),
      })
      .strict(),
    weekendDays: z.array(z.number().int().min(0).max(6)).max(7),
    weekStart: z.union([z.literal(0), z.literal(1), z.literal(6)]),
    /** New events start with these. */
    defaultReminders: z
      .array(z.number().int().min(0).max(CALENDY_MAX_LEAD_MINUTES))
      .max(CALENDY_MAX_REMINDERS),
    timeZone: Zone,
    /** Show times in this zone wherever you are; null = follow the device. */
    fixedZone: Zone.nullable(),
    clock: z
      .object({
        style: z.enum(CLOCK_STYLES.map((c) => c.id) as [ClockStyle, ...ClockStyle[]]),
        hours: z.enum(['auto', '12', '24']),
        /** The big clock shows this zone; null = the calendar's own. */
        zone: Zone.nullable(),
      })
      .strict(),
    /** World clock, in the person's order. */
    cities: z
      .array(z.object({ zone: Zone, name: z.string().trim().min(1).max(60) }).strict())
      .max(CALENDY_MAX_CITIES),
    look: z
      .object({
        theme: z.enum(CALENDY_LOOKS.map((l) => l.id) as [CalendyLook, ...CalendyLook[]]),
        backdrop: z.enum(CALENDY_BACKDROPS),
        compact: z.boolean(),
        dates: z.enum(CALENDY_DATE_FORMATS),
      })
      .strict(),
    /** Public events on the calendar: only these countries (empty = the whole world). */
    worldCountries: z.array(z.string().regex(/^[A-Z]{2}$/)).max(30),
    /** Send my reminders by email too. */
    emailReminders: z.boolean(),
  })
  .strict();
export const CalendyPrefsSchema = PrefsBase;
export type CalendyPrefs = z.infer<typeof CalendyPrefsSchema>;
/** PUT /v1/calendy/prefs: merged; `layers` too, so an older app never resets newer switches. */
export const UpdateCalendyPrefsSchema = PrefsBase.partial()
  .extend({ layers: Layers.partial().strict().optional() })
  .strict();
export type UpdateCalendyPrefs = z.input<typeof UpdateCalendyPrefsSchema>;

/** Saved settings of any age: what is missing gets its default, what is there is kept. */
export function readCalendyPrefs(raw: unknown, timeZone?: string | null): CalendyPrefs {
  const r = (raw ?? {}) as Partial<CalendyPrefs>;
  const d = defaultCalendyPrefs(r.timeZone ?? timeZone);
  const known = Object.fromEntries(Object.entries(r).filter(([k]) => k in d));
  const parsed = CalendyPrefsSchema.safeParse({
    ...d,
    ...known,
    layers: { ...d.layers, ...r.layers },
  });
  return parsed.success ? parsed.data : d;
}

export const DEFAULT_CITIES = [
  { zone: 'Asia/Kolkata', name: 'New Delhi' },
  { zone: 'Europe/London', name: 'London' },
  { zone: 'America/New_York', name: 'New York' },
  { zone: 'Asia/Dubai', name: 'Dubai' },
  { zone: 'Asia/Singapore', name: 'Singapore' },
  { zone: 'Asia/Tokyo', name: 'Tokyo' },
  { zone: 'Australia/Sydney', name: 'Sydney' },
];

export function defaultCalendyPrefs(timeZone: string | null | undefined): CalendyPrefs {
  const country = countryOfTimeZone(timeZone);
  return {
    categories: country === 'IN' ? {} : { regional: false },
    countries: [country],
    regions: [],
    hidden: [],
    layers: {
      personal: true,
      global: true,
      organization: true,
      team: true,
      shared: true,
      meetings: true,
      birthdays: true,
      journey: true,
    },
    specialReminders: { scope: 'major', daysBefore: [1, 0], hour: 9 },
    weekendDays: [0, 6],
    weekStart: 1,
    defaultReminders: [30],
    timeZone: safeTimeZone(timeZone),
    fixedZone: null,
    clock: { style: 'digital', hours: 'auto', zone: null },
    cities: DEFAULT_CITIES.map((c) => ({ ...c })),
    look: { theme: 'sky', backdrop: 'glow', compact: false, dates: 'auto' },
    worldCountries: [],
    emailReminders: false,
  };
}

/** The next moment to tell someone about special days, and which days, after `after`. */
export function nextSpecialDayReminder(
  p: CalendyPrefs,
  after: Date,
): { at: Date; days: { day: SpecialDay; daysBefore: number }[] } | null {
  const { scope, daysBefore, hour } = p.specialReminders;
  if (scope === 'off' || !daysBefore.length) return null;
  const today = calendyDate(after, p.timeZone);
  const hm = `${String(hour).padStart(2, '0')}:00`;
  const upcoming = specialDaysBetween(today, addDaysYmd(today, 120), p).filter(
    (d) => scope === 'all' || d.major,
  );
  for (let i = 0; i <= 106; i++) {
    const date = addDaysYmd(today, i);
    const at = calendyInstant(date, hm, p.timeZone);
    if (at <= after) continue;
    const days = daysBefore
      .flatMap((b) =>
        upcoming
          .filter((d) => d.date === addDaysYmd(date, b))
          .map((day) => ({ day, daysBefore: b })),
      )
      .sort((a, b) => a.daysBefore - b.daysBefore);
    if (days.length) return { at, days };
  }
  return null;
}

/** GET /v1/calendy: everything of yours; occurrences are worked out on the device. */
export interface CalendyState {
  events: CalendyEvent[];
  prefs: CalendyPrefs;
}
export interface CalendyChangedEvent {
  /** `world`: a shared event was published, changed or cancelled, or something on it changed. */
  scope: 'events' | 'prefs' | 'seasons' | 'world';
  /** For `world`: which one. */
  eventId?: string;
}
