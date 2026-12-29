import { z } from 'zod';
import { ClientIdSchema } from './ids.js';

// ─── Status duration, expiry and the live countdown ──────────────────────────
//
// Every status disappears at its `expiresAt` (UTC, set by the server). 24 hours unless the
// author picks another length or an exact date and time; afterwards the author can extend,
// shorten, or go back to 24 hours. The server is the only clock that decides: apps count down
// from the server's `expiresAt` using the server time offset (`clockOffsetMs`), never the
// device clock alone. Docs: docs/network.md → Status updates → Duration and countdown.

/** Every status lasts 24 hours unless its author chooses otherwise. */
export const DEFAULT_STATUS_HOURS = 24;
/** Longest life of a status, from when it was posted (an organization may allow less). */
export const STATUS_MAX_HOURS = 24 * 7;
/** A new or changed expiry must be at least this far ahead (to end it now, delete it). */
export const STATUS_MIN_LEAD_MS = 60_000;
/** "Expiring soon" goes out this long before the end... */
export const STATUS_EXPIRING_SOON_MS = 30 * 60_000;
/** ...and only for statuses that last at least this long (a 1-hour status needs no reminder). */
export const STATUS_EXPIRING_SOON_MIN_LIFE_MS = 3 * 3_600_000;
/**
 * Expired statuses are kept (never shown, never served) this long so the sweep can mark them
 * expired and tell everyone's devices, then the database removes them.
 */
export const STATUS_PURGE_GRACE_SECONDS = 3600;

export interface StatusDurationPreset {
  hours: number;
  label: string;
  short: string;
}

/** The lengths offered when posting (custom date and time comes after these). */
export const STATUS_DURATION_PRESETS: readonly StatusDurationPreset[] = [
  { hours: 1, label: '1 hour', short: '1h' },
  { hours: 3, label: '3 hours', short: '3h' },
  { hours: 6, label: '6 hours', short: '6h' },
  { hours: 12, label: '12 hours', short: '12h' },
  { hours: 24, label: '24 hours', short: '24h' },
  { hours: 48, label: '48 hours', short: '48h' },
  { hours: 72, label: '72 hours', short: '72h' },
  { hours: 168, label: '7 days', short: '7d' },
];

/** Quick changes for a published status (minus = shorten). */
export const STATUS_ADJUST_STEPS_HOURS: readonly number[] = [1, 3, 6, 12, 24];

/**
 * PUT /v1/network/statuses/:id/expiry — the new end time (absolute, so a retried or queued
 * change lands the same way twice). The author may extend or shorten; a platform moderator may
 * only shorten. An expired status can't be brought back: post it again.
 */
export const SetStatusExpirySchema = z.object({
  clientActionId: ClientIdSchema.optional(),
  expiresAt: z.string().datetime({ offset: true }),
});
export type SetStatusExpiry = z.input<typeof SetStatusExpirySchema>;

/** Your status reminders (GET/PUT /v1/network/status-settings). */
export const StatusAlertsSchema = z.object({
  /** Once, 30 minutes before a status of 3 hours or more ends. */
  expiringSoon: z.boolean().default(true),
  /** When a status has ended. Off by default (it just disappears). */
  expired: z.boolean().default(false),
  /** When someone else (a moderator) changed how long your status lasts. */
  durationUpdated: z.boolean().default(true),
  /**
   * People see that you looked at their status. Off: the view counts, without your name. A like or
   * a reaction is always yours.
   */
  showViews: z.boolean().default(true),
});
export type StatusAlerts = z.infer<typeof StatusAlertsSchema>;
export const DEFAULT_STATUS_ALERTS: StatusAlerts = StatusAlertsSchema.parse({});

/** Clamp an organization's maximum to what the platform allows. */
export function statusMaxHours(orgMax?: number | null): number {
  if (!orgMax || !Number.isFinite(orgMax)) return STATUS_MAX_HOURS;
  return Math.max(1, Math.min(STATUS_MAX_HOURS, Math.floor(orgMax)));
}

/** The latest a status posted at `createdAt` may last until. */
export function statusLatestEnd(createdAtMs: number, maxHours = STATUS_MAX_HOURS): number {
  return createdAtMs + statusMaxHours(maxHours) * 3_600_000;
}

