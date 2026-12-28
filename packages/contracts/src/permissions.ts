import { z } from 'zod';

/**
 * Permission model (see docs/permission-model.md).
 *
 * Two layers are evaluated for every action:
 *  1. Tenant role: what the user may do inside their organization.
 *  2. Conversation role: what the user may do inside one conversation.
 * Tenant isolation is not a permission: it is enforced before any check runs,
 * by deriving tenantId from the authenticated session, never from input.
 */

export const TENANT_ROLES = ['owner', 'admin', 'member', 'guest'] as const;
export const TenantRoleSchema = z.enum(TENANT_ROLES);
export type TenantRole = z.infer<typeof TenantRoleSchema>;

export const CONVERSATION_ROLES = ['owner', 'moderator', 'member'] as const;
export const ConversationRoleSchema = z.enum(CONVERSATION_ROLES);
export type ConversationRole = z.infer<typeof ConversationRoleSchema>;

export const TENANT_PERMISSIONS = [
  'tenant.manage', // branding, plan, retention, delete tenant
  'members.invite',
  'members.manage', // change roles, deactivate users
  'devices.revoke.any',
  'audit.read',
  'integrations.manage',
  'recordings.manage', // retention settings, delete any recording, bulk export
  'inbox.access', // work client conversations in the Client Inbox
  'inbox.supervise', // all inbox teams, SLA and escalation settings, supervisor dashboard
  'connectors.manage', // connect external messaging channels and manage their credentials
  'business.manage', // give Business seats and modules to people (docs/business.md)
  'ai.manage', // turn the private AI assistant on or off for the organization
  'ai.use', // use the AI assistant (summaries, replies, ask, digest)
  'analytics.org', // organization-wide analytics
  'themes.manage', // chat theme rules for everyone
  'work.manage', // see and manage everyone's tasks and approvals
  'messages.edit', // edit their own messages (also needs the organization's editing switch on)
  'messages.manage', // message editing rules: on/off, time limit, who sees earlier versions
  'admins.delegate', // make other members Super Admins (within the console's limits)
  'storage.manage', // share the workspace's storage out to members, retention (docs/storage-quotas.md)
  'features.share', // share the features they have with roles, groups and people (docs/feature-allocation.md)
  'knowledge.manage', // Knowledge Hub rules: on/off, notebooks, attachments, trash days (docs/knowledge-hub.md)
  'voice.manage', // Your Voice: answer submissions, moderate ideas, settings (docs/your-voice.md)
  'security.view', // see security incidents of the people they look after, and escalate them (docs/security.md)
  'security.manage', // decide on held files and links, and make the workspace's security rules stricter
  'community.manage', // Teams & Channels: company channels, settings, reported posts (docs/community-hub.md)
  'directory.read',
  'conversation.dm.create',
  'conversation.group.create',
  'channel.public.create',
  'channel.private.create',
  'channel.public.join',
] as const;
export type TenantPermission = (typeof TENANT_PERMISSIONS)[number];

export const CONVERSATION_PERMISSIONS = [
  'conversation.read',
  'message.send',
  'message.react',
  'message.pin',
  'message.edit.own',
  'message.delete.own',
  'message.delete.any', // moderation
  'members.add',
  'members.remove',
  'conversation.rename',
  'conversation.archive',
  'conversation.delete', // delete a group or channel for everyone (docs/delete-controls.md)
] as const;
export type ConversationPermission = (typeof CONVERSATION_PERMISSIONS)[number];

const ALL_TENANT = [...TENANT_PERMISSIONS];

/**
 * Workspace governance: only the workspace owner (the person SampConnect's console created the
 * workspace for) has these. No saved policy can give them to another role, so a member or admin
 * never sees Billing, Branding, Integrations, AI settings or Administration, and the API refuses
 * them too (docs/navigation.md → Who sees what).
 */
export const OWNER_ONLY_PERMISSIONS: readonly TenantPermission[] = [
  'tenant.manage',
  'integrations.manage',
  'connectors.manage',
  'ai.manage',
  'members.invite',
  'members.manage',
  'devices.revoke.any',
  'audit.read',
  'analytics.org',
  'themes.manage',
  'messages.manage',
  'admins.delegate',
  'storage.manage',
  'community.manage',
  'business.manage',
  'features.share',
  'knowledge.manage',
  'security.manage',
];
const OWNER_ONLY = new Set<TenantPermission>(OWNER_ONLY_PERMISSIONS);
export const isOwnerOnlyPermission = (p: TenantPermission): boolean => OWNER_ONLY.has(p);

