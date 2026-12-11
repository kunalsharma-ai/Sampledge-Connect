import { createHash, createHmac } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { linkDomain, linkHref, type LinkPreview } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AppError } from '../common/errors.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { parsePreviewHtml } from './parse-html.js';
import { UnsafeUrlError, safeFetch } from './safe-fetch.js';

const PAGE_MAX = 512 * 1024;
const IMAGE_MAX = 2 * 1024 * 1024;
const PREVIEW_TTL = 24 * 3600;
/** A page we couldn't read is remembered briefly, so a broken link isn't fetched on every view. */
const MISS_TTL = 30 * 60;
const IMAGE_TTL = 7 * 24 * 3600;
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

/**
 * Link preview cards for messages (title, description, picture). Pages are fetched by the
 * server with SSRF protection (safe-fetch.ts), cached in Redis for a day per URL (shared by
 * every space: a public page is the same for everyone), and the picture is stored and served
 * from our own origin, so viewers never contact the site and the CSP stays `img-src 'self'`.
 */
@Injectable()
export class LinkPreviewsService {
  private readonly logger = new Logger('LinkPreviews');
  private readonly inflight = new Map<string, Promise<LinkPreview | null>>();

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly rateLimit: RateLimitService,
  ) {}

  private keyOf(url: string) {
    return createHash('sha256').update(url).digest('hex').slice(0, 40);
  }

  /** Unguessable id for a stored picture (only previews hand it out). */
  private imageKey(url: string) {
    const secret = this.cfg.FILES_URL_SECRET ?? this.cfg.SETTINGS_ENCRYPTION_KEY ?? 'link-preview';
    return createHmac('sha256', secret).update(url).digest('hex').slice(0, 48);
  }

  /** The preview for a link, or null when the page has nothing to show. */
  async preview(ctx: TenantContext, raw: string): Promise<LinkPreview | null> {
    const url = linkHref(raw);
    if (!url) throw new AppError('VALIDATION_FAILED', 'Must be an http(s) link');
    const key = `linkpv:${this.keyOf(url)}`;
    const cached = await this.redis.get(key).catch(() => null);
    if (cached) return cached === 'none' ? null : (JSON.parse(cached) as LinkPreview);
    await this.rateLimit.consume('link_preview', `${ctx.tenantId}:${ctx.userId}`);
    let p = this.inflight.get(url);
    if (!p) {
      p = this.build(url).finally(() => this.inflight.delete(url));
      this.inflight.set(url, p);
    }
    const result = await p;
    await this.redis
      .set(key, result ? JSON.stringify(result) : 'none', 'EX', result ? PREVIEW_TTL : MISS_TTL)
      .catch(() => undefined);
    return result;
  }

  private async build(url: string): Promise<LinkPreview | null> {
    try {
      const page = await safeFetch(url, {
        maxBytes: PAGE_MAX,
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
      });
      if (page.status >= 400) return null;
      if (!/text\/html|application\/xhtml/.test(page.contentType)) {
        // A direct picture link: show the picture itself.
        if (IMAGE_TYPES.has(page.contentType.split(';')[0]!.trim()) && page.body.length < IMAGE_MAX)
          return {
            url: page.url,
            domain: linkDomain(page.url),
            title: null,
            description: null,
            imageUrl: await this.storeImage(page.url, page.contentType, page.body),
            siteName: null,
          };
        return null;
      }
      const parsed = parsePreviewHtml(page.body.toString('utf8'), page.url);
      if (!parsed.title && !parsed.description && !parsed.image) return null;
      const imageUrl = parsed.image ? await this.fetchImage(parsed.image) : null;
      return {
        url: page.url,
        domain: linkDomain(page.url),
        title: parsed.title,
        description: parsed.description,
        imageUrl,
        siteName: parsed.siteName,
      };
    } catch (e) {
      if (!(e instanceof UnsafeUrlError))
        this.logger.debug(`No preview for ${linkDomain(url)}: ${(e as Error).message}`);
      return null;
    }
  }

  private async fetchImage(url: string): Promise<string | null> {
    try {
      const r = await safeFetch(url, { maxBytes: IMAGE_MAX + 1, accept: 'image/*' });
      if (r.status >= 400 || r.body.length > IMAGE_MAX) return null;
      return await this.storeImage(url, r.contentType, r.body);
    } catch {
      return null;
    }
  }

  private async storeImage(url: string, contentType: string, body: Buffer) {
    const type = contentType.split(';')[0]!.trim();
    // No SVG (it can carry script) and nothing that isn't a picture.
    if (!IMAGE_TYPES.has(type) || !body.length) return null;
    const id = this.imageKey(url);
    await this.redis
      .multi()
      .set(`linkpvimg:${id}`, body, 'EX', IMAGE_TTL)
      .set(`linkpvimg:${id}:type`, type, 'EX', IMAGE_TTL)
      .exec();
    return `/v1/link-preview/images/${id}`;
  }

  async image(id: string): Promise<{ type: string; data: Buffer } | null> {
    if (!/^[a-f0-9]{48}$/.test(id)) return null;
    const [data, type] = await Promise.all([
      this.redis.getBuffer(`linkpvimg:${id}`),
      this.redis.get(`linkpvimg:${id}:type`),
    ]);
    return data && type && IMAGE_TYPES.has(type) ? { type, data } : null;
  }
}
