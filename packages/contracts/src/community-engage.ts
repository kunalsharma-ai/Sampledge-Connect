import { z } from 'zod';
import type {
  HubChannelBrief,
  HubCoverId,
  HubFile,
  HubListPage,
  HubPerson,
  HubPost,
} from './community-hub.js';
import { ServerIdSchema } from './ids.js';
import type { SocialMetrics, SocialPlatformId, SocialPostStatus } from './social-publishing.js';

/**
 * Taking part in Teams & Channels (docs/community-hub.md): the leaderboard with its points and
 * badges, campaigns with ideas and votes, and each channel's library. Everything is counted from
 * what people really did; nothing here has its own posts, comments or files.
 */

// ─── points ─────────────────────────────────────────────────────────────────

export const HUB_POINTS = [
  { id: 'post', label: 'Publish a post', one: 'post', did: 'posts', points: 10 },
  { id: 'idea', label: 'Share an idea in a campaign', one: 'idea', did: 'ideas', points: 12 },
  {
    id: 'comment',
    label: 'Comment on somebody’s post',
    one: 'comment',
    did: 'comments',
    points: 4,
  },
  {
    id: 'reaction',
    label: 'React to somebody’s post',
    one: 'reaction',
    did: 'reactions',
    points: 1,
  },
  { id: 'vote', label: 'Vote in a poll or for an idea', one: 'vote', did: 'votes', points: 1 },
  {
    id: 'received',
    label: 'Get a reaction on your post',
    one: 'reaction received',
    did: 'reactions received',
    points: 2,
  },
  {
    id: 'answered',
    label: 'Get a comment on your post',
    one: 'comment received',
    did: 'comments received',
    points: 3,
  },
  {
    id: 'thanked',
    label: 'Be thanked in an appreciation',
    one: 'time thanked',
    did: 'times thanked',
    points: 8,
  },
] as const;
export type HubPointId = (typeof HUB_POINTS)[number]['id'];
export const HUB_POINT_IDS = HUB_POINTS.map((p) => p.id) as [HubPointId, ...HubPointId[]];
/** "1 post", "5 posts". */
export const hubDid = (id: HubPointId, n: number) => {
  const p = HUB_POINTS.find((x) => x.id === id)!;
  return `${n.toLocaleString('en')} ${n === 1 ? p.one : p.did}`;
};
export type HubPointCounts = Record<HubPointId, number>;
export const noHubPoints = (): HubPointCounts =>
  Object.fromEntries(HUB_POINT_IDS.map((id) => [id, 0])) as HubPointCounts;

export const HubBadgeDefSchema = z.object({
  /** Made on the device; what people earned keeps pointing to it. */
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1, 'Give the badge a name').max(40),
  emoji: z.string().trim().min(1, 'Choose an emoji').max(16),
  about: z.string().trim().max(160).default(''),
  /** Comes by itself after doing this `count` times; null = given by people who run a channel. */
  metric: z.enum(HUB_POINT_IDS).nullable().default(null),
  count: z.number().int().min(1).max(100_000).default(1),
});
export type HubBadgeDef = z.output<typeof HubBadgeDefSchema>;
export const HUB_BADGES_MAX = 24;
export const HUB_DEFAULT_BADGES: HubBadgeDef[] = [
  {
    id: 'first',
    name: 'First steps',
    emoji: '🌱',
    about: 'Published a first post',
    metric: 'post',
    count: 1,
  },
  {
    id: 'voice',
    name: 'Active voice',
    emoji: '💬',
    about: 'Wrote 50 comments',
    metric: 'comment',
    count: 50,
  },
  {
    id: 'starter',
    name: 'Conversation starter',
    emoji: '🔥',
    about: 'Got 25 comments on their posts',
    metric: 'answered',
    count: 25,
  },
  {
    id: 'ideas',
    name: 'Idea maker',
    emoji: '💡',
    about: 'Shared 5 ideas',
    metric: 'idea',
    count: 5,
  },
  {
    id: 'loved',
    name: 'Community favourite',
    emoji: '⭐',
    about: 'Got 100 reactions',
    metric: 'received',
    count: 100,
  },
  {
    id: 'thanked',
    name: 'Appreciated',
    emoji: '👏',
    about: 'Thanked 5 times',
    metric: 'thanked',
    count: 5,
  },
  {
    id: 'spirit',
    name: 'Team spirit',
    emoji: '🤝',
    about: 'Makes the team stronger',
    metric: null,
    count: 1,
  },
  {
    id: 'beyond',
    name: 'Above and beyond',
    emoji: '🚀',
    about: 'Did more than anyone asked',
    metric: null,
    count: 1,
  },
];

