import { z } from 'zod';
import { ServerIdSchema } from './ids.js';

/**
 * How notifications look, read, time and sound inside SampConnect (docs/notifications.md →
 * Notification studio). Part of each person's notification settings, synced to every device.
 *
 * Two kinds of setting live here, and every screen labels them:
 *  - In the app: the pop-up SampConnect draws itself while it is open (position, size, style,
 *    colours, corners, animation, duration, stacking, grouping, previews, tones, vibration).
 *    Fully under SampConnect's control on web and phone.
 *  - Outside the app: the system notification the phone or computer shows when SampConnect is
 *    closed. SampConnect decides whether it is sent, how much text it carries, its priority and
 *    (on phones) its tone; the operating system decides how it looks, where it appears, how long
 *    it stays and whether previews show on the lock screen, and needs your permission.
 */

/** Where pop-ups appear. Phones use top / middle / bottom; computers can also pick a side. */
export const NOTIFICATION_POSITIONS = ['top', 'middle', 'bottom'] as const;
export type NotificationPosition = (typeof NOTIFICATION_POSITIONS)[number];
export const NOTIFICATION_ALIGNS = ['left', 'center', 'right'] as const;
export type NotificationAlign = (typeof NOTIFICATION_ALIGNS)[number];

export const NOTIFICATION_SIZES = ['small', 'medium', 'large', 'custom'] as const;
export type NotificationSize = (typeof NOTIFICATION_SIZES)[number];
/** Scale (%) of each fixed size; `custom` uses look.scale. */
export const NOTIFICATION_SIZE_SCALE: Record<Exclude<NotificationSize, 'custom'>, number> = {
  small: 85,
  medium: 100,
  large: 120,
};

export const NOTIFICATION_STYLES = [
  'classic',
  'modern',
  'minimal',
  'floating',
  'compact',
  'expanded',
] as const;
export type NotificationStyle = (typeof NOTIFICATION_STYLES)[number];

export const NOTIFICATION_STYLE_INFO: Record<
  NotificationStyle,
  { name: string; description: string }
> = {
  classic: { name: 'Classic', description: 'Photo, name and two lines of text in a card.' },
  modern: { name: 'Modern', description: 'Coloured side stripe, kind badge and soft shadow.' },
  minimal: { name: 'Minimal', description: 'One quiet line: who and what. No photo.' },
  floating: { name: 'Floating', description: 'A rounded bubble that floats with a glow.' },
  compact: { name: 'Compact', description: 'A slim strip that takes very little room.' },
  expanded: { name: 'Expanded', description: 'Big card with the whole text and actions.' },
};

export const NOTIFICATION_BACKGROUNDS = [
  'theme',
  'glass',
  'solid',
  'gradient',
  'dark',
  'light',
] as const;
export type NotificationBackground = (typeof NOTIFICATION_BACKGROUNDS)[number];