/**
 * The workspace owner (the primary super admin). Other people reach the admin areas only through
 * the permissions the owner delegated to them (docs/workspace-admins.md).
 */
export const isWorkspaceOwner = (role: TenantRole | null | undefined): boolean => role === 'owner';

export const TENANT_ROLE_GRANTS: Record<TenantRole, readonly TenantPermission[]> = {
  owner: ALL_TENANT,
  // Admins keep moderation and day-to-day oversight; governance stays with the owner.
  admin: ALL_TENANT.filter((p) => !OWNER_ONLY.has(p) && p !== 'ai.use'),
  member: [
    'messages.edit',
    'directory.read',
    'inbox.access',
    'conversation.dm.create',
    'conversation.group.create',
    'channel.public.create',
    'channel.private.create',
    'channel.public.join',
  ],
  // Guests (e.g. external suppliers) can talk in conversations they were added to,
  // and start DMs, but cannot browse the directory or create channels.
  guest: ['messages.edit', 'conversation.dm.create'],
};

export const CONVERSATION_ROLE_GRANTS: Record<ConversationRole, readonly ConversationPermission[]> =
  {
    owner: [...CONVERSATION_PERMISSIONS],
    moderator: [
      'conversation.read',
      'message.send',
      'message.react',
      'message.pin',
      'message.edit.own',
      'message.delete.own',
      'message.delete.any',
      'members.add',
      'members.remove',
      'conversation.rename',
    ],
    member: [
      'conversation.read',
      'message.send',
      'message.react',
      'message.pin',
      'message.edit.own',
      'message.delete.own',
    ],
  };

/**
 * What each role may do in one organization. SampConnect's Console Admins set it, per
 * organization or as the default for all of them (docs/console-admin.md); organization owners
 * can't change it. Missing roles fall back to TENANT_ROLE_GRANTS.
 */
export type TenantPermissionPolicy = Record<TenantRole, TenantPermission[]>;

const PermissionList = z.array(z.enum(TENANT_PERMISSIONS)).max(TENANT_PERMISSIONS.length);
export const TenantPermissionPolicySchema = z.object({
  owner: PermissionList,
  admin: PermissionList,
  member: PermissionList,
  guest: PermissionList,
});

/**
 * Permissions that existed before policies were saved with `_known` (a stored policy lists the
 * permissions it was saved with). A permission added later is missing from an older saved
 * policy, so it gets the built-in grant instead of being taken away from everyone.
 */
export const TENANT_PERMISSIONS_BEFORE_KNOWN_LIST: readonly TenantPermission[] =
  TENANT_PERMISSIONS.filter(
    (p) =>
      p !== 'messages.edit' &&
      p !== 'messages.manage' &&
      p !== 'ai.use' &&
      p !== 'admins.delegate' &&
      p !== 'storage.manage' &&
      p !== 'features.share' &&
      p !== 'voice.manage' &&
      p !== 'security.view' &&
      p !== 'security.manage' &&
      p !== 'community.manage',
  );

/** The built-in policy, used until a Console Admin changes it. */
export const DEFAULT_TENANT_POLICY: TenantPermissionPolicy = Object.fromEntries(
  TENANT_ROLES.map((r) => [r, [...TENANT_ROLE_GRANTS[r]]]),
) as TenantPermissionPolicy;

/**
 * A role alone (built-in rules) or a signed-in person with the grants their organization allows.
 * `delegated` is what the primary super admin gave this person as an extra super admin
 * (docs/workspace-admins.md), already narrowed to what the owner role itself may do.
 */
export type TenantSubject =
  | TenantRole
  | {
      role: TenantRole;
      grants?: readonly TenantPermission[];
      delegated?: readonly TenantPermission[];
    };

export function tenantCan(subject: TenantSubject, permission: TenantPermission): boolean {
  const role = typeof subject === 'string' ? subject : subject.role;
  const delegated = typeof subject === 'string' ? undefined : subject.delegated;
  if (role !== 'owner' && OWNER_ONLY.has(permission)) return !!delegated?.includes(permission);
  if (typeof subject === 'string') return TENANT_ROLE_GRANTS[subject].includes(permission);
  return (
    (subject.grants ?? TENANT_ROLE_GRANTS[subject.role]).includes(permission) ||
    !!delegated?.includes(permission)
  );
}

