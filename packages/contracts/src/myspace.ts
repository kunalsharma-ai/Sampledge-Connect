import { z } from 'zod';

/**
 * MySpace: the Connect side's social dashboard (docs/home.md). Kunal 2026-12-16: the old Home
 * of the Social side became a purely social dashboard, the side's toggle reads Work | Connect
 * and the dashboard is called MySpace. Internal ids stay ('social', 'home', 'network-home') so
 * old links, saved sides and notifications keep working.
 */
export const MYSPACE_NAME = 'MySpace';
export const MYSPACE_TAGLINE = 'Your People. Your Moments. Your World.';

/** Where a widget sits on a wide screen. Phones show one column in the saved order. */
export type MySpaceColumn = 'left' | 'main' | 'side';

export interface MySpaceWidgetInfo {
  id: MySpaceWidgetId;
  title: string;
  emoji: string;
  /** One line for Customise MySpace. */
  hint: string;
  column: MySpaceColumn;
}

export const MYSPACE_WIDGET_IDS = [
  'stories',
  'actions',
  'for-you',
  'mission',
  'feed',
  'radar',
  'friends',
  'messages',
  'games',
  'streaks',
  'journey',
  'avatar',
  'communities',
  'discover',
  'achievements',
  'insights',
  'circles',
  'memories',
  'events',
] as const;
export type MySpaceWidgetId = (typeof MYSPACE_WIDGET_IDS)[number];

/** Default order and placement. */
export const MYSPACE_WIDGETS: readonly MySpaceWidgetInfo[] = [
  {
    id: 'stories',
    title: 'Stories',
    emoji: '⭕',
    hint: 'Your story and your people’s',
    column: 'main',
  },
  {
    id: 'actions',
    title: 'Quick actions',
    emoji: '⚡',
    hint: 'Post, story, poll, games…',
    column: 'main',
  },
  {
    id: 'for-you',
    title: 'For you now',
    emoji: '🎯',
    hint: 'Birthdays to wish, requests, mentions',
    column: 'main',
  },
  {
    id: 'mission',
    title: 'Today’s Social Mission',
    emoji: '🚀',
    hint: 'Small things to do today, with XP',
    column: 'main',
  },
  {
    id: 'feed',
    title: 'Your feed',
    emoji: '📰',
    hint: 'For You, Friends, Trending, Videos…',
    column: 'main',
  },
  {
    id: 'radar',
    title: 'Social Activity Radar',
    emoji: '📡',
    hint: 'Who is active and sharing now',
    column: 'side',
  },
  {
    id: 'friends',
    title: 'Friends & connections',
    emoji: '🤝',
    hint: 'Requests, new followers, suggestions',
    column: 'side',
  },
  {
    id: 'messages',
    title: 'Messages',
    emoji: '💬',
    hint: 'Recent and unread chats',
    column: 'side',
  },
  {
    id: 'games',
    title: 'Games & challenges',
    emoji: '🎮',
    hint: 'Daily games, rooms and your rank',
    column: 'side',
  },
  {
    id: 'streaks',
    title: 'Streak Centre',
    emoji: '🔥',
    hint: 'Your streaks, level and next reward',
    column: 'side',
  },
  {
    id: 'journey',
    title: 'My Journey',
    emoji: '🌱',
    hint: 'Today’s habits, goals and weekly progress. Only you see it',
    column: 'side',
  },
  {
    id: 'avatar',
    title: '3D Avatar Studio',
    emoji: '🧑‍🎨',
    hint: 'Your avatar, looks and stickers',
    column: 'side',
  },
  {
    id: 'communities',
    title: 'Communities',
    emoji: '👥',
    hint: 'Yours, busy ones and new ones',
    column: 'side',
  },
  {
    id: 'discover',
    title: 'Discover',
    emoji: '🧭',
    hint: 'Trending topics and new people',
    column: 'side',
  },
  {
    id: 'achievements',
    title: 'Achievements',
    emoji: '🏆',
    hint: 'Badges, trophies and profile',
    column: 'side',
  },
  {
    id: 'insights',
    title: 'Social Insights',
    emoji: '📈',
    hint: 'Followers, views and engagement',
    column: 'side',
  },
  {
    id: 'circles',
    title: 'Social Circles',
    emoji: '💞',
    hint: 'Close friends, family and your groups',
    column: 'left',
  },
  {
    id: 'memories',
    title: 'Memory Lane',
    emoji: '🕰️',
    hint: 'Your posts and friendships on this day',
    column: 'left',
  },
  {
    id: 'events',
    title: 'Social Calendar',
    emoji: '📅',
    hint: 'Birthdays and events coming up',
    column: 'left',
  },
];

