import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { TenantContext } from '../common/tenant-context.js';
import { AppError } from '../common/errors.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { BillingService } from '../billing/billing.service.js';
import { PlatformAdmins } from './platform-admins.js';
import { PlatformAdminsService } from './platform-admins.service.js';
import { PlatformAudit } from './platform-audit.service.js';
import { PlatformService } from './platform.service.js';
import { SystemNoticesService } from '../system/system-notices.service.js';
import { HealthAlertsService } from '../health/health-alerts.service.js';
import { HealthHistoryService } from '../health/health-history.service.js';
import { PlatformControlService } from './platform-control.service.js';

const ip = (req: Request) => req.ip ?? null;

/**
 * The SampConnect Console API (docs/console-admin.md). Every route checks the caller's
 * platform role; Network moderation, the plan catalog and platform integrations keep their
 * existing routes under /v1/platform/network, /v1/platform/billing and /v1/platform/integrations.
 */
@Controller('v1/platform')
@UseGuards(AuthGuard)
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly admins: PlatformAdminsService,
    private readonly operators: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly billing: BillingService,
    private readonly control: PlatformControlService,
    private readonly healthHistory: HealthHistoryService,
    private readonly healthAlerts: HealthAlertsService,
    private readonly notices: SystemNoticesService,
  ) {}

  // What each role may do: the default for every organization, and per organization.
  @Get('permissions')
  permissions(@Ctx() ctx: TenantContext) {
    return this.control.defaults(ctx);
  }

  @Put('permissions')
  setPermissions(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.control.setDefaults(ctx, body, ip(req));
  }

  @Get('orgs/:id/permissions')
  orgPermissions(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.control.orgPermissions(ctx, id);
  }

  @Put('orgs/:id/permissions')
  setOrgPermissions(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.control.setOrgPermissions(ctx, id, body, ip(req));
  }

  /** Signs the person out everywhere; their next sign-in asks for a new password. */
  @Post('orgs/:id/people/:userId/password-reset')
  @HttpCode(200)
  forceReset(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return this.control.forcePasswordReset(ctx, id, userId, {
      ip: ip(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  // Every organization's activity in one place.
  @Get('activity')
  activity(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.control.activity(ctx, q);
  }

  @Get('activity/export')
  @Header('Cache-Control', 'no-store')
  async exportActivity(
    @Ctx() ctx: TenantContext,
    @Query() q: Record<string, unknown>,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const csv = await this.control.exportCsv(ctx, q, ip(req));
    res
      .status(200)
      .type('text/csv; charset=utf-8')
      .attachment(`sampconnect-activity-${new Date().toISOString().slice(0, 10)}.csv`)
      .send('\ufeff' + csv);
  }

  @Get('activity/retention')
  retention(@Ctx() ctx: TenantContext) {
    return this.control.retention(ctx);
  }

  @Put('activity/retention')
  setRetention(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.control.setRetention(ctx, body, ip(req));
  }

  @Get('me')
  me(@Ctx() ctx: TenantContext) {
    return this.admins.me(ctx);
  }

  /**
   * Same answer as GET me, but "not a Console Admin" is a normal 200 `{ me: null }` instead of
   * a 403, so every workspace load doesn't log a failed request in the browser.
   */
  @Get('standing')
  async standing(@Ctx() ctx: TenantContext) {
    try {
      return { me: await this.admins.me(ctx) };
    } catch (e) {
      if (e instanceof AppError && e.code === 'FORBIDDEN') return { me: null };
      throw e;
    }
  }

  @Get('overview')
  overview(@Ctx() ctx: TenantContext) {
    return this.platform.overview(ctx);
  }

  /** System health over time (docs/monitoring.md): counts and times only. */
  @Get('health/history')
  healthOverTime(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.healthHistory.history(ctx, q);
  }

  /** Health alerts (docs/monitoring.md): problems now and before, the rules and who is told. */
  @Get('health/alerts')
  alerts(@Ctx() ctx: TenantContext) {
    return this.healthAlerts.view(ctx);
  }

  @Put('health/alerts')
  setAlerts(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.healthAlerts.set(ctx, body, req.ip ?? null);
  }

  /** "I'm on it": other admins see who is looking at the problem. */
  @Post('health/alerts/:id/take')
  @HttpCode(200)
  takeAlert(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.healthAlerts.take(ctx, id, req.ip ?? null);
  }

  /** An example email to yourself. */
  @Post('health/alerts/test')
  @HttpCode(200)
  testAlert(@Ctx() ctx: TenantContext) {
    return this.healthAlerts.test(ctx);
  }

  /** Maintenance mode and announcements (docs/maintenance.md). */
  @Get('notices')
  systemNotices(@Ctx() ctx: TenantContext) {
    return this.notices.view(ctx);
  }

  @Put('notices/maintenance')
  setMaintenance(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.notices.setMaintenance(ctx, body, ip(req));
  }

  @Post('notices/announcements')
  addAnnouncement(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.notices.saveAnnouncement(ctx, null, body, ip(req));
  }

  @Put('notices/announcements/:id')
  changeAnnouncement(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.notices.saveAnnouncement(ctx, id, body, ip(req));
  }

  @Delete('notices/announcements/:id')
  deleteAnnouncement(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.notices.deleteAnnouncement(ctx, id, ip(req));
  }

  @Get('orgs')
  orgs(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.platform.list(ctx, q);
  }

  @Post('orgs')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.platform.create(ctx, body, ip(req));
  }

  @Post('clients')
  createClient(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.platform.createClient(ctx, body, ip(req));
  }

  @Post('orgs/:tenantId/owner-invite')
  @HttpCode(200)
  ownerInvite(@Ctx() ctx: TenantContext, @Param('tenantId') id: string, @Req() req: Request) {
    return this.platform.resendOwnerInvite(ctx, id, ip(req));
  }

  @Get('signup-policy')
  signupPolicy(@Ctx() ctx: TenantContext) {
    return this.platform.signupPolicy(ctx);
  }

  @Put('signup-policy')
  setSignupPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.platform.setSignupPolicy(ctx, body, ip(req));
  }

  @Get('orgs/:tenantId')
  org(@Ctx() ctx: TenantContext, @Param('tenantId') id: string) {
    return this.platform.detail(ctx, id);
  }

  @Patch('orgs/:tenantId')
  rename(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.platform.rename(ctx, id, body, ip(req));
  }

  @Get('orgs/:tenantId/support')
  support(@Ctx() ctx: TenantContext, @Param('tenantId') id: string, @Req() req: Request) {
    return this.platform.support(ctx, id, ip(req));
  }

  @Post('orgs/:tenantId/suspend')
  @HttpCode(200)
  suspend(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.platform.suspend(ctx, id, body, ip(req));
  }

  @Post('orgs/:tenantId/reactivate')
  @HttpCode(200)
  reactivate(@Ctx() ctx: TenantContext, @Param('tenantId') id: string, @Req() req: Request) {
    return this.platform.reactivate(ctx, id, ip(req));
  }

  @Post('orgs/:tenantId/deletion')
  @HttpCode(200)
  scheduleDeletion(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.platform.scheduleDeletion(ctx, id, body, ip(req));
  }

  @Delete('orgs/:tenantId/deletion')
  cancelDeletion(@Ctx() ctx: TenantContext, @Param('tenantId') id: string, @Req() req: Request) {
    return this.platform.cancelDeletion(ctx, id, ip(req));
  }

  /** Same as PUT /v1/platform/billing/tenants/:tenantId, under the console's paths. */
  @Put('orgs/:tenantId/plan')
  plan(@Ctx() ctx: TenantContext, @Param('tenantId') id: string, @Body() body: unknown) {
    return this.billing.assign(ctx, id, body);
  }

  @Get('admins')
  list(@Ctx() ctx: TenantContext) {
    return this.admins.list(ctx);
  }

  @Get('accounts')
  accounts(@Ctx() ctx: TenantContext, @Query('q') q: string) {
    return this.admins.accounts(ctx, q);
  }

  @Post('admins/console')
  createConsoleAdmin(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admins.createConsoleAdmin(ctx, body);
  }

  @Post('admins')
  add(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admins.add(ctx, body);
  }

  @Patch('admins/:adminId')
  setRole(@Ctx() ctx: TenantContext, @Param('adminId') id: string, @Body() body: unknown) {
    return this.admins.setRole(ctx, id, body);
  }

  @Delete('admins/:adminId')
  async remove(@Ctx() ctx: TenantContext, @Param('adminId') id: string) {
    await this.admins.remove(ctx, id);
    return { removed: true };
  }

  @Get('audit')
  async auditLog(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    await this.operators.assert(ctx, 'audit.view');
    return this.audit.page(q);
  }

  @Get('health')
  async health(@Ctx() ctx: TenantContext) {
    await this.operators.assert(ctx, 'overview.view');
    return this.platform.health();
  }
}
