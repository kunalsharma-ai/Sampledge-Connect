import { z } from 'zod';
import {
  HUB_COVERS,
  type HubChannelBrief,
  type HubCoverId,
  type HubPost,
} from './community-hub.js';
import { ServerIdSchema } from './ids.js';
import {
  SOCIAL_PLATFORM_BY_ID,
  SocialPlatformIdSchema,
  type SocialMetrics,
  type SocialPlatformId,
  type SocialPostView,
} from './social-publishing.js';

/**
 * The company's own social media in Community Hub (docs/company-social.md). It uses the
 * Publishing engine (social-publishing.ts) with accounts that belong to the workspace instead of
 * a person, under /v1/hub/social. Personal accounts never show here and the other way round.
 */

// ─── who may do what ────────────────────────────────────────────────────────

export const CompanySocialSettingsSchema = z.object({
  /** People and teams who may write company posts. Hub managers always may. */
  publisherIds: z.array(ServerIdSchema).max(200).default([]),
  groupIds: z.array(ServerIdSchema).max(50).default([]),
  /** What publishers write waits until a hub manager approves it. */
  approval: z.boolean().default(true),
});
export type CompanySocialSettings = z.output<typeof CompanySocialSettingsSchema>;
export const DEFAULT_COMPANY_SOCIAL: CompanySocialSettings = CompanySocialSettingsSchema.parse({});

export interface CompanySocialInfo {
  /** Connects accounts, approves posts and chooses who may publish. */
  manager: boolean;
  /** This person's posts wait for a manager. */
  approval: boolean;
  /** Posts that wait for approval. */
  waiting: number;
  /** For managers. */
  settings: CompanySocialSettings | null;
  /** Channels this person may show a published post in. */
  channels: Pick<HubChannelBrief, 'channelId' | 'name'>[];
  /** The brand page's channel, suggested for new posts. */
  channelId: string | null;
  /** Hashtags the company used before, most used first. */
  hashtags: string[];
}

// ─── approval ───────────────────────────────────────────────────────────────

export const SocialReviewSchema = z
  .object({
    decision: z.enum(['approve', 'changes']),
    note: z.string().trim().max(500).default(''),
    /** Asking for changes: other words for the caption, which the author can take over. */
    suggestion: z.string().trim().max(10_000).default(''),
    /** The post's `updatedAt` as the manager saw it, so nobody approves words they haven't read. */
    seen: z.string().datetime(),
  })
  .refine((r) => r.decision === 'approve' || !!r.note || !!r.suggestion, {
    message: 'Say what should change',
    path: ['note'],
  });
export type SocialReviewRequest = z.input<typeof SocialReviewSchema>;

// ─── calendar ───────────────────────────────────────────────────────────────

