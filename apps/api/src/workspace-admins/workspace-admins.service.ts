import { Injectable } from '@nestjs/common';
import {
  CONSOLE_DECISION_MESSAGE,
  DELEGABLE_PERMISSIONS,
  SetSuperAdminSchema,
  DEFAULT_TENANT_POLICY,
  ORG_ROLE_INFO,
  RoleAssignmentSchema,
  RolePermissionsSchema,
  TENANT_PERMISSIONS,
  TENANT_PERMISSION_INFO,
  orgRoleOf,
  publicRole,
  tenantCan,
  type RoleAssignment,
  type RolePermissions,
  type SuperAdminRow,
  type SuperAdminsOverview,
  type TenantPermission,
  type TenantRole,
  type WorkspaceAccess,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import { CONSOLE_ACTOR, consoleDecision, fromConsole } from '../platform/console-context.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { MembershipDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { SessionService } from '../auth/session.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import {
  PermissionPolicy,
  cleanPolicy,
  storedPolicy,
} from '../platform/permission-policy.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { WorkspaceLimitsService } from './workspace-limits.service.js';

/** SampConnect switched this account off, or paused it until a time that hasn't come. */
export function consoleLocked(m: Pick<MembershipDoc, 'consoleLock'>): boolean {
  return !!m.consoleLock && (!m.consoleLock.until || m.consoleLock.until > new Date());
}

/** Everything this person may do: role grants plus delegated powers (owner: the owner role). */
export function effectivePermissions(ctx: TenantContext): TenantPermission[] {
  return TENANT_PERMISSIONS.filter((p) => tenantCan(ctx, p));
}

/**
 * Somebody's role as this caller may know it (docs/role-privacy.md): their own, and everybody's for
 * those who manage people here. Everybody else learns at most that a person is a guest.
 */
export function shownRole(ctx: TenantContext, userId: string, role: TenantRole): TenantRole {
  return userId === ctx.userId || seesRoles(ctx) ? role : publicRole(role);
}
export const seesRoles = (ctx: TenantContext): boolean =>
  (['members.manage', 'members.invite', 'admins.delegate'] as const).some((p) =>
    mayManagePeople(ctx, p),
  );

/** Holds this power over people, for everyone or for their own teams. */
export function mayManagePeople(ctx: TenantContext, p: TenantPermission): boolean {
  return tenantCan(ctx, p) || !!ctx.teams?.permissions.includes(p);
}

/**
 * Who has which role inside an organization (docs/hierarchy.md). Super admins decide it, and
 * SampConnect's console above them: a role the console fixed only changes there. There is no
 * limit per role, only the total number of users. The primary super admin (made by the console) can't be demoted; they can hand
 * the primary role to another super admin, so an organization always has exactly one.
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
      orgRole: orgRoleOf(m ?? ctx),
      isPrimary: ctx.role === 'owner',
      teams: ctx.teams
        ? {
            groups: (
              await this.db
                .for(ctx.tenantId)
                .member_groups.find({ _id: { $in: ctx.teams.groupIds } }, { sort: { name: 1 } })
                .toArray()
            ).map((g) => ({ id: g._id, name: g.name })),
            permissions: ctx.teams.permissions,
          }
        : null,
      superAdmin:
        ctx.role !== 'owner' && m?.adminAccess
          ? { level: m.adminAccess.level, permissions: [...(ctx.delegated ?? [])] }
          : null,
      permissions: effectivePermissions(ctx),
      limits,
    };
  }

  /** Can `ctx` change this person? Only if they hold every admin power that person holds. */
  private covers(ctx: TenantContext, target: MembershipDoc) {
    if (ctx.role === 'owner') return true;
    if (target.role === 'owner') return false;
    if (this.isFull(ctx)) return true;
    if (target.adminAccess?.level === 'full') return false;
    const mine = effectivePermissions(ctx);
    return (target.adminAccess?.permissions ?? []).every((p) => mine.includes(p));
  }

  isFull(ctx: TenantContext) {
    return (
      ctx.role === 'owner' ||
      !!ctx.superAdmin ||
      DELEGABLE_PERMISSIONS.every((p) => tenantCan(ctx, p))
    );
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
    const full = [...DELEGABLE_PERMISSIONS];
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
          primary || m.adminAccess?.level === 'full' ? full : (m.adminAccess?.permissions ?? []),
        grantedByName: m.adminAccess
          ? m.adminAccess.grantedBy === CONSOLE_ACTOR
            ? 'SampConnect'
            : (byId.get(m.adminAccess.grantedBy)?.displayName ?? null)
          : null,
        grantedAt: m.adminAccess?.grantedAt?.toISOString() ?? null,
        status: u.status,
        editable:
          !primary &&
          u._id !== ctx.userId &&
          tenantCan(ctx, 'admins.delegate') &&
          this.covers(ctx, m),
      });
    }
    admins.sort(
      (a, b) => Number(b.primary) - Number(a.primary) || a.displayName.localeCompare(b.displayName),
    );
    const blocked = tenantCan(ctx, 'admins.delegate') ? null : 'You can’t give admin roles.';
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

  /**
   * May `ctx` give this role (to `target`, or to someone new)? Returns what to store. The rules
   * for every way a role is set, so none of them can be a way around the others:
   * - only people holding "Create other admins" touch an admin's or super admin's role;
   * - nobody gives more than they hold, or changes someone who holds more than they do;
   * - the primary super admin's role only moves with "Make primary".
   */
  async resolveRole(
    ctx: TenantContext,
    input: RoleAssignment,
    target: MembershipDoc | null,
  ): Promise<Pick<MembershipDoc, 'role'> & { adminAccess: MembershipDoc['adminAccess'] }> {
    const req = parse(RoleAssignmentSchema, input);
    if (target?.role === 'owner')
      throw new AppError(
        'VALIDATION_FAILED',
        'The primary Super Admin’s role can’t be changed. Hand the primary role to another Super Admin first.',
        { reason: 'primary' },
      );
    const plain = !target || target.role === 'member' || target.role === 'guest';
    if (req.role === 'member' && plain) return { role: 'member', adminAccess: null };
    if (!tenantCan(ctx, 'admins.delegate'))
      throw forbidden('Only a Super Admin, or an admin they allowed to, can give admin roles.');
    if (target && !this.covers(ctx, target))
      throw forbidden('This person has admin powers you don’t have, so you can’t change them.');
    if (req.role === 'member') return { role: 'member', adminAccess: null };

    const before = target?.adminAccess;
    const given = {
      grantedBy: before?.grantedBy ?? ctx.userId,
      grantedAt: before?.grantedAt ?? new Date(),
    };
    if (req.role === 'super_admin') {
      if (!this.isFull(ctx)) throw forbidden('Only a Super Admin can make someone a Super Admin.');
      return { role: 'admin', adminAccess: { level: 'full', permissions: [], ...given } };
    }
    const permissions = [...new Set(req.permissions)];
    const mine = effectivePermissions(ctx);
    if (permissions.some((p) => !mine.includes(p)))
      throw forbidden('You can only give powers you have yourself.');
    // An admin with no extra powers keeps day-to-day moderation only.
    if (!permissions.length) return { role: 'admin', adminAccess: null };
    if (req.groupIds) {
      const found = await this.db
        .for(ctx.tenantId)
        .member_groups.countDocuments({ _id: { $in: req.groupIds } });
      if (found !== new Set(req.groupIds).size)
        throw new AppError('VALIDATION_FAILED', 'One of those teams no longer exists.');
    }
    return {
      role: 'admin',
      adminAccess: {
        level: 'custom',
        permissions,
        groupIds: req.groupIds ? [...new Set(req.groupIds)] : null,
        ...given,
      },
    };
  }

  /**
   * May `ctx` do this for this person? An admin of chosen teams only for the people in them;
   * nobody for the primary super admin, or for someone with more powers than they have.
   */
  async peopleBlock(
    ctx: TenantContext,
    target: MembershipDoc,
    permission: TenantPermission,
  ): Promise<string | null> {
    if (!tenantCan(ctx, permission)) {
      const mine = ctx.teams?.permissions.includes(permission)
        ? await this.db
            .for(ctx.tenantId)
            .member_groups.countDocuments(
              { _id: { $in: ctx.teams.groupIds }, memberIds: target.userId },
              { limit: 1 },
            )
        : 0;
      if (!mine)
        return ctx.teams
          ? 'This person isn’t in a team you manage.'
          : 'You can’t manage people here.';
    }
    if (consoleLocked(target)) return CONSOLE_DECISION_MESSAGE;
    if (ctx.role === 'owner' && target.userId === ctx.userId) return null;
    if (target.role === 'owner') return 'Nobody else can change the primary Super Admin’s account.';
    if (!this.covers(ctx, target)) return 'This person has admin powers you don’t have.';
    return null;
  }

  async assertManages(ctx: TenantContext, userId: string, permission: TenantPermission) {
    // Without the power at all, say so before anything about who exists.
    if (!mayManagePeople(ctx, permission)) throw forbidden();
    const m = await this.db.for(ctx.tenantId).memberships.findOne({ userId });
    if (!m) throw notFound('Member');
    const block = await this.peopleBlock(ctx, m, permission);
    if (block) throw forbidden(block);
    return m;
  }

  /** What each day-to-day permission is for admins and members (super admins only). */
  async rolePermissions(ctx: TenantContext): Promise<RolePermissions> {
    this.assertSuperAdmin(ctx);
    const p = await this.policy.effective(ctx.tenantId);
    const standard = {
      admin: [...DEFAULT_TENANT_POLICY.admin],
      member: [...DEFAULT_TENANT_POLICY.member],
    };
    const same = (a: readonly string[], b: readonly string[]) =>
      a.length === b.length && a.every((x) => b.includes(x));
    return {
      admin: p.admin,
      member: p.member,
      standard,
      customized: !same(p.admin, standard.admin) || !same(p.member, standard.member),
    };
  }

  /** `null` goes back to the standard rules. Powers of super admins can't be given this way. */
  async setRolePermissions(ctx: TenantContext, body: unknown): Promise<RolePermissions> {
    this.assertSuperAdmin(ctx);
    const org = await this.db.tenants.findOne(
      { _id: ctx.tenantId },
      { projection: { consoleRules: 1 } },
    );
    if (org?.consoleRules?.lockRolePermissions) throw consoleDecision();
    const req = parse(RolePermissionsSchema.nullable(), body);
    const before = await this.policy.effective(ctx.tenantId);
    const next = cleanPolicy(
      req && {
        owner: [],
        guest: [...before.guest],
        admin: req.admin,
        member: req.member,
        _known: [...TENANT_PERMISSIONS],
      },
    );
    await this.db.tenants.updateOne(
      { _id: ctx.tenantId },
      { $set: { permissions: storedPolicy(next) } },
    );
    await this.policy.bump();
    const after = await this.policy.effective(ctx.tenantId);
    const name = (list: readonly TenantPermission[]) =>
      list.map((p) => TENANT_PERMISSION_INFO[p].label).join(', ');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'roles.permissions_changed',
      metadata: {
        fields: (['admin', 'member'] as const)
          .filter((r) => name(before[r]) !== name(after[r]))
          .map((r) => ({
            field: r,
            label: ORG_ROLE_INFO[r].label,
            before: name(before[r]),
            after: name(after[r]),
          })),
      },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'access' });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'messages' });
    return this.rolePermissions(ctx);
  }

  private assertSuperAdmin(ctx: TenantContext) {
    if (!this.isFull(ctx)) throw forbidden('Only Super Admins can change what roles may do.');
  }

  /** What changed, in plain words, for the audit log. */
  describeRole(m: Pick<MembershipDoc, 'role' | 'adminAccess'>): string {
    const role = ORG_ROLE_INFO[orgRoleOf(m)].label;
    const a = m.adminAccess;
    if (a?.level !== 'custom') return role;
    const powers = a.permissions.map((p) => TENANT_PERMISSION_INFO[p]?.label ?? p).join(', ');
    return `${role}: ${powers}${a.groupIds ? ` (only ${a.groupIds.length} team${a.groupIds.length === 1 ? '' : 's'})` : ''}`;
  }

  /** The one way a role changes: from the user directory, the API and older apps. */
  async assign(ctx: TenantContext, userId: string, input: RoleAssignment, self = false) {
    const t = this.db.for(ctx.tenantId);
    if (userId === ctx.userId && !self)
      throw new AppError('VALIDATION_FAILED', 'You can’t change your own role.');
    const [m, u] = await Promise.all([
      t.memberships.findOne({ userId }),
      t.users.findOne({ _id: userId }, { projection: { status: 1, displayName: 1, deletedAt: 1 } }),
    ]);
    if (!m || !u || u.deletedAt) throw notFound('Member');
    if (m.roleLock && !fromConsole(ctx)) throw consoleDecision();
    const next = await this.resolveRole(ctx, input, m);
    // Between member and guest nothing about admins changes, so this needs the people power.
    if (orgRoleOf(m) === 'guest' || (m.role === 'member' && next.role === 'member')) {
      const block = await this.peopleBlock(ctx, m, 'members.manage');
      if (block) throw forbidden(block);
    }
    if (next.role !== 'member' && u.status !== 'active')
      throw new AppError('VALIDATION_FAILED', 'Bring this person back before giving them a role.');
    const before = this.describeRole(m);
    const after = this.describeRole(next);
    const save = () => t.memberships.updateOne({ userId }, { $set: next });
    // An outside guest becomes a user, and takes a place.
    if (m.role === 'guest' && u.status === 'active')
      await this.limits.withUserSlot(ctx.tenantId, save);
    else await save();
    const wasAdmin = m.role === 'admin';
    const isAdmin = next.role === 'admin';
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action:
        !wasAdmin && isAdmin
          ? 'admin.promoted'
          : wasAdmin && !isAdmin
            ? 'admin.demoted'
            : wasAdmin
              ? 'admin.access_changed'
              : 'member.set_role',
      target: { type: 'user', id: userId },
      metadata: {
        name: u.displayName,
        ...(self ? { self: true } : {}),
        fields: [{ field: 'role', label: 'Role', before, after }],
      },
    });
    await this.changed(ctx.tenantId, userId);
  }

  /** Older apps' Super admins screen: the same rules as `assign`. */
  async set(ctx: TenantContext, userId: string, body: unknown): Promise<SuperAdminsOverview> {
    if (!tenantCan(ctx, 'admins.delegate')) throw forbidden('You can’t give admin roles.');
    const req = parse(SetSuperAdminSchema, body);
    await this.assign(
      ctx,
      userId,
      req.level === 'full'
        ? { role: 'super_admin' }
        : { role: 'admin', permissions: req.permissions },
    );
    return this.overview(ctx);
  }

  /** Back to a regular member: every admin power ends on their next request. */
  async remove(ctx: TenantContext, userId: string): Promise<SuperAdminsOverview> {
    if (!tenantCan(ctx, 'admins.delegate')) throw forbidden('You can’t change admin roles.');
    await this.assign(ctx, userId, { role: 'member' }, userId === ctx.userId);
    return this.overview(ctx);
  }

  /**
   * Hand the primary role to another super admin. The old primary stays a super admin, so
   * the workspace never loses its owner and nobody loses access by accident.
   */
  async makePrimary(ctx: TenantContext, userId: string): Promise<SuperAdminsOverview> {
    if (ctx.role !== 'owner')
      throw forbidden('Only the primary Super Admin can hand over the primary role.');
    if (userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You are already the primary Super Admin.');
    const t = this.db.for(ctx.tenantId);
    const [m, u] = await Promise.all([
      t.memberships.findOne({ userId }),
      t.users.findOne({ _id: userId }, { projection: { status: 1, displayName: 1 } }),
    ]);
    if (!m || !u) throw notFound('Member');
    // A primary Super Admin or a role the console fixed stays as the console left it.
    const mine = await t.memberships.findOne({ userId: ctx.userId });
    if (m.roleLock || mine?.roleLock) throw consoleDecision();
    if (u.status !== 'active' || m.adminAccess?.level !== 'full')
      throw new AppError(
        'VALIDATION_FAILED',
        'Make this person a Super Admin first, then hand over the primary role.',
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
            label: 'Primary Super Admin',
            before: 'Previous owner',
            after: u.displayName,
          },
        ],
      },
    });
    await this.changed(ctx.tenantId, userId);
    await this.changed(ctx.tenantId, ctx.userId);
    return this.overview({ ...ctx, role: 'admin', delegated: [...TENANT_PERMISSIONS] });
  }

  /** Every device of that person, and every admin screen, picks the change up at once. */
  async changed(tenantId: string, userId: string) {
    await this.sessions.invalidateMember(tenantId, userId);
    // Super admins get everything the organization was given; others follow the sharing.
    await this.engine.bump('override', tenantId);
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'access' });
    this.realtime.toTenant(tenantId, 'directory:updated', { userId });
  }
}
