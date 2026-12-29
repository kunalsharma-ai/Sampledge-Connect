import { z } from 'zod';
import { LiveBadgeRulesSchema } from './live-badges.js';
import {
  LiveCommentMediaSchema,
  LiveReactionSchema,
  type LiveCommentMedia,
  type LiveDoor,
  type LiveBell,
  type LiveReactionCounts,
} from './live-social.js';
import type {
  LiveBattle,
  LiveLayout,
  LiveMe,
  LivePoll,
  LiveQuestion,
  LiveRecordingStatus,
  LiveStagePerson,
} from './live-stage.js';
import type { NetworkPerson, Relationship } from './network.js';

/**
 * VibeLive (docs/vibelive.md): one person broadcasts, many watch. It lives on the Connect side
 * only, with the Connect identity, follows, blocks and reports people already have. Video goes
 * through the same self-hosted LiveKit server as calls; every number people see is counted by
 * the server from who is really connected.
 */

// ─── what a broadcast is ────────────────────────────────────────────────────

export const LIVE_CATEGORIES = [
  { id: 'social', label: 'Social', hint: 'Casual conversations and hanging out' },
  { id: 'entertainment', label: 'Entertainment', hint: 'Music, comedy, talent and fun' },
  { id: 'educational', label: 'Educational', hint: 'Training, teaching and demonstrations' },
  { id: 'business', label: 'Business', hint: 'Professional talks and networking' },
  { id: 'gaming', label: 'Gaming', hint: 'Play, compete and chat with viewers' },
  { id: 'events', label: 'Events', hint: 'Celebrations, workshops and announcements' },
  { id: 'discussion', label: 'Discussions', hint: 'Talk a topic through together' },
  { id: 'interview', label: 'Interview', hint: 'You and a guest, side by side' },
  { id: 'webinar', label: 'Webinar', hint: 'A structured talk with registration and questions' },
] as const;
export type LiveCategory = (typeof LIVE_CATEGORIES)[number]['id'];
export const LIVE_CATEGORY_IDS = LIVE_CATEGORIES.map((c) => c.id) as [
  LiveCategory,
  ...LiveCategory[],
];
export const liveCategoryLabel = (id: string) =>
  LIVE_CATEGORIES.find((c) => c.id === id)?.label ?? 'Live';

/** Who may find and watch a broadcast. The server checks it on every request. */
export const LIVE_AUDIENCES = [
  { id: 'public', label: 'Public', hint: 'Anyone on SampConnect' },
  { id: 'followers', label: 'Followers', hint: 'People who follow you, and your connections' },
  { id: 'connections', label: 'Connections', hint: 'Only people you are connected with' },
  { id: 'colleagues', label: 'Colleagues', hint: 'Everyone in your organization' },
  { id: 'group', label: 'A group', hint: 'Members of one of your groups' },
  { id: 'private', label: 'Invited people', hint: 'Only the people you pick' },
] as const;
export type LiveAudience = (typeof LIVE_AUDIENCES)[number]['id'];
export const LIVE_AUDIENCE_IDS = LIVE_AUDIENCES.map((a) => a.id) as [
  LiveAudience,
  ...LiveAudience[],
];
export const liveAudienceLabel = (id: string) =>
  LIVE_AUDIENCES.find((a) => a.id === id)?.label ?? 'Public';

export const LIVE_STATES = ['starting', 'live', 'ended'] as const;
export type LiveState = (typeof LIVE_STATES)[number];
/** Why it ended. `host_lost`: the host's connection never came back. */
export const LIVE_END_REASONS = ['host', 'host_lost', 'time_limit', 'moderator'] as const;
export type LiveEndReason = (typeof LIVE_END_REASONS)[number];

// ─── video ──────────────────────────────────────────────────────────────────

export const LIVE_QUALITIES = ['480p', '720p', '1080p'] as const;
export type LiveQuality = (typeof LIVE_QUALITIES)[number];
export const LIVE_ORIENTATIONS = ['landscape', 'portrait'] as const;
export type LiveOrientation = (typeof LIVE_ORIENTATIONS)[number];

