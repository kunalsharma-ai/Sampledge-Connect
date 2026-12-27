import { Injectable } from '@nestjs/common';
import {
  DEFAULT_JOURNEY_POLICY,
  JourneyPolicySchema,
  type JourneyLimits,
  type JourneyPolicy,
  type JourneyPolicyView,
} from '@sampledge/contracts';
import { parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';

const TTL_MS = 10_000;
const WEEK = 7 * 86_400_000;
interface Saved {
  _id: string;
  policy: JourneyPolicy;
  updatedAt: Date;
  updatedBy: string;
}

/**
 * Console → My Journey (docs/my-journey.md → Console): how much each tier holds. Which plans,
 * workspaces and people have which part is decided by the feature catalogue, like everything else;
 * `journey.plus` picks the tier. The console sees totals only, never anybody's records.
 */
@Injectable()
export class JourneyPolicyService {
  private cache: { at: number; policy: JourneyPolicy; updatedAt: string | null } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly entitlements: EntitlementsService,
  ) {}

  private get settings() {
    return this.db.raw.collection<Saved>('platform_settings');
  }

  async current(): Promise<JourneyPolicy> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.policy;
    const d = await this.settings.findOne({ _id: 'journey' });
    const r = JourneyPolicySchema.safeParse(d?.policy);
    const policy = r.success ? r.data : DEFAULT_JOURNEY_POLICY;
    this.cache = { at: Date.now(), policy, updatedAt: d?.updatedAt.toISOString() ?? null };
    return policy;
  }

  async limits(ctx: TenantContext): Promise<JourneyLimits> {
    const p = await this.current();
    return (await this.entitlements.can(ctx, 'journey.plus')) ? p.plus : p.standard;
  }

  async view(ctx: TenantContext): Promise<JourneyPolicyView> {
    await this.admins.assert(ctx, 'engagement.manage');
    this.cache = null;
    const policy = await this.current();
    const raw = this.db.raw;
    const [people, activeWeek, habits, goals, challenges] = await Promise.all([
      raw.collection('journey_profiles').estimatedDocumentCount(),
      raw
        .collection('journey_profiles')
        .countDocuments({ activeAt: { $gt: new Date(Date.now() - WEEK) } }),
      raw.collection('journey_habits').estimatedDocumentCount(),
      raw.collection('journey_goals').estimatedDocumentCount(),
      raw.collection('journey_challenges').estimatedDocumentCount(),
    ]);
    return {
      policy,
      updatedAt: this.cache!.updatedAt,
      use: { people, activeWeek, habits, goals, challenges },
    };
  }

  async set(ctx: TenantContext, body: unknown, ip: string | null): Promise<JourneyPolicyView> {
    await this.admins.assert(ctx, 'engagement.manage');
    const policy = parse(JourneyPolicySchema, body);
    const before = await this.current();
    await this.settings.updateOne(
      { _id: 'journey' },
      { $set: { policy, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    await this.audit.record({
      ctx,
      action: 'platform.journey_changed',
      metadata: { before, after: policy },
      ip,
    });
    return this.view(ctx);
  }
}
