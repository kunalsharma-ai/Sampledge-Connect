import { z } from 'zod';
import { MySpacePrefsSchema } from './myspace.js';
import type { Mood } from './profile.js';

/**
 * Home dashboard: live clock, time-of-day greetings, and a look that follows the mood you set
 * on your profile (docs/home.md). Shared by web and phone so both greet the same way.
 */

// ─── moods ──────────────────────────────────────────────────────────────────

export const DASHBOARD_MOOD_IDS = [
  'default',
  'happy',
  'focused',
  'motivated',
  'creative',
  'relaxed',
  'confident',
  'busy',
  'social',
  'night_owl',
  'romantic',
  'productive',
] as const;
export type DashboardMoodId = (typeof DASHBOARD_MOOD_IDS)[number];

export interface DashboardMood {
  id: DashboardMoodId;
  label: string;
  emoji: string;
  /** What the dashboard looks like in this mood (shown in the picker). */
  look: string;
  /** Short tag shown on the hero, e.g. "Focus Mode". */
  mode: string;
  /** One line in this mood's voice (the greeting's second line). */
  lines: string[];
}

export const DASHBOARD_MOODS: DashboardMood[] = [
  {
    id: 'default',
    label: 'Default',
    emoji: '✨',
    look: 'Standard SampConnect look',
    mode: 'SampConnect',
    lines: ['Everything you need, in one place.', 'Your network, at a glance.'],
  },
  {
    id: 'happy',
    label: 'Happy',
    emoji: '😊',
    look: 'Bright and colourful',
    mode: 'Sunshine Mode',
    lines: ['Your smile is contagious. Spread it!', 'Good vibes only today.'],
  },
  {
    id: 'focused',
    label: 'Focused',
    emoji: '🎯',
    look: 'Professional and minimal',
    mode: 'Focus Mode',
    lines: ['Focus Mode Activated.', 'One thing at a time. You’ve got this.'],
  },
  {
    id: 'motivated',
    label: 'Motivated',
    emoji: '🚀',
    look: 'Energetic gradients',
    mode: 'Launch Mode',
    lines: ['Ready to achieve something new?', 'Big things start with one step.'],
  },
  {
    id: 'creative',
    label: 'Creative',
    emoji: '🎨',
    look: 'Artistic colours',
    mode: 'Creative Mode',
    lines: ['Creative Mind at Work!', 'Make something only you can make.'],
  },
  {
    id: 'relaxed',
    label: 'Relaxed',
    emoji: '🌿',
    look: 'Soft and calming',
    mode: 'Calm Mode',
    lines: ['Breathe in. Take it easy.', 'A calm mind sees further.'],
  },
  {
    id: 'confident',
    label: 'Confident',
    emoji: '😎',
    look: 'Bold and modern',
    mode: 'Boss Mode',
    lines: ['You own the room today.', 'Bold moves, clear wins.'],
  },
  {
    id: 'busy',
    label: 'Busy',
    emoji: '💼',
    look: 'Professional workspace',
    mode: 'Work Mode',
    lines: ['Lots on your plate. Here’s what matters.', 'Heads down, getting it done.'],
  },
  {
    id: 'social',
    label: 'Social',
    emoji: '🥳',
    look: 'Vibrant social theme',
    mode: 'Party Mode',
    lines: ['Your people are waiting. Say hi!', 'Time to catch up with everyone.'],
  },
  {
    id: 'night_owl',
    label: 'Night Owl',
    emoji: '🌙',
    look: 'Dark animated theme',
    mode: 'Night Owl Mode',
    lines: ['Night Owl Mode Activated!', 'Quiet night, close friends. Everything is ready.'],
  },
  {
    id: 'romantic',
    label: 'Romantic',
    emoji: '❤️',
    look: 'Warm colour palette',
    mode: 'Heart Mode',
    lines: ['Love is in the air.', 'Share some warmth with your people.'],
  },
  {
    id: 'productive',
    label: 'Productive',
    emoji: '⚡',
    look: 'Dynamic productivity theme',
    mode: 'Power Mode',
    lines: ['Full power. Let’s ship it.', 'Momentum is on your side.'],
  },
];

export const DASHBOARD_MOOD: Record<DashboardMoodId, DashboardMood> = Object.fromEntries(
  DASHBOARD_MOODS.map((m) => [m.id, m]),
) as Record<DashboardMoodId, DashboardMood>;

