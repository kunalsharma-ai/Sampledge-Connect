import type { PartnerProduct, TenantPermission, TenantRole } from '@sampledge/contracts';

/**
 * The authenticated principal. Constructed only from a verified access token
 * plus a server-side membership lookup. Never from request bodies.
 */
export interface TenantContext {
  tenantId: string;
  userId: string;
  sessionId: string;
  deviceId: string;
  role: TenantRole;
  workspaceId: string;
  /**
   * What this person's role may do in their organization, as set by SampConnect's super
   * admins (docs/console-admin.md). Absent only for internal contexts, which use the built-in rules.
   */
  grants?: readonly TenantPermission[];
  /**
   * Admin powers a Console Admin gave this person (docs/hierarchy.md). Empty for everyone else.
   * An admin of chosen teams only doesn't have their powers over people in here (see `teams`),
   * so every organization-wide check refuses them.
   */
  delegated?: readonly TenantPermission[];
  /** An admin of chosen teams: powers that count only for the people in those teams. */
  teams?: { groupIds: string[]; permissions: TenantPermission[] };
  /** A Super Admin, also when the console switched some permissions off for them. */
  superAdmin?: boolean;
  /**
   * What they may do in the Business section this request is for (docs/business-roles.md). Set by
   * BusinessGuard; absent everywhere else.
   */
  business?: import('@sampledge/contracts').BusinessLevel;
  /** The app this session belongs to; absent for a browser. */
  app?: 'mobile' | 'desktop';
  /** SampConnect's read-only preview of what this person sees (docs/console-control.md). */
  preview?: { id: string };
  /**
   * A workplace session (opened from SampCrew's workplace view): organization routes only. `panel`:
   * opened inside a panel, where the panel's rules decide (docs/panel-network.md).
   */
  context?: 'workplace' | 'panel';
  /** Opened inside this Samp app: only its own chats are in reach (docs/app-chats.md). */
  viaApp?: PartnerProduct;
}