export interface LiveVideoLayer {
  /** The long and the short side; portrait swaps them. */
  long: number;
  short: number;
  fps: number;
  maxBitrate: number;
}
/** What the host's camera sends: the top picture plus smaller ones for slow connections. */
export const LIVE_VIDEO: Record<
  LiveQuality,
  { label: string; top: LiveVideoLayer; lower: LiveVideoLayer[] }
> = {
  '480p': {
    label: 'Standard (480p)',
    top: { long: 854, short: 480, fps: 24, maxBitrate: 600_000 },
    lower: [{ long: 426, short: 240, fps: 15, maxBitrate: 180_000 }],
  },
  '720p': {
    label: 'HD (720p)',
    top: { long: 1280, short: 720, fps: 30, maxBitrate: 1_200_000 },
    lower: [
      { long: 640, short: 360, fps: 24, maxBitrate: 400_000 },
      { long: 426, short: 240, fps: 15, maxBitrate: 150_000 },
    ],
  },
  '1080p': {
    label: 'Full HD (1080p)',
    top: { long: 1920, short: 1080, fps: 30, maxBitrate: 2_500_000 },
    lower: [
      { long: 960, short: 540, fps: 25, maxBitrate: 700_000 },
      { long: 426, short: 240, fps: 15, maxBitrate: 150_000 },
    ],
  },
};
/** Guests are smaller on screen, and every one of them is sent to every viewer. */
export const LIVE_GUEST_VIDEO: { top: LiveVideoLayer; lower: LiveVideoLayer[] } = {
  top: { long: 640, short: 360, fps: 24, maxBitrate: 400_000 },
  lower: [{ long: 320, short: 180, fps: 15, maxBitrate: 120_000 }],
};
/** Slides and text: few pictures a second, but sharp. */
export const LIVE_SCREEN_VIDEO: LiveVideoLayer = {
  long: 1920,
  short: 1080,
  fps: 10,
  maxBitrate: 1_200_000,
};
/** The qualities a host may pick under the Console's ceiling. */
export const liveQualitiesUpTo = (max: LiveQuality): LiveQuality[] =>
  LIVE_QUALITIES.slice(0, LIVE_QUALITIES.indexOf(max) + 1);

// ─── limits ─────────────────────────────────────────────────────────────────

export const LIVE_TITLE_MAX = 100;
export const LIVE_DESCRIPTION_MAX = 500;
export const LIVE_COMMENT_MAX = 300;
export const LIVE_INVITE_MAX = 200;
export const LIVE_WORDS_MAX = 100;
export const LIVE_COVER_MAX_BYTES = 600 * 1024;
export const LIVE_THUMB_MAX_BYTES = 80 * 1024;
/** How often the host's app sends a small picture of the broadcast for the live cards. */
export const LIVE_THUMB_EVERY_MS = 60_000;
export const LIVE_SLOW_MODES = [0, 5, 10, 30, 60] as const;
export const LIVE_COUNTDOWN_SECONDS = 3;
/** Reactions one person may send in one message; faster taps are added together. */
export const LIVE_REACT_BURST = 10;
/** Setting up may take this long before the place is given back. */
export const LIVE_STARTING_MINUTES = 10;

/**
 * The Console's settings for everyone (docs/vibelive.md → Server load). Each viewer costs about
 * 1 Mbps of outgoing traffic at 720p, so the numbers here are what keeps the server safe.
 */
