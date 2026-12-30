import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import type { NotificationKind } from './notifications.js';
import {
  CUSTOM_TONE_ID_RE,
  CUSTOM_TONES_MAX,
  CustomToneSchema,
  NOTIFICATION_PREVIEW_MODES,
  NOTIFICATION_PRIORITIES,
  NotificationContentSchema,
  NotificationLookSchema,
  NotificationTimingSchema,
  QUIET_SCHEDULES_MAX,
  QuietScheduleSchema,
  VIBRATION_PATTERNS,
  NOTIFICATION_FREQUENCY_MS,
  SHORT_PREVIEW_LENGTH,
  VIBRATION_PATTERN_MS,
  type CustomTone,
  type NotificationContent,
  type NotificationPreviewMode,
  type NotificationPriority,
} from './notification-style.js';
import { inDndSchedule } from './status.js';

/**
 * Notification settings (docs/notifications.md): which kinds of activity reach you, with which
 * sound, in the app and as a push when SampConnect is closed. One value per person per
 * account (work and personal each have their own), synced to every device.
 *
 * Calls keep their ringtones in call sounds (call-sounds.ts); here they only decide whether a
 * call or missed call may notify you at all.
 */

/** Notification tones, all synthesised for SampConnect (scripts/make-ringtones.mjs). */
export const NOTIFICATION_TONE_IDS = [
  'tone-pop',
  'tone-chirp',
  'tone-ping',
  'tone-knock',
  'tone-sparkle',
  'tone-tap',
  'tone-swoosh',
  'tone-chime',
  'tone-bell',
  'tone-fanfare',
  'tone-ding',
  'tone-note',
] as const;
export type NotificationToneId = (typeof NOTIFICATION_TONE_IDS)[number];

export interface NotificationToneInfo {
  id: NotificationToneId;
  name: string;
  description: string;
}

export const NOTIFICATION_TONES: readonly NotificationToneInfo[] = [
  { id: 'tone-pop', name: 'Bubble', description: 'A round, friendly pop.' },
  { id: 'tone-chirp', name: 'Chirp', description: 'Two quick rising notes.' },
  { id: 'tone-ping', name: 'Ping', description: 'A bright ping that gets attention.' },
  { id: 'tone-knock', name: 'Knock knock', description: 'A soft wooden double knock.' },
  { id: 'tone-sparkle', name: 'Sparkle', description: 'A tiny glassy shimmer.' },
  { id: 'tone-tap', name: 'Tap', description: 'One light tap. Very subtle.' },
  { id: 'tone-swoosh', name: 'Swoosh', description: 'A quick upward glide.' },
  { id: 'tone-chime', name: 'Chime', description: 'Three bells, like a meeting room door.' },
  { id: 'tone-bell', name: 'Desk bell', description: 'A clear single bell.' },
  { id: 'tone-fanfare', name: 'Fanfare', description: 'A short happy flourish.' },
  { id: 'tone-ding', name: 'Ding', description: 'A crisp two-note ding.' },
  { id: 'tone-note', name: 'Note', description: 'A calm marimba note.' },
];

export const NotificationToneSchema = z.enum(NOTIFICATION_TONE_IDS);
/** A tone, a tone you uploaded (`custom-…`), or `none` (the notification still shows, silently). */
export const ToneChoiceSchema = z.union([
  NotificationToneSchema,
  z.literal('none'),
  z.string().regex(CUSTOM_TONE_ID_RE),
]);
export type ToneChoice = z.infer<typeof ToneChoiceSchema>;

export const NOTIFICATION_CATEGORY_IDS = [
  'messages',
  'groups',
  'mentions',
  'calls',
  'missed_calls',
  'connections',
  'reactions',
  'comments',
  'shares',
  'posts',
  'meetings',
  'work',
  'celebrations',
  'reminders',
  'online',
  'games',
  'loop',
  'publishing',
  'followers',
  'stories',
  'live',
  'live_stage',
  'live_events',
  'jobs',
  'community_posts',
  'benefits',
  'benefit_offers',
  'streaks',
  'achievements',
  'communities',
  'announcements',
  'support',
  'security',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORY_IDS)[number];
export const NotificationCategorySchema = z.enum(NOTIFICATION_CATEGORY_IDS);

export interface NotificationCategoryInfo {
  id: NotificationCategory;
  name: string;
  description: string;
  /** Default tone. Calls and missed calls use call sounds instead (`null`). */
  tone: NotificationToneId | null;
  /** Off by default as a push (still shown in the app). */
  pushOffByDefault?: boolean;
  /** Only in organization (work) accounts. */
  workOnly?: boolean;
  /** Section of the settings list. */
  group: NotificationCategoryGroup;
  /** Says what it is without saying anything private ("New message"). */
  generic: string;
}

export const NOTIFICATION_CATEGORY_GROUPS = [
  { id: 'chats', name: 'Messages and calls' },
  { id: 'social', name: 'People and posts' },
  { id: 'play', name: 'Games, streaks and rewards' },
  { id: 'work', name: 'Work and calendar' },
  { id: 'app', name: 'Reminders and SampConnect' },
] as const;
export type NotificationCategoryGroup = (typeof NOTIFICATION_CATEGORY_GROUPS)[number]['id'];

