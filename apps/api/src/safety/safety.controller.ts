import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SAFETY_APPEAL_FILE_BYTES } from '@sampledge/contracts';
import { readRawBody } from '../common/raw-body.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import type { SafetyAppealFileDoc } from './store.js';
import { AccountStatusService } from './account-status.service.js';
import { SafetyAppeals } from './safety-appeals.service.js';
import { SafetyProtectionService } from './safety-protection.service.js';
import { SafetyReports } from './safety-reports.service.js';
import { SafetyService } from './safety.service.js';
import { SafetyAdminService } from './safety-admin.service.js';

/** The person's own side of platform safety (docs/safety.md): standing, reports, appeals. */
@Controller('v1/safety')
export class SafetyController {
  constructor(
    private readonly safety: SafetyService,
    private readonly appeals: SafetyAppeals,
    private readonly protection: SafetyProtectionService,
    private readonly statuses: AccountStatusService,
  ) {}

  /** Your Safety Matters: what was hidden from you, newest first. `new=1`: not dealt with yet. */
  @Get('notices')
  @UseGuards(AuthGuard)
  @Header('Cache-Control', 'no-store')
  async notices(@Ctx() ctx: TenantContext, @Query('new') fresh?: string) {
    return { items: await this.protection.notices(ctx, fresh === '1') };
  }

  /** Restricted accounts among the people you know; `ids`: also these, for an open profile. */
  @Get('statuses')
  @UseGuards(AuthGuard)
  @Header('Cache-Control', 'no-store')
  async accountStatuses(@Ctx() ctx: TenantContext, @Query('ids') ids?: string) {
    return {
      items: await this.statuses.list(
        ctx,
        String(ids ?? '')
          .split(',')
          .filter(Boolean),
      ),
    };
  }

  /** Dismiss, block, report, or both. */
  @Post('notices/:id')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  act(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.protection.act(ctx, id, body);
  }

  @Get('mine')
  @UseGuards(AuthGuard)
  @Header('Cache-Control', 'no-store')
  mySafety(@Ctx() ctx: TenantContext) {
    return this.protection.mySafety(ctx);
  }

  @Put('privacy')
  @UseGuards(AuthGuard)
  privacy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.protection.setPrivacy(ctx, body);
  }

  @Get('blocks')
  @UseGuards(AuthGuard)
  async blocks(@Ctx() ctx: TenantContext) {
    return { items: await this.protection.blocks(ctx) };
  }
  @Put('blocks/:userId')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  block(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.protection.block(ctx, userId);
  }
  @Delete('blocks/:userId')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  unblock(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.protection.unblock(ctx, userId);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @Header('Cache-Control', 'no-store')
  me(@Ctx() ctx: TenantContext) {
    return this.safety.standing({ tenantId: ctx.tenantId, userId: ctx.userId });
  }

  /** Acknowledge under a warning. */
  @Post('warnings/:id/acknowledge')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  acknowledge(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.safety.acknowledge({ tenantId: ctx.tenantId, userId: ctx.userId }, id);
  }

  @Post('reports')
  @UseGuards(AuthGuard)
  report(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.safety.report(ctx, body);
  }

  @Post('appeals')
  @UseGuards(AuthGuard)
  appeal(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.appeals.appeal(ctx, body);
  }

  /** Signed out (banned or suspended people cannot sign in): email + case number, rate limited per IP. */
  @Post('appeals/public')
  @HttpCode(202)
  publicAppeal(@Body() body: unknown, @Req() req: Request) {
    return this.appeals.publicAppeal(body, req.ip ?? null);
  }
}

/** `Authorization: Appeal <token>`: the appeal page of one locked account. */
const appealToken = (req: Request) => /^Appeal (\S+)$/.exec(req.headers.authorization ?? '')?.[1];

async function sendFile(
  res: Response,
  f: { file: Pick<SafetyAppealFileDoc, 'name' | 'type' | 'size'>; body: NodeJS.ReadableStream },
) {
  res
    .status(200)
    .type(f.file.type)
    .attachment(f.file.name)
    .set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Length': String(f.file.size),
    });
  f.body.on('error', () => res.destroy()).pipe(res);
}

