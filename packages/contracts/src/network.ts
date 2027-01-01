import { z } from 'zod';
import { nameWithoutInternalRole, withoutInternalRole } from './internal-roles.js';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import { LegalVersionSchema } from './legal-version.js';
import { DeviceInfoSchema } from './auth.js';
import { CountryCodeSchema, PhoneE164Schema } from './phone.js';
import { ProfileAudienceSchema } from './profile.js';
import type { NetworkStatus } from './network-status.js';

/**
 * SampConnect Network: the cross-organization layer (Connect IDs, connections, follows,
 * statuses, communities). It lives in one reserved tenant, so organization data and
 * network data never share a query. See docs/network.md.
 */
export const NETWORK_TENANT_SLUG = 'sampledge-network';

/** Connect ID: what people type to find you, like a Teams ID or a Telegram username. */
export const ConnectHandleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(30)
  .regex(
    /^[a-z][a-z0-9._]*[a-z0-9]$/,
    'start with a letter; letters, numbers, dots and underscores',
  );

const Email = z.string().trim().toLowerCase().email().max(254);
/** Phone numbers are compared as digits only, with an optional leading +. */
export const PhoneSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/[^\d+]/g, ''))
  .pipe(z.string().regex(/^\+?\d{7,15}$/, 'a phone number with country code'));

export const CIRCLES = ['business', 'friends'] as const;
export const CircleSchema = z.enum(CIRCLES);
export type Circle = z.infer<typeof CircleSchema>;

/** The sections of Discover somebody can stay out of (docs/discovery.md → Discover). */
export const DISCOVER_SECTIONS = ['new', 'interests', 'professionals', 'popular'] as const;
export type DiscoverSection = (typeof DISCOVER_SECTIONS)[number];

/** How somebody likes to look at their Network ("Pick your look"). Follows them to every device. */
export const NETWORK_VIEWS = [
  'spotlight',
  'gallery',
  'split',
  'classic',
  'orbit',
  'deck',
  'world',
  'story',
  'quick',
  'carousel',
  'passport',
  'bubbles',
] as const;
export type NetworkView = (typeof NETWORK_VIEWS)[number];
/**
 * What was saved before the looks. `grid` was the default, so it counts as nothing chosen.
 * Kept for good: older apps still send these and older profiles still hold them.
 */
const OLD_VIEWS = {
  grid: 'spotlight',
  list: 'quick',
  cards: 'split',
} as const satisfies Record<string, NetworkView>;
const ViewSchema = z
  .enum([...NETWORK_VIEWS, 'grid', 'list', 'cards'])
  .transform((v): NetworkView => OLD_VIEWS[v as keyof typeof OLD_VIEWS] ?? (v as NetworkView));
/** The look a saved word stands for; the first one for anything unknown. */
export const networkViewOf = (v: unknown): NetworkView =>
  ViewSchema.safeParse(v).data ?? 'spotlight';
const LookTopics = z.array(z.string().trim().min(1).max(60)).max(12);
export const NetworkLookSchema = z.object({
  view: ViewSchema.default('spotlight'),
  /** Interests to see people of first; empty: the ones on the profile. */
  topics: LookTopics.default([]),
});
export type NetworkLook = z.infer<typeof NetworkLookSchema>;

