import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  DEFAULT_WORKSPACE_LIMITS,
  isOffByDefault,
  WorkspaceLimitsSchema,
  type UserCapacity,
  type WorkspaceLimits,
  type WorkspaceUsage,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { BillingService } from '../billing/billing.service.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';

const TTL_S = 30;
const LOCK_MS = 15_000;
const LOCK_WAIT_MS = 10_000;
const key = (tenantId: string) => `ws-limits:${tenantId}`;

/** Missing fields keep the "no limit" default; fields that no longer exist are dropped. */
export function normalizeLimits(raw: Partial<WorkspaceLimits> | null | undefined): WorkspaceLimits {
  const out = { ...DEFAULT_WORKSPACE_LIMITS };
  for (const k of Object.keys(out) as (keyof WorkspaceLimits)[])
    if (raw?.[k] !== undefined) Object.assign(out, { [k]: raw[k] });
  return out;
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

async function loadLimits(db: TenantDb, redis: Redis, tenantId: string): Promise<WorkspaceLimits> {
  const hit = await redis.get(key(tenantId));
  if (hit) return JSON.parse(hit) as WorkspaceLimits;
  const t = await db.tenants.findOne({ _id: tenantId }, { projection: { limits: 1 } });
  const limits = normalizeLimits(t?.limits);
  await redis.set(key(tenantId), JSON.stringify(limits), 'EX', TTL_S);
  return limits;
}

/**
 * What SampConnect's console sets for each organization (docs/hierarchy.md): the total number
 * of users, whatever their roles, and which integrations. Cached 30 seconds in Redis; a change
 * drops the cache so the next request everywhere sees it.
 */
@Injectable()
export class WorkspaceLimitsService {
  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly settings: IntegrationSettingsService,
    private readonly billing: BillingService,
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
    const [capacity, integrations] = await Promise.all([
      this.capacity(tenantId),
      this.enabledIntegrations(tenantId),
    ]);
    return { capacity, integrations };
  }

  /** Total users and how they are used; the one counting policy (UserCapacity in contracts). */
  async capacity(tenantId: string): Promise<UserCapacity> {
    const t = this.db.for(tenantId);
    const [limits, plan, memberships, users, devices] = await Promise.all([
      this.get(tenantId),
      this.billing.includedUsers(tenantId),
      t.memberships.find({}, { projection: { userId: 1, role: 1 } }).toArray(),
      t.users.find({}, { projection: { status: 1, removedAt: 1, deletedAt: 1 } }).toArray(),
      t.devices.distinct('userId', {}),
    ]);
    const counted = new Set(memberships.filter((m) => m.role !== 'guest').map((m) => m.userId));
    const signedIn = new Set(devices as string[]);
    const c = { used: 0, invited: 0, inactive: 0, archived: 0 };
    for (const u of users) {
      if (!counted.has(u._id) || u.deletedAt) continue;
      if (u.status === 'active') {
        c.used++;
        if (!signedIn.has(u._id)) c.invited++;
      } else if (u.removedAt) c.archived++;
      else c.inactive++;
    }
    const max = limits.userCapacity ?? plan;
    return {
      max,
      source: limits.userCapacity !== null ? 'organization' : plan !== null ? 'plan' : null,
      available: max === null ? null : Math.max(0, max - c.used),
      ...c,
    };
  }

  private async enabledIntegrations(tenantId: string, except?: string) {
    const views = await this.settings.list({ tenantId });
    return views.filter((v) => v.saved?.enabled && v.provider.id !== except && !v.provider.planned)
      .length;
  }

  // ---------- checks used across the API ----------

  /**
   * Runs `fn`, which makes one more account active, only while a place is free. One at a time
   * per organization, so two people added at the same moment can't both take the last place.
   */
  async withUserSlot<T>(tenantId: string, fn: () => Promise<T>): Promise<T> {
    const lock = `lock:user-slot:${tenantId}`;
    const mine = randomUUID();
    const giveUp = Date.now() + LOCK_WAIT_MS;
    while ((await this.redis.set(lock, mine, 'PX', LOCK_MS, 'NX')) !== 'OK') {
      if (Date.now() > giveUp)
        throw new AppError('CONFLICT', 'People are being added right now. Try again in a moment.');
      await new Promise((ok) => setTimeout(ok, 25 + Math.random() * 50));
    }
    try {
      const c = await this.capacity(tenantId);
      if (c.max !== null && c.used >= c.max)
        throw new AppError(
          'CONFLICT',
          `All ${c.max} user places are in use. Deactivate or archive someone, or ask SampConnect for more places.`,
          { reason: 'limit', limit: 'userCapacity', max: c.max, used: c.used },
        );
      return await fn();
    } finally {
      // Only our own lock: a slow one may have run out and belong to someone else now.
      if ((await this.redis.get(lock).catch(() => null)) === mine)
        await this.redis.del(lock).catch(() => undefined);
    }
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
