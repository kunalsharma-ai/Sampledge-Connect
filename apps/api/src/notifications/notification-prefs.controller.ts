import { Body, Controller, Get, HttpCode, Post, Put, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import {
  NotificationCategorySchema,
  NotificationPrefsPatchSchema,
  mergeNotificationPrefs,
  readNotificationPrefs,
  type NotificationPrefsState,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NotificationsService } from './notifications.service.js';

const TestPushSchema = z.object({
  category: NotificationCategorySchema.default('messages'),
  /** Every device of yours instead of only this one. */
  allDevices: z.boolean().default(false),
});

/**
 * Notification settings (docs/notifications.md): categories, tones, volume, previews,
 * priority people. Per person per account; every device hears `notification-prefs:changed`.
 * PUT merges what it carries, so the offline queue can retry it and older apps keep the rest.
 * Do not disturb and quiet hours stay at /v1/me/status and /v1/me/dnd-schedule.
 */
@Controller('v1/me')
@UseGuards(AuthGuard)
export class NotificationPrefsController {
  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly notifications: NotificationsService,
  ) {}

  @Get('notification-prefs')
  async get(@Ctx() ctx: TenantContext): Promise<NotificationPrefsState> {
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { notificationPrefs: 1 } });
    if (!u) throw notFound('User');
    return { prefs: readNotificationPrefs(u.notificationPrefs) };
  }

  @Put('notification-prefs')
  async set(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<NotificationPrefsState> {
    const patch = parse(NotificationPrefsPatchSchema, body);
    const t = this.db.for(ctx.tenantId);
    const u = await t.users.findOne({ _id: ctx.userId }, { projection: { notificationPrefs: 1 } });
    if (!u) throw notFound('User');
    const prefs = mergeNotificationPrefs(readNotificationPrefs(u.notificationPrefs), patch);
    prefs.priorityUserIds = [...new Set(prefs.priorityUserIds)].filter((id) => id !== ctx.userId);
    await t.users.updateOne({ _id: ctx.userId }, { $set: { notificationPrefs: prefs } });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'notification-prefs:changed', { prefs });
    return { prefs };
  }

  /**
   * Sends a test notification to this device (or all of yours), even with SampConnect open
   * and in do not disturb, so people can check sound and delivery. `error` says why nothing
   * was sent: no-provider (push not set up), no-device (this browser or phone isn't subscribed).
   */
  @Post('notification-prefs/test')
  @HttpCode(200)
  async test(@Ctx() ctx: TenantContext, @Body() body: unknown) {
    const req = parse(TestPushSchema, body ?? {});
    return this.notifications.testPush(ctx, req.category, req.allDevices);
  }
}
