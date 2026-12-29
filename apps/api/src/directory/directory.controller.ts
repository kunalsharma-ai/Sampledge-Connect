import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { type Db, MongoServerError } from 'mongodb';
import { MONGO_DB } from '../database/database.module.js';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import {
  partnerApps,
  InviteMemberRequestSchema,
  type OrgRole,
  tenantCan,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AuthService, unusablePasswordHash, toUserSummary } from '../auth/auth.service.js';
import { meta } from '../auth/auth.controller.js';
import { MfaService } from '../auth/mfa.service.js';
import { BillingService } from '../billing/billing.service.js';
import { SessionService } from '../auth/session.service.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { PresenceService } from '../presence/presence.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NetworkService } from '../network/network.service.js';
import type { MembershipDoc } from '../database/documents.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { AccountManagementService } from '../workspace-admins/account-management.service.js';
import {
  WorkspaceAdminsService,
  mayManagePeople,
  seesRoles,
  shownRole,
} from '../workspace-admins/workspace-admins.service.js';
import { WorkspaceLimitsService } from '../workspace-admins/workspace-limits.service.js';

const UpdateMemberSchema = z.object({
  /** Older apps; the user directory sets roles with POST /v1/admin/people/:id/actions. */
  role: z.enum(['admin', 'member']).optional(),
  status: z.enum(['active', 'deactivated']).optional(),
});

@Controller('v1')
@UseGuards(AuthGuard)
export class DirectoryController {
  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly raw: Db,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly mfa: MfaService,
    private readonly billing: BillingService,
    private readonly networkTenant: NetworkTenant,
    private readonly network: NetworkService,
    private readonly auth: AuthService,
    private readonly presence: PresenceService,
    private readonly limits: WorkspaceLimitsService,
    private readonly admins: WorkspaceAdminsService,
    private readonly accounts: AccountManagementService,
    private readonly entitlements: EntitlementsService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get('me')
  async me(@Ctx() ctx: TenantContext) {
    const t = this.db.for(ctx.tenantId);
    const [user, tenant] = await Promise.all([
      t.users.findOne({ _id: ctx.userId }),
      this.db.tenants.findOne({ _id: ctx.tenantId }),
    ]);
    if (!user || !tenant) throw notFound('User');
    return {
      user: toUserSummary(user, ctx.role, { self: true }),
      tenant: {
        tenantId: tenant._id,
        slug: tenant.slug,
        name: tenant.name,
        plan: tenant.plan,
        branding: tenant.branding,
      },
      workspaceId: ctx.workspaceId,
      /** What your role may do here, as SampConnect allows it (docs/console-admin.md). */
      permissions: ctx.grants ?? [],
      deviceId: ctx.deviceId,
    };
  }

  /**
   * Employee directory with live presence, as the caller may see it: someone who hides their
   * presence from you comes back with `presence.status` null and no availability or quiet hours.
   */
  @Get('users')
  async list(@Ctx() ctx: TenantContext) {
    if (await this.networkTenant.isNetwork(ctx.tenantId)) {
      // Network: only you, your connections and people you share a conversation with.
      const rows = await this.network.directory(ctx);
      const views = await this.presence.viewsFor(
        ctx,
        rows.map((r) => r.userId),
      );
      return rows.map((r) => {
        const presence = views.get(r.userId) ?? null;
        const self = r.userId === ctx.userId;
        if (self || presence?.status) return { ...r, presence };
        const { dndSchedule: _hidden, ...rest } = r;
        return {
          ...rest,
          ...(r.userStatus
            ? { userStatus: { ...r.userStatus, availability: 'auto' as const } }
            : {}),
          presence,
        };
      });
    }
    const t = this.db.for(ctx.tenantId);
    // Guests cannot browse the directory. A partner's guest (e.g. the SampForce Console, docs/sampforce-partner.md →
    // Guests) sees just who they talk with: themselves and the people in their own chats, so names show.
    let only: string[] | null = null;
    if (!tenantCan(ctx, 'directory.read')) {
      const partnerGuest =
        ctx.role === 'guest' &&
        !!(await this.raw.collection('identity_links').findOne({
          tenantId: ctx.tenantId,
          // SampCrew's guests are its own support people, who see nobody.
          module: {
            $in: partnerApps()
              .map((a) => a.key)
              .filter((k) => k !== 'sampcrew'),
          },
          userId: ctx.userId,
        }));
      if (!partnerGuest) throw forbidden();
      const mine = await t.conversation_members.find({ userId: ctx.userId }).toArray();
      const peers = await t.conversation_members
        .find({ conversationId: { $in: mine.map((m) => m.conversationId) } })
        .toArray();
      only = [...new Set([ctx.userId, ...peers.map((p) => p.userId)])];
    }
    const [users, memberships] = await Promise.all([
      t.users
        .find(only ? { _id: { $in: only } } : {}, { sort: { displayName: 1 }, limit: 5000 })
        .toArray(),
      t.memberships.find({}).toArray(),
    ]);
    const roles = new Map(memberships.map((m) => [m.userId, m.role]));
    const superAdmins = new Set(memberships.filter((m) => m.adminAccess).map((m) => m.userId));
    const views = await this.presence.viewsFor(
      ctx,
      users.map((u) => u._id),
    );
    return users.map((u) => {
      const presence = views.get(u._id) ?? null;
      return {
        ...toUserSummary(u, shownRole(ctx, u._id, roles.get(u._id) ?? 'member'), {
          self: u._id === ctx.userId,
          showAvailability: !!presence?.status,
        }),
        ...(seesRoles(ctx) && superAdmins.has(u._id) ? { superAdmin: true } : {}),
        presence,
      };
    });
  }

