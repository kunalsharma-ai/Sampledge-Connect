import { z } from 'zod';
import { healthModuleLabel, healthTime } from './platform-health.js';

/**
 * Health alerts (docs/monitoring.md → Health alerts): the console watches the health figures
 * every minute and tells console admins when something is wrong, and when it is over.
 */

export const HEALTH_ALERT_KINDS = ['errors', 'slow', 'jobs', 'cache', 'down', 'screens'] as const;
export type HealthAlertKind = (typeof HEALTH_ALERT_KINDS)[number];

/** What each rule watches, with the smallest and largest limit it accepts. */
export const HEALTH_ALERT_INFO: Record<
  HealthAlertKind,
  { label: string; description: string; unit: string; min: number; max: number; limit: number }
> = {
  errors: {
    label: 'Failing requests',
    description: 'A part of SampConnect where this share of requests failed on our side.',
    unit: '%',
    min: 1,
    max: 100,
    limit: 5,
  },
  slow: {
    label: 'Slow answers',
    description: 'A part of SampConnect where 5% of the requests took longer than this.',
    unit: 'ms',
    min: 200,
    max: 5000,
    limit: 3000,
  },
  jobs: {
    label: 'Background jobs',
    description: 'A background job (reminders, clean-up, sending) that failed this many times.',
    unit: 'failures',
    min: 1,
    max: 1000,
    limit: 3,
  },
  cache: {
    label: 'Live updates',
    description: 'The cache, which live updates need, was away for this long.',
    unit: 'min',
    min: 1,
    max: 60,
    limit: 3,
  },
  down: {
    label: 'Unavailable',
    description:
      'SampConnect or its database was away for this long. You hear about it once it is back.',
    unit: 'min',
    min: 2,
    max: 720,
    limit: 5,
  },
  screens: {
    label: 'Errors on people’s screens',
    description: 'The web, phone and desktop apps reported this many errors together.',
    unit: 'errors',
    min: 1,
    max: 10_000,
    limit: 50,
  },
};

/** How far back the rules look, in minutes. */
export const HEALTH_ALERT_WINDOWS = [10, 15, 30, 60] as const;

const rule = (k: HealthAlertKind) => {
  const i = HEALTH_ALERT_INFO[k];
  return z.object({ on: z.boolean(), limit: z.number().int().min(i.min).max(i.max) });
};

export const HealthAlertSettingsSchema = z.object({
  /** Watching at all. */
  on: z.boolean(),
  windowMinutes: z.union(HEALTH_ALERT_WINDOWS.map((w) => z.literal(w))),
  /** Fewer requests than this in the window say nothing (errors and slow). */
  minRequests: z.number().int().min(5).max(10_000),
  rules: z.object({
    errors: rule('errors'),
    slow: rule('slow'),
    jobs: rule('jobs'),
    cache: rule('cache'),
    down: rule('down'),
    screens: rule('screens'),
  }),
  email: z.boolean(),
  /** Also email when a problem is over. */
  emailWhenOver: z.boolean(),
  /** Console admins who get the emails; null = every Console Admin and Console Manager. */
  recipients: z.array(z.string().max(64)).max(100).nullable(),
});
export type HealthAlertSettings = z.infer<typeof HealthAlertSettingsSchema>;

export const DEFAULT_HEALTH_ALERT_SETTINGS: HealthAlertSettings = {
  on: true,
  windowMinutes: 15,
  minRequests: 30,
  rules: Object.fromEntries(
    HEALTH_ALERT_KINDS.map((k) => [k, { on: true, limit: HEALTH_ALERT_INFO[k].limit }]),
  ) as HealthAlertSettings['rules'],
  email: true,
  emailWhenOver: true,
  recipients: null,
};

export interface HealthAlert {
  id: string;
  kind: HealthAlertKind;
  /** The part of the app (errors, slow) or the job (jobs). */
  subject: string | null;
  open: boolean;
  startedAt: string;
  endedAt: string | null;
  /** The latest and the worst value, in the rule's unit. */
  value: number;
  worst: number;
  /** The limit it went over. */
  limit: number;
  /** The console admin who said "I'm on it". */
  takenBy: { name: string; at: string } | null;
  /** How many admins were emailed (null = email off or not set up). */
  emailed: number | null;
}

/** GET /v1/platform/health/alerts */
export interface HealthAlertsView {
  settings: HealthAlertSettings;
  /** Email can be sent (Platform configuration → Integrations → Email). */
  emailReady: boolean;
  /** Who can get the emails. */
  admins: { userId: string; name: string; email: string; byDefault: boolean }[];
  open: HealthAlert[];
  /** Problems that are over, newest first. */
  past: HealthAlert[];
}

/** "Calls: 22% of requests failed (limit 5%)", in the console and in the emails. */
export function healthAlertText(
  a: Pick<HealthAlert, 'kind' | 'subject' | 'worst' | 'limit'>,
): string {
  const n = a.worst.toLocaleString('en');
  switch (a.kind) {
    case 'errors':
      return `${healthModuleLabel(a.subject ?? '')}: ${n}% of requests failed (limit ${a.limit}%)`;
    case 'slow':
      return `${healthModuleLabel(a.subject ?? '')}: slow, 5% took ${healthTime(a.worst)} or longer (limit ${healthTime(a.limit)})`;
    case 'jobs':
      return `Background job ${a.subject} failed ${n} times (limit ${a.limit})`;
    case 'cache':
      return `Live updates: the cache was away for ${n} min (limit ${a.limit} min)`;
    case 'down':
      return `SampConnect was unavailable for ${n} min (limit ${a.limit} min)`;
    case 'screens':
      return `${n} errors on people’s screens (limit ${a.limit})`;
  }
}
