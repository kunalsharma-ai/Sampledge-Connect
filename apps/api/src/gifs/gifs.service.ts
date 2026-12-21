import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  DEFAULT_GIF_POLICY,
  EMPTY_GIF_PREFS,
  GIF_PROVIDER_INFO,
  GIF_FORMAT_MIME,
  GIF_PICKER_CATEGORIES,
  GifLibraryItemRequestSchema,
  GifPolicySchema,
  GifPrefsChangesRequestSchema,
  GifReportRequestSchema,
  GifSearchQuerySchema,
  applyGifChanges,
  gifBlockedTerm,
  gifBlockedTerms,
  gifCategory,
  gifFormatOfMime,
  sniffAnimated,
  suggestGifSearches,
  tenantCan,
  type GifBlockView,
  type GifConfig,
  type GifFormat,
  type GifProviderTest,
  type GifReportView,
  type GifItem,
  type GifLibraryEntry,
  type GifMessage,
  type GifPage,
  type GifPolicy,
  type GifPrefs,
  type GifProviderId,
  type GifRecent,
  type IntegrationProviderDef,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import type { AttachmentDoc, GifLibraryDoc } from '../database/documents.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { IntegrationSettingsService } from '../integration-settings/integration-settings.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { AuditService } from '../audit/audit.service.js';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import {
  GIF_PROVIDER_IMPLS,
  ProviderError,
  anonymousCustomerId,
  type ProviderGif,
} from './providers.js';
import { GifMediaSigner } from './gif-media.js';

const PER_PAGE = 24;
const SEARCH_TTL = 15 * 60;
const TRENDING_TTL = 10 * 60;
const SUGGEST_TTL = 60 * 60;
const MAX_PAGES = 40;
const CATEGORY_TTL = 6 * 60 * 60;
const POPULAR_TTL = 30 * 60;
const MAX_BLOCKED_IN_CONFIG = 1000;
const LIBRARY_SCOPE = (tenantId: string) => `gif-library:${tenantId}`;

const providerDef = (id: GifProviderId): IntegrationProviderDef => ({
  id: `gifs.${id}`,
  label: `GIFs: ${GIF_PROVIDER_INFO[id].name}`,
  description:
    id === 'giphy'
      ? 'Search and trending GIFs from GIPHY in every chat. Create a free API key at developers.giphy.com (ask GIPHY for a production key before launch). Searches go through your server; people’s identities are never sent.'
      : 'Search and trending GIFs from KLIPY (free API, a common Tenor replacement). Create a key in the KLIPY Publisher panel at klipy.com/developers. Searches go through your server with an anonymous id.',
  category: 'media',
  scopes: ['tenant', 'platform'],
  testable: true,
  fields: [
    {
      key: 'apiKey',
      label: 'API key',
      type: 'secret',
      required: true,
      help: 'Stored encrypted. Never sent to the apps.',
    },
  ],
});

/**
 * GIFs in chats (docs/gifs.md). Holds the workspace rules, talks to the GIF provider (behind
 * the GifProvider interface, key from Integrations), the workspace GIF library, each person's
 * synced favourites/recents, and the checks a GIF message passes before it is stored.
 */
