import { Body, Controller, Delete, Get, Param, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AppLayoutsService } from './app-layouts.service.js';

/** Console: what "Open full SampConnect" shows for one connected app (docs/app-layout.md). */
@Controller('v1/platform/app-layouts/:app')
@UseGuards(AuthGuard)
export class AppLayoutsConsoleController {
  constructor(private readonly layouts: AppLayoutsService) {}

  @Get()
  view(@Ctx() ctx: TenantContext, @Param('app') app: string, @Query('tenantId') tenantId?: string) {
    return this.layouts.view(ctx, app, tenantId || undefined);
  }

  @Put()
  save(
    @Ctx() ctx: TenantContext,
    @Param('app') app: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.layouts.save(ctx, app, body, req.ip ?? null);
  }

  @Delete('clients/:tenantId')
  follow(
    @Ctx() ctx: TenantContext,
    @Param('app') app: string,
    @Param('tenantId') tenantId: string,
    @Req() req: Request,
  ) {
    return this.layouts.follow(ctx, app, tenantId, req.ip ?? null);
  }
}

@Controller('v1/me/app-layout')
@UseGuards(AuthGuard)
export class MyAppLayoutController {
  constructor(private readonly layouts: AppLayoutsService) {}

  @Get()
  mine(@Ctx() ctx: TenantContext, @Query('from') from?: string) {
    return this.layouts.mine(ctx, String(from ?? '').slice(0, 80));
  }
}
