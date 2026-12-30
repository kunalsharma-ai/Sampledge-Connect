import { z } from 'zod';
import type {
  ConnectionRequest,
  NetworkPerson,
  NetworkPrivacy,
  PersonWithRelationship,
} from './network.js';
import {
  PROFILE_AUDIENCES,
  ProfileAudienceSchema,
  type ProfileAudience,
  type ProfileField,
} from './profile.js';

/**
 * What the Console decides about the Network section (docs/network.md → Console settings): its
 * name, which parts are there and for whom, the weekly number of connection requests, the rules
 * for the message with a request, notifications and protection against spam. Every value lives in
 * the database and applies at once. People keep the say over their own privacy.
 */

// ─── who it is for ───────────────────────────────────────────────────────────

/**
 * The kinds of account the Console can treat differently. Used for limits and availability
 * only: nobody's category is ever shown to another person.
 */
export const NETWORK_CATEGORIES = [
  'personal',
  'member',
  'admin',
  'super_admin',
  'primary_super_admin',
] as const;
export type NetworkCategory = (typeof NETWORK_CATEGORIES)[number];
export const NETWORK_CATEGORY_LABELS: Record<NetworkCategory, string> = {
  personal: 'Personal accounts',
  member: 'Members',
  admin: 'Admins',
  super_admin: 'Super Admins',
  primary_super_admin: 'Primary Super Admins',
};

export const NETWORK_PARTS = [
  'discovery',
  'suggestions',
  'recentlyJoined',
  'recentlyActive',
  'liveNow',
  'mutual',
  'follow',
  'requiredMessages',
  'shareProfile',
  'invites',
] as const;
export type NetworkPart = (typeof NETWORK_PARTS)[number];
export const NETWORK_PART_INFO: Record<NetworkPart, { label: string; hint: string }> = {
  discovery: { label: 'Discover people', hint: 'Browse and search people on SampConnect' },
  suggestions: {
    label: 'People you may know',
    hint: 'Suggestions from shared connections and interests',
  },
  recentlyJoined: { label: 'Recently joined', hint: 'A row with people who are new' },
  recentlyActive: { label: 'Recently active', hint: 'Only people who show when they are active' },
  liveNow: {
    label: 'LIVE NOW',
    hint: 'Who is online at this moment. Off: nobody of them is listed there either',
  },
  mutual: { label: 'Mutual connections', hint: 'The number on a profile and the list behind it' },
  follow: { label: 'Follow', hint: 'Follow and unfollow people' },
  requiredMessages: {
    label: 'Ask for a message to connect',
    hint: 'People can choose to only take requests that come with a message',
  },
  shareProfile: { label: 'Share profile', hint: 'Share a link to a profile' },
  invites: { label: 'Invite people', hint: 'Invite links and the invite list' },
};

// ─── the settings ────────────────────────────────────────────────────────────

const CategorySchema = z.enum(NETWORK_CATEGORIES);
const PartSchema = z.enum(NETWORK_PARTS);
const WeeklyLimit = z.number().int().min(0).max(1000);

export const NetworkPartRuleSchema = z.object({
  on: z.boolean(),
  /** Not for these kinds of account, although the part is on. */
  notFor: z.array(CategorySchema).max(NETWORK_CATEGORIES.length),
});
export type NetworkPartRule = z.infer<typeof NetworkPartRuleSchema>;

export const NetworkWorkspaceRuleSchema = z.object({
  tenantId: z.string().regex(/^[a-f0-9]{24}$/),
  /** The whole section is off for this workspace. */
  off: z.boolean(),
  partsOff: z.array(PartSchema).max(NETWORK_PARTS.length),
  /** Its own weekly limit, or null for the usual one. */
  weekly: WeeklyLimit.nullable(),
});
export type NetworkWorkspaceRule = z.infer<typeof NetworkWorkspaceRuleSchema>;

const PartsSchema = z.object(
  Object.fromEntries(NETWORK_PARTS.map((p) => [p, NetworkPartRuleSchema])) as Record<
    NetworkPart,
    typeof NetworkPartRuleSchema
  >,
);

