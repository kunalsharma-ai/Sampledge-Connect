import { z } from 'zod';
import { addDays, addMonths, dayDiff } from './insights.js';
import { BROADCAST_CHANNELS } from './marketing.js';
import type { BusinessModuleKey } from './business.js';

/**
 * Business → Analytics & Reports (docs/business-reports.md): the numbers of every Business
 * section next to the period before, as screens, Excel, PDF and email. Everything is counted
 * from the records when it is asked for; what nobody confirmed (a read, a delivery) is not counted.
 */

export const REPORT_PARTS = [
  'customers',
  'orders',
  'bookings',
  'messages',
  'support',
  'loyalty',
] as const;
export type ReportPart = (typeof REPORT_PARTS)[number];
export const REPORT_PART_LABELS: Record<ReportPart, string> = {
  customers: 'Customers and sales',
  orders: 'Orders',
  bookings: 'Bookings',
  messages: 'Broadcasts and campaigns',
  support: 'Conversations and support',
  loyalty: 'Loyalty and feedback',
};
/** The part is there while the workspace has one of these modules. */
export const REPORT_PART_MODULES: Record<ReportPart, readonly BusinessModuleKey[]> = {
  customers: ['crm'],
  orders: ['orders'],
  bookings: ['bookings'],
  messages: ['broadcasts'],
  support: ['inbox', 'support'],
  loyalty: ['loyalty'],
};

export type ReportUnit = 'count' | 'percent' | 'minutes' | 'money' | 'score';

/** Every number a report can show, in the order it is shown. */
export const REPORT_METRICS = {
  // Customers and sales
  contacts_added: ['customers', 'New contacts', 'count', 'up'],
  leads_qualified: ['customers', 'Of them qualified', 'count', 'up'],
  customers_new: ['customers', 'Of them customers now', 'count', 'up'],
  customers_repeat: ['customers', 'Customers who bought again', 'count', 'up'],
  customers_kept: ['customers', 'Customers of before who came back', 'percent', 'up'],
  deals_created: ['customers', 'Deals made', 'count', 'up'],
  deals_won: ['customers', 'Deals won', 'count', 'up'],
  deals_lost: ['customers', 'Deals lost', 'count', 'down'],
  deals_win_rate: ['customers', 'Won of all closed', 'percent', 'up'],
  deals_value: ['customers', 'Won value', 'money', 'up'],
  // Orders
  orders_count: ['orders', 'Orders', 'count', 'up'],
  orders_value: ['orders', 'Order value', 'money', 'up'],
  orders_paid: ['orders', 'Money received', 'money', 'up'],
  orders_average: ['orders', 'Average order', 'money', 'up'],
  orders_cancelled: ['orders', 'Cancelled orders', 'count', 'down'],
  // Bookings
  bookings_made: ['bookings', 'Bookings made', 'count', 'up'],
  bookings_done: ['bookings', 'Took place', 'count', 'up'],
  bookings_no_show: ['bookings', 'Did not come', 'count', 'down'],
  bookings_cancelled: ['bookings', 'Cancelled bookings', 'count', 'down'],
  // Broadcasts and campaigns
  broadcasts_started: ['messages', 'Broadcasts sent out', 'count', 'up'],
  messages_sent: ['messages', 'Messages sent', 'count', 'up'],
  messages_delivered: ['messages', 'Delivered', 'percent', 'up'],
  messages_read: ['messages', 'Read', 'percent', 'up'],
  messages_replied: ['messages', 'Replied', 'percent', 'up'],
  messages_clicked: ['messages', 'Opened a link', 'percent', 'up'],
  messages_answered: ['messages', 'Pressed an answer button', 'percent', 'up'],
  messages_unsubscribed: ['messages', 'Said no more messages', 'percent', 'down'],
  messages_failed: ['messages', 'Not sent, failed', 'count', 'down'],
  reminders_sent: ['messages', 'Reminders sent', 'count', 'up'],
  reminders_worked: ['messages', 'Answered after a reminder', 'percent', 'up'],
  // Conversations and support
  chats_new: ['support', 'New conversations', 'count', 'up'],
  chats_first_reply: ['support', 'First reply (half were faster)', 'minutes', 'down'],
  chats_in_time: ['support', 'First reply in time', 'percent', 'up'],
  chats_solved: ['support', 'Conversations solved', 'count', 'up'],
  chats_solve_time: ['support', 'Time to solve (half were faster)', 'minutes', 'down'],
  chats_escalated: ['support', 'Escalated', 'count', 'down'],
  bot_chats: ['support', 'Chats with the chatbot', 'count', 'up'],
  bot_solved: ['support', 'Solved by the chatbot alone', 'percent', 'up'],
  bot_human: ['support', 'Passed on to a person', 'percent', 'down'],
  tickets_new: ['support', 'New tickets', 'count', 'up'],
  tickets_in_time: ['support', 'Tickets answered in time', 'percent', 'up'],
  tickets_solved: ['support', 'Tickets solved', 'count', 'up'],
  tickets_solve_time: ['support', 'Time to solve a ticket (half were faster)', 'minutes', 'down'],
  tickets_reopened: ['support', 'New tickets opened again later', 'count', 'down'],
  // Loyalty and feedback
  members_new: ['loyalty', 'New members', 'count', 'up'],
  points_given: ['loyalty', 'Points collected', 'count', 'up'],
  points_used: ['loyalty', 'Points used for rewards', 'count', 'up'],
  rewards_taken: ['loyalty', 'Rewards taken', 'count', 'up'],
  friends_brought: ['loyalty', 'Customers brought by a friend', 'count', 'up'],
  feedback_answers: ['loyalty', 'Feedback answers', 'count', 'up'],
  feedback_rate: ['loyalty', 'Answered when asked', 'percent', 'up'],
  feedback_csat: ['loyalty', 'Satisfied customers', 'percent', 'up'],
  feedback_nps: ['loyalty', 'Recommendation (NPS)', 'score', 'up'],
} as const satisfies Record<string, readonly [ReportPart, string, ReportUnit, 'up' | 'down']>;
export type ReportMetricKey = keyof typeof REPORT_METRICS;
export const REPORT_METRIC_KEYS = Object.keys(REPORT_METRICS) as [
  ReportMetricKey,
  ...ReportMetricKey[],
];
export const metricsOf = (part: ReportPart) =>
  REPORT_METRIC_KEYS.filter((k) => REPORT_METRICS[k][0] === part);

