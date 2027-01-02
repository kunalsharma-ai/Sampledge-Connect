import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { DELEGABLE_PERMISSIONS, tenantCan } from '@sampledge/contracts';
import { meta } from '../auth/auth.controller.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { SampledgeAccounts } from '../auth/sampledge-accounts.service.js';
import { SessionService } from '../auth/session.service.js';
import { BillingService } from '../billing/billing.service.js';
import { forbidden, notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { InvitationsService } from './invitations.service.js';

/** The activation page: no sign-in, the emailed link is the proof. */
@Controller('v1/auth/invitation')
export class InvitationLinkController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly sampledge: SampledgeAccounts,
  ) {}

  @Post()
  @HttpCode(200)
  async preview(@Body() body: unknown, @Req() req: Request) {
    const p = await this.invitations.preview(body, meta(req));
    return { ...p, sampledge: p.sampledge && (await this.sampledge.enabled()) };
  }

  @Post('accept')
  @HttpCode(200)
  accept(@Body() body: unknown, @Req() req: Request) {
    return this.invitations.accept(body, meta(req));
  }

  @Post('renew')
  @HttpCode(200)
  renew(@Body() body: unknown, @Req() req: Request) {
    return this.invitations.renew(body, meta(req));
  }
}

/** Open invitations of an organization, for whoever may invite people there. */
@Controller('v1/admin/invitations')
@UseGuards(AuthGuard)
export class InvitationsController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly db: TenantDb,
    private readonly sessions: SessionService,
    private readonly billing: BillingService,
  ) {}

  /**
   * Like changing an account: nobody handles the invitation of someone with more powers. The
   * link can be shown when email is down, so this also keeps anyone from taking such an account.
   */
  private async guard(ctx: TenantContext, userId: string) {
    if (!tenantCan(ctx, 'members.invite')) throw forbidden();
    const m = await this.db.for(ctx.tenantId).memberships.findOne({ userId });
    if (!m) throw notFound('Person');
    if (ctx.role === 'owner') return;
    const theirs =
      m.role === 'owner' || m.adminAccess?.level === 'full'
        ? DELEGABLE_PERMISSIONS
        : (m.adminAccess?.permissions ?? []);
    if (m.role === 'owner' || !theirs.every((p) => tenantCan(ctx, p)))
      throw forbidden('This person will have powers you don’t have.');
  }

  private async name(ctx: TenantContext) {
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    return u?.displayName ?? 'Your administrator';
  }

  @Get()
  list(@Ctx() ctx: TenantContext) {
    if (!tenantCan(ctx, 'members.invite') && !tenantCan(ctx, 'members.manage')) throw forbidden();
    return this.invitations.list(ctx.tenantId);
  }

  @Post(':userId/resend')
  @HttpCode(200)
  async resend(@Ctx() ctx: TenantContext, @Param('userId') id: string, @Req() req: Request) {
    await this.guard(ctx, id);
    return this.invitations.resend(
      ctx.tenantId,
      id,
      { userId: ctx.userId, name: await this.name(ctx) },
      req.ip ?? null,
    );
  }

  /** Cancels the invitation and deactivates the account, which frees its place. */
  @Post(':userId/revoke')
  @HttpCode(200)
  async revoke(@Ctx() ctx: TenantContext, @Param('userId') id: string, @Req() req: Request) {
    await this.guard(ctx, id);
    const m = await this.db.for(ctx.tenantId).memberships.findOne({ userId: id });
    if (m?.role === 'owner') throw forbidden();
    const r = await this.invitations.revoke(ctx.tenantId, id, ctx.userId, req.ip ?? null);
    await this.sessions.invalidateMember(ctx.tenantId, id);
    void this.billing.syncSeats(ctx.tenantId);
    return r;
  }
}

/** The same for the Console Admin: client organizations, and the console's own team. */
@Controller('v1/platform/orgs/:tenantId/invitations')
@UseGuards(AuthGuard)
export class PlatformInvitationsController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly billing: BillingService,
  ) {}

  private async guard(ctx: TenantContext, tenantId: string, change: boolean) {
    const own = tenantId === (await this.admins.consoleId());
    await this.admins.assert(ctx, own ? 'admins.manage' : change ? 'orgs.manage' : 'orgs.view');
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
    if (!t) throw notFound('Organization');
    return t.name;
  }

  @Get()
  async list(@Ctx() ctx: TenantContext, @Param('tenantId') tenantId: string) {
    await this.guard(ctx, tenantId, false);
    return this.invitations.list(tenantId);
  }

  @Post(':userId/resend')
  @HttpCode(200)
  async resend(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') id: string,
    @Req() req: Request,
  ) {
    const org = await this.guard(ctx, tenantId, true);
    const me = await this.db.for(ctx.tenantId).users.findOne({ _id: ctx.userId });
    const r = await this.invitations.resend(
      tenantId,
      id,
      { userId: null, name: me?.displayName ?? 'SampConnect' },
      req.ip ?? null,
    );
    await this.audit.record({
      ctx,
      action: 'platform.org_invitation_resent',
      tenantId,
      target: { type: 'person', id, label: `${r.invitation.name} (${org})` },
      metadata: { emailed: r.emailed },
      ip: req.ip ?? null,
    });
    return r;
  }

  @Post(':userId/revoke')
  @HttpCode(200)
  async revoke(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') id: string,
    @Req() req: Request,
  ) {
    const org = await this.guard(ctx, tenantId, true);
    const r = await this.invitations.revoke(tenantId, id, null, req.ip ?? null);
    void this.billing.syncSeats(tenantId);
    await this.audit.record({
      ctx,
      action: 'platform.org_invitation_revoked',
      tenantId,
      target: { type: 'person', id, label: `${r.name} (${org})` },
      ip: req.ip ?? null,
    });
    return r;
  }
}
