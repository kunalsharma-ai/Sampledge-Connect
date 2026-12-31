import { NotificationRulesSchema } from './notification-rules.js';
import { PeopleFilterShape } from './people-search.js';
import { z } from 'zod';
import { nameWithoutInternalRole } from './internal-roles.js';
import { LIVE_AWAY_MINUTES_DEFAULT, LIVE_NOW_LABEL } from './live-now.js';
import { RANKING_SWITCHES, RankingSwitchSchema } from './rankings.js';
import type { DiscoverCard } from './discovery.js';
import type { ModerationQueue, ModerationReport, PersonWithRelationship } from './network.js';

/**
 * SampConnect as one centralized module of MADP (docs/panel-network.md): its people live in the
 * same Network as everybody else's, with rules of their own. They don't sign
 * up, and MADP holds every setting. This file is the contract between MADP, the panels, the API
 * and the web app.
 */

/**
 * The sections of Connect, in menu order: Messages and Network first (Kunal, 29 December 2026). Live,
 * Vibe, Publish and Communities were taken out the same day.
 */
export const CONNECT_SECTIONS = [
  { id: 'messages', label: 'Messages', group: 'communication' },
  { id: 'network', label: 'Network', group: 'communication' },
  { id: 'live-now', label: LIVE_NOW_LABEL, group: 'communication' },
  { id: 'community-posts', label: 'Community Posts', group: 'communication' },
  { id: 'jobs', label: 'Jobs', group: 'communication' },
  { id: 'my-space', label: 'My Space', group: 'personal' },
  { id: 'my-calendar', label: 'My Calendar', group: 'personal' },
  { id: 'my-journey', label: 'My Journey', group: 'personal' },
  { id: 'streaks-rewards', label: 'Streaks & Rewards', group: 'engagement' },
  { id: 'rankings', label: 'Rankings', group: 'engagement' },
  { id: 'rewards-benefits', label: 'Rewards & Benefits', group: 'engagement' },
  { id: 'avatar-studio', label: 'Avatar Studio', group: 'personal' },
  { id: 'celebration', label: 'Celebration', group: 'engagement' },
  { id: 'insights', label: 'Insights', group: 'personal' },
  { id: 'games', label: 'Games', group: 'activities' },
  { id: 'brain-arena', label: 'Brain Arena', group: 'activities' },
  { id: 'knowledge-hub', label: 'Knowledge Hub', group: 'library' },
  { id: 'my-notes', label: 'My Notes', group: 'library' },
  { id: 'discovery-hub', label: 'Discovery Hub', group: 'library' },
  { id: 'language-universe', label: 'Language Universe', group: 'library' },
] as const;
export type ConnectSection = (typeof CONNECT_SECTIONS)[number]['id'];
export const CONNECT_SECTION_IDS = CONNECT_SECTIONS.map((s) => s.id) as [
  ConnectSection,
  ...ConnectSection[],
];
export const ConnectSectionSchema = z.enum(CONNECT_SECTION_IDS);
const GONE: readonly unknown[] = ['live', 'vibe', 'publish', 'communities'];
/** A list of sections, without the ones that are gone: an older MADP and saved settings name them. */
/** Learning Hub became Knowledge Hub and Discovery Hub: its old name means both of them. */
const SPLIT: Record<string, readonly ConnectSection[]> = {
  'learning-hub': ['knowledge-hub', 'discovery-hub'],
};
const SectionList = z.preprocess(
  (v) =>
    Array.isArray(v)
      ? [...new Set(v.filter((x) => !GONE.includes(x)).flatMap((x) => SPLIT[x as string] ?? [x]))]
      : v,
  z.array(ConnectSectionSchema).max(CONNECT_SECTIONS.length),
);

/** Headings in the menu. They only group the sections; they are not places of their own. */
export const CONNECT_GROUPS = {
  communication: 'Communication',
  personal: 'Personal',
  engagement: 'Engagement',
  activities: 'Activities',
  library: 'My Library',
} as const;

/**
 * The features of SampConnect members have. Everything else (calls, voice notes, files, GIFs,
 * groups, posting, live, invitations…) is off and hidden, also when it is added later.
 */