/** GET …/calendar: posts that go out, are planned or went out in this time. */
export const SocialCalendarQuerySchema = z
  .object({ from: z.string().datetime(), to: z.string().datetime() })
  .refine((q) => {
    const days = (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000;
    return days > 0 && days <= 62;
  }, 'Choose up to two months');
export interface SocialCalendar {
  items: SocialPostView[];
}
/** The moment a post has in the calendar. */
export const socialPostTime = (p: Pick<SocialPostView, 'scheduledAt' | 'publishedAt'>) =>
  p.publishedAt ?? p.scheduledAt;

// ─── history ────────────────────────────────────────────────────────────────

export const SOCIAL_HISTORY = {
  'company_social.connected': 'connected',
  'company_social.reconnected': 'reconnected',
  'company_social.disconnected': 'disconnected',
  'company_social.expired': 'needs to be connected again',
} as const;
export type SocialHistoryAction = keyof typeof SOCIAL_HISTORY;
export interface SocialHistoryItem {
  id: string;
  action: SocialHistoryAction;
  platform: SocialPlatformId;
  account: string;
  /** Null when the platform itself ended the connection. */
  byName: string | null;
  at: string;
}

// ─── the company's brand page ───────────────────────────────────────────────

const PROFILE_URL: Partial<Record<SocialPlatformId, (h: string) => string>> = {
  instagram: (h) => `https://www.instagram.com/${h}`,
  facebook: (h) => `https://www.facebook.com/${h}`,
  x: (h) => `https://x.com/${h}`,
  linkedin: (h) => `https://www.linkedin.com/company/${h}`,
  youtube: (h) => `https://www.youtube.com/@${h}`,
  tiktok: (h) => `https://www.tiktok.com/@${h}`,
  snapchat: (h) => `https://www.snapchat.com/add/${h}`,
  pinterest: (h) => `https://www.pinterest.com/${h}`,
  threads: (h) => `https://www.threads.net/@${h}`,
  reddit: (h) => `https://www.reddit.com/r/${h}`,
  telegram: (h) => `https://t.me/${h}`,
  tumblr: (h) => `https://${h}.tumblr.com`,
  twitch: (h) => `https://www.twitch.tv/${h}`,
  bluesky: (h) => `https://bsky.app/profile/${h}`,
};
/** Platforms where a name is enough; the others (WhatsApp, Discord, Mastodon) need the link. */
export const socialHandleNeedsLink = (p: SocialPlatformId) => !PROFILE_URL[p];
/** Platforms a company can list a handle for. */
export const isHandlePlatform = (p: SocialPlatformId) => p !== 'webhook';

/** What someone typed ("@acme", or the page's address) as a handle with its address, or null. */
export function socialHandle(
  platform: SocialPlatformId,
  typed: string,
): { handle: string; url: string } | null {
  const v = typed.trim();
  if (/^https?:\/\//i.test(v)) {
    try {
      const u = new URL(v);
      if (u.protocol !== 'https:' || u.username || !u.hostname.includes('.')) return null;
      const last = u.pathname.split('/').filter(Boolean).pop();
      return { handle: last ? decodeURIComponent(last) : u.hostname, url: u.toString() };
    } catch {
      return null;
    }
  }
  const h = v.replace(/^@+/, '');
  const url = PROFILE_URL[platform];
  return url && /^[\p{L}\p{N}._-]{1,100}$/u.test(h)
    ? { handle: `@${h}`, url: url(encodeURIComponent(h)) }
    : null;
}

const COVER_IDS = HUB_COVERS.map((c) => c.id) as [HubCoverId, ...HubCoverId[]];
export const UpdateHubBrandSchema = z
  .object({
    tagline: z.string().trim().max(120),
    about: z.string().trim().max(2000),
    website: z
      .string()
      .trim()
      .max(300)
      .refine(
        (v) => !v || /^https:\/\/[^\s/]+\.[^\s]+$/.test(v),
        'Write the full https:// address',
      ),
    cover: z.enum(COVER_IDS),
    /** An uploaded picture (POST /v1/hub/uploads); null goes back to the gradient. */
    coverImageId: ServerIdSchema.nullable(),
    /** The open channel people follow for company news; posts from social media show there. */
    channelId: ServerIdSchema.nullable(),
    handles: z
      .array(
        z
          .object({ platform: SocialPlatformIdSchema, handle: z.string().trim().min(1).max(300) })
          .superRefine((h, ctx) => {
            if (isHandlePlatform(h.platform) && socialHandle(h.platform, h.handle)) return;
            ctx.addIssue({
              code: 'custom',
              path: ['handle'],
              message: `Check the ${SOCIAL_PLATFORM_BY_ID[h.platform].name} name or address`,
            });
          }),
      )
      .max(30),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
export type UpdateHubBrandRequest = z.input<typeof UpdateHubBrandSchema>;

/** One place the company is on. `connected` accounts come from the platform itself. */
export interface HubBrandLink {
  platform: SocialPlatformId;
  name: string;
  handle: string | null;
  url: string | null;
  connected: boolean;
  /** As the platform last reported; null = it doesn't say. Never counted by SampConnect. */
  followers: number | null;
}

/** GET /v1/hub/brand */
export interface HubBrand {
  name: string;
  logoUrl: string | null;
  tagline: string;
  about: string;
  website: string;
  cover: HubCoverId;
  coverUrl: string | null;
  /** The channel to follow, when the reader can open it. */
  channel: (HubChannelBrief & { followers: number; following: boolean }) | null;
  links: HubBrandLink[];
  /** What was typed, for people who may change it. */
  handles: { platform: SocialPlatformId; handle: string }[];
  /** Announcements marked important or kept on top. */
  featured: HubPost[];
  /** `links`: only the social media links. */
  can: { edit: boolean; links: boolean };
}

/** Where a post in a channel was also published, for the people who read it here. */
export interface HubSocialLink {
  platform: SocialPlatformId;
  account: string;
  url: string | null;
}

/** An account's numbers over the last 30 days, as far as the platform reports them. */
export interface SocialAccountActivity {
  posts: number;
  totals: SocialMetrics;
  latest: { postId: string; text: string; url: string | null; at: string } | null;
}