export const NetworkPrivacySchema = z.object({
  /** Others can find you by name. Your exact Connect ID always works unless requests are off. */
  discoverableByName: z.boolean(),
  /** Someone who types your exact email can find you. */
  findableByEmail: z.boolean(),
  /** Someone who types your exact phone number can find you. */
  findableByPhone: z.boolean(),
  /** 'public' profiles have a shareable page anyone can open, even without an account. */
  profileVisibility: z.enum(['public', 'network']),
  /** Who may send you connection requests. */
  allowRequestsFrom: z.enum(['everyone', 'nobody']),
  /** Whether people can follow you (followers see public and follower statuses). */
  allowFollowers: z.boolean(),
  /** Show your organization's name on your profile (work accounts). */
  showOrganization: z.boolean(),
  /**
   * Private account (Instagram style): people ask to follow you and you approve each request.
   * Only followers and connections see your full profile and follower statuses.
   */
  privateAccount: z.boolean().optional(),
  /**
   * People search (docs/discovery.md): others can find you by company, title, industry,
   * department, location, skills and school, using only the parts of your profile they may see.
   * Off: only your connections find you that way.
   */
  discoverableInSearch: z.boolean().optional(),
  /** Show me in "People you may know". */
  showInSuggestions: z.boolean().optional(),
  /** People have to write a message with their connection request. */
  requireMessage: z.boolean().optional(),
  /** Who sees your full name. Others see "Priya S.". */
  fullName: ProfileAudienceSchema.optional(),
  /** Who sees the list of your connections. */
  connectionList: ProfileAudienceSchema.optional(),
  /** Who sees your followers and who you follow, and how many. */
  followLists: ProfileAudienceSchema.optional(),
  /** Who sees which connections you have in common (both people have to allow it). */
  mutualConnections: ProfileAudienceSchema.optional(),
  /** Sections of Discover this person stays out of; search and the full list are their own switches. */
  hiddenFrom: z.array(z.enum(DISCOVER_SECTIONS)).max(DISCOVER_SECTIONS.length).optional(),
  /**
   * People near you, by city only and off until somebody switches it on: they see others of their
   * city who switched it on too, and those see them.
   */
  nearby: z.boolean().optional(),
});
export type NetworkPrivacy = z.infer<typeof NetworkPrivacySchema>;

export const DEFAULT_NETWORK_PRIVACY: NetworkPrivacy = {
  discoverableByName: true,
  findableByEmail: true,
  findableByPhone: false,
  profileVisibility: 'network',
  allowRequestsFrom: 'everyone',
  allowFollowers: true,
  // Only what somebody puts in their own profile is shown.
  showOrganization: false,
  privateAccount: false,
  discoverableInSearch: true,
  showInSuggestions: true,
  requireMessage: false,
  fullName: 'everyone',
  connectionList: 'everyone',
  followLists: 'everyone',
  mutualConnections: 'everyone',
  hiddenFrom: [],
  nearby: false,
};

/** Public part of a profile: what search results and other people see. */
export interface NetworkPerson {
  userId: string;
  handle: string;
  displayName: string;
  headline: string;
  /** 'work': linked to an organization account. 'personal': a free personal account. */
  kind: 'work' | 'personal';
  /** Shown when the person allows it. */
  organizationName: string | null;
  avatarColor: string;
  /**
   * Profile photo, a path on the API (`/v1/avatars/...`) or null for initials. A work account
   * shows its organization profile photo unless it set one in the network (issue #143).
   */
  avatarUrl?: string | null;
}

export type ConnectionState = 'none' | 'connected' | 'outgoing' | 'incoming';

export interface Relationship {
  connection: ConnectionState;
  /** Pending request id when outgoing or incoming. */
  requestId: string | null;
  circle: Circle | null;
  following: boolean;
  /** You asked to follow their private account and they haven't answered yet. */
  followRequested?: boolean;
  /** They asked to follow your private account. */
  wantsToFollowYou?: boolean;
  /** Their account is private: follow sends a request. */
  privateAccount?: boolean;
  /**
   * LinkedIn-style distance: 1 = connected, 2 = connected to one of your connections, 3 = one
   * step further. null = outside your network (or yourself).
   */
  degree?: 1 | 2 | 3 | null;
  /** Connections you share (2nd degree: the people who link you). */
  mutualConnections?: number;
  followsYou: boolean;
  blocked: boolean;
  /** You get no notifications from them. They aren't told. */
  muted?: boolean;
  /** Muted, and they don't see when you are online, typing or have read a message. */
  restricted?: boolean;
  canRequest: boolean;
  /** They ask for a message with a connection request. */
  needsMessage?: boolean;
  /** You asked before: when you may ask again. */
  askAgainAt?: string | null;
  canFollow: boolean;
  canMessage: boolean;
  /**
   * They work in your organization (both linked from the same workspace). The app treats them
   * as a colleague, not an external contact: chats and calls with them open in your work
   * account (`workUserId` is their id there). docs/unified-app.md.
   */
  colleague?: boolean;
  workUserId?: string | null;
}

