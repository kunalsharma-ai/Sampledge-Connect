import { z } from 'zod';

/**
 * System health over time (docs/monitoring.md → System health in the console): how each part of
 * SampConnect answered, hour by hour, and how much it was used, day by day. Counts and times
 * only: never who did something, what was written or what a file is called.
 */

export const HEALTH_RANGES = ['24h', '7d', '30d'] as const;
export type HealthRange = (typeof HEALTH_RANGES)[number];
export const HEALTH_RANGE_HOURS: Record<HealthRange, number> = {
  '24h': 24,
  '7d': 7 * 24,
  '30d': 30 * 24,
};
export const PlatformHealthQuerySchema = z.object({ range: z.enum(HEALTH_RANGES).default('24h') });

/** The parts of the app problems are reported under, by their API address (first match wins). */
export const HEALTH_MODULES = [
  { id: 'calls', label: 'Calls', match: /^(calls|recordings|call-records|call-notes|minutes)\b/ },
  { id: 'files', label: 'Files & uploads', match: /^(attachments|uploads|files|file-|storage)/ },
  { id: 'vault', label: 'Vault', match: /^vault\b/ },
  { id: 'journey', label: 'My Journey', match: /^journey\b/ },
  { id: 'games', label: 'Games', match: /^(games|game-|rewards|streaks)/ },
  { id: 'brain', label: 'Brain Arena', match: /^brain\b/ },
  { id: 'knowledge', label: 'Knowledge Hub', match: /^knowledge\b/ },
  {
    id: 'calendar',
    label: 'Calendar & meetings',
    match: /^(calendar|calendy|meetings|book|m\b|guest)/,
  },
  {
    id: 'work',
    label: 'Tasks & projects',
    match: /^(tasks|approvals|approval-|boards|projects|work\b)/,
  },
  { id: 'search', label: 'Find', match: /^search\b/ },
  { id: 'alerts', label: 'Alert & push', match: /^(notification|push\b)/ },
  { id: 'signin', label: 'Sign-in', match: /^(auth|oidc|devices|sync)\b/ },
  {
    id: 'social',
    label: 'Social',
    match: /^(network|social-|studio|profiles|scan|avatar|celebrations|greetings)/,
  },
  { id: 'ai', label: 'AI & translation', match: /^(ai|translation)\b/ },
  { id: 'business', label: 'Business & inbox', match: /^(business|inbox|connectors)\b/ },
  { id: 'integrations', label: 'Integrations & partners', match: /^(integration|apps|partner)/ },
  {
    id: 'admin',
    label: 'Administration',
    match: /^(admin|billing|branding|compliance|analytics|audit-|workspace|support|system\b)/,
  },
  { id: 'console', label: 'Console', match: /^(platform|console)\b/ },
  {
    id: 'chat',
    label: 'Chat',
    match:
      /^(conversations|messages|message-|scheduled-|bookmarks|personal-space|reminders|chat-|gifs|link-preview|group-invites|recently-deleted|presence|schedule)/,
  },
  { id: 'other', label: 'Profile, settings & other', match: /^/ },
] as const;
export type HealthModuleId = (typeof HEALTH_MODULES)[number]['id'];

/** The part of the app an API address belongs to (`/api/v1/conversations/:id/calls` → calls). */
export function healthModuleOf(route: string): HealthModuleId {
  const path = route.replace(/^\/?(api\/)?(v1\/)?/, '');
  // Actions inside a chat, call or message belong to what they do.
  const inside = /^(?:conversations|messages)\/:\w+\/(calls|games?|minutes)\b/.exec(path)?.[1];
  if (inside) return inside.startsWith('game') ? 'games' : 'calls';
  return HEALTH_MODULES.find((m) => m.match.test(path))!.id;
}
export const healthModuleLabel = (id: string) =>
  HEALTH_MODULES.find((m) => m.id === id)?.label ?? id;

/** When a part of the app is called slow or failing. */
export const HEALTH_LIMITS = {
  /** Fewer requests than this say nothing about a part of the app. */
  minRequests: 20,
  /** Share of requests that failed on our side. */
  errorRate: 0.02,
  /** 95 of 100 requests were faster than this. */
  p95Ms: 1500,
} as const;

export interface HealthFigures {
  requests: number;
  /** Requests that failed on our side (5xx). */
  errors: number;
  /**
   * Average and 95th percentile in ms. File transfers aren't timed (they are as slow as the
   * person's connection), so a part that only did those has none.
   */
  avgMs: number | null;
  p95Ms: number | null;
}

export type HealthState = 'ok' | 'slow' | 'failing';
/** AI answers take as long as the model needs, so time says nothing about their health. */
const NOT_TIMED: readonly string[] = ['ai'];
export const healthIsTimed = (module: string) => !NOT_TIMED.includes(module);
export function healthStateOf(f: HealthFigures, module?: string): HealthState {
  if (f.requests < HEALTH_LIMITS.minRequests) return 'ok';
  if (f.errors / f.requests >= HEALTH_LIMITS.errorRate) return 'failing';
  if (module && !healthIsTimed(module)) return 'ok';
  return (f.p95Ms ?? 0) >= HEALTH_LIMITS.p95Ms ? 'slow' : 'ok';
}

/** "1.2 s" or "85 ms"; a dash when nothing was timed. */
export const healthTime = (ms: number | null) =>
  ms === null ? '–' : ms < 1000 ? `${ms} ms` : `${Math.round(ms / 100) / 10} s`;

/** Share of requests that failed on our side: "0.4%", and "<0.1%" rather than a false zero. */
export function healthErrorShare(f: HealthFigures): string {
  if (!f.errors) return '0%';
  const share = (f.errors / f.requests) * 100;
  return share < 0.1 ? '<0.1%' : `${Math.round(share * 10) / 10}%`;
}

export interface PlatformHealthHistory {
  range: HealthRange;
  /** When recording began (null = nothing recorded yet). */
  since: string | null;
  totals: HealthFigures;
  /** The same length of time just before (null when it wasn't recorded). */
  before: HealthFigures | null;
  /** Oldest first; hours for a day, 6 hours for a week, days for a month. */
  series: (HealthFigures & { at: string })[];
  /** Parts of the app with requests in the range: failing first, then slow, then the busiest. */
  modules: (HealthFigures & {
    id: HealthModuleId;
    state: HealthState;
    before: HealthFigures | null;
  })[];
  availability: {
    /** Minutes with at least one API server and the database working, of those that passed. */
    percent: number | null;
    downMinutes: number;
    /** Minutes the cache (live updates) didn't answer. */
    cacheDownMinutes: number;
  };
  /** Background jobs that failed in the range, most failures first. */
  failedJobs: { job: string; failures: number }[];
  /** Errors on people's screens, by app. */
  appErrors: { web: number; phone: number; desktop: number };
  /** Most live connections at once, in the range. */
  peakConnections: number;
  /** The last 30 days, oldest first. `people` is null for days before recording began. */
  days: PlatformUsageDay[];
}

export interface PlatformUsageDay {
  /** YYYY-MM-DD (UTC). */
  day: string;
  /** Different people who used SampConnect that day, and in the 30 days up to it. */
  people: number | null;
  people30: number | null;
  messages: number;
  calls: number;
  games: number;
  uploads: number;
  uploadBytes: number;
  /** Files opened or downloaded. */
  filesOpened: number;
}