export const PANEL_FEATURES: ReadonlySet<string> = new Set([
  'messaging.chat',
  'messaging.reactions',
  'messaging.editing',
  'messaging.pins_stars',
  'messaging.archive',
  'messaging.read_receipts',
  'messaging.presence',
  'messaging.search',
  // Downloading one's own chat. No other export, and no way to send a file.
  'messaging.export',
  'messaging.stickers',
  'messaging.greetings',
  'messaging.polls',
  'messaging.games',
  'personalisation.icon_studio',
  'games.hub',
  'games.library',
  'games.rooms',
  'games.competitive',
  'brain.arena',
  'streaks.rewards',
  'journey.hub',
  'journey.habits',
  'journey.goals',
  'journey.planner',
  'journey.focus',
  'journey.growth',
  'journey.journal',
  'journey.vision',
  'journey.challenges',
  'journey.sharing',
  'journey.analytics',
  'journey.export',
  'journey.themes',
  'journey.plus',
  'social.connections',
  'social.follow',
  'social.status',
  'social.reactions',
  // Answering a status, which goes into the chat of two connected people.
  'social.comments',
  // The photo or video of a status: no other upload route is open to members.
  'storage.uploads',
  'learning.hub',
  'learning.globe',
  'learning.quiz',
  'calendar.personal',
  'calendar.reminders',
  'calendar.invites',
  'calendar.special_days',
  'calendar.world',
  // One's own reminders in My Calendar.
  'workspace.reminders',
  'workspace.celebrations',
  'professional.profile',
  'professional.discovery',
  'professional.insights',
  'avatar.studio',
  'avatar.stickers',
  'avatar.animated',
  'personalisation.chat_themes',
  'personalisation.chat_backgrounds',
  'personalisation.custom_chat_themes',
  'personalisation.theme_studio',
  // Every look, the app icon too: it goes along with each change of the look (PUT /v1/me/appearance).
  'personalisation.app_icons',
  'personalisation.app_themes',
  'personalisation.occasion_themes',
  'personalisation.greeting',
  'personalisation.profile_banner',
  'notifications.push',
  'notifications.suggestions',
]);

/**
 * All a teen ever gets, and only where MADP switched teens on and a guardian agreed: no Network, no
 * messages, nobody who finds them.
 */
export const TEEN_CONNECT_SECTIONS: readonly ConnectSection[] = ['games'];

/** No file over 1 MB, whatever the route, the type or the settings. */
export const PANEL_MAX_FILE_BYTES = 1024 * 1024;
/** Photo or video of a member's 24-hour status, and how long that video may be. */
export const PANEL_STATUS_MAX_BYTES = 10 * 1024 * 1024;
export const PANEL_STATUS_MAX_MS = 30_000;

export const PANEL_ID_PATTERN = /^[a-z][a-z0-9-]{1,23}$/;
export const PanelIdSchema = z.string().regex(PANEL_ID_PATTERN);

/** A person's id in MADP, and a member's id on a panel. Never an e-mail address. */
const ForeignId = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9:._-]+$/);

/**
 * Neutral codes MADP gives groups of people, to switch sections and to address posts. They must not
 * say anything about a person ("g3", not "patients"): this database keeps no health category.
 */
const GroupCode = z.string().regex(/^g[0-9]{1,4}$/, 'Use a neutral code such as g3');

/** One person, once, however many panels they are on. */
export const PanelPersonSchema = z.object({
  /** MADP's id of the person: the identity everything here hangs on. */
  personId: ForeignId,
  /** The name on the panel. A new one there is taken over, unless the person chose their own here. */
  displayName: z.string().trim().min(1).max(80).transform(nameWithoutInternalRole),
  audience: z.enum(['adult', 'teen']),
  /** False: closed or blocked in MADP. */
  active: z.boolean().default(true),
  /** Every panel account of this person. What is not in the list is unlinked. */
  accounts: z
    .array(z.object({ panel: PanelIdSchema, externalUserId: ForeignId }))
    .min(1)
    .max(20),
  /** When the notice with the way to opt out was given on a panel that lists by notice. */
  noticeAt: z.iso.datetime().nullable().default(null),
  /** When the person opted out on a panel. A later "join" in Connect wins over it. */
  optedOutAt: z.iso.datetime().nullable().default(null),
  /**
   * MADP switched SampConnect on for this teen. Off unless it is said: without it no account is
   * made and one from before stays closed (Kunal, 29 Dec 2026).
   */
  teenAccess: z.boolean().default(false),
  /** When a parent or guardian agreed (teens). Without it a teen can't open SampConnect. */
  guardianConsentAt: z.iso.datetime().nullable().default(null),
  groups: z.array(GroupCode).max(20).default([]),
  /** Where they live, as they told the panel: never more than the country and the city. Adults only. */
  place: z
    .object({
      country: z
        .string()
        .regex(/^[A-Z]{2}$/)
        .nullable(),
      city: z.string().trim().min(1).max(80).nullable(),
    })
    .nullable()
    .default(null),
  /** Their profile photo on the panel's own site. It is copied, so nobody sees where it came from. */
  photo: z
    .object({
      panel: PanelIdSchema,
      path: z
        .string()
        .max(300)
        .regex(/^\/storage\/[A-Za-z0-9_\-/]+\.(webp|png|jpe?g)$/i),
    })
    .nullable()
    .default(null),
  /** No longer used: live sessions were taken out. Kept because an older MADP still sends it. */
  host: z.boolean().default(false),
  /** Ids MADP merged into this person: their account is carried over, never doubled. */
  mergedFrom: z.array(ForeignId).max(20).default([]),
  /**
   * Keyed hashes of the e-mails their panels checked (GET admin/email-salt), so one person has one
   * account. Never an address. Left out by an older MADP: nothing is compared.
   */
  emailKeys: z
    .array(z.string().regex(/^[0-9a-f]{64}$/))
    .max(20)
    .optional(),
});
export type PanelPerson = z.output<typeof PanelPersonSchema>;
export type PanelPersonInput = z.input<typeof PanelPersonSchema>;

