import { z } from 'zod';
import type { IntegrationTestResult, IntegrationView } from './integration-settings.js';

/**
 * Outgoing email: the Console Admin's Email (SMTP) section, the delivery log and account
 * invitations (docs/email.md).
 */

// ─── delivery log ───────────────────────────────────────────────────────────

/**
 * - pending: being sent right now for the first time.
 * - queued: the last try failed for a temporary reason; it is tried again by itself.
 * - sent: the mail server accepted it. That is not proof it reached the inbox.
 * - failed: given up, or refused for good. It can be retried by hand while `retryable`.
 * - bounced: reserved for bounce reports; plain SMTP doesn't give them, so nothing sets it yet.
 */
export const EMAIL_STATUSES = ['pending', 'queued', 'sent', 'failed', 'bounced'] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

export const EMAIL_STATUS_INFO: Record<EmailStatus, { label: string; hint: string }> = {
  pending: { label: 'Pending', hint: 'Being sent now' },
  queued: { label: 'Queued', hint: 'Will be tried again by itself' },
  sent: {
    label: 'Sent',
    hint: 'The mail server accepted it. Delivery to the inbox isn’t confirmed',
  },
  failed: { label: 'Failed', hint: 'Not sent' },
  bounced: { label: 'Bounced', hint: 'Returned by the recipient’s mail server' },
};

export const EMAIL_CATEGORIES = [
  'invite_super_admin_primary',
  'invite_super_admin',
  'invite_admin',
  'invite_member',
  'invite_guest',
  'invite_console_admin',
  'invite_resent',
  'invite_expired',
  'account_activation',
  'account_activated',
  'account_suspended',
  'account_reactivated',
  'account_safety_warning',
  'account_safety_suspended',
  'account_safety_banned',
  'account_safety_restored',
  'account_safety_appeal',
  'safety_alert',
  'email_verification',
  'password_setup',
  'password_reset',
  'sign_in_code',
  'sign_in_alert',
  'meeting',
  'network_invite',
  'client_app',
  'health_alert',
  'plan',
  'voice',
  'greeting_card',
  'test',
  'other',
] as const;
export type EmailCategory = (typeof EMAIL_CATEGORIES)[number];

export const EMAIL_CATEGORY_LABELS: Record<EmailCategory, string> = {
  invite_super_admin_primary: 'New Super Admin invitation',
  invite_super_admin: 'Additional Super Admin invitation',
  invite_admin: 'Admin invitation',
  invite_member: 'Member invitation',
  invite_guest: 'Guest invitation',
  invite_console_admin: 'Console team invitation',
  invite_resent: 'Invitation resent',
  invite_expired: 'Invitation expired',
  account_activation: 'Account activation reminder',
  account_activated: 'Account activated',
  account_suspended: 'Account suspended',
  account_reactivated: 'Account reactivated',
  account_safety_warning: 'Safety warning',
  account_safety_suspended: 'Safety suspension',
  account_safety_banned: 'Safety: permanent restriction',
  account_safety_restored: 'Safety: account restored',
  account_safety_appeal: 'Safety appeal update',
  safety_alert: 'Security alert for the Console',
  email_verification: 'Email verification',
  password_setup: 'Password setup',
  password_reset: 'Password reset',
  sign_in_code: 'Sign-in code',
  sign_in_alert: 'New device alert',
  meeting: 'Meeting email',
  network_invite: 'Invite to connect',
  client_app: 'App connection for a client',
  health_alert: 'Health alert',
  plan: 'Plan ending or renewed',
  voice: 'Your Voice update',
  greeting_card: 'Greeting card',
  test: 'Test email',
  other: 'Other',
};

export interface EmailDelivery {
  id: string;
  to: string;
  from: string | null;
  subject: string;
  category: EmailCategory;
  organization: { id: string; name: string } | null;
  userId: string | null;
  status: EmailStatus;
  createdAt: string;
  lastAttemptAt: string | null;
  sentAt: string | null;
  nextAttemptAt: string | null;
  /** Tries after the first one. */
  retryCount: number;
  /** What the mail server answered, e.g. "250 2.0.0 OK". Never credentials. */
  smtpResponse: string | null;
  failureReason: string | null;
  /** Retry works: the message is still kept (encrypted) and still useful. */
  retryable: boolean;
}

