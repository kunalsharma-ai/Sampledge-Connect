import { createHmac } from 'node:crypto';
import type { GifProviderId, GifRating } from '@sampledge/contracts';

/**
 * Third-party GIF catalogues behind one small interface (docs/gifs.md → Providers). A new
 * provider is one more object here plus an Integrations entry; nothing else changes.
 *
 * Providers answer with their own picture links; GifsService turns those into signed
 * `/v1/gifs/media/…` links (see gif-media.ts), so the apps never call the provider.
 */

/** A GIF as a provider describes it (raw https links on the provider's media hosts). */
export interface ProviderGif {
  providerId: string;
  title: string;
  width: number;
  height: number;
  /** Small animated picture for grids. */
  preview: string;
  /** Full animated GIF. */
  url: string;
  mp4: string | null;
  still: string | null;
  pageUrl: string | null;
  sizeBytes: number | null;
}

export interface ProviderPage {
  items: ProviderGif[];
  /** 0-based page number of the next page, or null at the end. */
  next: number | null;
}

export interface ProviderQuery {
  apiKey: string;
  rating: GifRating;
  page: number;
  perPage: number;
  /** Anonymous per-person id (some providers personalise "recent" with it). Never a real id. */
  customerId: string;
  locale?: string | null;
}

export interface GifProvider {
  id: GifProviderId;
  /** Media hosts the server may stream pictures from (anything else is refused). */
  mediaHost(host: string): boolean;
  search(q: string, opts: ProviderQuery): Promise<ProviderPage>;
  trending(opts: ProviderQuery): Promise<ProviderPage>;
  /** Typeahead terms for what's typed, or trending searches when empty. */
  suggestions(
    q: string,
    opts: Pick<ProviderQuery, 'apiKey' | 'customerId' | 'locale'>,
  ): Promise<string[]>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
  }
}

type Fetcher = typeof fetch;
let fetcher: Fetcher = (...a) => fetch(...a);
/** Tests replace the network. */
export function setGifFetcher(f: Fetcher | null) {
  fetcher = f ?? ((...a) => fetch(...a));
}

const TIMEOUT_MS = 6000;

