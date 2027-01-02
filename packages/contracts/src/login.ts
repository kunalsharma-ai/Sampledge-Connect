import { closedBySwitch } from './system-notices.js';
import { z } from 'zod';
import type { ErrorCode } from './errors.js';

/**
 * Why a sign-in failed, in `error.details.reason` of the login answer (docs/auth.md).
 * Clients show {@link loginErrorMessage}; they never guess from the HTTP status alone, so a
 * network or server failure is never reported as a wrong password.
 */
export const LOGIN_FAILURE_REASONS = [
  'wrong_password',
  'account_not_found',
  'workspace_not_found',
  'account_deactivated',
  'account_suspended',
  'account_locked',
  'organization_suspended',
  'verification_required',
  'sso_required',
  /** The password matched accounts in several workspaces: `details.workspaces` lists them. */
  'choose_workspace',
  /** Platform safety (docs/safety.md). `details.caseNo` is for an appeal. */
  'safety_suspended',
  'account_banned',
  /** Suspended for every Samp app at once (docs/sampledge-account.md). */
  'sampledge_suspended',
] as const;
export type LoginFailureReason = (typeof LOGIN_FAILURE_REASONS)[number];

/** One workspace in a `choose_workspace` answer (only sent after the password matched). */
export const LoginWorkspaceChoiceSchema = z.object({
  slug: z.string(),
  name: z.string(),
  /** True for a personal SampConnect Network account. */
  personal: z.boolean(),
});
export type LoginWorkspaceChoice = z.infer<typeof LoginWorkspaceChoiceSchema>;

export interface LoginFailureDetails {
  reason: LoginFailureReason;
  workspaces?: LoginWorkspaceChoice[];
}

/** The `details.reason` of a failed sign-in, if the server sent one. */
export function loginFailureReason(details: unknown): LoginFailureReason | null {
  const r = (details as { reason?: unknown } | null | undefined)?.reason;
  return typeof r === 'string' && (LOGIN_FAILURE_REASONS as readonly string[]).includes(r)
    ? (r as LoginFailureReason)
    : null;
}

/**
 * Why a session is over for good on this device, in `error.details.reason` of a refused token refresh: the
 * Sampledge account was signed out everywhere (or got a new password), or suspended. A client then signs out
 * here and removes what it kept, instead of offering to renew the session (docs/sampledge-account.md).
 */
export const SESSION_ENDED_REASONS = ['sampledge_logout', 'sampledge_suspended'] as const;
export type SessionEndedReason = (typeof SESSION_ENDED_REASONS)[number];

export function sessionEndedReason(details: unknown): SessionEndedReason | null {
  const r = (details as { reason?: unknown } | null | undefined)?.reason;
  return SESSION_ENDED_REASONS.find((x) => x === r) ?? null;
}

/** The wording every client shows. One place, so web and mobile always say the same thing. */
export const LOGIN_MESSAGES = {
  wrong_password: 'The password you entered is incorrect.',
  account_not_found: 'No account was found with these details.',
  workspace_not_found: 'We couldn’t find that workspace. Check the name or leave it empty.',
  account_deactivated: 'This account has been deactivated. Contact your organization’s admin.',
  account_suspended: 'This account is suspended. Contact your organization’s admin.',
  account_locked: 'This account is locked for security. Contact your organization’s admin.',
  organization_suspended:
    'This organization’s access to SampConnect is suspended. Contact SampConnect support.',
  verification_required:
    'This account isn’t active yet. Open the activation link in your invitation email, or use “Forgot password” to get a new one.',
  sso_required: 'This workspace uses single sign-on. Use the sign-on button instead.',
  choose_workspace: 'Your account is in more than one workspace. Choose where to sign in.',
  safety_suspended: 'This account is suspended for breaking SampConnect’s rules. You can appeal.',
  account_banned:
    'This account has been permanently banned for breaking SampConnect’s rules. You can appeal to SampConnect.',
  sampledge_suspended: 'Your Sampledge account is suspended. Contact Sampledge support.',
  network: 'Unable to connect. Please check your internet connection.',
  timeout: 'SampConnect is taking too long to answer. Please try again.',
  server: 'Something went wrong. Please try again.',
  rate_limited: 'Too many sign-in attempts. Wait a moment and try again.',
  session_renewal: 'Your session needs to be renewed. Please sign in again.',
} as const;

/**
 * What to tell the person after a failed sign-in. `status` 0 means the request never got an
 * answer (offline, DNS, TLS); `timeout` that it was cut off waiting.
 */