/** People are checked one by one, so one bad row never stops the rest. */
export const ProvisionPeopleSchema = z.object({
  people: z.array(z.unknown()).min(1).max(200),
  /** Counts what would happen and writes nothing. */
  dryRun: z.boolean().default(false),
});

/**
 * `listed`: in the Network. `waiting`: has an account, not listed until they join (or until the
 * notice period ends). `left`: opted out. `teen`: the small teen side. `guardian`: a teen without a
 * guardian's yes. `suspended`: by a moderator in MADP. `off`: closed, also every teen while MADP has
 * teens switched off.
 */
export const PANEL_STATES = [
  'listed',
  'waiting',
  'left',
  'teen',
  'guardian',
  'suspended',
  'off',
] as const;
export type PanelState = (typeof PANEL_STATES)[number];

export interface ProvisionOutcome {
  personId: string | null;
  result: 'created' | 'updated' | 'unchanged' | 'failed';
  state: PanelState | null;
  /** Panel accounts that belonged to somebody else before. */
  movedFrom: string[];
  /** Why it failed, safe to show in MADP. */
  error: string | null;
}
export interface ProvisionResult {
  dryRun: boolean;
  outcomes: ProvisionOutcome[];
}

/** A member who opened SampConnect on a panel and can't come in yet: MADP looks at once. */
export interface PanelKnock {
  panel: string;
  externalUserId: string;
  /** `missing`: no account. `guardian`: a teen whose parent's yes has not come here. */
  state: 'missing' | 'guardian';
  at: string;
}
/** `held`: MADP lacks something to decide (age or member type). `left_out`: not in the groups MADP chose. */
export const KNOCK_ANSWERS = ['held', 'left_out'] as const;
export type KnockAnswer = (typeof KNOCK_ANSWERS)[number];
export const AnswerKnocksSchema = z.object({
  answers: z
    .array(
      z.object({
        panel: PanelIdSchema,
        externalUserId: ForeignId,
        reason: z.enum(KNOCK_ANSWERS),
      }),
    )
    .min(1)
    .max(100),
});

export interface PanelNetworkCounts {
  people: number;
  byState: Record<PanelState, number>;
  /** People on more than one panel with one account. */
  matched: number;
  accountsByPanel: Record<string, number>;
}

const LiveDefault = z.enum(['everyone', 'connections']);
const LiveAway = z.number().int().min(5).max(240);
const RequestsPerHour = z.number().int().min(1).max(40);

