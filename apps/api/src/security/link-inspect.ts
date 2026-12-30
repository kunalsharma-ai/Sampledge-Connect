import { domainToUnicode } from 'node:url';
import { isIP } from 'node:net';
import { extensionOf, type SecurityFindingCode } from '@sampledge/contracts';
import {
  UnsafeUrlError,
  assertFetchableUrl,
  getOnce,
  isPrivateAddress,
  type OneResponse,
} from '../link-previews/safe-fetch.js';
import { PROGRAM_EXT, SHORTCUT_EXT, realType } from './file-type.js';

/**
 * Checks one link (docs/security.md → Links): the address itself, then where it really goes.
 * The server opens it, never the person's browser: no scripts run, private addresses are
 * refused at every step, and at most half a megabyte is read.
 */
export interface LinkInspection {
  findings: SecurityFindingCode[];
  /** Every address on the way, the last one is where it ends. */
  hops: string[];
}
export type LinkOpener = (u: URL) => Promise<OneResponse>;

const MAX_HOPS = 6;
export const openLink: LinkOpener = (u) => getOnce(u, 512 * 1024, 4000, 'text/html,*/*;q=0.5');

/** Names people trust, and the websites that may use them. */
const BRANDS: Record<string, string[]> = {
  google: [
    'google.com',
    'googleapis.com',
    'goo.gl',
    'youtube.com',
    'withgoogle.com',
    'google.dev',
    'blog.google',
    'gmail.com',
  ],
  gmail: ['google.com', 'gmail.com'],
  microsoft: [
    'microsoft.com',
    'live.com',
    'office.com',
    'microsoftonline.com',
    'outlook.com',
    'sharepoint.com',
    'azure.com',
    'windows.net',
    'msn.com',
    'skype.com',
    'office365.com',
    'visualstudio.com',
    'cloud.microsoft',
  ],
  office365: ['office.com', 'office365.com', 'microsoft.com', 'microsoftonline.com'],
  outlook: ['outlook.com', 'live.com', 'office.com', 'microsoft.com', 'office365.com'],
  onedrive: ['live.com', 'onedrive.com', 'microsoft.com', 'sharepoint.com'],
  sharepoint: ['sharepoint.com', 'microsoft.com'],
  icloud: ['icloud.com', 'apple.com'],
  appleid: ['apple.com', 'icloud.com'],
  paypal: ['paypal.com', 'paypal.me', 'paypalobjects.com'],
  amazon: [
    'amazon.com',
    'amazonaws.com',
    'amazon.in',
    'amzn.to',
    'aboutamazon.com',
    'media-amazon.com',
  ],
  facebook: ['facebook.com', 'fb.com', 'fb.me', 'meta.com', 'messenger.com'],
  instagram: ['instagram.com'],
  whatsapp: ['whatsapp.com', 'wa.me', 'whatsapp.net'],
  linkedin: ['linkedin.com', 'lnkd.in', 'licdn.com'],
  netflix: ['netflix.com', 'nflximg.com'],
  dropbox: ['dropbox.com', 'dropboxusercontent.com'],
  docusign: ['docusign.com', 'docusign.net'],
  coinbase: ['coinbase.com'],
  binance: ['binance.com'],
  metamask: ['metamask.io'],
  telegram: ['telegram.org', 't.me', 'telegram.me'],
  hdfcbank: ['hdfcbank.com', 'hdfcbank.bank.in'],
  icicibank: ['icicibank.com', 'icici.bank.in'],
  axisbank: ['axisbank.com', 'axis.bank.in'],
  onlinesbi: ['onlinesbi.sbi', 'onlinesbi.com', 'sbi.co.in', 'sbi.bank.in'],
  phonepe: ['phonepe.com'],
  incometax: ['incometax.gov.in'],
  sampconnect: ['sampledge.com'],
  sampledge: ['sampledge.com'],
};

