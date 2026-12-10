import { z } from 'zod';
import type { Birthday } from './profile.js';

/**
 * Celebrations: birthdays and achievements (docs/celebrations.md).
 *
 * Birthdays come from the rich profile (`birthday`, PR #149). A birthday is celebrated in the
 * birthday person's own time zone: the celebration starts at their local midnight and lasts
 * `celebrationHours`. Connections are told once, at `notifyHour` in *their* time zone, inside
 * that window (and once the day before). Nobody is ever shown the year of birth unless the
 * person chose to show it, and the birthday audience in profile privacy decides who is told.
 *
 * Achievements are things people add to their profile (a promotion, a certificate…) plus
 * milestones the app recognises on its own (profile completed, first connection, a year on
 * SampConnect…). Each has its own visibility.
 *
 * Every route lives under /v1/celebrations so mobile can queue them in one offline queue.
 */

// ─── time zones ──────────────────────────────────────────────────────────────

/** A valid IANA time zone, else UTC. */
export function safeTimeZone(tz: string | null | undefined): string {
  if (!tz) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(at: Date, tz: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTimeZone(tz),
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    second: Number(p.second),
  };
}

/** The instant a wall-clock time happens in a time zone (DST gaps resolve forward). */
export function zonedTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  tz: string,
): Date {
  const want = Date.UTC(year, month - 1, day, hour);
  let guess = want;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(new Date(guess), tz);
    const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = want - seen;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** The day a birthday falls on in a given year (29 February → 28 February in other years). */
export function birthdayInYear(b: Pick<Birthday, 'day' | 'month'>, year: number) {
  if (b.month === 2 && b.day === 29 && !isLeap(year)) return { month: 2, day: 28 };
  return { month: b.month, day: b.day };
}

export interface BirthdayWindow {
  /** The calendar year being celebrated (the celebration id). */
  year: number;
  /** Local midnight of the birthday in the person's time zone. */
  start: Date;
  /** start + celebration hours. */
  end: Date;
}

/**
 * The birthday celebration that is running now, or else the next one, in the person's time
 * zone. `hours` is how long a celebration lasts (24 = that day only).
 */
export function birthdayWindow(
  b: Pick<Birthday, 'day' | 'month'>,
  tz: string,
  now: Date,
  hours = 24,
): BirthdayWindow {
  const local = zonedParts(now, tz);
  for (const year of [local.year - 1, local.year, local.year + 1]) {
    const d = birthdayInYear(b, year);
    const start = zonedTime(year, d.month, d.day, 0, tz);
    const end = new Date(start.getTime() + hours * 3_600_000);
    if (end > now) return { year, start, end };
  }
  // Unreachable: next year's birthday always ends after now.
  const d = birthdayInYear(b, local.year + 1);
  const start = zonedTime(local.year + 1, d.month, d.day, 0, tz);
  return { year: local.year + 1, start, end: new Date(start.getTime() + hours * 3_600_000) };
}

/** Whole days from today (in `tz`) to the next birthday: 0 = today, 1 = tomorrow. */
export function daysUntilBirthdayIn(
  b: Pick<Birthday, 'day' | 'month'>,
  tz: string,
  now: Date,
): number {
  const p = zonedParts(now, tz);
  const today = Date.UTC(p.year, p.month - 1, p.day);
  for (const year of [p.year, p.year + 1]) {
    const d = birthdayInYear(b, year);
    const at = Date.UTC(year, d.month - 1, d.day);
    if (at >= today) return Math.round((at - today) / 86_400_000);
  }
  return 365;
}

/**
 * The latest time it was `hour`:00 in a time zone, at or before `now`. Reminders go out when
 * this instant falls inside the window they are about, so each person hears once, at a
 * sensible hour of their own day.
 */
export function lastLocalHour(now: Date, tz: string, hour: number): Date {
  const p = zonedParts(now, tz);
  let at = zonedTime(p.year, p.month, p.day, hour, tz);
  if (at > now) {
    const y = new Date(Date.UTC(p.year, p.month - 1, p.day) - 86_400_000);
    at = zonedTime(y.getUTCFullYear(), y.getUTCMonth() + 1, y.getUTCDate(), hour, tz);
  }
  return at;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
/** "14 March": a birthday without the year, the only way it is shown to other people. */
export function birthdayLabel(b: Pick<Birthday, 'day' | 'month'>): string {
  return `${b.day} ${MONTHS[b.month - 1]}`;
}
export function monthName(month: number): string {
  return MONTHS[month - 1] ?? '';
}

// ─── organization rules ──────────────────────────────────────────────────────

/** Looks for the birthday takeover (the birthday person's Home for the day). */
export const BIRTHDAY_THEMES = [
  {
    id: 'confetti-party',
    name: 'Confetti party',
    description: 'Bright confetti, balloons and a candy gradient',
    colors: ['#ff4d8d', '#7c3aed', '#ffb020'],
  },
  {
    id: 'golden-gala',
    name: 'Golden gala',
    description: 'Black and gold, sparkles and a glowing cake',
    colors: ['#1a1325', '#c9a227', '#f6e7b0'],
  },
  {
    id: 'pastel-dream',
    name: 'Pastel dream',
    description: 'Soft pastels, floating balloons and hearts',
    colors: ['#f9a8d4', '#a5b4fc', '#99f6e4'],
  },
  {
    id: 'neon-night',
    name: 'Neon night',
    description: 'Deep night sky with neon glow and fireworks',
    colors: ['#0b1026', '#22d3ee', '#e879f9'],
  },
  {
    id: 'sunrise',
    name: 'Sunrise',
    description: 'Warm oranges and pinks, like the first light of the day',
    colors: ['#ff7a59', '#ffb347', '#ff5e9c'],
  },
] as const;
export type BirthdayThemeId = (typeof BIRTHDAY_THEMES)[number]['id'];
const THEME_IDS = BIRTHDAY_THEMES.map((t) => t.id) as [BirthdayThemeId, ...BirthdayThemeId[]];
export const BirthdayThemeIdSchema = z.enum(THEME_IDS);
export function birthdayTheme(id: string | null | undefined) {
  return BIRTHDAY_THEMES.find((t) => t.id === id) ?? BIRTHDAY_THEMES[0];
}
/** The theme for a person and year when they haven't picked one: changes every year. */
export function defaultBirthdayTheme(
  userId: string,
  year: number,
  enabled: readonly BirthdayThemeId[],
): BirthdayThemeId {
  const list = enabled.length ? enabled : THEME_IDS;
  const h = [...`${userId}:${year}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return list[h % list.length]!;
}

/** Birthday card templates for the greeting studio. */
export const CARD_TEMPLATES = [
  {
    id: 'premium',
    name: 'Premium wishes',
    description: 'Black and gold with a glowing cake',
    palettes: [
      ['#16111f', '#2b2140', '#d4af37'],
      ['#0f172a', '#1e293b', '#e7c66b'],
      ['#2a0f1f', '#4a1735', '#f0c987'],
    ],
    defaultTitle: 'Happy Birthday',
    defaultMessage:
      'Wishing you a truly special birthday and a year ahead full of success, good health and happiness.',
    animation: 'sparkles',
  },
  {
    id: 'professional',
    name: 'Professional greeting',
    description: 'Clean and confident, for colleagues and clients',
    palettes: [
      ['#eef2ff', '#ffffff', '#3730a3'],
      ['#ecfeff', '#ffffff', '#0e7490'],
      ['#f0fdf4', '#ffffff', '#166534'],
    ],
    defaultTitle: 'Happy Birthday',
    defaultMessage:
      'Wishing you a very happy birthday. Thank you for everything you bring to the team. Here’s to a great year ahead!',
    animation: 'none',
  },
  {
    id: 'fun',
    name: 'Fun & creative',
    description: 'Balloons, party hats and a big grin',
    palettes: [
      ['#fde047', '#fb7185', '#7c3aed'],
      ['#67e8f9', '#a78bfa', '#f472b6'],
      ['#86efac', '#fde68a', '#f97316'],
    ],
    defaultTitle: 'Happy Birthday!',
    defaultMessage:
      'You’re not getting older, you’re leveling up! Have the best day, eat all the cake, and party like nobody is watching. 🎉',
    animation: 'balloons',
  },
  {
    id: 'animated',
    name: 'Animated card',
    description: 'Moving lights, rising balloons and confetti',
    palettes: [
      ['#4f46e5', '#db2777', '#f59e0b'],
      ['#0ea5e9', '#6366f1', '#ec4899'],
      ['#14b8a6', '#8b5cf6', '#f43f5e'],
    ],
    defaultTitle: 'Happy Birthday',
    defaultMessage:
      'May your birthday be as bright and joyful as you are. Wishing you a wonderful year full of happy surprises!',
    animation: 'confetti',
  },
  {
    id: 'elegant',
    name: 'Elegant minimal',
    description: 'Ivory paper, fine lines and a serif headline',
    palettes: [
      ['#fbf7ef', '#f3ecdd', '#8a6d3b'],
      ['#f8fafc', '#eef2f7', '#334155'],
      ['#fdf2f4', '#f8e3e8', '#9f1239'],
    ],
    defaultTitle: 'Happy Birthday',
    defaultMessage:
      'Another year of you, and the world is better for it. Wishing you a calm, beautiful and happy birthday.',
    animation: 'none',
  },
  {
    id: 'colorful',
    name: 'Colorful celebration',
    description: 'Rainbow streamers and confetti everywhere',
    palettes: [
      ['#ff6b6b', '#ffd93d', '#6bcB77'],
      ['#4d96ff', '#ff6bd6', '#ffd93d'],
      ['#f72585', '#7209b7', '#4cc9f0'],
    ],
    defaultTitle: 'Happy Birthday!',
    defaultMessage:
      'Sending you a rainbow of wishes today! May your year be full of colour, laughter and everything you love.',
    animation: 'confetti',
  },
  {
    id: 'corporate',
    name: 'Corporate greeting',
    description: 'From the whole team, with your organization’s name',
    palettes: [
      ['#0b3d91', '#1e5bd8', '#ffffff'],
      ['#111827', '#374151', '#60a5fa'],
      ['#7c2d12', '#c2410c', '#fff7ed'],
    ],
    defaultTitle: 'Happy Birthday',
    defaultMessage:
      'On behalf of everyone here, wishing you a very happy birthday and continued success in the year ahead.',
    animation: 'sparkles',
  },
] as const;
export type CardTemplateId = (typeof CARD_TEMPLATES)[number]['id'];
const TEMPLATE_IDS = CARD_TEMPLATES.map((t) => t.id) as [CardTemplateId, ...CardTemplateId[]];
export const CardTemplateIdSchema = z.enum(TEMPLATE_IDS);
export function cardTemplate(id: string) {
  return CARD_TEMPLATES.find((t) => t.id === id) ?? CARD_TEMPLATES[0];
}

export const CARD_ANIMATIONS = ['confetti', 'balloons', 'sparkles', 'hearts', 'none'] as const;
export type CardAnimation = (typeof CARD_ANIMATIONS)[number];

/** Stickers offered in the studio (any emoji also works). */
export const CARD_STICKERS = [
  '🎂',
  '🎉',
  '🎈',
  '🥳',
  '🎁',
  '🍰',
  '🧁',
  '🍾',
  '🥂',
  '✨',
  '🌟',
  '💐',
  '🌸',
  '❤️',
  '💛',
  '👑',
  '🏆',
  '🚀',
  '🦄',
  '🎊',
  '🕯️',
  '🎶',
  '😊',
  '🤗',
] as const;

/** A template an admin added (Administration → Celebrations). */
export const CustomCardTemplateSchema = z.object({
  id: z.string().regex(/^custom-[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(60),
  message: z.string().trim().min(1).max(400),
  /** Background, surface and accent colours. */
  colors: z.tuple([
    z.string().regex(/^#[0-9a-f]{6}$/i),
    z.string().regex(/^#[0-9a-f]{6}$/i),
    z.string().regex(/^#[0-9a-f]{6}$/i),
  ]),
  /** Which built-in artwork it uses. */
  base: CardTemplateIdSchema,
  animation: z.enum(CARD_ANIMATIONS),
});
export type CustomCardTemplate = z.infer<typeof CustomCardTemplateSchema>;

/** Built-in achievement categories. Admins can hide them and add their own. */
export const ACHIEVEMENT_CATEGORIES = [
  { id: 'professional', name: 'Professional milestone', emoji: '💼', color: '#2563eb' },
  { id: 'education', name: 'Education', emoji: '🎓', color: '#7c3aed' },
  { id: 'certification', name: 'Certification', emoji: '📜', color: '#0d9488' },
  { id: 'anniversary', name: 'Work anniversary', emoji: '🎊', color: '#db2777' },
  { id: 'promotion', name: 'Career & promotion', emoji: '🚀', color: '#ea580c' },
  { id: 'award', name: 'Award & recognition', emoji: '🏆', color: '#ca8a04' },
  { id: 'personal', name: 'Personal milestone', emoji: '🌱', color: '#16a34a' },
  { id: 'other', name: 'Other accomplishment', emoji: '⭐', color: '#64748b' },
] as const;
export type BuiltInAchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number]['id'];

export const CustomCategorySchema = z.object({
  id: z.string().regex(/^custom-[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(1).max(40),
  emoji: z.string().min(1).max(16),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
});
export type CustomCategory = z.infer<typeof CustomCategorySchema>;

export interface CategoryInfo {
  id: string;
  name: string;
  emoji: string;
  color: string;
}
/** Categories offered under a policy (built-ins not hidden, then custom). */
export function offeredCategories(policy: CelebrationPolicy): CategoryInfo[] {
  return [
    ...ACHIEVEMENT_CATEGORIES.filter((c) => !policy.hiddenCategories.includes(c.id)),
    ...policy.customCategories,
  ];
}
export function categoryInfo(policy: CelebrationPolicy | null, id: string): CategoryInfo {
  return (
    ACHIEVEMENT_CATEGORIES.find((c) => c.id === id) ??
    policy?.customCategories.find((c) => c.id === id) ??
    ACHIEVEMENT_CATEGORIES.at(-1)!
  );
}

/**
 * Milestones the app recognises on its own. `threshold` is what earns it; admins can turn each
 * on or off. Work anniversaries count from when the account was created.
 */
export const MILESTONE_RULES = [
  {
    id: 'profile_half',
    group: 'profile',
    title: 'Profile taking shape',
    description: 'Filled in half of your profile',
    emoji: '🪪',
    threshold: 50,
  },
  {
    id: 'profile_complete',
    group: 'profile',
    title: 'All-star profile',
    description: 'Completed every part of your profile',
    emoji: '🌟',
    threshold: 100,
  },
  {
    id: 'first_message',
    group: 'participation',
    title: 'Said hello',
    description: 'Sent your first message',
    emoji: '👋',
    threshold: 1,
  },
  {
    id: 'messages_100',
    group: 'participation',
    title: 'Conversation starter',
    description: 'Sent 100 messages',
    emoji: '💬',
    threshold: 100,
  },
  {
    id: 'messages_1000',
    group: 'participation',
    title: 'Voice of the team',
    description: 'Sent 1,000 messages',
    emoji: '📣',
    threshold: 1000,
  },
  {
    id: 'first_connection',
    group: 'networking',
    title: 'First connection',
    description: 'Made your first connection',
    emoji: '🤝',
    threshold: 1,
  },
  {
    id: 'connections_10',
    group: 'networking',
    title: 'Networker',
    description: 'Reached 10 connections',
    emoji: '🔗',
    threshold: 10,
  },
  {
    id: 'connections_50',
    group: 'networking',
    title: 'Super connector',
    description: 'Reached 50 connections',
    emoji: '🌐',
    threshold: 50,
  },
  {
    id: 'anniversary_1',
    group: 'anniversary',
    title: '1 year on SampConnect',
    description: 'One year since you joined',
    emoji: '🎊',
    threshold: 1,
  },
  {
    id: 'anniversary_3',
    group: 'anniversary',
    title: '3 years on SampConnect',
    description: 'Three years since you joined',
    emoji: '🏅',
    threshold: 3,
  },
  {
    id: 'anniversary_5',
    group: 'anniversary',
    title: '5 years on SampConnect',
    description: 'Five years since you joined',
    emoji: '💎',
    threshold: 5,
  },
  {
    id: 'birthday_star',
    group: 'celebrations',
    title: 'Birthday star',
    description: 'Received 10 birthday wishes on one birthday',
    emoji: '🎂',
    threshold: 10,
  },
  {
    id: 'celebration_champion',
    group: 'celebrations',
    title: 'Celebration champion',
    description: 'Sent 10 birthday wishes',
    emoji: '🎉',
    threshold: 10,
  },
] as const;
export type MilestoneRuleId = (typeof MILESTONE_RULES)[number]['id'];
const RULE_IDS = MILESTONE_RULES.map((r) => r.id) as [MilestoneRuleId, ...MilestoneRuleId[]];
export const MilestoneRuleIdSchema = z.enum(RULE_IDS);
export function milestoneRule(id: string) {
  return MILESTONE_RULES.find((r) => r.id === id) ?? null;
}

/**
 * Administration → Celebrations. Missing means on with these defaults. Rewards with money or
 * paid benefits are never given automatically: `rewardsNote` is only text admins may show.
 */
export const CelebrationPolicySchema = z.object({
  /** Birthdays: notifications, the takeover, the wall and the studio. */
  birthdaysEnabled: z.boolean().default(true),
  /** Local hour (0–23, in each person's own time zone) birthday reminders go out. */
  notifyHour: z.number().int().min(0).max(23).default(9),
  /** Also remind people the day before. */
  notifyDayBefore: z.boolean().default(true),
  /** Phone and browser push for birthday reminders (in-app is always on). */
  pushEnabled: z.boolean().default(true),
  /** Who hears about a birthday in an organization: everyone, or the same department only. */
  workAudience: z.enum(['organization', 'department']).default('organization'),
  /** How long the celebration (takeover, badge, frame, wall) lasts from local midnight. */
  celebrationHours: z.union([z.literal(24), z.literal(48), z.literal(72)]).default(24),
  /** The birthday person's Home turns into the celebration dashboard. */
  takeoverEnabled: z.boolean().default(true),
  /** Themes offered for the takeover. Empty = all. */
  themes: z.array(BirthdayThemeIdSchema).max(BIRTHDAY_THEMES.length).default([]),
  /** The birthday wishes wall. */
  wallEnabled: z.boolean().default(true),
  /** Video birthday messages (sent privately in chat). */
  videoWishesEnabled: z.boolean().default(true),
  /** Built-in card templates hidden from the studio. */
  hiddenTemplates: z.array(CardTemplateIdSchema).max(CARD_TEMPLATES.length).default([]),
  customTemplates: z.array(CustomCardTemplateSchema).max(20).default([]),
  /** Achievements on profiles. */
  achievementsEnabled: z.boolean().default(true),
  hiddenCategories: z.array(z.string().max(40)).max(20).default([]),
  customCategories: z.array(CustomCategorySchema).max(20).default([]),
  /** Milestones the app awards on its own. */
  milestonesEnabled: z.boolean().default(true),
  disabledMilestones: z.array(MilestoneRuleIdSchema).max(MILESTONE_RULES.length).default([]),
  /** Optional text about rewards (for example "Birthday leave: ask HR"). Never automatic. */
  rewardsNote: z.string().trim().max(200).nullable().default(null),
});
export type CelebrationPolicy = z.infer<typeof CelebrationPolicySchema>;
export const DEFAULT_CELEBRATION_POLICY: CelebrationPolicy = CelebrationPolicySchema.parse({});

export function offeredTemplates(policy: CelebrationPolicy) {
  return CARD_TEMPLATES.filter((t) => !policy.hiddenTemplates.includes(t.id));
}

// ─── personal settings ───────────────────────────────────────────────────────

export const WALL_AUDIENCES = ['everyone', 'connections', 'only_me'] as const;
/**
 * Your own birthday and reminder settings (Settings → Celebrations), synced to every device.
 * Who may *see* your birthday at all is the birthday audience in profile privacy.
 */
export const CelebrationPrefsSchema = z.object({
  /** Celebrate my birthday: tell my connections, show the badge and the wall. */
  celebrateMine: z.boolean().default(true),
  /** Who can see the wishes on my wall (people who wished always see their own). */
  wallVisibility: z.enum(WALL_AUDIENCES).default('connections'),
  /** Who can post on my wall. */
  wallPosting: z.enum(['everyone', 'connections', 'nobody']).default('connections'),
  /** My takeover theme; null = a new one each year. */
  theme: BirthdayThemeIdSchema.nullable().default(null),
  /** Tell me about my connections' birthdays. */
  reminders: z.boolean().default(true),
  /** Also the day before. */
  dayBefore: z.boolean().default(true),
  /** Push to my phone and browser too (in-app always). */
  push: z.boolean().default(true),
  /** People whose birthdays I don't want reminders about. */
  mutedUserIds: z
    .array(z.string().regex(/^[a-f0-9]{24}$/))
    .max(500)
    .default([]),
});
export type CelebrationPrefs = z.infer<typeof CelebrationPrefsSchema>;
export const DEFAULT_CELEBRATION_PREFS: CelebrationPrefs = CelebrationPrefsSchema.parse({});
export const UpdateCelebrationPrefsSchema = CelebrationPrefsSchema.partial().strict();
export type UpdateCelebrationPrefs = z.input<typeof UpdateCelebrationPrefsSchema>;

// ─── birthdays ───────────────────────────────────────────────────────────────

/** Someone's birthday as another person may see it: day and month only. */
export interface BirthdayPerson {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  headline: string | null;
  day: number;
  month: number;
  /** Days from today in the viewer's time zone (0 = today). */
  daysUntil: number;
  /** Their celebration is running right now (in their own time zone). */
  celebrating: boolean;
  /** You already wished them this year. */
  wishedByMe: boolean;
  /** You asked to be reminded again (ISO time), if you did. */
  remindAt: string | null;
}

/** GET /v1/celebrations/birthdays: today, tomorrow and later, for people you may see. */
export interface UpcomingBirthdays {
  today: BirthdayPerson[];
  tomorrow: BirthdayPerson[];
  /** Within the next 30 days after tomorrow, soonest first. */
  soon: BirthdayPerson[];
  /** Everyone else, by date from today (the year view and calendar). */
  later: BirthdayPerson[];
}

export const WISH_KINDS = ['message', 'card', 'celebration', 'video'] as const;
export type WishKind = (typeof WISH_KINDS)[number];

export const MAX_WISH_TEXT = 1000;

/** A birthday card made in the studio. Drawn by `birthdayCardSvg()` in design-tokens. */
export const BirthdayCardSchema = z.object({
  /** A built-in template or an admin's custom one. */
  templateId: z.string().min(1).max(60),
  /** Background colour set (0–2 of the template's palettes). */
  palette: z.number().int().min(0).max(2).default(0),
  title: z.string().trim().min(1).max(60),
  /** "Dear …" (the birthday person's name by default). */
  to: z.string().trim().max(60).nullable().default(null),
  stickers: z.array(z.string().min(1).max(16)).max(6).default([]),
  animation: z.enum(CARD_ANIMATIONS).default('confetti'),
  /** An optional photo (a path on the API from POST /v1/celebrations/images). */
  photoUrl: z
    .string()
    .regex(/^\/v1\/avatars\/[a-f0-9]{24}\/[a-f0-9]{32}$/)
    .nullable()
    .default(null),
});
export type BirthdayCard = z.infer<typeof BirthdayCardSchema>;

/** POST /v1/celebrations/birthdays/:userId/wishes. `clientId` makes a retry safe. */
export const CreateWishSchema = z
  .object({
    clientId: z.string().uuid(),
    kind: z.enum(WISH_KINDS),
    text: z.string().trim().max(MAX_WISH_TEXT).default(''),
    card: BirthdayCardSchema.nullable().default(null),
    /** Video wishes are sent privately in chat; the wall only says one was sent. */
    privateNote: z.boolean().default(false),
  })
  .refine((w) => w.kind !== 'card' || !!w.card, { message: 'Pick a card', path: ['card'] })
  .refine((w) => w.kind === 'video' || w.text.length > 0 || !!w.card, {
    message: 'Write a message',
    path: ['text'],
  });
export type CreateWish = z.input<typeof CreateWishSchema>;

export const WISH_REACTIONS = ['❤️', '🎉', '🥳', '😂', '🙏', '👏'] as const;
export const SetWishReactionSchema = z.object({ emoji: z.enum(WISH_REACTIONS).nullable() });

export interface BirthdayWish {
  wishId: string;
  /** Whose birthday. */
  userId: string;
  year: number;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  kind: WishKind;
  text: string;
  card: BirthdayCard | null;
  /** Only the birthday person sees the text of a private wish. */
  private: boolean;
  reactions: { emoji: string; count: number; mine: boolean }[];
  /** The birthday person hid it from the wall (they and the author still see it). */
  hidden: boolean;
  createdAt: string;
}

/** GET /v1/celebrations/birthdays/:userId: someone's birthday page. */
export interface BirthdayCelebration {
  person: BirthdayPerson;
  isSelf: boolean;
  /** The year being celebrated (or the next one). */
  year: number;
  /** When the celebration starts and ends (ISO). */
  startsAt: string;
  endsAt: string;
  theme: BirthdayThemeId;
  /** Total wishes this year (visible to anyone who can see the wall). */
  wishCount: number;
  /** People who wished, newest first (photos for the counter). */
  wishers: { userId: string; displayName: string; avatarUrl: string | null }[];
  wishes: BirthdayWish[];
  /** The wall is hidden from you (you still see your own wishes). */
  wallHidden: boolean;
  canPost: boolean;
  /** Why not, in words, when you can't. */
  postBlockedReason: string | null;
  policy: Pick<
    CelebrationPolicy,
    'wallEnabled' | 'videoWishesEnabled' | 'takeoverEnabled' | 'rewardsNote'
  >;
}

/** GET /v1/celebrations/me/today: whether your own celebration is on (drives the takeover). */
export interface MyBirthdayToday {
  celebrating: boolean;
  /** Present while celebrating. */
  celebration: BirthdayCelebration | null;
  /** Days to your next birthday (null when you haven't added one). */
  daysUntil: number | null;
  hasBirthday: boolean;
}

/** POST /v1/celebrations/birthdays/:userId/remind: tell me again later. */
export const RemindSchema = z.object({
  /** 'later' = in 3 hours; or an exact time (ISO) within the next 8 days. */
  at: z.union([z.literal('later'), z.string().datetime()]),
});

export const ReportWishSchema = z.object({
  reason: z.enum(['spam', 'abuse', 'inappropriate', 'other']),
  details: z.string().trim().max(500).default(''),
});

export interface WishReport {
  reportId: string;
  wish: BirthdayWish;
  reporterId: string;
  reporterName: string;
  reason: string;
  details: string;
  status: 'open' | 'removed' | 'dismissed';
  createdAt: string;
}
export const ResolveWishReportSchema = z.object({ action: z.enum(['remove', 'dismiss']) });

// ─── achievements ────────────────────────────────────────────────────────────

export const ACHIEVEMENT_VISIBILITIES = ['public', 'connections', 'private'] as const;
export type AchievementVisibility = (typeof ACHIEVEMENT_VISIBILITIES)[number];
export const ACHIEVEMENT_KINDS = ['user', 'milestone', 'birthday'] as const;
export type AchievementKind = (typeof ACHIEVEMENT_KINDS)[number];

const DateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export interface Achievement {
  id: string;
  userId: string;
  kind: AchievementKind;
  /** Milestones: which rule earned it. */
  ruleId: string | null;
  title: string;
  description: string;
  /** YYYY-MM-DD. */
  date: string;
  category: string;
  /** A photo or certificate (a path on the API), or null. */
  imageUrl: string | null;
  /** Milestones and birthdays have an emoji badge. */
  emoji: string;
  visibility: AchievementVisibility;
  createdAt: string;
  updatedAt: string;
}

export const MAX_ACHIEVEMENTS = 200;

export const CreateAchievementSchema = z.object({
  clientId: z.string().uuid(),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).default(''),
  date: DateOnly,
  category: z.string().min(1).max(60),
  imageUrl: z
    .string()
    .regex(/^\/v1\/avatars\/[a-f0-9]{24}\/[a-f0-9]{32}$/)
    .nullable()
    .default(null),
  visibility: z.enum(ACHIEVEMENT_VISIBILITIES).default('public'),
});
export type CreateAchievement = z.input<typeof CreateAchievementSchema>;

export const UpdateAchievementSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000),
    date: DateOnly,
    category: z.string().min(1).max(60),
    imageUrl: z
      .string()
      .regex(/^\/v1\/avatars\/[a-f0-9]{24}\/[a-f0-9]{32}$/)
      .nullable(),
    visibility: z.enum(ACHIEVEMENT_VISIBILITIES),
  })
  .partial()
  .strict();
export type UpdateAchievement = z.input<typeof UpdateAchievementSchema>;

/** GET /v1/celebrations/achievements (yours) and …/achievements/user/:id (someone's). */
export interface AchievementList {
  items: Achievement[];
  /** Profile completion (0–100), only on your own list. */
  profileCompletion: number | null;
  /** How many of the hidden ones the viewer can't see ("2 more are private"). */
  hiddenCount: number;
}

/** POST /v1/celebrations/images: a photo for a card or a certificate. */
export const MAX_CELEBRATION_IMAGE_BYTES = 900 * 1024;
export const CelebrationImageSchema = z.object({
  image: z
    .string()
    .max(Math.ceil((MAX_CELEBRATION_IMAGE_BYTES * 4) / 3) + 64)
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Use a PNG, JPEG or WebP image'),
});

// ─── activity dashboard ──────────────────────────────────────────────────────

/** GET /v1/celebrations/me/activity: the Celebrations dashboard. */
export interface CelebrationActivity {
  /** Your birthday (day and month) if you added one. */
  birthday: { day: number; month: number } | null;
  daysUntilBirthday: number | null;
  wishesReceivedThisYear: number;
  wishesReceivedAllTime: number;
  wishesSent: number;
  /** The latest wishes you received (any year). */
  recentWishes: BirthdayWish[];
  /** Your birthday celebrations by year, newest first. */
  years: { year: number; wishCount: number }[];
  /** Recent achievements and milestones (newest first). */
  recentAchievements: Achievement[];
  achievementCount: number;
  badgeCount: number;
}

/** Realtime: part of celebrations changed; refetch it. Sent to the people concerned. */
export interface CelebrationChangedEvent {
  scope: 'birthdays' | 'wishes' | 'achievements' | 'prefs' | 'policy' | 'reports';
  /** Whose birthday or achievements, when it is about one person. */
  userId?: string;
}

/** GET /v1/celebrations/policy (+ your own settings). */
export interface CelebrationState {
  policy: CelebrationPolicy;
  prefs: CelebrationPrefs;
  /** Your time zone as the server uses it for your birthday. */
  timeZone: string;
}

/** Notification preview for "It's X's birthday today". */
export function birthdayNotificationText(name: string, kind: 'today' | 'tomorrow'): string {
  return kind === 'today'
    ? `🎉 Today is ${name}’s birthday! Let’s make their day special. Would you like to send them birthday wishes?`
    : `🎂 ${name}’s birthday is coming up tomorrow. Get ready to celebrate!`;
}
