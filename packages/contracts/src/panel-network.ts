import { z } from 'zod';
import { nameWithoutInternalRole } from './internal-roles.js';
import type { DiscoverCard } from './discovery.js';
import type { ModerationQueue, ModerationReport, PersonWithRelationship } from './network.js';

/**
 * SampConnect as one centralized module of MADP (docs/panel-network.md): its people live in the
 * same Network as everybody else's, with rules of their own. They don't sign
 * up, and MADP holds every setting. This file is the contract between MADP, the panels, the API
 * and the web app.
 */

/** The 16 sections of Connect, in menu order. The names are fixed (Kunal, 28 December 2026). */
export const CONNECT_SECTIONS = [
  { id: 'my-space', label: 'My Space', group: 'personal' },
  { id: 'my-calendar', label: 'My Calendar', group: 'personal' },
  { id: 'my-journey', label: 'My Journey', group: 'personal' },
  { id: 'live', label: 'Live', group: 'engagement' },
  { id: 'vibe', label: 'Vibe', group: 'engagement' },
  { id: 'streaks-rewards', label: 'Streaks & Rewards', group: 'engagement' },
  { id: 'avatar-studio', label: 'Avatar Studio', group: 'personal' },
  { id: 'publish', label: 'Publish', group: 'platform' },
  { id: 'celebration', label: 'Celebration', group: 'engagement' },
  { id: 'insights', label: 'Insights', group: 'personal' },
  { id: 'communities', label: 'Communities', group: 'engagement' },
  { id: 'games', label: 'Games', group: 'activities' },
  { id: 'brain-arena', label: 'Brain Arena', group: 'activities' },
  { id: 'learning-hub', label: 'Learning Hub', group: 'activities' },
  { id: 'network', label: 'Network', group: 'communication' },
  { id: 'messages', label: 'Messages', group: 'communication' },
] as const;
export type ConnectSection = (typeof CONNECT_SECTIONS)[number]['id'];
export const CONNECT_SECTION_IDS = CONNECT_SECTIONS.map((s) => s.id) as [
  ConnectSection,
  ...ConnectSection[],
];
export const ConnectSectionSchema = z.enum(CONNECT_SECTION_IDS);

/** Headings in the menu. They only group the sections; they are not places of their own. */
export const CONNECT_GROUPS = {
  personal: 'Personal',
  engagement: 'Engagement',
  activities: 'Activities & Learning',
  communication: 'Communication',
  platform: 'Platform Content',
} as const;

/** On top of these, for the few people MADP lets hold official live sessions. */
export const PANEL_HOST_FEATURES: ReadonlySet<string> = new Set([
  'live.broadcast',
  'live.public',
  'live.activities',
  'live.screen',
  'live.schedule',
  'live.record',
]);

/**
 * The features of SampConnect members have. Everything else (calls, voice notes, groups, polls in
 * chats, posting, going live, invitations, exports…) is off and hidden, also when it is added later.
 */
export const PANEL_FEATURES: ReadonlySet<string> = new Set([
  'messaging.chat',
  'messaging.reactions',
  'messaging.editing',
  'messaging.pins_stars',
  'messaging.archive',
  'messaging.stickers',
  'messaging.read_receipts',
  'messaging.presence',
  'messaging.search',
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
  'live.hub',
  'live.comments',
  'live.reactions',
  'learning.hub',
  'learning.globe',
  'learning.quiz',
  'calendar.personal',
  'calendar.reminders',
  'calendar.invites',
  'calendar.special_days',
  'calendar.world',
  'workspace.celebrations',
  'professional.profile',
  'professional.discovery',
  'professional.insights',
  'avatar.studio',
  'avatar.stickers',
  'avatar.animated',
  'personalisation.chat_themes',
  'personalisation.chat_backgrounds',
  'personalisation.app_themes',
  'personalisation.occasion_themes',
  'personalisation.greeting',
  'personalisation.profile_banner',
  'notifications.push',
  'notifications.suggestions',
  'storage.uploads',
]);

/** The most a teen can ever get, after a guardian's yes. MADP can only make it less. */
export const TEEN_CONNECT_SECTIONS: readonly ConnectSection[] = ['games', 'publish'];

