import { z } from 'zod';
import { BROADCAST_CHANNELS, type BroadcastChannel } from './marketing.js';

/**
 * Business → Campaigns (docs/campaigns.md): a campaign groups the broadcasts and workflows that
 * serve one goal, gives them a date range and a utm_campaign tag, and adds up their results.
 * Tracked links (short links with UTM tags and a QR code) count visits and QR scans, so print,
 * social posts and ads can be measured next to the messages.
 */

// ─── kinds, goals, colours ─────────────────────────────────────────────────

export const CAMPAIGN_KINDS = [
  'survey',
  'research',
  'feedback',
  'promotional',
  'announcement',
  'lead_generation',
  'acquisition',
  'awareness',
  'retention',
  'event',
  'newsletter',
  'seasonal',
  'offer',
  're_engagement',
  'follow_up',
  'drip',
  'education',
  'business_notice',
  'participation_reminder',
  'other',
] as const;
export type CampaignKind = (typeof CAMPAIGN_KINDS)[number];
export const CAMPAIGN_KIND_LABELS: Record<CampaignKind, string> = {
  survey: 'Survey invitation',
  research: 'Market research participation',
  feedback: 'Feedback and reviews',
  promotional: 'Promotion',
  announcement: 'Product or service announcement',
  lead_generation: 'Lead generation',
  acquisition: 'Customer acquisition',
  awareness: 'Brand awareness',
  retention: 'Customer retention',
  event: 'Event invitation',
  newsletter: 'Newsletter',
  seasonal: 'Festival or seasonal',
  offer: 'Special offer or discount',
  re_engagement: 'Re-engagement',
  follow_up: 'Automated follow-up',
  drip: 'Drip sequence',
  education: 'Education and information',
  business_notice: 'Important business notice',
  participation_reminder: 'Payment or participation reminder',
  other: 'Other',
};

/** What a campaign's goal counts (each one is measured from real sends and link visits). */
export const CAMPAIGN_GOALS = ['none', 'reach', 'opens', 'clicks', 'replies', 'visits'] as const;
export type CampaignGoal = (typeof CAMPAIGN_GOALS)[number];
export const CAMPAIGN_GOAL_LABELS: Record<CampaignGoal, string> = {
  none: 'No goal',
  reach: 'People reached',
  opens: 'Messages read',
  clicks: 'Clicks in messages',
  replies: 'Replies',
  visits: 'Tracked link visits and QR scans',
};

export const CAMPAIGN_COLORS = [
  'teal',
  'blue',
  'violet',
  'pink',
  'orange',
  'amber',
  'green',
  'slate',
] as const;
export type CampaignColor = (typeof CAMPAIGN_COLORS)[number];
/** Shared by web and phone (calendar bars, card stripes). */
export const CAMPAIGN_COLOR_HEX: Record<CampaignColor, string> = {
  teal: '#0d9488',
  blue: '#2563eb',
  violet: '#7c3aed',
  pink: '#db2777',
  orange: '#ea580c',
  amber: '#d97706',
  green: '#16a34a',
  slate: '#475569',
};

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date');
const slug = z
  .string()
  .trim()
  .max(80)
  .regex(/^[A-Za-z0-9_.-]*$/, 'Letters, numbers, dots, dashes and underscores');

/** "Diwali Sale 2026!" → "diwali_sale_2026". */
export function utmSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export const CampaignInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Name the campaign').max(100),
    kind: z.enum(CAMPAIGN_KINDS).default('promotional'),
    description: z.string().trim().max(1000).default(''),
    startDate: ymd.nullable().default(null),
    endDate: ymd.nullable().default(null),
    goal: z
      .object({
        metric: z.enum(CAMPAIGN_GOALS).default('none'),
        target: z.number().int().min(0).max(100_000_000).default(0),
      })
      .default({ metric: 'none', target: 0 }),
    /** utm_campaign for its messages and links; empty = made from the name. */
    utmCampaign: slug.default(''),
    /** Planned budget, for the team's reference (spend from ad accounts comes with Ads). */
    budget: z
      .object({
        amount: z.number().min(0).max(1_000_000_000),
        currency: z
          .string()
          .regex(/^[A-Z]{3}$/)
          .default('INR'),
      })
      .nullable()
      .default(null),
    color: z.enum(CAMPAIGN_COLORS).default('teal'),
    /** The teammate responsible for it (Business seat holder); null = the creator. */
    ownerId: z.string().max(64).nullable().default(null),
    /** A reusable campaign template: not on the calendar, used to start new campaigns. */
    isTemplate: z.boolean().default(false),
  })
  .superRefine((c, ctx) => {
    if (c.startDate && c.endDate && c.endDate < c.startDate)
      ctx.addIssue({ code: 'custom', message: 'Ends before it starts', path: ['endDate'] });
    if (c.goal.metric !== 'none' && c.goal.target < 1)
      ctx.addIssue({ code: 'custom', message: 'Set a target', path: ['goal', 'target'] });
  });
