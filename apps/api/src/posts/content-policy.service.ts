import { Injectable } from '@nestjs/common';
import {
  ContentPolicySchema,
  POST_FILE_TYPES,
  withContentDefaults,
  type ContentPolicy,
  type ContentPolicyView,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const TTL_MS = 10_000;

/**
 * The Content Studio rules (docs/posts.md → Admin controls): formats, limits, file types and
 * sizes, durations, scheduling, stories and retention. Stored in platform_settings `content`,
 * set by platform admins with `content.manage`, enforced by PostsService.
 */
@Injectable()
export class ContentPolicyService {
  private cache: { at: number; policy: ContentPolicy } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    private readonly network: NetworkTenant,
  ) {}

  async get(): Promise<ContentPolicy> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.policy;
    const s = await this.db.platformSettings.findOne({ _id: 'content' });
    const policy = withContentDefaults(s?.content);
    this.cache = { at: Date.now(), policy };
    return policy;
  }

  async view(ctx: TenantContext): Promise<ContentPolicyView> {
    await this.admins.assert(ctx, 'content.manage');
    const s = await this.db.platformSettings.findOne({ _id: 'content' });
    return {
      policy: withContentDefaults(s?.content),
      updatedAt: s?.updatedAt.toISOString() ?? null,
      updatedBy: s?.updatedBy ?? null,
    };
  }

  async set(ctx: TenantContext, body: unknown, ip: string | null): Promise<ContentPolicyView> {
    await this.admins.assert(ctx, 'content.manage');
    const policy = parse(ContentPolicySchema, body);
    for (const kind of Object.keys(policy.fileTypes) as (keyof ContentPolicy['fileTypes'])[]) {
      const known = new Set(POST_FILE_TYPES[kind].map((t) => t.id));
      policy.fileTypes[kind] = [...new Set(policy.fileTypes[kind])].filter((id) => known.has(id));
    }
    if (policy.formats.includes('photo') && !policy.fileTypes.image.length)
      throw new AppError(
        'VALIDATION_FAILED',
        'Allow at least one picture type, or turn off photos',
      );
    if (
      (policy.formats.includes('video') || policy.formats.includes('reel')) &&
      !policy.fileTypes.video.length
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'Allow at least one video type, or turn off videos and reels',
      );
    const before = await this.get();
    await this.db.platformSettings.updateOne(
      { _id: 'content' },
      { $set: { content: policy, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    this.cache = null;
    await this.audit.record({
      ctx,
      action: 'platform.moderation_content_policy',
      metadata: { before, after: policy },
      ip,
    });
    // Admin consoles refetch; open studios refetch their rules.
    this.realtime.toPlatform('platform:changed', { area: 'content' });
    this.realtime.toTenant(await this.network.id(), 'network:changed', { scope: 'posts' });
    return this.view(ctx);
  }
}
