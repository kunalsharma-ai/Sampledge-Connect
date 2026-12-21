import { createHmac, timingSafeEqual } from 'node:crypto';
import https from 'node:https';
import type { IncomingMessage } from 'node:http';
import { GIF_PROVIDERS, type GifProviderId } from '@sampledge/contracts';
import { safeLookup } from '../link-previews/safe-fetch.js';
import { GIF_PROVIDER_IMPLS } from './providers.js';

/**
 * Provider pictures are streamed through our server (docs/gifs.md → Privacy). The link is
 * `/v1/gifs/media/<sig>/<payload>` where the payload is `<provider>|<https url>` in base64url
 * and the signature an HMAC of it, so nobody can use the route to fetch anything else, and
 * only the provider's own media hosts are ever contacted. Nothing is kept in memory or
 * Redis: bytes flow straight to the viewer, who caches them (the link never changes).
 */

/** Largest picture we pass on (GIPHY originals can be bigger; we pick smaller renditions). */
export const GIF_MEDIA_MAX_BYTES = 20 * 1024 * 1024;

const TYPES = new Set(['image/gif', 'image/webp', 'image/jpeg', 'image/png', 'video/mp4']);

export class GifMediaSigner {
  constructor(private readonly secret: string) {}

  private sig(payload: string) {
    return createHmac('sha256', this.secret)
      .update(`gifmedia.${payload}`)
      .digest('base64url')
      .slice(0, 32);
  }

  path(provider: GifProviderId, url: string): string {
    const payload = Buffer.from(`${provider}|${url}`).toString('base64url');
    return `/v1/gifs/media/${this.sig(payload)}/${payload}`;
  }

  /** The provider and url inside a signed path, or null when it isn't one of ours. */
  open(sig: string, payload: string): { provider: GifProviderId; url: URL } | null {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(sig) || !/^[A-Za-z0-9_-]{8,3000}$/.test(payload))
      return null;
    const expected = Buffer.from(this.sig(payload));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const raw = Buffer.from(payload, 'base64url').toString('utf8');
    const bar = raw.indexOf('|');
    const provider = raw.slice(0, bar) as GifProviderId;
    if (!(GIF_PROVIDERS as readonly string[]).includes(provider)) return null;
    try {
      const url = new URL(raw.slice(bar + 1));
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
      if (!GIF_PROVIDER_IMPLS[provider].mediaHost(url.hostname.toLowerCase())) return null;
      return { provider, url };
    } catch {
      return null;
    }
  }

  /** Checks a path from a message: well formed and signed by us. */
  verifyPath(path: string | null | undefined): boolean {
    if (!path) return true;
    const m = /^\/v1\/gifs\/media\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)$/.exec(path);
    return !!m && !!this.open(m[1]!, m[2]!);
  }
}

export interface MediaStream {
  status: number;
  type: string;
  length: number | null;
  body: IncomingMessage;
}

/** Opens the provider picture (no redirects: provider media links are direct). */
export function openProviderMedia(url: URL): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        lookup: safeLookup,
        timeout: 8000,
        headers: {
          accept: 'image/gif,image/webp,image/*;q=0.8,video/mp4;q=0.5',
          'user-agent': 'SampConnect-GIFs/1.0',
        },
      },
      (res) => {
        const type = String(res.headers['content-type'] ?? '')
          .split(';')[0]!
          .trim()
          .toLowerCase();
        const length = Number(res.headers['content-length'] ?? NaN);
        if (
          (res.statusCode ?? 500) >= 300 ||
          !TYPES.has(type) ||
          (Number.isFinite(length) && length > GIF_MEDIA_MAX_BYTES)
        ) {
          res.resume();
          reject(new Error(`provider media ${res.statusCode} ${type}`));
          return;
        }
        resolve({ status: 200, type, length: Number.isFinite(length) ? length : null, body: res });
      },
    );
    req.on('timeout', () => req.destroy(new Error('provider media timed out')));
    req.on('error', reject);
  });
}