/** Everything MADP decides for the whole of Connect. */
export const PanelNetworkSettingsSchema = z.object({
  /** The main switch. Off: nobody can open Connect; nothing is deleted. */
  enabled: z.boolean().default(false),
  /** Sections switched off for everyone. */
  sectionsOff: SectionList.default([]),
  /** Sections switched off for one group of people (docs: neutral codes). */
  sectionsOffFor: z.record(GroupCode, SectionList).default({}),
  /** Rankings switched off for the members of the panels (docs/rankings.md → Switches). */
  rankingsOff: z.array(RankingSwitchSchema).max(RANKING_SWITCHES.length).default([]),
  /** No longer used: teens get TEEN_CONNECT_SECTIONS. Kept because an older MADP still sends it. */
  teenSections: SectionList.default([]),
  connectionRequests: z.boolean().default(true),
  messaging: z.boolean().default(true),
  /** No longer used: members write text only. Kept because an older MADP still sends it. */
  attachments: z.boolean().default(true),
  /** For every file a member can add (profile photo, calendar). Can be lowered, never raised over 1 MB. */
  maxFileBytes: z
    .number()
    .int()
    .min(10 * 1024)
    .max(PANEL_MAX_FILE_BYTES)
    .default(PANEL_MAX_FILE_BYTES),
  /** Days between the notice and being listed, so people have time to opt out. */
  noticeDays: z.number().int().min(1).max(90).default(14),
  /** What may make itself heard (notification-rules.ts). */
  notifications: NotificationRulesSchema.default({ softPerDay: 6, kinds: {} }),
  /** LIVE NOW: who finds a member there who has not chosen it (docs/live-now.md → MADP). */
  liveVisibility: LiveDefault.default('everyone'),
  /** Members whose SampConnect is open but untouched for so long leave LIVE NOW. */
  liveAwayMinutes: LiveAway.default(LIVE_AWAY_MINUTES_DEFAULT),
  /** Connection requests one member may send in an hour. The Console's own limit holds as well. */
  requestsPerHour: RequestsPerHour.default(15),
});
export type PanelNetworkSettings = z.output<typeof PanelNetworkSettingsSchema>;
export const UpdatePanelNetworkSettingsSchema = z
  .object({
    enabled: z.boolean(),
    sectionsOff: SectionList,
    sectionsOffFor: z.record(GroupCode, SectionList),
    rankingsOff: z.array(RankingSwitchSchema).max(RANKING_SWITCHES.length),
    teenSections: SectionList,
    connectionRequests: z.boolean(),
    messaging: z.boolean(),
    attachments: z.boolean(),
    maxFileBytes: z
      .number()
      .int()
      .min(10 * 1024)
      .max(PANEL_MAX_FILE_BYTES),
    noticeDays: z.number().int().min(1).max(90),
    notifications: NotificationRulesSchema,
    liveVisibility: LiveDefault,
    liveAwayMinutes: LiveAway,
    requestsPerHour: RequestsPerHour,
  })
  .partial()
  .strict();

/** A panel that shows Connect in its dashboards. */
export const UpsertPanelSchema = z.object({
  name: z.string().trim().min(1).max(60),
  /** Addresses that may show Connect inside their page, `https://…` without a path. */
  origins: z
    .array(
      z
        .string()
        .regex(/^https:\/\/[a-z0-9.-]+(:\d+)?$|^http:\/\/localhost(:\d+)?$/, 'Use https://address'),
    )
    .max(10),
  enabled: z.boolean(),
  /**
   * `join`: members are listed only after they press Join. `notice`: adults may be listed after a
   * notice. Being on a `join` panel is never revealed.
   */
  listing: z.enum(['join', 'notice']),
});
export interface PanelView {
  panel: string;
  name: string;
  origins: string[];
  enabled: boolean;
  listing: 'join' | 'notice';
  keyPrefix: string | null;
  lastUsedAt: string | null;
}

export const PanelLaunchSchema = z.object({
  externalUserId: ForeignId,
  /** A section that is gone, or not known here yet, opens the start page. */
  section: z
    .preprocess((v) => SPLIT[v as string]?.[0] ?? v, ConnectSectionSchema)
    .optional()
    .catch(undefined),
  deviceName: z.string().trim().min(1).max(80).optional(),
  /** What the member agreed to when they signed up on the panel (sam-terms.ts). */
  terms: z
    .object({ version: z.string().max(20), acceptedAt: z.iso.datetime() })
    .nullish()
    .catch(null),
  /** What a notification was about (PanelNewsAlert.open), opened instead of a section. */
  open: z
    .string()
    .max(600)
    .regex(/^\/app\?[\w=&%.:-]*$/)
    .nullish()
    .catch(null),
  /** They deleted their SampConnect account and now ask for a new, empty one. */
  startAgain: z.boolean().default(false),
});
export interface PanelLaunchTicket {
  url: string;
  code: string;
  expiresAt: string;
}