const Points = z.number().int().min(0).max(1000);
const DEFAULT_POINTS = Object.fromEntries(
  HUB_POINTS.map((p) => [p.id, p.points]),
) as HubPointCounts;
export const HubRecognitionSchema = z.object({
  points: z
    .object(
      Object.fromEntries(HUB_POINTS.map((p) => [p.id, Points.default(p.points)])) as Record<
        HubPointId,
        z.ZodDefault<typeof Points>
      >,
    )
    .default(DEFAULT_POINTS),
  /** The most points one person gets in a day; 0 = no limit. */
  dailyMax: z.number().int().min(0).max(100_000).default(150),
  badges: z
    .array(HubBadgeDefSchema)
    .max(HUB_BADGES_MAX)
    .default(HUB_DEFAULT_BADGES)
    .refine((l) => new Set(l.map((b) => b.id)).size === l.length, 'Two badges are the same'),
});
export type HubRecognition = z.output<typeof HubRecognitionSchema>;
export const DEFAULT_RECOGNITION: HubRecognition = {
  points: DEFAULT_POINTS,
  dailyMax: 150,
  badges: HUB_DEFAULT_BADGES,
};

/** The points of one day. */
export function hubDayPoints(
  counts: Partial<HubPointCounts>,
  r: Pick<HubRecognition, 'points' | 'dailyMax'>,
): number {
  const sum = HUB_POINT_IDS.reduce((n, id) => n + (counts[id] ?? 0) * r.points[id], 0);
  return r.dailyMax ? Math.min(sum, r.dailyMax) : sum;
}

export const HUB_BOARD_PERIODS = [
  { id: 'week', label: 'Last 7 days', days: 7 },
  { id: 'month', label: 'Last 30 days', days: 30 },
  { id: 'quarter', label: 'Last 90 days', days: 90 },
  { id: 'year', label: 'Last 12 months', days: 365 },
] as const;
export type HubBoardPeriod = (typeof HUB_BOARD_PERIODS)[number]['id'];

export const HubBoardQuerySchema = z.object({
  period: z.enum(['week', 'month', 'quarter', 'year']).default('month'),
  /** One channel the reader can open; without it, every open channel of the company. */
  channelId: ServerIdSchema.optional(),
  tz: z.string().max(64).default('UTC'),
});
export type HubBoardQuery = z.input<typeof HubBoardQuerySchema>;

export interface HubEarnedBadge {
  badgeId: string;
  name: string;
  emoji: string;
  about: string;
  at: string;
  /** Who gave it, and why; null = it came by itself. */
  byName: string | null;
  note: string;
}
export interface HubBoardRow {
  person: HubPerson;
  /** The same points share a place. */
  rank: number;
  points: number;
  did: HubPointCounts;
  badges: HubEarnedBadge[];
}
/** GET /v1/hub/board */
export interface HubBoard {
  from: string;
  to: string;
  rows: HubBoardRow[];
  /** Everyone with points, also the ones below the list. */
  people: number;
  /** The reader's own row; `rank` 0 while they have no points or don't take part. */
  me: HubBoardRow;
  /** The reader chose not to be shown to others. */
  hidden: boolean;
  points: HubRecognition['points'];
  dailyMax: number;
  badges: HubBadgeDef[];
  /** May give badges to colleagues. */
  canGive: boolean;
}
export const HUB_BOARD_ROWS = 50;
export const HubBoardMeSchema = z.object({ hidden: z.boolean() });
export const HubGiveBadgeSchema = z.object({
  badgeId: z.string().min(1).max(64),
  userId: ServerIdSchema,
  note: z.string().trim().max(200).default(''),
});
export type HubGiveBadgeRequest = z.input<typeof HubGiveBadgeSchema>;

