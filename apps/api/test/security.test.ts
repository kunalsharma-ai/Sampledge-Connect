/**
 * Launch security checks that sweep the whole API surface, so a new route
 * can't ship without authentication or role checks by accident.
 * See docs/launch-readiness.md.
 */
import { io } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { socketTarget } from '@sampledge/contracts';
import { device, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let routes: { method: string; path: string }[];
let allRoutes: { method: string; path: string }[];
beforeAll(async () => {
  h = await startHarness();
  allRoutes = listRoutes(h);
  routes = apiRoutes(allRoutes);
});
afterAll(() => h.close());

/**
 * Routes that answer without a session. Each one authenticates another way
 * (signed webhook, guest link token, signed file URL, Connect key) or is public on purpose.
 * Adding to this list needs a reason in the same change.
 */
const PUBLIC = new Set([
  // The chat frame of a client's own app, before sign-in (docs/client-apps.md): its name and organization, only
  // for the address saved in the Console; rate limited per IP.
  'POST /v1/public/client-apps/:publicId/open',
  // Chat on a business's website (docs/website-chat.md): `:key` is public and only opens a switched-on
  // chat; what a visitor wrote needs the key kept in their browser. Rate limited per IP and visitor.
  'GET /v1/webchat/:key',
  'GET /v1/webchat/:key/frame',
  'GET /v1/webchat/:key/messages',
  'POST /v1/webchat/:key/messages',
  'PUT /v1/webchat/:key/details',
  'POST /v1/webchat/:key/link',
  'POST /v1/webchat/:key/leave',
  // A business's shop page (docs/shop.md): open only while its owner opened it. `:token` is the signed link of one
  // order, given to the customer. Payment services sign what they send. All rate limited per IP.
  'GET /v1/shop/:slug',
  'POST /v1/shop/:slug/quote',
  'POST /v1/shop/:slug/orders',
  'GET /v1/shop-orders/:token',
  'POST /v1/shop-orders/:token/cancel',
  'POST /v1/shop-orders/:token/return',
  'POST /v1/shop-orders/:token/pay',
  'POST /v1/shop-orders/:token/check',
  'POST /v1/shop-payments/:gateway/:shopId',
  // A business's booking page (docs/bookings.md): the same rules as its shop. `:token` is the signed link of one booking.
  'GET /v1/bookings/:slug',
  'GET /v1/bookings/:slug/slots',
  'POST /v1/bookings/:slug',
  // Enquiry forms and the links page of a business (docs/business-integrations.md): only what it opened.
  'GET /v1/support-tickets/:token',
  'POST /v1/support-tickets/:token/reply',
  'POST /v1/support-tickets/:token/solved',
  'POST /v1/support-tickets/:token/files',
  'GET /v1/support-pages/:slug',
  'GET /v1/support-pages/:slug/articles/:id',
  'POST /v1/support-pages/:slug/articles/:id/helped',
  'POST /v1/support-pages/:slug/tickets',
  'POST /v1/support-pages/:slug/find',
  'GET /v1/business-pages/form/:key',
  'POST /v1/business-pages/form/:key',
  'GET /v1/business-pages/links/:slug',
  'GET /v1/business-pages/frame/:kind/:key',
  // The REST API of a business: its own key, checked in BusinessApiService.key on every route.
  'GET /v1/business-api/me',
  'GET /v1/business-api/contacts',
  'POST /v1/business-api/contacts',
  'GET /v1/business-api/contacts/:id',
  'PATCH /v1/business-api/contacts/:id',
  'GET /v1/business-api/deals',
  'GET /v1/business-api/products',
  'GET /v1/business-api/orders',
  'GET /v1/business-api/bookings',
  // Points and feedback pages (docs/loyalty.md): the same rules. `:token` is the signed link of one card or question.
  'GET /v1/points/:slug',
  'POST /v1/points/:slug/find',
  'GET /v1/points/card/:token',
  'POST /v1/points/card/:token/rewards',
  'GET /v1/feedback-pages/:slug',
  'POST /v1/feedback-pages/:slug',
  'GET /v1/feedback-pages/about/:token',
  'POST /v1/feedback-pages/about/:token',
  'GET /v1/booking-visits/:token',
  'GET /v1/booking-visits/:token/slots',
  'POST /v1/booking-visits/:token/move',
  'POST /v1/booking-visits/:token/cancel',
  'GET /health/live',
  'GET /health/ready',
  'GET /health/metrics', // METRICS_TOKEN bearer; 404 when unset
  'POST /v1/auth/register',
  // Free pictures of news and books (docs/learning-hub.md): an <img> sends no session, ids can't be guessed.
  'GET /v1/learning/news/pictures/:id',
  'GET /v1/learning/books/pictures/:id',
  // Approved recordings of words and sentences (docs/language-universe.md): an <audio> sends no session, and
  // there is nothing of a member in them; a recording nobody approved answers 404.
  'GET /v1/learning/universe/audio/:id',
  // NASA's pictures of the Earth (docs/learning-hub.md → Earth Explorer): the globe loads them as an image, without a
  // session. The same for everybody; only five layers in two sizes, kept in memory, nothing of a person in them.
  'GET /v1/learning/earth/pictures/:layer',
  // A greeting card somebody shared with a link (docs/creative-studio.md); rate limited per IP.
  'GET /v1/creative/open/:code',
  // SampForce launch (docs/sampforce-partner.md): a one-use code swapped for a session, rate
  // limited per IP; and the addresses that may frame the web app, read by the web server.
  'POST /v1/auth/launch/exchange',
  'GET /v1/public/embed-origins',
  // Banned or suspended people appeal signed out (docs/safety.md); rate limited per IP.
  'POST /v1/safety/appeals/public',
  // First console admin from the browser, open only while no Super admin exists (docs/super-admin.md).
  'GET /v1/console/setup',
  'POST /v1/console/setup',
  'GET /v1/auth/signup-options',
  'GET /v1/console/setup', // whether first-admin setup is still open (docs/super-admin.md)
  'POST /v1/console/setup', // one-time setup code, closes for good after the first admin (rate limited)
  'POST /v1/console/setup/code', // sends that one-time code (before any console account exists)
  'POST /v1/auth/login',
  // Activation links from invitation emails: the one-time token is the proof (docs/email.md).
  'POST /v1/auth/invitation',
  'POST /v1/auth/invitation/accept',
  'POST /v1/auth/invitation/renew',
  // The console's preview window: a one-time 256-bit code, valid for a minute (docs/console-control.md).
  'POST /v1/auth/preview',
  'POST /v1/auth/password/forgot',
  'POST /v1/auth/password/reset',
  'POST /v1/auth/refresh',
  'POST /v1/auth/mfa/verify',
  'POST /v1/auth/mfa/resend', // new email sign-in code for a pending challenge (no session yet)
  'GET /v1/auth/sso/callback',
  'POST /v1/auth/sso/exchange',
  'GET /v1/auth/sso/:slug',
  'GET /v1/auth/sso/:slug/start',
  // Social sign-in through the platform OIDC server (docs/social-login.md).
  'GET /v1/auth/social/providers',
  'GET /v1/auth/social/start',
  'GET /v1/auth/social/callback',
  'POST /v1/auth/social/exchange',
  // SampForce launch (docs/sampforce-partner.md): the one-use code is the credential, and the web server reads which
  // partner addresses may frame SampConnect.
  'POST /v1/auth/launch/exchange',
  'GET /v1/public/embed-origins',
  'POST /v1/auth/social/choose',
  'POST /v1/auth/social/email-code',
  'POST /v1/auth/social/register',
  'GET /v1/auth/social/logout-url',
  // One Sampledge account (docs/sampledge-account.md): a one-time ticket, the emailed invitation or the
  // identity server's signature is the credential. They are steps of signing in, before a session exists.
  'GET /v1/auth/sampledge/start',
  'POST /v1/auth/sampledge/choose',
  'POST /v1/auth/sampledge/confirm',
  'POST /v1/auth/sampledge/invitation',
  'POST /v1/auth/sampledge/backchannel-logout',
  // Platforms redirect the browser here; the one-time OAuth state proves who started it.
  'GET /v1/social-publishing/oauth/callback',
  // SampConnect as an OpenID Connect provider for My Applications (docs/applications.md):
  // OAuth's own client authentication, PKCE and single-use codes protect these.
  'GET /oidc/.well-known/openid-configuration',
  'GET /oidc/jwks',
  'GET /oidc/authorize',
  'POST /oidc/token', // client secret or PKCE
  'GET /oidc/userinfo', // OIDC access token
  'POST /oidc/userinfo',
  'POST /oidc/revoke', // client secret
  'GET /oidc/logout',
  'POST /oidc/handoff', // one-time 60-second phone hand-off code
  'POST /oidc/launch', // one-minute single-use signed-launch ticket from My Applications
  'POST /oidc/launch/verify', // the signed token itself is the credential (single use)
  // Partner launch (docs/sampforce-partner.md): the one-minute, one-use launch code is the credential.
  'POST /v1/auth/launch/exchange',
  // Which partner pages may show SampConnect (the web server's frame-ancestors); addresses only.
  'GET /v1/public/embed-origins',
  'GET /v1/public/samp-apps/:key/logo', // a Samp app's uploaded logo, nothing else
  'POST /oidc/requests/:rid/approve', // httpOnly hand-off cookie for that one app
  'GET /v1/billing/plans', // marketing page pricing
  'GET /v1/public/plans', // the same, in the shape both websites read: public, active plans only
  'GET /v1/system/status', // whether maintenance is on or planned, as shown to everyone (docs/maintenance.md)
  'GET /v1/evidence/public-key', // anyone holding an evidence pack can check its signature
  'POST /v1/evidence/verify',
  'POST /v1/billing/stripe/webhook', // Stripe signature
  'GET /v1/branding/public/:slug', // sign-in page branding
  'GET /v1/live-replays/:tenantId/:id', // plays a Vibe Live replay; the signed link, given out after the audience check, is the permission (docs/vibelive.md)
  'GET /v1/creative/media/:sig/:target', // a Creative Studio picture in a chat; the signed link is the capability (docs/creative-studio.md)
  'GET /v1/gifs/media/:sig/:payload', // provider GIF picture through our server; the signed link is the capability (docs/gifs.md)
  'GET /v1/branding/logo/:tenantId', // company logo image for emails, guest pages and the console (public like the sign-in brand)
  'POST /v1/calls/livekit/webhook', // LiveKit signature
  'GET /v1/calls/jitsi/branding', // Jitsi page restyle: name, logo, colours (public anyway)
  'POST /v1/calls/ring-ack', // browser service worker: signed ring confirmation from the push
  'POST /v1/calls/ring-decline', // the same signed token: Decline on the notification
  'POST /v1/calls/ring-state', // the same signed token: is it still ringing
  'POST /v1/connectors/webhooks/:key', // provider signature; unknown keys answer 404
  'GET /v1/connectors/webhooks/:key', // WeChat URL verification (signed query)
  'GET /v1/files/:tenantId/:id', // signed, expiring URL
  'GET /v1/file-bundles/:tenantId', // ZIP of several files: signed, expiring URL (HMAC over ids)
  'GET /v1/storage-exports/:token', // export ZIP: random single-job token, expires (docs/storage-quotas.md)
  'GET /v1/avatars/:tenantId/:key', // profile photo, 128-bit random key per photo
  'GET /v1/call-backgrounds/:tenantId/:key', // call background image, 128-bit random key
  'GET /v1/chat-theme-images/:tenantId/:key', // chat theme picture, unguessable random key
  'GET /v1/notification-tones/:tenantId/:key', // uploaded notification tone, unguessable random key
  'GET /v1/jobs/logos/:key', // company logo on a job, unguessable random key
  'GET /v1/console/setup', // first console admin: open only until one exists (PR #250)
  'POST /v1/console/setup', // needs the one-time setup code from the API log (rate limited)
  'POST /v1/push/renew', // service worker renews a browser push subscription while the app is closed: signed renew ticket + old endpoint must match (docs/notifications.md)
  'GET /v1/recordings/export/:tenantId', // signed, expiring URL
  // Pictures of rewards that MADP put up (docs/rewards-benefits.md): an <img> sends no session.
  'GET /v1/benefits/pictures/:id',
  // A partner's server reports a result: secret key in the address, answers nothing about anybody.
  'GET /v1/benefits/partner/:key',
  'GET /v1/community-posts/media/:id', // Community Posts picture or video: signed, expiring URL of one member (docs/community-posts.md)
  'GET /v1/call-records/download/:tenantId/:id', // signed, expiring URL (call recordings)
  'POST /v1/network/public/signup', // free personal account (rate limited)
  'GET /v1/network/public/profiles/:handle', // public profile page, only what the owner made public
  'GET /v1/network/public/communities/:slug', // public community page
  'GET /v1/network/public/invites/:token', // invite link token
  'GET /v1/network/public/community-links/:token', // community invite link token
  // Business → Broadcasts (docs/broadcasts.md): HMAC-signed tracked links, unsubscribe, "finished"
  // and open picture in sent messages; the WhatsApp webhook checks Meta's X-Hub-Signature-256.
  'GET /v1/m/c/:token',
  'GET /v1/m/o/:token',
  'GET /v1/m/d/:token', // marks one signed message as finished; shows a thank-you page, no user data
  'GET /v1/m/u/:token',
  'POST /v1/m/u/:token',
  'GET /v1/m/whatsapp/:key',
  'POST /v1/m/whatsapp/:key',
  'GET /v1/m/l/:code',
  'GET /v1/scan/public/:code', // Scan Profile card: only what the owner shows; off/sign-in respected (rate limited)
  'GET /v1/scan/public/:code/vcard', // the same card as a contact file (rate limited)
  'GET /v1/link-preview/images/:id', // a link preview's picture, re-served same-origin (unguessable HMAC id, no user data)
  'GET /v1/book/:slug', // public booking page (rate limited)
  'POST /v1/push/renew', // service worker renews browser push: signed ticket + old endpoint must match (rate limited)
  'GET /v1/book/:slug/slots',
  'POST /v1/book/:slug',
  'POST /v1/book/:slug/files', // documents for the booking form (rate limited, 10 MB, type list)
  'GET /v1/book/manage/:token', // the client's own booking (guest link token)
  'POST /v1/book/manage/:token/cancel',
  'POST /v1/book/manage/:token/reschedule',
  // Game room guests (docs/game-guests.md): a signed link that expires and can be switched off, then
  // the guest's own random key. Each opens that one room only (rate limited).
  'GET /v1/game-guest/:token',
  'POST /v1/game-guest/:token/join',
  'GET /v1/game-guest/play/:key',
  'POST /v1/game-guest/play/:key/actions',
  'POST /v1/game-guest/play/:key/chat',
  'GET /v1/game-share/:code', // a result card its owner shared: random 96-bit code, removable (rate limited)
  'GET /v1/avatar-share/:code', // an avatar its owner shared: random 96-bit code, can be closed (rate limited)
  'GET /v1/legal', // the published terms and privacy texts, read before signing up; drafts are MADP's only
  'GET /v1/site', // what the public website shows anyway: contact details, chat key, words for search
  'GET /v1/guest-link/:token', // meeting guest link token (signed, can be switched off)
  'POST /v1/guest-link/:token/code',
  'POST /v1/guest-link/:token/join',
  'GET /v1/guest/:token', // guest link token
  'GET /v1/guest/:token/calendar.ics',
  'GET /v1/guest/:token/chat',
  'POST /v1/guest/:token/chat',
  'POST /v1/guest/:token/captions',
  'GET /v1/guest/:token/lobby',
  'POST /v1/guest/:token/lobby',
  'POST /v1/guest/:token/lobby/leave',
  'POST /v1/guest/:token/presence',
  'POST /v1/guest/:token/rsvp',
  // A public calendar event's page for its link. Every other event answers 404
  // (global-calendar.test.ts), and it holds no participants and no meeting link.
  'GET /v1/calendy/world/public/:id',
]);

/** Prefixes only owners/admins (or platform operators) may use. */
const ADMIN_ONLY = [
  /^\/v1\/admin\//,
  // /platform/standing is the one open probe: it answers { me: null } to anyone who is not a
  // console admin (platform.test.ts checks that), so the web app never logs a 403.
  /^\/v1\/platform\/(?!standing$)/,
  // Linked records are for any member who can read the conversation; the rest is admin-only.
  /^\/v1\/integrations\/(?!records)/,
  /^PUT \/v1\/branding$/,
  /^PUT \/v1\/calendy\/world\/policy$/,
  /^POST \/v1\/billing\/(checkout|portal)$/,
];

function listRoutes(h: Harness) {
  const ex = h.app.getHttpAdapter().getInstance() as {
    router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
  };
  const out: { method: string; path: string }[] = [];
  for (const layer of ex.router.stack)
    if (layer.route)
      for (const m of Object.keys(layer.route.methods))
        out.push({ method: m.toUpperCase(), path: layer.route.path });
  return out;
}

/** Route paths relative to the /api prefix (which h.url already ends with). */
function apiRoutes(all: { method: string; path: string }[]) {
  return all.map((r) => ({ ...r, path: r.path.replace(/^\/api(?=\/)/, '') }));
}

const fill = (path: string) => path.replace(/:\w+/g, '0123456789abcdef01234567');

async function call(method: string, path: string, token?: string) {
  const res = await fetch(h.url + fill(path), {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: method === 'GET' || method === 'HEAD' ? undefined : '{}',
    redirect: 'manual',
  });
  await res.arrayBuffer();
  return res.status;
}

describe('authentication on every route', () => {
  it('finds the API routes', () => {
    expect(routes.length).toBeGreaterThan(150);
  });

  it('mounts every route under /api, so the gateway can send /api/** here', () => {
    expect(allRoutes.filter((r) => !r.path.startsWith('/api/'))).toEqual([]);
  });

  it('every non-public route answers 401 without a session', async () => {
    const leaks: string[] = [];
    for (const r of routes) {
      const key = `${r.method} ${r.path}`;
      if (PUBLIC.has(key)) continue;
      const status = await call(r.method, r.path);
      // Connect for MADP's panels (docs/panel-network.md) does not exist on a normal installation.
      // Neither does the connection to the Master Console without its key (docs/master-console.md).
      const absent =
        /\/v1\/(panel-network|connect\/media|master\/v1)\//.test(r.path) && status === 404;
      if (status !== 401 && !absent) leaks.push(`${status} ${key}`);
    }
    expect(leaks).toEqual([]);
  });

  it('every entry in the public list still exists', () => {
    const keys = new Set(routes.map((r) => `${r.method} ${r.path}`));
    expect([...PUBLIC].filter((k) => !keys.has(k))).toEqual([]);
  });

  it('rejects forged, unsigned and garbage tokens', async () => {
    const owner = await registerTenant(h, 'Forgery Co');
    const [head, body] = owner.session.accessToken.split('.');
    const claims = JSON.parse(Buffer.from(body!, 'base64url').toString()) as Record<
      string,
      unknown
    >;
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const elevated = b64({ ...claims, role: 'owner', tid: 'another-tenant' });
    const tokens = [
      `${head}.${elevated}.${owner.session.accessToken.split('.')[2]}`, // payload swapped
      `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`, // alg=none
      `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.c2lnbmF0dXJl`, // alg confusion
      'not-a-token',
    ];
    for (const t of tokens) expect(await call('GET', '/v1/me', t)).toBe(401);
    expect(await call('GET', '/v1/me', owner.session.accessToken)).toBe(200);
  });
});

describe('role checks', () => {
  it('members get 403 on every admin and operator route', async () => {
    const owner = await registerTenant(h, 'Roles Co');
    const member = await inviteAndLogin(h, owner.session, owner.slug, 'Mia Member');
    const allowed: string[] = [];
    for (const r of routes) {
      const key = `${r.method} ${r.path}`;
      if (!ADMIN_ONLY.some((re) => re.test(r.path) || re.test(key))) continue;
      const status = await call(r.method, r.path, member.accessToken);
      // 403 is the answer; 400 would mean the body was validated before the role check.
      if (status !== 403) allowed.push(`${status} ${key}`);
    }
    expect(allowed).toEqual([]);
  });
});

describe('request hardening', () => {
  it('sends security headers and hides the framework', async () => {
    const res = await fetch(h.url + '/health/live');
    expect(res.headers.get('x-powered-by')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('strict-transport-security')).toContain('max-age=');
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });

  it('refuses JSON bodies over 256 KB', async () => {
    const res = await fetch(h.url + '/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'x'.repeat(300_000) }),
    });
    expect(res.status).toBe(413);
  });

  it('treats query operators in a login body as invalid input, not a query', async () => {
    const owner = await registerTenant(h, 'Injection Co');
    const res = await fetch(h.url + '/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tenantSlug: owner.slug,
        email: { $ne: null },
        password: { $ne: null },
        device: device(),
      }),
    });
    expect(res.status).toBe(400);
  });

  it('does not allow cross-origin calls from unknown sites', async () => {
    const res = await fetch(h.url + '/v1/billing/plans', {
      headers: { origin: 'https://evil.example' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('refuses realtime sockets opened by other sites, and takes same-origin ones', async () => {
    const owner = await registerTenant(h, 'Socket Origin Co');
    const t = socketTarget(h.url);
    const open = (origin: string | undefined) =>
      new Promise<'ok' | 'refused'>((resolve) => {
        const s = io(t.url, {
          path: t.path,
          auth: { token: owner.session.accessToken },
          transports: ['websocket'],
          reconnection: false,
          forceNew: true,
          extraHeaders: origin ? { origin } : {},
        });
        s.once('connect', () => (s.close(), resolve('ok')));
        s.once('connect_error', () => (s.close(), resolve('refused')));
      });
    expect(await open('https://evil.example')).toBe('refused');
    expect(await open(new URL(h.url).origin)).toBe('ok');
    expect(await open(undefined)).toBe('ok'); // phones send no Origin
  });

  // Kunal asked (2026-12-10) for distinct "wrong password" and "no account" messages; guessing
  // is held back by the per-identifier failure limit instead (see 'rate limits').
  it('says whether the password was wrong or the account unknown, both as 401', async () => {
    const owner = await registerTenant(h, 'Enumeration Co');
    const login = (email: string) =>
      fetch(h.url + '/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tenantSlug: owner.slug,
          email,
          password: 'wrong password 123',
          device: device(),
        }),
      }).then(async (r) => ({ status: r.status, body: await r.text() }));
    const known = await login(`priya@${owner.slug}.test`);
    const unknown = await login(`nobody@${owner.slug}.test`);
    expect(known.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(JSON.parse(known.body).error.details.reason).toBe('wrong_password');
    expect(JSON.parse(unknown.body).error.details.reason).toBe('account_not_found');
  });
});

describe('rate limits', () => {
  it('locks out repeated wrong passwords', async () => {
    // Same database as the main harness, so the account is made without spending the IP's
    // registration allowance; only this second app instance enforces limits.
    const owner = await registerTenant(h, 'Brute Co');
    const limited = await startHarness({ RATE_LIMIT_DISABLED: 'false' }, { dbName: h.dbName });
    try {
      const slug = owner.slug;
      const email = `priya@${slug}.test`;
      const statuses: number[] = [];
      for (let i = 0; i < 25; i++) {
        const r = await fetch(limited.url + '/v1/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            tenantSlug: slug,
            email,
            password: `guess number ${i}`,
            device: device(),
          }),
        });
        await r.arrayBuffer();
        statuses.push(r.status);
      }
      expect(statuses).toContain(429);
      expect(statuses.indexOf(429)).toBeLessThanOrEqual(20);
    } finally {
      await limited.close(false);
    }
  });
});

describe('metrics endpoint', () => {
  it('is off without METRICS_TOKEN and needs the token when on', async () => {
    expect((await fetch(h.url + '/health/metrics')).status).toBe(404);
    const token = 'metrics-token-for-tests-0123456789';
    const m = await startHarness({ METRICS_TOKEN: token }, { dbName: h.dbName });
    try {
      expect((await fetch(m.url + '/health/metrics')).status).toBe(401);
      await fetch(m.url + '/v1/billing/plans');
      const res = await fetch(m.url + '/health/metrics', {
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toContain(
        'sc_http_requests_total{method="GET",route="/api/v1/billing/plans",status="2xx"} 1',
      );
      expect(text).toContain('sc_mongo_up 1');
      expect(text).toContain('sc_socket_connections 0');
    } finally {
      await m.close(false);
    }
  });
});