/** What a category gets: one number per category, or null for the usual limit. */
const ByCategorySchema = z.object(
  Object.fromEntries(NETWORK_CATEGORIES.map((c) => [c, WeeklyLimit.nullable()])) as Record<
    NetworkCategory,
    z.ZodNullable<typeof WeeklyLimit>
  >,
);

export const NetworkSettingsSchema = z.object({
  enabled: z.boolean(),
  /** What the section is called in the menu and on its page. */
  name: z.string().trim().min(2).max(24),
  /** Kinds of account that don't have the section at all. */
  notFor: z.array(CategorySchema).max(NETWORK_CATEGORIES.length),
  parts: PartsSchema,
  workspaces: z.array(NetworkWorkspaceRuleSchema).max(500),
  /**
   * Everybody is listed: each member of every workspace gets a Network profile without having to
   * open the section first. A workspace that turned the Network off and people who chose not to
   * be shown stay out. Off: only workspaces that list their members themselves.
   */
  listEveryone: z.boolean(),
  weekly: z.object({
    on: z.boolean(),
    limit: WeeklyLimit,
    byCategory: ByCategorySchema,
    /** Day the count starts again: 0 = Sunday … 6 = Saturday, at midnight in `timeZone`. */
    resetDay: z.number().int().min(0).max(6),
    timeZone: z.string().min(1).max(60),
  }),
  message: z
    .object({
      /** Shortest message when one is required. */
      min: z.number().int().min(1).max(300),
      max: z.number().int().min(20).max(1000),
      /** New accounts start with "ask for a message" on. */
      requiredByDefault: z.boolean(),
    })
    .refine((m) => m.min <= m.max, 'The shortest message can’t be longer than the longest'),
  notifications: z.object({
    request: z.boolean(),
    accepted: z.boolean(),
    cancelled: z.boolean(),
    removed: z.boolean(),
  }),
  antiSpam: z.object({
    on: z.boolean(),
    /** Days before you can ask the same person again after they said no or you withdrew. */
    askAgainDays: z.number().int().min(0).max(365),
    /** Requests in one hour. */
    perHour: z.number().int().min(1).max(200),
    /** The same message to this many people in a day is stopped. 0 = not checked. */
    sameMessage: z.number().int().min(0).max(100),
    /** Declined this often in 30 days shows up under suspicious activity. */
    declines: z.number().int().min(1).max(500),
  }),
  /** Choices people get for who sees a part of their profile. */
  audiences: z.array(ProfileAudienceSchema).max(PROFILE_AUDIENCES.length),
});
export type NetworkSettings = z.infer<typeof NetworkSettingsSchema>;

const ON: NetworkPartRule = { on: true, notFor: [] };
export const DEFAULT_NETWORK_SETTINGS: NetworkSettings = {
  enabled: true,
  name: 'Network',
  notFor: [],
  parts: Object.fromEntries(NETWORK_PARTS.map((p) => [p, ON])) as Record<
    NetworkPart,
    NetworkPartRule
  >,
  workspaces: [],
  listEveryone: true,
  weekly: {
    on: true,
    limit: 20,
    byCategory: Object.fromEntries(NETWORK_CATEGORIES.map((c) => [c, null])) as Record<
      NetworkCategory,
      number | null
    >,
    resetDay: 1,
    timeZone: 'Asia/Kolkata',
  },
  message: { min: 10, max: 300, requiredByDefault: false },
  notifications: { request: true, accepted: true, cancelled: true, removed: true },
  antiSpam: { on: true, askAgainDays: 21, perHour: 15, sameMessage: 5, declines: 10 },
  audiences: [...PROFILE_AUDIENCES],
};

/** Stored settings with whatever was added since filled in. Everyone and Only me always stay. */
export function readNetworkSettings(raw: unknown): NetworkSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<NetworkSettings>;
  const d = DEFAULT_NETWORK_SETTINGS;
  const merged = {
    ...d,
    ...r,
    parts: { ...d.parts, ...(r.parts ?? {}) },
    weekly: {
      ...d.weekly,
      ...(r.weekly ?? {}),
      byCategory: { ...d.weekly.byCategory, ...(r.weekly?.byCategory ?? {}) },
    },
    message: { ...d.message, ...(r.message ?? {}) },
    notifications: { ...d.notifications, ...(r.notifications ?? {}) },
    antiSpam: { ...d.antiSpam, ...(r.antiSpam ?? {}) },
  };
  const ok = NetworkSettingsSchema.safeParse(merged);
  const s = ok.success ? ok.data : d;
  return { ...s, audiences: offeredAudiences(s.audiences) };
}