/** The appeal page: works while the account is locked, with a token that opens nothing else. */
@Controller('v1/safety/portal')
export class SafetyPortalController {
  constructor(private readonly appeals: SafetyAppeals) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  open(@Req() req: Request) {
    return this.appeals.portal(appealToken(req), req.ip ?? null);
  }

  @Post('messages')
  @HttpCode(200)
  send(@Req() req: Request, @Body() body: unknown) {
    return this.appeals.sendFromPortal(appealToken(req), req.ip ?? null, body);
  }

  @Post('files')
  async upload(@Req() req: Request, @Query('name') name: string) {
    const token = appealToken(req);
    // Checked before the body is read, so strangers can't make the server take 10 MB.
    await this.appeals.portal(token, req.ip ?? null);
    return this.appeals.upload(
      token,
      req.ip ?? null,
      String(name ?? ''),
      await readRawBody(req, SAFETY_APPEAL_FILE_BYTES),
    );
  }

  @Get('files/:id')
  async file(@Req() req: Request, @Param('id') id: string, @Res() res: Response) {
    await sendFile(res, await this.appeals.openOwnFile(appealToken(req), req.ip ?? null, id));
  }
}

/** Console → Platform safety. Every method checks the console permission itself. */
@Controller('v1/platform/safety')
@UseGuards(AuthGuard)
export class SafetyConsoleController {
  constructor(
    private readonly admin: SafetyAdminService,
    private readonly reports: SafetyReports,
    private readonly appealFiles: SafetyAppeals,
    private readonly admins: PlatformAdmins,
  ) {}

  @Get('violations')
  @Header('Cache-Control', 'no-store')
  violations(@Ctx() ctx: TenantContext, @Query() q: Record<string, unknown>) {
    return this.reports.violations(ctx, q);
  }

  @Post('violations/:id/evidence')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  violationText(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.reports.violationText(ctx, id);
  }

  @Get('report')
  @Header('Cache-Control', 'no-store')
  report(@Ctx() ctx: TenantContext, @Query() q: Record<string, unknown>) {
    return this.reports.report(ctx, q);
  }

  @Get('report/export')
  async exportReport(
    @Ctx() ctx: TenantContext,
    @Query() { kind, ...q }: Record<string, unknown>,
    @Res() res: Response,
  ) {
    const k = kind === 'violations' ? 'violations' : 'summary';
    const body = await this.reports.export(ctx, k, q);
    res
      .status(200)
      .type('text/csv; charset=utf-8')
      .set('Cache-Control', 'no-store')
      .attachment(`sampconnect-safety-${k}-${new Date().toISOString().slice(0, 10)}.csv`)
      .send(body);
  }

  @Get('notifications')
  @Header('Cache-Control', 'no-store')
  notifications(@Ctx() ctx: TenantContext) {
    return this.reports.notifications(ctx);
  }

  @Get('appeals/files/:id')
  async appealFile(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    await this.admins.assert(ctx, 'safety.review');
    await sendFile(res, await this.appealFiles.openFile(id));
  }

  @Get('overview')
  @Header('Cache-Control', 'no-store')
  overview(@Ctx() ctx: TenantContext) {
    return this.admin.overview(ctx);
  }

  @Get('settings')
  @Header('Cache-Control', 'no-store')
  settings(@Ctx() ctx: TenantContext) {
    return this.admin.getSettings(ctx);
  }

  @Put('settings')
  setSettings(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.setSettings(ctx, body);
  }

  @Get('versions')
  versions(@Ctx() ctx: TenantContext) {
    return this.admin.versions(ctx);
  }

  @Get('terms')
  @Header('Cache-Control', 'no-store')
  terms(@Ctx() ctx: TenantContext, @Query() q: Record<string, unknown>) {
    return this.admin.terms(ctx, q);
  }

  @Post('terms')
  addTerm(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.addTerm(ctx, body);
  }

  @Post('terms/import')
  importTerms(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.importTerms(ctx, body);
  }

