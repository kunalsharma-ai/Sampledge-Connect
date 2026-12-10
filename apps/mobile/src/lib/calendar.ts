import {
  CALENDAR_STATUS_LABELS,
  calendarCategories,
  calendarStatus,
  type CalendarBlock,
  type CalendarDisplayStatus,
  type Meeting,
} from '@sampledge/contracts';
import { addDays, dayKey, startOfDay } from './time';

export { CALENDAR_STATUS_LABELS, calendarStatus };

/** The status colours Kunal asked for (same on web): green, yellow, blue, red, orange, grey. */
export const STATUS_COLOR: Record<CalendarDisplayStatus, string> = {
  confirmed: '#22C55E',
  pending: '#EAB308',
  completed: '#3B82F6',
  cancelled: '#EF4444',
  rescheduled: '#F97316',
  missed: '#94A3B8',
};

export function categoryOf(m: Pick<Meeting, 'calendar'>) {
  const id = m.calendar?.category ?? 'general';
  return calendarCategories().find((c) => c.id === id) ?? { id, label: id, color: '#3B82F6' };
}

/** `/v1/schedule/feed?...` for a range (filters left to the screen). */
export function feedPath(from: Date, to: Date): string {
  return `/v1/schedule/feed?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
}

export function statsPath(from: Date, to: Date): string {
  return `/v1/schedule/stats?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
}

/** The 6×7 days of a month grid, starting on Monday. */
export function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const lead = (first.getDay() + 6) % 7;
  const start = addDays(first, -lead);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function monthRange(month: Date): { from: Date; to: Date } {
  const grid = monthGrid(month);
  return { from: startOfDay(grid[0]!), to: addDays(startOfDay(grid[41]!), 1) };
}

/** Does a meeting match the search and the status filter? */
export function matches(m: Meeting, q: string, status: CalendarDisplayStatus | null): boolean {
  if (status && calendarStatus(m) !== status) return false;
  const s = q.trim().toLowerCase();
  if (!s) return true;
  const c = m.calendar?.client;
  return [m.title, c?.name, c?.company, c?.email, categoryOf(m).label]
    .filter(Boolean)
    .some((x) => x!.toLowerCase().includes(s));
}

export type AgendaItem =
  { kind: 'meeting'; at: string; m: Meeting } | { kind: 'block'; at: string; b: CalendarBlock };

/** Meetings and blocks grouped by local day, soonest first. */
export function agenda(events: Meeting[], blocks: CalendarBlock[]): [string, AgendaItem[]][] {
  const items: AgendaItem[] = [
    ...events.map((m) => ({ kind: 'meeting' as const, at: m.startsAt, m })),
    ...blocks.map((b) => ({ kind: 'block' as const, at: b.startsAt, b })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const groups = new Map<string, AgendaItem[]>();
  for (const it of items) {
    const k = dayKey(new Date(it.at));
    groups.set(k, [...(groups.get(k) ?? []), it]);
  }
  return [...groups.entries()];
}
