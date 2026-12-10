import { API_PREFIX, apiUrl } from '@sampledge/contracts';

/**
 * The API base. Since issue #128 the API answers under /api on this same address (the gateway
 * sends /api/** to it), so the default is the relative `/api`: no separate API host and no
 * CORS. Set NEXT_PUBLIC_API_URL only to point a build somewhere else.
 */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || API_PREFIX).replace(/\/+$/, '');

/**
 * A path the API returned (`/v1/...`), or an absolute URL, as a URL the browser can load.
 *
 * When the API is on this same address (the relative `/api` base), an absolute URL the API
 * built from PUBLIC_WEB_URL (`https://host/api/v1/files/...`) is loaded from this page's own
 * address instead. Otherwise a site opened by IP, another host name, or http instead of https
 * gets photos, audio and video blocked by the Content-Security-Policy (`img-src 'self'`).
 */
export const toApiUrl = (path: string) => {
  if (API_URL.startsWith('/') && /^https?:\/\//i.test(path)) {
    try {
      const u = new URL(path);
      if (u.pathname === API_URL || u.pathname.startsWith(`${API_URL}/`))
        return u.pathname + u.search + u.hash;
    } catch {
      /* not a URL: fall through */
    }
  }
  return apiUrl(API_URL, path);
};

/** The same, always absolute (for addresses people copy into other systems). */
export const absoluteApiUrl = (path: string) =>
  new URL(
    toApiUrl(path),
    typeof window === 'undefined' ? 'http://localhost' : window.location.origin,
  ).toString();