const LOGIN_WORDS =
  /(^|[.\-_/])(log-?in|sign-?in|secure|security|verify|verification|account|update|confirm|support|wallet|bank|password|unlock|suspended|billing|invoice|webmail|recover|kyc)([.\-_/]|$)/;
const SHORTENERS = new Set(
  'bit.ly tinyurl.com t.co is.gd v.gd ow.ly buff.ly cutt.ly rebrand.ly shorturl.at tiny.cc rb.gy t.ly s.id bl.ink soo.gd adf.ly lnkd.in goo.gl shorte.st short.io qr.ae urlz.fr clck.ru dub.sh surl.li tr.im x.gd'.split(
    ' ',
  ),
);
const RISKY_TLD =
  /\.(zip|mov|tk|ml|ga|cf|gq|top|xyz|click|link|rest|cam|icu|buzz|monster|quest|sbs|cfd|bond|lol)$/;
/** Free hosting: each name in front of these belongs to somebody else. */
const SHARED_HOSTS =
  /(^|\.)(github\.io|gitlab\.io|vercel\.app|netlify\.app|pages\.dev|workers\.dev|web\.app|firebaseapp\.com|herokuapp\.com|blogspot\.com|wordpress\.com|weebly\.com|wixsite\.com|glitch\.me|repl\.co|onrender\.com|r2\.dev|azurewebsites\.net|cloudfront\.net|s3\.amazonaws\.com|ngrok(-free)?\.(io|app)|trycloudflare\.com)$/;

/** "login.shop.example.co.in" → "example.co.in": who owns the address. */
export function ownerDomain(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (isIP(h.replace(/^\[|\]$/g, ''))) return h;
  const shared = SHARED_HOSTS.exec(h);
  const p = h.split('.');
  if (shared) return p.slice(-(shared[2]!.split('.').length + 1)).join('.');
  const second = /^(co|com|net|org|gov|ac|edu|gob|or|ne|go|nic|res|gen|firm|ind|bank|mil)$/;
  return p
    .slice(p.length > 2 && p.at(-1)!.length === 2 && second.test(p.at(-2)!) ? -3 : -2)
    .join('.');
}

const LOOKS: [RegExp, string][] = [
  [/rn/g, 'm'],
  [/vv/g, 'w'],
  [/0/g, 'o'],
  [/[1|!ı]/g, 'l'],
  [/3/g, 'e'],
  [/5|\$/g, 's'],
  [/4|@/g, 'a'],
  [/[аàáâãäåạ]/g, 'a'],
  [/[еèéêëẹ]/g, 'e'],
  [/[оòóôõöọ]/g, 'o'],
  [/[іìíîïị]/g, 'i'],
  [/[рṗ]/g, 'p'],
  [/[сçć]/g, 'c'],
  [/[ѕśš]/g, 's'],
  [/[уýÿ]/g, 'y'],
  [/[хẋ]/g, 'x'],
  [/[ԁḍ]/g, 'd'],
  [/[ցǵġ]/g, 'g'],
  [/[ոṇñń]/g, 'n'],
  [/[ӏḷĺ]/g, 'l'],
];
/** Written the way the eye reads it: "paypa1" and "pаypal" both become "paypal". */
const asSeen = (s: string) => LOOKS.reduce((x, [re, to]) => x.replace(re, to), s.toLowerCase());
const single = (s: string) => s.replace(/(.)\1+/g, '$1');

function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [ra, rb] = [a.slice(i), b.slice(i)];
  return (
    ra.slice(1) === rb.slice(1) ||
    ra === rb.slice(1) ||
    ra.slice(1) === rb ||
    (ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2))
  );
}

const official = (host: string, brand: string) =>
  BRANDS[brand]!.some((d) => host === d || host.endsWith(`.${d}`));