/** In the usual order, with the two that can't be taken away. */
export const offeredAudiences = (list: readonly ProfileAudience[]): ProfileAudience[] =>
  PROFILE_AUDIENCES.filter((a) => a === 'everyone' || a === 'nobody' || list.includes(a));

/** The parts a person has, from their category and workspace. All off when the section is. */
export function networkPartsFor(
  s: NetworkSettings,
  who: { category: NetworkCategory; tenantId: string | null },
): { enabled: boolean; parts: Record<NetworkPart, boolean>; weekly: number | null } {
  const rule = who.tenantId ? s.workspaces.find((w) => w.tenantId === who.tenantId) : undefined;
  const enabled = s.enabled && !s.notFor.includes(who.category) && !rule?.off;
  const parts = Object.fromEntries(
    NETWORK_PARTS.map((p) => [
      p,
      enabled &&
        s.parts[p].on &&
        !s.parts[p].notFor.includes(who.category) &&
        !rule?.partsOff.includes(p),
    ]),
  ) as Record<NetworkPart, boolean>;
  return {
    enabled,
    parts,
    weekly: s.weekly.on
      ? (rule?.weekly ?? s.weekly.byCategory[who.category] ?? s.weekly.limit)
      : null,
  };
}

// ─── what the apps get ───────────────────────────────────────────────────────

/** Connection requests this week. `limit: null` = no limit. */
export interface RequestAllowance {
  limit: number | null;
  used: number;
  left: number | null;
  /** When the count starts again. */
  resetsAt: string;
}

/** GET /v1/network/config */
export interface NetworkConfig {
  enabled: boolean;
  name: string;
  parts: Record<NetworkPart, boolean>;
  /** Rewards & Benefits is open (docs/rewards-benefits.md): else no menu shows it. */
  benefits: boolean;
  message: { min: number; max: number };
  audiences: ProfileAudience[];
  allowance: RequestAllowance;
  /** Taking back this many requests to one person means waiting this long; null = no waiting time. */
  withdrawals?: { max: number; days: number } | null;
}

/** Withdrawing and asking again this often starts the same waiting time as a decline. */
export const MAX_WITHDRAWALS = 2;

/** "You have sent 8 of your 20 weekly connection requests. You have 12 requests remaining." */
export function allowanceText(a: RequestAllowance): string | null {
  if (a.limit === null || a.left === null) return null;
  const s = a.limit === 1 ? '' : 's';
  if (a.left <= 0) return `You have sent all ${a.limit} of your weekly connection request${s}.`;
  return `You have sent ${a.used} of your ${a.limit} weekly connection request${s}. You have ${a.left} request${a.left === 1 ? '' : 's'} remaining.`;
}

/** Why Connect is off once the week is used up, with the moment it starts again. */
export function allowanceUsedUpText(a: RequestAllowance, locale?: string): string | null {
  if (a.left === null || a.left > 0) return null;
  const at = new Date(a.resetsAt).toLocaleString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  });
  return `You’ve used your connection requests for this week. You can send new ones from ${at}.`;
}

/** GET /v1/network/people/:id/mutual?cursor= */
export interface MutualConnectionsPage {
  items: PersonWithRelationship[];
  total: number;
  nextCursor: string | null;
}

/** GET /v1/network/requests/history: requests you declined and the ones you withdrew. */
export interface RequestHistory {
  declined: ConnectionRequest[];
  cancelled: ConnectionRequest[];
}

// ─── names ───────────────────────────────────────────────────────────────────