/** What waits for one member, for the bell and the pop-ups of the panel's dashboard. Never what a message says. */
export const PanelNewsSchema = z.object({ externalUserId: ForeignId });
/** The newest thing of its kind that may pop up now, as the member set it up in Notifications and sounds. */
export interface PanelNewsAlert {
  /** When it came: each one pops up once. */
  at: string;
  /** Who it is from, as the member sees them in SampConnect; null for SampConnect itself. */
  name: string | null;
  photo: string | null;
  /** Opens exactly that chat or request: PanelLaunchSchema.open. */
  open: string | null;
  /** Address of the tone, or null for silence. */
  sound: string | null;
  /** 0 to 100. */
  volume: number;
  /** Seconds it stays; null until it is closed. */
  seconds: number | null;
  /** What happened, in one line: "New Community Post". An older dashboard has its own words. */
  text: string;
}
export interface PanelNewsItem {
  kind: 'messages' | 'requests' | 'connected' | 'updates' | 'support';
  count: number;
  /** When the newest one came. */
  at: string;
  /** null: it only counts (muted, do not disturb, or pop-ups are off). */
  alert: PanelNewsAlert | null;
  /** The newest different ones, newest first, for a dashboard that shows each by itself. `alert` is the first. */
  alerts: PanelNewsAlert[];
}
export interface PanelNews {
  items: PanelNewsItem[];
}

/** The push services of the browsers: nothing else is ever called. */
const PUSH_HOSTS = [
  /(^|\.)googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)notify\.windows\.com$/,
];
export const isPushAddress = (v: string): boolean => {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
};
const PushEndpoint = z.string().max(1000).refine(isPushAddress, 'Not a push address of a browser');
/**
 * Notifications of a browser while the dashboard is closed. The browser subscribes on the panel's own address
 * with the key from `key`; SampConnect sends them itself.
 */
export const PanelPushSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('key'), externalUserId: ForeignId }),
  /** `start`: the member turned it on. `keep`: the dashboard was opened again; a browser they removed stays off. */
  z.object({
    action: z.enum(['start', 'keep']),
    externalUserId: ForeignId,
    browser: z.string().trim().max(60).default(''),
    subscription: z.object({
      endpoint: PushEndpoint,
      keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
    }),
  }),
  /** Turned off, or signed out of the dashboard. */
  z.object({ action: z.literal('stop'), externalUserId: ForeignId, endpoint: PushEndpoint }),
]);
export interface PanelPushState {
  /** Browser push is available. */
  available: boolean;
  key: string | null;
  on: boolean;
}

export const SuspendPanelPersonSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

/** What the web app draws the menu from. The server checks every request again. */
export interface MyConnect {
  state: PanelState;
  audience: 'adult' | 'teen';
  sections: ConnectSection[];
  messaging: boolean;
  maxFileBytes: number;
  /** Agreed to the current SampConnect Terms. Until then only the terms and the Support Team are open. */
  terms: { accepted: boolean; version: string; at: string | null };
  /** Answers to their complaints they have not read. */
  complaintNews: number;
  /**
   * How the news of the dashboard may be heard: its server never learns about surveys, so the browser keeps to this.
   * Absent on an older server.
   */
  surveyNews?: { on: boolean; sound: boolean; perDay: number; allPerDay: number };
  /** They have an account of their own with this e-mail: joining asks for the code sent to it. */
  samePerson?: boolean;
}

/** The quick filters over the list of everyone (docs/discovery.md → Discover). */
export const PEOPLE_GROUPS = [
  'interests',
  'professionals',
  'education',
  'nearby',
  'new',
  'mutual',
] as const;
export type PeopleGroup = (typeof PEOPLE_GROUPS)[number];
/** So long somebody counts as a new member. */
export const NEW_MEMBER_DAYS = 30;

