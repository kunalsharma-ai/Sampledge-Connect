import { z } from 'zod';
import { nameWithoutInternalRole, titleWithoutInternalRole } from './internal-roles.js';
import type { TenantPermission } from './permissions.js';
import { RoleAssignmentSchema, type OrgStanding, type UserCapacity } from './workspace-admins.js';

/**
 * Account management from the console and inside an organization (docs/account-management.md).
 *
 * The difference between the actions, as shown to people:
 * - **Suspend**: access paused (signed out everywhere, can't sign in). Role, groups, seat and
 *   data stay. Reactivate to undo.
 * - **Lock**: the same block for a security reason, optionally until a time (then it lifts by
 *   itself). Unlock to undo.
 * - **Deactivate**: the account is switched off and frees its seat. Everything is kept; it can
 *   be reactivated.
 * - **Archive** (what Delete does): switched off, frees its place and moves to Archived users.
 *   Role, teams and all data are kept, with who archived it and when. Restore brings it back.
 * - **Delete permanently**: only from the archive, by a super admin, with the name typed to
 *   confirm. Personal details are erased; messages and audit records stay (shown as "Deleted
 *   user"). Can't be undone.
 */

export const ACCOUNT_HOLD_KINDS = ['suspended', 'locked'] as const;
export type AccountHoldKind = (typeof ACCOUNT_HOLD_KINDS)[number];

export interface AccountHold {
  kind: AccountHoldKind;
  reason: string;
  /** Who placed it. */
  by: 'sampconnect' | 'workspace';
  byName: string;
  at: string;
  /** Locks can lift by themselves; null = until someone lifts it. */
  until: string | null;
}

/** What the people screens show for an account. */
export type AccountState =
  'active' | 'invited' | 'suspended' | 'locked' | 'deactivated' | 'terminated' | 'archived';

export const ACCOUNT_STATE_INFO: Record<AccountState, { label: string; hint: string }> = {
  active: { label: 'Active', hint: 'Can sign in and use what they were given' },
  invited: { label: 'Invited', hint: 'Added, but hasn’t signed in yet' },
  suspended: { label: 'Suspended', hint: 'Signed out and can’t sign in; everything else is kept' },
  locked: { label: 'Locked', hint: 'Blocked for security; signed out until unlocked' },
  deactivated: { label: 'Inactive', hint: 'Switched off, place freed, everything kept' },
  terminated: { label: 'Terminated', hint: 'Access ended by SampConnect; records kept' },
  archived: { label: 'Archived', hint: 'Deleted from the list; everything kept, can be restored' },
};

const Reason = z.string().trim().max(300).default('');

export const AccountActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('suspend'), reason: Reason }),
  z.object({
    action: z.literal('lock'),
    reason: Reason,
    /** Minutes until it lifts by itself; null = until unlocked. */
    minutes: z.number().int().min(5).max(525_600).nullable().default(null),
  }),
  /** Lifts a suspension or lock, or brings back an inactive or archived account. */
  z.object({ action: z.literal('reactivate'), reason: Reason }),
  z.object({ action: z.literal('deactivate'), reason: Reason }),
  z.object({
    action: z.literal('archive'),
    reason: Reason,
    /** Console only, for the primary Super Admin: who takes over the role first. */
    replacementId: z.string().min(1).max(64).optional(),
  }),
  /** Ends every session on every device; nothing else changes. */
  z.object({ action: z.literal('sign_out'), reason: Reason }),
  z.object({
    action: z.literal('set_role'),
    assign: RoleAssignmentSchema,
    /** Console only: the organization can't change this role afterwards. */
    lock: z.boolean().optional(),
    reason: Reason,
  }),
  /** Console only: access ended for good and the place freed; records kept. */
  z.object({ action: z.literal('terminate'), reason: z.string().trim().min(3).max(300) }),
  /** Console only: they set two-step verification up again (lost phone and recovery codes). */
  z.object({ action: z.literal('reset_two_step'), reason: Reason }),
  z.object({
    action: z.literal('edit'),
    reason: Reason,
    department: z.string().trim().max(120).nullable().optional(),
    displayName: z.string().trim().min(1).max(120).transform(nameWithoutInternalRole).optional(),
    title: z.string().trim().max(120).nullable().optional().transform(titleWithoutInternalRole),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
  }),
]);
export type AccountAction = z.input<typeof AccountActionSchema>;

/** DELETE …/people/:userId — the person's name or email must be typed to confirm. */
export const DeleteAccountSchema = z.object({
  confirm: z.string().trim().min(1).max(254),
  reason: Reason,
});

/** POST /v1/platform/orgs/:tenantId/owner — the console names a new primary super admin (recovery). */
export const TransferOwnershipSchema = z.object({
  userId: z.string().min(1).max(64),
  reason: Reason,
  /** The organization can't move the primary role away again. */
  lock: z.boolean().default(true),
});

