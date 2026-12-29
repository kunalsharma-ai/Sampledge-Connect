import { z } from 'zod';
import {
  LIVE_AUDIENCE_IDS,
  LIVE_CATEGORY_IDS,
  LIVE_DESCRIPTION_MAX,
  LIVE_INVITE_MAX,
  LIVE_TITLE_MAX,
  type LiveAudience,
  type LiveCategory,
  type LiveSummary,
  type LiveView,
} from './live.js';
import { LIVE_ALERT_IDS, type LiveBell, type LiveDoor } from './live-social.js';
import type { LiveBadgeId } from './live-badges.js';
import { LIVE_MOD_RIGHT_IDS, type LiveModerator } from './live-stage.js';
import type { NetworkPerson, Relationship } from './network.js';

/**
 * VibeLive around the broadcasts (docs/vibelive.md): planned ones, community rooms, recordings,
 * creator pages, Explore and the numbers.
 */

const Id = z.string().min(1).max(80);
const Zone = z
  .string()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Unknown time zone');
const About = {
  title: z.string().trim().min(1, 'Give it a title').max(LIVE_TITLE_MAX),
  description: z.string().trim().max(LIVE_DESCRIPTION_MAX),
  category: z.enum(LIVE_CATEGORY_IDS),
  language: z.string().regex(/^[a-z]{2,3}$/),
  audience: z.enum(LIVE_AUDIENCE_IDS),
  groupId: Id.nullable(),
  invitedUserIds: z.array(Id).max(LIVE_INVITE_MAX),
};
const audienceRule = (
  v: { audience?: string; groupId?: string | null; invitedUserIds?: string[] },
  c: { addIssue(i: { code: 'custom'; path: string[]; message: string }): void },
) => {
  if (v.audience === 'group' && !v.groupId)
    c.addIssue({ code: 'custom', path: ['groupId'], message: 'Choose a group' });
  if (v.audience === 'private' && !v.invitedUserIds?.length)
    c.addIssue({ code: 'custom', path: ['invitedUserIds'], message: 'Invite at least one person' });
};

// ─── planned broadcasts ─────────────────────────────────────────────────────

/** Not started this long after its time: it counts as missed. */
export const LIVE_EVENT_LATE_MINUTES = 120;
export const LIVE_EVENT_REMINDERS = [0, 10, 30, 60, 1440] as const;
export const LIVE_EVENT_AHEAD_DAYS = 180;
export const LIVE_EVENTS_MAX = 50;

const EventFields = z.object({
  ...About,
  startsAt: z.iso.datetime(),
  /** Where the host is; everybody sees their own local time. */
  timeZone: Zone,
  minutes: z.number().int().min(5).max(720),
  /** Only people who registered may watch. */
  registration: z.boolean(),
  /** Asked to come on screen. */
  guestIds: z.array(Id).max(8),
  /** Put it in the host's own calendar. */
  calendar: z.boolean(),
});
export const CreateLiveEventSchema = EventFields.partial({
  description: true,
  language: true,
  groupId: true,
  invitedUserIds: true,
  minutes: true,
  registration: true,
  guestIds: true,
  calendar: true,
})
  .extend({ clientEventId: z.uuid() })
  .superRefine(audienceRule);
export type CreateLiveEvent = z.input<typeof CreateLiveEventSchema>;
export const UpdateLiveEventSchema = EventFields.omit({ calendar: true }).partial();
export type UpdateLiveEvent = z.input<typeof UpdateLiveEventSchema>;
/** Your own answer to a planned broadcast. */
export const LiveEventMeSchema = z.object({
  going: z.boolean(),
  /** Minutes before the start; null for no reminder. */
  remindMinutes: z
    .number()
    .int()
    .refine((m) => (LIVE_EVENT_REMINDERS as readonly number[]).includes(m))
    .nullable()
    .default(10),
  calendar: z.boolean().default(false),
});
export type LiveEventMe = z.input<typeof LiveEventMeSchema>;

export type LiveEventState = 'scheduled' | 'live' | 'done' | 'cancelled' | 'missed';
export interface LiveEvent {
  eventId: string;
  state: LiveEventState;
  host: NetworkPerson;
  isHost: boolean;
  title: string;
  description: string;
  category: LiveCategory;
  language: string;
  audience: LiveAudience;
  groupId: string | null;
  invitedUserIds?: string[];
  hasCover: boolean;
  startsAt: string;
  timeZone: string;
  minutes: number;
  registration: boolean;
  guests: NetworkPerson[];
  /** You are asked to come on screen. */
  isGuest: boolean;
  goingCount: number;
  me: { going: boolean; remindMinutes: number | null; calendar: boolean };
  room: { roomId: string; name: string } | null;
  /** The broadcast, once it is on or was on. */
  liveId: string | null;
}
export interface LiveEventPage {
  items: LiveEvent[];
}