/**
 * When a new status ends: an exact time if chosen, otherwise now + hours. Returns the time, or
 * the reason it can't be used.
 */
export function resolveStatusExpiry(
  nowMs: number,
  choice: { expiresInHours?: number | null; expiresAt?: string | null },
  maxHours = STATUS_MAX_HOURS,
): { ok: true; at: number } | { ok: false; error: string } {
  const max = statusMaxHours(maxHours);
  let at: number;
  if (choice.expiresAt) {
    at = Date.parse(choice.expiresAt);
    if (!Number.isFinite(at)) return { ok: false, error: 'That end time isn’t a valid date' };
  } else {
    const h = choice.expiresInHours ?? DEFAULT_STATUS_HOURS;
    if (h > max)
      return { ok: false, error: `Statuses can last up to ${statusDurationLabel(max * 60)}` };
    at = nowMs + h * 3_600_000;
  }
  if (at < nowMs + STATUS_MIN_LEAD_MS)
    return { ok: false, error: 'Pick an end time at least a minute from now' };
  // A few seconds of leeway for the trip from the app to the server.
  if (at > statusLatestEnd(nowMs, max) + 5 * 60_000)
    return { ok: false, error: `Statuses can last up to ${statusDurationLabel(max * 60)}` };
  return { ok: true, at: Math.min(at, statusLatestEnd(nowMs, max)) };
}

/**
 * Whether a published status may move to `targetMs`. `reduceOnly` is for moderators. Returns
 * null when allowed, or the reason.
 */
export function checkStatusExpiryChange(input: {
  nowMs: number;
  createdAtMs: number;
  currentMs: number;
  targetMs: number;
  maxHours?: number;
  reduceOnly?: boolean;
}): string | null {
  const { nowMs, createdAtMs, currentMs, targetMs } = input;
  if (!Number.isFinite(targetMs)) return 'That end time isn’t a valid date';
  if (currentMs <= nowMs) return 'This status has already ended. Post it again to share it.';
  if (targetMs < nowMs + STATUS_MIN_LEAD_MS)
    return 'Pick an end time at least a minute from now (or delete the status)';
  if (input.reduceOnly && targetMs > currentMs) return 'You can only shorten this status';
  const latest = statusLatestEnd(createdAtMs, input.maxHours);
  if (targetMs > latest + 1000)
    return `A status can last up to ${statusDurationLabel(statusMaxHours(input.maxHours) * 60)} after it was posted`;
  return null;
}

/** "24 hours", "7 days", "1 day 6 hours", "45 minutes". */
export function statusDurationLabel(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (m < 60) return plural(Math.max(1, m), 'minute');
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d === 0) return mm ? `${plural(h, 'hour')} ${plural(mm, 'minute')}` : plural(h, 'hour');
  // Up to 3 days: in hours when whole (48 hours, 72 hours), like the presets.
  if (d < 3 && mm === 0 && h === 0) return plural(d * 24, 'hour');
  return h ? `${plural(d, 'day')} ${plural(h, 'hour')}` : plural(d, 'day');
}

/**
 * The corner countdown: "2d 4h", "23h 45m", "45m", "59s". Minutes round down so the clock
 * never promises more than is left; under a minute it counts seconds.
 */
export function formatStatusCountdown(msLeft: number): string {
  if (msLeft <= 0) return '0s';
  const s = Math.floor(msLeft / 1000);
  if (s < 60) return `${Math.max(1, s)}s`;
  const totalMin = Math.floor(s / 60);
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const rh = h % 24;
    return rh ? `${d}d ${rh}h` : `${d}d`;
  }
  return `${h}h ${m}m`;
}

/** Words for screen readers: "23 hours 45 minutes remaining". */
export function statusCountdownSpoken(msLeft: number): string {
  if (msLeft <= 0) return 'Ended';
  if (msLeft < 60_000) {
    const s = Math.max(1, Math.floor(msLeft / 1000));
    return `${s} second${s === 1 ? '' : 's'} remaining`;
  }
  return `${statusDurationLabel(Math.floor(msLeft / 60_000))} remaining`;
}

export type StatusTimerTone = 'normal' | 'warning' | 'critical';

/**
 * The timer turns amber when little is left (under an hour; for a short status a quarter of
 * it, but at least the last 15 minutes)
 * and red in the last minutes (10; for a short status a tenth of it, but at least 5).
 */
