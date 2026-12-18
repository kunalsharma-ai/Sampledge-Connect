import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  API_PREFIX,
  ComposeSocialPostSchema,
  ConnectDirectSchema,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_BY_ID,
  StartConnectSchema,
  UpdateAccountSchema,
  checkSocialTarget,
  manualStepsFor,
  mergeSocialVariant,
  socialFullText,
  socialProviderId,
  tenantCan,
  type ComposeSocialPost,
  type ConnectedSocialAccount,
  type IntegrationProviderDef,
  type SocialAccountOptions,
  type SocialAnalytics,
  type SocialCheckInput,
  type SocialDeliveryStatus,
  type SocialDeliveryView,
  type SocialIssue,
  type SocialListTab,
  type SocialMediaMeta,
  type SocialMetrics,
  type SocialOverview,
  type SocialPlatformId,
  type SocialPostPage,
  type SocialPostStatus,
  type SocialPostView,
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

const STATE_TTL_S = 600;
const TICK_MS = 3_000;
/** Publishing jobs one API process runs at once (uploads stream, so this bounds sockets, not RAM). */
const MAX_ACTIVE = 2;
const LEASE_MS = 45 * 60_000;
const MAX_AUTO_ATTEMPTS = 3;
const BACKOFF_MS = [60_000, 5 * 60_000, 15 * 60_000];
const METRICS_EVERY_MS = 30 * 60_000;
const MEDIA_LINK_TTL_S = 24 * 3600;
/** Long videos for YouTube/Facebook; storage quotas still apply. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024 * 1024;
const MANUAL: SocialPlatformId[] = ['whatsapp_channel', 'snapchat'];

interface PendingConnect {
  tenantId: string;
  userId: string;
  platform: SocialPlatformId;
  verifier: string;
  returnTo: string;
  server: string | null;
  brand: string | null;
}

const toIso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const emptyMetrics = (): SocialMetrics => ({
  views: null,
  likes: null,
  comments: null,
  shares: null,
  saves: null,
});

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
  private active = 0;
  /** Swapped in tests to talk to fake platforms. */
  fetch: FetchLike = (...a) => fetch(...a);

  constructor(
    private readonly db: TenantDb,
    private readonly settings: IntegrationSettingsService,
    private readonly access: IntegrationAccessService,
    private readonly attachments: AttachmentsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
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
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    if (this.metricsTimer) clearInterval(this.metricsTimer);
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

  private env(app: AdapterEnv['app']): AdapterEnv {
    return { fetch: this.fetch, redirectUri: this.redirectUri(), app };
  }

  private async platformStatus(ctx: TenantContext, platform: SocialPlatformId) {
    const def = SOCIAL_PLATFORM_BY_ID[platform];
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

  async overview(ctx: TenantContext): Promise<SocialOverview> {
    const t = this.db.for(ctx.tenantId);
    const [platforms, accounts, counts] = await Promise.all([
      Promise.all(SOCIAL_PLATFORMS.map((p) => this.platformStatus(ctx, p.id))),
      t.social_accounts.find({ userId: ctx.userId }, { sort: { connectedAt: 1 } }).toArray(),
      this.counts(ctx),
    ]);
    return {
      platforms,
      accounts: accounts.map(accountView),
      redirectUri: this.redirectUri(),
      publicMediaOk: this.publicMediaOk(),
      counts,
      canManageApps: tenantCan(ctx, 'integrations.manage'),
    };
  }

  private async counts(ctx: TenantContext) {
    const t = this.db.for(ctx.tenantId);
    const rows = await t.social_posts
      .aggregate<{ _id: string; n: number }>([
        { $match: { userId: ctx.userId } },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ])
      .toArray();
    const c = Object.fromEntries(rows.map((r) => [r._id, r.n])) as Record<string, number>;
    return {
      scheduled: c.scheduled ?? 0,
      publishing: c.publishing ?? 0,
      failed: (c.failed ?? 0) + (c.partial ?? 0),
      drafts: c.draft ?? 0,
      needsAction: c.needs_action ?? 0,
    };
  }

  // ───────────────────────────────────────────────────────────── connecting

  async startConnect(ctx: TenantContext, body: unknown): Promise<{ authorizeUrl: string }> {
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
      const saved = await this.saveProfiles(p.tenantId, p.userId, p.platform, profiles, p.brand);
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

  async connectDirect(ctx: TenantContext, body: unknown) {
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
      );
      return { accounts: saved.map(accountView) };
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
      );
      return {
        accounts: saved.map(accountView),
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
  ): Promise<SocialAccountDoc[]> {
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
      const existing = await t.social_accounts.findOne({ userId, platform, remoteId: pr.remoteId });
      if (existing) {
        await t.social_accounts.updateOne(
          { _id: existing._id },
          { $set: { ...set, ...(brand ? { brand } : {}) } },
        );
        out.push({ ...existing, ...set, brand: brand ?? existing.brand });
      } else {
        const doc = await t.social_accounts.insertOne({
          _id: newId(),
          userId,
          platform,
          remoteId: pr.remoteId,
          brand,
          connectedAt: now,
          lastPublishedAt: null,
          ...set,
        });
        out.push(doc);
      }
    }
    await this.audit.record({
      tenantId,
      actorId: userId,
      action: 'social.account_connected',
      target: { type: 'social_platform', id: platform },
      metadata: { count: out.length },
    });
    this.realtime.toUser(tenantId, userId, 'social:changed', { scope: 'accounts' });
    return out;
  }

  private async ownAccount(ctx: TenantContext, id: string) {
    const a = await this.db
      .for(ctx.tenantId)
      .social_accounts.findOne({ _id: id, userId: ctx.userId });
    if (!a) throw notFound('Account');
    return a;
  }

  async updateAccount(ctx: TenantContext, id: string, body: unknown) {
    const req = parse(UpdateAccountSchema, body);
    const a = await this.ownAccount(ctx, id);
    const set: Partial<SocialAccountDoc> = { updatedAt: new Date() };
    if (req.brand !== undefined) set.brand = req.brand?.trim() || null;
    if (req.name) set.name = req.name.trim();
    await this.db.for(ctx.tenantId).social_accounts.updateOne({ _id: a._id }, { $set: set });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'social:changed', { scope: 'accounts' });
    return accountView({ ...a, ...set });
  }

  /** Disconnect: revoke on the platform where it allows (best effort), then forget the tokens. */
  async disconnect(ctx: TenantContext, id: string) {
    const a = await this.ownAccount(ctx, id);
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
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'social.account_disconnected',
      target: { type: 'social_platform', id: a.platform },
    });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'social:changed', { scope: 'accounts' });
    return { ok: true as const };
  }

  async accountOptions(ctx: TenantContext, id: string): Promise<SocialAccountOptions> {
    const a = await this.ownAccount(ctx, id);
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
    this.realtime.toUser(a.tenantId, a.userId, 'social:changed', { scope: 'accounts' });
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
  async check(ctx: TenantContext, body: unknown) {
    const req = parse(ComposeSocialPostSchema, body);
    const accounts = await this.targetAccounts(ctx, req);
    return { targets: this.issues(req, accounts) };
  }

  private issues(req: ComposeSocialPost, accounts: Map<string, SocialAccountDoc>) {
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

  private async targetAccounts(ctx: TenantContext, req: ComposeSocialPost) {
    const ids = [...new Set(req.targets.map((t) => t.accountId))];
    if (ids.length !== req.targets.length)
      throw new AppError('VALIDATION_FAILED', 'An account is listed twice');
    const rows = ids.length
      ? await this.db
          .for(ctx.tenantId)
          .social_accounts.find({ _id: { $in: ids }, userId: ctx.userId })
          .toArray()
      : [];
    if (rows.length !== ids.length) throw notFound('Account');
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
  private async checkMedia(ctx: TenantContext, req: ComposeSocialPost) {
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
    // Content Studio files live in the network tenant for work sessions; those come through
    // "Publish elsewhere", which copies nothing and simply refers to the file it was given.
    for (const id of ids)
      if (!ok.has(id))
        throw new AppError(
          'VALIDATION_FAILED',
          'A photo or video isn’t uploaded yet (or isn’t yours)',
        );
  }

  async compose(ctx: TenantContext, body: unknown): Promise<SocialPostView> {
    const req = parse(ComposeSocialPostSchema, body);
    const t = this.db.for(ctx.tenantId);
    const prior = await t.social_posts.findOne({ userId: ctx.userId, clientId: req.clientId });
    if (prior) return this.view(ctx.tenantId, prior);
    await this.rateLimit.consume('social_publish', `${ctx.tenantId}:${ctx.userId}`);
    if (!req.draft && !req.targets.length)
      throw new AppError('VALIDATION_FAILED', 'Choose at least one account');
    const accounts = await this.targetAccounts(ctx, req);
    await this.checkMedia(ctx, req);
    const at = req.scheduledAt ? new Date(req.scheduledAt) : null;
    if (at && at.getTime() < Date.now() - 60_000)
      throw new AppError('VALIDATION_FAILED', 'The scheduled time is in the past');
    if (at && at.getTime() > Date.now() + 366 * 86400_000)
      throw new AppError('VALIDATION_FAILED', 'Schedule within a year');
    if (!req.draft) {
      const bad = this.issues(req, accounts).filter((x) =>
        x.issues.some((i) => i.level === 'error'),
      );
      if (bad.length)
        throw new AppError('VALIDATION_FAILED', 'Some accounts can’t take this post yet', {
          targets: bad,
        } as never);
    }
    const now = new Date();
    const post = await t.social_posts.insertOne({
      _id: newId(),
      userId: ctx.userId,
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
    await this.createDeliveries(ctx.tenantId, post, accounts, req.draft);
    await this.recompute(ctx.tenantId, post._id);
    if (!req.draft) this.kick();
    return this.view(ctx.tenantId, (await t.social_posts.findOne({ _id: post._id }))!);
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
  async update(ctx: TenantContext, id: string, body: unknown): Promise<SocialPostView> {
    const t = this.db.for(ctx.tenantId);
    const post = await t.social_posts.findOne({ _id: id, userId: ctx.userId });
    if (!post) throw notFound('Post');
    if (!['draft', 'scheduled'].includes(post.status))
      throw new AppError('CONFLICT', 'Only drafts and scheduled posts can be edited');
    const req = parse(ComposeSocialPostSchema, { ...(body as object), clientId: post.clientId });
    const accounts = await this.targetAccounts(ctx, req);
    await this.checkMedia(ctx, req);
    if (!req.draft) {
      if (!req.targets.length)
        throw new AppError('VALIDATION_FAILED', 'Choose at least one account');
      const bad = this.issues(req, accounts).filter((x) =>
        x.issues.some((i) => i.level === 'error'),
      );
      if (bad.length)
        throw new AppError('VALIDATION_FAILED', 'Some accounts can’t take this post yet', {
          targets: bad,
        } as never);
    }
    const at = req.scheduledAt ? new Date(req.scheduledAt) : null;
    // Claim it back from the queue: only deliveries nobody picked up are replaced.
    const busy = await t.social_deliveries.countDocuments({
      postId: id,
      status: { $in: ['publishing', 'published'] },
    });
    if (busy) throw new AppError('CONFLICT', 'It started publishing already');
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
    };
    await t.social_posts.updateOne({ _id: id }, { $set: next });
    await this.createDeliveries(
      ctx.tenantId,
      { ...post, ...next } as SocialPostDoc,
      accounts,
      req.draft,
    );
    await this.recompute(ctx.tenantId, id);
    if (!req.draft) this.kick();
    return this.get(ctx, id);
  }

  async get(ctx: TenantContext, id: string): Promise<SocialPostView> {
    const post = await this.db
      .for(ctx.tenantId)
      .social_posts.findOne({ _id: id, userId: ctx.userId });
    if (!post) throw notFound('Post');
    return this.view(ctx.tenantId, post);
  }

  async list(ctx: TenantContext, q: Record<string, string | undefined>): Promise<SocialPostPage> {
    const tab = (q.tab ?? 'all') as SocialListTab;
    const byTab: Record<SocialListTab, SocialPostStatus[] | null> = {
      all: null,
      scheduled: ['scheduled'],
      published: ['published', 'partial'],
      failed: ['failed', 'partial'],
      drafts: ['draft'],
      needs_action: ['needs_action'],
    };
    const filter: Record<string, unknown> = { userId: ctx.userId };
    const statuses = byTab[tab] ?? null;
    if (statuses) filter.status = { $in: statuses };
    if (q.platform) {
      const ids = await this.db.for(ctx.tenantId).social_deliveries.distinct('postId', {
        userId: ctx.userId,
        platform: q.platform as SocialPlatformId,
      });
      filter._id = { $in: ids };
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
    const views = await this.views(ctx.tenantId, page);
    return {
      items: views,
      nextCursor:
        rows.length > limit && tab !== 'scheduled'
          ? page[page.length - 1]!.updatedAt.toISOString()
          : null,
    };
  }

  async cancel(ctx: TenantContext, id: string) {
    const t = this.db.for(ctx.tenantId);
    const post = await t.social_posts.findOne({ _id: id, userId: ctx.userId });
    if (!post) throw notFound('Post');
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
    return this.get(ctx, id);
  }

  async remove(ctx: TenantContext, id: string) {
    const t = this.db.for(ctx.tenantId);
    const post = await t.social_posts.findOne({ _id: id, userId: ctx.userId });
    if (!post) throw notFound('Post');
    if (await t.social_deliveries.countDocuments({ postId: id, status: 'publishing' }))
      throw new AppError('CONFLICT', 'It is publishing right now; wait a moment');
    await t.social_deliveries.deleteMany({ postId: id });
    await t.social_posts.deleteMany({ _id: id });
    await this.notifications.markSocialDone(ctx.tenantId, ctx.userId, id, 'Removed');
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'social:changed', {
      scope: 'posts',
      postId: id,
    });
    return { ok: true as const };
  }

  /** Retry failed targets (all, or one). Published ones are never sent twice. */
  async retry(ctx: TenantContext, id: string, deliveryId?: string) {
    const t = this.db.for(ctx.tenantId);
    const post = await t.social_posts.findOne({ _id: id, userId: ctx.userId });
    if (!post) throw notFound('Post');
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
    return this.get(ctx, id);
  }

  /** "Finish in app" targets: the person posted it themselves. */
  async markPosted(ctx: TenantContext, id: string, deliveryId: string, body: unknown) {
    const url = String((body as { url?: unknown } | null)?.url ?? '').trim();
    const t = this.db.for(ctx.tenantId);
    const d = await t.social_deliveries.findOne({
      _id: deliveryId,
      postId: id,
      userId: ctx.userId,
    });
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
    return this.get(ctx, id);
  }

  // ───────────────────────────────────────────────────────────── views

  private async views(tenantId: string, posts: SocialPostDoc[]): Promise<SocialPostView[]> {
    if (!posts.length) return [];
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
    return posts.map((p) => {
      const ds = deliveries.filter((d) => d.postId === p._id);
      const totals = emptyMetrics();
      for (const d of ds)
        for (const k of Object.keys(totals) as (keyof SocialMetrics)[]) {
          const v = d.metrics?.[k];
          if (typeof v === 'number') totals[k] = (totals[k] ?? 0) + v;
        }
      return {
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
        totals,
      };
    });
  }

  private async view(tenantId: string, p: SocialPostDoc) {
    return (await this.views(tenantId, [p]))[0]!;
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
    if (!ds.length || ds.every((d) => d.status === 'draft')) status = 'draft';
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
    this.realtime.toUser(tenantId, post.userId, 'social:changed', { scope: 'posts', postId });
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
      if (status === 'published')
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
          preview: `“${what}” failed on ${names(bad)}${ok.length ? `; live on ${names(ok)}` : ''}. Open Publishing to retry.`,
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
    const now = new Date();
    return this.db.socialDeliveriesDue.findOneAndUpdate(
      {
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

  async refreshMetrics(ctx: TenantContext, postId: string) {
    const t = this.db.for(ctx.tenantId);
    const post = await t.social_posts.findOne({ _id: postId, userId: ctx.userId });
    if (!post) throw notFound('Post');
    const ds = await t.social_deliveries.find({ postId, status: 'published' }).toArray();
    for (const d of ds) await this.fetchMetrics(d);
    return this.get(ctx, postId);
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
  }

  async analytics(
    ctx: TenantContext,
    q: Record<string, string | undefined>,
  ): Promise<SocialAnalytics> {
    const days = Math.min(365, Math.max(1, Number(q.days ?? 30) || 30));
    const since = new Date(Date.now() - days * 86400_000);
    const t = this.db.for(ctx.tenantId);
    const ds = await t.social_deliveries
      .find({
        userId: ctx.userId,
        createdAt: { $gte: since },
        status: { $in: ['published', 'failed'] },
      })
      .toArray();
    const accounts = new Map(
      (
        await t.social_accounts
          .find({ userId: ctx.userId }, { projection: { tokens: 0 } })
          .toArray()
      ).map((a) => [a._id, a]),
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
    status: a.status,
    statusReason: a.statusReason,
    scopes: a.scopes,
    connectedAt: a.connectedAt.toISOString(),
    lastPublishedAt: toIso(a.lastPublishedAt),
    server: a.server,
  };
}