/** Which well-known name an address imitates, if any. */
export function imitates(host: string): string | null {
  const shown = domainToUnicode(host) || host;
  const owner = ownerDomain(shown);
  const label = owner.split('.')[0]!;
  for (const brand of Object.keys(BRANDS)) {
    if (official(host, brand)) continue;
    // The name itself with another ending: usually the company's own country website.
    if (label === brand) continue;
    const seen = asSeen(label);
    if (seen === brand && label !== brand) return brand;
    if (brand.length >= 6 && single(seen) === single(brand)) return brand;
    if (brand.length >= 7 && oneTypo(seen, brand)) return brand;
    const parts = asSeen(shown).split(/[.\-_]/);
    const named = parts.includes(brand);
    // "paypal.com.example.ru", "microsoft-login-verify.top"
    if (named && BRANDS[brand]!.some((d) => `.${shown}`.includes(`.${d}.`))) return brand;
    if (named && LOGIN_WORDS.test(shown)) return brand;
  }
  return null;
}

/** What the address alone says, without opening it. */
export function readAddress(raw: string): SecurityFindingCode[] {
  const out: SecurityFindingCode[] = [];
  if (/^\s*(javascript|vbscript|data|file|ms-[a-z-]+|search-ms):/i.test(raw))
    return ['script_link'];
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return ['unreachable'];
  }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  // "https://paypal.com@evil.example": a website's name where a user name belongs.
  if (u.username.includes('.') || /%2e/i.test(u.username)) out.push('hidden_address');
  if (isIP(host)) {
    if (!isPrivateAddress(host)) out.push('raw_ip');
    return out;
  }
  if (imitates(host)) out.push('lookalike');
  if (SHORTENERS.has(host.replace(/^www\./, ''))) out.push('shortened');
  const file = u.pathname.split('/').pop() ?? '';
  const ext = extensionOf(file);
  if (
    (PROGRAM_EXT.has(ext) &&
      !/^(js|mjs|com|app|application|class|command|run|sh|reg|sys)$/.test(ext)) ||
    SHORTCUT_EXT.has(ext)
  )
    out.push('download');
  const words = `${host}${u.pathname}`.toLowerCase();
  if (
    (RISKY_TLD.test(host) || host.split('.').length > 5 || host.split('-').length > 4) &&
    LOGIN_WORDS.test(words)
  )
    out.push('risky_words');
  return out;
}

/** An address that is only reachable inside an office or a home: not opened, not reported. */
export function isInternal(raw: string): boolean {
  try {
    const h = new URL(raw).hostname.replace(/^\[|\]$/g, '');
    if (isIP(h)) return isPrivateAddress(h);
    return (
      !h.includes('.') || /\.(local|localhost|internal|lan|intranet|corp|home\.arpa)$/i.test(h)
    );
  } catch {
    return false;
  }
}

/** Addresses carried inside another one ("…?url=https%3A%2F%2F…"). */
export function carriedAddresses(raw: string): string[] {
  try {
    const out: string[] = [];
    for (const v of new URL(raw).searchParams.values()) {
      let s = v;
      for (let i = 0; i < 2 && /%[0-9a-f]{2}/i.test(s); i++) s = decodeURIComponent(s);
      if (/^[A-Za-z0-9+/_-]{16,}={0,2}$/.test(s)) {
        const d = Buffer.from(s, 'base64').toString('utf8');
        if (/^https?:\/\/[\w.-]+/i.test(d)) s = d;
      }
      if (/^(https?|javascript|data):/i.test(s)) out.push(s);
    }
    return out.slice(0, 5);
  } catch {
    return [];
  }
}

const attr = (tag: string, name: string) =>
  new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
    .exec(tag)
    ?.slice(2)
    .find((x) => x !== undefined)
    ?.replace(/&amp;/g, '&') ?? null;