/** Colour of the stripe, icon and glow: each kind's own colour, the app theme, or a pick. */
export const NOTIFICATION_ACCENTS = [
  'category',
  'theme',
  '#12825C',
  '#0EA5E9',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F43F5E',
  '#F59E0B',
  '#84CC16',
  '#14B8A6',
  '#64748B',
] as const;
export const NotificationAccentSchema = z.union([
  z.enum(['category', 'theme']),
  z.string().regex(/^#[0-9a-fA-F]{6}$/),
]);

export const NOTIFICATION_CORNERS = ['square', 'soft', 'rounded', 'pill'] as const;
export type NotificationCorners = (typeof NOTIFICATION_CORNERS)[number];
/** Corner radius (px at 100%) of each choice. */
export const NOTIFICATION_CORNER_RADIUS: Record<NotificationCorners, number> = {
  square: 2,
  soft: 10,
  rounded: 18,
  pill: 32,
};

export const NOTIFICATION_ENTER_ANIMATIONS = [
  'slide',
  'fade',
  'pop',
  'bounce',
  'drop',
  'flip',
  'none',
] as const;
export type NotificationEnter = (typeof NOTIFICATION_ENTER_ANIMATIONS)[number];
export const NOTIFICATION_EXIT_ANIMATIONS = ['slide', 'fade', 'shrink', 'none'] as const;
export type NotificationExit = (typeof NOTIFICATION_EXIT_ANIMATIONS)[number];
export const NOTIFICATION_SPEEDS = ['slow', 'normal', 'fast'] as const;
export type NotificationSpeed = (typeof NOTIFICATION_SPEEDS)[number];
/** Multiplier on animation length. */
export const NOTIFICATION_SPEED_FACTOR: Record<NotificationSpeed, number> = {
  slow: 1.7,
  normal: 1,
  fast: 0.55,
};

/** stack: several at once; replace: one at a time, newest wins; pile: cards on top of each other. */
export const NOTIFICATION_STACKING = ['stack', 'replace', 'pile'] as const;
export type NotificationStacking = (typeof NOTIFICATION_STACKING)[number];
/** off: one pop-up each; chat: one per chat or person ("3 new messages"); kind: one per kind. */
export const NOTIFICATION_GROUPING = ['off', 'chat', 'kind'] as const;
export type NotificationGrouping = (typeof NOTIFICATION_GROUPING)[number];

export const NotificationLookSchema = z.object({
  position: z.enum(NOTIFICATION_POSITIONS).default('top'),
  /** Computers only (phones are always full width). */
  align: z.enum(NOTIFICATION_ALIGNS).default('right'),
  size: z.enum(NOTIFICATION_SIZES).default('medium'),
  /** Size in % when size is custom. */
  scale: z.number().int().min(70).max(160).default(100),
  style: z.enum(NOTIFICATION_STYLES).default('modern'),
  background: z.enum(NOTIFICATION_BACKGROUNDS).default('theme'),
  /** 40..100 % (100 = solid). */
  opacity: z.number().int().min(40).max(100).default(96),
  accent: NotificationAccentSchema.default('category'),
  corners: z.enum(NOTIFICATION_CORNERS).default('rounded'),
  enter: z.enum(NOTIFICATION_ENTER_ANIMATIONS).default('slide'),
  exit: z.enum(NOTIFICATION_EXIT_ANIMATIONS).default('slide'),
  speed: z.enum(NOTIFICATION_SPEEDS).default('normal'),
  stacking: z.enum(NOTIFICATION_STACKING).default('stack'),
  /** Pop-ups on screen at once (stack / pile). */
  maxVisible: z.number().int().min(1).max(5).default(3),
  grouping: z.enum(NOTIFICATION_GROUPING).default('chat'),
  showAvatar: z.boolean().default(true),
  /** A thin bar that shows how long the pop-up stays. */
  showProgress: z.boolean().default(true),
  /** Reply / Mark read / Mute buttons on the pop-up. */
  showActions: z.boolean().default(true),
});
export type NotificationLook = z.infer<typeof NotificationLookSchema>;

/** One-tap looks (they change only the look, never content, sounds or timing). */
export const NOTIFICATION_LOOK_PRESETS: readonly {
  id: string;
  name: string;
  look: Partial<NotificationLook>;
}[] = [
  { id: 'signature', name: 'SampConnect', look: {} },
  {
    id: 'glass',
    name: 'Frosted glass',
    look: { style: 'floating', background: 'glass', opacity: 78, corners: 'pill', enter: 'pop' },
  },
  {
    id: 'strip',
    name: 'Slim strip',
    look: { style: 'compact', size: 'small', corners: 'soft', enter: 'drop', showAvatar: false },
  },
  {
    id: 'bold',
    name: 'Big and bold',
    look: { style: 'expanded', size: 'large', background: 'gradient', enter: 'bounce' },
  },
  {
    id: 'calm',
    name: 'Calm',
    look: {
      style: 'minimal',
      background: 'solid',
      accent: 'theme',
      enter: 'fade',
      exit: 'fade',
      speed: 'slow',
      showProgress: false,
    },
  },
  {
    id: 'night',
    name: 'Midnight',
    look: { style: 'modern', background: 'dark', accent: '#8B5CF6', corners: 'rounded' },
  },
  {
    id: 'bottom',
    name: 'Bottom toast',
    look: { position: 'bottom', align: 'center', style: 'classic', enter: 'slide' },
  },
];

/** How much a notification says. */
export const NOTIFICATION_PREVIEW_MODES = ['full', 'short', 'sender', 'title', 'hidden'] as const;
export type NotificationPreviewMode = (typeof NOTIFICATION_PREVIEW_MODES)[number];
export const NOTIFICATION_PREVIEW_INFO: Record<
  NotificationPreviewMode,
  { name: string; example: string }
> = {
  full: { name: 'Whole message', example: 'Priya: Can you send me the slides before 4? Thanks!' },
  short: { name: 'Name and a short line', example: 'Priya: Can you send me the slid…' },
  sender: { name: 'Only who sent it', example: 'Priya sent you a message' },
  title: { name: 'Only the kind', example: 'New message' },
  hidden: { name: 'Hide everything', example: 'SampConnect: New notification' },
};
/** Characters kept by the "short" preview. */
export const SHORT_PREVIEW_LENGTH = 48;

export const NotificationContentSchema = z.object({
  /** Pop-ups inside the app. */
  previewMode: z.enum(NOTIFICATION_PREVIEW_MODES).default('full'),
  /** Notifications outside the app (lock screen, notification centre); `same` follows the app. */
  pushPreviewMode: z.union([z.enum(NOTIFICATION_PREVIEW_MODES), z.literal('same')]).default('same'),
  /** Say what was sent ("📷 Photo", "🎥 Video", a file name); off: just "📎 Media". */
  mediaPreviews: z.boolean().default(true),
  /** Text of group messages (off: only "New message in <group>"). */
  groupPreviews: z.boolean().default(true),
  /** Codes, passwords and card numbers in previews (off: "Sensitive content hidden"). */
  sensitivePreviews: z.boolean().default(false),
  /** People whose notifications never pop up, sound or reach your devices (still in the bell). */
  hiddenSenderIds: z.array(ServerIdSchema).max(200).default([]),
});
export type NotificationContent = z.infer<typeof NotificationContentSchema>;

/** How often the same kind may pop up or reach your devices. */
export const NOTIFICATION_FREQUENCIES = ['instant', '1m', '5m', '15m', '60m'] as const;
export type NotificationFrequency = (typeof NOTIFICATION_FREQUENCIES)[number];
export const NOTIFICATION_FREQUENCY_MS: Record<NotificationFrequency, number> = {
  instant: 0,
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '60m': 60 * 60_000,
};
/** Delay before a pop-up appears (ms). */
export const NOTIFICATION_APPEAR_DELAYS = [0, 300, 1000, 2000, 5000] as const;

export const NotificationTimingSchema = z.object({
  appearDelayMs: z.number().int().min(0).max(5000).default(0),
  /** How long a pop-up stays (seconds). */
  durationSeconds: z.number().int().min(2).max(60).default(6),
  /** Off: pop-ups stay until you close them. */
  autoDismiss: z.boolean().default(true),
  /** Hovering (computer) or touching (phone) pauses the countdown. */
  pauseOnHover: z.boolean().default(true),
  /** At most one pop-up and one push per chat (or kind) in this window; the rest wait in the bell. */
  frequency: z.enum(NOTIFICATION_FREQUENCIES).default('instant'),
  /** Remind again about unread messages, mentions and missed calls. */
  repeat: z
    .object({
      enabled: z.boolean().default(false),
      everyMinutes: z.number().int().min(1).max(60).default(5),
      times: z.number().int().min(1).max(5).default(2),
    })
    .default({ enabled: false, everyMinutes: 5, times: 2 }),
});
export type NotificationTiming = z.infer<typeof NotificationTimingSchema>;

export const NOTIFICATION_PRIORITIES = ['high', 'normal', 'low'] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];
export const NOTIFICATION_PRIORITY_INFO: Record<
  NotificationPriority,
  { name: string; description: string }
