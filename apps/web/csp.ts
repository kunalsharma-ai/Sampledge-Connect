/** Content Security Policy, shared by next.config.ts and proxy.ts. */
// The API and call signalling share this site's address (issue #128): the gateway sends
// /api/** to the API and /rtc to the call server, so 'self' covers both. Separate addresses
// are only needed when a build points elsewhere (NEXT_PUBLIC_API_URL / NEXT_PUBLIC_RTC_URL).
/** ` http(s)://host` and ` ws(s)://host` for an absolute URL, or nothing for a path. */
const origins = (u: string | undefined) => {
  if (!u || !/^(https?|wss?):\/\//.test(u)) return { http: '', ws: '' };
  const o = new URL(u).origin;
  const http = o.replace(/^ws/, 'http');
  return { http: ` ${http}`, ws: ` ${http.replace(/^http/, 'ws')}` };
};
const api = origins(process.env.NEXT_PUBLIC_API_URL);
const rtc = origins(process.env.NEXT_PUBLIC_RTC_URL);

/** Security headers. Messages are rendered as text, never HTML. */
export const csp = [
  "default-src 'self'",
  // 'wasm-unsafe-eval' lets the browser compile WebAssembly (background blur), nothing else.
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'" +
    (process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  `img-src 'self' data: blob:${api.http}`,
  // Firebase Cloud Messaging: browsers get their push token from Google when an admin
  // connected Firebase (docs/notifications.md); otherwise these are never contacted.
  `connect-src 'self'${api.http}${api.ws}${rtc.http}${rtc.ws} https://firebaseinstallations.googleapis.com https://fcmregistrations.googleapis.com`,
  `media-src 'self' blob: mediastream:${api.http}`,
  "worker-src 'self'",
  // Jitsi Meet calls show the organization's own Jitsi server in a frame. Its address is saved
  // in Integrations (database), so it can't be listed here at build time; https is required.
  // blob: is for PDF previews in the Vault and Knowledge Hub notes (the app sets their type, so never HTML).
  `frame-src 'self' blob: https:${process.env.NODE_ENV === 'development' ? ' http://localhost:* http://127.0.0.1:*' : ''}`,
  "manifest-src 'self'",
  // proxy.ts replaces 'none' per request with the partner addresses the SampConnect Console
  // allowed to show SampConnect (docs/sampforce-partner.md); anything it skips stays 'none'.
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
/**
 * The signed-launch page POSTs a one-minute token to an app's launch address, which is saved in
 * the database (docs/applications.md → Signed launch), so only that page may post to https sites.
 */
export const launchCsp = csp.replace(
  "form-action 'self'",
  `form-action 'self' https:${process.env.NODE_ENV === 'development' ? ' http://localhost:* http://127.0.0.1:*' : ''}`,
);
