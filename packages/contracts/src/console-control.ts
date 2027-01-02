import { z } from 'zod';
import { nameWithoutInternalRole, titleWithoutInternalRole } from './internal-roles.js';
import { TENANT_PERMISSIONS, type TenantPermission } from './permissions.js';
import { RoleAssignmentSchema } from './workspace-admins.js';
import type { AccountState } from './account-management.js';

/**
 * What the Console Admin can do to a client organization and its accounts (docs/console-control.md):
 * the lifecycle beyond suspend and archive, rules the organization can't undo, sessions, teams and
 * chats, subscriptions, the emergency switch and the read-only preview.
 */

const Why = z.string().trim().min(3, 'Say why (at least 3 characters)').max(500);
const MaybeWhy = z.string().trim().max(500).default('');

// ─── organization lifecycle ─────────────────────────────────────────────────

/**
 * The state people see for an organization. The more final one wins when several apply.
 * - suspended: temporary, everything restorable, the subscription goes on
 * - locked: emergency lockdown; like suspended, and every session, link and live call was ended
 * - terminated: the service ended, the subscription too; records are kept
 * - archived: out of the active lists; everything kept
 */
export const ORG_STATES = ['active', 'suspended', 'locked', 'terminated', 'archived'] as const;
export type OrgState = (typeof ORG_STATES)[number];
/** An organization nobody can open now, in `error.details.organization` of a refused token refresh. */
export type ClosedOrgState = Exclude<OrgState, 'active'>;
export function closedOrganization(details: unknown): ClosedOrgState | null {
  const o = (details as { organization?: unknown } | null | undefined)?.organization;
  return ORG_STATES.find((s): s is ClosedOrgState => s !== 'active' && s === o) ?? null;
}

export const ORG_STATE_INFO: Record<OrgState, { label: string; hint: string }> = {
  active: { label: 'Active', hint: 'Everyone in it can sign in' },
  suspended: { label: 'Suspended', hint: 'Access paused; the subscription and data stay' },
  locked: {
    label: 'Locked down',
    hint: 'Emergency: everyone signed out, links and calls ended, nobody gets in',
  },
  terminated: { label: 'Terminated', hint: 'Service and subscription ended; records are kept' },
  archived: { label: 'Archived', hint: 'Off the active lists; everything is kept' },
};
export function orgState(o: {
  status: string;
  archive?: unknown;
  termination?: unknown;
  lockdown?: unknown;
}): OrgState {
  if (o.archive) return 'archived';
  if (o.termination) return 'terminated';
  if (o.lockdown) return 'locked';
  return o.status === 'active' ? 'active' : 'suspended';
}

/** POST /v1/platform/orgs/:tenantId/terminate */
export const TerminateOrgSchema = z.object({
  reason: Why,
  /** The organization's address typed again. */
  confirmSlug: z.string().trim().toLowerCase().min(1).max(48),
});
/** POST /v1/platform/orgs/:tenantId/reinstate, and /reactivate */
export const ReinstateOrgSchema = z.object({ reason: MaybeWhy });
/** POST /v1/platform/orgs/:tenantId/lockdown */
export const LockdownOrgSchema = z.object({
  reason: Why,
  /** Everyone chooses a new password the next time they sign in. */
  requireNewPasswords: z.boolean().default(false),
});
export interface LockdownResult {
  org: import('./platform.js').PlatformOrg;
  sessionsEnded: number;
  callsEnded: number;
}

const Text = (max: number) => z.string().trim().max(max).nullable().optional();
/** PATCH /v1/platform/orgs/:tenantId/client — the company details the console keeps. */
export const UpdateClientProfileSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  legalName: Text(200),
  industry: Text(120),
  country: Text(2),
  website: Text(300),
  address: Text(500),
  taxId: Text(80),
  notes: Text(2000),
  billingContact: z
    .object({
      name: z.string().trim().max(120).nullable(),
      email: z.string().trim().toLowerCase().email().max(254).nullable(),
      phone: z.string().trim().max(40).nullable(),
    })
    .optional(),
});
export type UpdateClientProfileRequest = z.input<typeof UpdateClientProfileSchema>;

/** Settings the console can put back to SampConnect's standard, by area. */
export const ORG_RESET_AREAS = {
  sign_in: 'Sign-in and session rules',
  role_permissions: 'What admins and members may do',
  sharing: 'How features are shared with roles, teams and people',
  messages: 'Message, theme, GIF, greeting card and file sharing rules',
  branding: 'Branding (logo, colours, name on emails)',
  console_rules: 'Restrictions set by the console',
} as const;
export type OrgResetArea = keyof typeof ORG_RESET_AREAS;
/** POST /v1/platform/orgs/:tenantId/reset-settings */
export const ResetOrgSettingsSchema = z.object({
  areas: z
    .array(z.enum(Object.keys(ORG_RESET_AREAS) as [OrgResetArea, ...OrgResetArea[]]))
    .min(1)
    .max(10),
  reason: Why,
});

// ─── rules an organization can't undo ───────────────────────────────────────