/** Each widget's two-colour gradient (web and phone). */
export const MYSPACE_COLORS = {
  stories: ['#C026D3', '#F59E0B'],
  actions: ['#7C3AED', '#EC4899'],
  'for-you': ['#E11D48', '#F97316'],
  mission: ['#2563EB', '#7C3AED'],
  feed: ['#0EA5E9', '#6366F1'],
  radar: ['#059669', '#06B6D4'],
  friends: ['#DB2777', '#F97316'],
  messages: ['#2563EB', '#0891B2'],
  games: ['#7C3AED', '#22C55E'],
  streaks: ['#F97316', '#EF4444'],
  journey: ['#059669', '#7C3AED'],
  avatar: ['#8B5CF6', '#EC4899'],
  communities: ['#0D9488', '#84CC16'],
  discover: ['#F59E0B', '#EC4899'],
  achievements: ['#D97706', '#FACC15'],
  insights: ['#4F46E5', '#06B6D4'],
  circles: ['#E11D48', '#A855F7'],
  memories: ['#9333EA', '#F472B6'],
  events: ['#0891B2', '#22C55E'],
} as const satisfies Record<MySpaceWidgetId, readonly [string, string]>;
/** Social Circles you can start in one tap (they become status lists). */
export const MYSPACE_CIRCLE_TEMPLATES = [
  { name: 'Close friends', emoji: '💚' },
  { name: 'Family', emoji: '🏡' },
  { name: 'Gaming friends', emoji: '🎮' },
  { name: 'College friends', emoji: '🎓' },
] as const;

export const MYSPACE_FEED_TABS = [
  { id: 'for-you', label: 'For You' },
  { id: 'friends', label: 'Friends' },
  { id: 'following', label: 'Following' },
  { id: 'trending', label: 'Trending' },
  { id: 'videos', label: 'Videos' },
  { id: 'photos', label: 'Photos' },
  { id: 'discussions', label: 'Discussions' },
] as const;
export type MySpaceFeedTab = (typeof MYSPACE_FEED_TABS)[number]['id'];
const FEED_TAB_IDS = MYSPACE_FEED_TABS.map((t) => t.id) as [MySpaceFeedTab, ...MySpaceFeedTab[]];

/** The posts API path of a MySpace feed tab (base = '/v1/network/posts'). */
export function mySpaceFeedPath(base: string, tab: MySpaceFeedTab): string {
  switch (tab) {
    case 'friends':
      return `${base}/feed?who=friends`;
    case 'following':
      return `${base}/feed?who=following`;
    case 'trending':
      return `${base}/discover?sort=trending`;
    case 'videos':
      return `${base}/feed?tab=videos`;
    case 'photos':
      return `${base}/feed?tab=photos`;
    case 'discussions':
      return `${base}/feed?mix=discussions`;
    default:
      return `${base}/feed`;
  }
}

export const MYSPACE_PINNED_MAX = 4;

export const MySpacePrefsSchema = z
  .object({
    /** Widget order (unknown ids are dropped, new widgets join in their default place). */
    order: z.array(z.enum(MYSPACE_WIDGET_IDS)).max(MYSPACE_WIDGET_IDS.length).optional(),
    hidden: z.array(z.enum(MYSPACE_WIDGET_IDS)).max(MYSPACE_WIDGET_IDS.length).optional(),
    /** Shown first, on every screen size. */
    pinned: z.array(z.enum(MYSPACE_WIDGET_IDS)).max(MYSPACE_PINNED_MAX).optional(),
    density: z.enum(['expanded', 'compact']).optional(),
    /** Off = no entrance animations, counters or celebrations (reduced motion also stops them). */
    animations: z.boolean().optional(),
    feedTab: z.enum(FEED_TAB_IDS).optional(),
  })
  .strict();
export type MySpacePrefs = z.infer<typeof MySpacePrefsSchema>;

export interface MySpaceSlot {
  id: MySpaceWidgetId;
  column: MySpaceColumn;
  pinned: boolean;
}

/**
 * The widgets to show, in order: pinned first (in pin order), then the saved order with
 * hidden ones left out. Widgets added after the person saved an order join where they sit
 * by default, so a new feature never disappears for people who customised MySpace.
 */
