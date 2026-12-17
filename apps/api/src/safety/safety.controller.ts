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
import { SafetyService } from './safety.service.js';
import { SafetyAdminService } from './safety-admin.service.js';

/** The person's own side of platform safety (docs/safety.md): standing, reports, appeals. */
@Controller('v1/safety')
export class SafetyController {
  constructor(private readonly safety: SafetyService) {}

  @Get('me')
  @UseGuards(AuthGuard)
  @Header('Cache-Control', 'no-store')
  me(@Ctx() ctx: TenantContext) {
    return this.safety.standing({ tenantId: ctx.tenantId, userId: ctx.userId });
  }

  @Post('reports')
  @UseGuards(AuthGuard)
  report(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.safety.report(ctx, body);
  }

  @Post('appeals')
  @UseGuards(AuthGuard)
  appeal(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.safety.appeal(ctx, body);
  }

  /** Signed out (banned or suspended people cannot sign in): email + case number, rate limited per IP. */
  @Post('appeals/public')
  @HttpCode(202)
  publicAppeal(@Body() body: unknown, @Req() req: Request) {
    return this.safety.publicAppeal(body, req.ip ?? null);
  }
}

/** Console → Platform safety. Every method checks the console permission itself. */
@Controller('v1/platform/safety')
@UseGuards(AuthGuard)
export class SafetyConsoleController {
  constructor(private readonly admin: SafetyAdminService) {}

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
    return this.admin.appeals(ctx, String(status ?? 'pending'));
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
