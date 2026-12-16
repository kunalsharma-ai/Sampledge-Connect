import { Body, Controller, Get, HttpCode, Post, Put, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import {
  NOTIFICATION_CATEGORY_IDS,
  NotificationCategorySchema,
  NotificationPrefsPatchSchema,
  mergeNotificationPrefs,
  readNotificationPrefs,
  type NotificationHealth,
  type NotificationPrefsState,
} from '@sampledge/contracts';
import { isDnd } from '../auth/auth.service.js';
import { PushProviders } from '../push/push-provider.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NotificationsService } from './notifications.service.js';

const TestPushSchema = z.object({
  /** One category, or `all` for one test of each kind (a second and a half apart). */
  category: z.union([NotificationCategorySchema, z.literal('all')]).default('messages'),
  /** Every device of yours instead of only this one. */
  allDevices: z.boolean().default(false),
  /** Send after this many seconds, so you can close SampConnect or lock your phone first. */
  delaySeconds: z.number().int().min(0).max(120).default(0),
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
    private readonly pushProviders: PushProviders,
  ) {}

  /**
   * Notification health for Settings: can the server send for this account, which of your
   * devices are subscribed and when each last got one (or why it failed), and what of your
   * own settings is holding notifications back.
   */
  @Get('notification-health')
  async health(@Ctx() ctx: TenantContext): Promise<NotificationHealth> {
    const t = this.db.for(ctx.tenantId);
    const [u, devices, web, fcm, provider] = await Promise.all([
      t.users.findOne(
        { _id: ctx.userId },
        { projection: { notificationPrefs: 1, userStatus: 1, dndSchedule: 1 } },
      ),
      t.devices
        .find({ userId: ctx.userId, revokedAt: null, 'push.token': { $exists: true } })
        .sort({ lastSeenAt: -1 })
        .limit(30)
        .toArray(),
      this.pushProviders.webVapid(ctx.tenantId),
      this.pushProviders.fcm(ctx.tenantId),
      this.pushProviders.forTenant(ctx.tenantId),
    ]);
    if (!u) throw notFound('User');
    const prefs = readNotificationPrefs(u.notificationPrefs);
    const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
    return {
      server: { browsers: !!web || !!fcm, firebase: !!fcm, phones: provider.accepts('expo') },
      devices: devices
        .filter((d) => d.push)
        .map((d) => ({
          deviceId: d._id,
          name: d.name,
          platform: d.push!.platform,
          provider: d.push!.provider,
          thisDevice: d._id === ctx.sessionId,
          registeredAt: d.push!.updatedAt.toISOString(),
          lastSentAt: iso(d.push!.lastSentAt),
          lastError: d.push!.lastError ?? null,
          lastErrorAt: iso(d.push!.lastErrorAt),
        })),
      dnd: isDnd(u, new Date()),
      pushOff: NOTIFICATION_CATEGORY_IDS.filter((c) => !prefs.categories[c].push),
      soundsOff: !prefs.sounds || prefs.volume === 0,
    };
  }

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
    const categories =
      req.category === 'all'
        ? NOTIFICATION_CATEGORY_IDS.filter((c) => c !== 'online')
        : [req.category];
    return this.notifications.scheduleTest(ctx, categories, req.allDevices, req.delaySeconds);
  }
}
