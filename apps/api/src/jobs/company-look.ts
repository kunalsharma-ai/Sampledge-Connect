import { attrs, decodeEntities, parsePreviewHtml } from '../link-previews/parse-html.js';
import { safeFetch, type FetchResult } from '../link-previews/safe-fetch.js';
import { JOB_LOGO_MAX_BYTES } from '@sampledge/contracts';
import { sniffImage } from '../directory/rich-profile.controller.js';

/**
 * Looks on a company's own website for its name, a few words and its logo (docs/jobs.md → Companies).
 * Only that website is opened, over https and never a private address (link-previews/safe-fetch.ts), and
 * only a real PNG, JPG or WebP is taken. Nothing found is an answer too: then the first letters stand there.
 */

export type Fetcher = (url: string, o: Parameters<typeof safeFetch>[1]) => Promise<FetchResult>;
export interface SiteLook {
  name: string | null;
  about: string | null;
  logo: { bytes: Buffer; mimeType: string } | null;
}

/** Width and height, read from the first bytes. */
export function pictureSize(b: Buffer): { w: number; h: number } | null {
  const kind = sniffImage(b);
  try {
    if (kind === 'image/png') return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (kind === 'image/webp') {
      const c = b.subarray(12, 16).toString('ascii');
      if (c === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (c === 'VP8L') {
        const n = b.readUInt32LE(21);
        return { w: 1 + (n & 0x3fff), h: 1 + ((n >>> 14) & 0x3fff) };
      }
      return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    }
    if (kind === 'image/jpeg')
      for (let i = 2; i < b.length - 9;) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1]!;
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m))
          return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
        i += 2 + b.readUInt16BE(i + 2);
      }
  } catch {
    // Cut off or broken.
  }
  return null;
}
/** Can stand as a logo: not a dot, not a banner, not a wall of pixels. */
export function goodLogo(b: Buffer): string | null {
  const type = sniffImage(b);
  const s = type && pictureSize(b);
  if (!s || b.length > JOB_LOGO_MAX_BYTES) return null;
  const small = Math.min(s.w, s.h);
  return small >= 16 && Math.max(s.w, s.h) <= 6000 && Math.max(s.w, s.h) / small <= 8 ? type : null;
}

/** Addresses on the page that may be the logo, the likeliest first. */
export function logoLinks(html: string, pageUrl: string): string[] {
  const page = html.slice(0, 600_000);
  const found: { url: string; n: number }[] = [];
  const add = (raw: string | undefined, n: number) => {
    if (!raw || raw.startsWith('data:')) return;
    try {
      found.push({ url: new URL(decodeEntities(raw.trim()), pageUrl).toString(), n });
    } catch {
      // Not an address.
    }
  };
  for (const m of page.matchAll(/"logo"\s*:\s*(?:"([^"]+)"|\{[^{}]*?"url"\s*:\s*"([^"]+)")/g))
    add((m[1] ?? m[2])!.replace(/\\\//g, '/'), 100);
  for (const m of page.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel ?? '').toLowerCase();
    const size = parseInt(a.sizes ?? '', 10) || 0;
    if (rel.includes('apple-touch-icon')) add(a.href, 80 + Math.min(size, 192) / 100);
    else if (/\bicon\b/.test(rel)) add(a.href, size >= 48 ? 50 + Math.min(size, 512) / 100 : 10);
  }
  for (const m of page.matchAll(/<img\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    if (/logo/i.test([a.src, a.class, a.id, a.alt].join(' '))) add(a.src ?? a['data-src'], 60);
  }
  add('/apple-touch-icon.png', 20);
  const seen = new Set<string>();
  return found
    .filter((x) => !/\.(svg|ico|gif)(\?|$)/i.test(x.url))
    .sort((a, b) => b.n - a.n)
    .map((x) => x.url)
    .filter((u) => !seen.has(u) && seen.add(u))
    .slice(0, 5);
}

export async function lookAtCompany(website: string, get: Fetcher = safeFetch): Promise<SiteLook> {
  const u = new URL(website);
  u.protocol = 'https:';
  const site = u.hostname.replace(/^www\./, '');
  const allow = (host: string) => host === site || host.endsWith(`.${site}`);
  const none: SiteLook = { name: null, about: null, logo: null };
  let page: FetchResult;
  try {
    page = await get(u.toString(), {
      maxBytes: 1_500_000,
      timeoutMs: 6000,
      accept: 'text/html,application/xhtml+xml',
      allow,
    });
  } catch {
    return none;
  }
  if (page.status !== 200 || !page.contentType.includes('html')) return none;
  const html = page.body.toString('utf8');
  const said = parsePreviewHtml(html, page.url);
  const out: SiteLook = {
    name:
      (said.siteName ?? said.title?.split(/\s+[|–—·:-]\s+/)[0] ?? '').trim().slice(0, 100) || null,
    about: said.description,
    logo: null,
  };
  for (const link of logoLinks(html, page.url)) {
    try {
      const r = await get(link, {
        maxBytes: JOB_LOGO_MAX_BYTES + 1,
        timeoutMs: 4000,
        accept: 'image/png,image/webp,image/jpeg',
        allow,
      });
      const mimeType = r.status === 200 ? goodLogo(r.body) : null;
      if (!mimeType) continue;
      out.logo = { bytes: r.body, mimeType };
      break;
    } catch {
      // The next one.
    }
  }
  return out;
}