const Denied = z.array(z.enum(TENANT_PERMISSIONS)).max(TENANT_PERMISSIONS.length);

/**
 * PUT /v1/platform/orgs/:tenantId/rules. `denied` permissions are off for everyone there, Super
 * Admins included, whatever the organization's own rules say.
 */
export const OrgRulesSchema = z.object({
  denied: Denied,
  /** Its Super Admins can't change what admins and members may do. */
  lockRolePermissions: z.boolean().default(false),
  /** Its Super Admins can't change the sign-in and session rules. */
  lockSignIn: z.boolean().default(false),
  reason: MaybeWhy,
});
export interface OrgRules {
  denied: TenantPermission[];
  lockRolePermissions: boolean;
  lockSignIn: boolean;
  updatedAt: string | null;
  byName: string | null;
}

/** PUT /v1/platform/orgs/:tenantId/accounts/:userId/rules: the same for one person. */
export const PersonRulesSchema = z.object({
  denied: Denied,
  /** Only the console may change this person's role. */
  lockRole: z.boolean(),
  reason: MaybeWhy,
});

/** The organization's Super Admins see this when they try to undo a console decision. */
export const CONSOLE_DECISION_MESSAGE =
  'SampConnect decided this, so it can only be changed by SampConnect. Contact SampConnect support.';
export const CONSOLE_DECISION_REASON = 'console_decision';

// ─── accounts ───────────────────────────────────────────────────────────────

/** POST /v1/platform/orgs/:tenantId/accounts — they get an activation link by email. */
export const ConsoleCreateAccountSchema = z.object({
  displayName: z.string().trim().min(1).max(120).transform(nameWithoutInternalRole),
  email: z.string().trim().toLowerCase().email().max(254),
  title: z.string().trim().max(120).nullish().transform(titleWithoutInternalRole),
  department: z.string().trim().max(120).nullish(),
  assign: RoleAssignmentSchema,
  lockRole: z.boolean().default(false),
  reason: MaybeWhy,
});
export type ConsoleCreateAccountRequest = z.input<typeof ConsoleCreateAccountSchema>;

/** One signed-in device. */
export interface ConsoleSession {
  sessionId: string;
  userId: string;
  userName: string;
  email: string;
  device: string;
  platform: string;
  signInMethod: string | null;
  createdAt: string;
  lastSeenAt: string;
}
export const EndSessionsSchema = z.object({ reason: MaybeWhy });

// ─── security ───────────────────────────────────────────────────────────────

/** GET/PUT /v1/platform/password-policy: for every organization, whenever a password is chosen. */
export const PasswordPolicySchema = z.object({
  minLength: z.number().int().min(12).max(64),
  mixedCase: z.boolean(),
  number: z.boolean(),
  symbol: z.boolean(),
});
export type PasswordPolicy = z.infer<typeof PasswordPolicySchema>;
export const DEFAULT_PASSWORD_POLICY: PasswordPolicy = {
  minLength: 12,
  mixedCase: false,
  number: false,
  symbol: false,
};
/** What is wrong with a new password, in plain words, or null. */
export function passwordProblem(password: string, p: PasswordPolicy): string | null {
  const missing = [
    ...(password.length < p.minLength ? [`at least ${p.minLength} characters`] : []),
    ...(p.mixedCase && !(/\p{Ll}/u.test(password) && /\p{Lu}/u.test(password))
      ? ['a small and a capital letter']
      : []),
    ...(p.number && !/\p{N}/u.test(password) ? ['a number'] : []),
    ...(p.symbol && !/[^\p{L}\p{N}\s]/u.test(password) ? ['a symbol'] : []),
  ];
  return missing.length ? `Your password needs ${missing.join(', ')}.` : null;
}

export const SECURITY_ALERT_KINDS = {
  failed_sign_ins: 'Many failed sign-ins',
  token_reuse: 'A copied session was used',
  locked_account: 'Account locked or suspended by SampConnect',
  locked_org: 'Organization in lockdown',
} as const;
export type SecurityAlertKind = keyof typeof SECURITY_ALERT_KINDS;
export interface SecurityAlert {
  kind: SecurityAlertKind;
  tenantId: string;
  orgName: string;
  userId: string | null;
  person: string | null;
  count: number;
  lastAt: string;
}

/** GET /v1/platform/orgs/:tenantId/security */
export interface OrgSecurity {
  sessions: ConsoleSession[];
  sessionsTotal: number;
  alerts: SecurityAlert[];
  failedSignIns7Days: number;
  twoStep: { on: number; people: number; required: boolean };
  policy: import('./login.js').SessionPolicy;
  invitationDays: number;
}

// ─── teams and chats ────────────────────────────────────────────────────────