/** Other emojis people pick for their mood, and the dashboard mood they read as. */
const EMOJI_ALIASES: Record<string, DashboardMoodId> = {
  '🙂': 'happy',
  '😄': 'happy',
  '😁': 'happy',
  '🤩': 'happy',
  '🙏': 'happy',
  '☀️': 'happy',
  '🧠': 'focused',
  '🎧': 'focused',
  '📚': 'focused',
  '🤔': 'focused',
  '💪': 'motivated',
  '😤': 'motivated',
  '🔥': 'motivated',
  '🏆': 'motivated',
  '✍️': 'creative',
  '💡': 'creative',
  '📸': 'creative',
  '🎵': 'creative',
  '😌': 'relaxed',
  '🧘': 'relaxed',
  '☕': 'relaxed',
  '🏖️': 'relaxed',
  '🌴': 'relaxed',
  '🍃': 'relaxed',
  '🦁': 'confident',
  '👑': 'confident',
  '📈': 'busy',
  '👔': 'busy',
  '🗂️': 'busy',
  '✈️': 'busy',
  '🎉': 'social',
  '🎊': 'social',
  '🤗': 'social',
  '🍻': 'social',
  '🦉': 'night_owl',
  '😴': 'night_owl',
  '🌃': 'night_owl',
  '⭐': 'night_owl',
  '🌌': 'night_owl',
  '💕': 'romantic',
  '😍': 'romantic',
  '🥰': 'romantic',
  '💖': 'romantic',
  '🌹': 'romantic',
  '🚀': 'motivated',
  '✅': 'productive',
  '⏱️': 'productive',
  '💻': 'productive',
};

const WORD_ALIASES: [RegExp, DashboardMoodId][] = [
  [/night|owl|late|sleep/i, 'night_owl'],
  [/focus|zone|deep work|study|learn|think/i, 'focused'],
  [/motivat|determin|pump|grind|hustle/i, 'motivated'],
  [/creat|\bart\b|artist|design|music|writ/i, 'creative'],
  [/relax|calm|chill|peace|holiday|vacation|coffee/i, 'relaxed'],
  [/confiden|bold|boss/i, 'confident'],
  [/busy|work|meeting|travel/i, 'busy'],
  [/social|party|celebrat|friends/i, 'social'],
  [/love|romant|heart/i, 'romantic'],
  [/productiv|power|ship|done/i, 'productive'],
  [/happy|joy|great|grateful|excited/i, 'happy'],
];

/** Strips variation selectors so "❤" and "❤️" match. */
const bare = (e: string) => e.replace(/[︎️]/g, '');

/**
 * The dashboard mood for a profile mood: the emoji first (one of the 12 moods or a close
 * alias), then words in the mood text, else the standard look.
 */
export function dashboardMoodFor(mood: Pick<Mood, 'emoji' | 'text'> | null | undefined) {
  if (!mood) return DASHBOARD_MOOD.default;
  const e = bare(mood.emoji ?? '');
  const own = DASHBOARD_MOODS.find((m) => bare(m.emoji) === e);
  if (own && own.id !== 'default') return own;
  const alias = Object.entries(EMOJI_ALIASES).find(([k]) => bare(k) === e)?.[1];
  if (alias) return DASHBOARD_MOOD[alias];
  const text = mood.text ?? '';
  for (const [re, id] of WORD_ALIASES) if (re.test(text)) return DASHBOARD_MOOD[id];
  return own ?? DASHBOARD_MOOD.default;
}

/** The profile mood to save for a dashboard mood (default clears it). */
export function profileMoodFor(id: DashboardMoodId): Mood | null {
  if (id === 'default') return null;
  const m = DASHBOARD_MOOD[id];
  return { emoji: m.emoji, text: m.label };
}

// ─── time of day ────────────────────────────────────────────────────────────

/** Morning 5:00–11:59, afternoon 12:00–16:59, evening 17:00–20:59, night 21:00–4:59. */
export type HomeDayPart = 'morning' | 'afternoon' | 'evening' | 'night';

export function homeDayPart(at: Date = new Date()): HomeDayPart {
  const h = at.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  return 'night';
}

