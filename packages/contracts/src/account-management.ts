import { z } from 'zod';

/**
 * Account management from the console and the Super Workspace (docs/account-management.md).
 *
 * The difference between the actions, as shown to people:
 * - **Suspend**: access paused (signed out everywhere, can't sign in). Role, groups, seat and
 *   data stay. Reactivate to undo.
 * - **Lock**: the same block for a security reason, optionally until a time (then it lifts by
 *   itself). Unlock to undo.
 * - **Deactivate**: the account is switched off and frees its seat. Everything is kept; it can
 *   be reactivated.
 * - **Remove from workspace**: deactivated, and also loses admin access, groups, feature rules
 *   and personal integrations. History stays; it can be reactivated as a plain member.
 * - **Delete permanently**: personal details are erased and the person leaves the workspace for
 *   good. Messages and audit records stay (shown as "Deleted user"). Can't be undone.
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
export type AccountState = 'active' | 'suspended' | 'locked' | 'deactivated' | 'removed';

export const ACCOUNT_STATE_INFO: Record<AccountState, { label: string; hint: string }> = {
  active: { label: 'Active', hint: 'Can sign in and use what they were given' },
  suspended: { label: 'Suspended', hint: 'Signed out and can’t sign in; everything else is kept' },
  locked: { label: 'Locked', hint: 'Blocked for security; signed out until unlocked' },
  deactivated: { label: 'Deactivated', hint: 'Switched off, seat freed, everything kept' },
  removed: { label: 'Removed', hint: 'Left the workspace; history kept, can be brought back' },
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
  /** Lifts a suspension or lock, or reactivates a deactivated or removed account. */
  z.object({ action: z.literal('reactivate') }),
  z.object({ action: z.literal('deactivate'), reason: Reason }),
  z.object({ action: z.literal('remove'), reason: Reason }),
  /** Ends every session on every device; nothing else changes. */
  z.object({ action: z.literal('sign_out') }),
  z.object({ action: z.literal('set_role'), role: z.enum(['admin', 'member', 'guest']) }),
  z.object({
    action: z.literal('edit'),
    displayName: z.string().trim().min(1).max(120).optional(),
    title: z.string().trim().max(120).nullable().optional(),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
  }),
]);
export type AccountAction = z.input<typeof AccountActionSchema>;

/** DELETE …/people/:userId — the person's name or email must be typed to confirm. */
export const DeleteAccountSchema = z.object({
  confirm: z.string().trim().min(1).max(254),
  reason: Reason,
});

/** POST /v1/platform/orgs/:tenantId/people — the console adds someone to a workspace. */
export const ConsoleCreateMemberSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  role: z.enum(['admin', 'member', 'guest']),
});

/** POST /v1/platform/orgs/:tenantId/owner — the console hands the workspace to someone else. */
export const TransferOwnershipSchema = z.object({
  userId: z.string().min(1).max(64),
  reason: Reason,
});

/** One account as both people screens list it. */
export interface ManagedAccount {
  userId: string;
  displayName: string;
  email: string;
  title: string | null;
  role: 'owner' | 'admin' | 'member' | 'guest';
  superAdmin: 'full' | 'custom' | null;
  state: AccountState;
  hold: AccountHold | null;
  devices: number;
  lastSeenAt: string | null;
  /** Whether the person asking may act on this account (and why not). */
  manageable: boolean;
  blockedReason: string | null;
}

export interface ManagedAccounts {
  accounts: ManagedAccount[];
}

/** The result of a console "add person": they choose a password from the emailed link. */
export interface CreatedAccount {
  account: ManagedAccount;
  invite: import('./email.js').InvitationResult;
}

export function accountState(u: {
  status: string;
  hold?: AccountHold | null;
  removedAt?: string | Date | null;
}): AccountState {
  if (u.status !== 'active') return u.removedAt ? 'removed' : 'deactivated';
  if (u.hold && (!u.hold.until || new Date(u.hold.until) > new Date())) return u.hold.kind;
  return 'active';
}