  @Post('users')
  async invite(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() httpReq: Request) {
    if (!mayManagePeople(ctx, 'members.invite')) throw forbidden();
    const req = parse(InviteMemberRequestSchema, body);
    const guest = req.role === 'guest';
    const role = guest
      ? { role: 'guest' as const, adminAccess: null }
      : await this.admins.resolveRole(
          ctx,
          {
            role: req.role as OrgRole,
            permissions: req.permissions ?? [],
            groupIds: req.role === 'admin' ? (req.groupIds ?? null) : null,
          },
          null,
        );
    // An admin of chosen teams adds people to one of those teams, and only members.
    const team = tenantCan(ctx, 'members.invite') ? null : ctx.teams!.groupIds;
    if (team && (guest || !team.length))
      throw forbidden('You can only add members to the teams you manage.');
    const add = () => this.addPerson(ctx, req, role, team?.[0] ?? null);
    const person = await (guest ? add() : this.limits.withUserSlot(ctx.tenantId, add));
    // After the place is taken: sending waits for the mail server, and nobody else should.
    const invite = await this.invitations.create({
      tenantId: ctx.tenantId,
      userId: person.userId,
      invitedBy: { userId: ctx.userId, name: await this.myName(ctx) },
      ip: httpReq.ip ?? null,
    });
    return { ...person, invite };
  }

