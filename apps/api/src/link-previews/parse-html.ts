/** Reads Open Graph / Twitter card / plain HTML tags for a link preview, without a DOM. */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k.startsWith('#x')) return safeChar(parseInt(k.slice(2), 16)) ?? m;
    if (k.startsWith('#')) return safeChar(parseInt(k.slice(1), 10)) ?? m;
    return ENTITIES[k] ?? m;
  });
}
const safeChar = (n: number) =>
  Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : null;

const clean = (s: string | undefined | null, max: number) => {
  if (!s) return null;
  const v = decodeEntities(s).replace(/\s+/g, ' ').trim();
  if (!v) return null;
  return v.length > max ? `${v.slice(0, max - 1).trimEnd()}…` : v;
};

/** Attributes of one tag: `<meta property="og:title" content="x">` → {property, content}. */
export function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g))
    out[m[1]!.toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  return out;
}

export interface ParsedPage {
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
}

export function parsePreviewHtml(html: string, pageUrl: string): ParsedPage {
  const head = html.slice(0, 300_000);
  const meta = new Map<string, string>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property ?? a.name ?? a.itemprop ?? '').toLowerCase();
    if (key && a.content !== undefined && !meta.has(key)) meta.set(key, a.content);
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  const imageRaw =
    meta.get('og:image:secure_url') ??
    meta.get('og:image') ??
    meta.get('og:image:url') ??
    meta.get('twitter:image') ??
    meta.get('twitter:image:src') ??
    null;
  let image: string | null = null;
  if (imageRaw) {
    try {
      const u = new URL(decodeEntities(imageRaw.trim()), pageUrl);
      if (u.protocol === 'https:' || u.protocol === 'http:') image = u.toString();
    } catch {
      image = null;
    }
  }
  return {
    title: clean(meta.get('og:title') ?? meta.get('twitter:title') ?? titleTag, 200),
    description: clean(
      meta.get('og:description') ?? meta.get('twitter:description') ?? meta.get('description'),
      300,
    ),
    image,
    siteName: clean(meta.get('og:site_name') ?? meta.get('application-name'), 80),
  };
}