export const NOTIFICATION_CATEGORIES: readonly NotificationCategoryInfo[] = [
  {
    id: 'messages',
    group: 'chats',
    generic: 'New message',
    name: 'Direct messages',
    description: 'Someone sends you a message.',
    tone: 'tone-pop',
  },
  {
    id: 'groups',
    group: 'chats',
    generic: 'New group message',
    name: 'Group messages',
    description: 'New messages in groups and communities, and being added to one.',
    tone: 'tone-chirp',
  },
  {
    id: 'mentions',
    group: 'chats',
    generic: 'You were mentioned',
    name: 'Mentions and replies',
    description: 'Someone mentions or tags you, or replies to you.',
    tone: 'tone-ping',
  },
  {
    id: 'calls',
    group: 'chats',
    generic: 'Incoming call',
    name: 'Incoming calls',
    description: 'Voice and video calls ring with the tones in Call sounds.',
    tone: null,
  },
  {
    id: 'missed_calls',
    group: 'chats',
    generic: 'Missed call',
    name: 'Missed calls',
    description: 'A call you didn’t answer.',
    tone: null,
  },
  {
    id: 'connections',
    group: 'social',
    generic: 'New connection request',
    name: 'Friend and connection requests',
    description: 'Connection requests and accepted requests.',
    tone: 'tone-knock',
  },
  {
    id: 'reactions',
    group: 'social',
    generic: 'New reaction',
    name: 'Likes and reactions',
    description: 'Likes and reactions on your posts, comments and statuses.',
    tone: 'tone-sparkle',
  },
  {
    id: 'comments',
    group: 'social',
    generic: 'New comment',
    name: 'Comments',
    description: 'Comments on your posts and statuses, and replies to your comments.',
    tone: 'tone-tap',
  },
  {
    id: 'shares',
    group: 'social',
    generic: 'Your post was shared',
    name: 'Reposts and shares',
    description: 'Someone reposts, quotes or shares your post.',
    tone: 'tone-swoosh',
  },
  {
    id: 'posts',
    group: 'social',
    generic: 'New post',
    name: 'Posts and publishing',
    description: 'New posts from people you follow, and your own posts going live or failing.',
    tone: 'tone-note',
  },
  {
    id: 'meetings',
    group: 'work',
    generic: 'Meeting update',
    name: 'Meetings and calendar',
    description: 'Invitations, changes, cancellations and reminders.',
    tone: 'tone-chime',
  },
  {
    id: 'work',
    group: 'work',
    generic: 'Work update',
    name: 'Tasks, approvals and alerts',
    description: 'Tasks for you, approvals to decide, module alerts and Your Voice answers.',
    tone: 'tone-ding',
    workOnly: true,
  },
  {
    id: 'loop',
    group: 'chats',
    generic: 'Shared component updated',
    name: 'Loop components',
    description:
      'Tasks assigned to you, due dates, checklist items done, votes and edits to components you made or worked on.',
    tone: 'tone-ding',
  },
  {
    id: 'celebrations',
    group: 'play',
    generic: 'Celebration',
    name: 'Birthdays and wishes',
    description: 'Birthdays, birthday wishes for you and celebrations.',
    tone: 'tone-fanfare',
  },
  {
    id: 'reminders',
    group: 'app',
    generic: 'Reminder',
    name: 'Reminders',
    description:
      '“Remind me” on a message, your My Calendar reminders, festivals and special days, storage warnings, backups and documents that run out.',
    tone: 'tone-bell',
  },
  {
    id: 'online',
    group: 'social',
    generic: 'Someone is online',
    name: 'Online now alerts',
    description:
      'A pop-up when a colleague or friend comes online, so you can chat while they’re around.',
    tone: 'tone-sparkle',
    pushOffByDefault: true,
  },
  {
    id: 'games',
    group: 'play',
    generic: 'Game update',
    name: 'Games',
    description: 'Game invites, your turn, results, challenges and daily games.',
    tone: 'tone-chime',
  },
  {
    id: 'publishing',
    group: 'social',
    generic: 'Social Studio update',
    name: 'Social Studio',
    description:
      'Your posts to Instagram, YouTube, X and other accounts went live, failed or need you.',
    tone: 'tone-bell',
  },
  {
    id: 'followers',
    group: 'social',
    generic: 'New follower',
    name: 'New followers',
    description: 'Someone follows you, asks to follow you or accepts your follow request.',
    tone: 'tone-knock',
  },
  {
    id: 'stories',
    group: 'social',
    generic: 'New story',
    name: 'Stories and status updates',
    description: 'New stories and statuses from people you follow, and replies to yours.',
    tone: 'tone-note',
  },
  {
    id: 'live',
    group: 'social',
    generic: 'Live now',
    name: 'Vibe Live broadcasts',
    description: 'People you know go live, invitations, and hosts who let you watch.',
    tone: 'tone-sparkle',
  },
  {
    id: 'live_stage',
    group: 'social',
    generic: 'Vibe Live invitation',
    name: 'Vibe Live guests and moderators',
    description: 'You are asked on screen, made a moderator or mentioned; viewers ask to join you.',
    tone: 'tone-sparkle',
  },
  {
    id: 'live_events',
    group: 'social',
    generic: 'Upcoming broadcast',
    name: 'Vibe Live plans and replays',
    description: 'Planned broadcasts, reminders before they start, and new replays.',
    tone: 'tone-note',
  },
  {
    id: 'jobs',
    group: 'social',
    generic: 'News about a job',
    name: 'Jobs',
    description:
      'New jobs that fit what your badge says you look for, applications, answers and comments.',
    tone: 'tone-note',
  },
  {
    id: 'community_posts',
    group: 'social',
    generic: 'News in Community Posts',
    name: 'Community Posts',
    description: 'New posts in the communities you follow, and posts a connection shared with you.',
    tone: 'tone-note',
  },
  {
    id: 'benefits',
    group: 'play',
    generic: 'News about your reward',
    name: 'My Rewards',
    description: 'Rewards that are ready, checked, given back or about to run out.',
    tone: 'tone-sparkle',
  },
  {
    id: 'benefit_offers',
    group: 'play',
    generic: 'News in Rewards & Benefits',
    name: 'New rewards and offers',
    description: 'New rewards, a turn that opened, and rewards your SampCoins now reach.',
    tone: 'tone-note',
  },
  {
    id: 'streaks',
    group: 'play',
    generic: 'Streak update',
    name: 'Streak reminders',
    description: 'Your streak is waiting, at risk, kept, recovered or hit a milestone.',
    tone: 'tone-sparkle',
  },
  {
    id: 'achievements',
    group: 'play',
    generic: 'New achievement',
    name: 'Achievements and rewards',
    description: 'Badges, trophies, levels and rewards you unlocked.',
    tone: 'tone-fanfare',
  },
  {
    id: 'communities',
    group: 'social',
    generic: 'Community update',
    name: 'Events and communities',
    description: 'Activity, events and challenges in communities you joined.',
    tone: 'tone-chirp',
  },
  {
    id: 'announcements',
    group: 'app',
    generic: 'Announcement',
    name: 'Announcements',
    description: 'News from SampConnect and your organization.',
    tone: 'tone-chime',
    // On outside the app by default too (Kunal 2026-12-16: every kind reaches the browser).
  },
  {
    id: 'support',
    group: 'app',
    generic: 'Support Team',
    name: 'Support Team',
    description: 'The Support Team answers you or has news for everybody.',
    tone: 'tone-chime',
  },
  {
    id: 'security',
    group: 'app',
    generic: 'Security alert',
    name: 'Sign-in and security',
    description: 'Your account signed in on a new device. Email alerts are always sent.',
    tone: 'tone-ping',
  },
];

