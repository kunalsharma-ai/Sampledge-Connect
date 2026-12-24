import { Body, Controller, Get, HttpCode, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { PlanExpiryService } from './plan-expiry.service.js';

const ip = (req: Request) => req.ip ?? null;

/** What the organization's own people see (docs/plan-expiry.md); open while locked. */
@Controller('v1/plan-expiry')
@UseGuards(AuthGuard)
export class PlanExpiryController {
  constructor(private readonly expiry: PlanExpiryService) {}

  @Get()
  mine(@Ctx() ctx: TenantContext) {
    return this.expiry.mine(ctx);
  }
}

/** The Console Admin's rules, "Expiring soon" list and actions (docs/plan-expiry.md → Console). */
@Controller('v1/platform/plan-expiry')
@UseGuards(AuthGuard)
export class PlatformPlanExpiryController {
  constructor(private readonly expiry: PlanExpiryService) {}

  @Get()
  view(@Ctx() ctx: TenantContext) {
    return this.expiry.consoleView(ctx);
  }

  @Put('rules')
  rules(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.expiry.setRules(ctx, body, ip(req));
  }

  @Put('orgs/:tenantId/override')
  override(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.expiry.setOverride(ctx, id, body, ip(req));
  }

  @HttpCode(200)
  @Post('orgs/:tenantId/extend')
  extend(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.expiry.extend(ctx, id, body, ip(req));
  }

  @HttpCode(200)
  @Post('orgs/:tenantId/renew')
  renew(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.expiry.renew(ctx, id, body, ip(req));
  }

  @HttpCode(200)
  @Post('orgs/:tenantId/unlock')
  unlock(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.expiry.unlock(ctx, id, body, ip(req));
  }

  @HttpCode(200)
  @Post('orgs/:tenantId/message')
  message(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.expiry.message(ctx, id, body, ip(req));
  }
}
