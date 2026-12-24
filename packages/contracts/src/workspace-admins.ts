import { z } from 'zod';
import {
  OWNER_ONLY_PERMISSIONS,
  TENANT_PERMISSIONS,
  type TenantPermission,
  type TenantRole,
} from './permissions.js';

/**
 * Workspace administration hierarchy (docs/workspace-admins.md).
 *
 * SampConnect's console creates a client's "super workspace" and sets its limits. The person the
 * console created it for is the primary super admin (role `owner`). They can make other members
 * super admins, with full access or a custom set of admin powers, within those limits. Every
 * check runs on the server; hiding a menu is never the control.
 */

/** Admin powers the primary super admin can hand out (owner-only by default). */
export const DELEGABLE_PERMISSIONS: readonly TenantPermission[] = OWNER_ONLY_PERMISSIONS;

export interface AdminPermissionGroup {
  id: 'members' | 'admins' | 'features' | 'integrations' | 'business' | 'settings' | 'reports';
  label: string;
  description: string;
  permissions: TenantPermission[];
}

/** How the custom-access screen groups the toggles (every delegable permission is in one group). */
export const ADMIN_PERMISSION_GROUPS: AdminPermissionGroup[] = [
  {
    id: 'members',
    label: 'Members & invitations',
    description: 'Add, invite, deactivate and reset members, sign their devices out.',
    permissions: ['members.invite', 'members.manage', 'devices.revoke.any'],
  },
  {
    id: 'admins',
    label: 'Make other admins',
    description: 'Promote members to Super Admin, never with more power than they have.',
    permissions: ['admins.delegate'],
  },
  {
    id: 'features',
    label: 'Share features',
    description:
      'Decide which features roles, groups and people get, only from the features they have themselves.',
    permissions: ['features.share'],
  },
  {
    id: 'integrations',
    label: 'Integrations & connected apps',
    description: 'Connect SampForce, calendars and other apps, and decide who can use them.',
    permissions: ['integrations.manage', 'connectors.manage'],
  },
  {
    id: 'business',
    label: 'Business access',
    description:
      'Give people the Business side and its modules, within what SampConnect allows this workspace.',
    permissions: ['business.manage'],
  },
  {
    id: 'settings',
    label: 'Workspace settings',
    description:
      'Branding, plan, retention, storage shares, AI on or off, chat themes, message and Knowledge Hub rules.',
    permissions: [
      'tenant.manage',
      'ai.manage',
      'themes.manage',
      'messages.manage',
      'storage.manage',
      'knowledge.manage',
    ],
  },
  {
    id: 'reports',
    label: 'Dashboards, reports & audit log',
    description: 'Organization-wide analytics and the audit log.',
    permissions: ['analytics.org', 'audit.read'],
  },
];

export const ADMIN_ACCESS_LEVELS = ['full', 'custom'] as const;
export type AdminAccessLevel = (typeof ADMIN_ACCESS_LEVELS)[number];

/** Ready-made custom sets, matching the examples Kunal gave (Admin B, C, D). */
export const ADMIN_ACCESS_PRESETS: {
  id: string;
  label: string;
  permissions: TenantPermission[];
}[] = [
  {
    id: 'members',
    label: 'Member management',
    permissions: ['members.invite', 'members.manage', 'devices.revoke.any'],
  },
  {
    id: 'integrations',
    label: 'Integration management',
    permissions: ['integrations.manage', 'connectors.manage'],
  },
  {
    id: 'settings-reports',
    label: 'Settings & reporting',
    permissions: [
      'tenant.manage',
      'themes.manage',
      'messages.manage',
      'ai.manage',
      'analytics.org',
      'audit.read',
      'storage.manage',
    ],
  },
];

/** Limits SampConnect's console sets for one workspace. null = no limit. */
export interface WorkspaceLimits {
  /** Super admins including the primary one. 1 = only the primary super admin. */
  maxSuperAdmins: number | null;
  /** Regular admins (moderation only, no admin powers). */
  maxAdmins: number | null;
  /** Active members (guests not counted). Billing seats still apply too. */
  maxMembers: number | null;
  /** Integrations switched on at the same time. */
  maxIntegrations: number | null;
  /** Integration ids the workspace may use. null = all of them. */
  allowedIntegrations: string[] | null;
  /**
   * Integrations that are off by default (INTEGRATIONS_OFF_BY_DEFAULT, e.g. SampForce) that
   * SampConnect turned on for this workspace. Not listed = hidden and refused everywhere.
   */
  grantedIntegrations: string[];
  /** Off: only the primary super admin manages the workspace. */
  allowDelegation: boolean;
  /**
   * Off: super admins can only get custom access (chosen powers). Full access (everything the
   * primary super admin has) pauses until SampConnect switches it back on.
   */
  allowFullDelegation: boolean;
  /** People who may have the Business side, owner included (docs/business.md). */
  maxBusinessSeats: number | null;
}

