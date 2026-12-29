import { Controller, Delete, Get, HttpCode, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MadpLinkService } from './madp-link.service.js';

/** SampConnect Console → Connected apps → MADP. */
@Controller('v1/platform/madp')
@UseGuards(AuthGuard)
export class MadpLinkController {
  constructor(private readonly svc: MadpLinkService) {}

  @Get()
  view(@Ctx() ctx: TenantContext) {
    return this.svc.view(ctx);
  }

  @Get('activity')
  activity(@Ctx() ctx: TenantContext) {
    return this.svc.activity(ctx);
  }
  @Get('members')
  members(@Ctx() ctx: TenantContext, @Query() q: unknown, @Req() req: Request) {
    return this.svc.members(ctx, q, req.ip ?? null);
  }

  /** Shown once. */
  @Post('code')
  @HttpCode(200)
  code(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.svc.makeCode(ctx, req.ip ?? null);
  }

  @Delete('code')
  disconnect(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.svc.disconnect(ctx, req.ip ?? null);
  }
}
