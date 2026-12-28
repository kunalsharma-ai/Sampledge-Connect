import { z } from 'zod';
import {
  OWNER_ONLY_PERMISSIONS,
  TENANT_PERMISSIONS,
  type TenantPermission,
  type TenantRole,
} from './permissions.js';

/**
 * One hierarchy for every organization (docs/hierarchy.md):
 *
 *   Console admin (SampConnect) → Console → Admin → Member
 *
 * The console creates an organization and its primary super admin, and sets the subscription,
 * the total number of users and the capabilities. It never decides who has which role: super
 * admins do that themselves, with no limit per role. Every check runs on the server; hiding a
 * menu is never the control.
 *
 * How it is stored (`memberships`): the primary super admin has role `owner`; another super
 * admin has role `admin` with `adminAccess.level: 'full'`; an admin has role `admin`, with the
 * powers a super admin gave them in `adminAccess` (`level: 'custom'`) or none. `orgRoleOf` is
 * the only place that turns this into one of the roles.
 */

/** The roles inside an organization. The console admin is not a role in any of them. */
export const ORG_ROLES = ['super_admin', 'admin', 'member'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

/**
 * `guest` is not a role in the organization: it marks an outside account (for example a partner
 * app's support contact) that only sees chats it was added to and doesn't count as a user.
 */
export type OrgStanding = OrgRole | 'guest';

export const ORG_ROLE_INFO: Record<OrgStanding, { label: string; hint: string }> = {
  super_admin: {
    label: 'Super Admin',
    hint: 'Runs the whole organization: people, roles, apps, settings and reports.',
  },
  admin: { label: 'Admin', hint: 'Manages only what a Super Admin gives them.' },
  member: { label: 'Member', hint: 'Uses the apps and features they were given.' },
  guest: { label: 'Outside guest', hint: 'Not a user here: only sees chats they were added to.' },
};

export function orgRoleOf(m: {
  role: TenantRole;
  adminAccess?: { level: AdminAccessLevel } | null;
}): OrgStanding {
  if (m.role === 'owner') return 'super_admin';
  if (m.role === 'admin') return m.adminAccess?.level === 'full' ? 'super_admin' : 'admin';
  return m.role;
}

/** Powers over people: the only ones that can be narrowed to an admin's own teams. */
export const PEOPLE_PERMISSIONS: readonly TenantPermission[] = [
  'members.invite',
  'members.manage',
  'devices.revoke.any',
];

/** Admin powers the primary super admin can hand out (owner-only by default). */
export const DELEGABLE_PERMISSIONS: readonly TenantPermission[] = OWNER_ONLY_PERMISSIONS;

export interface AdminPermissionGroup {
  id:
    | 'members'
    | 'admins'
    | 'features'
    | 'integrations'
    | 'business'
    | 'settings'
    | 'voice'
    | 'security'
    | 'community'
    | 'reports';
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
    label: 'Create other admins',
    description:
      'Make people admins, never with more power than they have themselves. Off by default.',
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
    id: 'voice',
    label: 'Your Voice',
    description: 'Answer feedback and questions, approve public ideas and set the hub up.',
    permissions: ['voice.manage'],
  },
  {
    id: 'security',
    label: 'Security',
    description:
      'Decide on held files and links, see every security incident, and set stricter rules.',
    permissions: ['security.manage'],
  },
  {
    id: 'community',
    label: 'Teams & Channels',
    description:
      'Make company-wide channels, set the community hub up and decide on reported posts.',
    permissions: ['community.manage'],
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

/** Ready-made sets of powers for an admin. */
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

/** What SampConnect's console sets for one organization. null = no limit. */
export interface WorkspaceLimits {
  /**
   * Total users, all roles together (docs/hierarchy.md → Counting users). null = what the plan
   * includes. There is no limit per role, on purpose.
   */
  userCapacity: number | null;
  /** Integrations switched on at the same time. */
  maxIntegrations: number | null;
  /** Integration ids the workspace may use. null = all of them. */
  allowedIntegrations: string[] | null;
  /**
   * Integrations that are off by default (INTEGRATIONS_OFF_BY_DEFAULT, e.g. SampForce) that
   * SampConnect turned on for this workspace. Not listed = hidden and refused everywhere.
   */
  grantedIntegrations: string[];
  /** People who may have the Business side, owner included (docs/business.md). */
  maxBusinessSeats: number | null;
}

export const DEFAULT_WORKSPACE_LIMITS: WorkspaceLimits = {
  userCapacity: null,
  maxIntegrations: null,
  allowedIntegrations: null,
  grantedIntegrations: [],
  maxBusinessSeats: null,
};

/** Plain names for the console's workspace limits (history and screens). */
export const WORKSPACE_LIMIT_LABELS: Record<keyof WorkspaceLimits, string> = {
  userCapacity: 'Total users',
  maxIntegrations: 'Integrations on at once',
  allowedIntegrations: 'Allowed integrations',
  grantedIntegrations: 'Integrations turned on by SampConnect',
  maxBusinessSeats: 'Business seats',
};

const limit = (max: number) => z.number().int().min(1).max(max).nullable();
export const WorkspaceLimitsSchema = z.object({
  userCapacity: limit(1_000_000),
  maxIntegrations: z.number().int().min(0).max(1000).nullable(),
  allowedIntegrations: z.array(z.string().min(1).max(80)).max(500).nullable(),
  grantedIntegrations: z.array(z.string().min(1).max(80)).max(500).default([]),
  maxBusinessSeats: z.number().int().min(1).max(100_000).nullable().default(null),
});

/**
 * How an organization's places are used. One policy everywhere: a place is taken by every
 * active account whatever its role, including people who were added but haven't signed in yet
 * (they can at any moment) and suspended or locked people (their access comes back). Inactive
 * and archived accounts and outside guests take none.
 */
export interface UserCapacity {
  /** Total users allowed; null = no limit. */
  max: number | null;
  /** Where `max` comes from: set for this organization, or included in its plan. */
  source: 'organization' | 'plan' | null;
  used: number;
  /** max - used, never below 0; null = no limit. */
  available: number | null;
  /** Of `used`: added, but never signed in. */
  invited: number;
  inactive: number;
  archived: number;
}

export interface WorkspaceUsage {
  capacity: UserCapacity;
  integrations: number;
}

/**
 * The role a super admin gives someone, everywhere it is set. `permissions` are an admin's
 * powers (ignored for the other roles); `groupIds` narrows their powers over people to the
 * people in those teams (null = everyone).
 */
export const RoleAssignmentSchema = z
  .object({
    role: z.enum(ORG_ROLES),
    permissions: z.array(z.enum(TENANT_PERMISSIONS)).max(TENANT_PERMISSIONS.length).default([]),
    groupIds: z.array(z.string().min(1).max(64)).min(1).max(50).nullable().default(null),
  })
  .refine((v) => v.permissions.every((p) => DELEGABLE_PERMISSIONS.includes(p)), {
    message: 'That isn’t an admin power',
    path: ['permissions'],
  })
  .refine((v) => !v.groupIds || !v.permissions.includes('admins.delegate'), {
    message:
      'An admin of chosen teams can’t create other admins. Give them everyone, or turn it off.',
    path: ['groupIds'],
  });
export type RoleAssignment = z.input<typeof RoleAssignmentSchema>;

/** PUT /v1/admin/super-admins/:userId (older apps; same rules as a role change). */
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
  /** What they can manage (super admin: everything). */
  permissions: TenantPermission[];
  grantedByName: string | null;
  grantedAt: string | null;
  status: 'active' | 'deactivated';
  /** Whether the person asking can change or remove this super admin. */
  editable: boolean;
}

/** GET /v1/admin/super-admins — everyone with admin powers. */
export interface SuperAdminsOverview {
  admins: SuperAdminRow[];
  limits: WorkspaceLimits;
  usage: WorkspaceUsage;
  /** Whether the person asking can give roles. */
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
  orgRole: OrgStanding;
  isPrimary: boolean;
  /** Admin powers given to this person (`full` = a super admin). null = none. */
  superAdmin: { level: AdminAccessLevel; permissions: TenantPermission[] } | null;
  /** Everything this person may do (role grants plus delegated admin powers). */
  permissions: TenantPermission[];
  /** An admin of chosen teams only: which, and what they may do for the people in them. */
  teams: { groups: { id: string; name: string }[]; permissions: TenantPermission[] } | null;
  limits: WorkspaceLimits;
}

/** What each role may do day to day (GET/PUT /v1/admin/role-permissions, super admins only). */
export const RolePermissionsSchema = z.object({
  admin: z.array(z.enum(TENANT_PERMISSIONS)).max(TENANT_PERMISSIONS.length),
  member: z.array(z.enum(TENANT_PERMISSIONS)).max(TENANT_PERMISSIONS.length),
});
export interface RolePermissions {
  admin: TenantPermission[];
  member: TenantPermission[];
  /** SampConnect's standard rules, to go back to. */
  standard: { admin: TenantPermission[]; member: TenantPermission[] };
  customized: boolean;
}

/** Plain-language label for a member's admin standing. */
export function adminLabel(a: {
  role: TenantRole;
  adminAccess?: { level: AdminAccessLevel } | null;
}): string {
  return a.role === 'owner' ? 'Primary Super Admin' : ORG_ROLE_INFO[orgRoleOf(a)].label;
}

/** "3 of 5" / "3 (no limit)". */
export function limitText(used: number, max: number | null): string {
  return max === null ? `${used} · no limit` : `${used} of ${max}`;
}
