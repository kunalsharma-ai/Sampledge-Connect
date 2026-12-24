import { z } from 'zod';

/**
 * Analytics & Insights: your own performance in SampConnect Network, like Instagram Insights,
 * LinkedIn Analytics, the Facebook Professional Dashboard and X Analytics, in one place.
 *
 * Everything is computed from recorded events (`insight_events`, docs/insights.md). Nothing is
 * estimated or invented: a metric with no data is 0, and a percentage with nothing to compare
 * with is null (shown as "new" or "–").
 */

// ─── events ──────────────────────────────────────────────────────────────────

export const INSIGHT_EVENT_KINDS = [
  // Audience
  'follower.gained',
  'follower.lost',
  'connection.gained',
  'connection.lost',
  'connection.request_received',
  // Profile
  'profile.visit',
  'profile.impression',
  'profile.link_click',
  // Status updates
  'status.published',
  'status.view',
  'status.complete',
  'status.reaction',
  'status.comment',
  'status.reply',
  'status.share',
  // Posts (emitted by the posts feed)
  'post.published',
  'post.impression',
  'post.view',
  'post.video_watch',
  'post.reaction',
  'post.comment',
  'post.reply',
  'post.repost',
  'post.quote',
  'post.share',
  'post.save',
  'post.link_click',
] as const;
export type InsightEventKind = (typeof INSIGHT_EVENT_KINDS)[number];

export const INSIGHT_SUBJECT_TYPES = ['profile', 'status', 'post'] as const;
export type InsightSubjectType = (typeof INSIGHT_SUBJECT_TYPES)[number];

/** Interactions with your content that count as engagements. */
export const ENGAGEMENT_KINDS: readonly InsightEventKind[] = [
  'post.reaction',
  'post.comment',
  'post.reply',
  'post.repost',
  'post.quote',
  'post.share',
  'post.save',
  'post.link_click',
  'status.reaction',
  'status.comment',
  'status.reply',
  'status.share',
];

/** Times your content was shown: post impressions and status views. */
export const IMPRESSION_KINDS: readonly InsightEventKind[] = ['post.impression', 'status.view'];

/** Events a client may report (things only the screen can see). Everything else is server-side. */
export const CLIENT_INSIGHT_KINDS = [
  'post.impression',
  'post.view',
  'post.video_watch',
  'post.link_click',
  'post.share',
  'status.share',
  'status.complete',
  'profile.link_click',
] as const;
export type ClientInsightKind = (typeof CLIENT_INSIGHT_KINDS)[number];

/** Which profile link was opened, for `profile.link_click`. */
export const PROFILE_LINKS = [
  'website',
  'email',
  'phone',
  'message',
  'connect',
  'social',
  'other',
] as const;
export type ProfileLink = (typeof PROFILE_LINKS)[number];

export const ClientInsightEventSchema = z.object({
  /** Unique per event on the device: a replay of the same event is counted once. */
  clientEventId: z.string().min(8).max(64),
  kind: z.enum(CLIENT_INSIGHT_KINDS),
  subjectType: z.enum(INSIGHT_SUBJECT_TYPES),
  subjectId: z.string().min(1).max(64),
  /** Seconds watched, for post.video_watch. */
  value: z.number().min(0).max(3600).optional(),
  link: z.enum(PROFILE_LINKS).optional(),
  /** For social links: which network (e.g. "linkedin"). */
  network: z.string().max(32).optional(),
  /** When it happened on the device (clamped to the last 7 days on the server). */
  at: z.string().datetime().optional(),
});
export type ClientInsightEvent = z.infer<typeof ClientInsightEventSchema>;

export const ClientInsightBatchSchema = z.object({
  events: z.array(ClientInsightEventSchema).min(1).max(100),
});
export type ClientInsightBatch = z.infer<typeof ClientInsightBatchSchema>;

/** Minutes within which repeated impressions/views/visits by the same person count once. */
export const INSIGHT_SESSION_MINUTES = 30;

// ─── periods ─────────────────────────────────────────────────────────────────

