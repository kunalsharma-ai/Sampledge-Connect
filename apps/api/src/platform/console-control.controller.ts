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
import {
  CopyProtectionSchema,
  PasswordPolicySchema,
  type CopyProtection,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { copyProtection } from '../system/copy-protection.js';
import { passwordPolicy } from '../auth/password-policy.js';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { ConsoleOrgService } from './console-org.service.js';
import { ConsoleOverviewService } from './console-overview.service.js';
import { PlatformAdmins } from './platform-admins.js';
import { PlatformAudit } from './platform-audit.service.js';
import { PlatformService } from './platform.service.js';
import { PreviewService } from './preview.service.js';

const ip = (req: Request) => req.ip ?? null;
const sendCsv = (res: Response, name: string, body: string) =>
  res
    .status(200)
    .type('text/csv; charset=utf-8')
    .attachment(`sampconnect-${name}-${new Date().toISOString().slice(0, 10)}.csv`)
    .send('\ufeff' + body);

/**
 * Full control of client organizations (docs/console-control.md). Every service method checks the
 * Console Admin's right itself; accounts are in PlatformPeopleController, features in
 * EntitlementsPlatformController.
 */
@Controller('v1/platform')
@UseGuards(AuthGuard)
export class ConsoleControlController {
  constructor(
    private readonly platform: PlatformService,
    private readonly orgs: ConsoleOrgService,
    private readonly dashboard: ConsoleOverviewService,
    private readonly previews: PreviewService,
    private readonly operators: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
  ) {}

  @Post('orgs/:tenantId/terminate')
  @HttpCode(200)
  terminate(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.platform.terminate(ctx, tenantId, body, ip(req));
  }

  @Post('orgs/:tenantId/reinstate')
  @HttpCode(200)
  reinstate(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.platform.reinstate(ctx, tenantId, body, ip(req));
  }

  @Post('orgs/:tenantId/lockdown')
  @HttpCode(200)
  lockdown(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.platform.lockdown(ctx, tenantId, body, ip(req));
  }

  @Patch('orgs/:tenantId/client')
  client(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.platform.updateClient(ctx, tenantId, body, ip(req));
  }

  @Post('orgs/:tenantId/reset-settings')
  @HttpCode(200)
  reset(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.orgs.reset(ctx, tenantId, body, ip(req));
  }

  @Get('orgs/:tenantId/rules')
  rules(@Ctx() ctx: TenantContext, @Param('tenantId') tenantId: string) {
    return this.orgs.rules(ctx, tenantId);
  }

  @Put('orgs/:tenantId/rules')
  setRules(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.orgs.setRules(ctx, tenantId, body, ip(req));
  }

  @Get('orgs/:tenantId/security')
  security(@Ctx() ctx: TenantContext, @Param('tenantId') tenantId: string) {
    return this.orgs.security(ctx, tenantId);
  }

  @Put('orgs/:tenantId/sign-in')
  setSignIn(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.orgs.setSignIn(ctx, tenantId, body, ip(req));
  }

  @Post('orgs/:tenantId/sessions/end-all')
  @HttpCode(200)
  endAll(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.orgs.endAllSessions(ctx, tenantId, body, ip(req));
  }

  @Get('orgs/:tenantId/structure')
  structure(@Ctx() ctx: TenantContext, @Param('tenantId') tenantId: string) {
    return this.orgs.structure(ctx, tenantId);
  }

  @Post('orgs/:tenantId/teams')
  addTeam(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.orgs.saveTeam(ctx, tenantId, null, body, ip(req));
  }

  @Put('orgs/:tenantId/teams/:teamId')
  saveTeam(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('teamId') teamId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.orgs.saveTeam(ctx, tenantId, teamId, body, ip(req));
  }

  @Delete('orgs/:tenantId/teams/:teamId')
  removeTeam(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('teamId') teamId: string,
    @Req() req: Request,
  ) {
    return this.orgs.removeTeam(ctx, tenantId, teamId, ip(req));
  }

  @Post('orgs/:tenantId/teams/:teamId/restore')
  @HttpCode(200)
  restoreTeam(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('teamId') teamId: string,
    @Req() req: Request,
  ) {
    return this.orgs.restoreTeam(ctx, tenantId, teamId, ip(req));
  }

  @Post('orgs/:tenantId/chats/:chatId')
  @HttpCode(200)
  chat(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('chatId') chatId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.orgs.chat(ctx, tenantId, chatId, body, ip(req));
  }

  @Post('orgs/:tenantId/subscription')
  @HttpCode(200)
  subscription(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.orgs.subscription(ctx, tenantId, body, ip(req));
  }

  @Post('orgs/:tenantId/preview')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  preview(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.previews.start(ctx, tenantId, body, ip(req));
  }

  @Get('control-overview')
  overview(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.dashboard.overview(ctx, q);
  }

  @Get('exports/organizations')
  @Header('Cache-Control', 'no-store')
  async exportOrgs(@Ctx() ctx: TenantContext, @Req() req: Request, @Res() res: Response) {
    sendCsv(res, 'organizations', await this.dashboard.exportOrgs(ctx, ip(req)));
  }

  @Get('exports/users')
  @Header('Cache-Control', 'no-store')
  async exportUsers(
    @Ctx() ctx: TenantContext,
    @Query('tenantId') tenantId: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    sendCsv(res, 'users', await this.dashboard.exportUsers(ctx, tenantId || null, ip(req)));
  }

  @Get('audit/export')
  @Header('Cache-Control', 'no-store')
  async exportAudit(
    @Ctx() ctx: TenantContext,
    @Query() q: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    await this.operators.assert(ctx, 'audit.view');
    sendCsv(res, 'console-audit', await this.audit.exportCsv(ctx, q, ip(req)));
  }

  /** Checks that nothing in the console's own log was changed or removed. */
  @Get('audit/verify')
  async verifyAudit(@Ctx() ctx: TenantContext) {
    await this.operators.assert(ctx, 'audit.view');
    return this.audit.verify();
  }

  @Get('password-policy')
  async passwordPolicy(@Ctx() ctx: TenantContext) {
    await this.operators.assert(ctx, 'orgs.view');
    return passwordPolicy(this.db);
  }

  /** Applies whenever someone chooses a password from now on; nobody is signed out. */
  @Put('password-policy')
  async setPasswordPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    await this.operators.assert(ctx, 'permissions.manage');
    const next = parse(PasswordPolicySchema, body);
    const before = await passwordPolicy(this.db);
    await this.db.platformSettings.updateOne(
      { _id: 'password_policy' },
      { $set: { passwordPolicy: next, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.permissions_password_policy_changed',
      metadata: { before, after: next },
      ip: ip(req),
    });
    return next;
  }

  /** Copying limited to messages (docs/copy-protection.md). */
  @Get('copy-protection')
  async copyProtection(@Ctx() ctx: TenantContext): Promise<CopyProtection> {
    await this.operators.assert(ctx, 'orgs.view');
    return { on: await copyProtection(this.db) };
  }

  /** Every open app follows at once. */
  @Put('copy-protection')
  async setCopyProtection(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    await this.operators.assert(ctx, 'system.manage');
    const next = parse(CopyProtectionSchema, body);
    const before = { on: await copyProtection(this.db) };
    await this.db.platformSettings.updateOne(
      { _id: 'copy-protection' },
      { $set: { copyProtection: next.on, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.system_copy_protection_changed',
      metadata: { before, after: next },
      ip: ip(req),
    });
    this.realtime.toEveryone('system:changed', { copyProtection: next.on });
    return next;
  }
}

/** The preview window's own two calls (docs/console-control.md → Preview). */
@Controller('v1/auth/preview')
export class PreviewController {
  constructor(private readonly previews: PreviewService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  open(@Body() body: unknown) {
    return this.previews.open(body);
  }

  @Post('end')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  end(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.previews.end(ctx, ip(req));
  }
}
