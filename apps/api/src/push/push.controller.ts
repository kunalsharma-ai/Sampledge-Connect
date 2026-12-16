import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import {
  PushRenewRequestSchema,
  RegisterPushTokenRequestSchema,
  type PushStatus,
  type WebPushConfig,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { PushProviders } from './push-provider.js';

/**
 * Renew tickets (docs/notifications.md → "When the browser renews its subscription"): a signed
 * `<tenantId>.<sessionId>` so the service worker can swap in a renewed browser subscription
 * while no SampConnect tab is open. A ticket only replaces a subscription whose old endpoint
 * matches, so on its own it can't redirect anyone's notifications.
 */
let devKey: Buffer | undefined;
export class PushRenewTickets {
  private readonly key: Buffer;
  constructor(cfg: Pick<AppConfig, 'FILES_URL_SECRET'>) {
    // Same secret as signed file links (required in production). Dev without it: tickets
    // work until the API restarts, then the next page load registers again.
    this.key = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('push-renew').digest()
      : (devKey ??= randomBytes(32));
  }
  private mac(body: string) {
    return createHmac('sha256', this.key).update(body).digest('base64url');
  }
  issue(tenantId: string, sessionId: string): string {
    const body = `${tenantId}.${sessionId}`;
    return `${body}.${this.mac(body)}`;
  }
  read(ticket: string): { tenantId: string; sessionId: string } | null {
    const [tenantId, sessionId, sig] = ticket.split('.');
    if (!tenantId || !sessionId || !sig) return null;
    const want = Buffer.from(this.mac(`${tenantId}.${sessionId}`));
    const got = Buffer.from(sig);
    return want.length === got.length && timingSafeEqual(want, got)
      ? { tenantId, sessionId }
      : null;
  }
}

function endpointOf(token: string): string | null {
  try {
    const e = (JSON.parse(token) as { endpoint?: unknown }).endpoint;
    return typeof e === 'string' ? e : null;
  } catch {
    return null;
  }
}

/** Push tokens belong to one device session; revoke and sign-out clear them. */
@Controller('v1/push')
@UseGuards(AuthGuard)
export class PushController {
  private readonly tickets: PushRenewTickets;
  constructor(
    private readonly db: TenantDb,
    private readonly pushProviders: PushProviders,
    @Inject(APP_CONFIG) cfg: AppConfig,
  ) {
    this.tickets = new PushRenewTickets(cfg);
  }

  @Post('token')
  @HttpCode(200)
  async register(@Ctx() ctx: TenantContext, @Body() body: unknown): Promise<PushStatus> {
    const req = parse(RegisterPushTokenRequestSchema, body);
    if (req.provider === 'webpush') {
      let sub: unknown;
      try {
        sub = JSON.parse(req.token);
      } catch {
        sub = null;
      }
      if (!WebSubscriptionSchema.safeParse(sub).success)
        throw new AppError('VALIDATION_FAILED', 'Not a valid browser push subscription');
      if (!(await this.pushProviders.webVapid(ctx.tenantId)))
        throw new AppError(
          'CONFLICT',
          'Browser notifications are not turned on for this organization',
        );
    }
    if (req.provider === 'fcm' && !(await this.pushProviders.fcm(ctx.tenantId)))
      throw new AppError(
        'CONFLICT',
        'Firebase Cloud Messaging is not set up for this organization',
      );
    const t = this.db.for(ctx.tenantId);
    // A token identifies a physical install: move it off any other session that had it.
    await t.devices.updateMany(
      { 'push.token': req.token, _id: { $ne: ctx.sessionId } },
      { $set: { push: null } },
    );
    await t.devices.updateOne(
      { _id: ctx.sessionId },
      { $set: { push: { ...req, updatedAt: new Date() } } },
    );
    const status = await this.status(ctx);
    return req.provider === 'webpush'
      ? { ...status, renewTicket: this.tickets.issue(ctx.tenantId, ctx.sessionId) }
      : status;
  }

  @Delete('token')
  @HttpCode(200)
  async clear(@Ctx() ctx: TenantContext): Promise<PushStatus> {
    await this.db
      .for(ctx.tenantId)
      .devices.updateOne({ _id: ctx.sessionId }, { $set: { push: null } });
    return this.status(ctx);
  }

  /** Browser push: whether it is on, and the key a browser subscribes with. */
  @Get('web')
  async web(@Ctx() ctx: TenantContext): Promise<WebPushConfig> {
    const [v, fcm] = await Promise.all([
      this.pushProviders.webVapid(ctx.tenantId),
      this.pushProviders.fcm(ctx.tenantId),
    ]);
    const d = await this.db.for(ctx.tenantId).devices.findOne({ _id: ctx.sessionId });
    const web = d?.push?.platform === 'web' ? d.push.provider : null;
    return {
      enabled: !!v || !!fcm,
      publicKey: v?.publicKey ?? null,
      subscribed: web === 'webpush' || web === 'fcm',
      fcm: fcm?.web ?? null,
      provider: web === 'webpush' || web === 'fcm' ? web : null,
    };
  }

  @Get('status')
  async status(@Ctx() ctx: TenantContext): Promise<PushStatus> {
    const d = await this.db.for(ctx.tenantId).devices.findOne({ _id: ctx.sessionId });
    const provider = await this.pushProviders.forTenant(ctx.tenantId);
    const kind =
      d?.push?.provider === 'webpush' || d?.push?.provider === 'fcm' ? d.push.provider : 'expo';
    const enabled = provider.accepts(kind);
    return {
      enabled,
      provider: enabled ? kind : null,
      tokenRegistered: !!d?.push?.token,
    };
  }
}

const WebSubscriptionSchema = z.object({
  endpoint: z.string().url().startsWith('https://'),
  keys: z.object({ p256dh: z.string().min(20), auth: z.string().min(8) }),
});

/**
 * POST /v1/push/renew, called by the service worker (public/sw.js) when the browser renews its
 * push subscription while SampConnect is closed: no sign-in there, so each signed ticket names
 * the session, and only a stored subscription with the same old endpoint is replaced.
 */
@Controller('v1/push')
export class PushRenewController {
  private readonly tickets: PushRenewTickets;
  constructor(
    private readonly db: TenantDb,
    private readonly rateLimit: RateLimitService,
    @Inject(APP_CONFIG) cfg: AppConfig,
  ) {
    this.tickets = new PushRenewTickets(cfg);
  }

  @Post('renew')
  @HttpCode(200)
  async renew(@Body() body: unknown, @Req() http: Request): Promise<{ renewed: number }> {
    await this.rateLimit.consume('guest_link', `push-renew:${http.ip ?? 'unknown'}`);
    const req = parse(PushRenewRequestSchema, body);
    const token = JSON.stringify(req.subscription);
    let renewed = 0;
    for (const ticket of req.tickets) {
      const at = this.tickets.read(ticket);
      if (!at) continue;
      const devices = this.db.for(at.tenantId).devices;
      const d = await devices.findOne({ _id: at.sessionId, revokedAt: null }).catch(() => null);
      const old = d?.push;
      if (!old || old.provider !== 'webpush' || endpointOf(old.token) !== req.oldEndpoint) continue;
      await devices.updateOne(
        { _id: at.sessionId },
        { $set: { push: { ...old, token, updatedAt: new Date() } } },
      );
      renewed++;
    }
    return { renewed };
  }
}
