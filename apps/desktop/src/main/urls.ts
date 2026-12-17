/**
 * Pure URL rules for the desktop shell (no Electron imports, so they are unit tested).
 *
 * - The window only ever shows the SampConnect server (one origin, docs/deploy.md) plus any
 *   extra origins an admin listed (for example the Jitsi host name). Everything else opens in
 *   the person's normal browser, and non-web schemes are refused.
 * - sampconnect:// links map onto app paths of that server.
 */

export const PROTOCOL = 'sampconnect';

/** App paths a sampconnect:// link may open (see apps/web/app). */
const DEEP_LINK_ROOTS = ['app', 'join', 'n', 'c', 'p', 'book', 'play'];

const PRIVATE_HOST =
  /^(localhost|127(?:\.\d{1,3}){3}|\[::1\]|10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|[a-z0-9-]+\.local)$/i;

export type ServerUrlResult = { ok: true; origin: string } | { ok: false; reason: string };

/**
 * Turns what someone typed into the server origin. https is required, except on this computer
 * or the local network (http://localhost:8080, http://192.168.1.20) for trying it out.
 */
export function normalizeServerUrl(input: string): ServerUrlResult {
  let text = input.trim();
  if (!text) return { ok: false, reason: 'Enter your SampConnect address.' };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    return { ok: false, reason: 'That is not a web address.' };
  }
  if (u.username || u.password) return { ok: false, reason: 'Leave out user names and passwords.' };
  if (u.protocol === 'http:') {
    if (!PRIVATE_HOST.test(u.hostname))
      return {
        ok: false,
        reason:
          'Use the https:// address. Plain http is only allowed on this computer or your local network.',
      };
  } else if (u.protocol !== 'https:') {
    return { ok: false, reason: 'Only https:// addresses are allowed.' };
  }
  return { ok: true, origin: u.origin };
}

function originOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : null;
  } catch {
    return null;
  }
}

/** The page is part of SampConnect (the server or an extra trusted origin). */
export function isAppUrl(url: string, origins: readonly string[]): boolean {
  const o = originOf(url);
  return !!o && origins.includes(o);
}

export type NavigationDecision = 'allow' | 'external' | 'deny';

/**
 * What to do when the page navigates or opens a window: stay inside for app pages, hand
 * ordinary web, mail and phone links to the system, refuse anything else (file:, javascript:,
 * custom schemes that could start other programs).
 */
export function decideNavigation(url: string, origins: readonly string[]): NavigationDecision {
  if (isAppUrl(url, origins)) return 'allow';
  let scheme: string;
  try {
    scheme = new URL(url).protocol;
  } catch {
    return 'deny';
  }
  return ['http:', 'https:', 'mailto:', 'tel:'].includes(scheme) ? 'external' : 'deny';
}

/**
 * sampconnect://app?c=123 → https://server/app?c=123. Only known app paths are opened, and
 * the link can never change which server is used.
 */
export function deepLinkToUrl(link: string, serverOrigin: string): string | null {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  if (u.protocol !== `${PROTOCOL}:`) return null;
  // sampconnect://app/x parses with host "app"; sampconnect:///app/x with an empty host.
  const path = `/${[u.hostname, ...u.pathname.split('/')].filter(Boolean).join('/')}`;
  const root = path.split('/')[1] ?? '';
  if (!DEEP_LINK_ROOTS.includes(root)) return null;
  if (path.split('/').some((seg) => seg === '..' || seg === '.')) return null;
  const target = new URL(path + u.search + u.hash, serverOrigin);
  return target.origin === serverOrigin ? target.toString() : null;
}

/** The sampconnect:// link in a command line (Windows and Linux pass it as an argument). */
export function findDeepLink(argv: readonly string[]): string | null {
  return argv.find((a) => a.toLowerCase().startsWith(`${PROTOCOL}://`)) ?? null;
}

/** An app link from the page (relative like /app?c=1, or absolute on the server). */
export function resolveAppLink(link: string | undefined, serverOrigin: string): string | null {
  if (!link) return null;
  try {
    const u = new URL(link, serverOrigin);
    return u.origin === serverOrigin ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Opens inside the running app without a reload (the workspace reads ?c= and friends). */
export function isInAppTarget(url: string, serverOrigin: string): boolean {
  try {
    const u = new URL(url);
    return u.origin === serverOrigin && u.pathname === '/app' && u.search.length > 1;
  } catch {
    return false;
  }
}