/** No file over 1 MB, whatever the route, the type or the settings. */
export const PANEL_MAX_FILE_BYTES = 1024 * 1024;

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
  /** When a parent or guardian agreed (teens). Without it a teen can't open Connect. */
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
  /** MADP lets this person hold official live sessions. Nobody else can start one. */
  host: z.boolean().default(false),
  /** Ids MADP merged into this person: their account is carried over, never doubled. */
  mergedFrom: z.array(ForeignId).max(20).default([]),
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
 * notice period ends). `left`: opted out. `teen`: the limited teen side. `guardian`: a teen without
 * a guardian's yes. `suspended`: by a moderator in MADP. `off`: closed.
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

/** Everything MADP decides for the whole of Connect. */
export const PanelNetworkSettingsSchema = z.object({
  /** The main switch. Off: nobody can open Connect; nothing is deleted. */
  enabled: z.boolean().default(false),
  /** Sections switched off for everyone. */
  sectionsOff: z.array(ConnectSectionSchema).max(16).default([]),
  /** Sections switched off for one group of people (docs: neutral codes). */
  sectionsOffFor: z.record(GroupCode, z.array(ConnectSectionSchema).max(16)).default({}),
  teenSections: z.array(ConnectSectionSchema).max(16).default(['games', 'publish']),
  connectionRequests: z.boolean().default(true),
  messaging: z.boolean().default(true),
  attachments: z.boolean().default(true),
  /** Can be lowered, never raised over 1 MB. */
  maxFileBytes: z
    .number()
    .int()
    .min(10 * 1024)
    .max(PANEL_MAX_FILE_BYTES)
    .default(PANEL_MAX_FILE_BYTES),
  /** Days between the notice and being listed, so people have time to opt out. */
  noticeDays: z.number().int().min(1).max(90).default(14),
});
export type PanelNetworkSettings = z.output<typeof PanelNetworkSettingsSchema>;
export const UpdatePanelNetworkSettingsSchema = z
  .object({
    enabled: z.boolean(),
    sectionsOff: z.array(ConnectSectionSchema).max(16),
    sectionsOffFor: z.record(GroupCode, z.array(ConnectSectionSchema).max(16)),
    teenSections: z.array(ConnectSectionSchema).max(16),
    connectionRequests: z.boolean(),
    messaging: z.boolean(),
    attachments: z.boolean(),
    maxFileBytes: z
      .number()
      .int()
      .min(10 * 1024)
      .max(PANEL_MAX_FILE_BYTES),
    noticeDays: z.number().int().min(1).max(90),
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
  section: ConnectSectionSchema.optional(),
  deviceName: z.string().trim().min(1).max(80).optional(),
});
export interface PanelLaunchTicket {
  url: string;
  code: string;
  expiresAt: string;
}

/** What waits for one member, for the bell of the panel's dashboard: numbers and times, never a name or a text. */
export const PanelNewsSchema = z.object({ externalUserId: ForeignId });
export interface PanelNewsItem {
  kind: 'messages' | 'requests' | 'connected' | 'updates' | 'support';
  count: number;
  /** When the newest one came. */
  at: string;
}
export interface PanelNews {
  items: PanelNewsItem[];
}

export const SuspendPanelPersonSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

/** What the web app draws the menu from. The server checks every request again. */
export interface MyConnect {
  state: PanelState;
  audience: 'adult' | 'teen';
  /** May hold official live sessions. */
  host: boolean;
  sections: ConnectSection[];
  messaging: boolean;
  attachments: boolean;
  maxFileBytes: number;
}

/** Everyone in the Network, page by page, or only who matches. */
export const ConnectPeopleQuerySchema = z.object({
  /** Words of the name, the Connect ID, or a detail the person shows to everyone. */
  q: z.string().trim().max(80).default(''),
  title: z.string().trim().max(60).default(''),
  company: z.string().trim().max(60).default(''),
  interest: z.string().trim().max(60).default(''),
  city: z.string().trim().max(60).default(''),
  /** Only names that start with it; `#` is every name that starts with none of them. */
  letter: z
    .string()
    .regex(/^([a-z]|#)$/)
    .optional(),
  sort: z.enum(['name', 'newest']).default('name'),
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

/** Reports in MADP: closed, or the content removed. Suspending is its own action on the person. */
export const PanelReportActionSchema = z.object({
  action: z.enum(['dismiss', 'remove_content', 'suspend_user']),
  note: z.string().trim().min(3).max(500),
});
export interface PanelReport extends ModerationReport {
  /** MADP's id of the person it is about, to open them there. */
  subjectPersonId: string | null;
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
  days: { day: string; opened: number; connections: number; messages: number; reactions: number }[];
  totals: {
    listed: number;
    connections: number;
    pendingRequests: number;
    messages: number;
    posts: number;
    communities: number;
    openReports: number;
  };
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