/** Category info by id. */
export function notificationCategoryInfo(id: NotificationCategory): NotificationCategoryInfo {
  return NOTIFICATION_CATEGORIES.find((c) => c.id === id)!;
}

/** Who may trigger an "online now" pop-up (Team status, docs/team-status.md). */
export const ONLINE_ALERT_WHO = ['favourites', 'everyone'] as const;
export type OnlineAlertWho = (typeof ONLINE_ALERT_WHO)[number];
/** Minutes before the same person can pop up again. */
export const ONLINE_ALERT_COOLDOWNS = [15, 30, 60, 120, 240] as const;

export const OnlineAlertPrefsSchema = z.object({
  /** favourites: only people you starred in Team status; everyone: anyone you can see. */
  who: z.enum(ONLINE_ALERT_WHO).default('everyone'),
  /** The same person pops up at most once in this many minutes. */
  cooldownMinutes: z.number().int().min(5).max(1440).default(60),
});
export type OnlineAlertPrefs = z.infer<typeof OnlineAlertPrefsSchema>;

/** A named set of tones, volume and vibration you can switch to in one tap. */
export const SoundProfileSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  tones: z.partialRecord(NotificationCategorySchema, ToneChoiceSchema),
  sounds: z.boolean().default(true),
  volume: z.number().int().min(0).max(100).default(80),
  vibrate: z.boolean().default(true),
});
export type SoundProfile = z.infer<typeof SoundProfileSchema>;
export const SOUND_PROFILES_MAX = 10;

export const CategoryPrefSchema = z.object({
  /** Push to phones and browsers when SampConnect isn't open. */
  push: z.boolean(),
  /** Banner inside the app while it's open. */
  inApp: z.boolean(),
  /** Tone (ignored for calls and missed calls, which use call sounds). */
  sound: ToneChoiceSchema,
  /** How much its notifications say; `default` follows Content. */
  preview: z.union([z.literal('default'), z.enum(NOTIFICATION_PREVIEW_MODES)]).default('default'),
  /** high / normal / low (deliver quietly). */
  priority: z.enum(NOTIFICATION_PRIORITIES).default('normal'),
  /** Vibrate for this kind (phones; when Vibrate is on). */
  vibrate: z.boolean().default(true),
});
export type CategoryPref = z.infer<typeof CategoryPrefSchema>;

export function defaultCategoryPref(id: NotificationCategory): CategoryPref {
  const c = NOTIFICATION_CATEGORIES.find((x) => x.id === id)!;
  return {
    push: !c.pushOffByDefault,
    inApp: true,
    sound: c.tone ?? 'none',
    preview: 'default',
    priority: 'normal',
    vibrate: true,
  };
}

const categoriesShape = Object.fromEntries(
  NOTIFICATION_CATEGORY_IDS.map((id) => [id, CategoryPrefSchema.default(defaultCategoryPref(id))]),
) as Record<NotificationCategory, z.ZodDefault<typeof CategoryPrefSchema>>;

export const NotificationPrefsSchema = z.object({
  /** Master switch for notification sounds (calls keep ringing unless muted in Call sounds). */
  sounds: z.boolean().default(true),
  /** 0..100, on top of the device volume (in the app; pushes use the system volume). */
  volume: z.number().int().min(0).max(100).default(80),
  /** Banners inside the app. */
  popups: z.boolean().default(true),
  /** Show message text in pushes and banners (the organization can also turn previews off). */
  showPreviews: z.boolean().default(true),
  /** Vibrate on phones. */
  vibrate: z.boolean().default(true),
  /** A short sound when you switch between Work, Connect and Business, or between apps in a chat (switchSound). */
  switchSounds: z.boolean().default(true),
  categories: z
    .object(categoriesShape)
    .default(
      Object.fromEntries(
        NOTIFICATION_CATEGORY_IDS.map((id) => [id, defaultCategoryPref(id)]),
      ) as Record<NotificationCategory, CategoryPref>,
    ),
  /** Priority people: always notify, even in do not disturb and in chats you muted. */
  priorityUserIds: z.array(ServerIdSchema).max(50).default([]),
  /** Calls ring through do not disturb. */
  callsBypassDnd: z.boolean().default(false),
  /** "Online now" pop-ups: who triggers them and how often (category `online` turns them on). */
  onlineAlerts: OnlineAlertPrefsSchema.default({ who: 'everyone', cooldownMinutes: 60 }),
  /** Pop-up look in the app (Notification studio). */
  look: NotificationLookSchema.default(NotificationLookSchema.parse({})),
  /** How much notifications say, media and sensitive previews, hidden people. */
  content: NotificationContentSchema.default(NotificationContentSchema.parse({})),
  /** Appear delay, duration, frequency, repeat reminders. */
  timing: NotificationTimingSchema.default(NotificationTimingSchema.parse({})),
  /** Vibration pattern in the app (phones). */
  vibration: z.enum(VIBRATION_PATTERNS).default('default'),
  /** Everything muted until then (ISO), except priority people; null = not muted. */
  mutedUntil: z.string().datetime().nullable().default(null),
  /** Calls are muted too while muted. */
  muteCalls: z.boolean().default(false),
  /** Extra quiet periods (on top of the Do not disturb schedule in your status). */
  quietSchedules: z.array(QuietScheduleSchema).max(QUIET_SCHEDULES_MAX).default([]),
  /** Sound profiles you saved (built-in ones are SOUND_PROFILES). */
  soundProfiles: z.array(SoundProfileSchema).max(SOUND_PROFILES_MAX).default([]),
  /** Profile last applied (built-in or yours), or null after changing a tone by hand. */
  activeSoundProfile: z.string().max(40).nullable().default(null),
  /** Tones you uploaded. */
  customTones: z.array(CustomToneSchema).max(CUSTOM_TONES_MAX).default([]),
});
export type NotificationPrefs = z.infer<typeof NotificationPrefsSchema>;
export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = NotificationPrefsSchema.parse({});