export type CampaignInput = z.input<typeof CampaignInputSchema>;
export const CampaignPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    kind: z.enum(CAMPAIGN_KINDS),
    description: z.string().trim().max(1000),
    startDate: ymd.nullable(),
    endDate: ymd.nullable(),
    goal: z.object({
      metric: z.enum(CAMPAIGN_GOALS),
      target: z.number().int().min(0).max(100_000_000),
    }),
    utmCampaign: slug,
    budget: z
      .object({
        amount: z.number().min(0).max(1_000_000_000),
        currency: z.string().regex(/^[A-Z]{3}$/),
      })
      .nullable(),
    color: z.enum(CAMPAIGN_COLORS),
    ownerId: z.string().max(64).nullable(),
    isTemplate: z.boolean(),
    archived: z.boolean(),
  })
  .partial();

export const CAMPAIGN_ITEM_KINDS = ['broadcast', 'workflow'] as const;
export type CampaignItemKind = (typeof CAMPAIGN_ITEM_KINDS)[number];
export const CampaignItemSchema = z.object({
  kind: z.enum(CAMPAIGN_ITEM_KINDS),
  id: z.string().min(1).max(64),
});
export const CampaignDuplicateSchema = z.object({
  /** Copy its broadcasts and workflows too (as drafts, nothing is sent). */
  withItems: z.boolean().default(true),
  /** true = the copy is a reusable template ("Save as template"). */
  template: z.boolean().default(false),
  name: z.string().trim().min(1).max(100).optional(),
});

// ─── where it stands ───────────────────────────────────────────────────────

export const CAMPAIGN_PHASES = ['unscheduled', 'upcoming', 'running', 'ended'] as const;
export type CampaignPhase = (typeof CAMPAIGN_PHASES)[number];
export const CAMPAIGN_PHASE_LABELS: Record<CampaignPhase, string> = {
  unscheduled: 'No dates',
  upcoming: 'Upcoming',
  running: 'Running',
  ended: 'Ended',
};

/** By its dates, against today's date (YYYY-MM-DD, the viewer's own day). */
export function campaignPhase(
  c: { startDate: string | null; endDate: string | null },
  today: string,
): CampaignPhase {
  if (!c.startDate && !c.endDate) return 'unscheduled';
  if (c.startDate && today < c.startDate) return 'upcoming';
  if (c.endDate && today > c.endDate) return 'ended';
  return 'running';
}

export interface CampaignResults {
  /** Messages that went out (sent, delivered or read). */
  sent: number;
  delivered: number;
  read: number;
  failed: number;
  /** Not sent: not opted in, unsubscribed, messaged too often... */
  skipped: number;
  queued: number;
  clicked: number;
  replied: number;
  unsubscribed: number;
  /** Tracked link visits (QR scans not included) and QR scans. */
  visits: number;
  scans: number;
  byChannel: Partial<
    Record<BroadcastChannel, { sent: number; read: number; clicked: number; replied: number }>
  >;
}
export const emptyCampaignResults = (): CampaignResults => ({
  sent: 0,
  delivered: 0,
  read: 0,
  failed: 0,
  skipped: 0,
  queued: 0,
  clicked: 0,
  replied: 0,
  unsubscribed: 0,
  visits: 0,
  scans: 0,
  byChannel: {},
});

export function goalValue(r: CampaignResults, metric: CampaignGoal): number {
  switch (metric) {
    case 'reach':
      return r.sent;
    case 'opens':
      return r.read;
    case 'clicks':
      return r.clicked;
    case 'replies':
      return r.replied;
    case 'visits':
      return r.visits + r.scans;
    default:
      return 0;
  }
}

/** Share of `part` in `whole` as a whole percent (0 when nothing was sent). */
export const pct = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;

export interface CampaignItem {
  kind: CampaignItemKind;
  id: string;
  name: string;
  /** Broadcast or workflow status, as its own screen names it. */
  status: string;
  channels: BroadcastChannel[];
  /** Broadcasts: next or last send. */
  at: string | null;
  sent: number;
}

export interface Campaign {
  id: string;
  name: string;
  kind: CampaignKind;
  description: string;
  startDate: string | null;
  endDate: string | null;
  goal: { metric: CampaignGoal; target: number };
  utmCampaign: string;
  budget: { amount: number; currency: string } | null;
  color: CampaignColor;
  owner: { userId: string; displayName: string } | null;
  isTemplate: boolean;
  archived: boolean;
  items: CampaignItem[];
  channels: BroadcastChannel[];
  links: number;
  results: CampaignResults;
  createdBy: { userId: string; displayName: string } | null;
  createdAt: string;
  updatedAt: string;
  can: { edit: boolean };
}