export function loginErrorMessage(e: {
  status?: number;
  code?: ErrorCode | string | null;
  message?: string | null;
  details?: unknown;
  timeout?: boolean;
}): string {
  if (e.timeout) return LOGIN_MESSAGES.timeout;
  // Switched off in the Master Console: its words say what is going on.
  const off = (e.details as { reason?: unknown } | null | undefined)?.reason === 'switched_off';
  if (e.message && (off || closedBySwitch(e.details))) return e.message;
  if (e.status === 0 || e.code === 'NETWORK') return LOGIN_MESSAGES.network;
  const reason = loginFailureReason(e.details);
  if (reason) return LOGIN_MESSAGES[reason];
  switch (e.code) {
    case 'RATE_LIMITED':
      return LOGIN_MESSAGES.rate_limited;
    case 'VALIDATION_FAILED':
      // Our own wording ("Choose a password different…") is worth showing as is.
      return e.message && e.message !== 'Request validation failed'
        ? e.message
        : 'Check the details you entered and try again.';
    case 'FORBIDDEN':
      return e.message || LOGIN_MESSAGES.server;
    case 'UNAUTHENTICATED':
    case 'SESSION_EXPIRED':
      // An older server without reasons: its message is the best we have.
      return e.message || LOGIN_MESSAGES.wrong_password;
    default:
      return LOGIN_MESSAGES.server;
  }
}

/** How many days of not using SampConnect before a device must sign in again. */
export const SESSION_IDLE_DAYS = [30, 90, 180, 365] as const;
/** Fixed limit on a device session however much it is used (null: none). */
export const SESSION_MAX_AGE_DAYS = [30, 90, 180, 365] as const;

/**
 * Organization sign-in session policy (Administration › Devices). Stored in the database, never
 * in env. Sessions renew silently while used; nothing here makes a token permanent: access
 * tokens still last minutes and refresh tokens rotate on every use.
 */
export const SessionPolicySchema = z.object({
  idleDays: z
    .number()
    .int()
    .refine((n) => (SESSION_IDLE_DAYS as readonly number[]).includes(n), 'Unsupported value'),
  maxAgeDays: z
    .number()
    .int()
    .refine((n) => (SESSION_MAX_AGE_DAYS as readonly number[]).includes(n), 'Unsupported value')
    .nullable(),
  /**
   * Everyone who signs in with a password must have two-step verification on (off unless the
   * owner turns it on). Left out by an older app: keeps what is saved.
   */
  requireTwoStep: z.boolean().optional(),
});
export type SessionPolicy = z.infer<typeof SessionPolicySchema> & {
  /** When the two-step rule starts to apply (ISO), so nobody is locked out the moment it is on. */
  twoStepDueAt?: string | null;
};

/** Days people get to set up two-step verification after the rule is turned on. */
export const TWO_STEP_GRACE_DAYS = 7;

/** Default: stay signed in while you use SampConnect at least once a year, no fixed limit. */
export const DEFAULT_SESSION_POLICY: SessionPolicy = { idleDays: 365, maxAgeDays: null };

/**
 * Your own sign-in history (Settings › Security, docs/sign-in.md): what happened to your
 * account's sign-in, from the audit trail. Only ever your own.
 */
export const SIGN_IN_EVENT_KINDS = [
  'signed_in',
  'failed',
  'code_failed',
  'signed_out',
  'device_signed_out',
  'others_signed_out',
  'password_changed',
  'password_reset',
  'two_step_on',
  'two_step_off',
  'method_connected',
  'method_disconnected',
] as const;
export const SignInEventSchema = z.object({
  id: z.string(),
  kind: z.enum(SIGN_IN_EVENT_KINDS),
  at: z.string().datetime(),
  /** How, or with what: "Password", "Google", "Single sign-on"; null when it says nothing. */
  via: z.string().nullable(),
  /** "Chrome on Windows"; null when unknown. */
  device: z.string().nullable(),
  ip: z.string().nullable(),
  /** The first sign-in from that device. */
  newDevice: z.boolean(),
  /** The session making this request. */
  current: z.boolean(),
});
export type SignInEvent = z.infer<typeof SignInEventSchema>;
export const SignInHistorySchema = z.object({ items: z.array(SignInEventSchema) });
export type SignInHistory = z.infer<typeof SignInHistorySchema>;
/** How far back the history goes, and how many entries it shows at most. */
export const SIGN_IN_HISTORY_DAYS = 90;
export const SIGN_IN_HISTORY_MAX = 50;

/** Plain words for each entry, the same on web and phone. */
export const SIGN_IN_EVENT_LABELS: Record<SignInEvent['kind'], string> = {
  signed_in: 'Signed in',
  failed: 'Sign-in failed',
  code_failed: 'Wrong two-step code',
  signed_out: 'Signed out',
  device_signed_out: 'Signed a device out',
  others_signed_out: 'Signed out all other devices',
  password_changed: 'Password changed',
  password_reset: 'Password reset',
  two_step_on: 'Two-step verification turned on',
  two_step_off: 'Two-step verification turned off',
  method_connected: 'Sign-in method connected',
  method_disconnected: 'Sign-in method disconnected',
};
