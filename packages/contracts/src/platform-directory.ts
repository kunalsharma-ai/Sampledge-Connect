import { z } from 'zod';
import type { AuditEntry } from './admin.js';
import type { TenantRole } from './permissions.js';
import type { AccountState } from './account-management.js';
import type { OrgStanding } from './workspace-admins.js';

/**
 * Console Admin "Users & identity": every account on the platform, work and personal, with how
 * each person signs in, when they last did, their devices and their activity
 * (docs/entitlements.md → Users & identity). Passwords are never stored readably and are
 * never returned: only whether one is set and when it last changed.
 */

export const DIRECTORY_SPACES = ['all', 'work', 'personal'] as const;
export type DirectorySpace = (typeof DIRECTORY_SPACES)[number];

export const SIGN_IN_KINDS = ['password', 'sso', 'social'] as const;
export type SignInKind = (typeof SIGN_IN_KINDS)[number];

export const DIRECTORY_ACTIVITY = ['any', 'today', '7d', '30d', 'inactive', 'never'] as const;
export type DirectoryActivity = (typeof DIRECTORY_ACTIVITY)[number];

export const DirectoryQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  space: z.enum(DIRECTORY_SPACES).default('all'),
  tenantId: z.string().max(64).optional(),
  method: z.enum(['any', ...SIGN_IN_KINDS]).default('any'),
  activity: z.enum(DIRECTORY_ACTIVITY).default('any'),
  /** Archived = deleted, and can still be restored. People erased for good are never listed. */
  status: z.enum(['any', 'active', 'deactivated', 'archived']).default('any'),
  role: z.enum(['any', 'owner', 'admin', 'member', 'guest']).default('any'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type DirectoryQuery = z.input<typeof DirectoryQuerySchema>;

/** One way a person can sign in. `provider` is the social provider alias (google, linkedin…). */
export interface SignInMethod {
  kind: SignInKind;
  provider: string | null;
  label: string;
}

/** The work account a Social side belongs to. */
export interface SocialSideOf {
  tenantId: string;
  userId: string;
  orgName: string;
  email: string;
}

export interface DirectoryPerson {
  tenantId: string;
  userId: string;
  space: 'work' | 'personal';
  orgName: string;
  orgSlug: string;
  name: string;
  email: string;
  title: string | null;
  role: TenantRole;
  /** The role as people see it (docs/hierarchy.md): owners and full admins are Super Admins. */
  orgRole: OrgStanding;
  isOwner: boolean;
  /** Set when this is not a person of its own but the Social side of a work account. */
  socialSideOf: SocialSideOf | null;
  status: 'active' | 'deactivated';
  state: AccountState;
  avatarUrl: string | null;
  methods: SignInMethod[];
  twoStep: boolean;
  lastLoginAt: string | null;
  /** How they signed in last time: password, password+totp, sso or social:<provider>. */
  lastLoginMethod: string | null;
  lastSeenAt: string | null;
  activeSessions: number;
  planName: string | null;
  createdAt: string;
}

export interface DirectoryPage {
  items: DirectoryPerson[];
  total: number;
  page: number;
  pageSize: number;
  /** Totals for the whole filter, before paging. */
  summary: { people: number; owners: number; twoStepOn: number; active7Days: number };
}

export interface DirectorySession {
  sessionId: string;
  name: string;
  platform: string;
  createdAt: string;
  lastSeenAt: string;
  active: boolean;
  revokedReason: string | null;
}

export interface DirectorySignIn {
  at: string;
  ok: boolean;
  /** password, password+totp, sso, social:<provider>; or the failure step. */
  method: string | null;
  reason: string | null;
  ip: string | null;
  device: string | null;
}

export interface DirectorySocialIdentity {
  provider: string;
  providerName: string;
  email: string | null;
  primary: boolean;
  linkedAt: string;
  lastUsedAt: string | null;
}

/** GET /v1/platform/people/:tenantId/:userId — opening it is recorded in both audit logs. */
export interface DirectoryPersonDetail {
  person: DirectoryPerson;
  profile: {
    phone: string | null;
    country: string | null;
    department: string | null;
    timeZone: string | null;
  };
  password: {
    /** False for accounts made by social sign-in that never chose one. */
    set: boolean;
    changedAt: string | null;
    mustChange: boolean;
  };
  socialIdentities: DirectorySocialIdentity[];
  sessions: DirectorySession[];
  signIns: DirectorySignIn[];
  /** What they did, newest first (their own audit trail in the workspace). */
  activity: AuditEntry[];
  /** Their linked personal or work account, when there is one. */
  linked: { tenantId: string; userId: string; space: 'work' | 'personal'; orgName: string } | null;
}

export function signInMethodLabel(method: string | null): string {
  if (!method) return 'Unknown';
  if (method === 'password') return 'Password';
  if (method === 'password+totp') return 'Password + 2-step';
  if (method === 'sso') return 'Company single sign-on';
  if (method.startsWith('social:')) {
    const p = method.slice(7);
    return SOCIAL_NAMES[p] ?? p.charAt(0).toUpperCase() + p.slice(1);
  }
  return method;
}

/** Display names for common social providers; others show their alias capitalised. */
export const SOCIAL_NAMES: Record<string, string> = {
  google: 'Google',
  linkedin: 'LinkedIn',
  'linkedin-openid-connect': 'LinkedIn',
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'X',
  twitter: 'X',
  apple: 'Apple',
  microsoft: 'Microsoft',
  github: 'GitHub',
  oidc: 'Social sign-in',
};
