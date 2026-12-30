import { lookup as dnsLookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';

/**
 * Fetching pages people paste into chat, safely (no server-side request forgery): only http(s)
 * on ports 80/443, every address a name resolves to must be public (checked again at connect
 * time, so DNS rebinding can't swap in a private address), redirects are followed by hand and
 * checked the same way, and bodies are size- and time-limited.
 */

/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number, number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (v === 6) {
    const s = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return (
      s === '::' ||
      s === '::1' ||
      s.startsWith('fc') ||
      s.startsWith('fd') ||
      s.startsWith('fe8') ||
      s.startsWith('fe9') ||
      s.startsWith('fea') ||
      s.startsWith('feb') ||
      s.startsWith('ff') ||
      s.startsWith('64:ff9b:') ||
      s.startsWith('2001:db8')
    );
  }
  return true;
}

export class UnsafeUrlError extends Error {}

/** A DNS lookup that refuses names pointing at private addresses. */
export const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4);
    const list = addresses as unknown as { address: string; family: number }[];
    if (!list.length || list.some((a) => isPrivateAddress(a.address)))
      return callback(new UnsafeUrlError('That address is not public'), '', 4);
    if ((options as { all?: boolean }).all)
      return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
};

/** Checks a URL before any request: scheme, port, no credentials, no literal private IP. */
export function assertFetchableUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new UnsafeUrlError('Not a link');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new UnsafeUrlError('Not http(s)');
  if (u.username || u.password) throw new UnsafeUrlError('Links with passwords are not fetched');
  if (u.port && u.port !== '80' && u.port !== '443') throw new UnsafeUrlError('Unusual port');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && isPrivateAddress(host)) throw new UnsafeUrlError('That address is not public');
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host))
    throw new UnsafeUrlError('That address is not public');
  return u;
}

export interface FetchResult {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
}

export interface OneResponse {
  status: number;
  location: string | null;
  contentType: string;
  /** Content-Disposition: a file name when the address downloads something. */
  disposition: string;
  body: Buffer;
}

/** One GET, no redirects followed. Stops reading after `maxBytes`. */
export function getOnce(u: URL, maxBytes: number, timeoutMs: number, accept: string) {
  return new Promise<OneResponse>((resolve, reject) => {
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(
      u,
      {
        method: 'GET',
        lookup: safeLookup,
        timeout: timeoutMs,
        headers: {
          // Many sites only serve Open Graph tags to link-preview bots.
          'user-agent':
            'Mozilla/5.0 (compatible; SampConnectLinkPreview/1.0; +https://sampledge.com)',
          accept,
          'accept-language': 'en',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers['content-type'] ?? '').toLowerCase();
        const disposition = String(res.headers['content-disposition'] ?? '');
        if (status >= 300 && status < 400) {
          res.destroy();
          return resolve({
            disposition,
            status,
            location: res.headers.location ?? null,
            contentType,
            body: Buffer.alloc(0),
          });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) {
            chunks.push(c.subarray(0, Math.max(0, maxBytes - (size - c.length))));
            res.destroy();
            return resolve({
              status,
              location: null,
              contentType,
              disposition,
              body: Buffer.concat(chunks),
            });
          }
          chunks.push(c);
        });
        res.on('end', () =>
          resolve({
            status,
            location: null,
            contentType,
            disposition,
            body: Buffer.concat(chunks),
          }),
        );
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
    req.end();
  });
}

/**
 * GET with up to `maxRedirects` redirects, each one checked like the first URL. With `allow` only
 * https and the hosts it says yes to are opened, on the way there too.
 */
export async function safeFetch(
  raw: string,
  opts: { maxBytes: number; timeoutMs?: number; maxRedirects?: number; accept?: string; allow?: (host: string) => boolean }, // prettier-ignore
): Promise<FetchResult> {
  const check = (link: string) => {
    const to = assertFetchableUrl(link);
    if (opts.allow && (to.protocol !== 'https:' || !opts.allow(to.hostname)))
      throw new UnsafeUrlError(`${to.hostname} is not an approved address`);
    return to;
  };
  let u = check(raw);
  for (let i = 0; i <= (opts.maxRedirects ?? 3); i++) {
    const r = await getOnce(u, opts.maxBytes, opts.timeoutMs ?? 5000, opts.accept ?? '*/*');
    if (r.status >= 300 && r.status < 400) {
      if (!r.location) throw new Error('Redirect without a location');
      u = check(new URL(r.location, u).toString());
      continue;
    }
    return { url: u.toString(), status: r.status, contentType: r.contentType, body: r.body };
  }
  throw new Error('Too many redirects');
}