> = {
  high: {
    name: 'High',
    description: 'Pops up even when others are being held back, stays twice as long, urgent push.',
  },
  normal: { name: 'Normal', description: 'Pop-up, tone and push as set.' },
  low: {
    name: 'Deliver quietly',
    description:
      'No pop-up and no sound. It waits in the bell; outside the app it arrives silently.',
  },
};

export const VIBRATION_PATTERNS = [
  'default',
  'short',
  'long',
  'double',
  'heartbeat',
  'off',
] as const;
export type VibrationPattern = (typeof VIBRATION_PATTERNS)[number];
/** Android/web vibration pattern (ms: wait, buzz, wait, buzz…). iOS plays one haptic. */
export const VIBRATION_PATTERN_MS: Record<VibrationPattern, number[]> = {
  default: [0, 250],
  short: [0, 90],
  long: [0, 700],
  double: [0, 120, 110, 120],
  heartbeat: [0, 80, 90, 80, 380, 80, 90, 80],
  off: [],
};

/** Quiet periods on top of the one in your status (Do not disturb schedule). */
export const QuietScheduleSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  enabled: z.boolean().default(true),
  timeZone: z.string().min(1).max(64),
  /** 0 = Sunday … 6 = Saturday: days the quiet period starts on. */
  days: z.array(z.number().int().min(0).max(6)).max(7),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
export type QuietSchedule = z.infer<typeof QuietScheduleSchema>;
export const QUIET_SCHEDULES_MAX = 6;

/** A tone you uploaded (in-app only; outside the app the built-in tone you pick plays). */
export const CustomToneSchema = z.object({
  id: z.string().regex(/^custom-[a-f0-9]{32}$/),
  name: z.string().trim().min(1).max(40),
  /** Served without a session from an unguessable key. */
  url: z.string().min(1).max(300),
  /** Built-in tone played outside the app, where phones can't use your file. */
  fallback: z.string().min(1).max(40).default('tone-pop'),
});
export type CustomTone = z.infer<typeof CustomToneSchema>;
export const CUSTOM_TONES_MAX = 8;
export const CUSTOM_TONE_MAX_BYTES = 400_000;
export const CUSTOM_TONE_ID_RE = /^custom-[a-f0-9]{32}$/;

/** POST /v1/me/notification-tones answer. */
export interface CustomToneUpload {
  tone: CustomTone;
}

/** Address of an uploaded tone (no session, unguessable key). */
export const notificationTonePath = (tenantId: string, key: string) =>
  `/v1/notification-tones/${tenantId}/${key}`;