export const INSIGHT_PERIODS = [
  'today',
  'yesterday',
  'last_7_days',
  'last_30_days',
  'this_week',
  'previous_week',
  'this_month',
  'previous_month',
  'this_quarter',
  'previous_quarter',
  'last_90_days',
  'last_6_months',
  'last_12_months',
  'this_year',
  'previous_year',
  'custom',
] as const;
export type InsightPeriod = (typeof INSIGHT_PERIODS)[number];

export const INSIGHT_PERIOD_LABEL: Record<InsightPeriod, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  last_7_days: 'Last 7 days',
  last_30_days: 'Last 30 days',
  this_week: 'This week',
  previous_week: 'Previous week',
  this_month: 'This month',
  previous_month: 'Previous month',
  this_quarter: 'This quarter',
  previous_quarter: 'Previous quarter',
  last_90_days: 'Last 90 days',
  last_6_months: 'Last 6 months',
  last_12_months: 'Last 12 months',
  this_year: 'This year',
  previous_year: 'Previous year',
  custom: 'Custom range',
};

/** The longest custom range, in days. */
export const INSIGHT_MAX_DAYS = 3 * 366;

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a date as YYYY-MM-DD');

export const InsightsQuerySchema = z.object({
  period: z.enum(INSIGHT_PERIODS).default('last_30_days'),
  /** Custom range, inclusive local days. */
  from: ymd.optional(),
  to: ymd.optional(),
  /** IANA zone: days, weeks and hours are counted in it. */
  tz: z.string().min(1).max(64).default('UTC'),
  /** 1 = weeks start on Monday (default), 0 = Sunday. */
  weekStartsOn: z.coerce.number().int().min(0).max(1).default(1),
});
export type InsightsQuery = z.input<typeof InsightsQuerySchema>;

export const InsightReportQuerySchema = InsightsQuerySchema.extend({
  format: z.enum(['pdf', 'xlsx', 'csv']).default('pdf'),
});

export interface ResolvedPeriod {
  period: InsightPeriod;
  label: string;
  /** Inclusive local days. */
  from: string;
  to: string;
  /** The period it is compared with (same length, just before, or the matching earlier period). */
  compareFrom: string;
  compareTo: string;
  /** How long it is, in days. */
  days: number;
}

/** YYYY-MM-DD arithmetic on calendar days (no time zone involved). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
const monthEnd = (day: string) => addDays(addMonths(monthStart(day), 1), -1);
function quarterStart(day: string) {
  const m = Number(day.slice(5, 7));
  return `${day.slice(0, 4)}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
}
const yearStart = (day: string) => `${day.slice(0, 4)}-01-01`;
function weekStart(day: string, weekStartsOn: number) {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((dow - weekStartsOn + 7) % 7));
}

/** Today's date (YYYY-MM-DD) in a time zone. */
export function todayIn(tz: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Whether `tz` is an IANA zone this runtime knows. */
export function isValidZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Offset of `tz` from UTC at an instant, in ms (positive east of Greenwich). */
function zoneOffset(t: number, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(t))
      .map((x) => [x.type, x.value]),
  ) as Record<string, string>;
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - (t - (t % 1000));
}

/** The instant a local day starts in `tz` (handles daylight saving changes). */
export function startOfDayIn(day: string, tz: string): Date {
  const guess = Date.parse(`${day}T00:00:00Z`);
  let t = guess - zoneOffset(guess, tz);
  // Second pass: the offset at the result may differ (a DST change on that day).
  t = guess - zoneOffset(t, tz);
  return new Date(t);
}

/**
 * Turns a period choice into local days and the period it is compared with.
 * - Rolling periods (today, last N days, last 6 months, custom) compare with the same number
 *   of days just before.
 * - "This week/month/quarter/year" so far compares with the same days of the previous one
 *   (1–10 Dec vs 1–10 Nov), so a part period is never compared with a whole one.
 * - "Previous week/month/quarter/year" compares with the whole one before it.
 */
