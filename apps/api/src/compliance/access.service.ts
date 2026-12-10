import { Injectable } from '@nestjs/common';
import {
  COMPLIANCE_PERMISSIONS,
  COMPLIANCE_ROLES,
  compliancePermissionsFor,
  DEFAULT_RETENTION_POLICY,
  RetentionPolicySchema,
  SetComplianceGrantSchema,
  type ComplianceChangedEvent,
  type ComplianceGrant,
  type ComplianceMe,
  type CompliancePermission,
  type RetentionPolicy,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { complianceStore } from './store.js';

/**
 * Who may use Security & Compliance in a workspace (docs/compliance.md → Access).
 * The owner has every permission. Everyone else, admins included, has none until the owner
 * grants a compliance role. Members never see the area.
 */
@Injectable()
export class ComplianceAccess {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
  ) {}

  async permissions(ctx: Pick<TenantContext, 'tenantId' | 'userId' | 'role'>) {
    if (ctx.role === 'owner') return [...COMPLIANCE_PERMISSIONS];
    if (ctx.role === 'guest') return [];
    const g = await complianceStore(this.db, ctx.tenantId).grants.findOne({ userId: ctx.userId });
    return g ? compliancePermissionsFor(ctx.role, g.roles, g.permissions) : [];
  }

  async me(ctx: TenantContext): Promise<ComplianceMe> {
    const g =
      ctx.role === 'owner'
        ? null
        : await complianceStore(this.db, ctx.tenantId).grants.findOne({ userId: ctx.userId });
    return {
      permissions: await this.permissions(ctx),
      roles: g?.roles ?? [],
      owner: ctx.role === 'owner',
    };
  }

  /** Throws 403 unless the person holds `p`. */
  async assert(ctx: TenantContext, p: CompliancePermission) {
    const perms = await this.permissions(ctx);
    if (!perms.includes(p))
      throw forbidden('You do not have access to this part of Security & Compliance');
    return perms;
  }

  /** Everyone with compliance access, for live updates. */
  async audience(tenantId: string): Promise<string[]> {
    const [owners, grants] = await Promise.all([
      this.db
        .for(tenantId)
        .memberships.find({ role: 'owner' }, { projection: { userId: 1 } })
        .toArray(),
      complianceStore(this.db, tenantId)
        .grants.find({}, { projection: { userId: 1 } })
        .toArray(),
    ]);
    return [...new Set([...owners.map((o) => o.userId), ...grants.map((g) => g.userId)])];
  }

  async changed(tenantId: string, area: ComplianceChangedEvent['area']) {
    const users = await this.audience(tenantId).catch(() => []);
    if (users.length) this.realtime.toUsers(tenantId, users, 'compliance:changed', { area });
  }

  // ─── grants ───────────────────────────────────────────────────────────────

  async listGrants(ctx: TenantContext): Promise<ComplianceGrant[]> {
    await this.assert(ctx, 'compliance.view');
    const t = this.db.for(ctx.tenantId);
    const [grants, owners] = await Promise.all([
      complianceStore(this.db, ctx.tenantId).grants.find({}).toArray(),
      t.memberships.find({ role: 'owner' }, { projection: { userId: 1, role: 1 } }).toArray(),
    ]);
    const ids = [...new Set([...grants.map((g) => g.userId), ...owners.map((o) => o.userId)])];
    const [users, members] = await Promise.all([
      t.users.find({ _id: { $in: ids } }, { projection: { displayName: 1, email: 1 } }).toArray(),
      t.memberships
        .find({ userId: { $in: ids } }, { projection: { userId: 1, role: 1 } })
        .toArray(),
    ]);
    const user = new Map(users.map((u) => [u._id, u]));
    const role = new Map(members.map((m) => [m.userId, m.role as string]));
    const rows: ComplianceGrant[] = owners.map((o) => ({
      userId: o.userId,
      displayName: user.get(o.userId)?.displayName ?? 'Owner',
      email: user.get(o.userId)?.email ?? '',
      tenantRole: 'owner',
      roles: [],
      permissions: [],
      effective: [...COMPLIANCE_PERMISSIONS],
      grantedBy: null,
      grantedAt: null,
      note: 'Workspace owner',
    }));
    for (const g of grants) {
      if (role.get(g.userId) === 'owner') continue;
      const r = role.get(g.userId) ?? 'member';
      rows.push({
        userId: g.userId,
        displayName: user.get(g.userId)?.displayName ?? 'Former member',
        email: user.get(g.userId)?.email ?? '',
        tenantRole: r,
        roles: g.roles,
        permissions: g.permissions,
        effective: compliancePermissionsFor(r, g.roles, g.permissions),
        grantedBy: g.grantedBy,
        grantedAt: g.grantedAt.toISOString(),
        note: g.note,
      });
    }
    return rows;
  }

  /** Only the owner grants or removes compliance roles. */
  async setGrant(ctx: TenantContext, userId: string, input: unknown, ip: string | null) {
    if (ctx.role !== 'owner') throw forbidden('Only the workspace owner can give compliance roles');
    const body = parse(SetComplianceGrantSchema, input);
    const t = this.db.for(ctx.tenantId);
    const m = await t.memberships.findOne({ userId });
    if (!m) throw notFound('Member');
    if (m.role === 'owner')
      throw new AppError('VALIDATION_FAILED', 'The owner already has full access');
    if (m.role === 'guest')
      throw new AppError('VALIDATION_FAILED', 'Guests cannot get compliance roles');
    const store = complianceStore(this.db, ctx.tenantId);
    const before = await store.grants.findOne({ userId });
    if (!body.roles.length && !body.permissions.length) {
      await store.grants.deleteMany({ userId });
    } else {
      await store.grants.updateOne(
        { userId },
        {
          $set: {
            roles: body.roles.filter((r) => COMPLIANCE_ROLES.includes(r)),
            permissions: body.permissions,
            grantedBy: ctx.userId,
            grantedAt: new Date(),
            note: body.note,
          },
        },
        { upsert: true },
      );
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.role_changed',
      target: { type: 'user', id: userId },
      ip,
      metadata: {
        before: { roles: before?.roles ?? [], permissions: before?.permissions ?? [] },
        after: { roles: body.roles, permissions: body.permissions },
      },
    });
    await this.changed(ctx.tenantId, 'grants');
    return this.listGrants(ctx);
  }

  // ─── retention policy ─────────────────────────────────────────────────────

  async policy(tenantId: string): Promise<RetentionPolicy> {
    const d = await complianceStore(this.db, tenantId).policy.findOne({});
    return { ...DEFAULT_RETENTION_POLICY, ...(d?.policy ?? {}) };
  }

  async setPolicy(ctx: TenantContext, input: unknown, ip: string | null) {
    await this.assert(ctx, 'compliance.retention');
    const before = await this.policy(ctx.tenantId);
    const next = parse(RetentionPolicySchema, { ...before, ...(input as object) });
    await complianceStore(this.db, ctx.tenantId).policy.updateOne(
      {},
      { $set: { policy: next, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.retention_changed',
      ip,
      metadata: { before, after: next },
    });
    await this.changed(ctx.tenantId, 'retention');
    return next;
  }

  async displayName(tenantId: string, userId: string) {
    const u = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? 'Unknown';
  }
}
