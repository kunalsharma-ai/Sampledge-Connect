import { NextResponse, type NextRequest } from 'next/server';
import type { ApiError, SiteLive } from '@sampledge/contracts';
import { csp, launchCsp } from './csp';

/**
 * Who may show SampConnect inside their page (docs/sampforce-partner.md → Inside SampForce).
 * Nobody, except the partner addresses the SampConnect Console listed (SampForce's own address).
 * The list comes from the API (`/v1/public/embed-origins`) and is kept a minute; when the API
 * can't be asked, the answer is 'none', so a failure never opens the app to framing. The console
 * and the sign-in hand-offs are never framed.
 */
const INTERNAL_API = (process.env.INTERNAL_API_URL ?? 'http://samp-connect/api').replace(
  /\/+$/,
  '',
);
const ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/;
const TTL_MS = 60_000;
/** A page that would be refused asks again after this long, so a newly saved address works at once. */
const RECHECK_MS = 3_000;
let cache: { at: number; value: string; failed?: boolean } = { at: 0, value: "'none'" };
let pending: Promise<string> | null = null;

async function load(): Promise<string> {
  try {
    const res = await fetch(`${INTERNAL_API}/v1/public/embed-origins`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) throw new Error(String(res.status));
    const { origins } = (await res.json()) as { origins?: unknown };
    const ok = (Array.isArray(origins) ? origins : []).filter(
      (o): o is string => typeof o === 'string' && ORIGIN.test(o),
    );
    cache = { at: Date.now(), value: ok.length ? `'self' ${ok.join(' ')}` : "'none'" };
  } catch {
    // Keep the last good answer for another minute; with none yet, stay closed.
    cache = { at: Date.now(), value: cache.value, failed: true };
  }
  return cache.value;
}

async function ancestors(maxAge = TTL_MS): Promise<string> {
  if (Date.now() - cache.at < maxAge) return cache.value;
  pending ??= load().finally(() => (pending = null));
  return pending;
}

/**
 * The public website's own settings (docs/public-site.md → Settings): old addresses that lead to new
 * ones, and whether Google may count visitors. Kept a minute, with the last good answer.
 */
interface SiteRules {
  redirects: Map<string, string>;
  measured: boolean;
}
let site: { at: number; value: SiteRules } = {
  at: 0,
  value: { redirects: new Map(), measured: false },
};
let asking: Promise<SiteRules> | null = null;
async function loadSite(): Promise<SiteRules> {
  let value = site.value;
  try {
    const res = await fetch(`${INTERNAL_API}/v1/site`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) {
      const { settings } = (await res.json()) as SiteLive;
      value = {
        redirects: new Map(settings.seo.redirects.map((r) => [r.from, r.to])),
        measured: !!(settings.seo.ga4 || settings.seo.gtm),
      };
    }
  } catch {
    // Keep the last good answer.
  }
  site = { at: Date.now(), value };
  return value;
}
async function siteRules(): Promise<SiteRules> {
  if (Date.now() - site.at < TTL_MS) return site.value;
  asking ??= loadSite().finally(() => (asking = null));
  // With an answer in hand nobody waits for the next one.
  return site.at ? site.value : asking;
}
/**
 * SampConnect switched off in the Master Console (docs/master-console.md → Switches): no page opens
 * except SampConnect's own Console and what it needs. Asked again after a few seconds; when the API
 * doesn't answer at all, pages open as always.
 */
const CLOSED_MS = 3_000;
const WHILE_CLOSED =
  /^\/(console|preview|forgot-password|reset-password|_next)(\/|$)|\.[a-z0-9]{2,11}$/i;
let off: { at: number; message: string | null } = { at: 0, message: null };
let looking: Promise<string | null> | null = null;
async function loadClosed(): Promise<string | null> {
  let message: string | null = null;
  try {
    const res = await fetch(`${INTERNAL_API}/v1/system/status`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    if (res.status === 503) {
      const { error } = (await res.json()) as { error?: ApiError };
      const { closed } = (error?.details ?? {}) as { closed?: unknown };
      if (closed === 'application') message = error!.message;
    }
  } catch {
    // Not switched off, only out of reach.
  }
  off = { at: Date.now(), message };
  return message;
}
async function closedMessage(): Promise<string | null> {
  if (Date.now() - off.at < CLOSED_MS) return off.message;
  looking ??= loadClosed().finally(() => (looking = null));
  return looking;
}
const escaped = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Looks again by itself, so nobody has to reload once it is on again. */
const closedPage = (message: string) =>
  new NextResponse(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="refresh" content="60"><title>SampConnect</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:30rem;margin:0 auto;padding:20vh 1.25rem 2rem;text-align:center}h1{font-size:1.25rem}p{white-space:pre-line;overflow-wrap:anywhere}</style>
<main><h1>SampConnect</h1><p role="alert">${escaped(message)}</p></main></html>`,
    {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; frame-ancestors ${cache.value}`,
        'Cache-Control': 'no-store',
        'Retry-After': '60',
      },
    },
  );

/** Addresses of the app itself. Everything else is the public website. */
const IN_APP = /^\/(app|console|oidc|w|join|g|p|b|c|n|e|share|embed|preview|play)(\/|$)/;
/** Only what Google Analytics and Tag Manager need, and only once the Console has an id for them. */
const measuredCsp = (policy: string) =>
  policy
    .replace("script-src 'self'", "script-src 'self' https://www.googletagmanager.com")
    .replace("img-src 'self'", "img-src 'self' https://www.googletagmanager.com https://*.google-analytics.com") // prettier-ignore
    .replace("connect-src 'self'", "connect-src 'self' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com"); // prettier-ignore