export function resolvePeriod(
  q: { period: InsightPeriod; from?: string; to?: string; weekStartsOn?: number },
  today: string,
): ResolvedPeriod {
  const ws = q.weekStartsOn ?? 1;
  let from = today;
  let to = today;
  let compareFrom: string | null = null;
  let compareTo: string | null = null;

  const toDate = (start: string, prevStart: string, prevEnd: string) => {
    from = start;
    to = today;
    const elapsed = dayDiff(start, today);
    compareFrom = prevStart;
    const c = addDays(prevStart, elapsed);
    compareTo = c > prevEnd ? prevEnd : c;
  };

  switch (q.period) {
    case 'today':
      break;
    case 'yesterday':
      from = to = addDays(today, -1);
      break;
    case 'last_7_days':
      from = addDays(today, -6);
      break;
    case 'last_30_days':
      from = addDays(today, -29);
      break;
    case 'last_90_days':
      from = addDays(today, -89);
      break;
    case 'last_6_months':
      from = addDays(addMonths(today, -6), 1);
      break;
    case 'last_12_months':
      from = addDays(addMonths(today, -12), 1);
      break;
    case 'this_week': {
      const s = weekStart(today, ws);
      toDate(s, addDays(s, -7), addDays(s, -1));
      break;
    }
    case 'previous_week': {
      from = addDays(weekStart(today, ws), -7);
      to = addDays(from, 6);
      compareFrom = addDays(from, -7);
      compareTo = addDays(from, -1);
      break;
    }
    case 'this_month': {
      const s = monthStart(today);
      const p = addMonths(s, -1);
      toDate(s, p, monthEnd(p));
      break;
    }
    case 'previous_month': {
      from = addMonths(monthStart(today), -1);
      to = monthEnd(from);
      compareFrom = addMonths(from, -1);
      compareTo = monthEnd(compareFrom);
      break;
    }
    case 'this_quarter': {
      const s = quarterStart(today);
      const p = addMonths(s, -3);
      toDate(s, p, addDays(s, -1));
      break;
    }
    case 'previous_quarter': {
      from = addMonths(quarterStart(today), -3);
      to = addDays(addMonths(from, 3), -1);
      compareFrom = addMonths(from, -3);
      compareTo = addDays(from, -1);
      break;
    }
    case 'this_year': {
      const s = yearStart(today);
      const p = addMonths(s, -12);
      toDate(s, p, addDays(s, -1));
      break;
    }
    case 'previous_year': {
      from = addMonths(yearStart(today), -12);
      to = addDays(addMonths(from, 12), -1);
      compareFrom = addMonths(from, -12);
      compareTo = addDays(from, -1);
      break;
    }
    case 'custom': {
      if (!q.from || !q.to) throw new RangeError('A custom range needs from and to');
      from = q.from <= q.to ? q.from : q.to;
      to = q.from <= q.to ? q.to : q.from;
      if (to > today) to = today;
      if (from > to) from = to;
      if (dayDiff(from, to) + 1 > INSIGHT_MAX_DAYS) from = addDays(to, -(INSIGHT_MAX_DAYS - 1));
      break;
    }
  }
  const days = dayDiff(from, to) + 1;
  if (!compareFrom || !compareTo) {
    compareTo = addDays(from, -1);
    compareFrom = addDays(compareTo, -(days - 1));
  }
  return {
    period: q.period,
    label: INSIGHT_PERIOD_LABEL[q.period],
    from,
    to,
    compareFrom,
    compareTo,
    days,
  };
}

/** Every local day from `from` to `to`, inclusive. */
export function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

// ─── dashboard ───────────────────────────────────────────────────────────────

export interface InsightTotals {
  /** Followers at the end of the period. */
  followers: number;
  followersGained: number;
  followersLost: number;
  netFollowers: number;
  /** Net followers as a % of followers at the start; null when you started with none. */
  audienceGrowthPct: number | null;
  connectionsGained: number;
  connectionRequests: number;
  profileVisits: number;
  uniqueProfileVisitors: number;
  /** Times your profile appeared in someone's search results (once per person per day). */
  profileImpressions: number;
  profileLinkClicks: number;
  /** Followers gained ÷ profile visits × 100; null without visits. */
  followerConversion: number | null;
  postsPublished: number;
  postImpressions: number;
  /** Different people who saw at least one of your posts. */
  postReach: number;
  postViews: number;
  videoWatchSeconds: number;
  statusesPublished: number;
  statusViews: number;
  uniqueStatusViewers: number;
  /** Status reactions, comments, replies and shares. */
  statusInteractions: number;
  reactions: number;
  comments: number;
  replies: number;
  /** Comments plus replies (including private replies to statuses). */
  commentsAndReplies: number;
  /** Shares, reposts and quote posts. */
  shares: number;
  reposts: number;
  saves: number;
  linkClicks: number;
  engagements: number;
  /** Post impressions + status views. */
  impressions: number;
  /** Different people who saw any of your posts or statuses. */
  reach: number;
  /** Post views + status views. */
  contentViews: number;
  /** engagements ÷ impressions × 100; null without impressions. */
  engagementRate: number | null;
  /** engagements ÷ reach × 100; null without reach. */
  reachEngagementRate: number | null;
}