@Injectable()
export class GifsService implements OnModuleInit {
  private readonly log = new Logger('Gifs');
  private readonly inflight = new Map<string, Promise<unknown>>();
  readonly signer: GifMediaSigner;
  private readonly idSecret: string;

  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) cfg: AppConfig,
    private readonly rateLimit: RateLimitService,
    private readonly settings: IntegrationSettingsService,
    private readonly entitlements: EntitlementsService,
    private readonly attachments: AttachmentsService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
  ) {
    // Stable across restarts and replicas: GIF links live on in chat history.
    this.idSecret = cfg.FILES_URL_SECRET ?? cfg.SETTINGS_ENCRYPTION_KEY ?? 'sampconnect-gif-media';
    this.signer = new GifMediaSigner(this.idSecret);
  }

  onModuleInit() {
    for (const id of ['giphy', 'klipy'] as const)
      this.settings.register(providerDef(id), {
        test: async (v) => {
          const apiKey = String(v.apiKey ?? '').trim();
          if (!apiKey) return { ok: false, message: 'Enter the API key' };
          const r = await this.tryProvider(id, apiKey, 'g');
          return { ok: r.ok, message: r.hint ? `${r.message} ${r.hint}` : r.message };
        },
      });
  }

  // ─── rules ──────────────────────────────────────────────────────────────────────────────

  async policy(tenantId: string): Promise<GifPolicy> {
    const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { gifPolicy: 1 } });
    const r = GifPolicySchema.safeParse(t?.gifPolicy ?? {});
    return r.success ? r.data : DEFAULT_GIF_POLICY;
  }

  async setPolicy(ctx: TenantContext, body: unknown): Promise<{ policy: GifPolicy }> {
    if (!tenantCan(ctx, 'themes.manage'))
      throw forbidden('You can’t set GIF rules in this workspace');
    const policy = parse(GifPolicySchema, body);
    await this.db.tenants.updateOne({ _id: ctx.tenantId }, { $set: { gifPolicy: policy } });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'tenant.gifs_updated',
      metadata: { ...policy },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'gifs' });
    return { policy };
  }

  /** The provider searched for this workspace, with its key; null = library only. */
  private async provider(tenantId: string, policy: GifPolicy) {
    if (policy.provider === 'library') return null;
    const order: GifProviderId[] =
      policy.provider === 'auto' ? ['giphy', 'klipy'] : [policy.provider];
    for (const id of order) {
      const s = await this.settings.get(tenantId, `gifs.${id}`).catch(() => null);
      const apiKey = typeof s?.values.apiKey === 'string' ? s.values.apiKey.trim() : '';
      if (s?.enabled && apiKey) return { id, impl: GIF_PROVIDER_IMPLS[id], apiKey };
    }
    return null;
  }

  private async planAllows(ctx: TenantContext): Promise<boolean> {
    try {
      await this.entitlements.check(ctx, 'messaging.gifs');
      return true;
    } catch (e) {
      if (e instanceof AppError && e.code === 'FORBIDDEN') return false;
      throw e;
    }
  }

  async config(ctx: TenantContext): Promise<GifConfig> {
    const policy = await this.policy(ctx.tenantId);
    const [p, plan, hasLibrary, blocked] = await Promise.all([
      this.provider(ctx.tenantId, policy),
      this.planAllows(ctx),
      this.db.for(ctx.tenantId).gif_library.countDocuments({}, { limit: 1 }),
      this.blockedIds(ctx.tenantId),
    ]);
    const reason = !policy.enabled ? 'off' : !plan ? 'plan' : null;
    return {
      enabled: !reason,
      reason,
      provider: p
        ? {
            id: p.id,
            name: GIF_PROVIDER_INFO[p.id].name,
            attribution: GIF_PROVIDER_INFO[p.id].attribution,
            privacy: GIF_PROVIDER_INFO[p.id].privacy,
          }
        : null,
      library: hasLibrary > 0,
      allowUploads: policy.allowUploads,
      maxUploadBytes: policy.maxUploadMb * 1024 * 1024,
      rating: policy.rating,
      canManage: tenantCan(ctx, 'themes.manage'),
      blocked: [...blocked].slice(0, MAX_BLOCKED_IN_CONFIG),
    };
  }

  /** GIFs this workspace blocked (cached briefly; changes publish `tenant:updated`). */
  private async blockedIds(tenantId: string): Promise<Set<string>> {
    const docs = await this.db
      .for(tenantId)
      .gif_blocks.find({}, { projection: { gifId: 1 } })
      .sort({ blockedAt: -1 })
      .limit(5000)
      .toArray();
    return new Set(docs.map((d) => d.gifId));
  }

  /** Drops blocked GIFs and GIFs whose title has a blocked word. */
  private async screen(tenantId: string, policy: GifPolicy, items: GifItem[]) {
    const terms = gifBlockedTerms(policy);
    const blocked = await this.blockedIds(tenantId);
    return items.filter(
      (i) => !blocked.has(i.id) && !(terms.length && gifBlockedTerm(i.title, terms)),
    );
  }

  /**
   * One real search against a provider, explained in plain words (used by the Integrations
   * "Test connection" button and Administration → GIFs → Test).
   */
  async tryProvider(
    id: GifProviderId,
    apiKey: string,
    rating: GifPolicy['rating'],
  ): Promise<GifProviderTest> {
    const name = GIF_PROVIDER_INFO[id].name;
    try {
      const r = await GIF_PROVIDER_IMPLS[id].search('thank you', {
        apiKey,
        rating,
        page: 0,
        perPage: 8,
        customerId: 'connection-test',
      });
      const items = r.items.map((g) => this.toItem(id, g));
      return items.length
        ? {
            ok: true,
            provider: id,
            message: `${name} is connected: a test search for “thank you” found ${items.length}${r.next !== null ? '+' : ''} GIFs.`,
            hint: null,
            items: items.slice(0, 8),
          }
        : {
            ok: true,
            provider: id,
            message: `${name} accepted the key but returned no GIFs for “thank you”.`,
            hint: 'New keys can take a few minutes to start working. Try again shortly.',
            items: [],
          };
    } catch (e) {
      const status = e instanceof ProviderError ? e.status : null;
      const host = id === 'giphy' ? 'api.giphy.com' : 'api.klipy.com';
      const hint =
        status === 401 || status === 403
          ? `Check that you copied the whole key from ${id === 'giphy' ? 'developers.giphy.com → Dashboard' : 'partner.klipy.com → API keys'} and that the app isn’t paused.`
          : status === 429
            ? id === 'giphy'
              ? 'GIPHY beta keys allow 100 searches an hour. Ask GIPHY to upgrade the app to a production key (free) before launch.'
              : 'KLIPY is limiting this key for now. Wait a minute and try again.'
            : status === null
              ? `Your server couldn’t reach ${host}. Allow outgoing HTTPS (port 443) from the API server to ${host}.`
              : `${name} had a problem on its side. Try again in a few minutes.`;
      return {
        ok: false,
        provider: id,
        message:
          status === 401 || status === 403
            ? `${name} refused the key.`
            : status === 429
              ? `${name} is rate limiting this key.`
              : status === null
                ? `${name} couldn’t be reached.`
                : `${name} answered with an error (${status}).`,
        hint,
        items: [],
      };
    }
  }

  /** POST /v1/admin/gifs/test: tries the provider this workspace actually uses. */
  async testProvider(ctx: TenantContext): Promise<GifProviderTest> {
    if (!tenantCan(ctx, 'themes.manage'))
      throw forbidden('Only workspace admins can test the GIF connection');
    const policy = await this.policy(ctx.tenantId);
    const p = await this.provider(ctx.tenantId, policy);
    if (!p)
      return {
        ok: false,
        provider: null,
        message:
          policy.provider === 'library'
            ? 'GIFs come only from your workspace library (Provider: Library only).'
            : 'No GIF provider is connected yet.',
        hint:
          policy.provider === 'library'
            ? 'Choose Automatic, GIPHY or KLIPY as the provider to search millions of GIFs.'
            : 'Add a free GIPHY or KLIPY API key in Settings → Integrations → GIFs & media, then test again.',
        items: [],
      };
    const r = await this.tryProvider(p.id, p.apiKey, policy.rating);
    return { ...r, items: await this.screen(ctx.tenantId, policy, r.items) };
  }

  /** Throws unless this person may use GIFs here. */
  private async assertOn(ctx: TenantContext): Promise<GifPolicy> {
    const policy = await this.policy(ctx.tenantId);
    if (!policy.enabled)
      throw new AppError('FORBIDDEN', 'GIFs are turned off in this workspace', {
        reason: 'gifs-off',
      });
    await this.entitlements.check(ctx, 'messaging.gifs');
    return policy;
  }

  // ─── search ─────────────────────────────────────────────────────────────────────────────

  private toItem(provider: GifProviderId, g: ProviderGif): GifItem {
    const sign = (u: string | null) => (u ? this.signer.path(provider, u) : null);
    return {
      id: `${provider}:${g.providerId}`,
      source: provider,
      providerId: g.providerId,
      title: g.title,
      width: Math.min(g.width, 8192),
      height: Math.min(g.height, 8192),
      preview: sign(g.preview)!,
      url: sign(g.url)!,
      mp4: sign(g.mp4),
      still: sign(g.still),
      pageUrl: g.pageUrl,
      sizeBytes: g.sizeBytes,
    };
  }

  private async cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    const hit = await this.redis.get(key).catch(() => null);
    if (hit) return JSON.parse(hit) as T;
    let p = this.inflight.get(key) as Promise<T> | undefined;
    if (!p) {
      p = load().finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    const value = await p;
    await this.redis.set(key, JSON.stringify(value), 'EX', ttl).catch(() => undefined);
    return value;
  }

  /** Search (or trending when `q` is empty), a category's search, or the library. */
  async search(
    ctx: TenantContext,
    query: unknown,
    kind: 'search' | 'trending' | 'library',
  ): Promise<GifPage> {
    const policy = await this.assertOn(ctx);
    const q = parse(GifSearchQuerySchema, query);
    const page = Math.min(Number(q.cursor ?? 0), MAX_PAGES);
    const text = kind === 'trending' ? '' : q.q;
    if (text && gifBlockedTerm(text, gifBlockedTerms(policy)))
      return { items: [], next: null, source: 'library', blocked: true };
    const p = kind === 'library' || q.library ? null : await this.provider(ctx.tenantId, policy);
    if (!p) {
      const own = await this.librarySearch(ctx, text, page);
      return { ...own, items: await this.screen(ctx.tenantId, policy, own.items) };
    }
    await this.rateLimit.consume('gif_search', `${ctx.tenantId}:${ctx.userId}`);
    const cacheKey = `gifs:v1:${p.id}:${policy.rating}:${text ? createHash('sha256').update(text.toLowerCase()).digest('hex').slice(0, 24) : 'trending'}:${page}`;
    let result: { items: GifItem[]; next: number | null };
    try {
      result = await this.cached(cacheKey, text ? SEARCH_TTL : TRENDING_TTL, async () => {
        const opts = {
          apiKey: p.apiKey,
          rating: policy.rating,
          page,
          perPage: PER_PAGE,
          customerId: anonymousCustomerId(this.idSecret, 'shared', 'shared'),
        };
        const r = text ? await p.impl.search(text, opts) : await p.impl.trending(opts);
        return { items: r.items.map((g) => this.toItem(p.id, g)), next: r.next };
      });
    } catch (e) {
      if (e instanceof ProviderError) {
        this.log.warn(`${p.id} ${text ? 'search' : 'trending'} failed: ${e.message}`);
        throw new AppError(
          e.status === 429 ? 'RATE_LIMITED' : 'UNAVAILABLE',
          `${GIF_PROVIDER_INFO[p.id].name} isn’t answering right now. Try again in a moment.`,
          { reason: 'provider' },
          e.status === 429 ? 30_000 : undefined,
        );
      }
      throw e;
    }
    let items = result.items;
    // The workspace's own GIFs come first when they match.
    if (page === 0 && text) {
      const own = await this.librarySearch(ctx, text, 0, 8);
      if (own.items.length) {
        const ids = new Set(own.items.map((i) => i.id));
        items = [...own.items, ...items.filter((i) => !ids.has(i.id))];
      }
    }
    return {
      items: await this.screen(ctx.tenantId, policy, items),
      next: result.next !== null && result.next <= MAX_PAGES ? String(result.next) : null,
      source: p.id,
    };
  }

  /**
   * GET /v1/gifs/categories: one picture per category for the category tiles (like WhatsApp
   * and Instagram show), cached for hours so 30 tiles cost the provider ~30 calls a day.
   */
  async categoryPreviews(
    ctx: TenantContext,
  ): Promise<{ items: { id: string; preview: GifItem | null }[] }> {
    const policy = await this.assertOn(ctx);
    const p = await this.provider(ctx.tenantId, policy);
    const blocked = await this.blockedIds(ctx.tenantId);
    const terms = gifBlockedTerms(policy);
    const ok = (i: GifItem | undefined) =>
      i && !blocked.has(i.id) && !(terms.length && gifBlockedTerm(i.title, terms)) ? i : null;
    if (!p) {
      const items = [];
      for (const c of GIF_PICKER_CATEGORIES) {
        const page =
          c.id === 'trending' || c.id === 'popular'
            ? await this.librarySearch(ctx, '', 0, 1)
            : await this.librarySearch(ctx, c.id, 0, 1);
        items.push({ id: c.id, preview: ok(page.items[0]) });
      }
      return { items };
    }
    const load = async (c: (typeof GIF_PICKER_CATEGORIES)[number]) => {
      const key = `gifs:v1:${p.id}:${policy.rating}:cat:${c.id}`;
      const list = await this.cached(key, CATEGORY_TTL, async () => {
        const opts = {
          apiKey: p.apiKey,
          rating: policy.rating,
          page: 0,
          perPage: 4,
          customerId: anonymousCustomerId(this.idSecret, 'shared', 'shared'),
        };
        const r = c.query ? await p.impl.search(c.query, opts) : await p.impl.trending(opts);
        return r.items.map((g) => this.toItem(p.id, g));
      }).catch(() => [] as GifItem[]);
      return { id: c.id, preview: list.map(ok).find(Boolean) ?? null };
    };
    // A few at a time: never a burst of 30 calls at the provider.
    const out: { id: string; preview: GifItem | null }[] = [];
    const queue = [...GIF_PICKER_CATEGORIES];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let c = queue.shift(); c; c = queue.shift()) out.push(await load(c));
      }),
    );
    const order = new Map(GIF_PICKER_CATEGORIES.map((c, i) => [c.id, i]));
    out.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return { items: out };
  }

  /**
   * GET /v1/gifs/popular: the GIFs your workspace sent most in the last 30 days (catalogue and
   * library GIFs only, never personal uploads, and only GIFs at least two different people
   * sent, so nobody's private choice shows), then the provider's popular reactions.
   */
  async popular(ctx: TenantContext, query: unknown): Promise<GifPage> {
    const policy = await this.assertOn(ctx);
    const q = parse(GifSearchQuerySchema, query);
    const page = Math.min(Number(q.cursor ?? 0), MAX_PAGES);
    let own: GifItem[] = [];
    if (page === 0) {
      own = await this.cached<GifItem[]>(
        `gifs:v1:popular:${ctx.tenantId}`,
        POPULAR_TTL,
        async () => {
          const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
          const rows = await this.db
            .for(ctx.tenantId)
            .messages.aggregate<{
              _id: { source: string; providerId: string };
              gif: GifMessage;
              senders: string[];
              uses: number;
            }>([
              {
                $match: {
                  'metadata.gif.source': { $in: ['giphy', 'klipy', 'library'] },
                  createdAt: { $gte: since },
                  deletedAt: null,
                },
              },
              { $sort: { createdAt: -1 } },
              {
                $group: {
                  _id: { source: '$metadata.gif.source', providerId: '$metadata.gif.providerId' },
                  gif: { $first: '$metadata.gif' },
                  senders: { $addToSet: '$senderId' },
                  uses: { $sum: 1 },
                },
              },
              { $match: { 'senders.1': { $exists: true } } },
              { $sort: { uses: -1 } },
              { $limit: 24 },
            ])
            .toArray();
          return rows.flatMap((r): GifItem[] => {
            const g = r.gif;
            if (g.source === 'library')
              return [
                {
                  id: `library:${g.providerId}`,
                  source: 'library' as const,
                  providerId: g.providerId,
                  title: g.title,
                  width: g.width,
                  height: g.height,
                  preview: '',
                  url: '',
                  mp4: null,
                  still: null,
                  pageUrl: null,
                  sizeBytes: null,
                  ...(g.format ? { format: g.format } : {}),
                },
              ];
            if (!g.url || !this.signer.verifyPath(g.url)) return [];
            return [
              {
                id: `${g.source}:${g.providerId}`,
                source: g.source,
                providerId: g.providerId,
                title: g.title,
                width: g.width,
                height: g.height,
                preview: g.preview ?? g.url,
                url: g.url,
                mp4: g.mp4,
                still: g.still,
                pageUrl: g.pageUrl,
                sizeBytes: null,
              },
            ];
          });
        },
      ).catch(() => [] as GifItem[]);
      own = await this.withLinks(ctx, own);
    }
    const p = await this.provider(ctx.tenantId, policy);
    let rest: GifPage = { items: [], next: null, source: 'library' };
    if (p)
      rest = await this.search(
        ctx,
        { q: gifCategory('popular')!.query, cursor: String(page) },
        'search',
      );
    else if (!own.length) rest = await this.librarySearch(ctx, '', page);
    const ids = new Set(own.map((i) => i.id));
    return {
      items: await this.screen(ctx.tenantId, policy, [
        ...own,
        ...rest.items.filter((i) => !ids.has(i.id)),
      ]),
      next: rest.next,
      source: p ? p.id : 'library',
    };
  }

  async suggestions(ctx: TenantContext, raw: unknown): Promise<{ terms: string[] }> {
    const policy = await this.assertOn(ctx);
    const q = String((raw as { q?: unknown } | null)?.q ?? '')
      .trim()
      .slice(0, 80);
    const p = await this.provider(ctx.tenantId, policy);
    let fromProvider: string[] = [];
    if (p) {
      const key = `gifs:v1:${p.id}:suggest:${createHash('sha256').update(q.toLowerCase()).digest('hex').slice(0, 24)}`;
      fromProvider = await this.cached(key, SUGGEST_TTL, () =>
        p.impl.suggestions(q, {
          apiKey: p.apiKey,
          customerId: anonymousCustomerId(this.idSecret, 'shared', 'shared'),
        }),
      ).catch((e: Error) => {
        this.log.debug(`suggestions from ${p.id} failed: ${e.message}`);
        return [] as string[];
      });
    }
    return { terms: suggestGifSearches(q, fromProvider, 10) };
  }

  // ─── workspace library ──────────────────────────────────────────────────────────────────

  private async libraryItems(tenantId: string, docs: GifLibraryDoc[]): Promise<GifItem[]> {
    const urls = await this.attachments.stableSignedUrls(
      tenantId,
      docs.map((d) => d.attachmentId),
    );
    return docs.flatMap((d) => {
      const u = urls.get(d.attachmentId);
      if (!u) return [];
      return [
        {
          id: `library:${d._id}`,
          source: 'library' as const,
          providerId: d._id,
          title: d.title,
          width: d.width,
          height: d.height,
          preview: u.url,
          url: u.url,
          mp4: null,
          still: null,
          pageUrl: null,
          sizeBytes: d.sizeBytes,
          ...(d.format && d.format !== 'gif' ? { format: d.format } : {}),
        },
      ];
    });
  }

  private async librarySearch(
    ctx: TenantContext,
    text: string,
    page: number,
    limit = PER_PAGE,
  ): Promise<GifPage> {
    const cat = gifCategory(text.toLowerCase());
    const words = text
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .slice(0, 6)
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const filter: Record<string, unknown> = {};
    if (cat) filter.category = cat.id;
    else if (words.length)
      filter.$or = words.flatMap((w) => [
        { title: { $regex: w, $options: 'i' } },
        { tags: { $regex: `^${w}`, $options: 'i' } },
        { category: { $regex: `^${w}`, $options: 'i' } },
      ]);
    const docs = await this.db
      .for(ctx.tenantId)
      .gif_library.find(filter)
      .sort({ createdAt: -1 })
      .skip(page * limit)
      .limit(limit + 1)
      .toArray();
    const items = await this.libraryItems(ctx.tenantId, docs.slice(0, limit));
    return { items, next: docs.length > limit ? String(page + 1) : null, source: 'library' };
  }

  async libraryEntries(ctx: TenantContext): Promise<{ items: GifLibraryEntry[] }> {
    const docs = await this.db
      .for(ctx.tenantId)
      .gif_library.find({})
      .sort({ createdAt: -1 })
      .limit(500)
      .toArray();
    const items = await this.libraryItems(ctx.tenantId, docs);
    const byId = new Map(items.map((i) => [i.providerId, i]));
    return {
      items: docs.flatMap((d) => {
        const item = byId.get(d._id);
        return item
          ? [
              {
                item,
                tags: d.tags,
                category: d.category,
                addedBy: d.addedBy,
                createdAt: d.createdAt.toISOString(),
              },
            ]
          : [];
      }),
    };
  }

  /** GET /v1/admin/gifs: the rules and the library, for workspace admins. */
  async adminView(ctx: TenantContext) {
    if (!tenantCan(ctx, 'themes.manage'))
      throw forbidden('Only workspace admins can see the GIF settings');
    const policy = await this.policy(ctx.tenantId);
    const [library, p, providers, reports, blocks] = await Promise.all([
      this.libraryEntries(ctx),
      this.provider(ctx.tenantId, policy),
      Promise.all(
        (['giphy', 'klipy'] as const).map(async (id) => {
          const s = await this.settings.get(ctx.tenantId, `gifs.${id}`).catch(() => null);
          const hasKey = typeof s?.values.apiKey === 'string' && !!s.values.apiKey.trim();
          return {
            id,
            name: GIF_PROVIDER_INFO[id].name,
            connected: !!s?.enabled && hasKey,
            source: s?.source ?? null,
          };
        }),
      ),
      this.reports(ctx),
      this.blocks(ctx),
    ]);
    return {
      policy,
      ...library,
      active: p ? p.id : null,
      providers,
      reports,
      blocks,
    };
  }

  // ─── safety: reports and blocks ─────────────────────────────────────────────────────────

  /** POST /v1/gifs/reports: anyone can report a GIF they saw; admins review it. */
  async report(ctx: TenantContext, body: unknown): Promise<{ ok: true }> {
    await this.assertOn(ctx);
    const req = parse(GifReportRequestSchema, body);
    const item = this.stored(req.item);
    const t = this.db.for(ctx.tenantId);
    if (req.messageId) {
      const m = await t.messages.findOne(
        { _id: req.messageId },
        { projection: { conversationId: 1 } },
      );
      if (!m) throw notFound('Message');
      await this.conversations.authorize(ctx, m.conversationId, 'conversation.read');
    }
    await this.rateLimit.consume('gif_report', `${ctx.tenantId}:${ctx.userId}`);
    const now = new Date();
    await t.gif_reports.updateOne(
      { gifId: item.id, reporterId: ctx.userId },
      {
        $set: {
          item,
          reason: req.reason,
          note: req.note,
          messageId: req.messageId,
          status: 'open',
          createdAt: now,
        },
      },
      { upsert: true },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'tenant.gif_reported',
      target: { type: 'gif', id: item.id },
      metadata: { reason: req.reason, title: item.title },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'gifs' });
    return { ok: true };
  }

  private async reports(ctx: TenantContext): Promise<GifReportView[]> {
    const docs = await this.db
      .for(ctx.tenantId)
      .gif_reports.find({})
      .sort({ createdAt: -1 })
      .limit(1000)
      .toArray();
    const by = new Map<string, GifReportView>();
    for (const d of docs) {
      let v = by.get(d.gifId);
      if (!v) {
        v = {
          gifId: d.gifId,
          item: d.item,
          reasons: {},
          notes: [],
          reporters: 0,
          firstAt: d.createdAt.toISOString(),
          lastAt: d.createdAt.toISOString(),
          status: d.status,
        };
        by.set(d.gifId, v);
      }
      v.reporters += 1;
      v.reasons[d.reason] = (v.reasons[d.reason] ?? 0) + 1;
      if (d.note && v.notes.length < 5) v.notes.push(d.note);
      if (d.createdAt.toISOString() < v.firstAt) v.firstAt = d.createdAt.toISOString();
      if (d.status === 'open') v.status = 'open';
    }
    const list = [...by.values()].sort(
      (a, b) =>
        Number(b.status === 'open') - Number(a.status === 'open') ||
        b.lastAt.localeCompare(a.lastAt),
    );
    const linked = await this.withLinks(
      ctx,
      list.map((r) => r.item),
    );
    const links = new Map(linked.map((i) => [i.id, i]));
    return list.slice(0, 200).map((r) => ({ ...r, item: links.get(r.gifId) ?? r.item }));
  }

  private async blocks(ctx: TenantContext): Promise<GifBlockView[]> {
    const docs = await this.db
      .for(ctx.tenantId)
      .gif_blocks.find({})
      .sort({ blockedAt: -1 })
      .limit(500)
      .toArray();
    const linked = new Map(
      (
        await this.withLinks(
          ctx,
          docs.map((d) => d.item),
        )
      ).map((i) => [i.id, i]),
    );
    return docs.map((d) => ({
      gifId: d.gifId,
      item: linked.get(d.gifId) ?? d.item,
      blockedBy: d.blockedBy,
      blockedAt: d.blockedAt.toISOString(),
    }));
  }

  /** Admin: block a reported GIF (hidden everywhere in the workspace) or dismiss the reports. */
  async resolveReport(ctx: TenantContext, gifId: string, action: string): Promise<{ ok: true }> {
    if (!tenantCan(ctx, 'themes.manage'))
      throw forbidden('Only workspace admins can review GIF reports');
    if (action !== 'block' && action !== 'dismiss') throw notFound('Action');
    const t = this.db.for(ctx.tenantId);
    const one = await t.gif_reports.findOne({ gifId });
    if (!one) throw notFound('Report');
    if (action === 'block') await this.block(ctx, one.item);
    await t.gif_reports.updateMany(
      { gifId },
      { $set: { status: action === 'block' ? 'blocked' : 'dismissed' } },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: action === 'block' ? 'tenant.gif_blocked' : 'tenant.gif_report_dismissed',
      target: { type: 'gif', id: gifId },
      metadata: { title: one.item.title },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'gifs' });
    return { ok: true };
  }

  private async block(ctx: TenantContext, item: GifItem) {
    const stored = item.source === 'giphy' || item.source === 'klipy' ? item : this.stored(item);
    await this.db
      .for(ctx.tenantId)
      .gif_blocks.updateOne(
        { gifId: item.id },
        { $set: { item: stored, blockedBy: ctx.userId, blockedAt: new Date() } },
        { upsert: true },
      );
  }

  /** Admin: block any GIF directly (e.g. from the test results), or unblock one. */
  async setBlocked(ctx: TenantContext, body: unknown, blocked: boolean): Promise<{ ok: true }> {
    if (!tenantCan(ctx, 'themes.manage')) throw forbidden('Only workspace admins can block GIFs');
    const t = this.db.for(ctx.tenantId);
    if (blocked) {
      const { item } = parse(GifReportRequestSchema.pick({ item: true }), body);
      await this.block(ctx, this.stored(item));
    } else {
      const id = String((body as { gifId?: unknown } | null)?.gifId ?? '');
      const r = await t.gif_blocks.deleteMany({ gifId: id });
      if (!r.deletedCount) throw notFound('Blocked GIF');
      await t.gif_reports.updateMany(
        { gifId: id, status: 'blocked' },
        { $set: { status: 'dismissed' } },
      );
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: blocked ? 'tenant.gif_blocked' : 'tenant.gif_unblocked',
      target: { type: 'gif', id: blocked ? 'item' : String((body as { gifId?: string }).gifId) },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'gifs' });
    return { ok: true };
  }

  private assertLibraryAdmin(ctx: TenantContext) {
    if (!tenantCan(ctx, 'themes.manage'))
      throw forbidden('Only workspace admins can change the GIF library');
  }

  async libraryUpload(ctx: TenantContext, body: unknown) {
    this.assertLibraryAdmin(ctx);
    const policy = await this.policy(ctx.tenantId);
    const b = (body ?? {}) as { fileName?: unknown; mimeType?: unknown; sizeBytes?: unknown };
    const size = Number(b.sizeBytes);
    const format = gifFormatOfMime(String(b.mimeType));
    if (!format)
      throw new AppError(
        'VALIDATION_FAILED',
        'The GIF library takes GIF, animated WebP or short MP4 files',
      );
    if (!Number.isInteger(size) || size <= 0)
      throw new AppError('VALIDATION_FAILED', 'Choose a GIF file');
    if (size > policy.maxUploadMb * 1024 * 1024)
      throw new AppError('PAYLOAD_TOO_LARGE', `GIFs can be up to ${policy.maxUploadMb} MB here`);
    return this.attachments.createScopedUpload(ctx, LIBRARY_SCOPE(ctx.tenantId), {
      fileName: String(b.fileName ?? `animation.${format}`).slice(0, 200) || `animation.${format}`,
      mimeType: GIF_FORMAT_MIME[format],
      sizeBytes: size,
    });
  }

  async libraryAdd(ctx: TenantContext, body: unknown): Promise<GifLibraryEntry> {
    this.assertLibraryAdmin(ctx);
    const req = parse(GifLibraryItemRequestSchema, body);
    const t = this.db.for(ctx.tenantId);
    const pending = await t.attachments.findOne({ _id: req.uploadId });
    if (
      !pending ||
      pending.uploaderId !== ctx.userId ||
      pending.conversationId !== LIBRARY_SCOPE(ctx.tenantId)
    )
      throw notFound('Upload');
    const ready =
      pending.status === 'ready'
        ? pending
        : await this.attachments
            .complete(ctx, req.uploadId)
            .then(() => t.attachments.findOne({ _id: req.uploadId }));
    if (!ready?.storageKey) throw new AppError('CONFLICT', 'Upload the file first');
    const real = await this.assertAnimated(ready);
    const size = {
      width: real.width ?? req.width ?? 0,
      height: real.height ?? req.height ?? 0,
    };
    if (!size.width || !size.height)
      throw new AppError('VALIDATION_FAILED', 'Send the video’s width and height', {
        reason: 'size',
      });
    const doc = await t.gif_library.insertOne({
      attachmentId: ready._id,
      title: req.title,
      tags: [...new Set(req.tags.map((x) => x.toLowerCase()))],
      category: req.category && gifCategory(req.category) ? req.category : null,
      width: size.width,
      height: size.height,
      sizeBytes: ready.sizeBytes,
      format: real.format,
      addedBy: ctx.userId,
      createdAt: new Date(),
    });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'tenant.gif_library_added',
      target: { type: 'gif', id: doc._id },
      metadata: { title: doc.title },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'gifs' });
    const [item] = await this.libraryItems(ctx.tenantId, [doc]);
    return {
      item: item!,
      tags: doc.tags,
      category: doc.category,
      addedBy: doc.addedBy,
      createdAt: doc.createdAt.toISOString(),
    };
  }

  async libraryRemove(ctx: TenantContext, id: string): Promise<{ ok: true }> {
    this.assertLibraryAdmin(ctx);
    const lib = this.db.for(ctx.tenantId).gif_library;
    const doc = await lib.findOne({ _id: id });
    if (!doc) throw notFound('GIF');
    await lib.deleteMany({ _id: id });
    // GIFs already sent are copies in their chats and stay; the library file goes.
    const a = await this.db.for(ctx.tenantId).attachments.findOne({ _id: doc.attachmentId });
    if (a) await this.attachments.erase(ctx.tenantId, a, ctx.userId).catch(() => false);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'tenant.gif_library_removed',
      target: { type: 'gif', id },
      metadata: { title: doc.title },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'gifs' });
    return { ok: true };
  }

  // ─── your favourites, recents and searches ──────────────────────────────────────────────

  /** What is stored: provider GIFs whole, library/upload GIFs by reference (links expire). */
  private stored(item: GifItem): GifItem {
    if (item.source === 'giphy' || item.source === 'klipy') {
      for (const u of [item.url, item.preview, item.mp4, item.still])
        if (!this.signer.verifyPath(u))
          throw new AppError('VALIDATION_FAILED', 'That GIF link isn’t one SampConnect gave out');
      return item;
    }
    return { ...item, preview: '', url: '', mp4: null, still: null, pageUrl: null };
  }

  /** Fills fresh file links for library/upload GIFs the person can still open. */
  private async withLinks<T extends GifItem>(ctx: TenantContext, items: T[]): Promise<T[]> {
    const lib = items.filter((i) => i.source === 'library').map((i) => i.providerId);
    const up = items.filter((i) => i.source === 'upload').map((i) => i.providerId);
    const libDocs = lib.length
      ? await this.db
          .for(ctx.tenantId)
          .gif_library.find({ _id: { $in: lib } })
          .toArray()
      : [];
    const libItems = new Map(
      (await this.libraryItems(ctx.tenantId, libDocs)).map((i) => [i.providerId, i]),
    );
    const upUrls = up.length
      ? new Map(
          (await this.attachments.signedUrls(ctx, { attachmentIds: up.slice(0, 200) })).items.map(
            (x) => [x.attachmentId, x.url],
          ),
        )
      : new Map<string, string>();
    return items.flatMap((i) => {
      if (i.source === 'library') {
        const l = libItems.get(i.providerId);
        return l ? [{ ...i, preview: l.url, url: l.url }] : [];
      }
      if (i.source === 'upload') {
        const u = upUrls.get(i.providerId);
        return u ? [{ ...i, preview: u, url: u }] : [];
      }
      return [i];
    });
  }

  private async prefsDoc(ctx: TenantContext): Promise<GifPrefs> {
    const d = await this.db.for(ctx.tenantId).gif_prefs.findOne({ userId: ctx.userId });
    return d
      ? {
          favorites: d.favorites,
          recents: d.recents,
          searches: d.searches,
          updatedAt: d.updatedAt.toISOString(),
        }
      : EMPTY_GIF_PREFS;
  }

  private async view(ctx: TenantContext, p: GifPrefs): Promise<GifPrefs> {
    return {
      ...p,
      favorites: await this.withLinks(ctx, p.favorites),
      recents: await this.withLinks(ctx, p.recents),
    };
  }

  async prefs(ctx: TenantContext): Promise<GifPrefs> {
    return this.view(ctx, await this.prefsDoc(ctx));
  }

  async change(ctx: TenantContext, body: unknown): Promise<GifPrefs> {
    const { changes } = parse(GifPrefsChangesRequestSchema, body);
    const clean = changes.map((c) =>
      c.op === 'favorite' || c.op === 'used' ? { ...c, item: this.stored(c.item) } : c,
    );
    const now = new Date();
    const next = applyGifChanges(await this.prefsDoc(ctx), clean, now);
    await this.db.for(ctx.tenantId).gif_prefs.updateOne(
      { userId: ctx.userId },
      {
        $set: {
          favorites: next.favorites,
          recents: next.recents,
          searches: next.searches,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    const view = await this.view(ctx, next);
    // Every other device of yours updates live (each fills its own links on refetch).
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'gifs:changed', { prefs: view });
    return view;
  }

  // ─── sending ────────────────────────────────────────────────────────────────────────────

  /**
   * First bytes of a stored file are a real animation (GIF, animated WebP or MP4), matching
   * its declared type: never a renamed picture or program.
   */
  private async assertAnimated(
    a: AttachmentDoc,
  ): Promise<{ format: GifFormat; width: number | null; height: number | null }> {
    const head = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let n = 0;
      const s = this.storage.get(a.storageKey!, { start: 0, end: 31 });
      s.on('data', (c: Buffer) => {
        chunks.push(c);
        n += c.length;
        if (n >= 32) s.destroy();
      });
      s.on('close', () => resolve(Buffer.concat(chunks)));
      s.on('end', () => resolve(Buffer.concat(chunks)));
      s.on('error', reject);
    }).catch(() => Buffer.alloc(0));
    const found = sniffAnimated(head);
    if (!found || gifFormatOfMime(a.mimeType) !== found.format)
      throw new AppError(
        'VALIDATION_FAILED',
        'That file isn’t a real GIF, animated WebP or MP4 animation',
        { reason: 'not-gif' },
      );
    return found;
  }

  /**
   * Checks a GIF being sent and returns what the message stores, plus any file copied into
   * the chat (library GIFs and earlier GIF files are copies that share the original bytes).
   */
  async prepareSend(
    ctx: TenantContext,
    gif: GifMessage,
    conversationId: string,
    files: AttachmentDoc[],
  ): Promise<{ metadata: GifMessage; copies: (AttachmentDoc & { _id: string })[] }> {
    const policy = await this.assertOn(ctx);
    const gifId = gif.source === 'upload' ? null : `${gif.source}:${gif.providerId}`;
    if (
      gifId &&
      (await this.db.for(ctx.tenantId).gif_blocks.countDocuments({ gifId }, { limit: 1 }))
    )
      throw new AppError('FORBIDDEN', 'Your workspace blocked this GIF', { reason: 'gif-blocked' });
    if (gif.title && gifBlockedTerm(gif.title, gifBlockedTerms(policy)))
      throw new AppError('FORBIDDEN', 'Your workspace doesn’t allow this GIF', {
        reason: 'gif-blocked',
      });
    if (gif.source === 'giphy' || gif.source === 'klipy') {
      if (
        !gif.url ||
        ![gif.url, gif.preview, gif.mp4, gif.still].every((u) => this.signer.verifyPath(u))
      )
        throw new AppError('VALIDATION_FAILED', 'That GIF link isn’t one SampConnect gave out');
      if (!/^[A-Za-z0-9_.-]{1,200}$/.test(gif.providerId))
        throw new AppError('VALIDATION_FAILED', 'Unknown GIF');
      if (gif.pageUrl) {
        const host = new URL(gif.pageUrl).hostname.toLowerCase();
        if (!GIF_PROVIDER_IMPLS[gif.source].mediaHost(host)) gif = { ...gif, pageUrl: null };
      }
      if (files.length)
        throw new AppError('VALIDATION_FAILED', 'A GIF message can’t carry other files');
      const { format: _f, ...rest } = gif;
      return { metadata: rest, copies: [] };
    }
    const strip = { url: null, preview: null, mp4: null, still: null, pageUrl: null };
    if (gif.source === 'library') {
      if (files.length)
        throw new AppError('VALIDATION_FAILED', 'A GIF message can’t carry other files');
      const doc = await this.db.for(ctx.tenantId).gif_library.findOne({ _id: gif.providerId });
      if (!doc) throw notFound('GIF');
      const src = await this.db.for(ctx.tenantId).attachments.findOne({ _id: doc.attachmentId });
      if (!src || src.status !== 'ready' || src.deletedAt) throw notFound('GIF');
      return {
        metadata: {
          ...gif,
          ...strip,
          title: gif.title || doc.title,
          width: doc.width,
          height: doc.height,
          format: doc.format ?? 'gif',
        },
        copies: [this.copyInto(ctx, src, conversationId)],
      };
    }
    // An uploaded GIF: a new file in this message, or an earlier one sent again.
    if (!policy.allowUploads)
      throw new AppError('FORBIDDEN', 'Sending GIF files is turned off in this workspace', {
        reason: 'gif-uploads-off',
      });
    let file: AttachmentDoc;
    let copies: (AttachmentDoc & { _id: string })[] = [];
    if (files.length === 1) file = files[0]!;
    else if (files.length === 0 && gif.providerId) {
      const src = await this.db.for(ctx.tenantId).attachments.findOne({ _id: gif.providerId });
      if (!src || src.status !== 'ready' || src.deletedAt || src.temporary) throw notFound('GIF');
      // Only from a chat you can read.
      await this.conversations.authorize(ctx, src.conversationId, 'conversation.read');
      file = this.copyInto(ctx, src, conversationId);
      copies = [file as AttachmentDoc & { _id: string }];
    } else throw new AppError('VALIDATION_FAILED', 'Send one GIF file');
    if (!gifFormatOfMime(file.mimeType))
      throw new AppError('VALIDATION_FAILED', 'That file isn’t a GIF, animated WebP or MP4', {
        reason: 'not-gif',
      });
    if (file.sizeBytes > policy.maxUploadMb * 1024 * 1024)
      throw new AppError('PAYLOAD_TOO_LARGE', `GIFs can be up to ${policy.maxUploadMb} MB here`);
    const real = await this.assertAnimated(file);
    return {
      metadata: {
        ...gif,
        ...strip,
        providerId: copies.length ? gif.providerId : file._id,
        // GIF and WebP sizes come from the file; an MP4's from the sender's player.
        width: real.width ?? gif.width,
        height: real.height ?? gif.height,
        format: real.format,
      },
      copies,
    };
  }

  private copyInto(ctx: TenantContext, src: AttachmentDoc, conversationId: string) {
    const now = new Date();
    return {
      ...src,
      _id: newId(),
      conversationId,
      uploaderId: ctx.userId,
      messageId: null,
      createdAt: now,
      completedAt: now,
      copyOf: src.copyOf ?? src._id,
      callId: null,
      callRecordId: null,
    } as AttachmentDoc & { _id: string };
  }
}