/** GET /v1/network/colleagues: network people from your own organization (docs/unified-app.md). */
export interface NetworkColleague {
  /** Their SampConnect Network user id. */
  userId: string;
  /** Their user id in your organization. */
  workUserId: string;
  /** You are connected and neither has blocked the other: Social mode is available. */
  connected?: boolean;
}

export interface NetworkProfile extends NetworkPerson {
  bio: string;
  counts: {
    /** null: they keep the list private. */
    connections: number | null;
    followers: number | null;
    following: number | null;
  };
  publicUrl: string | null;
}

export interface PersonWithRelationship {
  person: NetworkPerson;
  relationship: Relationship;
}

/** GET /v1/network/me: your own profile, private fields included. */
export interface MyNetworkProfile extends NetworkProfile {
  email: string | null;
  phone: string | null;
  privacy: NetworkPrivacy;
  look: NetworkLook;
  /** The organization account this identity is linked to, if any. */
  home: { tenantName: string } | null;
}

export const UpdateNetworkProfileSchema = z.object({
  handle: ConnectHandleSchema.optional(),
  displayName: z.string().trim().min(1).max(80).transform(nameWithoutInternalRole).optional(),
  headline: z.string().trim().max(120).transform(withoutInternalRole).optional(),
  bio: z.string().trim().max(600).optional(),
  phone: PhoneSchema.nullable().optional(),
  privacy: NetworkPrivacySchema.partial().optional(),
  // Without defaults: choosing topics must not put the view back.
  look: z.object({ view: ViewSchema, topics: LookTopics }).partial().optional(),
});
export type UpdateNetworkProfile = z.input<typeof UpdateNetworkProfileSchema>;

/** Work account → network: GET /v1/network/link (work token). */
export interface NetworkLinkStatus {
  allowed: boolean;
  /** Why not, in words, when allowed is false. */
  reason: string | null;
  linked: boolean;
  handle: string | null;
  /** Your organization lists members in SampConnect Network, and whether you opted out. */
  listing?: import('./discovery.js').NetworkListing;
  /** What the Console calls the section, and whether this person has it. */
  section?: { enabled: boolean; name: string; benefits?: boolean };
}

export const LinkNetworkRequestSchema = z.object({
  device: DeviceInfoSchema,
  /** Preferred Connect ID on first link; generated from your name when omitted. */
  handle: ConnectHandleSchema.optional(),
});

/**
 * Use a personal SampConnect Network account the person already has as their work account's
 * Network identity (docs/network.md → Linking an existing personal account). Proof is the personal
 * account's own sign-in, never a matching email. Keeps every connection, chat, community and post.
 */
export const ClaimPersonalNetworkSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
  device: DeviceInfoSchema,
});
export type ClaimPersonalNetworkInput = z.input<typeof ClaimPersonalNetworkSchema>;

/** Free personal account (people who are not in any organization). */
export const NetworkSignupRequestSchema = z.object({
  displayName: z.string().trim().min(1).max(80).transform(nameWithoutInternalRole),
  email: Email,
  password: z.string().min(12, 'at least 12 characters').max(256),
  handle: ConnectHandleSchema.optional(),
  /** From an invite link: the connection completes on signup. */
  inviteToken: z.string().min(16).max(128).optional(),
  /** Follow this person or community right after signup (from a public page). */
  follow: z.object({ type: z.enum(['user', 'community']), id: ServerIdSchema }).optional(),
  /** Mobile number in E.164 ("+919876543210"), from the country picker. */
  phone: PhoneE164Schema.optional(),
  /** ISO 3166-1 alpha-2 country, e.g. "IN". */
  country: CountryCodeSchema.optional(),
  legalVersion: LegalVersionSchema.optional(),
  device: DeviceInfoSchema,
});
export type NetworkSignupRequest = z.input<typeof NetworkSignupRequestSchema>;

export const NetworkSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(120),
});

/** Every mutation carries an idempotency key so offline replays are safe. */
const Action = { clientActionId: ClientIdSchema };