export const LiveSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  /** Broadcasts at the same time on the whole server. */
  maxConcurrent: z.number().int().min(1).max(100).default(3),
  maxViewers: z.number().int().min(2).max(3000).default(100),
  maxMinutes: z.number().int().min(5).max(720).default(120),
  maxQuality: z.enum(LIVE_QUALITIES).default('720p'),
  publicAllowed: z.boolean().default(true),
  /** How long viewers wait for a host whose connection dropped. */
  hostGraceSeconds: z.number().int().min(15).max(600).default(90),
  /** Comments are erased this many days after a broadcast; its numbers stay. */
  keepCommentsDays: z.number().int().min(1).max(365).default(30),
  /** People on screen besides the host; 0 switches guests off. */
  maxGuests: z.number().int().min(0).max(8).default(3),
  screenShare: z.boolean().default(true),
  scheduling: z.boolean().default(true),
  rooms: z.boolean().default(true),
  /** Off until somebody decides to spend the server's power on it (about 2 CPU cores each). */
  recording: z.boolean().default(false),
  maxRecordings: z.number().int().min(1).max(20).default(1),
  /** Longest a recording is kept, and how much one person may store. */
  keepRecordingDays: z.number().int().min(1).max(3650).default(30),
  recordingStorageMb: z.number().int().min(100).max(1_000_000).default(2048),
  badges: LiveBadgeRulesSchema.default(LiveBadgeRulesSchema.parse({})),
});
export type LiveSettings = z.infer<typeof LiveSettingsSchema>;
export const DEFAULT_LIVE_SETTINGS: LiveSettings = LiveSettingsSchema.parse({});

/** Outgoing traffic when every place is taken, for the Console's estimate. */
export function livePeakMbps(s: LiveSettings): number {
  const v =
    LIVE_VIDEO[s.maxQuality].top.maxBitrate +
    32_000 +
    s.maxGuests * (LIVE_GUEST_VIDEO.top.maxBitrate + 32_000);
  return Math.round((s.maxConcurrent * s.maxViewers * v) / 1e6);
}

// ─── requests ───────────────────────────────────────────────────────────────

const Id = z.string().min(1).max(80);
const Title = z.string().trim().min(1, 'Give your broadcast a title').max(LIVE_TITLE_MAX);
const Words = z
  .array(z.string().trim().toLowerCase().min(2).max(40))
  .max(LIVE_WORDS_MAX)
  .transform((w) => [...new Set(w)]);

export const LiveAllowSchema = z.object({
  comments: z.boolean().default(true),
  reactions: z.boolean().default(true),
  /** Viewers may see who else is watching. The host always can. */
  audienceList: z.boolean().default(false),
  questions: z.boolean().default(true),
  /** Viewers may ask to come on screen. The host can invite guests either way. */
  guestRequests: z.boolean().default(true),
  /** Viewers may add stickers, GIFs and pictures to comments. */
  media: z.boolean().default(true),
  /** People it isn't for see its title in VibeLive and may ask to watch (live-social.ts). */
  watchRequests: z.boolean().default(false),
});
export type LiveAllow = z.infer<typeof LiveAllowSchema>;
/** What fits each kind of broadcast; the host can change all of it. */
export const LIVE_MODES: Partial<
  Record<
    LiveCategory,
    { allow?: Partial<LiveAllow>; layout?: LiveLayout; slowModeSeconds?: number }
  >
> = {
  educational: { allow: { questions: true, guestRequests: false } },
  webinar: { allow: { questions: true, guestRequests: false }, slowModeSeconds: 10 },
  business: { allow: { questions: true, guestRequests: false } },
  interview: { allow: { guestRequests: false }, layout: 'auto' },
  discussion: { allow: { guestRequests: true, audienceList: true }, layout: 'auto' },
};

export const CreateLiveSchema = z
  .object({
    clientLiveId: z.uuid(),
    title: Title,
    description: z.string().trim().max(LIVE_DESCRIPTION_MAX).default(''),
    category: z.enum(LIVE_CATEGORY_IDS),
    /** ISO 639 code of the language spoken, e.g. `hi`. */
    language: z
      .string()
      .regex(/^[a-z]{2,3}$/)
      .default('en'),
    audience: z.enum(LIVE_AUDIENCE_IDS),
    groupId: Id.nullable().default(null),
    invitedUserIds: z.array(Id).max(LIVE_INVITE_MAX).default([]),
    quality: z.enum(LIVE_QUALITIES).default('720p'),
    orientation: z.enum(LIVE_ORIENTATIONS).default('landscape'),
    allow: LiveAllowSchema.default({
      comments: true,
      reactions: true,
      audienceList: false,
      questions: true,
      guestRequests: true,
      media: true,
      watchRequests: false,
    }),
    slowModeSeconds: z.number().int().min(0).max(300).default(0),
    blockedWords: Words.default([]),
    /** The planned broadcast this one is. */
    eventId: Id.nullable().default(null),
    /** A session of this community room. */
    roomId: Id.nullable().default(null),
  })
  .superRefine((v, c) => {
    if (v.audience === 'group' && !v.groupId)
      c.addIssue({ code: 'custom', path: ['groupId'], message: 'Choose a group' });
    if (v.audience === 'private' && !v.invitedUserIds.length)
      c.addIssue({
        code: 'custom',
        path: ['invitedUserIds'],
        message: 'Invite at least one person',
      });
  });