/**
 * PUT /v1/me/notification-prefs: any subset. `categories` merges per category and per field,
 * so `{ categories: { reactions: { push: false } } }` changes only that switch.
 */
export const NotificationPrefsPatchSchema = z
  .object({
    sounds: z.boolean(),
    volume: z.number().int().min(0).max(100),
    popups: z.boolean(),
    showPreviews: z.boolean(),
    vibrate: z.boolean(),
    switchSounds: z.boolean(),
    categories: z.partialRecord(NotificationCategorySchema, CategoryPrefSchema.partial()),
    priorityUserIds: z.array(ServerIdSchema).max(50),
    callsBypassDnd: z.boolean(),
    onlineAlerts: OnlineAlertPrefsSchema.partial(),
    look: NotificationLookSchema.partial(),
    content: NotificationContentSchema.partial(),
    timing: NotificationTimingSchema.partial(),
    vibration: z.enum(VIBRATION_PATTERNS),
    mutedUntil: z.string().datetime().nullable(),
    muteCalls: z.boolean(),
    quietSchedules: z.array(QuietScheduleSchema).max(QUIET_SCHEDULES_MAX),
    soundProfiles: z.array(SoundProfileSchema).max(SOUND_PROFILES_MAX),
    activeSoundProfile: z.string().max(40).nullable(),
    customTones: z.array(CustomToneSchema).max(CUSTOM_TONES_MAX),
  })
  .partial();
export type NotificationPrefsPatch = z.infer<typeof NotificationPrefsPatchSchema>;

/** GET/PUT /v1/me/notification-prefs answer. */
export interface NotificationPrefsState {
  prefs: NotificationPrefs;
}

/** Merge a patch into saved prefs (the API and offline clients use the same rule). */
export function mergeNotificationPrefs(
  base: NotificationPrefs,
  patch: NotificationPrefsPatch,
): NotificationPrefs {
  const categories = { ...base.categories };
  for (const [id, p] of Object.entries(patch.categories ?? {}) as [
    NotificationCategory,
    Partial<CategoryPref> | undefined,
  ][])
    if (p) categories[id] = { ...categories[id], ...p };
  const { categories: _c, onlineAlerts, look, content, timing, ...rest } = patch;
  const merged = NotificationPrefsSchema.parse({
    ...base,
    ...rest,
    categories,
    onlineAlerts: { ...base.onlineAlerts, ...(onlineAlerts ?? {}) },
    look: { ...base.look, ...(look ?? {}) },
    content: { ...base.content, ...(content ?? {}) },
    timing: { ...base.timing, ...(timing ?? {}) },
  });
  // A tone that points at a deleted upload falls back to the kind's default.
  const custom = new Set(merged.customTones.map((t) => t.id));
  for (const id of NOTIFICATION_CATEGORY_IDS) {
    const snd = merged.categories[id].sound;
    if (snd.startsWith('custom-') && !custom.has(snd))
      merged.categories[id] = { ...merged.categories[id], sound: defaultCategoryPref(id).sound };
  }
  // Older apps read showPreviews: keep it in step with the outside-the-app preview.
  if (content?.pushPreviewMode !== undefined || content?.previewMode !== undefined)
    merged.showPreviews = effectivePushPreview(merged) !== 'hidden';
  return merged;
}

/** Kinds split out of an older one start with the older one's switches (not its tone). */
const SPLIT_FROM: Partial<Record<NotificationCategory, NotificationCategory>> = {
  followers: 'connections',
  stories: 'posts',
  achievements: 'celebrations',
  streaks: 'games',
  support: 'messages',
};

function withSplitCategories(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const r = raw as { categories?: Record<string, unknown> };
  if (!r.categories || typeof r.categories !== 'object') return raw;
  const cats = { ...r.categories };
  for (const [to, from] of Object.entries(SPLIT_FROM) as [
    NotificationCategory,
    NotificationCategory,
  ][]) {
    const old = cats[from] as Partial<CategoryPref> | undefined;
    if (cats[to] === undefined && old && typeof old === 'object')
      cats[to] = {
        ...defaultCategoryPref(to),
        ...(typeof old.push === 'boolean' ? { push: old.push } : {}),
        ...(typeof old.inApp === 'boolean' ? { inApp: old.inApp } : {}),
      };
  }
  return { ...r, categories: cats };
}

/** Reads saved prefs leniently: unknown or broken values fall back to defaults. */
export function readNotificationPrefs(input: unknown): NotificationPrefs {
  const raw = withSplitCategories(input);
  const r = NotificationPrefsSchema.safeParse(raw ?? {});
  if (r.success) return r.data;
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const one = NotificationPrefsSchema.safeParse({ [k]: v });
    if (one.success) out[k] = v;
  }
  return NotificationPrefsSchema.safeParse(out).data ?? DEFAULT_NOTIFICATION_PREFS;
}

/** What a push or in-app notification is about, for routing to a category. */
export interface NotificationSubject {
  /**
   * In-app notification kind, or a push-only kind: `dm` (direct message), `group` (group
   * message), `group_added` (someone added you to a group or channel).
   */
  kind?: NotificationKind | 'dm' | 'group' | 'group_added' | null;
  /** Push `data.type` (message, call, call.missed, meeting, network, support, ...). */
  type?: string | null;
  /** Wins over kind and type (a game card uses the in-app kind `alert` but is a game). */
  category?: NotificationCategory | null;
}

const KIND_CATEGORY: Partial<
  Record<NotificationKind | 'dm' | 'group' | 'group_added', NotificationCategory>