  @Get('terms/export')
  @Header('Cache-Control', 'no-store')
  async exportTerms(
    @Ctx() ctx: TenantContext,
    @Query('format') format: string,
    @Res() res: Response,
  ) {
    const f = format === 'json' ? 'json' : 'csv';
    const body = await this.admin.exportTerms(ctx, f);
    const day = new Date().toISOString().slice(0, 10);
    res
      .status(200)
      .type(f === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8')
      .attachment(`sampconnect-safety-terms-${day}.${f}`)
      .send(f === 'csv' ? '\ufeff' + body : body);
  }

  @Put('terms/:id')
  editTerm(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.admin.editTerm(ctx, id, body);
  }

  @Delete('terms/:id')
  @HttpCode(204)
  deleteTerm(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.admin.deleteTerm(ctx, id);
  }

  @Get('rules')
  rules(@Ctx() ctx: TenantContext) {
    return this.admin.rules(ctx);
  }

  @Post('rules')
  addRule(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.addRule(ctx, body);
  }

  @Put('rules/:id')
  editRule(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.admin.editRule(ctx, id, body);
  }

  @Delete('rules/:id')
  @HttpCode(204)
  deleteRule(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.admin.deleteRule(ctx, id);
  }

  @Get('allow')
  allow(@Ctx() ctx: TenantContext) {
    return this.admin.allowList(ctx);
  }

  @Post('allow')
  @HttpCode(204)
  addAllow(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.addAllow(ctx, body);
  }

  @Delete('allow/:id')
  @HttpCode(204)
  deleteAllow(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.admin.deleteAllow(ctx, id);
  }

  @Post('test')
  @HttpCode(200)
  test(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.test(ctx, body);
  }

  @Get('cases')
  @Header('Cache-Control', 'no-store')
  cases(@Ctx() ctx: TenantContext, @Query() q: Record<string, unknown>) {
    return this.admin.cases(ctx, q);
  }

  @Get('cases/:id')
  @Header('Cache-Control', 'no-store')
  caseDetail(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.admin.caseDetail(ctx, id);
  }

  @Post('cases/:id/evidence')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  evidence(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.admin.revealEvidence(ctx, id);
  }

  @Get('cases/:id/file')
  async caseFile(@Ctx() ctx: TenantContext, @Param('id') id: string, @Res() res: Response) {
    const { file, body } = await this.admin.openCaseMedia(ctx, id);
    await sendFile(res, {
      file: { name: file.fileName, type: file.mimeType, size: file.sizeBytes },
      body,
    });
  }

  @Post('cases/:id/action')
  @HttpCode(200)
  actOnCase(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.admin.actOnCase(ctx, id, body);
  }

  @Get('accounts')
  @Header('Cache-Control', 'no-store')
  accounts(@Ctx() ctx: TenantContext, @Query() q: Record<string, unknown>) {
    return this.admin.accounts(ctx, q);
  }

  @Get('accounts/find')
  @Header('Cache-Control', 'no-store')
  find(@Ctx() ctx: TenantContext, @Query('email') email: string) {
    return this.admin.findByEmail(ctx, String(email ?? ''));
  }

  @Get('accounts/:tenantId/:userId')
  @Header('Cache-Control', 'no-store')
  account(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
  ) {
    return this.admin.accountDetail(ctx, tenantId, userId);
  }

  @Post('accounts/:tenantId/:userId/announcement')
  @HttpCode(200)
  announce(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.admin.announce(ctx, tenantId, userId, body, req.ip ?? null);
  }

  @Post('accounts/:tenantId/:userId/action')
  @HttpCode(200)
  actOnAccount(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    return this.admin.actOnAccount(ctx, tenantId, userId, body);
  }

  @Get('appeals')
  @Header('Cache-Control', 'no-store')
  appeals(@Ctx() ctx: TenantContext, @Query('status') status: string) {
    return this.admin.appeals(ctx, String(status ?? 'open'));
  }

  @Post('appeals/:id/decision')
  @HttpCode(200)
  decide(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.admin.decideAppeal(ctx, id, body);
  }

  @Get('audit')
  @Header('Cache-Control', 'no-store')
  audit(@Ctx() ctx: TenantContext, @Query() q: Record<string, unknown>) {
    return this.admin.auditPage(ctx, q);
  }
}