export type CreateLiveRequest = z.input<typeof CreateLiveSchema>;

/** Host controls while live. */
export const UpdateLiveSchema = z
  .object({
    title: Title,
    description: z.string().trim().max(LIVE_DESCRIPTION_MAX),
    allow: LiveAllowSchema.partial(),
    slowModeSeconds: z.number().int().min(0).max(300),
    blockedWords: Words,
    paused: z.boolean(),
    pinnedCommentId: Id.nullable(),
  })
  .partial();
export type UpdateLiveRequest = z.input<typeof UpdateLiveSchema>;

export const LiveCommentRequestSchema = z
  .object({
    clientCommentId: z.uuid(),
    text: z.string().trim().max(LIVE_COMMENT_MAX).default(''),
    replyTo: Id.nullable().default(null),
    media: LiveCommentMediaSchema.nullable().default(null),
  })
  .refine((c) => c.text || c.media, { path: ['text'], message: 'Write something first' });
export type LiveCommentRequest = z.input<typeof LiveCommentRequestSchema>;

export const LiveReactSchema = z.object({
  liveId: Id,
  kind: LiveReactionSchema,
  n: z.number().int().min(1).max(LIVE_REACT_BURST).default(1),
});

/** What the host does about one viewer. `mute`: no comments for `minutes` (0 = until the end). */
export const LiveViewerActionSchema = z.object({
  action: z.enum(['remove', 'let_back', 'mute', 'unmute', 'block']),
  minutes: z.number().int().min(0).max(1440).default(0),
});
export type LiveViewerActionRequest = z.input<typeof LiveViewerActionSchema>;

export const LIVE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'following', label: 'Following' },
  { id: 'friends', label: 'Friends' },
  { id: 'colleagues', label: 'Colleagues' },
  { id: 'popular', label: 'Popular' },
  { id: 'recent', label: 'Recently started' },
  { id: 'public', label: 'Public' },
] as const;
export type LiveFilter = (typeof LIVE_FILTERS)[number]['id'];
export const LiveListQuerySchema = z.object({
  filter: z.enum(LIVE_FILTERS.map((f) => f.id) as [LiveFilter, ...LiveFilter[]]).default('all'),
  category: z.enum(LIVE_CATEGORY_IDS).optional(),
  q: z.string().trim().max(80).default(''),
});

// ─── what the apps get ──────────────────────────────────────────────────────

export interface LiveComment {
  commentId: string;
  clientCommentId: string;
  liveId: string;
  author: NetworkPerson;
  isHost: boolean;
  text: string;
  media?: LiveCommentMedia | null;
  replyTo: { commentId: string; userId?: string; name: string; text: string } | null;
  /** How often each emoji stands under it. */
  reacts?: LiveReactionCounts;
  /** Your own one; only in pages of comments, never in live updates. */
  myReact?: string | null;
  createdAt: string;
}

export interface LiveCommentPage {
  /** Oldest first. */
  comments: LiveComment[];
  /** Pass as `before` for older ones. */
  next: string | null;
}