export interface ReportMetric {
  key: ReportMetricKey;
  label: string;
  unit: ReportUnit;
  /** null: nothing to work it out from (no reply yet, nothing closed). */
  value: number | null;
  before: number | null;
}
export interface ReportSeries {
  key: string;
  label: string;
  unit: ReportUnit;
  /** One value for each of `days`, and for the same day of the period before. */
  values: number[];
  before: number[];
}
export interface ReportTable {
  key: string;
  title: string;
  hint: string | null;
  head: string[];
  /** Units per column after the first; null is text. */
  units: (ReportUnit | null)[];
  rows: (string | number | null)[][];
}
export interface ReportSection {
  part: ReportPart;
  label: string;
  metrics: ReportMetric[];
  series: ReportSeries[];
  tables: ReportTable[];
}
export interface BusinessReport {
  name: string;
  from: string;
  to: string;
  compareFrom: string;
  compareTo: string;
  timeZone: string;
  /** Money is counted in this currency only; other currencies are named in `leftOut`. */
  currency: string;
  leftOut: string[];
  days: string[];
  sections: ReportSection[];
  generatedAt: string;
}

/** What waits for somebody now, with the section it opens. */
export interface BusinessWaiting {
  key:
    | 'chats_waiting'
    | 'chats_late'
    | 'orders_new'
    | 'orders_unpaid'
    | 'bookings_pending'
    | 'bookings_today'
    | 'follow_ups_late'
    | 'broadcasts_approve'
    | 'tickets_late'
    | 'feedback_low';
  label: string;
  count: number;
  /** The web section and phone page (`nav-section` id). */
  section: string;
  urgent: boolean;
}
/** GET /v1/business/reports/home */
export interface BusinessReportsHome {
  timeZone: string;
  /** Sections this workspace has numbers for. */
  parts: ReportPart[];
  waiting: BusinessWaiting[];
  /** The last 30 days in a few numbers. */
  overview: BusinessReport;
  campaigns: { id: string; name: string }[];
  saved: BusinessSavedReport[];
  /** People who may open Analytics & Reports: they can get a report by email. */
  people: { userId: string; name: string }[];
  canManage: boolean;
  /** Saved reports the workspace may have (null = no limit). */
  maxReports: number | null;
}

export const REPORT_PERIODS = ['7', '30', '90', '365', 'month', 'last_month', 'custom'] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];
export const REPORT_PERIOD_LABELS: Record<ReportPeriod, string> = {
  '7': 'Last 7 days',
  '30': 'Last 30 days',
  '90': 'Last 90 days',
  '365': 'Last year',
  month: 'This month',
  last_month: 'Last month',
  custom: 'Own dates',
};
export const REPORT_COMPARE = ['before', 'year'] as const;
export type ReportCompare = (typeof REPORT_COMPARE)[number];
export const REPORT_COMPARE_LABELS: Record<ReportCompare, string> = {
  before: 'The period before',
  year: 'The same days last year',
};