export const EmailLogQuerySchema = z.object({
  status: z.enum(['all', ...EMAIL_STATUSES]).default('all'),
  category: z.enum(EMAIL_CATEGORIES).optional(),
  q: z.string().trim().max(120).optional(),
  before: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type EmailLogQuery = z.input<typeof EmailLogQuerySchema>;

export interface EmailLogPage {
  items: EmailDelivery[];
  nextCursor: string | null;
}

// ─── Console Admin → Email (SMTP) ───────────────────────────────────────────

/**
 * - verified: the server accepted the sign-in, but no email has gone out with these settings.
 * - connected: the sign-in works and an email was really accepted with these settings.
 */
export const EMAIL_CONNECTION_STATES = [
  'not_set_up',
  'off',
  'not_verified',
  'verified',
  'connected',
  'failing',
] as const;
export type EmailConnectionState = (typeof EMAIL_CONNECTION_STATES)[number];

export interface EmailOverview {
  /** The platform-wide SMTP settings; the password itself is never returned. */
  smtp: IntegrationView;
  connection: { state: EmailConnectionState; message: string; checkedAt: string | null };
  /** The saved password can't be read any more (the server's encryption key changed). */
  passwordUnreadable: boolean;
  options: EmailOptions;
  /** Where links in emails point (PUBLIC_WEB_URL); `localLinks` = other people can't open them. */
  linkBase: string;
  localLinks: boolean;
  counts: { sent24h: number; queued: number; failed: number };
  canManage: boolean;
}

export const INVITE_DAYS_DEFAULT = 7;
export const EmailOptionsSchema = z.object({
  /** How long an invitation link works. */
  inviteDays: z.number().int().min(1).max(30).default(INVITE_DAYS_DEFAULT),
  /** Shown in emails as who to ask for help, when the organization has none of its own. */
  supportEmail: z
    .union([z.literal(''), z.string().trim().toLowerCase().email().max(254)])
    .nullish()
    .transform((v) => v || null),
});
export type EmailOptions = z.infer<typeof EmailOptionsSchema>;

/** PUT /v1/platform/email. Saving also checks the connection; see `EmailOverview.connection`. */
export const SaveEmailSettingsSchema = z.object({
  enabled: z.boolean(),
  values: z.record(z.string(), z.union([z.string().max(8192), z.number(), z.boolean(), z.null()])),
  options: EmailOptionsSchema.optional(),
});

/** POST /v1/platform/email/check. `connection` stops before signing in to the mail server. */
export const CheckEmailSchema = z.object({
  what: z.enum(['connection', 'authentication']),
  values: SaveEmailSettingsSchema.shape.values.optional(),
});
export type EmailCheckResult = IntegrationTestResult;

export const SendTestEmailSchema = z.object({
  to: z.string().trim().toLowerCase().email().max(254),
});

// ─── templates ──────────────────────────────────────────────────────────────

export const EMAIL_TEMPLATE_GROUPS = {
  invitations: 'Invitations',
  account: 'Accounts',
  security: 'Passwords and security',
  meetings: 'Meetings and bookings',
  people: 'Connections and campaigns',
  platform: 'Platform',
} as const;
export type EmailTemplateGroup = keyof typeof EMAIL_TEMPLATE_GROUPS;

/** One kind of email, as Console → Email (SMTP) → Templates lists it. */
export interface EmailTemplateInfo {
  id: string;
  group: EmailTemplateGroup;
  label: string;
  /** When it is sent, e.g. "Someone chooses Forgot password". */
  when: string;
}

/** GET /v1/platform/email/templates/:id: filled with sample names; its links open nothing. */
export interface EmailTemplatePreview extends EmailTemplateInfo {
  subject: string;
  /** A whole page with its pictures inside. Show it only in a sandboxed frame. */
  html: string;
  text: string;
}

/** The example organization's colour, to see the emails in a client's look. */
export const EmailTemplateQuerySchema = z.object({
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});
/** POST /v1/platform/email/templates/:id/test */
export const SendTemplateTestSchema = SendTestEmailSchema.extend(EmailTemplateQuerySchema.shape);

// ─── invitations ────────────────────────────────────────────────────────────

export const INVITATION_KINDS = [
  'super_admin_primary',
  'super_admin',
  'admin',
  'member',
  'guest',
  'console_admin',
] as const;
export type InvitationKind = (typeof INVITATION_KINDS)[number];

/** The role as invitation emails and pages name it. */
export const INVITATION_ROLE_LABELS: Record<InvitationKind, string> = {
  super_admin_primary: 'Super Admin',
  super_admin: 'Super Admin',
  admin: 'Admin',
  member: 'Member',
  guest: 'Guest',
  console_admin: 'Console Admin',
};

export const INVITATION_STATUSES = ['pending', 'accepted', 'expired', 'revoked'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/** Seconds before the same invitation can be sent again (stops double clicks). */
export const INVITATION_RESEND_SECONDS = 60;

export interface AccountInvitation {
  id: string;
  userId: string;
  name: string;
  email: string;
  roleLabel: string;
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
  lastSentAt: string | null;
  invitedByName: string;
  /** The latest invitation email; null when none was asked for. */
  delivery: { status: EmailStatus; failureReason: string | null } | null;
}

/** What creating an account, or sending its invitation again, answers. */
export interface InvitationResult {
  invitation: AccountInvitation;
  /** The mail server accepted the email. */
  emailed: boolean;
  /**
   * The activation link, only when the email could not be sent, so an administrator can pass it
   * on. Null when it was emailed: then only the invited person has it.
   */
  link: string | null;
  expiresAt: string;
}

const InvitationToken = z.object({ token: z.string().min(32).max(128) });
/** POST /v1/auth/invitation: what the activation page shows. */
export const InvitationPreviewSchema = InvitationToken;
/** POST /v1/auth/invitation/accept */
export const AcceptInvitationSchema = InvitationToken.extend({
  newPassword: z.string().min(12, 'Use at least 12 characters').max(256),
});

export interface InvitationPreview {
  status: InvitationStatus;
  name: string;
  email: string;
  roleLabel: string;
  organizationName: string;
  appName: string;
  invitedByName: string;
  expiresAt: string;
  supportEmail: string | null;
  /** Can be accepted with a Sampledge account instead of a password. */
  sampledge: boolean;
}