/** GET /v1/platform/orgs/:tenantId/structure. Names and counts only, never what was written. */
export interface OrgStructure {
  teams: { id: string; name: string; description: string; color: string; memberIds: string[] }[];
  removedTeams: {
    id: string;
    name: string;
    members: number;
    removedAt: string;
    byName: string | null;
  }[];
  departments: { name: string; people: number }[];
  chats: {
    id: string;
    name: string;
    kind: 'group' | 'channel_public' | 'channel_private';
    members: number;
    archived: boolean;
    lastActivityAt: string | null;
  }[];
  chatsTotal: number;
  removedChats: { id: string; name: string; kind: string; removedAt: string; purgeAt: string }[];
}
export const ChatActionSchema = z.object({
  action: z.enum(['archive', 'unarchive', 'restore']),
  reason: MaybeWhy,
});
export type ChatActionRequest = z.input<typeof ChatActionSchema>;

// ─── subscription ───────────────────────────────────────────────────────────

/** POST /v1/platform/orgs/:tenantId/subscription */
export const SubscriptionActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('extend'),
    days: z.number().int().min(1).max(3650),
    reason: MaybeWhy,
  }),
  /** A new period of the chosen billing interval, starting where the current one ends. */
  z.object({ action: z.literal('renew'), reason: MaybeWhy }),
  z.object({
    action: z.literal('trial'),
    planId: z.string().min(1).max(64),
    days: z.number().int().min(1).max(365),
    reason: MaybeWhy,
  }),
  /** Paid features lock; basic messaging keeps working and nothing is deleted. */
  z.object({ action: z.literal('suspend'), reason: Why }),
  z.object({ action: z.literal('resume'), reason: MaybeWhy }),
  z.object({ action: z.literal('terminate'), reason: Why }),
]);
export type SubscriptionAction = z.input<typeof SubscriptionActionSchema>;

/** What keeps working while a subscription is suspended. */
export const SUSPENDED_PLAN_FEATURES: readonly string[] = [
  'messaging.chat',
  'messaging.groups',
  'messaging.channels',
  'messaging.search',
  'messaging.archive',
  'messaging.export',
  'messaging.editing',
  'messaging.threads',
  'messaging.read_receipts',
  'messaging.presence',
  'notifications.push',
  'professional.profile',
  'apps.mobile',
  'apps.desktop',
];

// ─── emergency switch ───────────────────────────────────────────────────────

/** POST /v1/platform/feature-control/emergency */
export const EmergencySwitchSchema = z.object({
  keys: z.array(z.string().min(3).max(64)).min(1).max(100),
  /** true switches the features off for everyone; false puts back exactly what was before. */
  off: z.boolean(),
  reason: Why,
});
export type EmergencySwitchRequest = z.input<typeof EmergencySwitchSchema>;
export interface FeatureEmergency {
  key: string;
  label: string;
  at: string;
  byName: string;
  reason: string;
}

// ─── preview ────────────────────────────────────────────────────────────────

export const PREVIEW_MINUTES = 30;
/** POST /v1/platform/orgs/:tenantId/preview: see the app as this person does, read-only. */
export const StartPreviewSchema = z.object({ userId: z.string().min(1).max(64), reason: Why });
export interface PreviewStarted {
  previewId: string;
  /** Opens the preview once, within a minute. Never a password or a normal session. */
  code: string;
  expiresAt: string;
}
export interface PreviewInfo {
  previewId: string;
  tenantId: string;
  orgName: string;
  userId: string;
  userName: string;
  byName: string;
  reason: string;
  startedAt: string;
  expiresAt: string;
}
/** POST /v1/auth/preview {code} */
export interface PreviewSession {
  accessToken: string;
  preview: PreviewInfo;
  user: import('./auth.js').Session['user'];
  tenant: import('./auth.js').Session['tenant'];
  workspaceId: string;
}
/** 403 details.reason while previewing. */
export const PREVIEW_READ_ONLY = 'preview_read_only';
export const PREVIEW_PRIVATE = 'preview_private';

// ─── dashboard ──────────────────────────────────────────────────────────────

export const ControlOverviewQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});
/** GET /v1/platform/control-overview */
export interface ControlOverview {
  days: number;
  organizations: Record<OrgState, number> & { total: number };
  users: Record<AccountState, number> & { total: number };
  pendingInvitations: number;
  capacity: {
    /** Places in organizations that have a limit, and how many of them are taken. */
    places: number;
    used: number;
    unlimited: number;
    /** Organizations at 90% or more. */
    nearlyFull: { tenantId: string; name: string; used: number; max: number }[];
  };
  subscriptions: { status: string; organizations: number }[];
  plans: { name: string; organizations: number }[];
  /** Ending within 14 days. */
  endingSoon: { tenantId: string; name: string; at: string }[];
  features: { total: number; live: number; limited: number; emergency: FeatureEmergency[] };
  calls: { voice: { calls: number; minutes: number }; video: { calls: number; minutes: number } };
  storageBytes: number;
  email: { sent: number; queued: number; failed: number };
  alerts: SecurityAlert[];
  recent: import('./platform.js').PlatformAuditEntry[];
}

/** GET /v1/platform/audit/verify */
export interface AuditVerification {
  ok: boolean;
  checked: number;
  /** Entries from before tamper protection was added. */
  unprotected: number;
  problem: string | null;
}
