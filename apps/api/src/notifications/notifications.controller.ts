import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { NotificationsService } from './notifications.service.js';

@Controller('v1/notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** The caller's inbox, newest first. Only the caller's own notifications are ever returned. */
  @Get()
  list(@Ctx() ctx: TenantContext, @Query() query: Record<string, string>) {
    return this.notifications.list(ctx, query);
  }

  @Post('read')
  @HttpCode(200)
  markRead(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.notifications.markRead(ctx, body);
  }

  /** Mark some of yours as unread again. */
  @Post('unread')
  @HttpCode(200)
  markUnread(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.notifications.markUnread(ctx, body);
  }

  /** Archive some of yours (they count as read), or bring them back ({ archived: false }). */
  @Post('archive')
  @HttpCode(200)
  archive(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.notifications.archive(ctx, body);
  }

  /** You dealt with these (or dismissed them): they leave Home and the active list. */
  @Post('done')
  @HttpCode(200)
  markDone(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.notifications.markDone(ctx, body);
  }

  /** Delete some of your notifications, or all of them ({ all: true }). Permanent. */
  @Post('delete')
  @HttpCode(200)
  deleteMine(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    return this.notifications.deleteMine(ctx, body);
  }
}