export function mySpaceLayout(prefs: MySpacePrefs | null | undefined): MySpaceSlot[] {
  const defaults = MYSPACE_WIDGETS.map((w) => w.id);
  const saved = (prefs?.order ?? []).filter(
    (id, i, a) => defaults.includes(id) && a.indexOf(id) === i,
  );
  const order = [...saved];
  for (const id of defaults)
    if (!order.includes(id)) {
      // Insert after the nearest earlier default that is already placed.
      const before = defaults
        .slice(0, defaults.indexOf(id))
        .reverse()
        .find((d) => order.includes(d));
      order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
    }
  const hidden = new Set(prefs?.hidden ?? []);
  const pinned = (prefs?.pinned ?? []).filter(
    (id, i, a) => defaults.includes(id) && !hidden.has(id) && a.indexOf(id) === i,
  );
  const column = (id: MySpaceWidgetId) => MYSPACE_WIDGETS.find((w) => w.id === id)!.column;
  return [
    ...pinned.map((id) => ({ id, column: column(id), pinned: true })),
    ...order
      .filter((id) => !hidden.has(id) && !pinned.includes(id))
      .map((id) => ({ id, column: column(id), pinned: false })),
  ];
}

/** Every widget in the saved order, hidden and pinned ones included (Customise MySpace). */
export function mySpaceOrder(prefs: MySpacePrefs | null | undefined): MySpaceWidgetId[] {
  return mySpaceLayout({ order: prefs?.order }).map((s) => s.id);
}

/** Moves a widget one place up or down in the full order (hidden ones keep their place). */
export function moveMySpaceWidget(
  prefs: MySpacePrefs | null | undefined,
  id: MySpaceWidgetId,
  by: -1 | 1,
): MySpaceWidgetId[] {
  const full = mySpaceOrder(prefs);
  const i = full.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= full.length) return full;
  [full[i], full[j]] = [full[j]!, full[i]!];
  return full;
}

// ─── GET /v1/network/myspace ────────────────────────────────────────────────

export interface MySpacePerson {
  userId: string;
  displayName: string;
  handle: string;
  avatarUrl: string | null;
}

/** Someone active around you: what they did and when (radar). */
export interface RadarBlip {
  person: MySpacePerson;
  /** Newest first: status, post, followed you, connected. */
  what: 'status' | 'post' | 'follow' | 'connect';
  at: string;
  /** How close: 1 = friend (connection), 2 = someone you follow, 3 = a follower. */
  ring: 1 | 2 | 3;
}

/** How someone is linked to you. A person can be several at once. */
export type RadarRelation = 'friend' | 'colleague' | 'following' | 'follower';

/**
 * Everyone around you on the radar (friends, colleagues, people you follow, followers),
 * active or quiet. `active` is their newest activity in the last 24 hours, or null.
 */
export interface RadarPerson {
  person: MySpacePerson;
  rels: RadarRelation[];
  /** 1 = friend, 2 = someone you follow or a colleague, 3 = only a follower. */
  ring: 1 | 2 | 3;
  active: { what: RadarBlip['what']; at: string } | null;
}

/** Dot colours per relation (web and phone legend). */
export const RADAR_REL_COLORS: Record<RadarRelation, string> = {
  friend: '#059669',
  colleague: '#F59E0B',
  following: '#06B6D4',
  follower: '#A855F7',
};
/** The same colours, lighter: round the faces on the radar's dark green disc. */
export const RADAR_GLOW_COLORS: Record<RadarRelation, string> = {
  friend: '#6EE7B7',
  colleague: '#FBBF24',
  following: '#22D3EE',
  follower: '#C084FC',
};
export const RADAR_REL_LABELS: Record<RadarRelation, string> = {
  friend: 'Friends',
  colleague: 'Colleagues',
  following: 'Following',
  follower: 'Followers',
};

/** Most people the radar returns; `totals` still counts everyone. */
export const RADAR_PEOPLE_MAX = 300;

/** The relation a dot is coloured by: the closest one. */
export function radarPrimaryRel(rels: RadarRelation[]): RadarRelation {
  for (const r of ['friend', 'colleague', 'following', 'follower'] as const)
    if (rels.includes(r)) return r;
  return 'follower';
}

/** Dots each ring holds before the rest go to "+N more", so faces never touch (inner ring is smallest). */
export const RADAR_RING_CAPS = [7, 13, 18] as const;