const PART: Record<HomeDayPart, { hello: string; emoji: string; lines: string[] }> = {
  morning: {
    hello: 'Good Morning',
    emoji: '🌅',
    lines: [
      'New day, new connections. Say hello to someone.',
      'Your people are here. Let’s make today shine.',
      'Small hellos turn into big things.',
    ],
  },
  afternoon: {
    hello: 'Good Afternoon',
    emoji: '☀️',
    lines: [
      'Keep going, great things are happening.',
      'Your people are here. Let’s make today shine.',
      'Small hellos turn into big things.',
    ],
  },
  evening: {
    hello: 'Good Evening',
    emoji: '🌇',
    lines: [
      'Time to relax and catch up with your people.',
      'Together again. Pick up right where you left off.',
      'Every connection brings a new opportunity.',
    ],
  },
  night: {
    hello: 'Good Night',
    emoji: '🌙',
    lines: [
      'Late Night Explorer!',
      'Night Owl Mode Activated!',
      'A quiet night, a world of connections.',
    ],
  },
};

export interface HomeGreeting {
  part: HomeDayPart;
  /** "Good Morning" */
  hello: string;
  first: string;
  /** "Good Morning, Kunal!" (or "Late Night Explorer, Kunal!" for a night owl at night). */
  title: string;
  emoji: string;
  mood: DashboardMood;
  /** Lines to rotate under the greeting: time of day and mood mixed, no repeats. */
  lines: string[];
}

/** Greeting from your name, the local time and your dashboard mood. */
export function homeGreeting(
  name: string,
  mood: DashboardMood,
  at: Date = new Date(),
): HomeGreeting {
  const first = name.trim().split(/\s+/)[0] || name.trim() || 'there';
  const part = homeDayPart(at);
  const p = PART[part];
  const lateOwl = part === 'night' && mood.id === 'night_owl';
  const title = lateOwl ? `Late Night Explorer, ${first}!` : `${p.hello}, ${first}!`;
  const emoji = mood.id === 'default' ? p.emoji : mood.emoji;
  const moodLines = mood.id === 'default' ? [] : mood.lines.map((l) => `${l} ${mood.emoji}`);
  const lines: string[] = [];
  const max = Math.max(p.lines.length, moodLines.length);
  for (let i = 0; i < max; i++) {
    if (moodLines[i]) lines.push(moodLines[i]!);
    if (p.lines[i] && !(lateOwl && i === 0)) lines.push(`${p.lines[i]} ${p.emoji}`);
  }
  return { part, hello: p.hello, first, title, emoji, mood, lines };
}

// ─── clock ──────────────────────────────────────────────────────────────────

export type ClockFormat = '12h' | '24h';

export interface ClockParts {
  hours: string;
  minutes: string;
  seconds: string;
  /** "AM"/"PM" in 12-hour format, else null. */
  meridiem: 'AM' | 'PM' | null;
}

export function clockParts(at: Date, format: ClockFormat): ClockParts {
  const h = at.getHours();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    hours: format === '24h' ? pad(h) : pad(h % 12 || 12),
    minutes: pad(at.getMinutes()),
    seconds: pad(at.getSeconds()),
    meridiem: format === '24h' ? null : h < 12 ? 'AM' : 'PM',
  };
}

/** "Asia/Kolkata · GMT+5:30" for the device's zone. */
export function timeZoneLabel(at: Date = new Date()): string {
  let zone = 'Local time';
  let offset = '';
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || zone;
    offset =
      new Intl.DateTimeFormat('en-US', { timeZoneName: 'shortOffset' })
        .formatToParts(at)
        .find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    /* older engines: zone only */
  }
  return offset ? `${zone.replace(/_/g, ' ')} · ${offset}` : zone.replace(/_/g, ' ');
}

// ─── preferences (synced inside Appearance as `home`) ───────────────────────

/** How many cleared Home items are remembered (oldest are forgotten first). */
export const HOME_HIDDEN_MAX = 200;

/** Stable key of a cleared Home item, e.g. `birthday:<userId>:2026`. */
export function homeItemKey(kind: 'birthday' | 'my-birthday', id: string, year: number): string {
  return `${kind}:${id}:${year}`;
}

/** Adds a cleared item to the list, newest last, keeping at most HOME_HIDDEN_MAX. */
export function withHidden(list: readonly string[] | undefined, key: string): string[] {
  const next = [...(list ?? []).filter((k) => k !== key), key];
  return next.slice(-HOME_HIDDEN_MAX);
}

