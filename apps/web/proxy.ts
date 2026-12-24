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
const TTL_MS = 60_000;
let cache: { at: number; value: string } = { at: 0, value: "'none'" };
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
      (o): o is string => typeof o === 'string' && /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(o),
    );
    cache = { at: Date.now(), value: ok.length ? `'self' ${ok.join(' ')}` : "'none'" };
  } catch {
    // Keep the last good answer for another minute; with none yet, stay closed.
    cache = { at: Date.now(), value: cache.value };
  }
  return cache.value;
}

async function ancestors(): Promise<string> {
  if (Date.now() - cache.at < TTL_MS) return cache.value;
  pending ??= load().finally(() => (pending = null));
  return pending;
}

const NEVER_FRAMED =
  /^\/(console|oidc|login|forgot-password|reset-password|activate|register|signup)(\/|$)/;

export async function proxy(request: NextRequest) {
  const value = NEVER_FRAMED.test(request.nextUrl.pathname) ? "'none'" : await ancestors();
  const res = NextResponse.next();
  // This header replaces next.config's, so it carries the whole policy.
  const base = request.nextUrl.pathname === '/oidc/launch' ? launchCsp : csp;
  res.headers.set(
    'Content-Security-Policy',
    base.replace("frame-ancestors 'none'", `frame-ancestors ${value}`),
  );
  return res;
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image).*)'],
};
