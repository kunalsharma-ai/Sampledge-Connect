import { NextResponse, type NextRequest } from 'next/server';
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

const NEVER_FRAMED =
  /^\/(console|oidc|login|forgot-password|reset-password|activate|register|signup)(\/|$)/;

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

/**
 * An installation for the members of MADP's panels (docs/panel-network.md): only Connect itself is
 * there. Sign-in, sign-up, the console and the public pages lead to Connect, which explains that it
 * opens from the dashboard.
 */
const PANEL_NETWORK = process.env.PANEL_NETWORK === 'true';
const PANEL_PAGES =
  /^\/(app|launch|app-icon|build-version|manifest\.webmanifest)(\/|$)|\.[a-z0-9]{2,12}$/i;

export async function proxy(request: NextRequest) {
  if (PANEL_NETWORK && !PANEL_PAGES.test(request.nextUrl.pathname))
    return NextResponse.redirect(new URL('/app?connect=1', request.url));
  const never = NEVER_FRAMED.test(request.nextUrl.pathname);
  let value = never ? "'none'" : await ancestors();
  const parent = never ? null : framedBy(request);
  if (parent && !value.split(' ').includes(parent)) {
    value = await ancestors(RECHECK_MS);
    if (!value.split(' ').includes(parent)) return notAllowed(parent);
  }
  const res = NextResponse.next();
  // This header replaces next.config's, so it carries the whole policy.
  const base = request.nextUrl.pathname === '/oidc/launch' ? launchCsp : csp;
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