> = {
  dm: 'messages',
  message: 'messages',
  group: 'groups',
  group_added: 'groups',
  mention: 'mentions',
  reply: 'mentions',
  post_mention: 'mentions',
  request: 'connections',
  connected: 'connections',
  request_cancelled: 'connections',
  connection_removed: 'connections',
  follow: 'followers',
  follow_request: 'followers',
  follow_accepted: 'followers',
  post_reaction: 'reactions',
  comment_reaction: 'reactions',
  status_like: 'reactions',
  post_comment: 'comments',
  comment_reply: 'comments',
  status_comment: 'comments',
  post_repost: 'shares',
  post_quote: 'shares',
  post_new: 'posts',
  post_published: 'posts',
  post_failed: 'posts',
  live_started: 'live',
  live_invite: 'live',
  live_guest_invite: 'live_stage',
  live_guest_request: 'live_stage',
  live_moderator: 'live_stage',
  live_mention: 'live_stage',
  live_watch_request: 'live_stage',
  live_watch_accepted: 'live',
  live_event: 'live_events',
  live_reminder: 'live_events',
  live_replay: 'live_events',
  status: 'stories',
  status_expiring: 'stories',
  status_expired: 'stories',
  status_duration: 'stories',
  status_removed: 'security',
  // Community Hub (docs/community-hub.md)
  hub_post: 'communities',
  hub_notice: 'announcements',
  hub_recommend: 'communities',
  hub_mention: 'mentions',
  hub_comment: 'comments',
  hub_reply: 'comments',
  hub_reaction: 'reactions',
  hub_repost: 'shares',
  hub_follow: 'followers',
  hub_report: 'work',
  hub_removed: 'work',
  hub_published: 'work',
  hub_failed: 'work',
  hub_remind: 'announcements',
  hub_badge: 'communities',
  hub_campaign: 'communities',
  hub_idea: 'communities',
  hub_social_review: 'publishing',
  hub_social_update: 'publishing',
  alert: 'work',
  task: 'work',
  approval: 'work',
  work_shared: 'work',
  work_update: 'work',
  birthday_today: 'celebrations',
  birthday_tomorrow: 'celebrations',
  birthday_wish: 'celebrations',
  achievement: 'achievements',
  reminder: 'reminders',
  calendar_reminder: 'reminders',
  special_day: 'reminders',
  calendar_invite: 'meetings',
  calendar_event: 'reminders',
  calendar_update: 'meetings',
  journey_habit: 'reminders',
  journey_goal: 'reminders',
  journey_review: 'reminders',
  journey_streak: 'streaks',
  journey_reward: 'achievements',
  journey_social: 'achievements',
  game_invite: 'games',
  game_joined: 'games',
  game_declined: 'games',
  game_start: 'games',
  game_turn: 'games',
  game_result: 'games',
  game_daily: 'games',
  game_waiting: 'games',
  game_achievement: 'achievements',
  game_points: 'games',
  game_rank: 'games',
  game_overtaken: 'games',
  social_published: 'publishing',
  social_failed: 'publishing',
  social_action: 'publishing',
  social_review: 'publishing',
  support_message: 'support',
  security_sign_in: 'security',
  safety_notice: 'security',
  account_status: 'security',
  security_result: 'security',
  security_incident: 'security',
  plan_expiry: 'security',
  call_missed: 'missed_calls',
  meeting_invite: 'meetings',
  meeting_updated: 'meetings',
  meeting_cancelled: 'meetings',
  meeting_reminder: 'meetings',
  meeting_response: 'meetings',
};

/** Kinds other features add (streaks, rewards, communities, announcements) by name pattern. */
const KIND_PREFIX_CATEGORY: [string, NotificationCategory][] = [
  ['streak_', 'streaks'],
  ['job_', 'jobs'],
  ['cpost_', 'community_posts'],
  ['benefit_order', 'benefits'],
  ['benefit_news', 'benefit_offers'],
  ['reward_', 'achievements'],
  ['level_', 'achievements'],
  ['badge_', 'achievements'],
  ['community_', 'communities'],
  ['event_', 'communities'],
  ['announcement', 'announcements'],
  ['story_', 'stories'],
  ['loop_', 'loop'],
  ['storage_', 'reminders'],
  ['vault_', 'reminders'],
];

const TYPE_CATEGORY: Record<string, NotificationCategory> = {
  streak: 'streaks',
  reward: 'achievements',
  community: 'communities',
  announcement: 'announcements',
  security: 'security',
  call: 'calls',
  'call.missed': 'missed_calls',
  meeting: 'meetings',
  calendar: 'meetings',
  support: 'work',
  sampforce: 'work',
  celebration: 'celebrations',
  journey: 'reminders',
  'presence.online': 'online',
  game: 'games',
  loop: 'loop',
  reaction: 'reactions',
};

/** The settings category a notification belongs to. Unknown kinds count as work alerts. */
export function notificationCategoryOf(s: NotificationSubject): NotificationCategory {
  if (s.category && (NOTIFICATION_CATEGORY_IDS as readonly string[]).includes(s.category))
    return s.category;
  if (s.kind && KIND_CATEGORY[s.kind]) return KIND_CATEGORY[s.kind]!;
  if (s.kind) for (const [p, c] of KIND_PREFIX_CATEGORY) if (s.kind.startsWith(p)) return c;
  if (s.type && TYPE_CATEGORY[s.type]) return TYPE_CATEGORY[s.type]!;
  return s.type === 'network' ? 'connections' : 'work';
}

/**
 * The built-in tone for a category, or null for silence. Pushes use this: phones can only play
 * tones bundled with the app, so a tone you uploaded plays its chosen built-in fallback there.
 */
export function toneFor(
  prefs: NotificationPrefs,
  category: NotificationCategory,
): NotificationToneId | null {
  if (!prefs.sounds || prefs.volume === 0) return null;
  if (category === 'calls' || category === 'missed_calls') return null;
  const c = prefs.categories[category];
  if (c.priority === 'low') return null;
  const s = c.sound;
  if (s === 'none') return null;
  if (s.startsWith('custom-')) {
    const f = prefs.customTones.find((t) => t.id === s)?.fallback;
    return (NOTIFICATION_TONE_IDS as readonly string[]).includes(f ?? '')
      ? (f as NotificationToneId)
      : 'tone-pop';
  }
  return s as NotificationToneId;
}

/**
 * What to play inside the app: a built-in tone id, or the address of a tone you uploaded.
 * Null for silence.
 */
