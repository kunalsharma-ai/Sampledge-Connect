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
  UseGuards,
} from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AppError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SecurityAdmin } from './security-admin.service.js';
import { SecurityGate } from './security-gate.service.js';

type Q = Record<string, unknown>;

/** Everyone's own side, and the workspace's (docs/security.md → Roles). */
@Controller('v1/security')
@UseGuards(AuthGuard)
export class SecurityController {
  constructor(
    private readonly admin: SecurityAdmin,
    private readonly gate: SecurityGate,
  ) {}

  /** "Send anyway" under a low-risk warning. Nothing stronger comes with a token. */
  @Post('acknowledge')
  @HttpCode(200)
  async acknowledge(@Ctx() ctx: TenantContext, @Body() body: { token?: unknown }) {
    const token = body?.token;
    if (typeof token !== 'string' || !(await this.gate.acknowledge(ctx, token)))
      throw new AppError('CONFLICT', 'This warning is no longer valid. Send it again.');
    return { ok: true };
  }
  @Post('links/check')
  @HttpCode(200)
  check(@Ctx() ctx: TenantContext, @Body() body: { url?: unknown }) {
    return this.admin.lookUp(ctx, body?.url);
  }
  @Get('links/settings')
  @Header('Cache-Control', 'no-store')
  opening(@Ctx() ctx: TenantContext) {
    return this.admin.opening(ctx);
  }
  @Get('mine')
  @Header('Cache-Control', 'no-store')
  mine(@Ctx() ctx: TenantContext) {
    return this.admin.mine(ctx);
  }
  @Post('reports')
  report(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.report(ctx, body);
  }

  @Get('overview')
  @Header('Cache-Control', 'no-store')
  overview(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.admin.overview(ctx, 'workspace', q);
  }
  @Get('incidents')
  @Header('Cache-Control', 'no-store')
  incidents(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.admin.list(ctx, 'workspace', q);
  }
  @Get('incidents/:id')
  @Header('Cache-Control', 'no-store')
  incident(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.admin.one(ctx, 'workspace', id);
  }
  @Post('incidents/:id/decision')
  @HttpCode(200)
  decide(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.admin.decide(ctx, 'workspace', id, body);
  }
  @Get('policy')
  policy(@Ctx() ctx: TenantContext) {
    return this.admin.workspacePolicy(ctx);
  }
  @Put('policy')
  savePolicy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.saveWorkspacePolicy(ctx, body);
  }
}

/** Console → Security Command Center. The service checks the console permission in every call. */
@Controller('v1/platform/security')
@UseGuards(AuthGuard)
export class SecurityConsoleController {
  constructor(private readonly admin: SecurityAdmin) {}

  @Get('overview')
  @Header('Cache-Control', 'no-store')
  overview(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.admin.overview(ctx, 'platform', q);
  }
  @Get('incidents')
  @Header('Cache-Control', 'no-store')
  incidents(@Ctx() ctx: TenantContext, @Query() q: Q) {
    return this.admin.list(ctx, 'platform', q);
  }
  @Get('incidents/:id')
  @Header('Cache-Control', 'no-store')
  incident(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.admin.one(ctx, 'platform', id);
  }
  @Post('incidents/:id/decision')
  @HttpCode(200)
  decide(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.admin.decide(ctx, 'platform', id, body);
  }
  @Get('policy')
  policy(@Ctx() ctx: TenantContext) {
    return this.admin.platformPolicy(ctx);
  }
  @Put('policy')
  savePolicy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.savePlatformPolicy(ctx, body);
  }
  @Post('antivirus/check')
  @HttpCode(200)
  checkAntivirus(@Ctx() ctx: TenantContext) {
    return this.admin.checkAntivirus(ctx);
  }
  @Put('antivirus')
  requireAntivirus(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.admin.requireAntivirus(ctx, body);
  }
}