async function getJson(url: string, label: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetcher(url, {
      headers: { accept: 'application/json', 'user-agent': 'SampConnect-GIFs/1.0' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new ProviderError(`${label} couldn’t be reached (${(e as Error).message})`);
  }
  if (res.status === 401 || res.status === 403)
    throw new ProviderError(`${label} refused the API key`, res.status);
  if (res.status === 429) throw new ProviderError(`${label} is rate limiting this key`, 429);
  if (!res.ok) throw new ProviderError(`${label} answered ${res.status}`, res.status);
  try {
    return await res.json();
  } catch {
    throw new ProviderError(`${label} sent an unreadable answer`, res.status);
  }
}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const int = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/** Only https links on the given hosts, no credentials or odd ports. */
export function safeMediaUrl(raw: unknown, allowed: (host: string) => boolean): string | null {
  const s = str(raw);
  if (!s || s.length > 2000) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    if (!allowed(u.hostname.toLowerCase())) return null;
    return u.toString();
  } catch {
    return null;
  }
}

// ─── GIPHY ────────────────────────────────────────────────────────────────────────────────
// https://developers.giphy.com/docs/api : /v1/gifs/search, /v1/gifs/trending,
// /v1/gifs/search/tags (autocomplete), /v1/trending/searches. Attribution "Powered by GIPHY".

const GIPHY_API = 'https://api.giphy.com';
const giphyHost = (h: string) => h === 'giphy.com' || h.endsWith('.giphy.com');

export function parseGiphyGif(raw: unknown): ProviderGif | null {
  const g = obj(raw);
  const id = str(g.id);
  if (!id || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) return null;
  const images = obj(g.images);
  const pick = (...names: string[]) => {
    for (const n of names) {
      const im = obj(images[n]);
      const url = safeMediaUrl(im.url, giphyHost);
      if (url) return { im, url };
    }
    return null;
  };
  // Full: the original when it's not huge, else the downsized version GIPHY recommends.
  const original = pick('original');
  const originalSize = original ? int(original.im.size) : 0;
  const full =
    original && originalSize > 0 && originalSize <= 8 * 1024 * 1024
      ? original
      : (pick('downsized_medium', 'downsized', 'fixed_width') ?? original);
  if (!full) return null;
  const preview = pick(
    'fixed_width_downsampled',
    'fixed_width',
    'fixed_width_small',
    'preview_gif',
  );
  const still = pick('fixed_width_still', 'original_still', 'downsized_still');
  const mp4 =
    safeMediaUrl(obj(images.original).mp4, giphyHost) ??
    safeMediaUrl(obj(images.fixed_width).mp4, giphyHost);
  const width = int(full.im.width) || int(obj(images.original).width);
  const height = int(full.im.height) || int(obj(images.original).height);
  if (!width || !height) return null;
  return {
    providerId: id,
    title: (str(g.title) ?? '').replace(/\s+GIF(\s+by\s+.*)?$/i, '').slice(0, 140),
    width,
    height,
    preview: preview?.url ?? full.url,
    url: full.url,
    mp4,
    still: still?.url ?? null,
    pageUrl: safeMediaUrl(g.url, giphyHost),
    sizeBytes: int(full.im.size) || null,
  };
}

export function parseGiphyPage(body: unknown, page: number, perPage: number): ProviderPage {
  const b = obj(body);
  const items = arr(b.data)
    .map(parseGiphyGif)
    .filter((x): x is ProviderGif => !!x);
  const p = obj(b.pagination);
  const total = int(p.total_count);
  const offset = int(p.offset) || page * perPage;
  const count = int(p.count) || arr(b.data).length;
  // GIPHY serves results up to offset 4999.
  const more = count > 0 && offset + count < Math.min(total || Infinity, 4999);
  return { items, next: more ? page + 1 : null };
}

export const giphyProvider: GifProvider = {
  id: 'giphy',
  mediaHost: giphyHost,
  async search(q, o) {
    const u = new URL('/v1/gifs/search', GIPHY_API);
    u.search = new URLSearchParams({
      api_key: o.apiKey,
      q,
      limit: String(o.perPage),
      offset: String(o.page * o.perPage),
      rating: o.rating,
      lang: (o.locale ?? 'en').slice(0, 2),
      bundle: 'messaging_non_clips',
      random_id: o.customerId,
    }).toString();
    return parseGiphyPage(await getJson(u.toString(), 'GIPHY'), o.page, o.perPage);
  },
  async trending(o) {
    const u = new URL('/v1/gifs/trending', GIPHY_API);
    u.search = new URLSearchParams({
      api_key: o.apiKey,
      limit: String(o.perPage),
      offset: String(o.page * o.perPage),
      rating: o.rating,
      bundle: 'messaging_non_clips',
      random_id: o.customerId,
    }).toString();
    return parseGiphyPage(await getJson(u.toString(), 'GIPHY'), o.page, o.perPage);
  },
  async suggestions(q, o) {
    const u = q.trim()
      ? new URL('/v1/gifs/search/tags', GIPHY_API)
      : new URL('/v1/trending/searches', GIPHY_API);
    u.search = new URLSearchParams({
      api_key: o.apiKey,
      ...(q.trim() ? { q: q.trim(), limit: '8' } : {}),
    }).toString();
    const body = obj(await getJson(u.toString(), 'GIPHY'));
    return arr(body.data)
      .map((x) => (typeof x === 'string' ? x : str(obj(x).name)))
      .filter((x): x is string => !!x)
      .slice(0, 10);
  },
};

// ─── KLIPY ────────────────────────────────────────────────────────────────────────────────
// https://klipy.com/docs : GET https://api.klipy.com/api/v1/{key}/gifs/search|trending with
// page/per_page/customer_id; answer { result, data: { data: [...], current_page, has_next } }.
// Each item: { slug, title, type ('gif' | 'ad'), file: { hd|md|sm|xs: { gif|webp|mp4|jpg: {url,width,height,size} } } }.

const KLIPY_API = 'https://api.klipy.com/api/v1';
const klipyHost = (h: string) => h === 'klipy.com' || h.endsWith('.klipy.com');
const KLIPY_FILTER: Record<GifRating, string> = {
  g: 'high',
  pg: 'medium',
  'pg-13': 'low',
  r: 'off',
};

export function parseKlipyGif(raw: unknown): ProviderGif | null {
  const g = obj(raw);
  if (g.type === 'ad' || g.is_ad) return null;
  const slug = str(g.slug) ?? (typeof g.id === 'number' ? String(g.id) : str(g.id));
  if (!slug || !/^[A-Za-z0-9_.-]{1,200}$/.test(slug)) return null;
  const file = obj(g.file);
  const pick = (format: string, sizes: string[]) => {
    for (const s of sizes) {
      const f = obj(obj(file[s])[format]);
      const url = safeMediaUrl(f.url, klipyHost);
      if (url) return { url, width: int(f.width), height: int(f.height), size: int(f.size) };
    }
    return null;
  };
  const full = pick('gif', ['md', 'hd', 'sm']);
  if (!full) return null;
  const preview = pick('gif', ['sm', 'xs', 'md']) ?? pick('webp', ['sm', 'xs']);
  const mp4 = pick('mp4', ['md', 'hd', 'sm']);
  const still = pick('jpg', ['sm', 'md', 'xs']) ?? pick('png', ['sm', 'md']);
  const width = full.width || int(g.width);
  const height = full.height || int(g.height);
  if (!width || !height) return null;
  return {
    providerId: slug,
    title: (str(g.title) ?? '').slice(0, 140),
    width,
    height,
    preview: preview?.url ?? full.url,
    url: full.url,
    mp4: mp4?.url ?? null,
    still: still?.url ?? null,
    pageUrl: `https://klipy.com/gifs/${encodeURIComponent(slug)}`,
    sizeBytes: full.size || null,
  };
}

export function parseKlipyPage(body: unknown, page: number): ProviderPage {
  const data = obj(obj(body).data);
  const items = arr(data.data)
    .map(parseKlipyGif)
    .filter((x): x is ProviderGif => !!x);
  return { items, next: data.has_next === true ? page + 1 : null };
}

export const klipyProvider: GifProvider = {
  id: 'klipy',
  mediaHost: klipyHost,
  async search(q, o) {
    const u = new URL(`${KLIPY_API}/${encodeURIComponent(o.apiKey)}/gifs/search`);
    u.search = new URLSearchParams({
      q,
      page: String(o.page + 1),
      per_page: String(o.perPage),
      customer_id: o.customerId,
      content_filter: KLIPY_FILTER[o.rating],
      ...(o.locale ? { locale: o.locale } : {}),
    }).toString();
    return parseKlipyPage(await getJson(u.toString(), 'KLIPY'), o.page);
  },
  async trending(o) {
    const u = new URL(`${KLIPY_API}/${encodeURIComponent(o.apiKey)}/gifs/trending`);
    u.search = new URLSearchParams({
      page: String(o.page + 1),
      per_page: String(o.perPage),
      customer_id: o.customerId,
      content_filter: KLIPY_FILTER[o.rating],
      ...(o.locale ? { locale: o.locale } : {}),
    }).toString();
    return parseKlipyPage(await getJson(u.toString(), 'KLIPY'), o.page);
  },
  async suggestions(q, o) {
    const path = q.trim() ? 'autocomplete' : 'search-suggestions';
    const u = new URL(`${KLIPY_API}/${encodeURIComponent(o.apiKey)}/${path}`);
    u.search = new URLSearchParams({
      ...(q.trim() ? { q: q.trim() } : {}),
      customer_id: o.customerId,
      ...(o.locale ? { locale: o.locale } : {}),
    }).toString();
    const body = obj(await getJson(u.toString(), 'KLIPY'));
    const list = Array.isArray(body.data) ? body.data : arr(obj(body.data).data);
    return list
      .map((x) => (typeof x === 'string' ? x : (str(obj(x).query) ?? str(obj(x).name))))
      .filter((x): x is string => !!x)
      .slice(0, 10);
  },
};

export const GIF_PROVIDER_IMPLS: Record<GifProviderId, GifProvider> = {
  giphy: giphyProvider,
  klipy: klipyProvider,
};

/** Anonymous, stable per-person id for providers (an HMAC, not the SampConnect id). */
export function anonymousCustomerId(secret: string, tenantId: string, userId: string): string {
  return createHmac('sha256', secret)
    .update(`gifs:${tenantId}:${userId}`)
    .digest('hex')
    .slice(0, 32);
}