export function inAppToneFor(
  prefs: NotificationPrefs,
  category: NotificationCategory,
): { tone: NotificationToneId } | { url: string } | null {
  if (!prefs.sounds || prefs.volume === 0) return null;
  if (category === 'calls' || category === 'missed_calls') return null;
  const c = prefs.categories[category];
  if (c.priority === 'low' || c.sound === 'none') return null;
  if (c.sound.startsWith('custom-')) {
    const t = prefs.customTones.find((x) => x.id === c.sound);
    return t ? { url: t.url } : { tone: toneFor(prefs, category) ?? 'tone-pop' };
  }
  return { tone: c.sound as NotificationToneId };
}

/** Display name of a tone id (pass your custom tones to name uploads). */
export function toneName(id: string, custom: readonly CustomTone[] = []): string {
  if (id === 'none') return 'None';
  if (id.startsWith('custom-')) return custom.find((t) => t.id === id)?.name ?? 'My tone';
  return NOTIFICATION_TONES.find((t) => t.id === id)?.name ?? id;
}

/**
 * File name of a tone's sound on phones (bundled by the expo-notifications plugin). Android
 * resource names allow only a-z, 0-9 and _, so `tone-pop` ships as `tone_pop.wav`.
 */
export function toneSoundFile(tone: NotificationToneId): string {
  return `${tone.replace(/-/g, '_')}.wav`;
}

/**
 * Phone push channel for a tone (Android channels fix their sound when created, so there is
 * one channel per tone, plus `silent`). The app creates them all at start-up.
 */
export function pushChannelFor(tone: NotificationToneId | null): string {
  return tone ? `notify-${tone.slice('tone-'.length)}` : 'notify-silent';
}

/** One of your devices that can get notifications (Settings → Notifications health). */
export interface NotificationHealthDevice {
  deviceId: string;
  name: string;
  /** web, ios, android. */
  platform: string;
  /** webpush, fcm or expo. */
  provider: string;
  /** The browser or phone asking. */
  thisDevice: boolean;
  /** When the subscription was last registered. */
  registeredAt: string;
  /** Last notification the push service accepted for this device. */
  lastSentAt: string | null;
  /** Last failure reaching it (cleared by the next success). */
  lastError: string | null;
  lastErrorAt: string | null;
}

/** GET /v1/me/notification-health: why notifications would or wouldn't reach you. */
export interface NotificationHealth {
  /** What the server can send through for this account. */
  server: { browsers: boolean; firebase: boolean; phones: boolean };
  /** Devices signed in to this account that can get notifications. */
  devices: NotificationHealthDevice[];
  /** Do not disturb or quiet hours are holding notifications right now. */
  dnd: boolean;
  /** Kinds whose notifications outside the app you switched off. */
  pushOff: NotificationCategory[];
  /** Notification sounds are off (or the volume is 0). */
  soundsOff: boolean;
}

/** POST /v1/me/notification-prefs/test answer. */
export interface TestNotificationResult {
  sent: number;
  devices: number;
  /** no-provider, no-device or failed. */
  error?: string;
  reason?: string;
  /** For a delayed test (or every type): when it goes out. */
  scheduled?: string;
}

// ---------------------------------------------------------------------------------------------
// Sound profiles

/** Built-in sound profiles (one tap sets every kind's tone, volume and vibration). */
export const SOUND_PROFILES: readonly SoundProfile[] = [
  {
    id: 'standard',
    name: 'SampConnect standard',
    tones: Object.fromEntries(
      NOTIFICATION_CATEGORIES.filter((c) => c.tone).map((c) => [c.id, c.tone!]),
    ),
    sounds: true,
    volume: 80,
    vibrate: true,
  },
  {
    id: 'gentle',
    name: 'Gentle',
    tones: Object.fromEntries(
      NOTIFICATION_CATEGORIES.filter((c) => c.tone).map((c) => [
        c.id,
        c.group === 'chats' ? 'tone-note' : 'tone-tap',
      ]),
    ),
    sounds: true,
    volume: 45,
    vibrate: true,
  },
  {
    id: 'lively',
    name: 'Lively',
    tones: Object.fromEntries(
      NOTIFICATION_CATEGORIES.filter((c) => c.tone).map((c) => [
        c.id,
        c.group === 'chats'
          ? 'tone-chirp'
          : c.group === 'play'
            ? 'tone-fanfare'
            : c.group === 'social'
              ? 'tone-sparkle'
              : 'tone-ding',
      ]),
    ),
    sounds: true,
    volume: 95,
    vibrate: true,
  },
  {
    id: 'office',
    name: 'Office (messages only)',
    tones: Object.fromEntries(
      NOTIFICATION_CATEGORIES.filter((c) => c.tone).map((c) => [
        c.id,
        c.id === 'messages' || c.id === 'mentions' || c.id === 'meetings' || c.id === 'work'
          ? 'tone-knock'
          : 'none',
      ]),
    ),
    sounds: true,
    volume: 50,
    vibrate: false,
  },
  {
    id: 'silent',
    name: 'Silent',
    tones: {},
    sounds: false,
    volume: 80,
    vibrate: false,
  },
];

/** The patch that applies a sound profile (built-in or yours). */
export function soundProfilePatch(profile: SoundProfile): NotificationPrefsPatch {
  const categories: Partial<Record<NotificationCategory, Partial<CategoryPref>>> = {};
  for (const [id, sound] of Object.entries(profile.tones) as [NotificationCategory, ToneChoice][])
    categories[id] = { sound };
  return {
    categories,
    sounds: profile.sounds,
    volume: profile.volume,
    vibrate: profile.vibrate,
    activeSoundProfile: profile.id,
  };
}

/** Your current tones as a profile you can save. */
export function soundProfileFrom(prefs: NotificationPrefs, id: string, name: string): SoundProfile {
  const tones: Partial<Record<NotificationCategory, ToneChoice>> = {};
  for (const c of NOTIFICATION_CATEGORIES) if (c.tone) tones[c.id] = prefs.categories[c.id].sound;
  return { id, name, tones, sounds: prefs.sounds, volume: prefs.volume, vibrate: prefs.vibrate };
}

// ---------------------------------------------------------------------------------------------
// Muting and quiet periods