export const SendConnectionRequestSchema = z.object({
  ...Action,
  toUserId: ServerIdSchema,
  circle: CircleSchema.default('business'),
  /** The Console sets the real maximum (network-console.ts). */
  message: z.string().trim().max(1000).default(''),
});
export type SendConnectionRequest = z.input<typeof SendConnectionRequestSchema>;

export const RespondConnectionRequestSchema = z.object({
  ...Action,
  accept: z.boolean(),
  /** Your circle for this person when accepting. */
  circle: CircleSchema.default('business'),
});

export const ActionOnlySchema = z.object(Action);
export const SetCircleSchema = z.object({ ...Action, circle: CircleSchema });

export interface ConnectionRequest {
  requestId: string;
  direction: 'incoming' | 'outgoing';
  person: NetworkPerson;
  message: string;
  circle: Circle;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: string;
  /** When it was answered or withdrawn. */
  respondedAt?: string | null;
}

export interface Connection {
  person: NetworkPerson;
  circle: Circle;
  connectedAt: string;
}

export const REPORT_REASONS = [
  'spam',
  'harassment',
  'impersonation',
  'inappropriate',
  'other',
] as const;
export const ReportSchema = z.object({
  ...Action,
  targetType: z.enum([
    'user',
    'status',
    'community',
    'message',
    'post',
    'comment',
    'live',
    'live_comment',
    'job',
    'job_comment',
    'cpost_comment',
    'avatar',
  ]),
  targetId: ServerIdSchema,
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).default(''),
  /** Also block the person behind it (the author of a status or message). */
  block: z.boolean().default(false),
});

export const CreateNetworkInviteSchema = z
  .object({
    ...Action,
    channel: z.enum(['email', 'link', 'sms']),
    email: Email.optional(),
    phone: PhoneSchema.optional(),
    name: z.string().trim().max(80).optional(),
    circle: CircleSchema.default('business'),
  })
  .refine((r) => r.channel !== 'email' || !!r.email, { message: 'email required', path: ['email'] })
  .refine((r) => r.channel !== 'sms' || !!r.phone, { message: 'phone required', path: ['phone'] });
export type CreateNetworkInvite = z.input<typeof CreateNetworkInviteSchema>;

export interface NetworkInvite {
  inviteId: string;
  channel: 'email' | 'link' | 'sms';
  email: string | null;
  phone: string | null;
  name: string | null;
  url: string;
  /** For SMS: open this on a phone to send the text from your own number. */
  smsUrl: string | null;
  /** Email or text delivery: 'sent', 'not_configured' (no SMTP or SMS provider), 'failed', or null for links. */
  delivery: 'sent' | 'not_configured' | 'failed' | null;
  status: 'pending' | 'accepted' | 'expired';
  createdAt: string;
  expiresAt: string;
}

/** Public preview of an invite link (no account needed). */
export interface NetworkInvitePreview {
  inviter: NetworkPerson;
  valid: boolean;
}

// ─── Status updates: see network-status.ts ──────────────────────────────────

// ─── Communities ─────────────────────────────────────────────────────────────

export const CommunitySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'lowercase letters, numbers and dashes');

export const COMMUNITY_ROLES = ['owner', 'admin', 'moderator', 'member'] as const;
export type CommunityRole = (typeof COMMUNITY_ROLES)[number];

export const CreateCommunitySchema = z.object({
  ...Action,
  name: z.string().trim().min(2).max(80),
  slug: CommunitySlugSchema.optional(),
  description: z.string().trim().max(1000).default(''),
  /** public: listed, has a shareable page. private: invite links or approval only. */
  visibility: z.enum(['public', 'private']).default('public'),
  /** open: anyone who can see it joins. approval: admins approve requests. */
  joinPolicy: z.enum(['open', 'approval']).default('open'),
  rules: z.string().trim().max(2000).default(''),
});
export type CreateCommunity = z.input<typeof CreateCommunitySchema>;

export const UpdateCommunitySchema = z.object({
  ...Action,
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(1000).optional(),
  visibility: z.enum(['public', 'private']).optional(),
  joinPolicy: z.enum(['open', 'approval']).optional(),
  rules: z.string().trim().max(2000).optional(),
});

