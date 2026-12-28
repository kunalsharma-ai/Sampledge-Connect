import { z } from 'zod';
import type { HubChannelBrief, HubPerson, HubPostKind } from './community-hub.js';
import { ServerIdSchema } from './ids.js';
import { InsightsQuerySchema, insightChange, type ResolvedPeriod } from './insights.js';

/**
 * Channel analytics (docs/community-hub.md → Analytics): what happened inside the company's
 * channels, counted from recorded rows only. Social media has its own numbers
 * (company-social.ts) and the two are never added together.
 */

export const HubInsightsQuerySchema = InsightsQuerySchema.extend({
  /** One channel; without it, every channel the caller runs. */
  channelId: ServerIdSchema.optional(),
});
export type HubInsightsQuery = z.input<typeof HubInsightsQuerySchema>;
export const HUB_INSIGHT_FILES = ['xlsx', 'pdf'] as const;
export type HubInsightFile = (typeof HUB_INSIGHT_FILES)[number];
export const HubInsightsFileSchema = HubInsightsQuerySchema.extend({
  format: z.enum(HUB_INSIGHT_FILES).default('xlsx'),
});

/** `less` is better for `lost`; `percent` figures change in points. */
export const HUB_FIGURES = [
  {
    id: 'followers',
    label: 'Followers',
    group: 'audience',
    hint: 'Different people who follow at least one of these channels, at the end of the period. Members count as followers.',
  },
  {
    id: 'gained',
    label: 'New followers',
    group: 'audience',
    hint: 'People who follow at the end and didn’t at the start, added up over the channels.',
  },
  {
    id: 'lost',
    label: 'Lost followers',
    group: 'audience',
    less: true,
    hint: 'People who followed at the start and don’t at the end, added up over the channels.',
  },
  {
    id: 'growth',
    label: 'Follower growth',
    group: 'audience',
    unit: 'percent',
    hint: 'New minus lost followers, against the start of the period.',
  },
  {
    id: 'retention',
    label: 'Followers kept',
    group: 'audience',
    unit: 'percent',
    hint: 'Of those who followed at the start, how many still do at the end.',
  },
  {
    id: 'active',
    label: 'Active followers',
    group: 'audience',
    hint: 'Followers who saw, reacted to, voted on, commented or posted something.',
  },
  {
    id: 'channels',
    label: 'Channels',
    group: 'channels',
    hint: 'Channels you run, without archived ones.',
  },
  {
    id: 'activeChannels',
    label: 'Active channels',
    group: 'channels',
    hint: 'Channels with a post, a comment or a reaction.',
  },
  {
    id: 'members',
    label: 'Members',
    group: 'channels',
    hint: 'Different people who are a member of at least one of these channels today.',
  },
  {
    id: 'posts',
    label: 'Posts',
    group: 'content',
    hint: 'Posts published in the period and still there.',
  },
  {
    id: 'views',
    label: 'Views',
    group: 'content',
    hint: 'People who saw a post, each once for one post. Authors don’t count on their own.',
  },
  {
    id: 'reactions',
    label: 'Reactions',
    group: 'content',
    hint: 'Reactions on posts and likes on comments.',
  },
  { id: 'comments', label: 'Comments', group: 'content', hint: 'Comments and replies.' },
  {
    id: 'shares',
    label: 'Shares',
    group: 'content',
    hint: 'Posts from these channels shared into another channel.',
  },
  {
    id: 'rate',
    label: 'Engagement rate',
    group: 'content',
    unit: 'percent',
    hint: 'Reactions, comments and shares against views.',
  },
] as const satisfies readonly {
  id: string;
  label: string;
  group: 'audience' | 'channels' | 'content';
  hint: string;
  unit?: 'percent';
  less?: true;
}[];
export type HubFigureId = (typeof HUB_FIGURES)[number]['id'];
export const hubFigure = (
  id: HubFigureId,
): { label: string; hint: string; unit?: 'percent'; less?: true } =>
  HUB_FIGURES.find((f) => f.id === id)!;

export interface HubFigure {
  /** Null = not recorded for this time; shown as unavailable, never as 0. */
  value: number | null;
  previous: number | null;
}

/** One value for each day of the period. */
export const HUB_DAILY = [
  'posts',
  'views',
  'reactions',
  'comments',
  'gained',
  'lost',
  'active',
] as const;
export type HubDaily = (typeof HUB_DAILY)[number];

export interface HubInsightChannel {
  channel: HubChannelBrief;
  followers: number | null;
  gained: number | null;
  lost: number | null;
  growth: number | null;
  active: number;
  posts: number;
  views: number;
  /** Reactions, comments and shares together. */
  engagement: number;
}
export interface HubInsightPost {
  postId: string;
  text: string;
  kind: HubPostKind;
  channel: HubChannelBrief;
  author: HubPerson;
  publishedAt: string;
  views: number;
  reactions: number;
  comments: number;
  shares: number;
}
export interface HubInsightDepartment {
  departmentId: string;
  name: string;
  people: number;
  /** Who saw, reacted, voted, commented or posted. */
  active: number;
  posts: number;
  comments: number;
  reactions: number;
}

/** GET /v1/hub/insights */
export interface HubInsights {
  range: ResolvedPeriod;
  tz: string;
  generatedAt: string;
  /** Set when it is about one channel. */
  channel: HubChannelBrief | null;
  /** Follower history starts here; before it, new and lost followers are unknown. */
  followersSince: string | null;
  figures: Record<HubFigureId, HubFigure>;
  daily: Record<HubDaily, number[]>;
  /** Followers at the end of each day; null before `followersSince`. */
  followersDaily: (number | null)[];
  channels: HubInsightChannel[];
  topPosts: HubInsightPost[];
  departments: HubInsightDepartment[];
  kinds: { kind: HubPostKind; posts: number }[];
}

export function hubFigureText(id: HubFigureId, v: number | null): string {
  if (v === null) return 'Unavailable';
  const n = (Math.round(v * 10) / 10).toLocaleString('en');
  return hubFigure(id).unit ? `${n}%` : n;
}

/** The change since the period before, in words, or null when there is nothing to compare with. */
export function hubFigureChange(
  id: HubFigureId,
  f: HubFigure,
): { text: string; direction: -1 | 0 | 1; good: boolean | null } | null {
  if (f.value === null || f.previous === null) return null;
  const info = hubFigure(id);
  const by = info.unit
    ? Math.round((f.value - f.previous) * 10) / 10
    : insightChange(f.value, f.previous);
  if (by === null) return null;
  const direction = by > 0 ? 1 : by < 0 ? -1 : 0;
  return {
    text: `${by > 0 ? '+' : by < 0 ? '−' : ''}${Math.abs(by).toLocaleString('en')}${info.unit ? ' points' : '%'}`,
    direction,
    good: direction ? direction > 0 !== !!info.less : null,
  };
}