/** The part of a broadcast that is the same for everyone watching; sent on every change. */
export interface LiveStatus {
  liveId: string;
  state: LiveState;
  title: string;
  description: string;
  startedAt: string | null;
  endedAt: string | null;
  endReason: LiveEndReason | null;
  /** People connected right now, counted by the server. */
  viewers: number;
  paused: boolean;
  /** The host's connection dropped; the broadcast waits until this time. */
  hostAwayUntil: string | null;
  /** When the Console's time limit ends it. */
  endsAt: string | null;
  allow: LiveAllow;
  slowModeSeconds: number;
  pinned: LiveComment | null;
  /** Guests on screen, without the host. */
  stage: LiveStagePerson[];
  maxGuests: number;
  layout: LiveLayout;
  /** Who is large in the `focus` layout; null: the host. */
  focusUserId: string | null;
  /** Shown to everyone: being answered now, or pinned. `mine` and `voted` are always false. */
  question: LiveQuestion | null;
  poll: LivePoll | null;
  battle: LiveBattle | null;
  recording: LiveRecordingStatus | null;
  moderatorIds: string[];
}

export interface LiveView extends LiveStatus {
  /** How long viewers wait for a host whose connection is gone. */
  graceSeconds: number;
  host: NetworkPerson;
  category: LiveCategory;
  language: string;
  audience: LiveAudience;
  orientation: LiveOrientation;
  quality: LiveQuality;
  hasCover: boolean;
  /** Changes with every new picture of the broadcast; null before the first. */
  thumbAt: string | null;
  isHost: boolean;
  relationship: Relationship | null;
  /** The host stopped your comments until then (`forever` = until it ends). */
  mutedUntil: string | 'forever' | null;
  /** People you blocked: their comments aren't shown to you. */
  hiddenUserIds: string[];
  /** Host only. */
  blockedWords?: string[];
  me: LiveMe;
  /** Joined now: is it possible at all here? */
  can: { screen: boolean; record: boolean };
  roomId: string | null;
  eventId: string | null;
  /** Whether you hear when this host goes live. */
  bell?: LiveBell;
}

export interface LiveJoin {
  live: LiveView;
  join: { url: string; token: string; expiresAt: string };
}

export interface LivePage {
  items: LiveView[];
  /** Everything on air that you may watch, whatever the filter. */
  total: number;
  /** On air for others, where you may ask to come in. */
  doors?: LiveDoor[];
}

/** GET /v1/network/live/setup: what you may do before going live. */
export interface LiveSetup {
  canGoLive: boolean;
  /** Why not, in words for the person. */
  reason: string | null;
  qualities: LiveQuality[];
  audiences: LiveAudience[];
  comments: boolean;
  reactions: boolean;
  maxViewers: number;
  maxMinutes: number;
  groups: { groupId: string; name: string; members: number }[];
  /** You are on air already (perhaps on another device). */
  current: { liveId: string; title: string; state: LiveState } | null;
  maxGuests: number;
  screenShare: boolean;
  scheduling: boolean;
  rooms: boolean;
  recording: boolean;
  /** What you used last time. */
  last: Pick<CreateLiveRequest, 'category' | 'language' | 'quality' | 'orientation'> | null;
}

export interface LiveViewer {
  person: NetworkPerson;
  online: boolean;
  joinedAt: string;
  mutedUntil: string | 'forever' | null;
  removed: boolean;
}

/** Counted by the server from connections, comments and taps. Host only. */
export interface LiveSummary {
  liveId: string;
  title: string;
  category: LiveCategory;
  audience: LiveAudience;
  hasCover: boolean;
  startedAt: string;
  endedAt: string | null;
  endReason: LiveEndReason | null;
  durationSeconds: number;
  uniqueViewers: number;
  peakViewers: number;
  /** All viewers' time added together. */
  watchSeconds: number;
  averageWatchSeconds: number;
  comments: number;
  commenters: number;
  reactions: LiveReactionCounts;
  reactionTotal: number;
  newFollowers: number;
  questions: number;
  guests: number;
  pollVoters: number;
  replayViews: number;
  replayId: string | null;
}

export interface LiveMinePage {
  items: LiveSummary[];
  next: string | null;
}