/** Everyone in the Network, page by page, or only who matches. */
export const ConnectPeopleQuerySchema = z.object({
  ...PeopleFilterShape,
  /** Words of the name, the Connect ID, or a detail the person shows to everyone. */
  q: z.string().trim().max(80).default(''),
  title: z.string().trim().max(60).default(''),
  company: z.string().trim().max(60).default(''),
  interest: z.string().trim().max(60).default(''),
  city: z.string().trim().max(60).default(''),
  school: z.string().trim().max(60).default(''),
  industry: z.string().trim().max(60).default(''),
  /** ISO country code. */
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .optional(),
  /** Quick filters, several at once: "professionals,mutual". */
  groups: z
    .string()
    .max(120)
    .default('')
    .transform((v, ctx) => {
      const list = [...new Set(v.split(',').filter(Boolean))];
      if (list.every((g): g is PeopleGroup => (PEOPLE_GROUPS as readonly string[]).includes(g)))
        return list as PeopleGroup[];
      ctx.addIssue({ code: 'custom', message: 'Unknown filter' });
      return z.NEVER;
    }),
  /** Only names that start with it; `#` is every name that starts with none of them. */
  letter: z
    .string()
    .regex(/^([a-z]|#)$/)
    .optional(),
  /** `best`: who fits the words most, by their name and what they are. */
  sort: z.enum(['name', 'newest', 'best']).default('name'),
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});
export type ConnectPeopleQuery = z.input<typeof ConnectPeopleQuerySchema>;
export interface ConnectPeoplePage {
  items: (PersonWithRelationship & { card: DiscoverCard; mutual: number })[];
  /** Exact, for the first page only. */
  total: number | null;
  next: string | null;
}

/** GET /v1/network/shelves: the sections of Discover, each with a few people and nobody twice. */
export interface PeopleShelves {
  new: ConnectPeoplePage['items'];
  interests: ConnectPeoplePage['items'];
  professionals: ConnectPeoplePage['items'];
  popular: ConnectPeoplePage['items'];
  /** null: this person did not switch Nearby on. */
  nearby: ConnectPeoplePage['items'] | null;
  /** The city of the profile, for the switch; null when there is none. */
  city: string | null;
}

/** Reports in MADP: closed, or the content removed. Suspending is its own action on the person. */
export const PanelReportActionSchema = z.object({
  action: z.enum(['dismiss', 'remove_content', 'suspend_user']),
  note: z.string().trim().min(3).max(500),
});
export interface PanelReport extends ModerationReport {
  /** MADP's id of the person it is about, to open them there. */
  subjectPersonId: string | null;
  /** Held by the automatic check, not reported by a person. */
  automatic: boolean;
  /** The photo or video of a reported status, as a link that ends within minutes. */
  media: { url: string; mimeType: string } | null;
  /** How many other things of this person were taken down before. */
  removedBefore: number;
}
export interface PanelReportQueue {
  reports: PanelReport[];
  counts: ModerationQueue['counts'];
}
export interface PanelAuditEntry {
  id: string;
  at: string;
  action: string;
  by: string | null;
  target: { type: string; id: string } | null;
  detail: Record<string, unknown>;
}
/** Totals only, never about one person. */
export interface PanelAnalytics {
  days: { day: string; opened: number; connections: number; messages: number }[];
  totals: {
    listed: number;
    connections: number;
    pendingRequests: number;
    messages: number;
    openReports: number;
  };
  activity: PanelActivity;
}

/** How many accounts were used in the last 24 hours, 7 days and 30 days. */
export interface ActiveCount {
  accounts: number;
  day: number;
  week: number;
  month: number;
}
/** Counts only. Somebody on two panels has one account, and counts once in `all`. */
export interface PanelActivity {
  at: string;
  all: ActiveCount;
  panels: (ActiveCount & { panel: string; name: string })[];
  /** Accounts that never opened SampConnect. */
  never: number;
  states: Record<PanelState, number>;
  /** Deleted by the member; no longer part of any number above. */
  deleted: number;
}

/** GET /v1/platform/madp/members: the Console's list of who came from MADP. Read only. */
export const MadpMembersQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
  panel: PanelIdSchema.optional(),
  state: z.enum([...PANEL_STATES, 'deleted']).optional(),
  active: z.enum(['day', 'week', 'month', 'never']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export interface MadpMember {
  userId: string;
  name: string;
  panels: string[];
  state: PanelState | 'deleted';
  createdAt: string;
  lastActiveAt: string | null;
}
export interface MadpMembersPage {
  items: MadpMember[];
  total: number;
  pageSize: number;
}

/** MADP as the SampConnect Console shows it (Connected apps). */
export interface MadpLinkView {
  /** `waiting`: a code was made and MADP has not used it yet. */
  state: 'none' | 'waiting' | 'connected';
  createdAt: string | null;
  lastUsedAt: string | null;
  /** MADP's main switch for its members. */
  open: boolean;
  people: number;
  panels: { panel: string; name: string; enabled: boolean; lastUsedAt: string | null }[];
}
export interface MadpLinkCode {
  link: MadpLinkView;
  /** Shown once. */
  key: string;
  /** Null when the server doesn't know its own address: the Console makes it from the page's. */
  connectionCode: string | null;
}

/** Members who came in from another country than their panel profile says. For MADP to look at. */
export interface PanelCountryChecks {
  total: number;
  page: number;
  pageSize: number;
  items: { personId: string; profile: string | null; seen: string; at: string }[];
}