export const CreateCommunityGroupSchema = z.object({
  ...Action,
  name: z.string().trim().min(1).max(60),
  topic: z.string().trim().max(250).default(''),
  /** open: any community member can join. private: added by community admins. */
  access: z.enum(['open', 'private']).default('open'),
  /** Only admins and moderators post (an extra announcement channel). */
  announcementsOnly: z.boolean().default(false),
});

export const SetCommunityRoleSchema = z.object({
  ...Action,
  role: z.enum(['admin', 'moderator', 'member']),
});

export const CreateCommunityInviteLinkSchema = z.object({
  ...Action,
  expiresInDays: z.number().int().min(1).max(90).nullable().default(7),
  maxUses: z.number().int().min(1).max(10_000).nullable().default(null),
});

export const InviteToCommunitySchema = z.object({
  ...Action,
  userIds: z.array(ServerIdSchema).min(1).max(50),
});

export interface CommunityGroup {
  /** The group's conversation id (open it in Messages). */
  conversationId: string;
  name: string;
  topic: string;
  kind: 'announcements' | 'group';
  access: 'open' | 'private';
  announcementsOnly: boolean;
  memberCount: number;
  joined: boolean;
}

export interface Community {
  communityId: string;
  slug: string;
  name: string;
  description: string;
  rules: string;
  visibility: 'public' | 'private';
  joinPolicy: 'open' | 'approval';
  memberCount: number;
  followerCount: number;
  avatarColor: string;
  createdAt: string;
  myRole: CommunityRole | null;
  /** 'member', 'pending' (asked to join), 'invited' or null. */
  myStatus: 'member' | 'pending' | 'invited' | null;
  following: boolean;
  /** Visible to members only. */
  groups: CommunityGroup[];
  publicUrl: string | null;
}

export interface CommunityMember {
  person: NetworkPerson;
  role: CommunityRole;
  status: 'active' | 'pending' | 'invited' | 'banned';
  joinedAt: string;
}

export interface CommunityInviteLink {
  linkId: string;
  url: string;
  expiresAt: string | null;
  maxUses: number | null;
  uses: number;
  revoked: boolean;
}

/** Public page of a community (no account needed for public communities). */
export interface PublicCommunity {
  community: Omit<Community, 'groups' | 'myRole' | 'myStatus' | 'following'>;
  announcements: { text: string; at: string; author: string }[];
}

export interface PublicProfile {
  profile: NetworkProfile;
  statuses: NetworkStatus[];
}

// ─── Organization admin policy ───────────────────────────────────────────────

export const NetworkPolicySchema = z.object({
  /** Members may use SampConnect Network at all. */
  enabled: z.boolean(),
  /** anyone: connect with everyone. allowlist: only people whose email domain is listed. */
  connectWith: z.enum(['anyone', 'allowlist']),
  allowedDomains: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'a domain like example.com'),
    )
    .max(200),
  /** Members may connect with free personal accounts. */
  allowPersonalAccounts: z.boolean(),
  /** Members may create and join communities. */
  allowCommunities: z.boolean(),
  /** Members may post status updates. */
  allowStatus: z.boolean(),
  /** Members may publish posts, reels and articles (docs/posts.md). */
  allowPosts: z.boolean().default(true),
  /**
   * Longest a member's status may stay up, in hours (1 to 168). 168 (7 days, the platform
   * maximum) unless the organization sets less; 24 hours stays the default either way.
   */
  maxStatusHours: z.number().int().min(1).max(168).default(168),
  /**
   * List every member in SampConnect Network (docs/discovery.md): a Network profile is made for
   * each full member, so people in other organizations can find and follow them. Each member can
   * opt out. Off by default.
   */
  listMembers: z.boolean().default(false),
});
export type NetworkPolicy = z.infer<typeof NetworkPolicySchema>;

export const DEFAULT_NETWORK_POLICY: NetworkPolicy = {
  enabled: true,
  connectWith: 'anyone',
  allowedDomains: [],
  allowPersonalAccounts: true,
  allowCommunities: true,
  allowStatus: true,
  allowPosts: true,
  maxStatusHours: 168,
  listMembers: false,
};

