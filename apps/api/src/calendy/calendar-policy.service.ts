import { Injectable } from '@nestjs/common';
import {
  CalendarOrgPolicySchema,
  CalendarPlatformPolicySchema,
  DEFAULT_ORG_CALENDAR,
  DEFAULT_PLATFORM_CALENDAR,
  type CalendarOrgPolicy,
  type CalendarPlatformPolicy,
  type WorldPublish,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const TTL_MS = 10_000;
const PLATFORM = 'platform';

/**
 * Who may publish shared events (docs/global-calendar.md → Who may publish): SampConnect's
 * rules for public events, set in the console, and each organization's own, set by its Super
 * Admins. The stricter of the two wins.
 */
@Injectable()
export class CalendarPolicyService {
  private readonly cache = new Map<string, { at: number; policy: unknown }>();

  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly audit: AuditService,
    private readonly network: NetworkTenant,
    private readonly realtime: RealtimePublisher,
  ) {}

  private async read<T>(id: string, fallback: T): Promise<T> {
    const hit = this.cache.get(id);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.policy as T;
    const d = await this.db.calendarPolicies.findOne({ _id: id });
    const policy = { ...fallback, ...d?.policy };
    this.cache.set(id, { at: Date.now(), policy });
    return policy;
  }

  platform(): Promise<CalendarPlatformPolicy> {
    return this.read(PLATFORM, DEFAULT_PLATFORM_CALENDAR);
  }

  organization(tenantId: string): Promise<CalendarOrgPolicy> {
    return this.read(tenantId, DEFAULT_ORG_CALENDAR);
  }

  isAdmin(ctx: TenantContext) {
    return ctx.role === 'owner' || ctx.role === 'admin';
  }

  /** What happens when this person publishes to everyone on SampConnect. */
  async publicRight(ctx: TenantContext): Promise<WorldPublish> {
    const p = await this.platform();
    if (await this.network.isNetwork(ctx.tenantId)) return p.personal;
    if (ctx.role === 'guest') return 'off';
    const org = await this.organization(ctx.tenantId);
    const admin = this.isAdmin(ctx);
    if (org.public === 'nobody' || (org.public === 'admins' && !admin)) return 'off';
    return admin ? p.admins : p.members;
  }

  async canPublishToOrganization(ctx: TenantContext): Promise<boolean> {
    if (ctx.role === 'guest' || (await this.network.isNetwork(ctx.tenantId))) return false;
    return this.isAdmin(ctx) || (await this.organization(ctx.tenantId)).organization === 'everyone';
  }

  async canSetOrganization(ctx: TenantContext): Promise<boolean> {
    if (await this.network.isNetwork(ctx.tenantId)) return false;
    if (ctx.role === 'owner') return true;
    // Super Admins: `full` admin access (docs/hierarchy.md).
    const m = await this.db
      .for(ctx.tenantId)
      .memberships.findOne({ userId: ctx.userId }, { projection: { role: 1, adminAccess: 1 } });
    return m?.role === 'owner' || (m?.role === 'admin' && m.adminAccess?.level === 'full');
  }

  async setOrganization(ctx: TenantContext, body: unknown): Promise<CalendarOrgPolicy> {
    if (!(await this.canSetOrganization(ctx)))
      throw forbidden('Only Super Admins can change who may publish events');
    const policy = parse(CalendarOrgPolicySchema, body);
    const before = await this.organization(ctx.tenantId);
    await this.save(ctx.tenantId, policy, ctx.userId, ctx.tenantId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'calendar.policy_changed',
      metadata: { before, after: policy },
    });
    this.realtime.toTenant(ctx.tenantId, 'calendy:changed', { scope: 'world' });
    return policy;
  }

  async setPlatform(
    ctx: TenantContext,
    body: unknown,
    ip: string | null,
  ): Promise<CalendarPlatformPolicy> {
    await this.admins.assert(ctx, 'content.manage');
    const policy = parse(CalendarPlatformPolicySchema, body);
    const before = await this.platform();
    await this.save(PLATFORM, policy, ctx.userId);
    await this.platformAudit.record({
      ctx,
      action: 'platform.moderation_calendar_policy',
      metadata: { before, after: policy },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.realtime.toEveryone('calendy:changed', { scope: 'world' });
    return policy;
  }

  private async save(
    id: string,
    policy: Record<string, unknown>,
    updatedBy: string,
    tenantId?: string,
  ) {
    await this.db.calendarPolicies.updateOne(
      { _id: id },
      { $set: { policy, updatedAt: new Date(), updatedBy, ...(tenantId ? { tenantId } : {}) } },
      { upsert: true },
    );
    this.cache.delete(id);
  }
}