/** Muted (temporary mute or one of your quiet periods) at `at`. */
export function isMutedNow(prefs: NotificationPrefs, at: Date = new Date()): boolean {
  if (prefs.mutedUntil && Date.parse(prefs.mutedUntil) > at.getTime()) return true;
  return prefs.quietSchedules.some((q) => q.enabled && inDndSchedule(q, at));
}

/**
 * The sound of each side of the menu switch (docs/navigation.md → "Switch sounds"), synthesised
 * for SampConnect by scripts/make-ringtones.mjs --only=switch.
 */
export const SIDE_SWITCH_SOUNDS = {
  work: 'switch-work',
  social: 'switch-connect',
  business: 'switch-business',
} as const;

/**
 * The sound to play when a person taps a side, or null to stay silent: Switch sounds off,
 * notification sounds off, volume 0, muted or in a quiet period. `also` holds the person's other
 * loaded account, whose mute counts too (its volume and switches don't: Settings has one copy).
 */
export function sideSwitchSound(
  side: keyof typeof SIDE_SWITCH_SOUNDS,
  prefs: NotificationPrefs,
  also: NotificationPrefs | null = null,
  at: Date = new Date(),
): { id: string; volume: number } | null {
  return switchSound(SIDE_SWITCH_SOUNDS[side], prefs, also, at);
}

/** The same rules for any switch sound, such as an app's in a chat (docs/app-chats.md → Switch sounds). */
export function switchSound(
  id: string,
  prefs: NotificationPrefs,
  also: NotificationPrefs | null = null,
  at: Date = new Date(),
): { id: string; volume: number } | null {
  if (!prefs.switchSounds || !prefs.sounds || prefs.volume <= 0) return null;
  if (isMutedNow(prefs, at) || (also && isMutedNow(also, at))) return null;
  return { id, volume: prefs.volume };
}

/**
 * The welcome animation's sound: only for people who turned it on, and then under the same
 * rules as every other sound (notification sounds, volume, mute, quiet periods).
 */
export function welcomeSound(
  on: boolean | undefined,
  prefs: NotificationPrefs,
  at: Date = new Date(),
): { id: string; volume: number } | null {
  if (!on || !prefs.sounds || prefs.volume <= 0 || isMutedNow(prefs, at)) return null;
  return { id: 'welcome', volume: prefs.volume };
}

/** Quick mute choices (header mute button and Notification studio, web and phone). */
export const MUTE_OPTIONS = [
  { id: '15m', label: '15 minutes' },
  { id: '1h', label: '1 hour' },
  { id: '8h', label: '8 hours' },
  { id: 'tomorrow', label: 'Until tomorrow 8:00' },
  { id: '1w', label: '1 week' },
  { id: 'forever', label: 'Until I turn it back on' },
] as const;
export type MuteOption = (typeof MUTE_OPTIONS)[number]['id'];

/** "Until I turn it back on" is stored as a far-off date so `mutedUntil` stays one field. */
const MUTE_FOREVER_MS = 5 * 365 * 86_400_000;

/** The `mutedUntil` (ISO) a quick mute choice gives, counted from `now` in local time. */
export function muteUntilFor(option: MuteOption, now: Date = new Date()): string {
  const t = now.getTime();
  switch (option) {
    case '15m':
      return new Date(t + 15 * 60_000).toISOString();
    case '1h':
      return new Date(t + 3_600_000).toISOString();
    case '8h':
      return new Date(t + 8 * 3_600_000).toISOString();
    case 'tomorrow': {
      const d = new Date(t);
      d.setDate(d.getDate() + 1);
      d.setHours(8, 0, 0, 0);
      return d.toISOString();
    }
    case '1w':
      return new Date(t + 7 * 86_400_000).toISOString();
    case 'forever':
      return new Date(t + MUTE_FOREVER_MS).toISOString();
  }
}

/**
 * The temporary mute in force at `now`: `null` when not muted, `forever` for "Until I turn it
 * back on", otherwise the end time. Quiet periods are not counted (they end by themselves).
 */
export function activeMute(
  prefs: Pick<NotificationPrefs, 'mutedUntil'>,
  now: Date = new Date(),
): { until: Date; forever: boolean } | null {
  if (!prefs.mutedUntil) return null;
  const until = new Date(prefs.mutedUntil);
  if (until.getTime() <= now.getTime()) return null;
  return { until, forever: until.getTime() - now.getTime() > 365 * 86_400_000 };
}

/** The mute applies to this kind (calls only when "Mute calls too" is on). */
export function muteCovers(prefs: NotificationPrefs, category: NotificationCategory): boolean {
  return category === 'calls' || category === 'missed_calls' ? prefs.muteCalls : true;
}

// ---------------------------------------------------------------------------------------------
// Previews

/** Mode used outside the app (organization or personal "no previews" wins). */
export function effectivePushPreview(prefs: NotificationPrefs): NotificationPreviewMode {
  const m = prefs.content.pushPreviewMode;
  return m === 'same' ? prefs.content.previewMode : m;
}

/** One-time codes, passwords, card or account numbers. */
export function looksSensitive(text: string): boolean {
  if (!text) return false;
  if (
    /\b(otp|one[- ]time|passcode|password|pass word|pin|cvv|verification code|login code|security code)\b/i.test(
      text,
    )
  )
    return true;
  if (/\b(?:\d[ -]?){13,19}\b/.test(text)) return true; // card / account numbers
  return /\bcode\b[^0-9]{0,20}\d{4,8}\b/i.test(text);
}

export interface PreviewInput {
  category: NotificationCategory;
  /** Usually the sender or person ("Priya", "Priya in Design team"). */
  title: string;
  /** The text ("sent you a message: …", "Can you send…"). */
  body: string;
  /** From a group or community chat. */
  isGroup?: boolean;
  /** Text is about a photo/video/file (used when media previews are off). */
  mediaLabel?: string | null;
}