/** "Priya Sharma" → "Priya S." for people who may not see the full name. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  const last = parts.length > 1 ? parts[parts.length - 1]! : '';
  return last ? `${parts[0]} ${[...last][0]!.toUpperCase()}.` : name.trim();
}

// ─── suspicious activity (Console) ───────────────────────────────────────────

export const NETWORK_ALERT_KINDS = [
  'too_fast',
  'same_message',
  'many_declines',
  'limit_hits',
] as const;
export type NetworkAlertKind = (typeof NETWORK_ALERT_KINDS)[number];
export const NETWORK_ALERT_LABELS: Record<NetworkAlertKind, string> = {
  too_fast: 'Many requests in a short time',
  same_message: 'The same message to many people',
  many_declines: 'Many requests declined',
  limit_hits: 'Kept trying after the weekly limit',
};

/** GET /v1/platform/network/alerts. Never the text of a message. */
export interface NetworkAlert {
  id: string;
  person: Pick<NetworkPerson, 'userId' | 'handle' | 'displayName' | 'avatarColor'>;
  kind: NetworkAlertKind;
  count: number;
  firstAt: string;
  lastAt: string;
  /** Requests are paused for this person until then. */
  pausedUntil: string | null;
}

export const PauseRequestsSchema = z.object({
  /** 0 lifts the pause. */
  days: z.number().int().min(0).max(365),
});

/** GET /v1/platform/network */
export interface NetworkConsole {
  settings: NetworkSettings;
  /** This week, across everyone. */
  week: { requests: number; people: number; atLimit: number; resetsAt: string };
  /** Names of the workspaces that have their own rule. */
  workspaceNames: Record<string, string>;
}

// ─── browsing ────────────────────────────────────────────────────────────────

/** Browse by what people do and what they like: one tap on either. */
export const NETWORK_TOPICS = {
  Professional: [
    'Research',
    'Marketing',
    'Design',
    'Technology',
    'Finance',
    'Sales',
    'Healthcare',
    'Education',
    'Data',
  ],
  Social: ['Travel', 'Music', 'Photography', 'Cooking', 'Sports', 'Gaming', 'Reading', 'Fitness'],
} as const;

// ─── the privacy page ────────────────────────────────────────────────────────

type PrivacyNetField = 'fullName' | 'connectionList' | 'followLists' | 'mutualConnections';
export type ProfilePrivacyRow =
  { profile: ProfileField } | { net: PrivacyNetField; label: string; hint: string };

/** Profile privacy & visibility: its rows, the same on the web and the phone. */
export const PROFILE_PRIVACY_GROUPS: { title: string; rows: ProfilePrivacyRow[] }[] = [
  {
    title: 'The basics',
    rows: [
      { profile: 'photo' },
      { profile: 'banner' },
      { net: 'fullName', label: 'Full name', hint: 'Others see your first name and an initial' },
      { profile: 'about' },
      { profile: 'location' },
      { profile: 'birthday' },
    ],
  },
  {
    title: 'Work and interests',
    rows: [
      { profile: 'work' },
      { profile: 'company' },
      { profile: 'skills' },
      { profile: 'interests' },
      { profile: 'education' },
      { profile: 'languages' },
      { profile: 'projects' },
      { profile: 'awards' },
    ],
  },
  {
    title: 'Contact and links',
    rows: [
      { profile: 'contact' },
      { profile: 'phone' },
      { profile: 'websites' },
      { profile: 'socials' },
      { profile: 'personal' },
    ],
  },
  {
    title: 'Connections and followers',
    rows: [
      { net: 'connectionList', label: 'Connection list', hint: 'Who you are connected with' },
      {
        net: 'followLists',
        label: 'Followers and following',
        hint: 'Who follows you, and who you follow',
      },
      {
        net: 'mutualConnections',
        label: 'Mutual connections',
        hint: 'Shown only when both of you allow it',
      },
    ],
  },
];

export const FIND_ME_SWITCHES: {
  key: keyof NetworkPrivacy;
  label: string;
  hint: string;
  on?: boolean;
}[] = [
  {
    key: 'privateAccount',
    label: 'Private account',
    hint: 'Only followers you approve and your connections see your full profile',
  },
  {
    key: 'discoverableByName',
    label: 'Find me by name',
    hint: 'Your exact Connect ID always works',
  },
  {
    key: 'discoverableInSearch',
    label: 'Find me by what I do',
    hint: 'By profession, interests, skills or city, as far as people may see them',
    on: true,
  },
  {
    key: 'showInSuggestions',
    label: 'Suggest me to people',
    hint: 'In People you may know',
    on: true,
  },
  { key: 'findableByEmail', label: 'Find me by email', hint: 'Only with the exact address' },
  { key: 'findableByPhone', label: 'Find me by phone', hint: 'Only with the exact number' },
];
