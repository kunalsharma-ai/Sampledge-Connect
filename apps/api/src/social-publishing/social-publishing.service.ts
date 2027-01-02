import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { Filter } from 'mongodb';
import {
  API_PREFIX,
  ComposeSocialPostSchema,
  ConnectDirectSchema,
  SOCIAL_PLATFORMS,
  MoveSocialPostSchema,
  SOCIAL_PLATFORM_BY_ID,
  SocialReviewSchema,
  StartConnectSchema,
  UpdateAccountSchema,
  canMoveSocialPost,
  checkSocialTarget,
  manualStepsFor,
  mergeSocialVariant,
  socialEngagement,
  socialFullText,
  socialProviderId,
  tenantCan,
  type ComposeSocialPost,
  type ConnectedSocialAccount,
  type HubPerson,
  type IntegrationProviderDef,
  type SocialAccountOptions,
  type SocialAnalytics,
  type SocialApproval,
  type SocialChangedEvent,
  type SocialCheckInput,
  type SocialDeliveryStatus,
  type SocialDeliveryView,
  type SocialHistoryAction,
  type SocialIssue,
  type SocialListTab,
  type SocialMediaMeta,
  type SocialMetrics,
  type SocialOverview,
  type SocialPlatformId,
  type SocialPostPage,
  type SocialPostStatus,
  type SocialPostView,
  type SocialReviewer,
  type SocialTrendDay,
  type UploadTicket,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import type {
  AttachmentDoc,
  SocialAccountDoc,
  SocialDeliveryDoc,
  SocialPostDoc,
} from '../database/documents.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { encryptSecret, decryptSecret } from '../integration-settings/cipher.js';
import { IntegrationAccessService } from '../integration-hub/integration-access.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { AuditService } from '../audit/audit.service.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import {
  ADAPTERS,
  mastodonAdapter,
  normalizeServer,
  type AccountRef,
  type Adapter,
  type AdapterEnv,
  type ConnectedProfile,
  type Tokens,
} from './adapters.js';
import { PublishError, type FetchLike, type MediaHandle } from './http.js';
import { runJob } from '../health/jobs.js';
import { AppSwitches } from '../system/app-switches.service.js';

const STATE_TTL_S = 600;
const TICK_MS = 3_000;
/** Publishing jobs one API process runs at once (uploads stream, so this bounds sockets, not RAM). */
const MAX_ACTIVE = 2;
const LEASE_MS = 45 * 60_000;
const MAX_AUTO_ATTEMPTS = 3;
const BACKOFF_MS = [60_000, 5 * 60_000, 15 * 60_000];
/** How often drafts whose planned day has come are looked for. */
const REMIND_EVERY_MS = 60_000;
const METRICS_EVERY_MS = 30 * 60_000;
const MEDIA_LINK_TTL_S = 24 * 3600;
/** Long videos for YouTube/Facebook; storage quotas still apply. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024 * 1024;
/** Platforms that tell how many followers an account has. */
const ASKS_FOLLOWERS = SOCIAL_PLATFORMS.map((p) => p.id).filter((id) => ADAPTERS[id]?.followers);
const MANUAL: SocialPlatformId[] = ['whatsapp_channel', 'snapchat'];

/**
 * Whose accounts and posts a request is about. The company's belong to the workspace
 * (docs/company-social.md); who may use them is decided by CompanySocialService, which makes
 * the space. Everything else is a person's own.
 */
export interface SocialSpace {
  /** Connects accounts, approves, and changes any company post. */
  manager: boolean;
  /** This person's posts wait for a manager. */
  approval: boolean;
}
type Space = SocialSpace | null;

/** What the hub does when something happens to a company account or post. */
export interface CompanySocialHooks {
  people(tenantId: string, ids: string[]): Promise<(id: string) => HubPerson>;
  changed(tenantId: string, e: Omit<SocialChangedEvent, 'company'>): void;
  /** Every account has answered (or needs a person). */
  settled(post: SocialPostDoc, text: { title: string; body: string }): Promise<void>;
  /** It is out on at least one account. */
  published(post: SocialPostDoc): Promise<void>;
}

interface PendingConnect {
  tenantId: string;
  company?: boolean;
  userId: string;
  platform: SocialPlatformId;
  verifier: string;
  returnTo: string;
  server: string | null;
  brand: string | null;
}

const toIso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const emptyMetrics = (): SocialMetrics => ({
  reach: null,
  impressions: null,
  views: null,
  likes: null,
  comments: null,
  shares: null,
  saves: null,
});

function sumMetrics(list: (SocialMetrics | null)[]): SocialMetrics {
  const sum = emptyMetrics();
  for (const m of list)
    for (const k of Object.keys(sum) as (keyof SocialMetrics)[]) {
      const v = m?.[k];
      if (typeof v === 'number') sum[k] = (sum[k] ?? 0) + v;
    }
  return sum;
}

/** App-key provider for an OAuth platform (Settings → Integrations → Social publishing). */
function providerDef(p: (typeof SOCIAL_PLATFORMS)[number]): IntegrationProviderDef {
  const extra: IntegrationProviderDef['fields'] = [];
  if (p.id === 'linkedin')
    extra.push(
      {
        key: 'companyPages',
        label: 'Company Pages (Community Management API approved)',
        type: 'boolean',
        default: false,
        help: 'Turn on once LinkedIn approved your app for the Community Management API.',
      },
      {
        key: 'apiVersion',
        label: 'LinkedIn API version',
        type: 'string',
        default: '202610',
        help: 'YYYYMM; LinkedIn retires versions after a year.',
      },
    );
  if (p.id === 'facebook' || p.id === 'instagram' || p.id === 'threads')
    extra.push({
      key: 'graphVersion',
      label: 'Graph API version',
      type: 'string',
      default: 'v23.0',
    });
  const idLabel =
    p.id === 'tiktok'
      ? 'Client key'
      : p.id === 'facebook' || p.id === 'instagram' || p.id === 'threads'
        ? 'App ID'
        : 'Client ID';
  return {
    id: socialProviderId(p.id),
    label: `${p.name} publishing`,
    description: `Lets people connect their own ${p.name} accounts and publish to them (${p.accountKinds.toLowerCase()}). ${p.notes[0] ?? ''}`,
    category: 'social',
    fields: [
      { key: 'clientId', label: idLabel, type: 'string', required: true },
      {
        key: 'clientSecret',
        label: p.id === 'tiktok' ? 'Client secret' : 'App secret',
        type: 'secret',
        required: true,
      },
      ...extra,
    ],
    scopes: ['tenant', 'platform'],
    testable: true,
  };
}

/**
 * Social publishing (docs/social-publishing.md): connected accounts, one-click publishing to
 * many of them, scheduling, drafts, retries and analytics.
 *
 * Load is kept low on purpose: publishing runs as queued jobs (MongoDB is the queue, claimed
 * with one atomic update, at most two at a time per API process), media is streamed from
 * storage to the platform in bounded chunks, nothing is transcoded on the server, and platform
 * processing is checked later instead of holding a worker.
 */
@Injectable()
export class SocialPublishingService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('SocialPublishing');
  private timer: NodeJS.Timeout | null = null;
  private metricsTimer: NodeJS.Timeout | null = null;
  private remindTimer: NodeJS.Timeout | null = null;
  private active = 0;
  /** Swapped in tests to talk to fake platforms. */
  fetch: FetchLike = (...a) => fetch(...a);
  /** Set by CompanySocialService. */
  hooks: CompanySocialHooks | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly settings: IntegrationSettingsService,
    private readonly access: IntegrationAccessService,
    private readonly attachments: AttachmentsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    private readonly network: NetworkTenant,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly switches: AppSwitches,
  ) {}

  onModuleInit() {
    for (const p of SOCIAL_PLATFORMS) {
      if (!p.needsApp) continue;
      const adapter = ADAPTERS[p.id];
      this.settings.register(providerDef(p), {
        test: async (values) =>
          adapter?.testApp
            ? adapter.testApp({ fetch: this.fetch, redirectUri: this.redirectUri(), app: values })
            : { ok: true, message: 'Saved' },
      });
    }
    if (this.cfg.NODE_ENV === 'test') return; // tests run the queue with runDue()
    this.timer = setInterval(
      () => void runJob('social-publishing.tick', () => this.tick()),
      TICK_MS,
    );
    this.timer.unref();
    this.metricsTimer = setInterval(
      () => void this.refreshDueMetrics().catch((e) => this.log.warn(String(e))),
      METRICS_EVERY_MS,
    );
    this.metricsTimer.unref();
    this.remindTimer = setInterval(
      () => void runJob('social-publishing.drafts', () => this.remindDrafts()),
      REMIND_EVERY_MS,
    );
    this.remindTimer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    if (this.metricsTimer) clearInterval(this.metricsTimer);
    if (this.remindTimer) clearInterval(this.remindTimer);
  }

  // ───────────────────────────────────────────────────────────── whose it is

  of(ctx: TenantContext, sp: Space) {
    return sp
      ? { company: true as const }
      : { userId: ctx.userId, company: { $ne: true as const } };
  }

  /** Company drafts are their author's until they are sent on; the rest is the team's. */
  private postsOf(ctx: TenantContext, sp: Space): Filter<SocialPostDoc> {
    return sp
      ? { company: true, $or: [{ status: { $ne: 'draft' } }, { userId: ctx.userId }] }
      : this.of(ctx, null);
  }

  private async post(ctx: TenantContext, id: string, sp: Space): Promise<SocialPostDoc> {
    const post = await this.db
      .for(ctx.tenantId)
      .social_posts.findOne({ $and: [{ _id: id }, this.postsOf(ctx, sp)] });
    if (!post) throw notFound('Post');
    return post;
  }

  /** A post the caller may change: their own, and for managers every company post. */
  private async editable(ctx: TenantContext, id: string, sp: Space): Promise<SocialPostDoc> {
    const post = await this.post(ctx, id, sp);
    if (sp && !sp.manager && post.userId !== ctx.userId)
      throw forbidden('Only its author and the people who manage the hub can change this post');
    return post;
  }

  /** Live: a person's own things on their devices, the company's for everyone who works on them. */
  tell(
    d: { tenantId: string; userId: string; company?: boolean },
    e: Omit<SocialChangedEvent, 'company'>,
  ) {
    if (d.company) this.hooks?.changed(d.tenantId, e);
    else this.realtime.toUser(d.tenantId, d.userId, 'social:changed', e);
  }

  // ───────────────────────────────────────────────────────────── addresses

  redirectUri() {
    const base = (this.cfg.PUBLIC_API_URL ?? `http://localhost:4000${API_PREFIX}`).replace(
      /\/+$/,
      '',
    );
    return `${base}/v1/social-publishing/oauth/callback`;
  }

  private webBase() {
    try {
      return new URL((this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').trim()).origin;
    } catch {
      return 'http://localhost:3000';
    }
  }

  /** Instagram/Threads/TikTok photos download media from us: needs a public https address. */
  private publicMediaOk() {
    if (this.cfg.NODE_ENV === 'test') return true;
    const u = this.cfg.PUBLIC_API_URL ?? '';
    return (
      /^https:\/\//.test(u) &&
      !/\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u)
    );
  }

  private safeReturn(returnTo: string | undefined): string {
    const fallback = `${this.webBase()}/app?s=publishing`;
    if (!returnTo) return fallback;
    try {
      const u = new URL(returnTo, this.webBase());
      if (u.origin === this.webBase()) return u.toString();
      // The phone app's own scheme (and Expo Go in development).
      if (
        u.protocol === 'sampledge:' ||
        (this.cfg.NODE_ENV !== 'production' && u.protocol === 'exp:')
      )
        return u.toString();
    } catch {
      /* fall through */
    }
    return fallback;
  }

  // ───────────────────────────────────────────────────────────── platform setup

  private async appValues(tenantId: string, platform: SocialPlatformId) {
    const def = SOCIAL_PLATFORM_BY_ID[platform];
    if (!def.needsApp) return null;
    const r = await this.settings.get(tenantId, socialProviderId(platform));
    return r?.enabled ? r.values : null;
  }

  private platformOff(platform: SocialPlatformId) {
    return this.switches.isOff(`integration.${socialProviderId(platform)}`);
  }

  private env(app: AdapterEnv['app']): AdapterEnv {
    return { fetch: this.fetch, redirectUri: this.redirectUri(), app };
  }

  private async platformStatus(ctx: TenantContext, platform: SocialPlatformId) {
    const def = SOCIAL_PLATFORM_BY_ID[platform];
    if (this.platformOff(platform))
      return {
        platform,
        ready: false,
        allowed: true,
        reason: `${def.name} is switched off on SampConnect right now`,
      };
    const allowed = def.needsApp
      ? await this.access.canUse(ctx.tenantId, ctx.userId, socialProviderId(platform))
      : true;
    const app = def.needsApp ? await this.appValues(ctx.tenantId, platform) : null;
    const ready = !def.needsApp || !!app;
    return {
      platform,
      ready,
      allowed,
      reason: !allowed
        ? 'Your workspace owner hasn’t given you access to this platform'
        : !ready
          ? `Not set up yet: the ${def.name} app keys go in Settings → Integrations → Social publishing`
          : null,
    };
  }

  async overview(ctx: TenantContext, sp: Space = null): Promise<SocialOverview> {
    const t = this.db.for(ctx.tenantId);
    const [platforms, accounts, counts] = await Promise.all([
      Promise.all(SOCIAL_PLATFORMS.map((p) => this.platformStatus(ctx, p.id))),
      t.social_accounts.find(this.of(ctx, sp), { sort: { connectedAt: 1 } }).toArray(),
      this.counts(ctx, sp),
    ]);
    return {
      platforms,
      accounts: sp
        ? await this.companyAccounts(ctx.tenantId, accounts)
        : accounts.map((a) => accountView(a)),
      redirectUri: this.redirectUri(),
      publicMediaOk: this.publicMediaOk(),
      counts,
      canManageApps: tenantCan(ctx, 'integrations.manage'),
    };
  }

  /** The company's accounts with who connected them, their followers and last 30 days. */
  private async companyAccounts(tenantId: string, accounts: SocialAccountDoc[]) {
    const t = this.db.for(tenantId);
    const [ds, person] = await Promise.all([
      t.social_deliveries
        .find(
          {
            accountId: { $in: accounts.map((a) => a._id) },
            status: 'published',
            publishedAt: { $gte: new Date(Date.now() - 30 * 86400_000) },
          },
          { sort: { publishedAt: -1 } },
        )
        .toArray(),
      this.people(
        tenantId,
        accounts.map((a) => a.userId),
      ),
    ]);
    const words = new Map(
      (
        await t.social_posts
          .find(
            { _id: { $in: [...new Set(ds.map((d) => d.postId))] } },
            { projection: { caption: 1, title: 1 } },
          )
          .toArray()
      ).map((p) => [p._id, (p.title || p.caption).slice(0, 140)]),
    );
    return accounts.map((a): ConnectedSocialAccount => {
      const mine = ds.filter((d) => d.accountId === a._id);
      const last = mine[0];
      return {
        ...accountView(a),
        company: {
          owner: person(a.userId)?.name ?? null,
          followers: a.followers ?? null,
          syncedAt: toIso(a.syncedAt),
          activity: {
            posts: mine.length,
            totals: sumMetrics(mine.map((d) => d.metrics)),
            latest: last
              ? {
                  postId: last.postId,
                  text: words.get(last.postId) ?? '',
                  url: last.remoteUrl,
                  at: last.publishedAt!.toISOString(),
                }
              : null,
          },
        },
      };
    });
  }

  private async people(tenantId: string, ids: string[]): Promise<(id: string) => HubPerson | null> {
    return this.hooks ? this.hooks.people(tenantId, ids) : () => null;
  }

  private async counts(ctx: TenantContext, sp: Space) {
    const t = this.db.for(ctx.tenantId);
    const rows = await t.social_posts
      .aggregate<{ _id: string; n: number }>([
        { $match: this.postsOf(ctx, sp) },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ])
      .toArray();
    const c = Object.fromEntries(rows.map((r) => [r._id, r.n])) as Record<string, number>;
    const toReview = sp
      ? sp.manager
        ? (c.review ?? 0)
        : 0
      : await t.social_posts.countDocuments(this.askedOf(ctx));
    return {
      scheduled: c.scheduled ?? 0,
      publishing: c.publishing ?? 0,
      failed: (c.failed ?? 0) + (c.partial ?? 0),
      drafts: c.draft ?? 0,
      needsAction: c.needs_action ?? 0,
      review: c.review ?? 0,
      toReview,
    };
  }

  // ───────────────────────────────────────────────────────────── connecting

  private assertConnects(sp: Space) {
    if (sp && !sp.manager)
      throw forbidden('Only the people who manage the hub can connect or change company accounts');
  }

  async startConnect(
    ctx: TenantContext,
    body: unknown,
    sp: Space = null,
  ): Promise<{ authorizeUrl: string }> {
    this.assertConnects(sp);
    const req = parse(StartConnectSchema, body);
    await this.rateLimit.consume('social_connect', `${ctx.tenantId}:${ctx.userId}`);
    const def = SOCIAL_PLATFORM_BY_ID[req.platform];
    const adapter = ADAPTERS[req.platform];
    if (!adapter?.authorizeUrl)
      throw new AppError('VALIDATION_FAILED', `${def.name} connects without a sign-in page`);
    const st = await this.platformStatus(ctx, req.platform);
    if (!st.allowed || !st.ready) throw forbidden(st.reason ?? 'Not available');
    let app = await this.appValues(ctx.tenantId, req.platform);
    let server: string | null = null;
    if (def.auth === 'instance_oauth') {
      server = normalizeServer(req.server);
      app = await this.instanceApp(server);
    }
    const state = randomBytes(24).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const pending: PendingConnect = {
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      ...(sp ? { company: true } : {}),
      platform: req.platform,
      verifier,
      returnTo: this.safeReturn(req.returnTo),
      server,
      brand: req.brand?.trim() || null,
    };
    await this.redis.set(`social:oauth:${state}`, JSON.stringify(pending), 'EX', STATE_TTL_S);
    return { authorizeUrl: adapter.authorizeUrl(this.env(app), { state, challenge, server }) };
  }

  /** Mastodon: SampConnect registers itself once per server (no admin keys needed). */
  private async instanceApp(server: string) {
    const col = this.db.socialInstanceApps;
    const have = await col.findOne({ _id: server });
    if (have && have.redirectUri === this.redirectUri())
      return { clientId: have.clientId, clientSecret: decryptSecret(have.clientSecret) };
    const r = await mastodonAdapter.register(this.env(null), server);
    await col.updateOne(
      { _id: server },
      {
        $set: {
          clientId: r.clientId,
          clientSecret: encryptSecret(r.clientSecret),
          redirectUri: this.redirectUri(),
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );
    return r;
  }

  /** The platform sent the person back. Returns where to send the browser next. */
  async callback(q: Record<string, string | undefined>): Promise<string> {
    const state = q.state ?? '';
    const raw = state ? await this.redis.getdel(`social:oauth:${state}`) : null;
    if (!raw)
      return `${this.webBase()}/app?s=publishing&social_error=${encodeURIComponent('The sign-in took too long or was already used. Try connecting again.')}`;
    const p = JSON.parse(raw) as PendingConnect;
    const back = (params: Record<string, string>) => {
      const u = new URL(p.returnTo);
      for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
      return u.toString();
    };
    const def = SOCIAL_PLATFORM_BY_ID[p.platform];
    if (q.error || !q.code)
      return back({
        social_error:
          q.error === 'access_denied' || q.error === 'user_denied'
            ? `You cancelled connecting ${def.name}.`
            : `${def.name} didn’t connect: ${q.error_description ?? q.error ?? 'no code returned'}`,
      });
    try {
      const app =
        def.auth === 'instance_oauth'
          ? await this.instanceApp(p.server!)
          : await this.appValues(p.tenantId, p.platform);
      const adapter = ADAPTERS[p.platform]!;
      const profiles = await adapter.exchange!(this.env(app), {
        code: q.code,
        verifier: p.verifier,
        server: p.server,
      });
      const saved = await this.saveProfiles(
        p.tenantId,
        p.userId,
        p.platform,
        profiles,
        p.brand,
        p.company,
      );
      return back({ social_connected: p.platform, social_count: String(saved.length) });
    } catch (err) {
      const message =
        err instanceof PublishError
          ? err.message
          : `${def.name} didn’t connect (${(err as Error).message})`;
      this.log.warn(`connect ${p.platform} failed: ${(err as Error).message}`);
      return back({ social_error: message });
    }
  }

  async connectDirect(ctx: TenantContext, body: unknown, sp: Space = null) {
    this.assertConnects(sp);
    const req = parse(ConnectDirectSchema, body);
    await this.rateLimit.consume('social_connect', `${ctx.tenantId}:${ctx.userId}`);
    const def = SOCIAL_PLATFORM_BY_ID[req.platform];
    if (def.auth === 'manual') {
      const name = (req.target ?? '').trim() || def.name;
      const profiles: ConnectedProfile[] = [
        {
          remoteId: `manual:${name.toLowerCase()}`,
          kind: 'manual',
          name,
          handle: null,
          avatarUrl: null,
          profileUrl: null,
          tokens: { accessToken: '' },
          scopes: [],
        },
      ];
      const saved = await this.saveProfiles(
        ctx.tenantId,
        ctx.userId,
        req.platform,
        profiles,
        req.brand ?? null,
        !!sp,
      );
      return { accounts: saved.map((a) => accountView(a)) };
    }
    const adapter = ADAPTERS[req.platform];
    if (!adapter?.connectDirect)
      throw new AppError('VALIDATION_FAILED', `${def.name} connects with its sign-in page`);
    try {
      const profiles = await adapter.connectDirect(this.env(null), {
        secret: req.secret,
        target: req.target,
        server: req.server,
      });
      const saved = await this.saveProfiles(
        ctx.tenantId,
        ctx.userId,
        req.platform,
        profiles,
        req.brand ?? null,
        !!sp,
      );
      return {
        accounts: saved.map((a) => accountView(a)),
        // Webhook: the signing secret, shown once so the receiver can check signatures.
        ...(req.platform === 'webhook' ? { signingSecret: profiles[0]!.tokens.accessToken } : {}),
      };
    } catch (err) {
      if (err instanceof PublishError) throw new AppError('VALIDATION_FAILED', err.message);
      throw err;
    }
  }

  private async saveProfiles(
    tenantId: string,
    userId: string,
    platform: SocialPlatformId,
    profiles: ConnectedProfile[],
    brand: string | null,
    company = false,
  ): Promise<SocialAccountDoc[]> {
    // LinkedIn also hands over the person who signed in; a company never posts as them.
    if (company && platform === 'linkedin') {
      profiles = profiles.filter((p) => p.kind !== 'profile');
      if (!profiles.length)
        throw new PublishError(
          'no_pages',
          'LinkedIn shared no Company Page. Sign in as an admin of the page; the LinkedIn app also needs the Community Management API, switched on in Settings → Integrations.',
        );
    }
    const t = this.db.for(tenantId);
    const now = new Date();
    const out: SocialAccountDoc[] = [];
    for (const pr of profiles) {
      const set = {
        kind: pr.kind,
        name: pr.name.slice(0, 120),
        handle: pr.handle,
        avatarUrl: pr.avatarUrl,
        profileUrl: pr.profileUrl,
        server: pr.server ?? null,
        tokens: encryptSecret(JSON.stringify(pr.tokens)),
        tokenExpiresAt: pr.tokens.expiresAt ? new Date(pr.tokens.expiresAt) : null,
        scopes: pr.scopes,
        status: 'connected' as const,
        statusReason: null,
        updatedAt: now,
      };
      const existing = await t.social_accounts.findOne({
        platform,
        remoteId: pr.remoteId,
        ...(company ? { company: true } : { userId, company: { $ne: true } }),
      });
      if (existing) {
        await t.social_accounts.updateOne(
          { _id: existing._id },
          { $set: { ...set, ...(brand ? { brand } : {}), ...(company ? { userId } : {}) } },
        );
        out.push({ ...existing, ...set, brand: brand ?? existing.brand });
      } else {
        const doc = await t.social_accounts.insertOne({
          _id: newId(),
          userId,
          ...(company ? { company: true, followers: null, syncedAt: null } : {}),
          platform,
          remoteId: pr.remoteId,
          brand,
          connectedAt: now,
          lastPublishedAt: null,
          ...set,
        });
        out.push(doc);
      }
      if (company)
        await this.record(
          out.at(-1)!,
          existing ? 'company_social.reconnected' : 'company_social.connected',
          userId,
        );
    }
    if (company) {
      if (this.cfg.NODE_ENV !== 'test') for (const a of out) void this.syncFollowers(a);
    } else
      await this.audit.record({
        tenantId,
        actorId: userId,
        action: 'social.account_connected',
        target: { type: 'social_platform', id: platform },
        metadata: { count: out.length },
      });
    this.tell({ tenantId, userId, company }, { scope: 'accounts' });
    return out;
  }

  /** The history of the company's connections, in the audit log. */
  private record(a: SocialAccountDoc, action: SocialHistoryAction, actorId: string | null) {
    return this.audit.record({
      tenantId: a.tenantId,
      actorId,
      action,
      target: { type: 'company_social_account', id: a._id },
      metadata: { platform: a.platform, account: a.handle ?? a.name },
    });
  }

  private async ownAccount(ctx: TenantContext, id: string, sp: Space) {
    const a = await this.db
      .for(ctx.tenantId)
      .social_accounts.findOne({ _id: id, ...this.of(ctx, sp) });
    if (!a) throw notFound('Account');
    return a;
  }

  async updateAccount(ctx: TenantContext, id: string, body: unknown, sp: Space = null) {
    this.assertConnects(sp);
    const req = parse(UpdateAccountSchema, body);
    const a = await this.ownAccount(ctx, id, sp);
    const set: Partial<SocialAccountDoc> = { updatedAt: new Date() };
    if (req.brand !== undefined) set.brand = req.brand?.trim() || null;
    if (req.name) set.name = req.name.trim();
    await this.db.for(ctx.tenantId).social_accounts.updateOne({ _id: a._id }, { $set: set });
    this.tell(a, { scope: 'accounts' });
    return accountView({ ...a, ...set });
  }

  /** Disconnect: revoke on the platform where it allows (best effort), then forget the tokens. */
  async disconnect(ctx: TenantContext, id: string, sp: Space = null) {
    this.assertConnects(sp);
    const a = await this.ownAccount(ctx, id, sp);
    const t = this.db.for(ctx.tenantId);
    const adapter = ADAPTERS[a.platform];
    if (adapter?.revoke && a.status === 'connected') {
      const app =
        a.platform === 'mastodon'
          ? null
          : await this.appValues(ctx.tenantId, a.platform).catch(() => null);
      await adapter
        .revoke(this.env(app), this.ref(a))
        .catch((e) => this.log.warn(`revoke ${a.platform}: ${String(e)}`));
    }
    const pending = await t.social_deliveries
      .find(
        { accountId: a._id, status: { $in: ['draft', 'queued'] } },
        { projection: { postId: 1 } },
      )
      .toArray();
    await t.social_deliveries.updateMany(
      { accountId: a._id, status: { $in: ['draft', 'queued'] } },
      {
        $set: {
          status: 'canceled',
          error: {
            code: 'disconnected',
            message: 'The account was disconnected',
            retryable: false,
          },
          updatedAt: new Date(),
        },
      },
    );
    await t.social_accounts.deleteMany({ _id: a._id });
    for (const postId of new Set(pending.map((d) => d.postId)))
      await this.recompute(ctx.tenantId, postId);
    if (a.company) await this.record(a, 'company_social.disconnected', ctx.userId);
    else
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'social.account_disconnected',
        target: { type: 'social_platform', id: a.platform },
      });
    this.tell(a, { scope: 'accounts' });
    return { ok: true as const };
  }

  async accountOptions(
    ctx: TenantContext,
    id: string,
    sp: Space = null,
  ): Promise<SocialAccountOptions> {
    const a = await this.ownAccount(ctx, id, sp);
    const adapter = ADAPTERS[a.platform];
    if (!adapter?.options) return { fields: {} };
    try {
      const ref = await this.freshRef(a);
      return await adapter.options(this.env(await this.appValues(ctx.tenantId, a.platform)), ref);
    } catch (err) {
      if (err instanceof PublishError) {
        if (err.reconnect) await this.markReconnect(a, err.message);
        throw new AppError('VALIDATION_FAILED', err.message);
      }
      throw err;
    }
  }

  private ref(a: SocialAccountDoc): AccountRef {
    let tokens: Tokens = { accessToken: '' };
    try {
      tokens = a.tokens ? (JSON.parse(decryptSecret(a.tokens)) as Tokens) : tokens;
    } catch {
      /* unreadable: treated as needing reconnect */
    }
    return { remoteId: a.remoteId, handle: a.handle, server: a.server, tokens };
  }

  /** Tokens refreshed when they expire within 5 minutes. */
  private async freshRef(a: SocialAccountDoc): Promise<AccountRef> {
    const ref = this.ref(a);
    if (a.status !== 'connected')
      throw new PublishError('reconnect', `Reconnect ${a.name} first`, false, true);
    const exp = ref.tokens.expiresAt ?? null;
    if (!exp || exp - Date.now() > 5 * 60_000) return ref;
    const adapter = ADAPTERS[a.platform];
    if (!adapter?.refresh) {
      if (exp < Date.now())
        throw new PublishError(
          'expired',
          `The ${SOCIAL_PLATFORM_BY_ID[a.platform].name} connection expired. Reconnect it.`,
          false,
          true,
        );
      return ref;
    }
    const app = await this.appValues(a.tenantId, a.platform);
    const tokens = { ...ref.tokens, ...(await adapter.refresh(this.env(app), ref)) };
    tokens.extra = { ...ref.tokens.extra, ...tokens.extra };
    await this.db.for(a.tenantId).social_accounts.updateOne(
      { _id: a._id },
      {
        $set: {
          tokens: encryptSecret(JSON.stringify(tokens)),
          tokenExpiresAt: tokens.expiresAt ? new Date(tokens.expiresAt) : null,
          updatedAt: new Date(),
        },
      },
    );
    return { ...ref, tokens };
  }

  private async markReconnect(a: SocialAccountDoc, reason: string) {
    await this.db
      .for(a.tenantId)
      .social_accounts.updateOne(
        { _id: a._id },
        { $set: { status: 'needs_reconnect', statusReason: reason, updatedAt: new Date() } },
      );
    if (a.company && a.status === 'connected') await this.record(a, 'company_social.expired', null);
    this.tell(a, { scope: 'accounts' });
  }

  /** Asks the platform for the followers; one row a day keeps the growth. */
  private async syncFollowers(a: SocialAccountDoc): Promise<void> {
    const adapter = ADAPTERS[a.platform];
    const t = this.db.for(a.tenantId);
    let followers: number | null = null;
    try {
      const ref = await this.freshRef(a);
      const app = a.platform === 'mastodon' ? null : await this.appValues(a.tenantId, a.platform);
      if (adapter?.followers) followers = await adapter.followers(this.env(app), ref);
    } catch (err) {
      if (!(err instanceof PublishError))
        return this.log.warn(`followers ${a._id}: ${String(err)}`);
      if (err.reconnect) return this.markReconnect(a, err.message);
      // The platform is busy: keep the number we have and ask again later.
      if (err.retryable) return;
      // Refused: the access doesn't include this number, so it is unavailable.
    }
    const now = new Date();
    await t.social_accounts.updateOne({ _id: a._id }, { $set: { followers, syncedAt: now } });
    if (followers !== null)
      await t.social_stats.updateOne(
        { accountId: a._id, day: now.toISOString().slice(0, 10) },
        { $set: { followers, platform: a.platform } },
        { upsert: true },
      );
    this.tell(a, { scope: 'accounts' });
  }

  /** "Update now" on an account. */
  async syncAccount(ctx: TenantContext, id: string, sp: Space = null) {
    const a = await this.ownAccount(ctx, id, sp);
    await this.rateLimit.consume('social_connect', `${ctx.tenantId}:${ctx.userId}`);
    await this.syncFollowers(a);
    return { ok: true as const };
  }

  // ───────────────────────────────────────────────────────────── uploads

  async createUpload(ctx: TenantContext, body: unknown): Promise<UploadTicket> {
    const b = (body ?? {}) as Record<string, unknown>;
    const fileName = String(b.fileName ?? 'file').slice(0, 255);
    const mimeType = String(b.mimeType ?? 'application/octet-stream');
    const sizeBytes = Number(b.sizeBytes ?? 0);
    if (!/^(image|video)\//.test(mimeType))
      throw new AppError('VALIDATION_FAILED', 'Only photos and videos can be published');
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0)
      throw new AppError('VALIDATION_FAILED', 'File size missing');
    if (sizeBytes > MAX_UPLOAD_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Files for publishing can be up to 4 GB');
    const num = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : undefined);
    return this.attachments.createScopedUpload(ctx, `social:${ctx.userId}`, {
      fileName,
      mimeType,
      sizeBytes,
      width: num(b.width),
      height: num(b.height),
      durationMs: num(b.durationMs),
    });
  }

  // ───────────────────────────────────────────────────────────── composing

  /** Checks every target; used by the composer's "Check" and before saving. */
  async check(ctx: TenantContext, body: unknown, sp: Space = null) {
    const req = parse(ComposeSocialPostSchema, body);
    const accounts = await this.targetAccounts(ctx, req, sp);
    return { targets: this.issues(req, accounts) };
  }

  private issues(
    req: Pick<
      ComposeSocialPost,
      'format' | 'caption' | 'hashtags' | 'title' | 'link' | 'media' | 'targets'
    >,
    accounts: Map<string, SocialAccountDoc>,
  ) {
    const base: SocialCheckInput = {
      format: req.format,
      caption: req.caption,
      hashtags: req.hashtags,
      title: req.title,
      link: req.link,
      media: req.media,
    };
    return req.targets.map((tg) => {
      const a = accounts.get(tg.accountId)!;
      const issues: SocialIssue[] = checkSocialTarget(
        a.platform,
        mergeSocialVariant(base, tg.variant),
      );
      if (a.status !== 'connected')
        issues.unshift({
          level: 'error',
          field: 'account',
          message: `${a.name} must be reconnected first.`,
        });
      return { accountId: a._id, platform: a.platform, issues };
    });
  }

  private async targetAccounts(ctx: TenantContext, req: ComposeSocialPost, sp: Space) {
    const ids = [...new Set(req.targets.map((t) => t.accountId))];
    if (ids.length !== req.targets.length)
      throw new AppError('VALIDATION_FAILED', 'An account is listed twice');
    const rows = ids.length
      ? await this.db
          .for(ctx.tenantId)
          .social_accounts.find({ _id: { $in: ids }, ...this.of(ctx, sp) })
          .toArray()
      : [];
    if (rows.length !== ids.length) throw notFound('Account');
    // Company accounts: the hub's own list says who may publish.
    for (const a of rows) this.switches.assertIntegration(socialProviderId(a.platform));
    if (sp) return new Map(rows.map((r) => [r._id, r]));
    for (const a of rows) {
      const def = SOCIAL_PLATFORM_BY_ID[a.platform];
      if (
        def.needsApp &&
        !(await this.access.canUse(ctx.tenantId, ctx.userId, socialProviderId(a.platform)))
      )
        throw forbidden(`Your workspace owner hasn’t given you access to ${def.name}`);
    }
    return new Map(rows.map((r) => [r._id, r]));
  }

  /** Media must be the person's own finished uploads (publishing or Content Studio files). */
  private async checkMedia(ctx: TenantContext, req: ComposeSocialPost, sp: Space) {
    const all = [...req.media, ...req.targets.flatMap((t) => t.variant?.media ?? [])];
    const ids = [
      ...new Set([
        ...all.map((m) => m.attachmentId),
        ...(req.thumbnailId ? [req.thumbnailId] : []),
        ...req.targets.flatMap((t) => (t.variant?.thumbnailId ? [t.variant.thumbnailId] : [])),
      ]),
    ];
    if (!ids.length) return;
    const rows = await this.db
      .for(ctx.tenantId)
      .attachments.find({ _id: { $in: ids } })
      .toArray();
    const ok = new Set(
      rows
        .filter(
          (a) =>
            a.status === 'ready' &&
            !a.deletedAt &&
            a.uploaderId === ctx.userId &&
            (a.conversationId === `social:${ctx.userId}` || a.conversationId.startsWith('post:')),
        )
        .map((a) => a._id),
    );
    // A copied or corrected company post keeps the files it had.
    const rest = sp ? ids.filter((id) => !ok.has(id)) : [];
    if (rest.length) {
      const used = await this.db
        .for(ctx.tenantId)
        .social_posts.find({
          $and: [
            this.postsOf(ctx, sp),
            {
              $or: [
                { 'media.attachmentId': { $in: rest } },
                { 'targets.variant.media.attachmentId': { $in: rest } },
              ],
            } as Filter<SocialPostDoc>,
          ],
        })
        .toArray();
      const usable = new Set(
        rows.filter((a) => a.status === 'ready' && !a.deletedAt).map((a) => a._id),
      );
      const kept = await this.db
        .for(ctx.tenantId)
        .social_library.find({ company: true, 'media.attachmentId': { $in: rest } } as never)
        .toArray();
      for (const m of [
        ...used.flatMap((p) => [...p.media, ...p.targets.flatMap((x) => x.variant?.media ?? [])]),
        ...kept.flatMap((k) => k.media ?? []),
      ])
        if (usable.has(m.attachmentId)) ok.add(m.attachmentId);
    }
    // Content Studio files live in the network tenant for work sessions; those come through
    // "Publish elsewhere", which copies nothing and simply refers to the file it was given.
    for (const id of ids)
      if (!ok.has(id))
        throw new AppError(
          'VALIDATION_FAILED',
          'A photo or video isn’t uploaded yet (or isn’t yours)',
        );
  }

  async compose(ctx: TenantContext, body: unknown, sp: Space = null): Promise<SocialPostView> {
    const req = parse(ComposeSocialPostSchema, body);
    const t = this.db.for(ctx.tenantId);
    const prior = await t.social_posts.findOne({ userId: ctx.userId, clientId: req.clientId });
    if (prior) return this.view(ctx, prior, sp);
    await this.rateLimit.consume('social_publish', `${ctx.tenantId}:${ctx.userId}`);
    if (!req.draft && !req.targets.length)
      throw new AppError('VALIDATION_FAILED', 'Choose at least one account');
    const accounts = await this.targetAccounts(ctx, req, sp);
    await this.checkMedia(ctx, req, sp);
    const at = req.scheduledAt ? new Date(req.scheduledAt) : null;
    if (at && at.getTime() < Date.now() - 60_000)
      throw new AppError('VALIDATION_FAILED', 'The scheduled time is in the past');
    if (at && at.getTime() > Date.now() + 366 * 86400_000)
      throw new AppError('VALIDATION_FAILED', 'Schedule within a year');
    if (!req.draft) this.assertFits(req, accounts);
    const now = new Date();
    const reviewerIds = sp ? [] : await this.reviewersFor(ctx, req.reviewerIds);
    const review = this.reviewFor(sp, req.draft, reviewerIds);
    const post = await t.social_posts.insertOne({
      _id: newId(),
      userId: ctx.userId,
      ...(sp
        ? { company: true, review, hubChannelId: req.hubChannelId, hubPostId: null }
        : reviewerIds.length
          ? { review, reviewerIds }
          : {}),
      category: req.category || null,
      clientId: req.clientId,
      status: 'draft',
      format: req.format,
      caption: req.caption,
      hashtags: req.hashtags,
      title: req.title,
      link: req.link,
      media: req.media,
      thumbnailId: req.thumbnailId,
      targets: req.targets,
      scheduledAt: at,
      fromPostId: req.fromPostId,
      createdAt: now,
      updatedAt: now,
      publishedAt: null,
      notifiedStatus: null,
    });
    await this.createDeliveries(ctx.tenantId, post, accounts, req.draft || !!review);
    await this.recompute(ctx.tenantId, post._id);
    if (!req.draft && !review) this.kick();
    if (review && !sp) await this.askReviewers(ctx, post);
    return this.view(ctx, (await t.social_posts.findOne({ _id: post._id }))!, sp);
  }

  /** What someone without the last word sends on waits for a manager. */
  private reviewFor(
    sp: Space,
    draft: boolean,
    reviewerIds: string[] = [],
  ): SocialPostDoc['review'] {
    return (sp?.approval || (!sp && reviewerIds.length > 0)) && !draft
      ? { state: 'waiting', note: '', byId: null, at: new Date() }
      : null;
  }

  /** Who may be asked to look at a personal post: colleagues, or connections on the network. */
  async reviewerIdsOf(ctx: TenantContext): Promise<string[]> {
    const t = this.db.for(ctx.tenantId);
    const ids = (await this.network.isNetwork(ctx.tenantId))
      ? (
          await t.network_connections
            .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: 2000 })
            .toArray()
        ).map((c) => c.otherUserId)
      : ctx.role === 'guest'
        ? []
        : (
            await t.memberships
              .find({ role: { $ne: 'guest' } }, { projection: { userId: 1 }, limit: 5000 })
              .toArray()
          ).map((m) => m.userId);
    const rows = await t.users
      .find({ _id: { $in: ids }, status: 'active' }, { projection: { _id: 1 } })
      .toArray();
    return rows.map((u) => u._id).filter((id) => id !== ctx.userId);
  }

  private async reviewersFor(ctx: TenantContext, ids: string[]): Promise<string[]> {
    const wanted = [...new Set(ids)];
    if (!wanted.length) return [];
    const may = new Set(await this.reviewerIdsOf(ctx));
    if (wanted.some((id) => !may.has(id)))
      throw new AppError('VALIDATION_FAILED', 'You can only ask people you work or connect with');
    return wanted;
  }

  /** Personal posts of others that wait for the caller. */
  private askedOf(ctx: TenantContext): Filter<SocialPostDoc> {
    return {
      'reviewerIds.0': { $exists: true },
      reviewerIds: ctx.userId,
      status: 'review',
      company: { $ne: true },
    } as Filter<SocialPostDoc>;
  }

  async toReview(ctx: TenantContext): Promise<{ items: SocialPostView[] }> {
    const rows = await this.db
      .for(ctx.tenantId)
      .social_posts.find(this.askedOf(ctx), { sort: { updatedAt: 1 }, limit: 100 })
      .toArray();
    return { items: await this.views(ctx, rows, null) };
  }

  private async askReviewers(ctx: TenantContext, post: SocialPostDoc) {
    const name = (await this.people(ctx.tenantId, [ctx.userId]))(ctx.userId)?.name ?? 'Someone';
    const what = (post.title || post.caption).replace(/\s+/g, ' ').slice(0, 100) || 'A post';
    for (const userId of post.reviewerIds ?? []) {
      await this.notifications.notifySocial(ctx.tenantId, userId, {
        kind: 'social_review',
        postId: post._id,
        title: `${name} asks for your approval`,
        preview: `${name} asks you to look at “${what}” before it is published`,
      });
      this.realtime.toUser(ctx.tenantId, userId, 'social:changed', { scope: 'posts' });
    }
  }

  /** It no longer waits for these people: their lists and bells forget it. */
  private async unask(post: SocialPostDoc, label: string, but: string[] = []) {
    for (const userId of post.reviewerIds ?? [])
      if (!but.includes(userId)) {
        await this.notifications.markSocialDone(post.tenantId, userId, post._id, label);
        this.realtime.toUser(post.tenantId, userId, 'social:changed', { scope: 'posts' });
      }
  }

  /** The answer to a waiting post: a manager's (company), or one of the people its author asked. */
  async review(ctx: TenantContext, id: string, body: unknown, sp: Space = null) {
    if (sp && !sp.manager) throw forbidden('Only the people who manage the hub can approve posts');
    const req = parse(SocialReviewSchema, body);
    const approve = req.decision === 'approve';
    const t = this.db.for(ctx.tenantId);
    const post = sp
      ? await this.post(ctx, id, sp)
      : await t.social_posts.findOne({
          _id: id,
          reviewerIds: ctx.userId,
          company: { $ne: true },
        } as Filter<SocialPostDoc>);
    if (!post) throw notFound('Post');
    if (post.status !== 'review')
      throw new AppError('CONFLICT', 'This post isn’t waiting any more');
    if (approve) {
      const accounts = new Map(
        (
          await t.social_accounts
            .find({
              _id: { $in: post.targets.map((x) => x.accountId) },
              ...(sp ? { company: true } : { userId: post.userId, company: { $ne: true } }),
            })
            .toArray()
        ).map((a) => [a._id, a]),
      );
      if (accounts.size !== post.targets.length)
        throw new AppError(
          'CONFLICT',
          'One of its accounts was disconnected. Edit the post first.',
        );
      this.assertFits(post, accounts);
    }
    const now = new Date();
    // Decided once, and only on the words the manager saw.
    const done = await t.social_posts.findOneAndUpdate(
      { _id: id, status: 'review', updatedAt: new Date(req.seen) },
      {
        $set: {
          review: {
            state: approve ? 'approved' : 'changes',
            note: req.note,
            suggestion: approve ? '' : req.suggestion,
            byId: ctx.userId,
            at: now,
          },
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    );
    if (!done)
      throw new AppError('CONFLICT', 'The post was changed meanwhile. Read it again first.');
    if (approve) {
      const due = done.scheduledAt && done.scheduledAt > now ? done.scheduledAt : now;
      await t.social_deliveries.updateMany(
        { postId: id, status: 'draft' },
        { $set: { status: 'queued', dueAt: due, updatedAt: now } },
      );
    }
    await this.recompute(ctx.tenantId, id);
    if (sp)
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: approve ? 'company_social.approved' : 'company_social.sent_back',
        target: { type: 'social_post', id },
      });
    else {
      const name = (await this.people(ctx.tenantId, [ctx.userId]))(ctx.userId)?.name ?? 'Someone';
      const what = (post.title || post.caption).replace(/\s+/g, ' ').slice(0, 100) || 'Your post';
      await this.unask(post, approve ? 'Approved' : 'Sent back');
      await this.notifications.notifySocial(ctx.tenantId, post.userId, {
        kind: 'social_review',
        postId: id,
        title: approve ? `${name} approved your post` : `${name} asks for changes`,
        preview: approve
          ? `${name} approved “${what}”`
          : `${name} asks for changes to “${what}”${req.note ? `: ${req.note}` : ''}`,
        done: approve ? 'Approved' : null,
      });
    }
    if (approve) this.kick();
    return done;
  }

  private assertFits(
    p: Pick<
      ComposeSocialPost,
      'format' | 'caption' | 'hashtags' | 'title' | 'link' | 'media' | 'targets'
    >,
    accounts: Map<string, SocialAccountDoc>,
  ) {
    const bad = this.issues(p, accounts).filter((x) => x.issues.some((i) => i.level === 'error'));
    if (bad.length)
      throw new AppError('VALIDATION_FAILED', 'Some accounts can’t take this post yet', {
        targets: bad,
      } as never);
  }

  private async createDeliveries(
    tenantId: string,
    post: SocialPostDoc,
    accounts: Map<string, SocialAccountDoc>,
    draft: boolean,
  ) {
    const t = this.db.for(tenantId);
    const now = new Date();
    for (const tg of post.targets) {
      const a = accounts.get(tg.accountId)!;
      const manual = MANUAL.includes(a.platform);
      const due = post.scheduledAt ?? now;
      await t.social_deliveries.insertOne({
        _id: newId(),
        userId: post.userId,
        ...(post.company ? { company: true } : {}),
        postId: post._id,
        accountId: a._id,
        platform: a.platform,
        status: draft ? 'draft' : manual && due <= now ? 'needs_action' : 'queued',
        dueAt: draft ? null : due,
        leaseUntil: null,
        attempts: 0,
        processing: false,
        resume: null,
        error: null,
        remoteId: null,
        remoteUrl: null,
        publishedAt: null,
        metrics: null,
        metricsAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  /** Edits a draft or a scheduled post (before anything was published). */
  async update(
    ctx: TenantContext,
    id: string,
    body: unknown,
    sp: Space = null,
  ): Promise<SocialPostView> {
    const t = this.db.for(ctx.tenantId);
    const post = await this.editable(ctx, id, sp);
    if (!['draft', 'scheduled', 'review'].includes(post.status))
      throw new AppError('CONFLICT', 'Only drafts and scheduled posts can be edited');
    const req = parse(ComposeSocialPostSchema, { ...(body as object), clientId: post.clientId });
    const accounts = await this.targetAccounts(ctx, req, sp);
    await this.checkMedia(ctx, req, sp);
    if (!req.draft) {
      if (!req.targets.length)
        throw new AppError('VALIDATION_FAILED', 'Choose at least one account');
      this.assertFits(req, accounts);
    }
    const at = req.scheduledAt ? new Date(req.scheduledAt) : null;
    // Claim it back from the queue: only deliveries nobody picked up are replaced.
    const busy = await t.social_deliveries.countDocuments({
      postId: id,
      status: { $in: ['publishing', 'published'] },
    });
    if (busy) throw new AppError('CONFLICT', 'It started publishing already');
    if (sp) {
      // Nobody else changed it or decided on it since this was read.
      const mine = await t.social_posts.updateOne(
        { _id: id, updatedAt: post.updatedAt },
        { $set: { updatedAt: new Date() } },
      );
      if (!mine.matchedCount)
        throw new AppError('CONFLICT', 'The post was changed meanwhile. Open it again.');
    }
    const reviewerIds = sp ? [] : await this.reviewersFor(ctx, req.reviewerIds);
    const review = this.reviewFor(sp, req.draft, reviewerIds);
    if (!sp && post.status === 'review') await this.unask(post, 'Changed', reviewerIds);
    await t.social_deliveries.deleteMany({ postId: id });
    const next: Partial<SocialPostDoc> = {
      format: req.format,
      caption: req.caption,
      hashtags: req.hashtags,
      title: req.title,
      link: req.link,
      media: req.media,
      thumbnailId: req.thumbnailId,
      targets: req.targets,
      scheduledAt: at,
      updatedAt: new Date(),
      notifiedStatus: null,
      category: req.category || null,
      remindedAt: null,
      ...(sp
        ? {
            // A draft keeps what a manager asked for until it is sent again.
            review: req.draft && post.review?.state === 'changes' ? post.review : review,
            hubChannelId: req.hubChannelId,
          }
        : {
            reviewerIds,
            review: req.draft && post.review?.state === 'changes' ? post.review : review,
          }),
    };
    await t.social_posts.updateOne({ _id: id }, { $set: next });
    await this.createDeliveries(
      ctx.tenantId,
      { ...post, ...next } as SocialPostDoc,
      accounts,
      req.draft || !!review,
    );
    await this.recompute(ctx.tenantId, id);
    if (!req.draft && !review) this.kick();
    if (!sp) {
      await this.notifications.markSocialDone(ctx.tenantId, ctx.userId, id, 'Changed');
      if (review) await this.askReviewers(ctx, { ...post, ...next } as SocialPostDoc);
    }
    return this.get(ctx, id, sp);
  }

  /** Another day or time, from the calendar. What was published or is on its way stays put. */
  async move(ctx: TenantContext, id: string, body: unknown, sp: Space = null) {
    const at = new Date(parse(MoveSocialPostSchema, body).at);
    const t = this.db.for(ctx.tenantId);
    const post = await this.editable(ctx, id, sp);
    if (!canMoveSocialPost(post.status))
      throw new AppError('CONFLICT', 'Only drafts and scheduled posts can be moved');
    if (at.getTime() < Date.now() - 60_000)
      throw new AppError('VALIDATION_FAILED', 'Choose a time that is still to come');
    if (at.getTime() > Date.now() + 366 * 86400_000)
      throw new AppError('VALIDATION_FAILED', 'Schedule within a year');
    const now = new Date();
    // A new time is a change like any other: a manager looks at it again.
    const again = post.status === 'scheduled' && this.reviewFor(sp, false);
    if (post.status === 'scheduled') {
      const set = again
        ? { status: 'draft' as const, dueAt: null, updatedAt: now }
        : { dueAt: at, updatedAt: now };
      const all = await t.social_deliveries.countDocuments({
        postId: id,
        status: { $ne: 'canceled' },
      });
      const r = await t.social_deliveries.updateMany(
        { postId: id, status: 'queued', attempts: 0, processing: { $ne: true } },
        { $set: set },
      );
      if (r.matchedCount !== all) throw new AppError('CONFLICT', 'It started publishing already');
    }
    await t.social_posts.updateOne(
      { _id: id },
      {
        $set: {
          scheduledAt: at,
          updatedAt: now,
          remindedAt: null,
          ...(again ? { review: again } : {}),
        },
      },
    );
    await this.recompute(ctx.tenantId, id);
    return this.get(ctx, id, sp);
  }

  /** Drafts whose planned day has come: their author is told once (tests call it directly). */
  async remindDrafts(now = new Date()): Promise<number> {
    const posts = this.db.raw.collection<SocialPostDoc>('social_posts');
    for (let n = 0; ; n++) {
      const p = await posts.findOneAndUpdate(
        {
          status: 'draft',
          scheduledAt: { $lte: now, $gt: new Date(now.getTime() - 86400_000) },
          $or: [{ remindedAt: null }, { remindedAt: { $exists: false } }],
        },
        { $set: { remindedAt: now } },
        { returnDocument: 'after' },
      );
      if (!p) return n;
      const what = (p.title || p.caption).replace(/\s+/g, ' ').slice(0, 100) || 'Your draft';
      const text = {
        title: 'Time to post your draft',
        body: `“${what}” is planned for now. It is still a draft, so nothing was published.`,
      };
      if (p.company) await this.hooks?.settled(p, text);
      else
        await this.notifications.notifySocial(p.tenantId, p.userId, {
          kind: 'social_action',
          postId: p._id,
          title: text.title,
          preview: text.body,
        });
    }
  }

  async get(ctx: TenantContext, id: string, sp: Space = null): Promise<SocialPostView> {
    return this.view(ctx, await this.post(ctx, id, sp), sp);
  }

  /** Posts with a moment in this time, oldest first. */
  async calendar(ctx: TenantContext, from: Date, to: Date, sp: Space = null) {
    const range = { $gte: from, $lt: to };
    const rows = await this.db
      .for(ctx.tenantId)
      .social_posts.find(
        {
          $and: [
            this.postsOf(ctx, sp),
            { $or: [{ publishedAt: range }, { publishedAt: null, scheduledAt: range }] },
            { status: { $ne: 'canceled' } },
          ],
        },
        { sort: { scheduledAt: 1, publishedAt: 1 }, limit: 500 },
      )
      .toArray();
    return this.views(ctx, rows, sp);
  }

  async list(
    ctx: TenantContext,
    q: Record<string, string | undefined>,
    sp: Space = null,
  ): Promise<SocialPostPage> {
    const tab = (q.tab ?? 'all') as SocialListTab;
    const byTab: Record<SocialListTab, SocialPostStatus[] | null> = {
      all: null,
      review: ['review'],
      scheduled: ['scheduled'],
      published: ['published', 'partial'],
      failed: ['failed', 'partial'],
      drafts: ['draft'],
      needs_action: ['needs_action'],
    };
    const filter: Record<string, unknown> = { ...this.postsOf(ctx, sp) };
    const statuses = byTab[tab] ?? null;
    if (statuses) filter.status = { $in: statuses };
    if (q.platform) {
      const ids = await this.db.for(ctx.tenantId).social_deliveries.distinct('postId', {
        ...this.of(ctx, sp),
        platform: q.platform as SocialPlatformId,
      });
      filter._id = { $in: ids };
    }
    if (q.category) filter.category = q.category;
    const words = q.q?.trim().slice(0, 100);
    if (words) {
      const has = { $regex: words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      filter.$and = [{ $or: [{ caption: has }, { title: has }, { hashtags: has }] }];
    }
    if (q.cursor) filter.updatedAt = { $lt: new Date(q.cursor) };
    const limit = Math.min(50, Math.max(1, Number(q.limit ?? 20) || 20));
    const rows = await this.db
      .for(ctx.tenantId)
      .social_posts.find(filter as never, {
        sort: tab === 'scheduled' ? { scheduledAt: 1 } : { updatedAt: -1 },
        limit: limit + 1,
      })
      .toArray();
    const page = rows.slice(0, limit);
    const views = await this.views(ctx, page, sp);
    return {
      items: views,
      nextCursor:
        rows.length > limit && tab !== 'scheduled'
          ? page[page.length - 1]!.updatedAt.toISOString()
          : null,
    };
  }

  async cancel(ctx: TenantContext, id: string, sp: Space = null) {
    const t = this.db.for(ctx.tenantId);
    const asked = await this.editable(ctx, id, sp);
    await t.social_deliveries.updateMany(
      {
        postId: id,
        status: { $in: ['queued', 'draft', 'needs_action'] },
        processing: { $ne: true },
      },
      { $set: { status: 'canceled', updatedAt: new Date() } },
    );
    await this.recompute(ctx.tenantId, id);
    await this.notifications.markSocialDone(ctx.tenantId, ctx.userId, id, 'Cancelled');
    if (asked.status === 'review') await this.unask(asked, 'Cancelled');
    return this.get(ctx, id, sp);
  }

  async remove(ctx: TenantContext, id: string, sp: Space = null) {
    const t = this.db.for(ctx.tenantId);
    const post = await this.editable(ctx, id, sp);
    if (await t.social_deliveries.countDocuments({ postId: id, status: 'publishing' }))
      throw new AppError('CONFLICT', 'It is publishing right now; wait a moment');
    await t.social_deliveries.deleteMany({ postId: id });
    await t.social_posts.deleteMany({ _id: id });
    await this.notifications.markSocialDone(ctx.tenantId, ctx.userId, id, 'Removed');
    if (post.status === 'review') await this.unask(post, 'Removed');
    this.tell(post, { scope: 'posts', postId: id });
    return { ok: true as const };
  }

  /** Retry failed targets (all, or one). Published ones are never sent twice. */
  async retry(ctx: TenantContext, id: string, deliveryId?: string, sp: Space = null) {
    const t = this.db.for(ctx.tenantId);
    await this.editable(ctx, id, sp);
    const r = await t.social_deliveries.updateMany(
      { postId: id, status: 'failed', ...(deliveryId ? { _id: deliveryId } : {}) },
      {
        $set: {
          status: 'queued',
          dueAt: new Date(),
          attempts: 0,
          error: null,
          resume: null,
          processing: false,
          leaseUntil: null,
          updatedAt: new Date(),
        },
      },
    );
    if (!r.modifiedCount) throw new AppError('CONFLICT', 'Nothing to retry');
    await t.social_posts.updateOne({ _id: id }, { $set: { notifiedStatus: null } });
    await this.recompute(ctx.tenantId, id);
    this.kick();
    return this.get(ctx, id, sp);
  }

  /** "Finish in app" targets: the person posted it themselves. */
  async markPosted(
    ctx: TenantContext,
    id: string,
    deliveryId: string,
    body: unknown,
    sp: Space = null,
  ) {
    const url = String((body as { url?: unknown } | null)?.url ?? '').trim();
    const t = this.db.for(ctx.tenantId);
    await this.editable(ctx, id, sp);
    const d = await t.social_deliveries.findOne({ _id: deliveryId, postId: id });
    if (!d) throw notFound('Delivery');
    if (d.status !== 'needs_action') throw new AppError('CONFLICT', 'This one doesn’t need you');
    const now = new Date();
    await t.social_deliveries.updateOne(
      { _id: d._id },
      {
        $set: {
          status: 'published',
          publishedAt: now,
          remoteUrl: /^https:\/\//.test(url) ? url.slice(0, 1000) : null,
          remoteId: `manual:${d._id}`,
          updatedAt: now,
        },
      },
    );
    await this.recompute(ctx.tenantId, id);
    return this.get(ctx, id, sp);
  }

  // ───────────────────────────────────────────────────────────── views

  private async views(
    ctx: TenantContext,
    posts: SocialPostDoc[],
    sp: Space,
  ): Promise<SocialPostView[]> {
    if (!posts.length) return [];
    const { tenantId } = ctx;
    const t = this.db.for(tenantId);
    const ids = posts.map((p) => p._id);
    const [deliveries, links] = await Promise.all([
      t.social_deliveries.find({ postId: { $in: ids } }, { sort: { createdAt: 1 } }).toArray(),
      this.attachments.stableSignedUrls(
        tenantId,
        posts.flatMap((p) => p.media.map((m) => m.attachmentId)),
      ),
    ]);
    const accountIds = [...new Set(deliveries.map((d) => d.accountId))];
    const accounts = new Map(
      (
        await t.social_accounts
          .find({ _id: { $in: accountIds } }, { projection: { tokens: 0 } })
          .toArray()
      ).map((a) => [a._id, a]),
    );
    const person =
      sp || posts.some((p) => p.reviewerIds?.length)
        ? await this.people(
            tenantId,
            posts.flatMap((p) => [
              p.userId,
              ...(p.reviewerIds ?? []),
              ...(p.review?.byId ? [p.review.byId] : []),
            ]),
          )
        : () => null;
    const face = (id: string): SocialReviewer => {
      const u = person(id);
      return { userId: id, name: u?.name ?? 'Someone', avatarUrl: u?.avatarUrl ?? null };
    };
    return posts.map((p): SocialPostView => {
      const ds = deliveries.filter((d) => d.postId === p._id);
      return {
        ...(sp
          ? {
              company: {
                author: face(p.userId),
                review: p.review
                  ? {
                      state: p.review.state,
                      note: p.review.note,
                      suggestion: p.review.suggestion ?? '',
                      byName: (p.review.byId && person(p.review.byId)?.name) || null,
                      at: p.review.at.toISOString(),
                    }
                  : null,
                hubChannelId: p.hubChannelId ?? null,
                hubPostId: p.hubPostId ?? null,
                can: { edit: sp.manager || p.userId === ctx.userId, review: sp.manager },
              },
            }
          : p.reviewerIds?.length
            ? {
                approval: {
                  author: face(p.userId),
                  reviewers: p.reviewerIds.map(face),
                  state: p.review?.state ?? null,
                  note: p.review?.note ?? '',
                  suggestion: p.review?.suggestion ?? '',
                  byName: p.review?.byId ? face(p.review.byId).name : null,
                  at: toIso(p.review?.at),
                  mine: p.reviewerIds.includes(ctx.userId),
                } satisfies SocialApproval,
              }
            : {}),
        id: p._id,
        status: p.status,
        format: p.format,
        caption: p.caption,
        hashtags: p.hashtags,
        title: p.title,
        link: p.link,
        media: p.media.map((m) => ({ ...m, url: links.get(m.attachmentId)?.url ?? null })),
        thumbnailId: p.thumbnailId,
        targets: p.targets,
        deliveries: ds.map((d) => this.deliveryView(p, d, accounts.get(d.accountId))),
        scheduledAt: toIso(p.scheduledAt),
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        publishedAt: toIso(p.publishedAt),
        fromPostId: p.fromPostId,
        category: p.category ?? null,
        totals: sumMetrics(ds.map((d) => d.metrics)),
      };
    });
  }

  private async view(ctx: TenantContext, p: SocialPostDoc, sp: Space) {
    return (await this.views(ctx, [p], sp))[0]!;
  }

  private deliveryView(
    p: SocialPostDoc,
    d: SocialDeliveryDoc,
    a: SocialAccountDoc | undefined,
  ): SocialDeliveryView {
    const tg = p.targets.find((x) => x.accountId === d.accountId);
    const merged = mergeSocialVariant(
      {
        format: p.format,
        caption: p.caption,
        hashtags: p.hashtags,
        title: p.title,
        link: p.link,
        media: p.media,
      },
      tg?.variant,
    );
    let status: SocialDeliveryStatus = d.status;
    if (d.status === 'queued' && d.processing) status = 'processing';
    else if (
      d.status === 'queued' &&
      d.attempts === 0 &&
      d.dueAt &&
      d.dueAt.getTime() > Date.now() + 5_000
    )
      status = 'scheduled';
    return {
      id: d._id,
      accountId: d.accountId,
      platform: d.platform,
      accountName: a?.name ?? 'Disconnected account',
      accountHandle: a?.handle ?? null,
      status,
      error: d.error,
      attempts: d.attempts,
      dueAt: toIso(d.dueAt),
      publishedAt: toIso(d.publishedAt),
      remoteUrl: d.remoteUrl,
      metrics: d.metrics,
      metricsAt: toIso(d.metricsAt),
      caption: socialFullText(merged, d.platform),
      title: merged.title,
      mediaCount: merged.media.length,
      manualSteps: d.status === 'needs_action' ? manualStepsFor(d.platform, p.format) : null,
    };
  }

  /** Recomputes the job's status from its deliveries; notifies once when it settles. */
  private async recompute(tenantId: string, postId: string) {
    const t = this.db.for(tenantId);
    const post = await t.social_posts.findOne({ _id: postId });
    if (!post) return;
    const ds = await t.social_deliveries
      .find(
        { postId },
        {
          projection: {
            status: 1,
            dueAt: 1,
            attempts: 1,
            publishedAt: 1,
            platform: 1,
            processing: 1,
          },
        },
      )
      .toArray();
    const has = (s: SocialDeliveryDoc['status']) => ds.some((d) => d.status === s);
    let status: SocialPostStatus;
    if (!ds.length || ds.every((d) => d.status === 'draft'))
      status = post.review?.state === 'waiting' ? 'review' : 'draft';
    else if (has('queued') || has('publishing')) {
      const waiting = ds.filter((d) => d.status === 'queued' || d.status === 'publishing');
      status = waiting.every(
        (d) =>
          d.status === 'queued' &&
          !d.processing &&
          d.attempts === 0 &&
          d.dueAt &&
          d.dueAt.getTime() > Date.now() + 5_000,
      )
        ? 'scheduled'
        : 'publishing';
    } else if (ds.every((d) => d.status === 'canceled')) status = 'canceled';
    else if (has('needs_action')) status = 'needs_action';
    else if (has('failed')) status = has('published') ? 'partial' : 'failed';
    else status = 'published';
    const publishedAt =
      ds
        .filter((d) => d.publishedAt)
        .map((d) => d.publishedAt!)
        .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
    await t.social_posts.updateOne(
      { _id: postId },
      { $set: { status, publishedAt, updatedAt: new Date() } },
    );
    this.tell(post, { scope: 'posts', postId });
    if (post.company && publishedAt && post.hubChannelId && !post.hubPostId)
      await this.hooks?.published(post);
    if (
      ['published', 'partial', 'failed', 'needs_action'].includes(status) &&
      post.notifiedStatus !== status
    ) {
      await t.social_posts.updateOne({ _id: postId }, { $set: { notifiedStatus: status } });
      const names = (ids: SocialPlatformId[]) =>
        [...new Set(ids)].map((p) => SOCIAL_PLATFORM_BY_ID[p].name).join(', ');
      const ok = ds.filter((d) => d.status === 'published').map((d) => d.platform);
      const bad = ds.filter((d) => d.status === 'failed').map((d) => d.platform);
      const manual = ds.filter((d) => d.status === 'needs_action').map((d) => d.platform);
      const what = (post.title || post.caption).replace(/\s+/g, ' ').slice(0, 60) || 'Your post';
      if (post.company) {
        const live = ok.length ? ` It is live on ${names(ok)}.` : '';
        await this.hooks?.settled(
          post,
          status === 'published'
            ? { title: 'Company post published', body: `“${what}” is live on ${names(ok)}` }
            : status === 'needs_action'
              ? {
                  title: 'Finish a company post',
                  body: `Post “${what}” on ${names(manual)} from the app.${live}`,
                }
              : {
                  title: 'A company post failed',
                  body: `“${what}” failed on ${names(bad)}.${live}`,
                },
        );
      } else if (status === 'published')
        await this.notifications.notifySocial(tenantId, post.userId, {
          kind: 'social_published',
          postId,
          title: 'Published everywhere',
          preview: `“${what}” is live on ${names(ok)}`,
          done: 'Published',
        });
      else if (status === 'needs_action')
        await this.notifications.notifySocial(tenantId, post.userId, {
          kind: 'social_action',
          postId,
          title: 'Finish your post',
          preview: `Post “${what}” on ${names(manual)} from the app${ok.length ? ` (already live on ${names(ok)})` : ''}`,
        });
      else
        await this.notifications.notifySocial(tenantId, post.userId, {
          kind: 'social_failed',
          postId,
          title: status === 'partial' ? 'Some posts failed' : 'Publishing failed',
          preview: `“${what}” failed on ${names(bad)}${ok.length ? `; live on ${names(ok)}` : ''}. Open Social Studio to retry.`,
        });
    }
  }

  // ───────────────────────────────────────────────────────────── the queue

  /** Picks due jobs up to the concurrency cap. Each job runs to its next state and lets go. */
  async tick(): Promise<void> {
    while (this.active < MAX_ACTIVE) {
      const d = await this.claim();
      if (!d) return;
      this.active++;
      void this.deliver(d)
        .catch((e) => this.log.error(`delivery ${d._id}: ${String(e)}`))
        .finally(() => {
          this.active--;
        });
    }
  }

  /** Start due jobs now instead of waiting for the next tick (tests drive the queue themselves). */
  private kick() {
    if (this.cfg.NODE_ENV !== 'test') void this.tick().catch(() => null);
  }

  /** Tests: run every due job to completion, one at a time. */
  async runDue(max = 50): Promise<number> {
    let n = 0;
    for (; n < max; n++) {
      const d = await this.claim();
      if (!d) break;
      await this.deliver(d);
    }
    return n;
  }

  private async claim(): Promise<SocialDeliveryDoc | null> {
    if (this.switches.isOff('application')) return null;
    const now = new Date();
    return this.db.socialDeliveriesDue.findOneAndUpdate(
      {
        // What is due on a switched-off platform waits (docs/master-console.md → Switches).
        platform: { $nin: SOCIAL_PLATFORMS.map((p) => p.id).filter((id) => this.platformOff(id)) },
        $or: [
          { status: 'queued', dueAt: { $lte: now } },
          // A worker that died mid-job: its lease ran out.
          { status: 'publishing', leaseUntil: { $lt: now } },
        ],
      },
      {
        $set: {
          status: 'publishing',
          leaseUntil: new Date(now.getTime() + LEASE_MS),
          updatedAt: now,
        },
      },
      { sort: { dueAt: 1 }, returnDocument: 'after' },
    );
  }

  private async deliver(d: SocialDeliveryDoc) {
    const t = this.db.for(d.tenantId);
    const set = async (s: Partial<SocialDeliveryDoc>) => {
      await t.social_deliveries.updateOne(
        { _id: d._id },
        { $set: { ...s, leaseUntil: null, updatedAt: new Date() } },
      );
      await this.recompute(d.tenantId, d.postId);
    };
    const [post, account] = await Promise.all([
      t.social_posts.findOne({ _id: d.postId }),
      t.social_accounts.findOne({ _id: d.accountId }),
    ]);
    if (!post) return t.social_deliveries.deleteMany({ _id: d._id });
    if (!account)
      return set({
        status: 'failed',
        error: { code: 'disconnected', message: 'The account was disconnected', retryable: false },
      });
    if (MANUAL.includes(d.platform)) return set({ status: 'needs_action' });
    const adapter: Adapter | undefined = ADAPTERS[d.platform];
    if (!adapter?.publish)
      return set({
        status: 'failed',
        error: { code: 'unsupported', message: 'Not supported', retryable: false },
      });
    const attempt = d.resume ? d.attempts : d.attempts + 1;
    try {
      const app = await this.appValues(d.tenantId, d.platform);
      if (SOCIAL_PLATFORM_BY_ID[d.platform].needsApp && !app)
        throw new PublishError(
          'not_configured',
          `${SOCIAL_PLATFORM_BY_ID[d.platform].name} isn’t set up any more (Settings → Integrations)`,
        );
      if (
        !account.company &&
        SOCIAL_PLATFORM_BY_ID[d.platform].needsApp &&
        !(await this.access.canUse(d.tenantId, d.userId, socialProviderId(d.platform)))
      )
        throw new PublishError(
          'forbidden',
          'Your access to this platform was removed by your workspace owner',
        );
      const ref = await this.freshRef(account);
      const tg = post.targets.find((x) => x.accountId === d.accountId);
      const merged = mergeSocialVariant(
        {
          format: post.format,
          caption: post.caption,
          hashtags: post.hashtags,
          title: post.title,
          link: post.link,
          media: post.media,
        },
        tg?.variant,
      );
      const media = await this.handles(d.tenantId, merged.media);
      const thumbId = tg?.variant?.thumbnailId ?? post.thumbnailId;
      const thumb = thumbId
        ? ((await this.handles(d.tenantId, [{ attachmentId: thumbId } as SocialMediaMeta]))[0] ??
          null)
        : null;
      const out = await adapter.publish(
        this.env(d.platform === 'mastodon' ? null : app),
        ref,
        {
          format: post.format,
          text: socialFullText(merged, d.platform),
          caption: merged.caption,
          hashtags: merged.hashtags,
          title: merged.title,
          link: merged.link,
          options: (merged.options ?? {}) as Record<string, unknown>,
          media,
          thumbnail: thumb,
          deliveryId: d._id,
        },
        d.resume,
      );
      if (out.state === 'pending')
        return set({
          status: 'queued',
          processing: true,
          resume: out.resume,
          attempts: attempt,
          dueAt: new Date(Date.now() + Math.max(2_000, out.checkAfterMs)),
        });
      const now = new Date();
      await t.social_accounts.updateOne({ _id: account._id }, { $set: { lastPublishedAt: now } });
      await this.audit.record({
        tenantId: d.tenantId,
        actorId: d.userId,
        action: 'social.published',
        target: { type: 'social_post', id: d.postId },
        metadata: { platform: d.platform, remoteId: out.remoteId },
      });
      return set({
        status: 'published',
        processing: false,
        resume: null,
        attempts: attempt,
        error: null,
        remoteId: out.remoteId,
        remoteUrl: out.remoteUrl,
        publishedAt: now,
      });
    } catch (err) {
      const e =
        err instanceof PublishError
          ? err
          : new PublishError('internal', `Something went wrong (${(err as Error).message})`, true);
      if (e.reconnect) await this.markReconnect(account, e.message);
      const retry = e.retryable && attempt < MAX_AUTO_ATTEMPTS;
      return set({
        status: retry ? 'queued' : 'failed',
        processing: retry ? d.processing : false,
        attempts: attempt,
        dueAt: retry
          ? new Date(Date.now() + BACKOFF_MS[Math.min(attempt - 1, BACKOFF_MS.length - 1)]!)
          : d.dueAt,
        error: { code: e.code, message: e.message, retryable: e.retryable || e.reconnect },
      });
    }
  }

  /** Media as stream handles: bytes are read from storage only while uploading. */
  private async handles(tenantId: string, list: SocialMediaMeta[]): Promise<MediaHandle[]> {
    if (!list.length) return [];
    const rows = await this.db
      .for(tenantId)
      .attachments.find({ _id: { $in: list.map((m) => m.attachmentId) } })
      .toArray();
    const byId = new Map(rows.map((r) => [r._id, r]));
    return list.map((m) => {
      const a: AttachmentDoc | undefined = byId.get(m.attachmentId);
      if (!a || a.status !== 'ready' || a.deletedAt)
        throw new PublishError('media_missing', 'A photo or video was deleted before publishing');
      const size = a.storedBytes ?? a.sizeBytes;
      return {
        attachmentId: a._id,
        mimeType: a.mimeType,
        size,
        fileName: a.fileName,
        width: a.width ?? m.width ?? null,
        height: a.height ?? m.height ?? null,
        durationMs: a.durationMs ?? m.durationMs ?? null,
        open: (range) => this.attachments.openStored(a, range),
        publicUrl: async () => {
          if (!this.publicMediaOk())
            throw new PublishError(
              'needs_public_address',
              'This platform downloads media from your SampConnect server, but the server has no public https address (PUBLIC_WEB_URL). Ask your admin to set one.',
            );
          return this.attachments.signedUrlFor(tenantId, a._id, MEDIA_LINK_TTL_S);
        },
      };
    });
  }

  // ───────────────────────────────────────────────────────────── analytics

  async refreshMetrics(ctx: TenantContext, postId: string, sp: Space = null) {
    const t = this.db.for(ctx.tenantId);
    await this.post(ctx, postId, sp);
    const ds = await t.social_deliveries.find({ postId, status: 'published' }).toArray();
    for (const d of ds) await this.fetchMetrics(d);
    return this.get(ctx, postId, sp);
  }

  private async fetchMetrics(d: SocialDeliveryDoc) {
    const adapter = ADAPTERS[d.platform];
    if (!adapter?.metrics || !d.remoteId || d.remoteId.startsWith('manual:')) return;
    const t = this.db.for(d.tenantId);
    const a = await t.social_accounts.findOne({ _id: d.accountId });
    if (!a || a.status !== 'connected') return;
    try {
      const ref = await this.freshRef(a);
      const m = await adapter.metrics(
        this.env(a.platform === 'mastodon' ? null : await this.appValues(d.tenantId, a.platform)),
        ref,
        d.remoteId,
      );
      await t.social_deliveries.updateOne(
        { _id: d._id },
        { $set: { metrics: { ...emptyMetrics(), ...m }, metricsAt: new Date() } },
      );
    } catch (err) {
      if (err instanceof PublishError && err.reconnect) await this.markReconnect(a, err.message);
      await t.social_deliveries.updateOne({ _id: d._id }, { $set: { metricsAt: new Date() } });
    }
  }

  /** Every 30 minutes: a small batch of recent posts whose numbers are older than 6 hours. */
  async refreshDueMetrics() {
    const got = await this.redis.set('social:metrics', '1', 'PX', METRICS_EVERY_MS - 1000, 'NX');
    if (got !== 'OK') return;
    const since = new Date(Date.now() - 14 * 86400_000);
    const stale = new Date(Date.now() - 6 * 3600_000);
    const rows = await this.db.socialDeliveriesDue
      .find(
        {
          status: 'published',
          publishedAt: { $gte: since },
          $or: [{ metricsAt: null }, { metricsAt: { $lt: stale } }],
        },
        { limit: 40, sort: { metricsAt: 1 } },
      )
      .toArray();
    for (const d of rows) await this.fetchMetrics(d);
    await this.syncDue(stale);
  }

  /** Accounts whose followers are older than this, a small batch at a time. */
  async syncDue(before: Date): Promise<number> {
    const rows = await this.db.raw
      .collection<SocialAccountDoc>('social_accounts')
      .find({
        status: 'connected',
        platform: { $in: ASKS_FOLLOWERS },
        $or: [{ syncedAt: null }, { syncedAt: { $lt: before } }],
      })
      .sort({ syncedAt: 1 })
      .limit(40)
      .toArray();
    for (const a of rows) await this.syncFollowers(a);
    return rows.length;
  }

  async analytics(
    ctx: TenantContext,
    q: Record<string, string | undefined>,
    sp: Space = null,
  ): Promise<SocialAnalytics> {
    const days = Math.min(365, Math.max(1, Number(q.days ?? 30) || 30));
    const since = new Date(Date.now() - days * 86400_000);
    const t = this.db.for(ctx.tenantId);
    const ds = await t.social_deliveries
      .find({
        ...this.of(ctx, sp),
        status: { $in: ['published', 'failed'] },
        $or: [{ publishedAt: { $gte: since } }, { publishedAt: null, createdAt: { $gte: since } }],
      })
      .toArray();
    const accounts = new Map(
      (await t.social_accounts.find(this.of(ctx, sp), { projection: { tokens: 0 } }).toArray()).map(
        (a) => [a._id, a],
      ),
    );
    const add = (into: SocialMetrics, m: SocialMetrics | null) => {
      if (!m) return;
      for (const k of Object.keys(into) as (keyof SocialMetrics)[])
        if (typeof m[k] === 'number') into[k] = (into[k] ?? 0) + (m[k] as number);
    };
    const totals = { ...emptyMetrics(), posts: 0, published: 0, failed: 0 };
    const byPlatform = new Map<
      SocialPlatformId,
      SocialMetrics & { platform: SocialPlatformId; posts: number }
    >();
    const byAccount = new Map<
      string,
      SocialMetrics & { accountId: string; name: string; platform: SocialPlatformId; posts: number }
    >();
    const postIds = new Set<string>();
    for (const d of ds) {
      postIds.add(d.postId);
      if (d.status === 'failed') {
        totals.failed++;
        continue;
      }
      totals.published++;
      add(totals, d.metrics);
      const p = byPlatform.get(d.platform) ?? { ...emptyMetrics(), platform: d.platform, posts: 0 };
      p.posts++;
      add(p, d.metrics);
      byPlatform.set(d.platform, p);
      const a = byAccount.get(d.accountId) ?? {
        ...emptyMetrics(),
        accountId: d.accountId,
        name: accounts.get(d.accountId)?.name ?? 'Disconnected account',
        platform: d.platform,
        posts: 0,
      };
      a.posts++;
      add(a, d.metrics);
      byAccount.set(d.accountId, a);
    }
    totals.posts = postIds.size;
    const trend = new Map<string, SocialTrendDay & { ids: Set<string> }>();
    for (let i = days - 1; i >= 0; i--) {
      const day = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
      trend.set(day, { day, posts: 0, views: null, engagement: null, ids: new Set() });
    }
    for (const d of ds) {
      const on = d.publishedAt && trend.get(d.publishedAt.toISOString().slice(0, 10));
      if (d.status !== 'published' || !on) continue;
      on.ids.add(d.postId);
      on.posts = on.ids.size;
      const did = socialEngagement(d.metrics);
      if (typeof d.metrics?.views === 'number') on.views = (on.views ?? 0) + d.metrics.views;
      if (did !== null) on.engagement = (on.engagement ?? 0) + did;
    }
    const stats = await t.social_stats
      .find(
        {
          accountId: { $in: [...accounts.keys()] },
          day: { $gte: since.toISOString().slice(0, 10) },
        },
        { sort: { day: 1 } },
      )
      .toArray();
    const score = (m: SocialMetrics | null) =>
      m
        ? (m.views ?? 0) / 10 +
          (m.likes ?? 0) +
          2 * (m.comments ?? 0) +
          3 * (m.shares ?? 0) +
          2 * (m.saves ?? 0)
        : 0;
    const top = ds
      .filter((d) => d.status === 'published' && d.metrics)
      .sort((a, b) => score(b.metrics) - score(a.metrics))
      .slice(0, 10);
    const posts = new Map(
      (
        await t.social_posts
          .find(
            { _id: { $in: top.map((d) => d.postId) } },
            { projection: { caption: 1, title: 1 } },
          )
          .toArray()
      ).map((p) => [p._id, p]),
    );
    return {
      days,
      totals,
      byPlatform: [...byPlatform.values()].sort((a, b) => b.posts - a.posts),
      byAccount: [...byAccount.values()].sort((a, b) => b.posts - a.posts),
      top: top.map((d) => ({
        postId: d.postId,
        caption: (posts.get(d.postId)?.title || posts.get(d.postId)?.caption || '').slice(0, 140),
        platform: d.platform,
        remoteUrl: d.remoteUrl,
        metrics: d.metrics!,
      })),
      trend: [...trend.values()].map(({ ids: _ids, ...d }) => d),
      followers: [...accounts.values()].flatMap((a) => {
        const points = stats
          .filter((s) => s.accountId === a._id)
          .map((s) => ({ day: s.day, followers: s.followers }));
        return points.length
          ? [{ accountId: a._id, platform: a.platform, name: a.name, points }]
          : [];
      }),
    };
  }
}

function accountView(a: SocialAccountDoc): ConnectedSocialAccount {
  return {
    id: a._id,
    platform: a.platform,
    kind: a.kind,
    name: a.name,
    handle: a.handle,
    avatarUrl: a.avatarUrl,
    profileUrl: a.profileUrl,
    brand: a.brand,
    followers: a.followers ?? null,
    status: a.status,
    statusReason: a.statusReason,
    scopes: a.scopes,
    connectedAt: a.connectedAt.toISOString(),
    lastPublishedAt: toIso(a.lastPublishedAt),
    server: a.server,
  };
}
