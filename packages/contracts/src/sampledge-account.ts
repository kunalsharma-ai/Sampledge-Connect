import { z } from 'zod';
import { DeviceInfoSchema, type MfaChallenge, type Session } from './auth.js';
import { InvitationPreviewSchema } from './email.js';
import type { LoginWorkspaceChoice } from './login.js';

/** One Sampledge account for every Samp app (docs/sampledge-account.md). */

/** The `provider` of a linked Sampledge account, next to google, linkedin and the rest. */
export const SAMPLEDGE_PROVIDER = 'sampledge';
export const SAMPLEDGE_ACCOUNT = 'Sampledge account';

const Ticket = z.string().min(20).max(200);

/** What happened after the identity server sent the person back. */
export type SampledgeOutcome =
  /** `linked`: this account was connected just now, so the person is told. */
  | { kind: 'session'; session: Session; linked: boolean }
  /** The account has two-step verification: finish with POST /v1/auth/mfa/verify. */
  | { kind: 'mfa'; challenge: MfaChallenge; linked: boolean }
  /** Accounts in several workspaces: the person picks one. */
  | { kind: 'choose'; ticket: string; workspaces: LoginWorkspaceChoice[] }
  /** The account never confirmed this email: its password, or its reset link, is asked for once. */
  | {
      kind: 'confirm';
      ticket: string;
      workspace: LoginWorkspaceChoice;
      email: string;
      /** False while nobody has chosen a password yet: then only the email link helps. */
      hasPassword: boolean;
    }
  | { kind: 'no_access'; ticket: string; email: string | null; registerUrl: string | null };

export const SampledgeChooseSchema = z.object({
  ticket: Ticket,
  slug: z.string().min(1).max(63),
  device: DeviceInfoSchema,
});
export const SampledgeConfirmSchema = SampledgeChooseSchema.extend({
  password: z.string().min(1).max(256),
});
export const SampledgeClaimSchema = z.object({
  ticket: Ticket,
  /** Back from Settings → Connect: only a ticket this same account asked for counts. */
  fromSettings: z.boolean().default(false),
});
/** From the invitation page: the emailed link proves the address. */
export const SampledgeInvitationSchema = InvitationPreviewSchema.extend({
  device: DeviceInfoSchema,
  /** S256 of a secret that stays in the browser. */
  codeChallenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
