import type { InvitationResult, OwnerInvite } from '@sampledge/contracts';

/** What the console shows after inviting a Super Admin or a colleague. */
export const ownerInvite = (r: InvitationResult): OwnerInvite => ({
  link: r.link,
  expiresAt: r.expiresAt,
  emailed: r.emailed,
  failureReason: r.invitation.delivery?.failureReason ?? null,
});
