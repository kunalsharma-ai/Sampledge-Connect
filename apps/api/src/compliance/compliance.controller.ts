import {
  Body,
  Controller,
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
import { z } from 'zod';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { ComplianceAccess } from './access.service.js';
import { BackupsService } from './backups.service.js';
import { ComplianceService } from './compliance.service.js';
import { EvidenceService } from './evidence.service.js';
import { LegalHoldsService } from './holds.service.js';
import { KeyVault } from './key-vault.service.js';
import { LegalRequestsService } from './legal-requests.service.js';

const ip = (req: Request) => req.ip ?? null;

/** Security & Compliance for a workspace (docs/compliance.md). Members never get past the checks. */
@Controller('v1/compliance')
@UseGuards(AuthGuard)
export class ComplianceController {
  constructor(
    private readonly access: ComplianceAccess,
    private readonly compliance: ComplianceService,
    private readonly holds: LegalHoldsService,
    private readonly backups: BackupsService,
    private readonly evidence: EvidenceService,
  ) {}

  @Get('me')
  me(@Ctx() ctx: TenantContext) {
    return this.access.me(ctx);
  }

  @Get('overview')
  overview(@Ctx() ctx: TenantContext) {
    return this.compliance.overview(ctx);
  }

  // People & roles
  @Get('grants')
  grants(@Ctx() ctx: TenantContext) {
    return this.access.listGrants(ctx);
  }
  @Put('grants/:userId')
  setGrant(
    @Ctx() ctx: TenantContext,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.access.setGrant(ctx, userId, body, ip(req));
  }

  // Retention
  @Get('retention')
  async retention(@Ctx() ctx: TenantContext) {
    await this.access.assert(ctx, 'compliance.view');
    return this.access.policy(ctx.tenantId);
  }
  @Put('retention')
  setRetention(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.access.setPolicy(ctx, body, ip(req));
  }

  // Legal holds
  @Get('holds')
  listHolds(@Ctx() ctx: TenantContext) {
    return this.holds.list(ctx);
  }
  @Post('holds')
  createHold(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.holds.create(ctx, body, ip(req));
  }
  @Post('holds/:id/release')
  @HttpCode(200)
  releaseHold(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.holds.release(ctx, id, body, ip(req));
  }

  // Encryption keys
  @Get('keys')
  keys(@Ctx() ctx: TenantContext) {
    return this.compliance.keys(ctx);
  }
  @Post('keys/rotate')
  @HttpCode(200)
  rotate(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.compliance.rotateKey(ctx, ip(req));
  }

  // Backups & restore
  @Get('backups')
  listBackups(@Ctx() ctx: TenantContext) {
    return this.backups.list(ctx);
  }
  @Post('backups')
  runBackup(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    const { kind } = parse(
      z.object({ kind: z.enum(['full', 'incremental']).default('full') }),
      body ?? {},
    );
    return this.backups.runNow(ctx, kind, ip(req));
  }
  @Post('backups/:id/verify')
  @HttpCode(200)
  verifyBackup(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.backups.verifyAs(ctx, id, ip(req));
  }
  @Post('restore')
  @HttpCode(200)
  restore(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.backups.restore(ctx, body, ip(req));
  }

  // Evidence exports
  @Get('exports')
  listExports(@Ctx() ctx: TenantContext) {
    return this.evidence.list(ctx);
  }
  @Post('exports')
  createExport(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.evidence.create(ctx, body, ip(req));
  }
  @Post('exports/:id/decision')
  @HttpCode(200)
  decide(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.evidence.decide(ctx, id, body, ip(req));
  }
  @Post('exports/:id/cancel')
  @HttpCode(200)
  cancel(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.evidence.cancel(ctx, id, ip(req));
  }
  @Get('exports/:id/download')
  @Header('Cache-Control', 'no-store')
  async download(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const out = await this.evidence.download(ctx, id, ip(req));
    res.status(200).type('application/zip').attachment(out.fileName);
    if (out.sha256) res.setHeader('X-Content-SHA256', out.sha256);
    out.stream.on('error', () => res.destroy());
    out.stream.pipe(res);
  }

  // Audit
  @Get('audit')
  audit(@Ctx() ctx: TenantContext, @Query('before') before?: string, @Query('q') q?: string) {
    return this.compliance.auditPage(ctx, before, q);
  }
  @Post('audit/verify')
  @HttpCode(200)
  verifyAudit(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.compliance.verifyAudit(ctx, ip(req));
  }

  // Incidents
  @Get('incidents')
  incidents(@Ctx() ctx: TenantContext) {
    return this.compliance.incidents(ctx);
  }
  @Post('incidents')
  createIncident(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.compliance.createIncident(ctx, body, ip(req));
  }
  @Put('incidents/:id')
  updateIncident(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.compliance.updateIncident(ctx, id, body, ip(req));
  }
}

/** Anyone holding a pack can check it: SampConnect's public evidence key and a verifier. */
@Controller('v1/evidence')
export class EvidencePublicController {
  constructor(
    private readonly vault: KeyVault,
    private readonly evidence: EvidenceService,
  ) {}

  @Get('public-key')
  publicKey() {
    return this.vault.evidencePublicKey();
  }

  @Post('verify')
  @HttpCode(200)
  verify(@Body() body: unknown) {
    const b = parse(
      z.object({
        manifest: z.string().min(2).max(5_000_000),
        signature: z.string().min(10).max(500),
      }),
      body,
    );
    return this.evidence.verify(b.manifest, b.signature);
  }
}

/** Console: legal requests from authorities (docs/compliance.md → Requests from authorities). */
@Controller('v1/platform/legal')
@UseGuards(AuthGuard)
export class PlatformLegalController {
  constructor(private readonly legal: LegalRequestsService) {}

  @Get('me')
  async me(@Ctx() ctx: TenantContext) {
    return { roles: await this.legal.legalRoles(ctx) };
  }
  @Get('people')
  people(@Ctx() ctx: TenantContext) {
    return this.legal.listGrants(ctx);
  }
  @Put('people/:tenantId/:userId')
  setPerson(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.legal.setGrant(ctx, tenantId, userId, body, ip(req));
  }
  @Get('requests')
  list(@Ctx() ctx: TenantContext) {
    return this.legal.list(ctx);
  }
  @Post('requests')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.legal.create(ctx, body, ip(req));
  }
  @Get('requests/:id')
  get(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.legal.get(ctx, id);
  }
  @Post('requests/:id/validate')
  @HttpCode(200)
  validate(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.legal.validate(ctx, id, body, ip(req));
  }
  @Post('requests/:id/decision')
  @HttpCode(200)
  decide(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.legal.decide(ctx, id, body, ip(req));
  }
  @Post('requests/:id/close')
  @HttpCode(200)
  close(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.legal.close(ctx, id, body ?? {}, ip(req));
  }
  @Get('requests/:id/download')
  @Header('Cache-Control', 'no-store')
  async download(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const out = await this.legal.download(ctx, id, ip(req));
    res.status(200).type('application/zip').attachment(out.fileName);
    if (out.sha256) res.setHeader('X-Content-SHA256', out.sha256);
    out.stream.on('error', () => res.destroy());
    out.stream.pipe(res);
  }
}
