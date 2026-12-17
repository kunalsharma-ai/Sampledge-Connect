import { Injectable } from '@nestjs/common';
import {
  DELEGABLE_PERMISSIONS,
  SetSuperAdminSchema,
  TENANT_PERMISSIONS,
  tenantCan,
  type SuperAdminRow,
  type SuperAdminsOverview,
  type TenantPermission,
  type WorkspaceAccess,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { MembershipDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { PermissionPolicy } from '../platform/permission-policy.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { WorkspaceLimitsService } from './workspace-limits.service.js';

/** Everything this person may do: role grants plus delegated powers (owner: the owner role). */
export function effectivePermissions(ctx: TenantContext): TenantPermission[] {
  return TENANT_PERMISSIONS.filter((p) => tenantCan(ctx, p));
}

/**
 * The workspace's admin hierarchy (docs/workspace-admins.md).
 *
 * - The primary super admin is the workspace owner (made by SampConnect's console).
 * - Anyone holding `admins.delegate` can make other members super admins, with full access or
 *   a custom set, while the console's limits allow it.
 * - Nobody hands out more than they hold, or changes someone who holds more than they do.
 * - The primary super admin can't be demoted; they can hand the primary role to a full super
 *   admin, so a workspace always has exactly one.
 */
@Injectable()
export class WorkspaceAdminsService {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly realtime: RealtimePublisher,
    private readonly policy: PermissionPolicy,
    private readonly limits: WorkspaceLimitsService,
    private readonly engine: EntitlementsService,
  ) {}

  async access(ctx: TenantContext): Promise<WorkspaceAccess> {
    const m = await this.db.for(ctx.tenantId).memberships.findOne({ userId: ctx.userId });
    const limits = await this.limits.get(ctx.tenantId);
    return {
      role: ctx.role,
      isPrimary: ctx.role === 'owner',
      superAdmin:
        ctx.role !== 'owner' && m?.adminAccess
          ? { level: m.adminAccess.level, permissions: [...(ctx.delegated ?? [])] }
          : null,
      permissions: effectivePermissions(ctx),
      limits,
    };
  }

  /** What `full` means in this workspace today: whatever the owner role may delegate. */
  private async fullSet(tenantId: string): Promise<TenantPermission[]> {
    const owner = await this.policy.grants(tenantId, 'owner');
    return DELEGABLE_PERMISSIONS.filter((p) => owner.includes(p));
  }

  private async powersOf(tenantId: string, m: MembershipDoc): Promise<TenantPermission[]> {
    if (m.role === 'owner' || m.adminAccess?.level === 'full') return this.fullSet(tenantId);
    return (m.adminAccess?.permissions ?? []).filter((p) => DELEGABLE_PERMISSIONS.includes(p));
  }

  /** Can `ctx` change or remove this super admin? Only if they hold everything that person holds. */
  private async covers(ctx: TenantContext, target: MembershipDoc) {
    if (ctx.role === 'owner') return true;
    if (target.role === 'owner') return false;
    const mine = effectivePermissions(ctx);
    const theirs = await this.powersOf(ctx.tenantId, target);
    if (target.adminAccess?.level === 'full' && !this.isFull(ctx)) return false;
    return theirs.every((p) => mine.includes(p));
  }

  private isFull(ctx: TenantContext) {
    return ctx.role === 'owner' || DELEGABLE_PERMISSIONS.every((p) => tenantCan(ctx, p));
  }

  async overview(ctx: TenantContext): Promise<SuperAdminsOverview> {
    const canSee =
      tenantCan(ctx, 'admins.delegate') ||
      tenantCan(ctx, 'members.manage') ||
      tenantCan(ctx, 'audit.read');
    if (!canSee) throw forbidden();
    const t = this.db.for(ctx.tenantId);
    const ms = await t.memberships
      .find({ $or: [{ role: 'owner' }, { adminAccess: { $type: 'object' } }] })
      .toArray();
    const ids = [
      ...new Set([...ms.map((m) => m.userId), ...ms.map((m) => m.adminAccess?.grantedBy ?? '')]),
    ];
    const users = await t.users.find({ _id: { $in: ids.filter(Boolean) } }).toArray();
    const byId = new Map(users.map((u) => [u._id, u]));
    const full = await this.fullSet(ctx.tenantId);
    const admins: SuperAdminRow[] = [];
    for (const m of ms) {
      const u = byId.get(m.userId);
      if (!u) continue;
      const primary = m.role === 'owner';
      admins.push({
        userId: u._id,
        displayName: u.displayName,
        email: u.email,
        avatarUrl: u.avatarKey
          ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
          : (u.linkedAvatarUrl ?? null),
        title: u.title,
        primary,
        level: primary ? 'full' : (m.adminAccess?.level ?? 'custom'),
        permissions:
          primary || m.adminAccess?.level === 'full' ? full : await this.powersOf(ctx.tenantId, m),
        grantedByName: m.adminAccess
          ? (byId.get(m.adminAccess.grantedBy)?.displayName ?? null)
          : null,
        grantedAt: m.adminAccess?.grantedAt?.toISOString() ?? null,
        status: u.status,
        editable:
          !primary &&
          u._id !== ctx.userId &&
          tenantCan(ctx, 'admins.delegate') &&
          (await this.covers(ctx, m)),
      });
    }
    admins.sort(
      (a, b) => Number(b.primary) - Number(a.primary) || a.displayName.localeCompare(b.displayName),
    );
    const blocked = tenantCan(ctx, 'admins.delegate')
      ? await this.limits.superAdminBlock(ctx.tenantId)
      : 'You can’t make other super admins.';
    return {
      admins,
      limits: await this.limits.get(ctx.tenantId),
      usage: await this.limits.usage(ctx.tenantId),
      canPromote: !blocked,
      blockedReason: blocked,
      myPermissions: effectivePermissions(ctx).filter((p) => DELEGABLE_PERMISSIONS.includes(p)),
      isPrimary: ctx.role === 'owner',
    };
  }

  /** Promote a member, or change what an existing super admin may do. */
  async set(ctx: TenantContext, userId: string, body: unknown): Promise<SuperAdminsOverview> {
    if (!tenantCan(ctx, 'admins.delegate')) throw forbidden('You can’t make other super admins.');
    const req = parse(SetSuperAdminSchema, body);
    if (userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can’t change your own admin powers.');
    const t = this.db.for(ctx.tenantId);
    const [m, u] = await Promise.all([
      t.memberships.findOne({ userId }),
      t.users.findOne({ _id: userId }, { projection: { status: 1, displayName: 1 } }),
    ]);
    if (!m || !u) throw notFound('Member');
    if (m.role === 'owner')
      throw new AppError(
        'VALIDATION_FAILED',
        'This is the primary super admin: they already have every power.',
      );
    if (m.role === 'guest')
      throw new AppError(
        'VALIDATION_FAILED',
        'Guests can’t be super admins. Make them a member first.',
      );
    if (u.status !== 'active')
      throw new AppError(
        'VALIDATION_FAILED',
        'Reactivate this person before making them a super admin.',
      );

    const limits = await this.limits.get(ctx.tenantId);
    if (!limits.allowDelegation)
      throw new AppError(
        'FORBIDDEN',
        'SampConnect hasn’t turned on extra super admins for this workspace.',
        { reason: 'limit', limit: 'allowDelegation' },
      );
    if (req.level === 'full' && !limits.allowFullDelegation)
      throw new AppError(
        'FORBIDDEN',
        'SampConnect allows only custom access for super admins in this workspace. Pick the powers one by one.',
        { reason: 'limit', limit: 'allowFullDelegation' },
      );
    const already = !!m.adminAccess;
    if (!already) {
      const block = await this.limits.superAdminBlock(ctx.tenantId);
      if (block)
        throw new AppError('CONFLICT', block, { reason: 'limit', limit: 'maxSuperAdmins' });
    } else if (!(await this.covers(ctx, m))) {
      throw forbidden('This super admin has powers you don’t have, so you can’t change them.');
    }

    // Nobody hands out more than they hold.
    const mine = effectivePermissions(ctx);
    const wanted: TenantPermission[] =
      req.level === 'full' ? await this.fullSet(ctx.tenantId) : [...new Set(req.permissions)];
    if (req.level === 'full' && !this.isFull(ctx))
      throw forbidden('Only someone with full access can give full access.');
    const missing = wanted.filter((p) => !mine.includes(p));
    if (missing.length) throw forbidden('You can only give powers you have yourself.');

    const now = new Date();
    await t.memberships.updateOne(
      { userId },
      {
        $set: {
          role: 'admin',
          adminAccess: {
            level: req.level,
            permissions: req.level === 'full' ? [] : wanted,
            grantedBy: already ? (m.adminAccess!.grantedBy ?? ctx.userId) : ctx.userId,
            grantedAt: already ? (m.adminAccess!.grantedAt ?? now) : now,
          },
        },
      },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: already ? 'admin.access_changed' : 'admin.promoted',
      target: { type: 'user', id: userId },
      metadata: {
        level: req.level,
        permissions: req.level === 'full' ? 'all' : wanted,
        name: u.displayName,
        fields: [
          {
            field: 'access',
            label: 'Admin access',
            before: !m.adminAccess
              ? m.role === 'admin'
                ? 'Admin'
                : 'Member'
              : m.adminAccess.level === 'full'
                ? 'Full access'
                : `Custom: ${m.adminAccess.permissions.join(', ')}`,
            after: req.level === 'full' ? 'Full access' : `Custom: ${wanted.join(', ')}`,
          },
        ],
      },
    });
    await this.changed(ctx.tenantId, userId);
    return this.overview(ctx);
  }

  /** Back to a regular member: every admin power ends on their next request. */
  async remove(ctx: TenantContext, userId: string): Promise<SuperAdminsOverview> {
    if (!tenantCan(ctx, 'admins.delegate')) throw forbidden('You can’t change super admins.');
    const t = this.db.for(ctx.tenantId);
    const m = await t.memberships.findOne({ userId });
    if (!m) throw notFound('Member');
    if (m.role === 'owner')
      throw new AppError(
        'VALIDATION_FAILED',
        'The primary super admin can’t be removed. Hand the primary role to another full super admin first.',
      );
    if (!m.adminAccess) throw new AppError('VALIDATION_FAILED', 'This person isn’t a super admin.');
    if (userId !== ctx.userId && !(await this.covers(ctx, m)))
      throw forbidden('This super admin has powers you don’t have, so you can’t remove them.');
    await t.memberships.updateOne({ userId }, { $set: { role: 'member', adminAccess: null } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'admin.demoted',
      target: { type: 'user', id: userId },
      metadata: {
        self: userId === ctx.userId,
        fields: [
          {
            field: 'access',
            label: 'Admin access',
            before: m.adminAccess?.level === 'full' ? 'Full access' : 'Custom access',
            after: 'Member',
          },
        ],
      },
    });
    await this.changed(ctx.tenantId, userId);
    return this.overview(ctx);
  }

  /**
   * Hand the primary role to a full super admin. The old primary stays a full super admin, so
   * the workspace never loses its owner and nobody loses access by accident.
   */
  async makePrimary(ctx: TenantContext, userId: string): Promise<SuperAdminsOverview> {
    if (ctx.role !== 'owner')
      throw forbidden('Only the primary super admin can hand over the primary role.');
    if (userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You are already the primary super admin.');
    const t = this.db.for(ctx.tenantId);
    const [m, u] = await Promise.all([
      t.memberships.findOne({ userId }),
      t.users.findOne({ _id: userId }, { projection: { status: 1, displayName: 1 } }),
    ]);
    if (!m || !u) throw notFound('Member');
    if (u.status !== 'active' || m.adminAccess?.level !== 'full')
      throw new AppError(
        'VALIDATION_FAILED',
        'Give this person full super admin access first, then hand over the primary role.',
      );
    const now = new Date();
    await t.memberships.updateOne({ userId }, { $set: { role: 'owner', adminAccess: null } });
    await t.memberships.updateOne(
      { userId: ctx.userId },
      {
        $set: {
          role: 'admin',
          adminAccess: { level: 'full', permissions: [], grantedBy: userId, grantedAt: now },
        },
      },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'admin.primary_transferred',
      target: { type: 'user', id: userId },
      metadata: {
        name: u.displayName,
        fields: [
          {
            field: 'owner',
            label: 'Primary super admin',
            before: 'Previous owner',
            after: u.displayName,
          },
        ],
      },
    });
    await this.changed(ctx.tenantId, userId);
    await this.changed(ctx.tenantId, ctx.userId);
    return this.overview({
      ...ctx,
      role: 'admin',
      delegated: await this.fullOwnerGrants(ctx.tenantId),
    });
  }

  private async fullOwnerGrants(tenantId: string) {
    return [...(await this.policy.grants(tenantId, 'owner'))];
  }

  /** Every device of that person, and every admin screen, picks the change up at once. */
  async changed(tenantId: string, userId: string) {
    await this.sessions.invalidateMember(tenantId, userId);
    // Full super admins get the workspace's whole feature allocation; others follow the sharing.
    await this.engine.bump('override', tenantId);
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'access' });
    this.realtime.toTenant(tenantId, 'directory:updated', { userId });
  }
}
