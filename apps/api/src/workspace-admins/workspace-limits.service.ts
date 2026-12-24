import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  DEFAULT_WORKSPACE_LIMITS,
  isOffByDefault,
  WorkspaceLimitsSchema,
  type WorkspaceLimits,
  type WorkspaceUsage,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';

const TTL_S = 30;
const key = (tenantId: string) => `ws-limits:${tenantId}`;

/** Missing fields keep the "no limit" default, so older workspaces work as before. */
export function normalizeLimits(raw: Partial<WorkspaceLimits> | null | undefined): WorkspaceLimits {
  return { ...DEFAULT_WORKSPACE_LIMITS, ...(raw ?? {}) };
}

/**
 * May this workspace use the integration at all? Off-by-default integrations (SampForce) need
 * SampConnect's console to turn them on; the rest follow the allowed list (null = all).
 */
export function integrationAllowed(limits: WorkspaceLimits, integrationId: string): boolean {
  if (limits.allowedIntegrations && !limits.allowedIntegrations.includes(integrationId))
    return false;
  if (isOffByDefault(integrationId))
    return (limits.grantedIntegrations ?? []).includes(integrationId);
  return true;
}

/** Cached read, shared with the session resolver (which can't depend on this service). */
export async function loadLimits(
  db: TenantDb,
  redis: Redis,
  tenantId: string,
): Promise<WorkspaceLimits> {
  const hit = await redis.get(key(tenantId));
  if (hit) return JSON.parse(hit) as WorkspaceLimits;
  const t = await db.tenants.findOne({ _id: tenantId }, { projection: { limits: 1 } });
  const limits = normalizeLimits(t?.limits);
  await redis.set(key(tenantId), JSON.stringify(limits), 'EX', TTL_S);
  return limits;
}

/**
 * Limits SampConnect's console sets for each workspace (docs/workspace-admins.md): how many
 * super admins, admins and members, and which integrations. Cached 30 seconds in Redis; a
 * change drops the cache so the next request everywhere sees it.
 */
@Injectable()
export class WorkspaceLimitsService {
  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly settings: IntegrationSettingsService,
  ) {}

  get(tenantId: string): Promise<WorkspaceLimits> {
    return loadLimits(this.db, this.redis, tenantId);
  }

  /** Console only (the caller checks the platform permission). */
  async set(tenantId: string, input: unknown): Promise<WorkspaceLimits> {
    const limits = parse(WorkspaceLimitsSchema, input);
    const r = await this.db.tenants.updateOne({ _id: tenantId }, { $set: { limits } });
    if (!r.matchedCount) throw notFound('Organization');
    await this.invalidate(tenantId);
    return limits;
  }

  invalidate(tenantId: string) {
    return this.redis.del(key(tenantId));
  }

  async usage(tenantId: string): Promise<WorkspaceUsage> {
    const t = this.db.for(tenantId);
    const [memberships, active] = await Promise.all([
      t.memberships.find({}, { projection: { userId: 1, role: 1, adminAccess: 1 } }).toArray(),
      t.users.find({ status: 'active' }, { projection: { _id: 1 } }).toArray(),
    ]);
    const live = new Set(active.map((u) => u._id));
    const on = memberships.filter((m) => live.has(m.userId));
    return {
      superAdmins: on.filter((m) => m.role === 'owner' || !!m.adminAccess).length,
      admins: on.filter((m) => m.role === 'admin' && !m.adminAccess).length,
      members: on.filter((m) => m.role !== 'guest').length,
      integrations: await this.enabledIntegrations(tenantId),
    };
  }

  private async enabledIntegrations(tenantId: string, except?: string) {
    const views = await this.settings.list({ tenantId });
    return views.filter((v) => v.saved?.enabled && v.provider.id !== except && !v.provider.planned)
      .length;
  }

  // ---------- checks used across the API ----------

  async assertMemberSlot(tenantId: string) {
    const limits = await this.get(tenantId);
    if (limits.maxMembers === null) return;
    const { members } = await this.usage(tenantId);
    if (members >= limits.maxMembers)
      throw new AppError(
        'CONFLICT',
        `This workspace can have ${limits.maxMembers} members and all of them are in use. Ask SampConnect to raise the limit.`,
        { reason: 'limit', limit: 'maxMembers', max: limits.maxMembers },
      );
  }

  async assertAdminSlot(tenantId: string) {
    const limits = await this.get(tenantId);
    if (limits.maxAdmins === null) return;
    const { admins } = await this.usage(tenantId);
    if (admins >= limits.maxAdmins)
      throw new AppError(
        'CONFLICT',
        limits.maxAdmins === 0
          ? 'SampConnect hasn’t allowed admins in this workspace.'
          : `This workspace can have ${limits.maxAdmins} admin${limits.maxAdmins === 1 ? '' : 's'} and all are in use. Ask SampConnect to raise the limit.`,
        { reason: 'limit', limit: 'maxAdmins', max: limits.maxAdmins },
      );
  }

  /** Why nobody new can become a super admin right now, or null when someone can. */
  async superAdminBlock(tenantId: string): Promise<string | null> {
    const limits = await this.get(tenantId);
    if (!limits.allowDelegation)
      return 'SampConnect hasn’t turned on extra Super Admins for this workspace. Only the primary Super Admin can manage it.';
    if (limits.maxSuperAdmins === null) return null;
    const { superAdmins } = await this.usage(tenantId);
    if (superAdmins >= limits.maxSuperAdmins)
      return `Your workspace has used all ${limits.maxSuperAdmins} Super Admin places (the primary Super Admin counts as one). Remove a Super Admin or ask SampConnect to raise the limit.`;
    return null;
  }

  isIntegrationAllowed(limits: WorkspaceLimits, integrationId: string) {
    return integrationAllowed(limits, integrationId);
  }

  /** Before a workspace saves or switches on an integration. */
  async assertIntegration(tenantId: string, integrationId: string, enabling: boolean) {
    const limits = await this.get(tenantId);
    if (!this.isIntegrationAllowed(limits, integrationId))
      throw new AppError(
        'FORBIDDEN',
        'This integration isn’t included for your workspace. Ask SampConnect to allow it.',
        { reason: 'limit', limit: 'allowedIntegrations' },
      );
    if (!enabling || limits.maxIntegrations === null) return;
    const views = await this.settings.list({ tenantId });
    if (views.find((v) => v.provider.id === integrationId)?.saved?.enabled) return;
    const on = await this.enabledIntegrations(tenantId, integrationId);
    if (on >= limits.maxIntegrations)
      throw new AppError(
        'CONFLICT',
        `Your workspace can have ${limits.maxIntegrations} integration${limits.maxIntegrations === 1 ? '' : 's'} switched on and all are in use. Switch one off or ask SampConnect to raise the limit.`,
        { reason: 'limit', limit: 'maxIntegrations', max: limits.maxIntegrations },
      );
  }
}