export function statusTimerTone(msLeft: number, totalMs: number): StatusTimerTone {
  const total = Math.max(totalMs, 1);
  if (msLeft <= Math.min(10 * 60_000, Math.max(total * 0.1, 5 * 60_000))) return 'critical';
  if (msLeft <= Math.min(3_600_000, Math.max(total * 0.25, 15 * 60_000))) return 'warning';
  return 'normal';
}

/**
 * How long until the countdown text next changes, so a timer re-renders once a minute (once a
 * second only in the last two minutes), with no polling of the server.
 */
export function countdownTickMs(msLeft: number): number {
  if (msLeft <= 120_000) return 1000;
  const intoMinute = msLeft % 60_000;
  return Math.min(60_000, Math.max(250, intoMinute + 50));
}

/**
 * Server time minus device time, from a response that carries the server's clock: the middle
 * of the request is taken as the moment the server answered. Add it to Date.now().
 */
export function clockOffsetMs(serverIso: string, sentAtMs: number, receivedAtMs: number): number {
  const server = Date.parse(serverIso);
  if (!Number.isFinite(server)) return 0;
  return Math.round(server - (sentAtMs + receivedAtMs) / 2);
}

/** Still up at this (server-corrected) moment. */
export function isStatusLive(s: { expiresAt: string }, nowMs: number): boolean {
  return Date.parse(s.expiresAt) > nowMs;
}

/** Length the author chose (or set later), in minutes. */
export function statusDurationMinutes(s: {
  createdAt: string;
  expiresAt: string;
  durationMinutes?: number | null;
}): number {
  if (s.durationMinutes) return s.durationMinutes;
  return Math.round((Date.parse(s.expiresAt) - Date.parse(s.createdAt)) / 60_000);
}

/**
 * The feed as it should look at `nowMs`: anything past its end is gone even if the copy is
 * cached or the server hasn't said so yet (an offline device never keeps showing it).
 */
export function liveStatusFeed<
  S extends { expiresAt: string },
  P extends { statuses: S[]; unseen: number; latestAt?: string },
  F extends { mine: S[]; people: P[] },
>(feed: F, nowMs: number, unseen: (s: S) => boolean): F {
  const keep = (list: S[]) => list.filter((s) => isStatusLive(s, nowMs));
  const mine = keep(feed.mine);
  let changed = mine.length !== feed.mine.length;
  const people: P[] = [];
  for (const p of feed.people) {
    const statuses = keep(p.statuses);
    if (statuses.length !== p.statuses.length) changed = true;
    if (statuses.length === 0) continue;
    people.push(
      statuses.length === p.statuses.length
        ? p
        : { ...p, statuses, unseen: statuses.filter(unseen).length },
    );
  }
  return changed ? { ...feed, mine, people } : feed;
}

/** Earliest end among these, to schedule the next prune (null when none). */
export function nextStatusEnd(feed: {
  mine: { expiresAt: string }[];
  people: { statuses: { expiresAt: string }[] }[];
}): number | null {
  let next: number | null = null;
  for (const s of [...feed.mine, ...feed.people.flatMap((p) => p.statuses)]) {
    const t = Date.parse(s.expiresAt);
    if (Number.isFinite(t) && (next === null || t < next)) next = t;
  }
  return next;
}

/** "Today 18:30", "Tomorrow 09:00", "Wed 24 Dec, 14:00", in the device's time zone. */
export function statusEndLabel(
  expiresAtMs: number,
  nowMs: number,
  opts: { hour12?: boolean; timeZone?: string; locale?: string } = {},
): string {
  const tz = opts.timeZone;
  const time = new Intl.DateTimeFormat(opts.locale ?? 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: opts.hour12 ?? false,
    timeZone: tz,
  }).format(expiresAtMs);
  const day = (ms: number) =>
    new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: tz,
    }).format(ms);
  const d = day(expiresAtMs);
  if (d === day(nowMs)) return `Today ${time}`;
  if (d === day(nowMs + 86_400_000)) return `Tomorrow ${time}`;
  const date = new Intl.DateTimeFormat(opts.locale ?? 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: tz,
  }).format(expiresAtMs);
  return `${date}, ${time}`;
}

/** Value for an <input type="datetime-local"> in the device's zone ("2026-12-24T18:30"). */
export function toLocalInputValue(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
