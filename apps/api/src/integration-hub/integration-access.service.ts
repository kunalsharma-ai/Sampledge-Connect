import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  SAMPFORCE_PROVIDER_ID,
  defaultAccessRule,
  integrationFeatureOf,
  type IntegrationAccessRule,
  type TenantRole,
} from '@sampledge/contracts';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import type { IntegrationAccessDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { partnerProducts } from '../partner/partner-links.js';
import { REDIS } from '../redis/redis.module.js';
import { WorkspaceLimitsService } from '../workspace-admins/workspace-limits.service.js';

const TTL_S = 30;
const ruleKey = (tenantId: string, id: string) => `int-access:${tenantId}:${id}`;

type Rule = Omit<IntegrationAccessRule, 'updatedByName'> & { updatedBy: string | null };

/**
 * Who may use each integration (docs/integration-hub.md → Access). No saved rule means everyone,
 * every feature (how SampConnect worked before the hub), except integrations that are off by
 * default (SampForce), where no saved rule means nobody. Checked on the server every time an
 * integration acts for a person (SampForce calls, webhooks, outside calendars), so removing
 * someone takes effect on their next request.
 */
@Injectable()
export class IntegrationAccessService {
  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly limits: WorkspaceLimitsService,
    private readonly engine: EntitlementsService,
  ) {}

  /**
   * Is the integration in this person's plan features (plan → console allocation → the
   * workspace's sharing)? Integrations without a plan feature always pass.
   */
  async planAllows(tenantId: string, userId: string, integrationId: string): Promise<boolean> {
    const key = integrationFeatureOf(integrationId);
    if (!key) return true;
    // SampForce's calendar comes with an organization SampForce made or linked, on top of its plan (as SampForce's
    // people get calendar and meetings with no setup): only the workspace's own access rule decides who uses it.
    if (
      integrationId === SAMPFORCE_PROVIDER_ID &&
      (await partnerProducts(this.db.raw, tenantId)).includes('sampforce')
    )
      return true;
    const m = await this.db
      .for(tenantId)
      .memberships.findOne({ userId }, { projection: { role: 1 } });
    if (!m) return false;
    const { rules } = await this.engine.rules({ tenantId, userId, role: m.role as TenantRole });
    return (rules[key]?.access ?? 'on') === 'on';
  }

  async rule(tenantId: string, integrationId: string): Promise<Rule> {
    const hit = await this.redis.get(ruleKey(tenantId, integrationId));
    if (hit) return JSON.parse(hit) as Rule;
    const doc = await this.db.for(tenantId).integration_access.findOne({ integrationId });
    const rule = doc ? toRule(doc) : { ...defaultAccessRule(integrationId), updatedBy: null };
    await this.redis.set(ruleKey(tenantId, integrationId), JSON.stringify(rule), 'EX', TTL_S);
    return rule;
  }

  async rules(tenantId: string): Promise<Map<string, Rule>> {
    const docs = await this.db.for(tenantId).integration_access.find({}).toArray();
    return new Map(docs.map((d) => [d.integrationId, toRule(d)]));
  }

  invalidate(tenantId: string, integrationId: string) {
    return this.redis.del(ruleKey(tenantId, integrationId));
  }

  /** Did SampConnect's console give this workspace the integration (docs/integration-hub.md)? */
  async workspaceAllowed(tenantId: string, integrationId: string): Promise<boolean> {
    return this.limits.isIntegrationAllowed(await this.limits.get(tenantId), integrationId);
  }

  /** May this person use the integration (and the feature, when given)? */
  async canUse(
    tenantId: string,
    userId: string,
    integrationId: string,
    feature?: string,
  ): Promise<boolean> {
    const limits = await this.limits.get(tenantId);
    if (!this.limits.isIntegrationAllowed(limits, integrationId)) return false;
    const rule = await this.rule(tenantId, integrationId);
    if (!rule.enabled) return false;
    if (feature && rule.disabledFeatures.includes(feature)) return false;
    if (!(await this.inRule(tenantId, userId, rule))) return false;
    return this.planAllows(tenantId, userId, integrationId);
  }

  /** Feature keys of `all` this person may use (empty when they have no access). */
  async featuresFor(
    tenantId: string,
    userId: string,
    integrationId: string,
    all: string[],
  ): Promise<string[]> {
    if (!(await this.canUse(tenantId, userId, integrationId))) return [];
    const rule = await this.rule(tenantId, integrationId);
    return all.filter((f) => !rule.disabledFeatures.includes(f));
  }

  private async inRule(tenantId: string, userId: string, rule: Rule): Promise<boolean> {
    const t = this.db.for(tenantId);
    const [m, u] = await Promise.all([
      t.memberships.findOne({ userId }, { projection: { role: 1, adminAccess: 1 } }),
      t.users.findOne({ _id: userId }, { projection: { status: 1 } }),
    ]);
    if (!m || u?.status !== 'active') return false;
    if (rule.excludedUserIds?.includes(userId)) return false;
    if (rule.mode === 'everyone') return m.role !== 'guest';
    if (rule.mode === 'admins') return m.role === 'owner' || m.role === 'admin' || !!m.adminAccess;
    if (rule.userIds.includes(userId)) return true;
    if (!rule.groupIds.length) return false;
    return (
      (await t.member_groups.countDocuments({ _id: { $in: rule.groupIds }, memberIds: userId })) > 0
    );
  }

  /** Everyone the rule covers right now (null = the whole workspace). */
  async coveredUserIds(tenantId: string, rule: Rule): Promise<string[] | null> {
    if (!rule.enabled) return [];
    const t = this.db.for(tenantId);
    const excluded = new Set(rule.excludedUserIds ?? []);
    if (rule.mode === 'everyone' && !excluded.size) return null;
    const active = new Set(
      (await t.users.find({ status: 'active' }, { projection: { _id: 1 } }).toArray())
        .map((u) => u._id)
        .filter((id) => !excluded.has(id)),
    );
    if (rule.mode === 'everyone') {
      const ms = await t.memberships
        .find({ role: { $ne: 'guest' } }, { projection: { userId: 1 } })
        .toArray();
      return ms.map((m) => m.userId).filter((id) => active.has(id));
    }
    if (rule.mode === 'admins') {
      const ms = await t.memberships
        .find({
          $or: [{ role: { $in: ['owner', 'admin'] } }, { adminAccess: { $type: 'object' } }],
        })
        .toArray();
      return [...new Set(ms.map((m) => m.userId))].filter((id) => active.has(id));
    }
    const groups = rule.groupIds.length
      ? await t.member_groups.find({ _id: { $in: rule.groupIds } }).toArray()
      : [];
    const ids = new Set([...rule.userIds, ...groups.flatMap((g) => g.memberIds)]);
    return [...ids].filter((id) => active.has(id));
  }
}

function toRule(d: IntegrationAccessDoc): Rule {
  return {
    integrationId: d.integrationId,
    enabled: d.enabled,
    mode: d.mode,
    userIds: d.userIds ?? [],
    groupIds: d.groupIds ?? [],
    excludedUserIds: d.excludedUserIds ?? [],
    disabledFeatures: d.disabledFeatures ?? [],
    updatedAt: d.updatedAt.toISOString(),
    updatedBy: d.updatedBy,
  };
}