export const INSIGHT_DAY_METRICS = [
  'followers',
  'followersGained',
  'followersLost',
  'profileVisits',
  'profileImpressions',
  'impressions',
  'postImpressions',
  'statusViews',
  'postViews',
  'engagements',
  'reactions',
  'comments',
  'shares',
  'saves',
] as const;
export type InsightDayMetric = (typeof INSIGHT_DAY_METRICS)[number];
export type InsightDay = { date: string } & Record<InsightDayMetric, number>;

export interface InsightContent {
  subjectType: 'post' | 'status';
  subjectId: string;
  /** text, image, video or link (posts); text, image or video (statuses). */
  format: string;
  text: string;
  createdAt: string | null;
  deleted: boolean;
  impressions: number;
  reach: number;
  views: number;
  reactions: number;
  comments: number;
  shares: number;
  saves: number;
  linkClicks: number;
  videoWatchSeconds: number;
  engagements: number;
  engagementRate: number | null;
}

export interface InsightFormatStat {
  format: string;
  items: number;
  impressions: number;
  engagements: number;
  /** Average engagements per item. */
  avgEngagements: number;
  engagementRate: number | null;
}

export interface InsightAchievement {
  id: string;
  title: string;
  description: string;
  kind: 'followers' | 'engagement' | 'views' | 'profile' | 'status' | 'post' | 'record';
  tier: 'bronze' | 'silver' | 'gold' | 'platinum';
  /** When it was earned (ISO), or null when not yet. */
  earnedAt: string | null;
  /** Progress towards a locked milestone. */
  progress: { current: number; target: number } | null;
  /** Earned inside the selected period. */
  inPeriod: boolean;
}

export interface InsightCount {
  key: string;
  label: string;
  count: number;
}

export interface InsightsDashboard {
  tz: string;
  range: ResolvedPeriod;
  generatedAt: string;
  /** First recorded activity (ISO), or null when there is none yet. */
  dataSince: string | null;
  totals: InsightTotals;
  previous: InsightTotals;
  /** One row per local day of the period, oldest first, empty days included. */
  daily: InsightDay[];
  /** The comparison period's days, for overlay charts. */
  previousDaily: InsightDay[];
  /** Engagements by type in the period (pie chart). */
  engagementMix: InsightCount[];
  /** Reactions by emoji/type in the period. */
  reactionTypes: InsightCount[];
  /** Profile link clicks by link. */
  profileLinks: InsightCount[];
  topStatuses: InsightContent[];
  topPosts: InsightContent[];
  formats: InsightFormatStat[];
  highlights: {
    mostLikedPost: InsightContent | null;
    mostViewedPost: InsightContent | null;
    mostCommentedPost: InsightContent | null;
    mostSharedPost: InsightContent | null;
    highestImpressionPost: InsightContent | null;
    bestVideo: InsightContent | null;
    bestStatus: InsightContent | null;
    bestFormat: InsightFormatStat | null;
  };
  audience: {
    followers: number;
    /** Followers who share a location publicly, the base of the location charts. */
    withLocation: number;
    countries: InsightCount[];
    /** Cities with at least 3 followers; the rest are counted under "Other". */
    cities: InsightCount[];
    /** When your audience interacts: 7 rows (0 = Sunday) of 24 hours, in your time zone. */
    activeHours: number[][];
    /** Who engages: business connections, friends, followers, others. */
    segments: (InsightCount & { interactions: number })[];
  };
  achievements: InsightAchievement[];
  records: {
    bestMonth: { month: string; engagements: number } | null;
    bestFollowerMonth: { month: string; gained: number } | null;
    bestImpressionMonth: { month: string; impressions: number } | null;
  };
}