const NEVER_FRAMED =
  /^\/(console|oidc|login|forgot-password|reset-password|activate|register|signup|w\/[^/]+\/connect)(\/|$)/;

/** Website chat (docs/website-chat.md): each chat may be shown by the websites its business named. */
const WEBCHAT = /^\/w\/([A-Za-z0-9_-]{10,80})\/?$/;
/** Enquiry forms and links pages (docs/business-integrations.md): the same, page by page. */
const PAGES = /^\/(form|links)\/([A-Za-z0-9_-]{3,80})\/?$/;
const CHAT_ORIGIN = /^https?:\/\/(\*\.)?[A-Za-z0-9.-]+(:\d+)?$/;
const chats = new Map<string, { at: number; value: string }>();
async function chatAncestors(path: string): Promise<string> {
  const hit = chats.get(path);
  if (hit && Date.now() - hit.at < 15_000) return hit.value;
  let value = "'none'";
  try {
    const res = await fetch(`${INTERNAL_API}/v1/${path}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) {
      const { origins } = (await res.json()) as { origins?: unknown };
      const ok = (Array.isArray(origins) ? origins : []).filter(
        (o): o is string => typeof o === 'string' && CHAT_ORIGIN.test(o),
      );
      value = `'self' ${ok.join(' ')}`.trim();
    } else if (res.status !== 404 && hit) value = hit.value;
  } catch {
    // Keep the last good answer; with none yet, stay closed.
    value = hit?.value ?? value;
  }
  if (chats.size > 500) chats.clear();
  chats.set(path, { at: Date.now(), value });
  return value;
}

/** The address of the page that is loading this one in a frame, when the browser tells it. */
function framedBy(request: NextRequest): string | null {
  if (!/^i?frame$/.test(request.headers.get('sec-fetch-dest') ?? '')) return null;
  try {
    const { origin, host } = new URL(request.headers.get('referer') ?? '');
    const own = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
    return ORIGIN.test(origin) && host !== own ? origin : null;
  } catch {
    return null;
  }
}

/**
 * What a page that isn't allowed yet sees instead of the browser's "blocked" picture: which address
 * to add and where. Plain text only: nothing of SampConnect loads, so there is nothing to click on.
 */
function notAllowed(origin: string): NextResponse {
  const help = cache.failed
    ? '<p>SampConnect could not read its list of allowed addresses, so it stays closed. Its web server cannot reach its API: check that both are running, then try again.</p>'
    : `<p>A SampConnect Console admin has to allow this address:</p>
<code>${origin}</code>
<p>In the SampConnect Console open <b>Connected apps</b>, find this app, open <b>More</b>, add the address above under <b>Where it shows SampConnect</b> and press <b>Save addresses</b>. The app must be connected there. Then try again.</p>`;
  return new NextResponse(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>SampConnect is not allowed here yet</title>
<style>:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;max-width:30rem;margin:0 auto;padding:2rem 1.25rem}h1{font-size:1.15rem}code{display:block;padding:.6rem .75rem;border:1px solid;border-radius:.5rem;user-select:all;overflow-wrap:anywhere}</style>
<h1>SampConnect is not allowed to open here yet</h1>
${help}
</html>`,
    {
      status: 403,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; frame-ancestors ${origin}`,
        'Cache-Control': 'no-store',
      },
    },
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!WHILE_CLOSED.test(pathname)) {
    const message = await closedMessage();
    if (message) return closedPage(message);
  }
  const chat = WEBCHAT.exec(pathname);
  const page = PAGES.exec(pathname);
  const framed = chat
    ? `webchat/${chat[1]}/frame`
    : page
      ? `business-pages/frame/${page[1]}/${page[2]}`
      : null;
  if (framed) {
    const res = NextResponse.next();
    res.headers.set(
      'Content-Security-Policy',
      csp.replace("frame-ancestors 'none'", `frame-ancestors ${await chatAncestors(framed)}`),
    );
    res.headers.set('Cache-Control', 'private, no-cache');
    return res;
  }
  const rules = IN_APP.test(pathname) ? null : await siteRules();
  const moved = rules?.redirects.get(pathname.replace(/(.)\/+$/, '$1'));
  if (moved) {
    // Relative on purpose: behind the gateway this server does not know its public address.
    const q = moved.includes('?') ? '' : request.nextUrl.search;
    return new NextResponse(null, { status: 301, headers: { Location: moved + q } });
  }
  const never = NEVER_FRAMED.test(request.nextUrl.pathname);
  let value = never ? "'none'" : await ancestors();
  const parent = never ? null : framedBy(request);
  if (parent && !value.split(' ').includes(parent)) {
    value = await ancestors(RECHECK_MS);
    if (!value.split(' ').includes(parent)) return notAllowed(parent);
  }
  const res = NextResponse.next();
  // This header replaces next.config's, so it carries the whole policy.
  const plain = request.nextUrl.pathname === '/oidc/launch' ? launchCsp : csp;
  const base = rules?.measured ? measuredCsp(plain) : plain;
  res.headers.set(
    'Content-Security-Policy',
    base.replace("frame-ancestors 'none'", `frame-ancestors ${value}`),
  );
  // Who may frame a page changes with the list, so a cache in front must never keep its headers.
  if (/\btext\/html\b/.test(request.headers.get('accept') ?? ''))
    res.headers.set('Cache-Control', 'private, no-cache');
  return res;
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image).*)'],
};
