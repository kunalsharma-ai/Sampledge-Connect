import { Body, Controller, Get, Header, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SiteService } from './site.service.js';

const ip = (req: Request) => req.ip ?? 'unknown';

/** No account needed: the public website reads its contact details, chat and search settings. */
@Controller('v1/site')
export class SiteController {
  constructor(private readonly site: SiteService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=30')
  live() {
    return this.site.live();
  }
}

/** Console → Website. */
@Controller('v1/platform/site')
@UseGuards(AuthGuard)
export class SiteAdminController {
  constructor(private readonly site: SiteService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  view(@Ctx() ctx: TenantContext, @Req() req: Request) {
    return this.site.admin(ctx, ip(req));
  }
  @Put()
  save(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.site.save(ctx, body, ip(req));
  }
}
