import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  DEFAULT_GIF_POLICY,
  EMPTY_GIF_PREFS,
  GIF_PROVIDER_INFO,
  GifLibraryItemRequestSchema,
  GifPolicySchema,
  GifPrefsChangesRequestSchema,
  GifSearchQuerySchema,
  applyGifChanges,
  gifCategory,
  gifSize,
  isGifBytes,
  suggestGifSearches,
  tenantCan,
  type GifConfig,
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
          const r = await GIF_PROVIDER_IMPLS[id].trending({
            apiKey,
            rating: 'g',
            page: 0,
            perPage: 2,
            customerId: 'connection-test',
          });
          return {
            ok: true,
            message: `${GIF_PROVIDER_INFO[id].name} accepted the key (${r.items.length ? 'trending GIFs loaded' : 'no GIFs returned yet'})`,
          };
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
    const [p, plan, hasLibrary] = await Promise.all([
      this.provider(ctx.tenantId, policy),
      this.planAllows(ctx),
      this.db.for(ctx.tenantId).gif_library.countDocuments({}, { limit: 1 }),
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
    };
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
    const p = kind === 'library' || q.library ? null : await this.provider(ctx.tenantId, policy);
    if (!p) return this.librarySearch(ctx, text, page);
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
      items,
      next: result.next !== null && result.next <= MAX_PAGES ? String(result.next) : null,
      source: p.id,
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
    return { policy: await this.policy(ctx.tenantId), ...(await this.libraryEntries(ctx)) };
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
    if (String(b.mimeType).toLowerCase() !== 'image/gif')
      throw new AppError('VALIDATION_FAILED', 'Only GIF files can go in the GIF library');
    if (!Number.isInteger(size) || size <= 0)
      throw new AppError('VALIDATION_FAILED', 'Choose a GIF file');
    if (size > policy.maxUploadMb * 1024 * 1024)
      throw new AppError('PAYLOAD_TOO_LARGE', `GIFs can be up to ${policy.maxUploadMb} MB here`);
    return this.attachments.createScopedUpload(ctx, LIBRARY_SCOPE(ctx.tenantId), {
      fileName: String(b.fileName ?? 'animation.gif').slice(0, 200) || 'animation.gif',
      mimeType: 'image/gif',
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
    const size = await this.assertRealGif(ready);
    const doc = await t.gif_library.insertOne({
      attachmentId: ready._id,
      title: req.title,
      tags: [...new Set(req.tags.map((x) => x.toLowerCase()))],
      category: req.category && gifCategory(req.category) ? req.category : null,
      width: size.width,
      height: size.height,
      sizeBytes: ready.sizeBytes,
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

  /** First bytes of a stored file are a real GIF (not a renamed picture or program). */
  private async assertRealGif(a: AttachmentDoc): Promise<{ width: number; height: number }> {
    const head = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let n = 0;
      const s = this.storage.get(a.storageKey!, { start: 0, end: 15 });
      s.on('data', (c: Buffer) => {
        chunks.push(c);
        n += c.length;
        if (n >= 16) s.destroy();
      });
      s.on('close', () => resolve(Buffer.concat(chunks)));
      s.on('end', () => resolve(Buffer.concat(chunks)));
      s.on('error', reject);
    }).catch(() => Buffer.alloc(0));
    const size = gifSize(head);
    if (!isGifBytes(head) || !size)
      throw new AppError('VALIDATION_FAILED', 'That file isn’t a real GIF animation', {
        reason: 'not-gif',
      });
    return size;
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
      return { metadata: gif, copies: [] };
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
    if (file.mimeType !== 'image/gif')
      throw new AppError('VALIDATION_FAILED', 'That file isn’t a GIF', { reason: 'not-gif' });
    if (file.sizeBytes > policy.maxUploadMb * 1024 * 1024)
      throw new AppError('PAYLOAD_TOO_LARGE', `GIFs can be up to ${policy.maxUploadMb} MB here`);
    const size = await this.assertRealGif(file);
    return {
      metadata: {
        ...gif,
        ...strip,
        providerId: copies.length ? gif.providerId : file._id,
        width: size.width,
        height: size.height,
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