  private async addPerson(
    ctx: TenantContext,
    req: z.output<typeof InviteMemberRequestSchema>,
    role: Pick<MembershipDoc, 'role' | 'adminAccess'>,
    teamId: string | null,
  ) {
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    let user;
    try {
      user = await t.users.insertOne({
        email: req.email,
        passwordHash: await unusablePasswordHash(),
        displayName: req.displayName,
        title: req.title || null,
        ...(req.department ? { department: req.department } : {}),
        status: 'active',
        createdAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError('CONFLICT', 'A member with that email already exists');
      throw e;
    }
    await t.memberships.insertOne({
      userId: user._id,
      workspaceId: ctx.workspaceId,
      ...role,
      createdAt: now,
    });
    if (teamId) {
      await t.member_groups.updateOne({ _id: teamId }, { $addToSet: { memberIds: user._id } });
      await this.entitlements.bump('override', ctx.tenantId);
    }
    // New members join #general (the default public channel) automatically.
    const general = await t.conversations.findOne({
      workspaceId: ctx.workspaceId,
      kind: 'channel_public',
      name: 'general',
      deletedAt: null,
    });
    if (general && req.role !== 'guest') {
      await t.conversation_members.insertOne({
        conversationId: general._id,
        userId: user._id,
        role: 'member',
        joinedAt: now,
      });
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'member.invited',
      target: { type: 'user', id: user._id },
      metadata: {
        name: user.displayName,
        fields: [
          {
            field: 'role',
            label: 'Role',
            before: null,
            after: this.admins.describeRole(role),
          },
        ],
      },
    });
    void this.billing.syncSeats(ctx.tenantId);
    this.realtime.toTenant(ctx.tenantId, 'directory:updated', { userId: user._id });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'access' });
    return toUserSummary(user, role.role);
  }

  private async myName(ctx: TenantContext) {
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    return me?.displayName ?? 'Your administrator';
  }

  @Patch('users/:id')
  async update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    if (!mayManagePeople(ctx, 'members.manage')) throw forbidden();
    const req = parse(UpdateMemberSchema, body);
    if (id === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You cannot change your own role or status');
    const t = this.db.for(ctx.tenantId);
    const actor = { kind: 'workspace' as const, ctx, ip: null };
    const m = await this.admins.assertManages(ctx, id, 'members.manage');
    const current = await t.users.findOne({ _id: id }, { projection: { status: 1 } });
    // The same service as the user directory, so its rules, places and audit log apply here too.
    if (req.status && req.status !== current?.status)
      await this.accounts.act(actor, ctx.tenantId, id, {
        action: req.status === 'active' ? 'reactivate' : 'deactivate',
      });
    // This endpoint can't carry an admin's powers, so it never changes someone who is one already.
    if (req.role && !(req.role === 'admin' && m.role === 'admin'))
      await this.admins.assign(ctx, id, { role: req.role });
    const [user, now] = await Promise.all([
      t.users.findOne({ _id: id }),
      t.memberships.findOne({ userId: id }),
    ]);
    return toUserSummary(user!, now!.role);
  }

  /** For someone who lost their authenticator and recovery codes: they set it up again. */
  @Post('users/:id/mfa/reset')
  @HttpCode(204)
  async resetMfa(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    if (!mayManagePeople(ctx, 'members.manage')) throw forbidden();
    if (id === ctx.userId)
      throw new AppError(
        'VALIDATION_FAILED',
        'Turn off your own two-step verification in Settings',
      );
    await this.admins.assertManages(ctx, id, 'members.manage');
    await this.mfa.adminReset(ctx, id);
  }

  /** A temporary password; they choose their own at next sign-in. Shown to SampConnect too. */
  @Post('users/:id/password')
  @HttpCode(200)
  async resetPassword(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    // Nobody can take over the account of someone with more powers than they have.
    if (id !== ctx.userId) await this.admins.assertManages(ctx, id, 'members.manage');
    return this.auth.resetMemberPassword(ctx, id, body, meta(req));
  }

  /** Device management: own devices, or everyone's for admins (?all=true). */
  @Get('devices')
  async devices(@Ctx() ctx: TenantContext, @Query('all') all?: string) {
    const everyone = all === 'true';
    if (everyone && !tenantCan(ctx, 'devices.revoke.any')) throw forbidden();
    const rows = await this.db
      .for(ctx.tenantId)
      .devices.find(everyone ? {} : { userId: ctx.userId }, {
        sort: { lastSeenAt: -1 },
        limit: 1000,
      })
      .toArray();
    return rows.map((d) => ({
      sessionId: d._id,
      userId: d.userId,
      deviceId: d.deviceId,
      name: d.name,
      platform: d.platform,
      createdAt: d.createdAt.toISOString(),
      lastSeenAt: d.lastSeenAt.toISOString(),
      revokedAt: d.revokedAt?.toISOString() ?? null,
      current: d._id === ctx.sessionId,
    }));
  }

  @Delete('devices/:sessionId')
  @HttpCode(204)
  async revokeDevice(@Ctx() ctx: TenantContext, @Param('sessionId') sessionId: string) {
    const d = await this.db.for(ctx.tenantId).devices.findOne({ _id: sessionId });
    if (!d) throw notFound('Device');
    if (d.userId !== ctx.userId)
      await this.admins.assertManages(ctx, d.userId, 'devices.revoke.any');
    await this.sessions.revoke(
      ctx.tenantId,
      sessionId,
      d.userId === ctx.userId ? 'user_revoked' : 'admin_revoked',
    );
    this.realtime.disconnectSession(ctx.tenantId, d.userId, sessionId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'device.revoked',
      target: { type: 'device', id: sessionId },
      metadata: { userId: d.userId, device: d.name },
    });
  }

  @Get('audit-logs')
  async auditLogs(@Ctx() ctx: TenantContext, @Query('limit') limit?: string) {
    if (!tenantCan(ctx, 'audit.read')) throw forbidden();
    const rows = await this.audit.list(ctx.tenantId, Number(limit) || 100);
    return rows.map((r) => ({
      ...r,
      id: r._id,
      _id: undefined,
      tenantId: undefined,
      at: r.at.toISOString(),
    }));
  }
}