/** GET /v1/platform/live */
export interface LiveConsoleView {
  settings: LiveSettings;
  updatedAt: string | null;
  updatedByName: string | null;
  /** The media server is set up for the Connect side. */
  mediaReady: boolean;
  now: {
    liveId: string;
    title: string;
    host: NetworkPerson;
    audience: LiveAudience;
    startedAt: string;
    viewers: number;
    peakViewers: number;
    openReports: number;
  }[];
  last30Days: { broadcasts: number; hosts: number; viewers: number; watchHours: number };
  suspended: { person: NetworkPerson; reason: string; at: string; byName: string }[];
  /** The recorder (egress) is set up on this server. */
  recorderReady: boolean;
  recordings: { count: number; bytes: number; now: number };
  featured: NetworkPerson[];
}
export const LiveFeatureSchema = z.object({
  handle: z.string().trim().min(1).max(60),
  featured: z.boolean(),
});
export const LiveSuspendSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().trim().max(300).default(''),
});
export const LiveStopSchema = z.object({
  reason: z.string().trim().min(3, 'Say why, for the audit log').max(300),
});

// ─── live updates ───────────────────────────────────────────────────────────

export interface LiveViewersEvent {
  liveId: string;
  viewers: number;
}
/** Several at once: comments of a busy broadcast are sent together four times a second. */
export interface LiveCommentsEvent {
  liveId: string;
  comments: LiveComment[];
}
export interface LiveCommentRemovedEvent {
  liveId: string;
  commentIds: string[];
}
/** The reactions under one comment, gathered like the comments themselves. */
export interface LiveCommentReactsEvent {
  liveId: string;
  reacts: { commentId: string; counts: LiveReactionCounts }[];
}
export interface LiveReactionsEvent {
  liveId: string;
  counts: LiveReactionCounts;
}
/** Only to the person it is about, on all their devices. */
export interface LiveYouEvent {
  liveId: string;
  /** `let_in`, `declined`: the host answered your request to watch. */
  what: 'removed' | 'muted' | 'unmuted' | 'me' | 'let_in' | 'declined';
  mutedUntil: string | 'forever' | null;
  /** `me`: your role, your place on screen or your votes changed. */
  me?: LiveMe;
}

export type LiveListName = 'questions' | 'guests' | 'door';

/** The live updates as one stream, the way the apps' screens follow them. */
export type LiveChange =
  | { what: 'feed'; liveId: string }
  | { what: 'status'; liveId: string; status: LiveStatus }
  | { what: 'viewers'; liveId: string; viewers: number }
  | { what: 'comments'; liveId: string; comments: LiveComment[] }
  | { what: 'removed'; liveId: string; commentIds: string[] }
  | { what: 'reactions'; liveId: string; counts: LiveReactionCounts }
  | { what: 'reacts'; liveId: string; reacts: LiveCommentReactsEvent['reacts'] }
  | { what: 'you'; liveId: string; you: LiveYouEvent }
  /** The list of questions or of people asking to join or to watch changed: read it again. */
  | { what: 'lists'; liveId: string; list: LiveListName };

// ─── helpers both apps use ──────────────────────────────────────────────────

export const liveLinkPath = (liveId: string) => `/app?s=live&live=${encodeURIComponent(liveId)}`;

export function liveDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const p = (n: number) => String(n).padStart(2, '0');
  const rest = `${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
  return h ? `${h}:${rest}` : rest;
}

export function liveCount(n: number): string {
  if (n < 1000) return String(n);
  const k = Math.floor(n / 100) / 10;
  return `${Number.isInteger(k) ? k.toFixed(0) : k}K`;
}

/** Whether a comment holds one of the host's words (whole words, any case). */
export function liveBlockedWord(text: string, words: readonly string[]): string | null {
  const t = ` ${text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')} `;
  return (
    words.find((w) => t.includes(` ${w.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `)) ?? null
  );
}

/** Newest last, each once, at most `max`: what the comment lists on web and phone hold. */
export function mergeLiveComments(
  have: readonly LiveComment[],
  add: readonly LiveComment[],
  max = 300,
): LiveComment[] {
  const by = new Map(have.map((c) => [c.commentId, c]));
  for (const c of add) by.set(c.commentId, c);
  return [...by.values()]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.commentId < b.commentId ? -1 : 1))
    .slice(-max);
}