/** The days of a period and of what it is compared with. `today` is the business's own date. */
export function reportRange(
  q: { period: ReportPeriod; from?: string | null; to?: string | null; compare: ReportCompare },
  today: string,
): { from: string; to: string; compareFrom: string; compareTo: string } {
  let from: string;
  let to = today;
  if (q.period === 'custom') {
    from = q.from ?? today;
    to = q.to ?? today;
  } else if (q.period === 'month') from = `${today.slice(0, 7)}-01`;
  else if (q.period === 'last_month') {
    from = addMonths(`${today.slice(0, 7)}-01`, -1);
    to = addDays(`${today.slice(0, 7)}-01`, -1);
  } else from = addDays(today, 1 - Number(q.period));
  const span = dayDiff(from, to);
  // A whole month is compared with the whole month before it.
  if (q.compare === 'before' && q.period === 'last_month')
    return { from, to, compareFrom: addMonths(from, -1), compareTo: addDays(from, -1) };
  const compareFrom = q.compare === 'year' ? addMonths(from, -12) : addDays(from, -span - 1);
  return { from, to, compareFrom, compareTo: addDays(compareFrom, span) };
}

const day = z.iso.date();
const queryFields = {
  period: z.enum(REPORT_PERIODS).default('30'),
  from: day.nullable().default(null),
  to: day.nullable().default(null),
  compare: z.enum(REPORT_COMPARE).default('before'),
  parts: z.array(z.enum(REPORT_PARTS)).max(REPORT_PARTS.length).default([]),
  /** Only these numbers; empty = all of the parts. */
  metrics: z.array(z.enum(REPORT_METRIC_KEYS)).max(REPORT_METRIC_KEYS.length).default([]),
  /** For broadcasts and campaigns. */
  campaignId: z.string().max(64).nullable().default(null),
  channel: z.enum(BROADCAST_CHANNELS).nullable().default(null),
};
const datesFit = (q: { period: string; from: string | null; to: string | null }) =>
  q.period !== 'custom' || (!!q.from && !!q.to && q.from <= q.to && dayDiff(q.from, q.to) <= 366);
const DATES = { message: 'Choose a first and a last day, one year at most', path: ['from'] };

export const ReportQuerySchema = z.object(queryFields).refine(datesFit, DATES);
export type ReportQuery = z.output<typeof ReportQuerySchema>;
export type ReportQueryInput = z.input<typeof ReportQuerySchema>;

export const REPORT_EVERY = ['day', 'week', 'month'] as const;
export const BusinessSavedReportSchema = z
  .object({
    ...queryFields,
    name: z.string().trim().min(1, 'Name the report').max(80),
    /** Sent by email to people of the team. null = only saved. */
    send: z
      .object({
        every: z.enum(REPORT_EVERY),
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM'),
        /** Week: 0 Sunday to 6 Saturday. */
        weekday: z.number().int().min(0).max(6).default(1),
        /** Month: a day every month has. */
        monthDay: z.number().int().min(1).max(28).default(1),
        to: z.array(z.string().max(64)).min(1, 'Choose who gets it').max(25),
      })
      .nullable()
      .default(null),
  })
  .refine(datesFit, DATES)
  .refine((r) => !r.send || r.period !== 'custom', {
    message: 'A report that is sent again and again needs a moving period, like the last 7 days',
    path: ['period'],
  });
export type BusinessSavedReportInput = z.input<typeof BusinessSavedReportSchema>;
export interface BusinessSavedReport extends z.output<typeof BusinessSavedReportSchema> {
  id: string;
  createdByName: string;
  nextAt: string | null;
  lastSentAt: string | null;
  /** Why the last email did not go out. */
  problem: string | null;
}

/** Change in percent, or in points for a percentage. null = nothing to compare with. */
export function reportChange(m: Pick<ReportMetric, 'unit' | 'value' | 'before'>): number | null {
  if (m.value === null || m.before === null) return null;
  if (m.unit === 'percent' || m.unit === 'score') return Math.round((m.value - m.before) * 10) / 10;
  if (!m.before) return null;
  return Math.round(((m.value - m.before) / m.before) * 1000) / 10;
}
/** Good, bad or neither, for the colour next to the change. */
export function reportTone(m: ReportMetric): 'good' | 'bad' | 'same' {
  const c = reportChange(m);
  if (!c) return 'same';
  return c > 0 === (REPORT_METRICS[m.key][3] === 'up') ? 'good' : 'bad';
}
/** "+12 %", "-3 points", or null. */
export function reportChangeText(m: Pick<ReportMetric, 'unit' | 'value' | 'before'>) {
  const c = reportChange(m);
  if (c === null) return null;
  const n = `${c > 0 ? '+' : ''}${c}`;
  return m.unit === 'percent' || m.unit === 'score' ? `${n} points` : `${n}%`;
}

export function reportValue(v: number | null, unit: ReportUnit | null, currency = 'INR'): string {
  if (v === null) return '–';
  if (unit === 'percent') return `${v}%`;
  if (unit === 'minutes') {
    if (v < 1) return 'under 1 min';
    if (v < 60) return `${Math.round(v)} min`;
    if (v < 1440) return `${Math.floor(v / 60)} h ${Math.round(v % 60)} min`;
    return `${Math.round(v / 144) / 10} days`;
  }
  if (unit === 'money')
    try {
      return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', {
        style: 'currency',
        currency,
        maximumFractionDigits: 0,
      }).format(v);
    } catch {
      return `${currency} ${Math.round(v)}`;
    }
  return v.toLocaleString('en');
}
