import { z } from 'zod';

/**
 * SampConnect as one centralized module of MADP (docs/panel-network.md): a separate installation
 * (PANEL_NETWORK=true) whose people come from MADP. Nobody signs up here, and MADP holds every
 * setting. This file is the contract between MADP, the panels, the API and the web app.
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

/**
 * Sections the API can serve today. The rest is refused whatever MADP switches on, so an
 * unfinished section can never look finished.
 */
export const BUILT_CONNECT_SECTIONS: readonly ConnectSection[] = CONNECT_SECTION_IDS.filter(
  (s) => s !== 'vibe' && s !== 'publish',
);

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
  /** Used when the account is made. A name the person chose here later is kept. */
  displayName: z.string().trim().min(1).max(80),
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

export const SuspendPanelPersonSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

/** What the web app draws the menu from. The server checks every request again. */
export interface MyConnect {
  state: PanelState;
  audience: 'adult' | 'teen';
  sections: ConnectSection[];
  messaging: boolean;
  attachments: boolean;
  maxFileBytes: number;
}