/** Plain-language names for the permission matrix in the SampConnect Console. */
export const TENANT_PERMISSION_INFO: Record<TenantPermission, { label: string; group: string }> = {
  'tenant.manage': {
    label: 'Manage the organization (branding, plan, retention)',
    group: 'Organization',
  },
  'members.invite': { label: 'Add members', group: 'People' },
  'members.manage': { label: 'Change roles, deactivate people, reset passwords', group: 'People' },
  'devices.revoke.any': { label: 'Sign anyone’s devices out', group: 'People' },
  'audit.read': { label: 'Read the organization’s audit log', group: 'Organization' },
  'integrations.manage': { label: 'Set up integrations', group: 'Organization' },
  'recordings.manage': { label: 'Manage all recordings and minutes', group: 'Meetings' },
  'inbox.access': { label: 'Use the Business Inbox', group: 'Business Inbox' },
  'inbox.supervise': {
    label: 'Supervise the Business Inbox (teams, SLAs)',
    group: 'Business Inbox',
  },
  'connectors.manage': { label: 'Connect messaging channels', group: 'Business Inbox' },
  'business.manage': { label: 'Give people Business and its modules', group: 'Business' },
  'ai.manage': { label: 'Turn the AI assistant on or off', group: 'Organization' },
  'ai.use': { label: 'Use the AI assistant', group: 'Organization' },
  'analytics.org': { label: 'See organization-wide analytics', group: 'Organization' },
  'themes.manage': {
    label: 'Set panel theme, chat theme and greeting card rules for everyone',
    group: 'Organization',
  },
  'work.manage': { label: 'Manage everyone’s tasks and approvals', group: 'People' },
  'messages.edit': { label: 'Edit their own messages', group: 'Conversations' },
  'messages.manage': {
    label: 'Set message editing rules (on or off, time limit, history)',
    group: 'Conversations',
  },
  'admins.delegate': { label: 'Make other members Super Admins', group: 'People' },
  'storage.manage': {
    label: 'Share out the workspace’s storage and set file retention',
    group: 'Organization',
  },
  'knowledge.manage': {
    label: 'Set Knowledge Hub rules (on or off, notebooks, attachments, recently deleted)',
    group: 'Organization',
  },
  'community.manage': {
    label: 'Run Teams & Channels: company channels, settings and reported posts',
    group: 'Organization',
  },
  'voice.manage': {
    label: 'Answer feedback, approve public ideas and set Your Voice up',
    group: 'Organization',
  },
  'security.view': {
    label: 'See security incidents of their teams and escalate them',
    group: 'Organization',
  },
  'security.manage': {
    label: 'Decide on held files and links, and set stricter security rules',
    group: 'Organization',
  },
  'features.share': {
    label: 'Share the features they have with roles, groups and people',
    group: 'Organization',
  },
  'directory.read': { label: 'See the member directory', group: 'People' },
  'conversation.dm.create': { label: 'Start direct messages', group: 'Conversations' },
  'conversation.group.create': { label: 'Start group conversations', group: 'Conversations' },
  'channel.public.create': { label: 'Create public channels', group: 'Conversations' },
  'channel.private.create': { label: 'Create private channels', group: 'Conversations' },
  'channel.public.join': { label: 'Join public channels', group: 'Conversations' },
};

export interface ConversationAccess {
  /** null when the user is not a member of the conversation. */
  conversationRole: ConversationRole | null;
  tenantRole: TenantRole;
  archived: boolean;
  /** Public channels are readable by any non-guest tenant member. */
  isPublicChannel: boolean;
}

const WRITE_PERMISSIONS: ReadonlySet<ConversationPermission> = new Set([
  'message.send',
  'message.react',
  'message.pin',
  'message.edit.own',
  'members.add',
  'conversation.rename',
]);

/**
 * Conversation-level authorization. Tenant admins may moderate any conversation
 * in their tenant, but only see private conversations they belong to.
 */
export function conversationCan(
  access: ConversationAccess,
  permission: ConversationPermission,
): boolean {
  if (access.archived && WRITE_PERMISSIONS.has(permission)) return false;
  if (access.conversationRole) {
    if (CONVERSATION_ROLE_GRANTS[access.conversationRole].includes(permission)) return true;
  }
  const isTenantAdmin = access.tenantRole === 'owner' || access.tenantRole === 'admin';
  if (
    permission === 'conversation.read' &&
    access.isPublicChannel &&
    access.tenantRole !== 'guest'
  ) {
    return true;
  }
  if (
    isTenantAdmin &&
    access.conversationRole &&
    (permission === 'message.delete.any' ||
      permission === 'conversation.archive' ||
      permission === 'conversation.delete')
  ) {
    return true;
  }
  // Workspace owners and admins can delete any public channel, even one they never joined.
  if (isTenantAdmin && access.isPublicChannel && permission === 'conversation.delete') return true;
  return false;
}
