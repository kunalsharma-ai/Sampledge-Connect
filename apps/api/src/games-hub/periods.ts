/** Shared UTC period helpers for the Games hub (no service imports, avoids DI cycles). */
const DAY_MS = 86_400_000;

/** Monday 00:00 UTC of this week. */
export function startOfWeek(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x;
}
export function startOfMonth(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}
/** Current and best runs of consecutive days (YYYY-MM-DD). */
export function streakOf(
  days: string[],
  today = new Date().toISOString().slice(0, 10),
): { current: number; best: number } {
  const set = new Set(days);
  const sorted = [...set].sort();
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of sorted) {
    const t = Date.parse(`${d}T00:00:00Z`);
    run = prev !== null && t - prev === DAY_MS ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  let current = 0;
  let cursor = Date.parse(`${today}T00:00:00Z`);
  if (!set.has(today)) cursor -= DAY_MS; // today not played yet: yesterday's run still counts
  while (set.has(new Date(cursor).toISOString().slice(0, 10))) {
    current++;
    cursor -= DAY_MS;
  }
  return { current, best };
}
