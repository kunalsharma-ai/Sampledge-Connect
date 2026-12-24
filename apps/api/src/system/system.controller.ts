import { Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SystemNoticesService } from './system-notices.service.js';

/** What SampConnect tells everyone (docs/maintenance.md); works during maintenance too. */
@Controller('v1/system')
export class SystemController {
  constructor(private readonly notices: SystemNoticesService) {}

  /** Maintenance only, for the sign-in pages. */
  @Get('status')
  status() {
    return this.notices.status();
  }

  @Get('notices')
  @UseGuards(AuthGuard)
  mine(@Ctx() ctx: TenantContext) {
    return this.notices.mine(ctx);
  }

  @Post('announcements/:id/dismiss')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  dismiss(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.notices.dismiss(ctx, id);
  }
}