/** One account as both people screens list it. */
export interface ManagedAccount {
  userId: string;
  displayName: string;
  email: string;
  title: string | null;
  role: OrgStanding;
  /** The primary super admin: can't be demoted, deactivated, archived or deleted. */
  primary: boolean;
  /** An admin's powers (empty for the other roles). */
  powers: TenantPermission[];
  /** The teams an admin's powers over people are narrowed to; null = everyone. */
  manages: string[] | null;
  /** Teams this person is in. */
  groups: { id: string; name: string }[];
  department: string | null;
  createdAt: string;
  archived: { at: string; byName: string | null; reason: string | null } | null;
  state: AccountState;
  hold: AccountHold | null;
  devices: number;
  lastSeenAt: string | null;
  /** SampConnect fixed this: only the console can change it (docs/console-control.md). */
  console: { account: boolean; role: boolean; denied: TenantPermission[]; reason: string | null };
  /** Whether the person asking may act on this account (and why not). */
  manageable: boolean;
  blockedReason: string | null;
}

/** GET /v1/platform/orgs/:tenantId/accounts/:userId — what the console needs to delete anyone. */
export interface ConsoleAccountDetail {
  account: ManagedAccount;
  /** A personal account, which belongs to no organization. */
  personal: boolean;
  /** Only the Social side of this work account, which stays as it is. */
  socialSideOf: import('./platform-directory.js').SocialSideOf | null;
  /** Whether you may also delete it permanently, from the archive. */
  canErase: boolean;
  /** A legal hold covers this person: they can be archived but not erased. */
  onHold: boolean;
  /** Who can take over, when this is the primary Super Admin. Empty for everyone else. */
  replacements: Pick<ManagedAccount, 'userId' | 'displayName' | 'email' | 'role'>[];
}

/** GET /v1/admin/people — the organization's one user directory. */
export interface ManagedAccounts {
  accounts: ManagedAccount[];
  capacity: UserCapacity;
  /** What the person asking may do here (menus follow it; the server checks again). */
  can: { add: boolean; assignRoles: boolean; deleteForGood: boolean };
}

/** GET /v1/admin/people/:userId/activity, newest first. */
export interface PersonActivity {
  items: import('./admin.js').AuditEntry[];
}

export const DIRECTORY_VIEWS = [
  'all',
  'super_admin',
  'admin',
  'member',
  'invited',
  'active',
  'inactive',
  'archived',
] as const;
export type DirectoryView = (typeof DIRECTORY_VIEWS)[number];
export const DIRECTORY_VIEW_LABELS: Record<DirectoryView, string> = {
  all: 'All users',
  super_admin: 'Super Admins',
  admin: 'Admins',
  member: 'Members',
  invited: 'Pending invitations',
  active: 'Active',
  inactive: 'Inactive',
  archived: 'Archived',
};

/** Archived people only show under Archived; suspended and locked ones count as inactive here. */
export function inDirectoryView(a: ManagedAccount, view: DirectoryView): boolean {
  if (view === 'archived') return a.state === 'archived';
  if (a.state === 'archived') return false;
  switch (view) {
    case 'all':
      return true;
    case 'super_admin':
    case 'admin':
    case 'member':
      return a.role === view;
    case 'invited':
      return a.state === 'invited';
    case 'active':
      return a.state === 'active';
    case 'inactive':
      return ['deactivated', 'terminated', 'suspended', 'locked'].includes(a.state);
  }
}

export const DIRECTORY_SORTS = ['name', 'role', 'added', 'seen'] as const;
export type DirectorySort = (typeof DIRECTORY_SORTS)[number];
export const DIRECTORY_SORT_LABELS: Record<DirectorySort, string> = {
  name: 'Name',
  role: 'Role',
  added: 'Newest first',
  seen: 'Last seen',
};
const ROLE_ORDER: Record<OrgStanding, number> = { super_admin: 0, admin: 1, member: 2, guest: 3 };

/** One search, filter and sort for web and phone. */
export function directoryRows(
  accounts: ManagedAccount[],
  view: DirectoryView,
  q = '',
  sort: DirectorySort = 'name',
): ManagedAccount[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const byName = (a: ManagedAccount, b: ManagedAccount) =>
    a.displayName.localeCompare(b.displayName);
  return accounts
    .filter((a) => {
      if (!inDirectoryView(a, view)) return false;
      const text = [a.displayName, a.email, a.title, a.department, ...a.groups.map((g) => g.name)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => {
      if (sort === 'role')
        return (
          Number(b.primary) - Number(a.primary) ||
          ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
          byName(a, b)
        );
      if (sort === 'added') return b.createdAt.localeCompare(a.createdAt) || byName(a, b);
      if (sort === 'seen')
        return (b.lastSeenAt ?? '').localeCompare(a.lastSeenAt ?? '') || byName(a, b);
      return byName(a, b);
    });
}

/** The result of a console "add person": they choose a password from the emailed link. */
export interface CreatedAccount {
  account: ManagedAccount;
  invite: import('./email.js').InvitationResult;
}

export function accountState(u: {
  status: string;
  hold?: AccountHold | null;
  /** When it was archived (stored as `removedAt`). */
  removedAt?: string | Date | null;
  terminated?: unknown;
  /** Whether they have ever signed in; leave out when it doesn't matter. */
  signedIn?: boolean;
}): AccountState {
  if (u.status !== 'active')
    return u.removedAt ? 'archived' : u.terminated ? 'terminated' : 'deactivated';
  if (u.hold && (!u.hold.until || new Date(u.hold.until) > new Date())) return u.hold.kind;
  return u.signedIn === false ? 'invited' : 'active';
}
