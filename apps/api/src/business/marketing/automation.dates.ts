import { safeTimeZone, zonedParts, zonedTime, type WorkflowTrigger } from '@sampledge/contracts';

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const at = (y: number, m: number, d: number, hour: number, minute: number, tz: string) =>
  new Date(zonedTime(y, m, d, hour, tz).getTime() + minute * 60_000);

/** When a dated trigger starts next after `now`, by the clock of the business. null = never. */
export function nextFire(
  t: Pick<WorkflowTrigger, 'type' | 'at' | 'repeat' | 'time'>,
  timezone: string | null | undefined,
  now: Date,
): Date | null {
  const tz = safeTimeZone(timezone);
  const today = zonedParts(now, tz);
  if (t.type === 'yearly_date') {
    const [h, min] = t.time.split(':').map(Number) as [number, number];
    for (const plus of [0, 1]) {
      const d = new Date(Date.UTC(today.year, today.month - 1, today.day + plus));
      const next = at(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), h, min, tz);
      if (next > now) return next;
    }
    return null;
  }
  if (t.type !== 'date' || !t.at) return null;
  const first = new Date(t.at);
  if (first > now) return first;
  if (t.repeat === 'none') return null;
  const f = zonedParts(first, tz);
  if (t.repeat === 'month') {
    for (let k = 0; k < 3; k++) {
      const m0 = today.month - 1 + k;
      const y = today.year + Math.floor(m0 / 12);
      const m = (m0 % 12) + 1;
      const next = at(y, m, Math.min(f.day, daysIn(y, m)), f.hour, f.minute, tz);
      if (next > now) return next;
    }
    return null;
  }
  const weekday = new Date(Date.UTC(f.year, f.month - 1, f.day)).getUTCDay();
  for (let k = 0; k < 9; k++) {
    const d = new Date(Date.UTC(today.year, today.month - 1, today.day + k));
    if (t.repeat === 'week' && d.getUTCDay() !== weekday) continue;
    const next = at(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), f.hour, f.minute, tz);
    if (next > now) return next;
  }
  return null;
}

/** "-MM-DD" endings of the dates that are `daysBefore` days after this day (29 February too). */
export function dateFrom(
  day: Date,
  timezone: string | null | undefined,
  daysBefore: number,
): string[] {
  const p = zonedParts(day, safeTimeZone(timezone));
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + daysBefore));
  const md = `-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  return md === '-02-28' && daysIn(d.getUTCFullYear(), 2) === 28 ? [md, '-02-29'] : [md];
}
