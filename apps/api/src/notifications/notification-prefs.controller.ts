import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  NOTIFICATION_CATEGORY_IDS,
  NotificationCategorySchema,
  NotificationPrefsPatchSchema,
  mergeNotificationPrefs,
  readNotificationPrefs,
  CUSTOM_TONES_MAX,
  CUSTOM_TONE_MAX_BYTES,
  NOTIFICATION_TONE_IDS,
  notificationTonePath,
  type CustomToneUpload,
  type NotificationPrefs,
  type NotificationHealth,
  type NotificationPrefsState,
} from '@sampledge/contracts';
import { isDnd } from '../auth/auth.service.js';
import { PushProviders } from '../push/push-provider.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AppError, notFound, parse } from '../common/errors.js';
import { readRawBody } from '../common/raw-body.js';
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
/** Audio types a tone may be (sniffed from the bytes, not trusted from the client). */
function sniffAudio(b: Buffer): string | null {
  const ascii = (from: number, to: number) => b.subarray(from, to).toString('latin1');
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return 'audio/wav';
  if (ascii(0, 3) === 'ID3' || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(4, 8) === 'ftyp') return 'audio/mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  return null;
}

const ToneQuerySchema = z.object({
  name: z.string().trim().min(1).max(40).default('My tone'),
  fallback: z.enum(NOTIFICATION_TONE_IDS).default('tone-pop'),
});

@Controller('v1')
export class NotificationTonesController {
  constructor(private readonly db: TenantDb) {}

  /** An uploaded tone by its unguessable key (no session, so <audio> and phones load it). */
  @Get('notification-tones/:tenantId/:key')
  @HttpCode(200)
  async tone(
    @Param('tenantId') tenantId: string,
    @Param('key') key: string,
    @Res() res: Response,
  ) {
    if (!/^[a-f0-9]{24}$/.test(tenantId) || !/^[a-f0-9]{32}$/.test(key)) throw notFound('Tone');
    const a = await this.db.for(tenantId).notification_tones.findOne({ _id: key });
    if (!a) throw notFound('Tone');
    const data = Buffer.isBuffer(a.data)
      ? a.data
      : Buffer.from((a.data as unknown as { buffer: ArrayBuffer }).buffer);
    res.setHeader('Content-Type', a.mimeType);
    res.setHeader('Content-Length', String(data.length));
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.end(data);
  }
}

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

  private async savePrefs(ctx: TenantContext, prefs: NotificationPrefs) {
    await this.db
      .for(ctx.tenantId)
      .users.updateOne({ _id: ctx.userId }, { $set: { notificationPrefs: prefs } });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'notification-prefs:changed', { prefs });
  }

  /**
   * Uploads a notification tone (raw WAV, MP3, OGG, M4A or WebM body, 400 KB): it plays inside
   * SampConnect on every device. `?name=&fallback=tone-…` names it and picks the built-in tone
   * phones and browsers play outside the app, where they can't use your file.
   */
  @Post('notification-tones')
  async uploadTone(
    @Ctx() ctx: TenantContext,
    @Req() req: Request,
    @Query() query: Record<string, string>,
  ): Promise<CustomToneUpload & NotificationPrefsState> {
    const q = parse(ToneQuerySchema, query ?? {});
    const body = await readRawBody(req, CUSTOM_TONE_MAX_BYTES);
    if (!Buffer.isBuffer(body) || body.length === 0)
      throw new AppError('VALIDATION_FAILED', 'Send the tone as an audio file');
    if (body.length > CUSTOM_TONE_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'The tone must be 400 KB or smaller');
    const mimeType = sniffAudio(body);
    if (!mimeType)
      throw new AppError('VALIDATION_FAILED', 'Use a WAV, MP3, OGG, M4A or WebM sound');
    const t = this.db.for(ctx.tenantId);
    const u = await t.users.findOne({ _id: ctx.userId }, { projection: { notificationPrefs: 1 } });
    if (!u) throw notFound('User');
    const prefs = readNotificationPrefs(u.notificationPrefs);
    if (prefs.customTones.length >= CUSTOM_TONES_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep ${CUSTOM_TONES_MAX} tones. Delete one to add another.`,
      );
    const key = randomBytes(16).toString('hex');
    await t.notification_tones.insertOne({
      _id: key,
      userId: ctx.userId,
      name: q.name,
      mimeType,
      data: body,
      size: body.length,
      createdAt: new Date(),
    } as never);
    const tone = {
      id: `custom-${key}`,
      name: q.name,
      url: notificationTonePath(ctx.tenantId, key),
      fallback: q.fallback,
    };
    const next = mergeNotificationPrefs(prefs, { customTones: [...prefs.customTones, tone] });
    await this.savePrefs(ctx, next);
    return { tone, prefs: next };
  }

  /** Deletes an uploaded tone; kinds that used it go back to their default tone. */
  @Delete('notification-tones/:id')
  async deleteTone(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
  ): Promise<NotificationPrefsState> {
    const m = /^custom-([a-f0-9]{32})$/.exec(id);
    if (!m) throw notFound('Tone');
    const t = this.db.for(ctx.tenantId);
    await t.notification_tones.deleteMany({ _id: m[1]!, userId: ctx.userId });
    const u = await t.users.findOne({ _id: ctx.userId }, { projection: { notificationPrefs: 1 } });
    if (!u) throw notFound('User');
    const prefs = readNotificationPrefs(u.notificationPrefs);
    const next = mergeNotificationPrefs(prefs, {
      customTones: prefs.customTones.filter((x) => x.id !== id),
    });
    await this.savePrefs(ctx, next);
    return { prefs: next };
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
