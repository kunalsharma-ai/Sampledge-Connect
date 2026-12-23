import { Injectable } from '@nestjs/common';
import {
  DEFAULT_SEASON_POLICY,
  SEASONS,
  SeasonPolicySchema,
  type SeasonPolicyView,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const TTL_MS = 10_000;

/**
 * Occasion themes (docs/occasion-themes.md): which seasonal looks SampConnect offers and how
 * long each runs, set in Console → Occasion themes with `content.manage`. One small document,
 * cached for 10 s; a change reaches every open app at once.
 */
@Injectable()
export class SeasonsService {
  private cache: { at: number; view: SeasonPolicyView } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
  ) {}

  async current(): Promise<SeasonPolicyView> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.view;
    const d = await this.db.occasionThemes.findOne({ _id: 'policy' });
    const r = SeasonPolicySchema.safeParse(d?.policy ?? {});
    const view = {
      policy: r.success ? r.data : DEFAULT_SEASON_POLICY,
      updatedAt: d?.updatedAt.toISOString() ?? null,
    };
    this.cache = { at: Date.now(), view };
    return view;
  }

  async view(ctx: TenantContext): Promise<SeasonPolicyView> {
    await this.admins.assert(ctx, 'content.manage');
    this.cache = null;
    return this.current();
  }

  async set(ctx: TenantContext, body: unknown, ip: string | null): Promise<SeasonPolicyView> {
    await this.admins.assert(ctx, 'content.manage');
    const policy = parse(SeasonPolicySchema, body);
    const unknown = Object.keys(policy.seasons).find((id) => !SEASONS.some((s) => s.id === id));
    if (unknown) throw new AppError('VALIDATION_FAILED', 'That occasion doesn’t exist');
    const before = (await this.current()).policy;
    await this.db.occasionThemes.updateOne(
      { _id: 'policy' },
      { $set: { policy, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    this.cache = null;
    await this.audit.record({
      ctx,
      action: 'platform.moderation_occasion_themes',
      metadata: { before, after: policy },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.realtime.toEveryone('calendy:changed', { scope: 'seasons' });
    return this.current();
  }
}
