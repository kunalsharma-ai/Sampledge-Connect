import {
  REMOVED_LINKS,
  bareAddresses,
  splitLinks,
  type RemovedLink,
  type SecurityFindingCode,
} from '@sampledge/contracts';

/** Fields that hold one whole address. */
const ADDRESS = /(url|link|href|website|site|address|src)s?$/i;
/** Whole addresses that lead to code, not to a website. */
const SCHEME = /^[\s\u0000-\u001f]*(javascript|vbscript|data|file):/i;
const MAX_LINKS = 60;
const MAX_DEPTH = 12;
const amp = (s: string) => s.replace(/&amp;/g, '&');

export interface Found {
  url: string;
  /** Written without https: nothing opens it by a tap, so it is read, not visited. */
  bare: boolean;
}
export interface Carried {
  links: Found[];
  files: Buffer[];
  types: string[];
}

/** The one address a field holds, or null when it is writing. */
function wholeAddress(v: string, key: string): string | null {
  if (!ADDRESS.test(key)) return null;
  const t = v.trim();
  if (SCHEME.test(v)) return t;
  if (/^https?:\/\/\S+$/i.test(t)) return amp(t);
  // "example.com" in a website field is an address too.
  return /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(t) ? `https://${t}` : null;
}

export function linksIn(text: string): Found[] {
  const spans = splitLinks(text);
  return [
    ...spans.flatMap((s) => (s.href ? [{ url: new URL(amp(s.href)).href, bare: false }] : [])),
    ...spans.flatMap((s) =>
      s.href ? [] : bareAddresses(s.text).map((b) => ({ url: b.url, bare: true })),
    ),
  ];
}

/** Links and files in a request body. */
export function carried(body: unknown): Carried {
  const links = new Map<string, Found>();
  const files: Buffer[] = [];
  const types: string[] = [];
  const add = (f: Found) => {
    const had = links.get(f.url);
    if (had ? had.bare && !f.bare : links.size < MAX_LINKS) links.set(f.url, f);
  };
  const walk = (v: unknown, key: string, depth: number) => {
    if (depth > MAX_DEPTH) return;
    if (typeof v === 'string') {
      const file = /^data:([\w.+-]+\/[\w.+-]+)?[^,]{0,100};base64,/i.exec(v);
      if (file) {
        files.push(Buffer.from(v.slice(file[0].length), 'base64'));
        types.push(file[1] ?? 'application/octet-stream');
        return;
      }
      const whole = wholeAddress(v, key);
      if (whole) add({ url: whole, bare: false });
      else linksIn(v).forEach(add);
    } else if (Array.isArray(v)) for (const x of v) walk(x, key, depth + 1);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) walk(x, k, depth + 1);
  };
  walk(body, '', 0);
  return { links: [...links.values()], files, types };
}

export function signFor(codes: readonly SecurityFindingCode[]): string {
  const kind: RemovedLink = codes.some((c) => c === 'fake_login' || c === 'hidden_address')
    ? 'fake'
    : codes[0] === 'download'
      ? 'program'
      : 'listed';
  return REMOVED_LINKS[kind];
}

/**
 * The same text without its dangerous links: a sign stands where each one was, every other
 * character stays. `bad` maps an address to its sign.
 */
export function withoutLinks(text: string, bad: ReadonlyMap<string, string>): string {
  const sign = (url: string) => {
    try {
      return bad.get(new URL(amp(url)).href);
    } catch {
      return undefined;
    }
  };
  // Hidden behind words: the words stay, what they opened does not.
  let out = text.replace(
    /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi,
    (m: string, a?: string, b?: string, c?: string, words = '') => {
      const s = sign(a ?? b ?? c ?? '');
      return s ? `${withoutLinks(words, bad)} ${s}` : m;
    },
  );
  out = out.replace(
    /\[([^\]\n]{1,500})\]\(([^)\s]+)\)/g,
    (m: string, words: string, url: string) => {
      const s = sign(url);
      return s ? `${withoutLinks(words, bad)} ${s}` : m;
    },
  );
  return splitLinks(out)
    .map((p) => {
      if (p.href) return sign(p.href) ?? p.text;
      let t = p.text;
      for (const b of bareAddresses(t)) {
        const s = sign(b.url);
        if (s) t = t.replace(b.text, () => s);
      }
      return t;
    })
    .join('');
}

/**
 * Takes the dangerous links out of a request, in place. What it can't take out is answered: a
 * field that is nothing but the address (a website on a profile), or one inside a tag.
 */
export function isolate(body: unknown, bad: ReadonlyMap<string, string>): string[] {
  const left = new Set<string>();
  const fix = (v: unknown, key: string, depth: number): unknown => {
    if (depth > MAX_DEPTH) return v;
    if (typeof v === 'string') {
      if (/^data:/i.test(v) && !SCHEME.test(v)) return v;
      const whole = wholeAddress(v, key);
      if (whole) {
        if (bad.has(whole)) left.add(whole);
        return v;
      }
      const text = withoutLinks(v, bad);
      for (const l of linksIn(text)) if (bad.has(l.url)) left.add(l.url);
      return text;
    }
    if (Array.isArray(v)) v.forEach((x, i) => (v[i] = fix(x, key, depth + 1)));
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v))
        (v as Record<string, unknown>)[k] = fix(x, k, depth + 1);
    return v;
  };
  fix(body, '', 0);
  return [...left];
}