/** Title and body as the chosen preview mode allows. */
export function shapePreview(
  mode: NotificationPreviewMode,
  input: PreviewInput,
  content: Pick<NotificationContent, 'sensitivePreviews' | 'mediaPreviews'> = {
    sensitivePreviews: false,
    mediaPreviews: true,
  },
): { title: string; body: string } {
  const generic = notificationCategoryInfo(input.category)?.generic ?? 'New notification';
  let body = input.body;
  if (!content.mediaPreviews && input.mediaLabel) body = input.mediaLabel;
  if (!content.sensitivePreviews && looksSensitive(body)) body = 'Sensitive content hidden';
  switch (mode) {
    case 'full':
      return { title: input.title, body };
    case 'short':
      return {
        title: input.title,
        body:
          body.length > SHORT_PREVIEW_LENGTH
            ? `${body.slice(0, SHORT_PREVIEW_LENGTH - 1).trimEnd()}…`
            : body,
      };
    case 'sender':
      return { title: input.title, body: generic };
    case 'title':
      return { title: generic, body: '' };
    case 'hidden':
      return { title: 'SampConnect', body: 'New notification' };
  }
}

/** The preview mode for one notification inside the app (or outside, with `push`). */
export function previewModeFor(
  prefs: NotificationPrefs,
  category: NotificationCategory,
  opts: { isGroup?: boolean; push?: boolean } = {},
): NotificationPreviewMode {
  const own = prefs.categories[category].preview;
  let mode: NotificationPreviewMode =
    own !== 'default' ? own : opts.push ? effectivePushPreview(prefs) : prefs.content.previewMode;
  if (opts.push && !prefs.showPreviews) mode = 'hidden';
  if (!opts.push && !prefs.showPreviews && (mode === 'full' || mode === 'short')) mode = 'sender';
  if (opts.isGroup && !prefs.content.groupPreviews && (mode === 'full' || mode === 'short'))
    mode = 'sender';
  return mode;
}

// ---------------------------------------------------------------------------------------------
// One notification inside the app

export interface InAppNotificationInput extends PreviewInput {
  actorId?: string | null;
  /** Groups pop-ups ("3 new messages from Priya"): a chat id, person id or kind. */
  groupKey?: string | null;
}

export interface InAppPlan {
  /** Pop up a banner. */
  banner: boolean;
  /** Tone to play (built-in id or uploaded tone address), or null. */
  sound: { tone: NotificationToneId } | { url: string } | null;
  /** Vibration pattern (ms) on phones, or null. */
  vibrate: number[] | null;
  /** Wait this long before showing. */
  delayMs: number;
  /** Close after this long; null = stays until closed. */
  durationMs: number | null;
  title: string;
  body: string;
  priority: NotificationPriority;
  /** Pop-ups with the same key merge (grouping) or are throttled (frequency). */
  groupKey: string;
  /** At most one pop-up per groupKey in this window (ms). 0 = no limit. */
  throttleMs: number;
  /** Why nothing shows, for tests and the Notification studio's "why didn't I see it". */
  reason?: 'hidden-person' | 'kind-off' | 'muted' | 'quiet' | 'banners-off';
}

/**
 * Everything the web and phone apps need to show one notification the way the person set it
 * up: banner or not, tone, vibration, delay, duration, text, priority, grouping.
 * `dnd` is the status Do not disturb (manual or scheduled), which the apps already know.
 */
export function planInAppNotification(
  prefs: NotificationPrefs,
  input: InAppNotificationInput,
  opts: {
    dnd?: boolean;
    now?: Date;
    test?: boolean;
    /** Safety of the account: heard whatever is switched off or muted. */
    always?: boolean;
  } = {},
): InAppPlan {
  const cat = prefs.categories[input.category];
  const priorityPerson =
    !!opts.always || (!!input.actorId && prefs.priorityUserIds.includes(input.actorId));
  const priority: NotificationPriority = priorityPerson ? 'high' : cat.priority;
  const mode = previewModeFor(prefs, input.category, { isGroup: input.isGroup });
  const text = shapePreview(mode, input, prefs.content);
  const groupKey =
    prefs.look.grouping === 'off'
      ? `${input.category}:${input.title}:${input.body}`
      : prefs.look.grouping === 'kind'
        ? `kind:${input.category}`
        : `chat:${input.groupKey ?? input.actorId ?? input.category}`;
  const base: InAppPlan = {
    banner: false,
    sound: null,
    vibrate: null,
    delayMs: prefs.timing.appearDelayMs,
    durationMs: null,
    ...text,
    priority,
    groupKey,
    throttleMs: priority === 'high' ? 0 : NOTIFICATION_FREQUENCY_MS[prefs.timing.frequency],
  };
  if (opts.test) {
    return {
      ...base,
      banner: true,
      sound: inAppToneFor(prefs, input.category) ?? (prefs.sounds ? { tone: 'tone-pop' } : null),
      vibrate: vibrationFor(prefs, input.category),
      durationMs: durationFor(prefs, priority),
      throttleMs: 0,
    };
  }
  if (!priorityPerson && input.actorId && prefs.content.hiddenSenderIds.includes(input.actorId))
    return { ...base, reason: 'hidden-person' };
  if (!cat.inApp && !opts.always) return { ...base, reason: 'kind-off' };
  const now = opts.now ?? new Date();
  if (!priorityPerson && muteCovers(prefs, input.category)) {
    if (prefs.mutedUntil && Date.parse(prefs.mutedUntil) > now.getTime())
      return { ...base, reason: 'muted' };
    if (isMutedNow(prefs, now)) return { ...base, reason: 'quiet' };
  }
  const quietByDnd = !!opts.dnd && !priorityPerson;
  const banner = opts.always || (prefs.popups && priority !== 'low');
  return {
    ...base,
    banner,
    reason: banner ? undefined : 'banners-off',
    sound: quietByDnd ? null : inAppToneFor(prefs, input.category),
    vibrate: quietByDnd ? null : vibrationFor(prefs, input.category),
    durationMs: durationFor(prefs, priority),
  };
}

function durationFor(prefs: NotificationPrefs, priority: NotificationPriority): number | null {
  if (!prefs.timing.autoDismiss) return null;
  return prefs.timing.durationSeconds * 1000 * (priority === 'high' ? 2 : 1);
}

function vibrationFor(prefs: NotificationPrefs, category: NotificationCategory): number[] | null {
  const c = prefs.categories[category];
  if (!prefs.vibrate || !c.vibrate || c.priority === 'low' || prefs.vibration === 'off')
    return null;
  return VIBRATION_PATTERN_MS[prefs.vibration];
}