/** GET /v1/admin/network: the policy plus a usage summary (no message content). */
export interface NetworkAdminView {
  policy: NetworkPolicy;
  linkedMembers: number;
  externalConnections: number;
  /** You are a platform operator: you can review reports across SampConnect Network. */
  canModerate: boolean;
}

/** Realtime: something in your network changed; refetch that part. Sent to all your devices. */
export interface NetworkChangedEvent {
  scope:
    | 'profile'
    | 'requests'
    | 'connections'
    | 'follows'
    | 'blocks'
    | 'statuses'
    /** Your custom status groups ("Close friends"). */
    | 'statusLists'
    | 'communities'
    | 'invites'
    /** Reports waiting in a community you moderate (`id` is the community). */
    | 'reports'
    /** Your Analytics & Insights have new data (throttled to one event every few seconds). */
    | 'insights'
    /** Posts, reactions, comments or reposts you can see changed (`id` is the post). */
    | 'posts'
    /** Your private "To invite" list (docs/discovery.md). */
    | 'prospects'
    /** Your recent People searches (docs/discovery.md → Search bar). */
    | 'recentSearches'
    | 'savedSearches'
    /** The Console changed the Network section, or your weekly requests changed. */
    | 'config';
  id?: string;
}

// ─── moderation ──────────────────────────────────────────────────────────────

export const REPORT_TARGETS = [
  'user',
  'status',
  'community',
  'message',
  'post',
  'comment',
  'live',
  'live_comment',
  'job',
  'job_comment',
  'cpost_comment',
  'avatar',
] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export const REPORT_STATUSES = ['open', 'actioned', 'dismissed'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/**
 * What a moderator can do with a report. Platform operators: all of them except
 * `ban_from_community`. Community owners, admins and moderators: `dismiss`, `remove_content`
 * (a message in one of their groups) and `ban_from_community`.
 */
export const MODERATION_ACTIONS = [
  'dismiss',
  'remove_content',
  'suspend_user',
  'suspend_community',
  'ban_from_community',
] as const;
export type ModerationActionKind = (typeof MODERATION_ACTIONS)[number];

export const ModerationActionSchema = z.object({
  ...Action,
  action: z.enum(MODERATION_ACTIONS),
  /** Kept with the report and in the audit log; shown to other moderators. */
  note: z.string().trim().max(500).default(''),
});
export type ModerationActionRequest = z.input<typeof ModerationActionSchema>;

export const ModerationQuerySchema = z.object({
  status: z.enum(REPORT_STATUSES).default('open'),
});

/** One report, with what was reported as it looked when it was reported. */
export interface ModerationReport {
  reportId: string;
  targetType: ReportTarget;
  targetId: string;
  reason: (typeof REPORT_REASONS)[number];
  details: string;
  status: ReportStatus;
  reporter: NetworkPerson | null;
  /** Whose content it is (the reported person, the author, or the community owner). */
  subject: NetworkPerson | null;
  community: { communityId: string; name: string; slug: string } | null;
  /** Text, caption, name or headline captured at report time. */
  snapshot: string;
  /** Today: still up, removed, or its author or community suspended. */
  targetState: 'active' | 'removed' | 'suspended';
  /** Other open reports about the same thing. */
  alsoReported: number;
  createdAt: string;
  resolution: {
    action: ModerationActionKind;
    note: string;
    by: string;
    at: string;
  } | null;
}

export interface ModerationQueue {
  reports: ModerationReport[];
  counts: Record<ReportStatus, number>;
}

/** Platform operators: suspended people and communities, to restore them. */
export interface NetworkSuspensions {
  users: { person: NetworkPerson; suspendedAt: string; reason: string }[];
  communities: {
    communityId: string;
    name: string;
    slug: string;
    suspendedAt: string;
    reason: string;
  }[];
}

/** Realtime, platform operators only: the moderation queue or suspensions changed. */
export interface ModerationChangedEvent {
  scope: 'reports' | 'suspensions';
}