/** GET /v1/hub/highlights: the last seven days in the channels the reader can open. */
export interface HubHighlights {
  from: string;
  to: string;
  posts: number;
  comments: number;
  reactions: number;
  /** Different people who posted, commented, reacted or voted. */
  people: number;
  topPosts: HubPost[];
  channels: { channel: HubChannelBrief; posts: number; engagement: number }[];
}

// ─── campaigns ──────────────────────────────────────────────────────────────

export const HUB_CAMPAIGN_KINDS = [
  {
    id: 'ideas',
    label: 'Ideas',
    emoji: '💡',
    hint: 'People share ideas and vote for the best ones',
    ideas: true,
  },
  {
    id: 'challenge',
    label: 'Challenge',
    emoji: '🏁',
    hint: 'People take part by posting with the hashtag',
    ideas: false,
  },
  {
    id: 'feedback',
    label: 'Feedback',
    emoji: '🗣️',
    hint: 'Ask what people think about something',
    ideas: true,
  },
  {
    id: 'awareness',
    label: 'Awareness',
    emoji: '📣',
    hint: 'One message in many channels and on social media',
    ideas: false,
  },
] as const;
export type HubCampaignKind = (typeof HUB_CAMPAIGN_KINDS)[number]['id'];
export const hubCampaignKind = (id: string) =>
  HUB_CAMPAIGN_KINDS.find((k) => k.id === id) ?? HUB_CAMPAIGN_KINDS[0];

export const HUB_IDEA_STATES = [
  { id: 'new', label: 'New' },
  { id: 'considering', label: 'Being considered' },
  { id: 'planned', label: 'Planned' },
  { id: 'done', label: 'Done' },
  { id: 'declined', label: 'Not now' },
] as const;
export type HubIdeaState = (typeof HUB_IDEA_STATES)[number]['id'];

export interface HubIdeaView {
  campaignId: string;
  /** Null when the campaign was deleted. */
  campaign: string | null;
  state: HubIdeaState;
  /** What the people behind the campaign answered. */
  answer: string;
  votes: number;
  voted: boolean;
  canVote: boolean;
  /** Set its state and answer it. */
  canAnswer: boolean;
}
/** PUT /v1/hub/ideas/:postId */
export const HubIdeaAnswerSchema = z.object({
  state: z.enum(HUB_IDEA_STATES.map((s) => s.id) as [HubIdeaState, ...HubIdeaState[]]),
  answer: z.string().trim().max(500).default(''),
});
export type HubIdeaAnswer = z.input<typeof HubIdeaAnswerSchema>;

