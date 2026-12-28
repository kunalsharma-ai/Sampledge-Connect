import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  CompanySocialSettingsSchema,
  DEFAULT_COMPANY_SOCIAL,
  SOCIAL_HISTORY,
  SocialCalendarQuerySchema,
  UpdateHubBrandSchema,
  socialHandle,
  type CompanySocialSettings,
  type HubBrand,
  type HubBrandLink,
  type SocialAnalytics,
  type SocialCalendar,
  type SocialHistoryAction,
  type SocialHistoryItem,
  type SocialOverview,
  type SocialPlatformId,
  type SocialPostView,
  type CommunitySectionId,
} from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { BrandingService } from '../branding/branding.service.js';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { HubBrandDoc, SocialPostDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { SafetyService } from '../safety/safety.service.js';
import {
  SocialPublishingService,
  type SocialSpace,
} from '../social-publishing/social-publishing.service.js';
import { HubChannelsService, isHubManager, type Chan } from './hub-channels.service.js';
import { HubPostsService } from './hub-posts.service.js';

const HISTORY_ACTIONS = Object.keys(SOCIAL_HISTORY) as SocialHistoryAction[];
const NO_BRAND: Pick<
  HubBrandDoc,
  'tagline' | 'about' | 'website' | 'cover' | 'coverImageId' | 'channelId' | 'handles'
> = {
  tagline: '',
  about: '',
  website: '',
  cover: 'indigo',
  coverImageId: null,
  channelId: null,
  handles: [],
};
const wordsOf = (p: Pick<SocialPostDoc, 'title' | 'caption'>) =>
  (p.title || p.caption).replace(/\s+/g, ' ').slice(0, 140) || 'A company post';

/**
 * The company's social media (docs/company-social.md): who may use the workspace's accounts, the
 * approval of posts, and the company page. Connecting and publishing itself is the Publishing
 * engine's; what it publishes comes back into the company feed through HubPostsService.
 */
@Injectable()
export class CompanySocialService implements OnModuleInit {
  private readonly log = new Logger('CompanySocial');

  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly posts: HubPostsService,
    private readonly social: SocialPublishingService,
    private readonly attachments: AttachmentsService,
    private readonly safety: SafetyService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
  ) {}

  onModuleInit() {
    this.social.hooks = {
      people: (tenantId, ids) => this.channels.people({ tenantId }, ids),
      changed: (tenantId, e) =>
        this.realtime.toTenant(tenantId, 'social:changed', { ...e, company: true }),
      settled: (post, text) => this.tellAuthor(post, text),
      published: (post) => this.showInChannel(post),
    };
  }

  // ─── who may ─────────────────────────────────────────────────────────────

  /** What this person may do with the company's accounts, or null for nothing. */
  async space(ctx: TenantContext): Promise<SocialSpace | null> {
    if (isHubManager(ctx)) return { manager: true, approval: false };
    if (ctx.role === 'guest') return null;
    const s = await this.settings(ctx);
    const chosen =
      s.publisherIds.includes(ctx.userId) ||
      (s.groupIds.length > 0 &&
        (await this.channels.teamsOf(ctx)).some((g) => s.groupIds.includes(g)));
    return chosen ? { manager: false, approval: s.approval } : null;
  }

  async may(ctx: TenantContext): Promise<SocialSpace> {
    const sp = await this.space(ctx);
    if (!sp) throw forbidden('You can’t publish for the company. Ask the people who run this hub.');
    return sp;
  }

  private brand(tenantId: string) {
    return this.db.for(tenantId).hub_brand.findOne({});
  }

  private async settings(ctx: Pick<TenantContext, 'tenantId'>): Promise<CompanySocialSettings> {
    return (await this.brand(ctx.tenantId))?.social ?? DEFAULT_COMPANY_SOCIAL;
  }

  async setSettings(ctx: TenantContext, body: unknown): Promise<CompanySocialSettings> {
    if (!isHubManager(ctx)) throw forbidden();
    const social = parse(CompanySocialSettingsSchema, body);
    const t = this.db.for(ctx.tenantId);
    const [people, teams] = await Promise.all([
      t.memberships.countDocuments({
        userId: { $in: social.publisherIds },
        role: { $ne: 'guest' },
      }),
      t.member_groups.countDocuments({ _id: { $in: social.groupIds } }),
    ]);
    if (people !== new Set(social.publisherIds).size || teams !== new Set(social.groupIds).size)
      throw new AppError('VALIDATION_FAILED', 'Someone or a team on the list is no longer here');
    await this.save(ctx, { social });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'company_social.settings_updated',
      metadata: { ...social },
    });
    this.realtime.toTenant(ctx.tenantId, 'hub:changed', { area: 'settings', list: true });
    this.realtime.toTenant(ctx.tenantId, 'social:changed', { scope: 'accounts', company: true });
    return social;
  }

  private save(ctx: TenantContext, set: Partial<HubBrandDoc>) {
    const { social: _s, ...rest } = { ...NO_BRAND, social: undefined };
    const first = Object.fromEntries(Object.entries(rest).filter(([k]) => !(k in set)));
    return this.db.for(ctx.tenantId).hub_brand.updateOne(
      {},
      {
        $set: { ...set, updatedBy: ctx.userId, updatedAt: new Date() },
        $setOnInsert: first as Partial<HubBrandDoc>,
      },
      { upsert: true },
    );
  }

  // ─── accounts and posts ──────────────────────────────────────────────────

  async overview(ctx: TenantContext): Promise<SocialOverview> {
    const sp = await this.may(ctx);
    const t = this.db.for(ctx.tenantId);
    const [base, brand, scope, tags, waiting] = await Promise.all([
      this.social.overview(ctx, sp),
      this.brand(ctx.tenantId),
      this.channels.scope(ctx),
      t.social_posts
        .aggregate<{ _id: string }>([
          { $match: { company: true, status: { $in: ['published', 'partial', 'scheduled'] } } },
          { $sort: { updatedAt: -1 } },
          { $limit: 200 },
          { $unwind: '$hashtags' },
          { $group: { _id: '$hashtags', n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
          { $limit: 12 },
        ])
        .toArray(),
      t.social_posts.countDocuments({ company: true, status: 'review' }),
    ]);
    const channels = [...scope.values()]
      .filter((x) => this.channels.can(ctx, x).post)
      .map((x) => ({ channelId: x.c._id, name: x.c.name ?? 'Channel' }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const main = brand?.channelId ?? null;
    return {
      ...base,
      company: {
        ...sp,
        waiting,
        settings: sp.manager ? (brand?.social ?? DEFAULT_COMPANY_SOCIAL) : null,
        channels,
        channelId: channels.some((c) => c.channelId === main) ? main : null,
        hashtags: tags.map((x) => x._id),
      },
    };
  }

  /** The words are the company's, so they pass the same check as every other post. */
  private async assertWords(ctx: TenantContext, body: unknown, kept: string | null = null) {
    const b = (body ?? {}) as {
      title?: unknown;
      caption?: unknown;
      hashtags?: unknown;
      targets?: { variant?: { caption?: unknown; title?: unknown } }[];
      hubChannelId?: unknown;
      draft?: unknown;
    };
    const channelId = typeof b.hubChannelId === 'string' ? b.hubChannelId : null;
    if (channelId && channelId !== kept) {
      const x = await this.channels.one(ctx, channelId);
      if (!this.channels.can(ctx, x).post) throw forbidden('You can’t post in that channel');
    }
    if (b.draft === true) return;
    const texts = [
      b.title,
      b.caption,
      ...(Array.isArray(b.hashtags) ? b.hashtags : []),
      ...(Array.isArray(b.targets) ? b.targets : []).flatMap((x) => [
        x?.variant?.title,
        x?.variant?.caption,
      ]),
    ].filter((x): x is string => typeof x === 'string' && x.length > 0);
    await this.safety.check(ctx, { surface: 'post', texts });
  }

  async compose(ctx: TenantContext, body: unknown): Promise<SocialPostView> {
    const sp = await this.may(ctx);
    await this.assertWords(ctx, body);
    const post = await this.social.compose(ctx, body, sp);
    await this.askManagers(ctx, post);
    return post;
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<SocialPostView> {
    const sp = await this.may(ctx);
    const before = await this.social.get(ctx, id, sp);
    await this.assertWords(ctx, body, before.company?.hubChannelId ?? null);
    const post = await this.social.update(ctx, id, body, sp);
    await this.askManagers(ctx, post);
    return post;
  }

  async move(ctx: TenantContext, id: string, body: unknown): Promise<SocialPostView> {
    const post = await this.social.move(ctx, id, body, await this.may(ctx));
    await this.askManagers(ctx, post);
    return post;
  }

  private async askManagers(ctx: TenantContext, post: SocialPostView) {
    if (post.status !== 'review') return;
    const rows = await this.db
      .for(ctx.tenantId)
      .memberships.find(
        {
          $or: [
            { role: 'owner' },
            { role: 'admin', 'adminAccess.level': 'full' },
            { role: 'admin', 'adminAccess.permissions': 'community.manage' },
          ],
        },
        { projection: { userId: 1 } },
      )
      .toArray();
    void this.channels.tell(
      ctx,
      rows.map((r) => r.userId),
      {
        kind: 'hub_social_review',
        key: `hub:social:review:${post.id}`,
        preview: wordsOf(post),
        title: 'Company post to approve',
        body: wordsOf(post),
        postId: post.id,
      },
    );
  }

  async review(ctx: TenantContext, id: string, body: unknown): Promise<SocialPostView> {
    const sp = await this.may(ctx);
    const post = await this.social.review(ctx, id, body, sp);
    const ok = post.review?.state === 'approved';
    if (post.userId !== ctx.userId)
      await this.tellAuthor(post, {
        title: ok ? 'Your company post was approved' : 'Your company post needs changes',
        body: ok ? wordsOf(post) : post.review?.note || 'There are other words for the caption.',
      });
    // Sent back, it is its author's draft again, which nobody else opens.
    return this.social.get({ ...ctx, userId: post.userId }, id, sp);
  }

  private async tellAuthor(post: SocialPostDoc, text: { title: string; body: string }) {
    const ctx = { tenantId: post.tenantId, userId: post.userId } as TenantContext;
    await this.channels.tell(ctx, [post.userId], {
      kind: 'hub_social_update',
      key: `hub:social:update:${post._id}`,
      preview: text.body,
      ...text,
      postId: post._id,
      system: true,
    });
  }

  private async showInChannel(post: SocialPostDoc) {
    try {
      await this.posts.fromSocial(post);
    } catch (e) {
      if (!(e instanceof AppError)) this.log.error(`social post ${post._id}: ${String(e)}`);
      await this.db
        .for(post.tenantId)
        .social_posts.updateOne({ _id: post._id }, { $set: { hubChannelId: null } });
      await this.tellAuthor(post, {
        title: 'Published, but not shown in the channel',
        body: e instanceof AppError ? e.message : 'Something went wrong on our side',
      });
    }
  }

  async calendar(ctx: TenantContext, q: unknown): Promise<SocialCalendar> {
    const sp = await this.may(ctx);
    const { from, to } = parse(SocialCalendarQuerySchema, q ?? {});
    return { items: await this.social.calendar(ctx, new Date(from), new Date(to), sp) };
  }

  /** When accounts were connected, by whom, and when a connection ended. */
  async history(ctx: TenantContext): Promise<{ items: SocialHistoryItem[] }> {
    const sp = await this.may(ctx);
    if (!sp.manager) throw forbidden();
    const rows = await this.db
      .for(ctx.tenantId)
      .audit_logs.find({ action: { $in: HISTORY_ACTIONS } }, { sort: { at: -1 }, limit: 100 })
      .toArray();
    const person = await this.channels.people(
      ctx,
      rows.flatMap((r) => r.actorId ?? []),
    );
    return {
      items: rows.map((r) => ({
        id: String(r._id),
        action: r.action as SocialHistoryAction,
        platform: r.metadata?.platform as SocialPlatformId,
        account: String(r.metadata?.account ?? ''),
        byName: r.actorId ? person(r.actorId).name : null,
        at: r.at.toISOString(),
      })),
    };
  }

  // ─── the company page ────────────────────────────────────────────────────

  async page(ctx: TenantContext): Promise<HubBrand> {
    const t = this.db.for(ctx.tenantId);
    const [tenant, doc, accounts, scope] = await Promise.all([
      this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { name: 1, branding: 1 } }),
      this.brand(ctx.tenantId),
      t.social_accounts
        .find({ company: true }, { projection: { tokens: 0 }, sort: { connectedAt: 1 } })
        .toArray(),
      this.channels.scope(ctx),
    ]);
    const b = { ...NO_BRAND, ...doc };
    const x = b.channelId ? scope.get(b.channelId) : undefined;
    const [covers, channel, featured] = await Promise.all([
      this.attachments.stableSignedUrls(ctx.tenantId, b.coverImageId ? [b.coverImageId] : []),
      x ? this.channels.toChannels(ctx, [x]) : [],
      this.posts.featured(ctx, scope),
    ]);
    // An account that is connected speaks for itself; a typed handle fills in the rest.
    const links: HubBrandLink[] = accounts
      .filter((a) => a.platform !== 'webhook')
      .map((a) => ({
        platform: a.platform,
        name: a.name,
        handle: a.handle,
        url: a.profileUrl ?? (a.handle ? (socialHandle(a.platform, a.handle)?.url ?? null) : null),
        connected: a.status === 'connected',
        followers: a.followers ?? null,
      }));
    for (const h of b.handles) {
      const at = socialHandle(h.platform, h.handle);
      const same = (v: string | null) => v?.replace(/^@/, '').toLowerCase();
      if (!at || links.some((l) => l.platform === h.platform && same(l.handle) === same(at.handle)))
        continue;
      // The platform didn't say where its page is: the typed one opens it.
      const bare = links.find((l) => l.platform === h.platform && !l.url && !l.handle);
      if (bare) {
        bare.url = at.url;
        continue;
      }
      links.push({
        platform: h.platform,
        name: at.handle,
        ...at,
        connected: false,
        followers: null,
      });
    }
    const edit = isHubManager(ctx);
    const editLinks = await this.mayLinks(ctx, scope);
    const main = channel[0];
    return {
      name: tenant?.name ?? '',
      logoUrl: BrandingService.logoPath(tenant),
      tagline: b.tagline,
      about: b.about,
      website: b.website,
      cover: b.cover,
      coverUrl: (b.coverImageId && covers.get(b.coverImageId)?.url) || null,
      channel:
        x && main
          ? {
              ...this.channels.brief(x),
              followers: main.followers,
              following: main.me.following,
            }
          : null,
      links,
      handles: editLinks ? b.handles : [],
      featured,
      can: { edit, links: editLinks },
    };
  }

  /** The social media links: hub managers, and who runs a company channel where they allow it. */
  private async mayLinks(ctx: TenantContext, known?: Map<string, Chan>): Promise<boolean> {
    if (isHubManager(ctx)) return true;
    const { powers } = await this.channels.settings(ctx);
    if (powers.links !== 'admins') return false;
    const scope = known ?? (await this.channels.scope(ctx));
    return [...scope.values()].some((x) => x.admin && x.page.type === 'company');
  }

  async updatePage(ctx: TenantContext, body: unknown): Promise<HubBrand> {
    if (!(await this.mayLinks(ctx))) throw forbidden();
    const b = parse(UpdateHubBrandSchema, body);
    if (!isHubManager(ctx) && Object.keys(b).some((k) => k !== 'handles'))
      throw forbidden('You can change the social media links; the rest is for who manages the hub');
    const before = await this.brand(ctx.tenantId);
    if (b.channelId) {
      const x = await this.channels.one(ctx, b.channelId);
      if (x.c.kind !== 'channel_public' || x.c.archivedAt)
        throw new AppError('VALIDATION_FAILED', 'Choose a channel everyone can open');
    }
    const cover = b.coverImageId && b.coverImageId !== before?.coverImageId;
    if (cover) await this.channels.coverFile(ctx, b.coverImageId!);
    const texts = [b.tagline, b.about].filter((v): v is string => !!v);
    if (texts.length) await this.safety.check(ctx, { surface: 'group_info', texts });
    await this.save(ctx, b as Partial<HubBrandDoc>);
    if (cover || b.coverImageId === null)
      await this.channels.dropCover(ctx, before?.coverImageId ?? null);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.brand_updated',
      metadata: { fields: Object.keys(b) },
    });
    this.realtime.toTenant(ctx.tenantId, 'hub:changed', { area: 'brand' });
    return this.page(ctx);
  }

  /** For the hub's own analytics file; null for people who don't publish for the company. */
  async numbers(ctx: TenantContext, days: number): Promise<SocialAnalytics | null> {
    if (!(await this.entitlements.can(ctx, 'community.social'))) return null;
    const sp = await this.space(ctx);
    return sp && this.social.analytics(ctx, { days: String(days) }, sp);
  }

  /** For the hub's menu: whether this person publishes, and what waits for them. */
  async forMenu(ctx: TenantContext) {
    const on = await this.entitlements.can(ctx, 'community.social');
    const [sp, insights, board, campaigns, library] = await Promise.all([
      on ? this.space(ctx) : null,
      this.entitlements.can(ctx, 'community.insights'),
      this.entitlements.can(ctx, 'community.recognition'),
      this.entitlements.can(ctx, 'community.campaigns'),
      this.entitlements.can(ctx, 'community.library'),
    ]);
    const off: CommunitySectionId[] = [];
    // The company's leaderboard is about colleagues, so outside guests don't get it.
    if (!board || ctx.role === 'guest') off.push('leaderboard');
    if (!campaigns) off.push('campaigns');
    if (!library) off.push('library');
    return {
      insights,
      off,
      publisher: !!sp,
      toApprove: sp?.manager
        ? await this.db
            .for(ctx.tenantId)
            .social_posts.countDocuments({ company: true, status: 'review' })
        : 0,
    };
  }
}
