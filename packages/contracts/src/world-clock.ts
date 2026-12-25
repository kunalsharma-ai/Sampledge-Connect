import { calendyDate } from './calendy.js';
import { daysBetweenYmd } from './special-days.js';

/**
 * The clocks of My Calendar (docs/global-calendar.md → Clock): one way to read the time in any
 * zone, so web and phone never disagree. Zones come from the device's own tables, which know
 * every summer-time change.
 */
export interface ZoneClock {
  /** As shown: 1–12 or 0–23, two digits when `hours` is 24. */
  hour: string;
  minute: string;
  second: string;
  /** AM or PM; null on a 24-hour clock. */
  period: 'AM' | 'PM' | null;
  h24: number;
  m: number;
  s: number;
  /** YYYY-MM-DD there. */
  date: string;
  /** 1–366. */
  dayOfYear: number;
  /** How much of the day has passed, 0–1. */
  progress: number;
  part: 'morning' | 'afternoon' | 'evening' | 'night';
}

const formats = new Map<string, Intl.DateTimeFormat>();
function parts(at: Date, zone: string) {
  let f = formats.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formats.set(zone, f);
  }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(at)) p[x.type] = Number(x.value);
  return p as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
}
const two = (n: number) => String(n).padStart(2, '0');

export function zoneClock(at: Date, zone: string, hours: '12' | '24'): ZoneClock {
  const p = parts(at, zone);
  const h24 = p.hour % 24;
  const date = `${p.year}-${two(p.month)}-${two(p.day)}`;
  return {
    hour: hours === '12' ? String(h24 % 12 || 12) : two(h24),
    minute: two(p.minute),
    second: two(p.second),
    period: hours === '12' ? (h24 < 12 ? 'AM' : 'PM') : null,
    h24,
    m: p.minute,
    s: p.second,
    date,
    dayOfYear: daysBetweenYmd(`${p.year}-01-01`, date) + 1,
    progress: (h24 * 3600 + p.minute * 60 + p.second) / 86_400,
    part:
      h24 >= 5 && h24 < 12
        ? 'morning'
        : h24 >= 12 && h24 < 17
          ? 'afternoon'
          : h24 >= 17 && h24 < 21
            ? 'evening'
            : 'night',
  };
}

/** Minutes ahead of UTC at that moment, summer time included. */
export function zoneOffsetMinutes(at: Date, zone: string): number {
  const p = parts(at, zone);
  const local = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  return Math.round((local - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** Summer time is on there now (its offset is above the year's lowest). */
export function isSummerTime(at: Date, zone: string): boolean {
  const y = at.getUTCFullYear();
  const lowest = Math.min(
    zoneOffsetMinutes(new Date(Date.UTC(y, 0, 1)), zone),
    zoneOffsetMinutes(new Date(Date.UTC(y, 6, 1)), zone),
  );
  return zoneOffsetMinutes(at, zone) > lowest;
}

/** The next change of the clocks within `days`, or null. */
export function nextClockChange(
  at: Date,
  zone: string,
  days = 30,
): { at: Date; minutes: number } | null {
  const now = zoneOffsetMinutes(at, zone);
  let lo = at.getTime();
  let hi = lo + days * 86_400_000;
  const later = zoneOffsetMinutes(new Date(hi), zone);
  if (later === now) return null;
  while (hi - lo > 60_000) {
    const mid = Math.floor((lo + hi) / 2);
    if (zoneOffsetMinutes(new Date(mid), zone) === now) lo = mid;
    else hi = mid;
  }
  return { at: new Date(Math.round(hi / 60_000) * 60_000), minutes: later - now };
}

/** "5½ hours ahead", "Same time", "3 hours behind": a city's clock against yours. */
export function zoneDifference(at: Date, zone: string, mine: string): string {
  const min = zoneOffsetMinutes(at, zone) - zoneOffsetMinutes(at, mine);
  if (!min) return 'Same time';
  const abs = Math.abs(min);
  const h = Math.floor(abs / 60);
  const rest = { 0: '', 15: '¼', 30: '½', 45: '¾' }[abs % 60];
  const text =
    rest === undefined
      ? `${h} h ${abs % 60} min`
      : `${h || !rest ? h : ''}${rest} ${abs > 60 ? 'hours' : 'hour'}`;
  return `${text} ${min > 0 ? 'ahead' : 'behind'}`;
}

/** "Tomorrow" or "Yesterday" when it is another day there; null on the same day. */
export function dayThere(at: Date, zone: string, mine: string): 'Tomorrow' | 'Yesterday' | null {
  const n = daysBetweenYmd(calendyDate(at, mine), calendyDate(at, zone));
  return n > 0 ? 'Tomorrow' : n < 0 ? 'Yesterday' : null;
}
