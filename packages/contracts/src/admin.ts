import { z } from 'zod';
import type { TenantRole } from './permissions.js';
import type { OrgStanding } from './workspace-admins.js';

/** GET /v1/admin/overview: the Administration home for owners and admins. */
export interface AdminOverview {
  organization: { name: string; slug: string; createdAt: string };
  members: {
    total: number;
    active: number;
    deactivated: number;
    /** How it is stored; older apps read it. Use `roles`. */
    byRole: Record<TenantRole, number>;
    /** Active people by role (docs/hierarchy.md). */
    roles: Record<OrgStanding, number>;
    /** Active people with two-step verification on. */
    twoStepOn: number;
  };
  devices: { active: number; seenLast7Days: number };
  activity: { messagesLast7Days: number; conversations: number };
  storageBytes: number;
  plan: { name: string | null; status: string };
  signIn: { ssoEnabled: boolean; passwordLogin: boolean };
  integrations: { connected: number; failing: number };
  /** Recent failed sign-ins and other security events. */
  security: AuditEntry[];
}

export interface AuditEntry {
  id: string;
  at: string;
  action: string;
  /** Plain-language label for known actions. */
  label: string;
  category: AuditCategory;
  actor: { userId: string; name: string } | null;
  target: { type: string; id: string; name?: string } | null;
  ip: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
}

export const AUDIT_CATEGORIES = [
  'sign-in',
  'members',
  'security',
  'conversations',
  'integrations',
  'billing',
  'organization',
  'other',
] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