/** One post's or status's own insights. */
export interface InsightContentDetail {
  tz: string;
  generatedAt: string;
  content: InsightContent;
  /** Since publication: per hour for the first 48 hours, then per day. */
  timeline: {
    at: string;
    impressions: number;
    views: number;
    engagements: number;
  }[];
  reactionTypes: InsightCount[];
  /** Who engaged, by relationship (never names). */
  segments: (InsightCount & { interactions: number })[];
}

/** Percentage change, rounded to one decimal; null when there is nothing to compare with. */
export function insightChange(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / before) * 1000) / 10;
}

export type InsightGranularity = 'day' | 'week' | 'month' | 'quarter';

/** A sensible default bucket size for a period of `days`. */
export function defaultGranularity(days: number): InsightGranularity {
  if (days <= 62) return 'day';
  if (days <= 200) return 'week';
  if (days <= 800) return 'month';
  return 'quarter';
}

function bucketOf(day: string, g: InsightGranularity, weekStartsOn: number): string {
  if (g === 'day') return day;
  if (g === 'week') return weekStart(day, weekStartsOn);
  if (g === 'month') return monthStart(day);
  return quarterStart(day);
}

/**
 * Groups daily rows into weeks, months or quarters. Counts add up; `followers` (a running
 * total) takes the last day of each bucket.
 */
export function rollupDays(
  days: InsightDay[],
  g: InsightGranularity,
  weekStartsOn = 1,
): InsightDay[] {
  if (g === 'day') return days;
  const out: InsightDay[] = [];
  for (const d of days) {
    const key = bucketOf(d.date, g, weekStartsOn);
    let row = out.at(-1);
    if (!row || row.date !== key) {
      row = { ...d, date: key };
      out.push(row);
      continue;
    }
    for (const m of INSIGHT_DAY_METRICS) row[m] = m === 'followers' ? d[m] : row[m] + d[m];
  }
  return out;
}

/** "1.2K", "3.4M": short numbers for tiles. */
export function compactNumber(n: number): string {
  const a = Math.abs(n);
  if (a < 1000) return String(Math.round(n));
  const units: [number, string][] = [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  for (const [v, s] of units)
    if (a >= v) {
      const x = n / v;
      return `${Math.abs(x) < 10 ? x.toFixed(1).replace(/\.0$/, '') : Math.round(x)}${s}`;
    }
  return String(n);
}

/** How each headline metric is defined, shown in the "How we count" panel and reports. */
export const INSIGHT_DEFINITIONS: { metric: string; definition: string }[] = [
  {
    metric: 'Impressions',
    definition:
      'Times your posts were shown on screen plus your status views. The same person seeing the same post again within 30 minutes counts once.',
  },
  {
    metric: 'Reach',
    definition: 'Different people who saw at least one of your posts or statuses in the period.',
  },
  {
    metric: 'Engagements',
    definition:
      'Reactions and likes, comments, replies, shares, reposts, quote posts, saves and link clicks on your posts and statuses. Undoing one (an unlike) takes it off again.',
  },
  {
    metric: 'Engagement rate',
    definition: 'Engagements ÷ impressions × 100.',
  },
  {
    metric: 'Reach engagement rate',
    definition: 'Engagements ÷ reach × 100: how many interactions per person who saw your content.',
  },
  {
    metric: 'Profile visits',
    definition:
      'Times someone other than you opened your profile. The same person within 30 minutes counts once. Visitors are never named.',
  },
  {
    metric: 'Profile impressions',
    definition: 'Times you appeared in someone’s search results, once per person per day.',
  },
  {
    metric: 'Follower conversion',
    definition: 'New followers ÷ profile visits × 100.',
  },
  {
    metric: 'Audience growth',
    definition: 'Net new followers ÷ followers at the start of the period × 100.',
  },
  {
    metric: 'Change',
    definition:
      'Each figure is compared with the period before. “This month” so far compares with the same days of last month.',
  },
];
