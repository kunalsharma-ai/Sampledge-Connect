import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessGuard, BusinessModule } from '../business.guard.js';
import { BusinessActivityService } from './business-activity.service.js';

/** Business → Analytics & Reports → Activity (docs/business-roles.md). */
@Controller('v1/business/activity')
@UseGuards(AuthGuard, BusinessGuard)
@BusinessModule('analytics')
export class BusinessActivityController {
  constructor(private readonly activity: BusinessActivityService) {}

  @Get()
  page(@Ctx() ctx: TenantContext, @Query() q: Record<string, string>) {
    return this.activity.page(ctx, q);
  }
}