const IsoTime = z.string().datetime({ offset: true });
const Target = z.number().int().min(1).max(1_000_000).nullable();
export const HUB_CAMPAIGN_CHANNELS_MAX = 20;
const CampaignFields = {
  kind: z.enum(HUB_CAMPAIGN_KINDS.map((k) => k.id) as [HubCampaignKind, ...HubCampaignKind[]]),
  title: z.string().trim().min(1, 'Give the campaign a name').max(100),
  /** What it should achieve. */
  goal: z.string().trim().max(200),
  about: z.string().trim().max(3000),
  /** Posts with it, inside and on social media, belong to the campaign. */
  hashtag: z
    .string()
    .trim()
    .transform((s) => s.replace(/^#+/, '').toLowerCase())
    .refine((s) => /^[\p{L}\p{N}_]{2,50}$/u.test(s) && !/^\d+$/.test(s), {
      message: 'A hashtag is one word of letters and numbers',
    }),
  cover: z.enum(['indigo', 'ocean', 'forest', 'sunset', 'berry', 'teal', 'ruby', 'slate']),
  /** The first one is its home: ideas are shared there. */
  channelIds: z
    .array(ServerIdSchema)
    .min(1, 'Choose a channel')
    .max(HUB_CAMPAIGN_CHANNELS_MAX)
    .transform((l) => [...new Set(l)]),
  startsAt: IsoTime,
  /** Null = until somebody ends it. */
  endsAt: IsoTime.nullable(),
  ideas: z.boolean(),
  voting: z.boolean(),
  /** Votes one person has in this campaign; null = as many as they like. */
  votesEach: z.number().int().min(1).max(50).nullable(),
  targets: z.object({ people: Target, posts: Target, ideas: Target }).partial(),
};
export const CreateHubCampaignSchema = z.object({
  clientId: z.string().min(8).max(64),
  ...CampaignFields,
  goal: CampaignFields.goal.default(''),
  about: CampaignFields.about.default(''),
  cover: CampaignFields.cover.default('indigo'),
  startsAt: CampaignFields.startsAt.nullable().default(null),
  endsAt: CampaignFields.endsAt.default(null),
  ideas: CampaignFields.ideas.default(true),
  voting: CampaignFields.voting.default(true),
  votesEach: CampaignFields.votesEach.default(null),
  targets: CampaignFields.targets.default({}),
  /** Tell the followers of its channels when it starts. */
  tell: z.boolean().default(true),
});
export type CreateHubCampaignRequest = z.input<typeof CreateHubCampaignSchema>;
export const UpdateHubCampaignSchema = z
  .object({ ...CampaignFields, /** Now. */ end: z.literal(true) })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
export type UpdateHubCampaignRequest = z.input<typeof UpdateHubCampaignSchema>;

export type HubCampaignState = 'upcoming' | 'running' | 'over';
export const hubCampaignState = (
  c: { startsAt: Date; endsAt: Date | null },
  now = new Date(),
): HubCampaignState =>
  c.endsAt && c.endsAt <= now ? 'over' : c.startsAt > now ? 'upcoming' : 'running';

export const HUB_CAMPAIGN_FIGURES = [
  { id: 'people', label: 'People who took part' },
  { id: 'posts', label: 'Posts' },
  { id: 'ideas', label: 'Ideas' },
  { id: 'votes', label: 'Votes' },
  { id: 'comments', label: 'Comments' },
  { id: 'reactions', label: 'Reactions' },
  { id: 'views', label: 'Views' },
] as const;
export type HubCampaignCounts = Record<(typeof HUB_CAMPAIGN_FIGURES)[number]['id'], number>;

export interface HubCampaign {
  campaignId: string;
  kind: HubCampaignKind;
  title: string;
  goal: string;
  about: string;
  hashtag: string;
  cover: HubCoverId;
  /** Its channels the reader can open. */
  channels: HubChannelBrief[];
  /** Where ideas are shared. */
  homeId: string;
  startsAt: string;
  endsAt: string | null;
  state: HubCampaignState;
  ideas: boolean;
  voting: boolean;
  votesEach: number | null;
  /** Null = no limit. */
  votesLeft: number | null;
  targets: { people: number | null; posts: number | null; ideas: number | null };
  counts: HubCampaignCounts;
  owner: HubPerson;
  can: { manage: boolean; idea: boolean };
}
export const HubCampaignListSchema = z.object({
  state: z.enum(['current', 'over']).default('current'),
  channelId: ServerIdSchema.optional(),
  cursor: z.string().max(20).optional(),
});
export type HubCampaignListQuery = z.input<typeof HubCampaignListSchema>;
export interface HubCampaignList extends HubListPage<HubCampaign> {
  /** Runs at least one channel, so they can start one. */
  canCreate: boolean;
}

/** GET /v1/hub/campaigns/:id/results: for the people who run it. */
export interface HubCampaignResults {
  days: { day: string; people: number; actions: number }[];
  departments: { name: string; people: number; active: number }[];
  topPosts: HubPost[];
  /** The company's posts for social media with the hashtag; null = not for this reader. */
  social:
    | {
        socialPostId: string;
        text: string;
        status: SocialPostStatus;
        at: string | null;
        accounts: {
          platform: SocialPlatformId;
          account: string;
          status: string;
          url: string | null;
          /** What the platform reported; null = nothing yet, or it doesn't say. */
          metrics: SocialMetrics | null;
        }[];
      }[]
    | null;
}

// ─── library ────────────────────────────────────────────────────────────────

export const HUB_LIBRARY_KINDS = [
  { id: 'document', label: 'Documents', one: 'Document' },
  { id: 'policy', label: 'Policies', one: 'Policy' },
  { id: 'presentation', label: 'Presentations', one: 'Presentation' },
  { id: 'video', label: 'Videos', one: 'Video' },
  { id: 'recording', label: 'Meeting recordings', one: 'Meeting recording' },
  { id: 'link', label: 'Links', one: 'Link' },
  { id: 'other', label: 'Other', one: 'Other' },
] as const;
export type HubLibraryKind = (typeof HUB_LIBRARY_KINDS)[number]['id'];
const KIND_IDS = HUB_LIBRARY_KINDS.map((k) => k.id) as [HubLibraryKind, ...HubLibraryKind[]];
/** What a file most likely is; people can choose another kind. */
export const hubLibraryKindOf = (f: { fileName: string; mimeType: string }): HubLibraryKind =>
  /^(video|audio)\//.test(f.mimeType)
    ? 'video'
    : /\.(pptx?|odp|key|ppsx)$/i.test(f.fileName) || /presentation/.test(f.mimeType)
      ? 'presentation'
      : /^image\//.test(f.mimeType)
        ? 'other'
        : 'document';

const LibraryFields = {
  kind: z.enum(KIND_IDS),
  title: z.string().trim().min(1, 'Give it a name').max(140),
  note: z.string().trim().max(500),
  tags: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(30)
        .transform((s) => s.replace(/^#+/, '').toLowerCase()),
    )
    .max(10)
    .transform((t) => [...new Set(t.filter(Boolean))]),
};
export const CreateHubLibrarySchema = z.object({
  clientId: z.string().min(8).max(64),
  channelId: ServerIdSchema,
  ...LibraryFields,
  note: LibraryFields.note.default(''),
  tags: LibraryFields.tags.default([]),
  source: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('file'),
      /** Uploaded with POST /v1/hub/uploads, or already in the post. */
      attachmentId: ServerIdSchema,
      postId: ServerIdSchema.nullable().default(null),
    }),
    z.object({
      type: z.literal('link'),
      url: z.url({ protocol: /^https?$/ }).max(2000),
    }),
    z.object({ type: z.literal('recording'), recordId: ServerIdSchema }),
  ]),
});
export type CreateHubLibraryRequest = z.input<typeof CreateHubLibrarySchema>;
export const UpdateHubLibrarySchema = z
  .object({ ...LibraryFields, pinned: z.boolean() })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
