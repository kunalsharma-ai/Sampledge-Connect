import { Injectable } from '@nestjs/common';
import { DEFAULT_LIVE_SETTINGS, LiveSettingsSchema, type LiveSettings } from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

interface LiveSettingsDoc {
  _id: 'platform';
  settings: LiveSettings;
  updatedAt: Date;
  updatedByName: string;
}
const CACHE_MS = 5_000;

/** The Console's limits for VibeLive (docs/vibelive.md → Server load). */
@Injectable()
export class LiveSettingsService {
  private cache: { at: number; v: LiveSettings } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
  ) {}

  private get col() {
    return this.db.raw.collection<LiveSettingsDoc>('live_settings');
  }

  async get(): Promise<LiveSettings> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.v;
    const v = (await this.stored()).settings;
    this.cache = { at: Date.now(), v };
    return v;
  }

  async stored() {
    const d = await this.col.findOne({ _id: 'platform' });
    return {
      settings: d
        ? (LiveSettingsSchema.safeParse(d.settings).data ?? DEFAULT_LIVE_SETTINGS)
        : DEFAULT_LIVE_SETTINGS,
      updatedAt: d?.updatedAt.toISOString() ?? null,
      updatedByName: d?.updatedByName ?? null,
    };
  }

  async set(ctx: TenantContext, body: unknown, ip: string | null): Promise<void> {
    await this.admins.assert(ctx, 'content.manage');
    const settings = parse(LiveSettingsSchema, body);
    const before = (await this.stored()).settings;
    const me = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    await this.col.updateOne(
      { _id: 'platform' },
      {
        $set: {
          settings,
          updatedAt: new Date(),
          updatedByName: me?.displayName ?? 'Console Admin',
        },
      },
      { upsert: true },
    );
    this.cache = null;
    await this.audit.record({
      ctx,
      action: 'platform.moderation_live_settings',
      metadata: { before, after: settings },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'content' });
  }
}
