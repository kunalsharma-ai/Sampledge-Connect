import type { CalendarPrefs, WorkingHours } from '@sampledge/contracts';
import { hhmmToMinutes, localParts, zonedToUtc } from '../meetings/time.js';

export type Range = [number, number]; // minutes since local midnight, end exclusive

const pad = (n: number) => String(n).padStart(2, '0');
export const localDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Subtracts `cut` ranges from `ranges`. */
export function subtract(ranges: Range[], cut: Range[]): Range[] {
  let out = ranges.slice();
  for (const [cs, ce] of cut) {
    const next: Range[] = [];
    for (const [s, e] of out) {
      if (ce <= s || cs >= e) next.push([s, e]);
      else {
        if (cs > s) next.push([s, cs]);
        if (ce < e) next.push([ce, e]);
      }
    }
    out = next;
  }
  return out;
}

export interface PersonAvailability {
  hours: WorkingHours;
  prefs: CalendarPrefs | null;
}

/**
 * Bookable ranges (local minutes) on one local date: the date's override, else the weekday's
 * working hours; nothing on a holiday; breaks cut out.
 */
export function dayRanges(
  a: PersonAvailability,
  date: { year: number; month: number; day: number; weekday: number },
): Range[] {
  const key = localDate(date.year, date.month, date.day);
  const p = a.prefs;
  if (p?.holidays.some((h) => h.date === key)) return [];
  const override = p?.overrides.find((o) => o.date === key);
  const base: Range[] = override
    ? override.ranges.map((r) => [hhmmToMinutes(r.start), hhmmToMinutes(r.end)])
    : a.hours.days
        .filter((d) => d.day === date.weekday)
        .map((d) => [hhmmToMinutes(d.start), hhmmToMinutes(d.end)]);
  const breaks: Range[] = (p?.breaks ?? [])
    .filter((b) => b.day === null || b.day === date.weekday)
    .map((b) => [hhmmToMinutes(b.start), hhmmToMinutes(b.end)]);
  return subtract(base, breaks).filter(([s, e]) => e > s);
}

/** Whether [s, e) (UTC ms) falls inside one bookable range of that person's local day. */
export function availabilityFor(a: PersonAvailability) {
  const cache = new Map<string, Range[]>();
  return (s: number, e: number): boolean => {
    const tz = a.hours.timeZone;
    const x = localParts(s, tz);
    const y = localParts(e - 1, tz);
    if (x.year !== y.year || x.month !== y.month || x.day !== y.day) return false;
    const key = localDate(x.year, x.month, x.day);
    let ranges = cache.get(key);
    if (!ranges) {
      ranges = dayRanges(a, x);
      cache.set(key, ranges);
    }
    const endMin = y.minutes + 1;
    return ranges.some(([rs, re]) => rs <= x.minutes && endMin <= re);
  };
}

/** A person's holidays as UTC instants (whole local days), for the calendar and busy times. */
export function holidayInstants(a: PersonAvailability, from: number, to: number) {
  const out: { date: string; label: string; startsAt: Date; endsAt: Date }[] = [];
  for (const h of a.prefs?.holidays ?? []) {
    const [y, m, d] = h.date.split('-').map(Number) as [number, number, number];
    const s = zonedToUtc(y, m, d, 0, a.hours.timeZone);
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    const e = zonedToUtc(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate(),
      0,
      a.hours.timeZone,
    );
    if (s < to && e > from)
      out.push({ date: h.date, label: h.label, startsAt: new Date(s), endsAt: new Date(e) });
  }
  return out;
}

/** The local date (YYYY-MM-DD) of an instant in a zone. */
export function dateKey(ts: number, tz: string) {
  const p = localParts(ts, tz);
  return localDate(p.year, p.month, p.day);
}

/** The local Monday (YYYY-MM-DD) of the week an instant falls in, for weekly limits. */
export function weekKey(ts: number, tz: string) {
  const p = localParts(ts, tz);
  const back = (p.weekday + 6) % 7;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day - back));
  return localDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
