import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { WorkspaceLimits, WorkspaceUsage } from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { notFound } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { AllocationHistory } from '../entitlements/allocation-history.service.js';
import { WorkspaceAdminsService } from './workspace-admins.service.js';
import { AccountManagementService } from './account-management.service.js';
import { WorkspaceLimitsService } from './workspace-limits.service.js';

/** What I may do here (menus on web and phone follow it). */
@Controller('v1/workspace')
@UseGuards(AuthGuard)
export class WorkspaceAccessController {
  constructor(private readonly admins: WorkspaceAdminsService) {}

  @Get('access')
  access(@Ctx() ctx: TenantContext) {
    return this.admins.access(ctx);
  }
}

/** What admins and members may do day to day, set by the organization's super admins. */
@Controller('v1/admin/role-permissions')
@UseGuards(AuthGuard)
export class RolePermissionsController {
  constructor(private readonly admins: WorkspaceAdminsService) {}

  @Get()
  get(@Ctx() ctx: TenantContext) {
    return this.admins.rolePermissions(ctx);
  }

  @Put()
  set(@Ctx() ctx: TenantContext, @Body() body: { rules?: unknown }) {
    return this.admins.setRolePermissions(ctx, body?.rules ?? null);
  }
}

/** People with admin powers. Newer apps use the user directory (/v1/admin/people). */
@Controller('v1/admin/super-admins')
@UseGuards(AuthGuard)
export class SuperAdminsController {
  constructor(private readonly admins: WorkspaceAdminsService) {}

  @Get()
  list(@Ctx() ctx: TenantContext) {
    return this.admins.overview(ctx);
  }

  @Put(':userId')
  set(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Body() body: unknown) {
    return this.admins.set(ctx, userId, body);
  }

  @Delete(':userId')
  remove(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.admins.remove(ctx, userId);
  }

  @Post(':userId/primary')
  @HttpCode(200)
  primary(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.admins.makePrimary(ctx, userId);
  }
}

/** Console → Organization: total users and integrations. */
@Controller('v1/platform/orgs/:tenantId/limits')
@UseGuards(AuthGuard)
export class PlatformLimitsController {
  constructor(
    private readonly limits: WorkspaceLimitsService,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
  ) {}

  @Get()
  async get(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
  ): Promise<{ limits: WorkspaceLimits; usage: WorkspaceUsage }> {
    await this.operators.assert(ctx, 'orgs.view');
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { _id: 1 } });
    if (!t) throw notFound('Organization');
    return { limits: await this.limits.get(tenantId), usage: await this.limits.usage(tenantId) };
  }

  @Put()
  async set(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
  ): Promise<{ limits: WorkspaceLimits; usage: WorkspaceUsage }> {
    await this.operators.assert(ctx, 'orgs.manage');
    const before = await this.limits.get(tenantId);
    const limits = await this.limits.set(tenantId, body);
    const fields = AllocationHistory.fieldDiff(before, limits);
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } });
    await this.platformAudit.record({
      ctx,
      action: 'platform.org_limits_changed',
      tenantId,
      target: { type: 'org', id: tenantId, label: t?.name ?? tenantId },
      metadata: { ...limits, fields },
      orgAction: 'tenant.limits_changed_by_platform',
    });
    // Every member's next request and every open admin screen pick the new limits up.
    this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'access' });
    if (
      fields.some((f) => f.field === 'grantedIntegrations' || f.field === 'allowedIntegrations')
    ) {
      this.realtime.toTenant(tenantId, 'tenant:updated', { area: 'integrations' });
      this.realtime.toTenant(tenantId, 'calendar:changed', { area: 'sync' });
    }
    return { limits, usage: await this.limits.usage(tenantId) };
  }
}

/** The organization's user directory (docs/hierarchy.md, docs/account-management.md). */
@Controller('v1/admin/people')
@UseGuards(AuthGuard)
export class WorkspacePeopleController {
  constructor(private readonly accounts: AccountManagementService) {}

  @Get()
  list(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.accounts.list({ kind: 'workspace', ctx, ip: req.ip ?? null }, ctx.tenantId);
  }

  @Post(':userId/actions')
  @HttpCode(200)
  act(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.accounts.act(
      { kind: 'workspace', ctx, ip: req.ip ?? null },
      ctx.tenantId,
      userId,
      body,
    );
  }

  @Get(':userId/activity')
  activity(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Req() req: Request) {
    return this.accounts.activity(
      { kind: 'workspace', ctx, ip: req.ip ?? null },
      ctx.tenantId,
      userId,
    );
  }

  /** Delete chats without touching the account (docs/account-management.md → Delete chats). */
  @Get(':userId/chats')
  chats(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Req() req: Request) {
    return this.accounts.chats(
      { kind: 'workspace', ctx, ip: req.ip ?? null },
      ctx.tenantId,
      userId,
    );
  }

  @Post(':userId/chats/delete')
  @HttpCode(200)
  deleteChats(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.accounts.deleteChats(
      { kind: 'workspace', ctx, ip: req.ip ?? null },
      ctx.tenantId,
      userId,
      body,
    );
  }

  @Delete(':userId')
  remove(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.accounts.remove(
      { kind: 'workspace', ctx, ip: req.ip ?? null },
      ctx.tenantId,
      userId,
      body,
    );
  }
}

/** Console → Organization → Owner & members: every account in one workspace. */
@Controller('v1/platform/orgs/:tenantId')
@UseGuards(AuthGuard)
export class PlatformPeopleController {
  constructor(private readonly accounts: AccountManagementService) {}

  @Get('accounts')
  list(@Ctx() ctx: TenantContext, @Param('tenantId') tenantId: string, @Req() req: Request) {
    return this.accounts.list({ kind: 'console', ctx, ip: req.ip ?? null }, tenantId);
  }

  @Post('accounts')
  create(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.accounts.create({ kind: 'console', ctx, ip: req.ip ?? null }, tenantId, body);
  }

  @Get('accounts/:userId')
  detail(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return this.accounts.consoleDetail(
      { kind: 'console', ctx, ip: req.ip ?? null },
      tenantId,
      userId,
    );
  }

  @Put('accounts/:userId/rules')
  rules(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.accounts.setRules(
      { kind: 'console', ctx, ip: req.ip ?? null },
      tenantId,
      userId,
      body,
    );
  }

  @Get('accounts/:userId/activity')
  activity(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return this.accounts.activity({ kind: 'console', ctx, ip: req.ip ?? null }, tenantId, userId);
  }

  @Get('accounts/:userId/sessions')
  sessions(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return this.accounts.sessionsOf({ kind: 'console', ctx, ip: req.ip ?? null }, tenantId, userId);
  }

  @Post('sessions/:sessionId/end')
  @HttpCode(200)
  endSession(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('sessionId') sessionId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.accounts.endSession(
      { kind: 'console', ctx, ip: req.ip ?? null },
      tenantId,
      sessionId,
      body,
    );
  }

  @Post('accounts/:userId/actions')
  @HttpCode(200)
  act(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.accounts.act({ kind: 'console', ctx, ip: req.ip ?? null }, tenantId, userId, body);
  }

  @Delete('accounts/:userId')
  remove(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.accounts.remove(
      { kind: 'console', ctx, ip: req.ip ?? null },
      tenantId,
      userId,
      body,
    );
  }

  @Post('owner')
  @HttpCode(200)
  owner(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.accounts.transferOwnership(
      { kind: 'console', ctx, ip: req.ip ?? null },
      tenantId,
      body,
    );
  }
}
