import {
  addDays,
  dayDiff,
  startOfDayIn,
  type HubMetricValue,
  type ResolvedPeriod,
} from '@sampledge/contracts';
import type { Span } from './hub-types.js';

/** Local day and hour of an instant. One formatter per zone: making one is the slow part. */
const formats = new Map<string, Intl.DateTimeFormat>();
export function localTime(at: Date, tz: string): { day: string; hour: number } {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
    });
    if (formats.size > 200) formats.clear();
    formats.set(tz, f);
  }
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(at)) p[x.type] = x.value;
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

export function spanOf(range: ResolvedPeriod, tz: string): Span {
  return {
    tz,
    range,
    start: startOfDayIn(range.compareFrom, tz),
    current: startOfDayIn(range.from, tz),
    end: startOfDayIn(addDays(range.to, 1), tz),
  };
}

/** Adds things up per day, for the period and the one it is compared with. */
export class Tally {
  readonly now: number[];
  readonly before: number[];
  constructor(private readonly r: ResolvedPeriod) {
    this.now = Array<number>(r.days).fill(0);
    this.before = Array<number>(dayDiff(r.compareFrom, r.compareTo) + 1).fill(0);
  }
  add(day: string, n = 1) {
    if (!n) return;
    const r = this.r;
    if (day >= r.from && day <= r.to) this.now[dayDiff(r.from, day)]! += n;
    else if (day >= r.compareFrom && day <= r.compareTo)
      this.before[dayDiff(r.compareFrom, day)]! += n;
  }
  get total() {
    return this.now.reduce((a, b) => a + b, 0);
  }
  get totalBefore() {
    return this.before.reduce((a, b) => a + b, 0);
  }
  value(): HubMetricValue {
    return {
      value: this.total,
      previous: this.totalBefore,
      series: this.now,
      previousSeries: this.before,
    };
  }
}

export const only = (value: number | null, previous: number | null = null): HubMetricValue => ({
  value,
  previous,
});
export const share = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
export const ratio = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 10) / 10 : null);
export const emptyGrid = () => Array.from({ length: 7 }, () => Array<number>(24).fill(0));