export type UpdateHubLibraryRequest = z.input<typeof UpdateHubLibrarySchema>;

export interface HubLibraryItem {
  itemId: string;
  channel: HubChannelBrief;
  kind: HubLibraryKind;
  title: string;
  note: string;
  tags: string[];
  pinned: boolean;
  source:
    | { type: 'file'; file: HubFile; postId: string | null }
    | { type: 'link'; url: string }
    /** `open`: this reader may open it; recordings keep their own rules. */
    | { type: 'recording'; recordId: string; at: string | null; open: boolean };
  addedBy: HubPerson;
  at: string;
  can: { edit: boolean; pin: boolean };
}
export const HubLibraryQuerySchema = z.object({
  channelId: ServerIdSchema.optional(),
  q: z.string().trim().max(100).default(''),
  kind: z.enum(KIND_IDS).optional(),
  tag: z.string().trim().max(30).optional(),
  pinned: z.enum(['true', 'false']).optional(),
  cursor: z.string().max(20).optional(),
});
export type HubLibraryQuery = z.input<typeof HubLibraryQuerySchema>;
export interface HubLibraryPage extends HubListPage<HubLibraryItem> {
  /** How many there are of each kind in this place, whatever is searched. */
  kinds: Partial<Record<HubLibraryKind, number>>;
}
/** GET /v1/hub/library/recordings?channelId=: calls of the channel that can be added. */
export interface HubLibraryRecording {
  recordId: string;
  title: string;
  at: string;
}
