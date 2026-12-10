import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { CelebrationsService } from './celebrations.service.js';
import { AchievementsService } from './achievements.service.js';

const Hidden = z.object({ hidden: z.boolean() });

/** Birthdays and achievements (docs/celebrations.md). Every route is under /v1/celebrations. */
@Controller('v1/celebrations')
@UseGuards(AuthGuard)
export class CelebrationsController {
  constructor(
    private readonly celebrations: CelebrationsService,
    private readonly achievements: AchievementsService,
  ) {}

  // Rules and your settings
  @Get('policy')
  state(@Ctx() ctx: TenantContext) {
    return this.celebrations.state(ctx);
  }
  @Put('prefs')
  prefs(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.celebrations.setPrefs(ctx, body);
  }
  @Put('admin/policy')
  setPolicy(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.celebrations.setPolicy(ctx, body);
  }

  // Birthdays
  @Get('me/today')
  today(@Ctx() ctx: TenantContext, @Query('tz') tz?: string) {
    return this.celebrations.myToday(ctx, typeof tz === 'string' ? tz.slice(0, 64) : undefined);
  }
  @Get('me/activity')
  activity(@Ctx() ctx: TenantContext) {
    return this.achievements.activity(ctx);
  }
  @Get('birthdays')
  upcoming(@Ctx() ctx: TenantContext) {
    return this.celebrations.upcoming(ctx);
  }
  @Get('birthdays/:userId')
  page(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.celebrations.page(ctx, userId);
  }
  @Post('birthdays/:userId/wishes')
  wish(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Body() body: unknown) {
    return this.celebrations.wish(ctx, userId, body);
  }
  @Post('birthdays/:userId/remind')
  remind(@Ctx() ctx: TenantContext, @Param('userId') userId: string, @Body() body: unknown) {
    return this.celebrations.remind(ctx, userId, body);
  }
  @Put('wishes/:wishId/reaction')
  react(@Ctx() ctx: TenantContext, @Param('wishId') wishId: string, @Body() body: unknown) {
    return this.celebrations.react(ctx, wishId, body);
  }
  @Put('wishes/:wishId/hidden')
  hide(@Ctx() ctx: TenantContext, @Param('wishId') wishId: string, @Body() body: unknown) {
    return this.celebrations.hide(ctx, wishId, parse(Hidden, body).hidden);
  }
  @Delete('wishes/:wishId')
  removeWish(@Ctx() ctx: TenantContext, @Param('wishId') wishId: string) {
    return this.celebrations.remove(ctx, wishId);
  }
  @Post('wishes/:wishId/report')
  report(@Ctx() ctx: TenantContext, @Param('wishId') wishId: string, @Body() body: unknown) {
    return this.celebrations.report(ctx, wishId, body);
  }
  @Get('admin/reports')
  reports(@Ctx() ctx: TenantContext) {
    return this.celebrations.reports(ctx);
  }
  @Post('admin/reports/:reportId')
  resolve(@Ctx() ctx: TenantContext, @Param('reportId') id: string, @Body() body: unknown) {
    return this.celebrations.resolveReport(ctx, id, body);
  }
  @Post('images')
  image(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.celebrations.saveImage(ctx, body);
  }

  // Achievements
  @Get('achievements')
  mine(@Ctx() ctx: TenantContext) {
    return this.achievements.mine(ctx);
  }
  @Get('achievements/user/:userId')
  ofUser(@Ctx() ctx: TenantContext, @Param('userId') userId: string) {
    return this.achievements.ofUser(ctx, userId);
  }
  @Post('achievements')
  create(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.achievements.create(ctx, body);
  }
  @Patch('achievements/:id')
  update(@Ctx() ctx: TenantContext, @Param('id') id: string, @Body() body: unknown) {
    return this.achievements.update(ctx, id, body);
  }
  @Delete('achievements/:id')
  remove(@Ctx() ctx: TenantContext, @Param('id') id: string) {
    return this.achievements.remove(ctx, id);
  }
}