export interface CampaignControlResult {
  campaign: Campaign;
  done: number;
  failed: { name: string; error: string }[];
}

export interface CampaignOptions {
  team: { userId: string; displayName: string }[];
  /** Only what this person may open (Broadcasts / Automation modules). */
  broadcasts: {
    id: string;
    name: string;
    status: string;
    campaignId: string | null;
  }[];
  workflows: { id: string; name: string; status: string; campaignId: string | null }[];
  canBroadcasts: boolean;
  canWorkflows: boolean;
}

export interface CampaignCalendar {
  campaigns: {
    id: string;
    name: string;
    color: CampaignColor;
    startDate: string;
    endDate: string;
    kind: CampaignKind;
  }[];
  /** Broadcast sends in the range (scheduled ones and ones that went out). */
  sends: {
    id: string;
    name: string;
    at: string;
    status: string;
    campaignId: string | null;
  }[];
}

// ─── tracked links ─────────────────────────────────────────────────────────

export const UTM_KEYS = ['source', 'medium', 'campaign', 'term', 'content'] as const;
export type UtmKey = (typeof UTM_KEYS)[number];
export const UTM_LABELS: Record<UtmKey, string> = {
  source: 'Source (where people see it)',
  medium: 'Medium (kind of placement)',
  campaign: 'Campaign',
  term: 'Term (keyword, optional)',
  content: 'Content (which version, optional)',
};
/** Quick picks; anything else may be typed. */
export const UTM_SOURCE_PRESETS = [
  'whatsapp',
  'email',
  'sms',
  'instagram',
  'facebook',
  'linkedin',
  'x',
  'youtube',
  'google',
  'website',
  'qr',
  'print',
  'event',
] as const;
export const UTM_MEDIUM_PRESETS = [
  'social',
  'paid_social',
  'cpc',
  'email',
  'messaging',
  'referral',
  'qr',
  'offline',
  'display',
] as const;

const utmValue = z
  .string()
  .trim()
  .max(80)
  .regex(/^[A-Za-z0-9_.+-]*$/, 'Letters, numbers and _ . + - only');
export const UtmSchema = z.object({
  source: utmValue.default(''),
  medium: utmValue.default(''),
  campaign: utmValue.default(''),
  term: utmValue.default(''),
  content: utmValue.default(''),
});
export type Utm = z.output<typeof UtmSchema>;

export const isWebUrl = (v: string) => {
  try {
    const u = new URL(v);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname.includes('.');
  } catch {
    return false;
  }
};

export const TrackedLinkInputSchema = z.object({
  name: z.string().trim().min(1, 'Name the link').max(100),
  url: z.string().trim().max(2000).refine(isWebUrl, 'A full web address, like https://…'),
  campaignId: z.string().max(64).nullable().default(null),
  utm: UtmSchema.default(UtmSchema.parse({})),
});
export type TrackedLinkInput = z.input<typeof TrackedLinkInputSchema>;
export const TrackedLinkPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    url: z.string().trim().max(2000).refine(isWebUrl, 'A full web address, like https://…'),
    campaignId: z.string().max(64).nullable(),
    utm: UtmSchema,
  })
  .partial();

/** The address people land on: the link with its UTM tags (tags already in the link win). */
export function withUtmTags(url: string, utm: Partial<Utm>): string {
  try {
    const u = new URL(url);
    for (const k of UTM_KEYS) {
      const v = utm[k]?.trim();
      if (v && !u.searchParams.has(`utm_${k}`)) u.searchParams.set(`utm_${k}`, v);
    }
    return u.toString();
  } catch {
    return url;
  }
}

export interface TrackedLink {
  id: string;
  name: string;
  url: string;
  utm: Utm;
  /** Where people land: `url` plus its UTM tags. */
  landingUrl: string;
  campaignId: string | null;
  code: string;
  /** Short link to share; the QR code opens `qrUrl` so scans count apart. */
  shortUrl: string;
  qrUrl: string;
  visits: number;
  scans: number;
  lastAt: string | null;
  /** Last 30 days, oldest first. */
  days: { date: string; visits: number; scans: number }[];
  createdBy: { userId: string; displayName: string } | null;
  createdAt: string;
  can: { edit: boolean };
}

/** Link previews and crawlers fetch links too; they are never counted as visits. */
export const PREVIEW_BOT =
  /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|discord|skype|linkedin|embedly|vkshare|pinterest|curl|wget|python-requests|headless/i;

export const campaignChannels = (items: { channels: BroadcastChannel[] }[]) =>
  BROADCAST_CHANNELS.filter((c) => items.some((i) => i.channels.includes(c)));