export const AuditQuerySchema = z.object({
  category: z.enum(AUDIT_CATEGORIES).optional(),
  actorId: z.string().max(64).optional(),
  /** "true": only deletions, removals, purges and restores (Administration → Deleted items). */
  deletions: z.enum(['true', 'false']).optional(),
  /** Free text over action names and metadata values. */
  q: z.string().trim().max(100).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  /** Cursor from the previous page. */
  before: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type AuditQuery = z.input<typeof AuditQuerySchema>;

/** Audit actions that delete, remove, purge, erase or restore something (docs/delete-controls.md). */
export const DELETION_ACTION_PATTERN = '(delet|purg|eras|remov|restor|retention)';
export const isDeletionAction = (action: string) =>
  new RegExp(DELETION_ACTION_PATTERN).test(action);

export interface AuditPage {
  items: AuditEntry[];
  nextCursor: string | null;
}

/** Category of an audit action, from its prefix. */
export function auditCategory(action: string): AuditCategory {
  const p = action.split('.')[0];
  if (
    action.startsWith('auth.mfa') ||
    action.startsWith('auth.password') ||
    action.startsWith('device')
  )
    return 'security';
  switch (p) {
    case 'auth':
      return 'sign-in';
    case 'member':
      return 'members';
    case 'conversation':
    case 'message':
    case 'poll':
    case 'call':
      return 'conversations';
    case 'integration':
    case 'module':
    case 'webhook':
      return 'integrations';
    case 'billing':
      return 'billing';
    case 'tenant':
    case 'recording':
    case 'recordings':
    case 'ai':
      return 'organization';
    default:
      return 'other';
  }
}

/** Action prefixes per category, for filtering in the database. */
export const AUDIT_CATEGORY_PREFIXES: Record<Exclude<AuditCategory, 'other'>, RegExp> = {
  'sign-in': /^auth\.(?!mfa|password)/,
  members: /^member\./,
  security: /^(auth\.mfa|auth\.password|device)/,
  conversations: /^(conversation|message|poll|call)\./,
  integrations: /^(integration|module|webhook)/,
  billing: /^billing\./,
  organization: /^(tenant|recordings?|ai)\./,
};

const LABELS: Record<string, string> = {
  'contacts.removed': 'Removed people from their Contacts',
  'contacts.restored': 'Put people back in their Contacts',
  'conversation.deleted_for_everyone': 'Deleted a group or channel for everyone',
  'conversation.direct_chat_deleted': 'Deleted a one-to-one chat for both people',
  'member.chats_deleted': 'Deleted a person’s chats (account kept)',
  'conversation.restored': 'Restored a deleted chat, group or channel',
  'conversation.purged': 'Permanently deleted a chat, group or channel',
  'conversation.chats_deleted_for_me': 'Deleted chats for themselves',
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in',
  'auth.logout': 'Signed out',
  'auth.session_policy_updated': 'Changed how long devices stay signed in',
  'auth.sso_failed': 'Single sign-on failed',
  'auth.mfa_enabled': 'Turned on two-step verification',
  'auth.mfa_disabled': 'Turned off two-step verification',
  'auth.mfa_challenge': 'Asked for a two-step code',
  'auth.mfa_failed': 'Wrong two-step code',
  'auth.mfa_recovery_code_used': 'Used a recovery code',
  'auth.mfa_recovery_codes_regenerated': 'Made new recovery codes',
  'auth.mfa_reset_by_admin': 'Reset someone’s two-step verification',
  'auth.password_changed': 'Changed their password',
  'auth.password_reset_by_admin': 'Reset someone’s password',
  'auth.password_reset_forced': 'SampConnect required a new password',
  'auth.password_change_required': 'Asked to set a new password',
  'auth.password_reset_requested': 'Asked for a password reset email',
  'auth.password_reset_by_email': 'Reset their password from an email link',
  'auth.password_change_failed': 'Wrong current password when changing it',
  'tenant.permissions_changed_by_platform': 'Permissions changed by SampConnect',
  'tenant.created': 'Created the organization',
  'tenant.branding_updated': 'Changed branding',
  'tenant.chat_themes_updated': 'Changed chat theme rules',
  'tenant.zone_themes_updated': 'Changed Theme Studio rules',
  'tenant.zone_theme_saved': 'Saved an organization theme',
  'tenant.zone_theme_deleted': 'Deleted an organization theme',
  'tenant.icon_rules_updated': 'Changed icon rules',
  'tenant.icon_defaults_updated': 'Changed the workspace icons',
  'tenant.message_editing_updated': 'Changed message editing rules',
  'message.edited': 'Edited a message',
  'tenant.greetings_updated': 'Changed greeting card rules',
  'member.invited': 'Added a member',
  'member.updated': 'Changed a member',
  'member.set_role': 'Changed someone’s role',
  'member.suspend': 'Suspended an account',
  'member.lock': 'Locked an account',
  'member.reactivate': 'Reactivated an account',
  'member.deactivate': 'Deactivated an account',
  'member.archive': 'Archived an account',
  'member.restore': 'Restored an account from the archive',
  'member.remove': 'Removed someone from the workspace',
  'member.sign_out': 'Signed someone out everywhere',
  'member.edit': 'Edited an account',
  'member.deleted_permanently': 'Permanently deleted an account',
  'roles.permissions_changed': 'Changed what admins and members may do',
  'hierarchy.migrated': 'Moved to the four-role hierarchy',
  'tenant.archived': 'SampConnect archived this organization',
  'tenant.restored': 'SampConnect restored this organization',
  'member.created_by_sso': 'Joined through single sign-on',
  'device.revoked': 'Signed a device out',
  'billing.plan_changed': 'Changed the plan',
  'billing.checkout_started': 'Started checkout',
  'billing.subscription_updated': 'Subscription updated',
  'billing.invoice_paid': 'Invoice paid',
  'billing.invoice_open': 'Invoice issued',
  'billing.plan_assigned_by_operator': 'Plan assigned by the provider',
  'tenant.suspended': 'Organization suspended by SampConnect',
  'tenant.terminated': 'Organization terminated by SampConnect',
  'tenant.reinstated': 'Organization reinstated by SampConnect',
  'tenant.locked_down': 'Emergency lockdown by SampConnect',
  'tenant.details_changed_by_platform': 'Company details changed by SampConnect',
  'tenant.settings_reset_by_platform': 'Settings reset by SampConnect',
  'tenant.rules_changed_by_platform': 'Permissions restricted by SampConnect',
  'tenant.sessions_ended_by_platform': 'Everyone signed out by SampConnect',
  'tenant.session_ended_by_platform': 'A session ended by SampConnect',
  'tenant.sign_in_changed_by_platform': 'Sign-in rules changed by SampConnect',
  'tenant.subscription_changed_by_platform': 'Subscription changed by SampConnect',
  'tenant.preview_started': 'SampConnect opened a read-only preview',
  'tenant.preview_viewed': 'SampConnect looked at a part of the app in a preview',
  'tenant.preview_ended': 'SampConnect closed a preview',
  'tenant.structure_changed_by_platform': 'Teams or chats changed by SampConnect',
  'member.terminate': 'Terminated someone’s access',
  'member.reset_two_step': 'Reset someone’s two-step verification',
  'member.rules_changed': 'Changed what one person may do',
  'plan.reminder_sent': 'Plan end reminder sent',
  'plan.expired': 'Plan ended (grace period)',
  'plan.locked': 'Locked because the plan ended',
  'plan.renewed': 'Plan renewed, everything unlocked',
  'plan.extended': 'Plan end date extended by SampConnect',
  'plan.unlocked': 'Unlocked for a time by SampConnect',
  'plan.rules_changed': 'Plan expiry rules changed by SampConnect',
  'plan.message_sent': 'Message about the plan from SampConnect',
  'tenant.reactivated': 'Organization reactivated by SampConnect',
  'tenant.renamed_by_platform': 'Organization renamed by SampConnect',
  'tenant.deletion_scheduled': 'Organization scheduled for deletion by SampConnect',
  'tenant.deletion_cancelled': 'Organization deletion cancelled by SampConnect',
  'tenant.support_viewed': 'SampConnect support opened the support view',
  'tenant.support_person_viewed':
    'SampConnect support opened a member’s sign-in and activity details',
  'billing.plan_created': 'Created a plan',
  'billing.plan_updated': 'Edited a plan',
  'integration.updated': 'Changed an integration',
  'integration.tested': 'Tested an integration',
  'integration.reset': 'Removed integration settings',
  'audit.exported': 'Exported the audit log',
  'device.revoked_all': 'Signed all devices out',
  'recording.delete': 'Deleted a recording',
  'recordings.export': 'Exported recordings',
  'recordings.settings.update': 'Changed recording settings',
  'calls.backgrounds.update': 'Changed call background settings',
  'conversation.created': 'Created a conversation',
  'conversation.posting_policy': 'Changed who can post',
  'conversation.renamed': 'Renamed a conversation or changed its description',
  'approval.edited': 'Edited an approval request',
  'approval.delegated': 'Handed an approval decision to someone else',
  'approval.resubmitted': 'Resubmitted an approval request',
  'board.member_set': 'Added someone to a board or changed their role',
  'board.member_removed': 'Removed someone from a board',
  'project.edited': 'Edited a project',
  'poll.edited': 'Edited a poll',
  'integration.key_issued': 'Issued a module key',
  'integration.key_revoked': 'Revoked a module key',
  'webhook.created': 'Added a webhook',
  'webhook.deleted': 'Removed a webhook',
  'member.invitation_sent': 'Invited someone to activate their account',
  'member.invitation_resent': 'Sent an invitation again',
  'member.invitation_revoked': 'Cancelled an invitation',
  'member.account_activated': 'Activated their account',
  'admin.promoted': 'Made someone an admin',
  'admin.access_changed': 'Changed an admin’s powers',
  'admin.demoted': 'Took someone’s admin role away',
  'admin.primary_transferred': 'Handed over the primary Super Admin role',
  'integration.access_changed': 'Changed who can use an integration',
  'integration.personal_connected': 'Connected their own account to an integration',
  'integration.personal_disconnected': 'Disconnected their own account from an integration',
  'integration.access_revoked': 'Integration access ended',
  'integration.key_created': 'Created an integration connection key',
  'group.created': 'Created a group',
  'group.updated': 'Changed a group',
  'group.restored': 'Restored a team',
  'group.deleted': 'Deleted a group',
  'tenant.limits_changed_by_platform': 'Workspace limits changed by SampConnect',
  'tenant.storage_changed_by_platform': 'Workspace storage capacity changed by SampConnect',
  'storage.policy_changed': 'Changed storage shares or file retention',
  'storage.member_changed': 'Changed a member’s storage share',
  'storage.files_deleted': 'Deleted files to free up storage',
  'files.deleted': 'Deleted files from Vault or a chat',
  'files.rules_updated': 'Changed the file sharing rules',
  'files.blocked': 'A shared file was refused by the security checks',
  'storage.retention_deleted': 'Retention deleted old files',
  'storage.exported': 'Downloaded files or a chat export',
  'analytics.workspace_viewed': 'Looked at organization-wide analytics',
  'analytics.group_report_viewed': 'Opened a group’s analytics report',
  'analytics.report_exported': 'Downloaded an analytics report',
  'analytics.rules_changed': 'Changed the analytics rules',
};

export function auditLabel(action: string): string {
  if (LABELS[action]) return LABELS[action]!;
  const words = action.split('.').slice(1).join(' ').replace(/_/g, ' ');
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : action;
}