// ─── community rooms ────────────────────────────────────────────────────────

export const LIVE_ROOMS_MAX = 10;
export const LIVE_POST_MAX = 1000;
const Weekly = z.object({
  /** 0 = Sunday. */
  weekdays: z
    .array(z.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .transform((d) => [...new Set(d)].sort()),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timeZone: Zone,
  minutes: z.number().int().min(5).max(720),
});
export type LiveRoomTimes = z.infer<typeof Weekly>;
const RoomFields = z.object({
  name: z.string().trim().min(2, 'Give the room a name').max(60),
  description: z.string().trim().max(LIVE_DESCRIPTION_MAX),
  category: z.enum(LIVE_CATEGORY_IDS),
  language: z.string().regex(/^[a-z]{2,3}$/),
  audience: z.enum(['public', 'followers', 'connections', 'colleagues']),
  /** Null: sessions whenever somebody starts one. */
  times: Weekly.nullable(),
});
export const CreateLiveRoomSchema = RoomFields.partial({
  description: true,
  language: true,
  times: true,
}).extend({ clientRoomId: z.uuid() });
export type CreateLiveRoom = z.input<typeof CreateLiveRoomSchema>;
export const UpdateLiveRoomSchema = RoomFields.partial();
export type UpdateLiveRoom = z.input<typeof UpdateLiveRoomSchema>;
export const LiveRoomModeratorSchema = z.object({
  rights: z.array(z.enum(LIVE_MOD_RIGHT_IDS)),
});
export const LiveRoomPostSchema = z.object({
  clientPostId: z.uuid(),
  text: z.string().trim().min(1).max(LIVE_POST_MAX),
});

export const LIVE_ROOM_IDEAS = [
  { name: 'Technology Talk', category: 'educational' },
  { name: 'Gaming Night', category: 'gaming' },
  { name: 'Business Discussions', category: 'business' },
  { name: 'Learning Hour', category: 'educational' },
  { name: 'Friday Fun', category: 'entertainment' },
] as const satisfies readonly { name: string; category: LiveCategory }[];

export interface LiveCommunityRoom {
  roomId: string;
  name: string;
  description: string;
  category: LiveCategory;
  language: string;
  audience: LiveAudience;
  owner: NetworkPerson;
  isOwner: boolean;
  /** The owner and moderators start its broadcasts. */
  mayHost: boolean;
  moderators: LiveModerator[];
  times: LiveRoomTimes | null;
  followers: number;
  following: boolean;
  next: LiveEvent | null;
  /** On air now. */
  liveId: string | null;
  sessions: number;
}
export interface LiveRoomPost {
  postId: string;
  author: NetworkPerson;
  text: string;
  createdAt: string;
  canDelete: boolean;
}
export interface LiveRoomPostPage {
  /** Newest first. */
  posts: LiveRoomPost[];
  next: string | null;
}
/** A finished broadcast as its viewers may see it: no private numbers. */
export interface LivePast {
  liveId: string;
  host: NetworkPerson;
  title: string;
  category: LiveCategory;
  startedAt: string;
  durationSeconds: number;
  hasCover: boolean;
  replayId: string | null;
}

// ─── recordings ─────────────────────────────────────────────────────────────

export const LIVE_REPLAY_DAYS = [7, 30, 90, 365] as const;
/** Who may watch the replay; `private`: only the host. */
export const LIVE_REPLAY_AUDIENCES = [
  { id: 'private', label: 'Only me' },
  { id: 'public', label: 'Public' },
  { id: 'followers', label: 'Followers' },
  { id: 'connections', label: 'Connections' },
  { id: 'colleagues', label: 'Colleagues' },
  { id: 'same', label: 'The people who could watch live' },
] as const;
export type LiveReplayAudience = (typeof LIVE_REPLAY_AUDIENCES)[number]['id'];
const REPLAY_IDS = LIVE_REPLAY_AUDIENCES.map((a) => a.id) as [
  LiveReplayAudience,
  ...LiveReplayAudience[],
];
export const UpdateLiveReplaySchema = z
  .object({
    title: About.title,
    audience: z.enum(REPLAY_IDS),
    allowDownload: z.boolean(),
    /** Counted from now; at most the Console's limit. */
    keepDays: z.number().int().min(1).max(3650),
  })
  .partial();
export type UpdateLiveReplay = z.input<typeof UpdateLiveReplaySchema>;
export interface LiveReplay {
  replayId: string;
  liveId: string;
  state: 'saving' | 'ready' | 'failed';
  host: NetworkPerson;
  isHost: boolean;
  title: string;
  category: LiveCategory;
  audience: LiveReplayAudience;
  allowDownload: boolean;
  hasCover: boolean;
  recordedAt: string;
  durationSeconds: number;
  sizeBytes: number;
  expiresAt: string | null;
  /** People who watched it; the host only. */
  views: number | null;
}
export interface LiveReplayPage {
  items: LiveReplay[];
  usedBytes: number;
  limitBytes: number;
}
export interface LiveReplayUrl {
  url: string;
  expiresAt: string;
}

// ─── creators ───────────────────────────────────────────────────────────────

export interface LiveCreator {
  person: NetworkPerson;
  relationship: Relationship | null;
  /** Whether you hear when they go live. */
  bell: LiveBell;
  bio: string | null;
  followers: number;
  following: number;
  broadcasts: number;
  badges: { id: LiveBadgeId; label: string; rule: string }[];
  categories: LiveCategory[];
  live: LiveView | null;
  upcoming: LiveEvent[];
  recent: LivePast[];
  replays: LiveReplay[];
  rooms: LiveCommunityRoom[];
}

// ─── explore ────────────────────────────────────────────────────────────────

/** Your own choices for Explore. Off means off: nothing is suggested from it. */
export const LivePrefsSchema = z.object({
  categories: z
    .array(z.enum(LIVE_CATEGORY_IDS))
    .transform((c) => [...new Set(c)])
    .default([]),
  /** Suggest from the people you follow and the categories you watch. */
  personal: z.boolean().default(true),
  /** Keep the list of what you watched. */
  history: z.boolean().default(true),
  /** Who you hear about when they go live. */
  alerts: z.enum(LIVE_ALERT_IDS).default('known'),
});
export type LivePrefs = z.infer<typeof LivePrefsSchema>;
export interface LiveCreatorCard {
  person: NetworkPerson;
  followers: number;
  broadcasts: number;
  liveId: string | null;
}
export interface LiveExplore {
  prefs: LivePrefs;
  doors: LiveDoor[];
  trending: LiveView[];
  following: LiveView[];
  forYou: LiveView[];
  upcoming: LiveEvent[];
  creators: LiveCreatorCard[];
  categories: { id: LiveCategory; live: number; upcoming: number }[];
  rooms: LiveCommunityRoom[];
  replays: LiveReplay[];
  watched: LivePast[];
}

// ─── numbers ────────────────────────────────────────────────────────────────

export const LIVE_ANALYTICS_DAYS = [7, 30, 90, 365] as const;
export interface LiveTotals {
  broadcasts: number;
  viewers: number;
  peak: number;
  watchSeconds: number;
  averageWatchSeconds: number;
  liveSeconds: number;
  comments: number;
  questions: number;
  reactions: number;
  newFollowers: number;
  guests: number;
  pollVoters: number;
  replayViews: number;
}
export interface LiveAnalytics {
  days: number;
  now: LiveTotals;
  /** The same length of time before. */
  before: LiveTotals;
  /** Oldest first, one for each broadcast, at most 60. */
  sessions: LiveSummary[];
  categories: { id: LiveCategory; broadcasts: number; viewers: number }[];
}
export interface LiveReport {
  summary: LiveSummary;
  /** It was the host's first one. */
  first: boolean;
  /** People watching, minute by minute. */
  timeline: { minute: number; viewers: number }[];
  /** Share of viewers (0 to 100) who stayed at least that part (0, 10 … 100 %) of it. */
  retention: number[];
  polls: {
    question: string;
    kind: 'poll' | 'quiz';
    voters: number;
    options: { text: string; votes: number; correct: boolean }[];
  }[];
  questions: { text: string; votes: number; answered: boolean }[];
  battles: { names: [string, string]; votes: [number, number]; winner: string | null }[];
}

/** What a VibeLive link points at. One address for all, so old links keep working. */
export interface LiveOpen {
  what: 'live' | 'event' | 'replay' | 'room';
  id: string;
}