export const DEFAULT_WORKSPACE_LIMITS: WorkspaceLimits = {
  maxSuperAdmins: null,
  maxAdmins: null,
  maxMembers: null,
  maxIntegrations: null,
  allowedIntegrations: null,
  grantedIntegrations: [],
  allowDelegation: true,
  allowFullDelegation: true,
  maxBusinessSeats: null,
};

/** Plain names for the console's workspace limits (history and screens). */
export const WORKSPACE_LIMIT_LABELS: Record<keyof WorkspaceLimits, string> = {
  maxSuperAdmins: 'Super Admins (incl. primary)',
  maxAdmins: 'Admins',
  maxMembers: 'Members',
  maxIntegrations: 'Integrations on at once',
  allowedIntegrations: 'Allowed integrations',
  grantedIntegrations: 'Integrations turned on by SampConnect',
  allowDelegation: 'Extra Super Admins allowed',
  allowFullDelegation: 'Full access for Super Admins allowed',
  maxBusinessSeats: 'Business seats',
};

const limit = (max: number) => z.number().int().min(1).max(max).nullable();
export const WorkspaceLimitsSchema = z.object({
  maxSuperAdmins: limit(1000),
  maxAdmins: z.number().int().min(0).max(10_000).nullable(),
  maxMembers: limit(1_000_000),
  maxIntegrations: z.number().int().min(0).max(1000).nullable(),
  allowedIntegrations: z.array(z.string().min(1).max(80)).max(500).nullable(),
  grantedIntegrations: z.array(z.string().min(1).max(80)).max(500).default([]),
  allowDelegation: z.boolean(),
  allowFullDelegation: z.boolean().default(true),
  maxBusinessSeats: z.number().int().min(1).max(100_000).nullable().default(null),
});

export interface WorkspaceUsage {
  superAdmins: number;
  admins: number;
  members: number;
  integrations: number;
}

/** PUT /v1/admin/super-admins/:userId */
export const SetSuperAdminSchema = z
  .object({
    level: z.enum(ADMIN_ACCESS_LEVELS),
    /** For `custom`; ignored for `full`. */
    permissions: z.array(z.enum(TENANT_PERMISSIONS)).max(TENANT_PERMISSIONS.length).default([]),
  })
  .refine(
    (v) =>
      v.level === 'full' ||
      (v.permissions.length > 0 && v.permissions.every((p) => DELEGABLE_PERMISSIONS.includes(p))),
    { message: 'Choose at least one admin power', path: ['permissions'] },
  );
export type SetSuperAdminRequest = z.input<typeof SetSuperAdminSchema>;

export interface SuperAdminRow {
  userId: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  title: string | null;
  /** The primary super admin (the workspace owner). */
  primary: boolean;
  level: AdminAccessLevel;
  /** What they can manage (for full access: everything the workspace may delegate). */
  permissions: TenantPermission[];
  grantedByName: string | null;
  grantedAt: string | null;
  status: 'active' | 'deactivated';
  /** Whether the person asking can change or remove this super admin. */
  editable: boolean;
}

/** GET /v1/admin/super-admins */
export interface SuperAdminsOverview {
  admins: SuperAdminRow[];
  limits: WorkspaceLimits;
  usage: WorkspaceUsage;
  /** Whether the person asking can promote anyone right now (permission, switch and limit). */
  canPromote: boolean;
  /** Why not, in plain words, when `canPromote` is false. */
  blockedReason: string | null;
  /** What the person asking holds (they can only hand out these). */
  myPermissions: TenantPermission[];
  isPrimary: boolean;
}

/** GET /v1/workspace/access — what I can do in this workspace, for menus on web and phone. */
export interface WorkspaceAccess {
  role: TenantRole;
  isPrimary: boolean;
  superAdmin: { level: AdminAccessLevel; permissions: TenantPermission[] } | null;
  /** Everything this person may do (role grants plus delegated admin powers). */
  permissions: TenantPermission[];
  limits: WorkspaceLimits;
}

/** Plain-language label for a member's admin standing. */
export function adminLabel(a: { role: TenantRole; superAdmin?: unknown | null }): string {
  if (a.role === 'owner') return 'Primary Super Admin';
  if (a.superAdmin) return 'Super Admin';
  if (a.role === 'admin') return 'Admin';
  if (a.role === 'guest') return 'Guest';
  return 'Member';
}

/** "3 of 5" / "3 (no limit)". */
export function limitText(used: number, max: number | null): string {
  return max === null ? `${used} · no limit` : `${used} of ${max}`;
}
