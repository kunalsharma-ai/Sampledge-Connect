import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard, Ctx } from '../../auth/auth.guard.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { BusinessReachService } from './business-reach.service.js';

/** What a person does with messages of businesses (docs/broadcasts.md → SampConnect). */
@Controller('v1/network/business')
@UseGuards(AuthGuard)
export class BusinessReachController {
  constructor(private readonly reach: BusinessReachService) {}

  @Post('press')
  @HttpCode(200)
  press(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.reach.press(ctx, body);
  }

  @Get('preferences')
  preferences(@Ctx() ctx: TenantContext) {
    return this.reach.preferences(ctx);
  }

  @Put('preferences')
  setAllow(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.reach.setAllow(ctx, body);
  }

  @Put('preferences/:businessId')
  setOne(@Ctx() ctx: TenantContext, @Param('businessId') id: string, @Body() body: unknown) {
    return this.reach.setSubscription(ctx, id, body);
  }
}
