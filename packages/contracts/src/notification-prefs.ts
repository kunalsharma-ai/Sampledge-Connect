import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import type { NotificationKind } from './notifications.js';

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
/** A tone, or `none` (the notification still shows, silently). */
export const ToneChoiceSchema = z.union([NotificationToneSchema, z.literal('none')]);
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
  'publishing',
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
}

export const NOTIFICATION_CATEGORIES: readonly NotificationCategoryInfo[] = [
  {
    id: 'messages',
    name: 'Direct messages',
    description: 'Someone sends you a message.',
    tone: 'tone-pop',
  },
  {
    id: 'groups',
    name: 'Group messages',
    description: 'New messages in groups and communities, and being added to one.',
    tone: 'tone-chirp',
  },
  {
    id: 'mentions',
    name: 'Mentions and replies',
    description: 'Someone mentions or tags you, or replies to you.',
    tone: 'tone-ping',
  },
  {
    id: 'calls',
    name: 'Incoming calls',
    description: 'Voice and video calls ring with the tones in Call sounds.',
    tone: null,
  },
  {
    id: 'missed_calls',
    name: 'Missed calls',
    description: 'A call you didn’t answer.',
    tone: null,
  },
  {
    id: 'connections',
    name: 'Connections and followers',
    description: 'Connection requests, accepted requests, new followers and follow requests.',
    tone: 'tone-knock',
  },
  {
    id: 'reactions',
    name: 'Likes and reactions',
    description: 'Likes and reactions on your posts, comments and statuses.',
    tone: 'tone-sparkle',
  },
  {
    id: 'comments',
    name: 'Comments',
    description: 'Comments on your posts and statuses, and replies to your comments.',
    tone: 'tone-tap',
  },
  {
    id: 'shares',
    name: 'Reposts and shares',
    description: 'Someone reposts, quotes or shares your post.',
    tone: 'tone-swoosh',
  },
  {
    id: 'posts',
    name: 'Posts and stories',
    description: 'New posts and statuses from people you follow, and your scheduled posts.',
    tone: 'tone-note',
  },
  {
    id: 'meetings',
    name: 'Meetings and calendar',
    description: 'Invitations, changes, cancellations and reminders.',
    tone: 'tone-chime',
  },
  {
    id: 'work',
    name: 'Tasks, approvals and alerts',
    description: 'Tasks for you, approvals to decide, module alerts and support replies.',
    tone: 'tone-ding',
    workOnly: true,
  },
  {
    id: 'celebrations',
    name: 'Birthdays and achievements',
    description: 'Birthdays, wishes for you and milestones.',
    tone: 'tone-fanfare',
  },
  {
    id: 'reminders',
    name: 'Reminders',
    description: '“Remind me” on a message came due.',
    tone: 'tone-bell',
  },
  {
    id: 'online',
    name: 'Online now alerts',
    description:
      'A pop-up when a colleague or friend comes online, so you can chat while they’re around.',
    tone: 'tone-sparkle',
    pushOffByDefault: true,
  },
  {
    id: 'games',
    name: 'Games',
    description: 'Game invites, your turn, results, daily challenges and badges.',
    tone: 'tone-chime',
  },
  {
    id: 'publishing',
    name: 'Social publishing',
    description:
      'Your posts to Instagram, YouTube, X and other accounts went live, failed or need you.',
    tone: 'tone-bell',
  },
];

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

export const CategoryPrefSchema = z.object({
  /** Push to phones and browsers when SampConnect isn't open. */
  push: z.boolean(),
  /** Banner inside the app while it's open. */
  inApp: z.boolean(),
  /** Tone (ignored for calls and missed calls, which use call sounds). */
  sound: ToneChoiceSchema,
});
export type CategoryPref = z.infer<typeof CategoryPrefSchema>;

export function defaultCategoryPref(id: NotificationCategory): CategoryPref {
  const c = NOTIFICATION_CATEGORIES.find((x) => x.id === id)!;
  return { push: !c.pushOffByDefault, inApp: true, sound: c.tone ?? 'none' };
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
    categories: z.partialRecord(NotificationCategorySchema, CategoryPrefSchema.partial()),
    priorityUserIds: z.array(ServerIdSchema).max(50),
    callsBypassDnd: z.boolean(),
    onlineAlerts: OnlineAlertPrefsSchema.partial(),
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
  const { categories: _c, onlineAlerts, ...rest } = patch;
  return NotificationPrefsSchema.parse({
    ...base,
    ...rest,
    categories,
    onlineAlerts: { ...base.onlineAlerts, ...(onlineAlerts ?? {}) },
  });
}

/** Reads saved prefs leniently: unknown or broken values fall back to defaults. */
export function readNotificationPrefs(raw: unknown): NotificationPrefs {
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
  follow: 'connections',
  follow_request: 'connections',
  follow_accepted: 'connections',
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
  status: 'posts',
  alert: 'work',
  task: 'work',
  approval: 'work',
  birthday_today: 'celebrations',
  birthday_tomorrow: 'celebrations',
  birthday_wish: 'celebrations',
  achievement: 'celebrations',
  reminder: 'reminders',
  game_invite: 'games',
  game_joined: 'games',
  game_declined: 'games',
  game_start: 'games',
  game_turn: 'games',
  game_result: 'games',
  game_daily: 'games',
  game_achievement: 'games',
  social_published: 'publishing',
  social_failed: 'publishing',
  social_action: 'publishing',
};

const TYPE_CATEGORY: Record<string, NotificationCategory> = {
  call: 'calls',
  'call.missed': 'missed_calls',
  meeting: 'meetings',
  calendar: 'meetings',
  support: 'work',
  sampforce: 'work',
  celebration: 'celebrations',
  'presence.online': 'online',
  game: 'games',
  reaction: 'reactions',
};

/** The settings category a notification belongs to. Unknown kinds count as work alerts. */
export function notificationCategoryOf(s: NotificationSubject): NotificationCategory {
  if (s.category && (NOTIFICATION_CATEGORY_IDS as readonly string[]).includes(s.category))
    return s.category;
  if (s.kind && KIND_CATEGORY[s.kind]) return KIND_CATEGORY[s.kind]!;
  if (s.type && TYPE_CATEGORY[s.type]) return TYPE_CATEGORY[s.type]!;
  return s.type === 'network' ? 'connections' : 'work';
}

/** The tone to play for a category, or null for silence. */
export function toneFor(
  prefs: NotificationPrefs,
  category: NotificationCategory,
): NotificationToneId | null {
  if (!prefs.sounds || prefs.volume === 0) return null;
  if (category === 'calls' || category === 'missed_calls') return null;
  const s = prefs.categories[category].sound;
  return s === 'none' ? null : s;
}

/** Display name of a tone id. */
export function toneName(id: string): string {
  if (id === 'none') return 'None';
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
