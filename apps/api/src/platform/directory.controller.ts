import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { PlatformDirectoryService } from './directory.service.js';

/** Super admin dashboard and "Users & identity" (docs/entitlements.md). */
@Controller('v1/platform')
@UseGuards(AuthGuard)
export class PlatformDirectoryController {
  constructor(private readonly directory: PlatformDirectoryService) {}

  @Get('dashboard')
  dashboard(@Ctx() ctx: TenantContext) {
    return this.directory.dashboard(ctx);
  }

  @Get('people')
  people(@Ctx() ctx: TenantContext, @Query() q: unknown) {
    return this.directory.people(ctx, q);
  }

  @Get('people/:tenantId/:userId')
  person(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Req() req: Request,
  ) {
    return this.directory.person(ctx, tenantId, userId, req.ip ?? null);
  }
}