/**
 * The radar's picture, in shares of its width, the same on web and phone: how far each ring is from
 * the middle, how big its faces are and how many seconds one round takes (minus: the other way round).
 */
export const RADAR_RINGS: Record<1 | 2 | 3, { radius: number; size: number; orbit: number }> = {
  1: { radius: 0.19, size: 0.12, orbit: 95 },
  2: { radius: 0.32, size: 0.096, orbit: -130 },
  3: { radius: 0.436, size: 0.08, orbit: 170 },
};
/** Your own photo in the middle, and the seconds the light needs for one round. */
export const RADAR_ME_SIZE = 0.18;
export const RADAR_SWEEP_S = 7;

/**
 * When the light passes a face that starts at `angle` (0 = right, clockwise) while its ring turns too:
 * every `every` seconds, the first time `first` seconds after both start (light at the top).
 */
export function radarPing(ring: 1 | 2 | 3, angle: number): { every: number; first: number } {
  const every = 1 / (1 / RADAR_SWEEP_S - 1 / RADAR_RINGS[ring].orbit);
  const turn = angle / (2 * Math.PI) + 0.25;
  return { every, first: (turn - Math.floor(turn)) * every };
}

/**
 * Where each person sits on the radar (web and phone draw the same picture): per ring, in
 * the given order (active first), spread evenly round the ring. Rings that are full send
 * the rest to `more`, which the list view shows.
 */
export function radarPlacement(
  people: RadarPerson[],
  caps: readonly number[] = RADAR_RING_CAPS,
): { placed: { p: RadarPerson; angle: number }[]; more: number } {
  const byRing: RadarPerson[][] = [[], [], []];
  for (const p of people) byRing[p.ring - 1]!.push(p);
  const placed: { p: RadarPerson; angle: number }[] = [];
  byRing.forEach((ring, r) => {
    const shown = ring.slice(0, caps[r] ?? 0);
    // Each ring starts at a different angle so dots don't line up across rings.
    const offset = -Math.PI / 2 + r * 0.7;
    shown.forEach((p, i) =>
      placed.push({ p, angle: offset + (2 * Math.PI * i) / Math.max(shown.length, 1) }),
    );
  });
  return { placed, more: people.length - placed.length };
}

export interface RadarCommunity {
  communityId: string;
  name: string;
  avatarColor: string;
  /** Groups with messages in the last 24 hours. */
  activeGroups: number;
  lastAt: string;
}

export interface MemoryItem {
  key: string;
  kind: 'post' | 'connection' | 'community';
  /** "1 year ago today", "1 month ago today"… */
  when: string;
  title: string;
  /** Post id for posts, user id for connections, community id for communities. */
  refId: string;
  person: MySpacePerson | null;
  at: string;
}

export interface SocialEventItem {
  key: string;
  kind: 'event';
  title: string;
  where: string;
  startsAt: string;
  postId: string;
  host: MySpacePerson;
}

export interface MySpaceSummary {
  radar: {
    blips: RadarBlip[];
    communities: RadarCommunity[];
    /** Everyone around you, active first (newest), then closest, then by name. */
    people: RadarPerson[];
    totals: { all: number; active: number } & Record<RadarRelation, number>;
  };
  memories: MemoryItem[];
  events: SocialEventItem[];
  /** Hashtags of the last 14 days, busiest first. */
  trending: { tag: string; posts: number }[];
  /** Public communities you are not in, busiest first. */
  communities: {
    communityId: string;
    name: string;
    description: string;
    avatarColor: string;
    memberCount: number;
  }[];
  generatedAt: string;
}

/** "1 year ago today" for a date that falls on today's month/day (or week/month mark). */
export function memoryWhen(at: Date, now: Date): string | null {
  const day = 86_400_000;
  const sameDay = (a: Date, b: Date) =>
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate();
  const years = now.getUTCFullYear() - at.getUTCFullYear();
  if (years >= 1 && at.getUTCMonth() === now.getUTCMonth() && at.getUTCDate() === now.getUTCDate())
    return years === 1 ? '1 year ago today' : `${years} years ago today`;
  const monthAgo = new Date(now);
  monthAgo.setUTCMonth(now.getUTCMonth() - 1);
  if (monthAgo.getUTCDate() === now.getUTCDate() && sameDay(at, monthAgo))
    return '1 month ago today';
  if (sameDay(at, new Date(now.getTime() - 7 * day))) return '1 week ago today';
  return null;
}