/** What a page says about itself: is it a sign-in page, and for whom? */
export function readPage(html: string, at: URL): SecurityFindingCode[] {
  if (!/<input\b[^>]*type\s*=\s*["']?password/i.test(html)) return [];
  const out: SecurityFindingCode[] = [];
  // An address made to look like a well-known one that asks for a password.
  if (imitates(at.hostname)) out.push('fake_login');
  if (at.protocol === 'http:') out.push('insecure_login');
  const names = [
    /<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(html)?.[1],
    ...(html.match(/<meta\b[^>]*(og:title|og:site_name|application-name)[^>]*>/gi) ?? []).map((m) =>
      attr(m, 'content'),
    ),
  ]
    .filter(Boolean)
    .map((s) => asSeen(s!.trim()));
  const signIn = /log\s?in|sign\s?in|verify|account|password|secure/;
  for (const brand of Object.keys(BRANDS)) {
    if (official(at.hostname, brand) || ownerDomain(at.hostname).split('.')[0] === brand) continue;
    const word = new RegExp(`(^|[^a-z0-9])${brand}([^a-z0-9]|$)`);
    // "PayPal" or "Log in to PayPal" as the title of someone else's sign-in page.
    if (names.some((n) => word.test(n) && (n.length <= brand.length + 4 || signIn.test(n)))) {
      out.push('fake_login');
      break;
    }
  }
  for (const f of html.match(/<form\b[^>]*>[\s\S]*?<\/form>/gi) ?? []) {
    if (!/type\s*=\s*["']?password/i.test(f)) continue;
    const to = attr(f.slice(0, f.indexOf('>') + 1), 'action');
    try {
      if (to && ownerDomain(new URL(to, at).hostname) !== ownerDomain(at.hostname))
        out.push('login_elsewhere');
    } catch {
      /* not an address */
    }
  }
  return out;
}

/** Follows a link to its end. Without `open` only the address is read. */
export async function inspectLink(
  raw: string,
  open: LinkOpener | null,
  depth = 0,
): Promise<LinkInspection> {
  const found = new Set(readAddress(raw));
  const hops = [raw];
  const done = () => ({ findings: [...found], hops });
  if (found.has('script_link')) return done();
  if (depth === 0)
    for (const inner of carriedAddresses(raw))
      for (const f of readAddress(inner))
        if (f !== 'unreachable' && f !== 'shortened') found.add(f);
  if (!open || isInternal(raw)) return done();
  let at = raw;
  for (let i = 0; i <= MAX_HOPS; i++) {
    let u: URL;
    try {
      u = assertFetchableUrl(at);
    } catch {
      // The first address may use another port or a password; a later one leads somewhere private.
      if (i > 0 && isInternal(at)) found.add('private_redirect');
      else found.add('unreachable');
      return done();
    }
    let r: OneResponse;
    try {
      r = await open(u);
    } catch (e) {
      if (e instanceof UnsafeUrlError) found.add('private_redirect');
      else found.add('unreachable');
      return done();
    }
    let next: string | null = null;
    const type = r.contentType.split(';')[0]!.trim();
    if (r.status >= 300 && r.status < 400 && r.location) next = r.location;
    else if (/html/.test(type) || !type) {
      const html = r.body.toString('utf8');
      for (const f of readPage(html, u)) found.add(f);
      const meta = /<meta\b[^>]*http-equiv\s*=\s*["']?refresh[^>]*>/i.exec(html)?.[0];
      next = (meta && /url\s*=\s*([^"'>\s]+)/i.exec(attr(meta, 'content') ?? '')?.[1]) || null;
    } else {
      const name =
        /filename\*?\s*=\s*(?:utf-8'')?"?([^";]+)/i.exec(r.disposition)?.[1] ??
        u.pathname.split('/').pop()!;
      if (
        realType(r.body).family === 'program' ||
        /x-msdownload|x-msi|x-ms-installer|android\.package-archive|x-apple-diskimage|x-dosexec/.test(
          type,
        ) ||
        (/attachment/i.test(r.disposition) && PROGRAM_EXT.has(extensionOf(name)))
      )
        found.add('download');
    }
    if (!next) return done();
    try {
      at = new URL(next, u).toString();
    } catch {
      return done();
    }
    // In circles: what it shows people can't be known.
    if (hops.includes(at)) {
      found.add('unreachable');
      return done();
    }
    hops.push(at);
    for (const f of readAddress(at)) if (f !== 'shortened') found.add(f);
  }
  found.add('many_redirects');
  return done();
}