export const HomePrefsSchema = z
  .object({
    clock: z.enum(['12h', '24h']),
    /** 'mood' = follow the profile mood; otherwise a fixed dashboard look. */
    theme: z.union([z.literal('mood'), z.enum(DASHBOARD_MOOD_IDS)]),
    /** Use the dark night scene from 21:00 to 5:00 whatever the look. */
    autoNight: z.boolean(),
    /**
     * Home items you cleared that have no notification behind them (a birthday you chose not
     * to wish, your own birthday banner). Keys from `homeItemKey`; synced to every device.
     */
    hidden: z.array(z.string().min(1).max(80)).max(HOME_HIDDEN_MAX).optional(),
    /** Customise MySpace: widget order, hidden, pinned, density, animations, feed tab. */
    myspace: MySpacePrefsSchema.optional(),
  })
  .strict();
export type HomePrefs = z.infer<typeof HomePrefsSchema>;
export const DEFAULT_HOME_PREFS: HomePrefs = { clock: '12h', theme: 'mood', autoNight: false };

/** The look the dashboard shows now. */
export function dashboardLook(
  prefs: HomePrefs | null | undefined,
  profileMood: Pick<Mood, 'emoji' | 'text'> | null | undefined,
  at: Date = new Date(),
): DashboardMood {
  const p = prefs ?? DEFAULT_HOME_PREFS;
  if (p.autoNight && homeDayPart(at) === 'night') return DASHBOARD_MOOD.night_owl;
  if (p.theme !== 'mood') return DASHBOARD_MOOD[p.theme];
  return dashboardMoodFor(profileMood);
}

// ─── summary API ────────────────────────────────────────────────────────────

/**
 * GET /v1/network/home: your social overview, in the personal space and in a work space
 * linked to a SampConnect Network profile. `linked: false` in an unlinked work space.
 */
export interface HomeSummary {
  linked: boolean;
  /** Network on/off for this organization (unlinked work spaces only). */
  allowed: boolean;
  profile: {
    userId: string;
    displayName: string;
    handle: string;
    headline: string | null;
    avatarUrl: string | null;
  } | null;
  counts: {
    connections: number;
    followers: number;
    following: number;
    /** Connection requests sent to you, waiting. */
    pendingConnections: number;
    /** Follow requests to your private account, waiting. */
    pendingFollows: number;
    /** People who started following you in the last 7 days. */
    newFollowers: number;
    /** Profile visits in the last 7 days (your own insights; only you see them). */
    profileViews: number;
    /** Posts you published in the last 7 days. */
    postsThisWeek: number;
  } | null;
  /** Last 7 days against the 7 before, for the growth teaser. null when there is no data yet. */
  growth: {
    followersGained: number;
    followersGainedBefore: number;
    profileViews: number;
    profileViewsBefore: number;
    engagements: number;
    engagementsBefore: number;
    /** Followers gained each day, oldest first (7 values). */
    daily: number[];
  } | null;
  /** What's new for you, with the people behind it. null when not linked. */
  updates: HomeUpdates | null;
  generatedAt: string;
}

/** A person shown in a Home update (avatar stack, story bubble). */
export interface HomePerson {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  /** When it happened (followed you, connected, asked, posted, newest status). */
  at: string;
}

/** Someone with a status you may see, and how many of theirs you haven't viewed. */
export interface HomeStatusPerson extends HomePerson {
  unseen: number;
}

/** A group of updates: how many, and the newest few people (newest first, at most 8). */
export interface HomeUpdateGroup {
  count: number;
  people: HomePerson[];
}

/**
 * Home's "What's new": real events only, people you blocked (or who blocked you) left out.
 * Followers and connections cover the last 7 days, posts the last 24 hours.
 */
export interface HomeUpdates {
  newFollowers: HomeUpdateGroup;
  newConnections: HomeUpdateGroup;
  /** Connection requests plus follow requests to your private account, waiting for you. */
  requests: HomeUpdateGroup;
  /** People with a status you may see; `unseen` statuses you haven't viewed yet. */
  statuses: {
    count: number;
    unseen: number;
    people: HomeStatusPerson[];
    /** Your own live statuses. */
    mine: number;
  };
  /** New posts you may see from people you follow or are connected with. */
  posts: HomeUpdateGroup;
}

/** "+12%" style change, or null when the earlier value was 0 (never invent a percentage). */
export function changePct(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}
