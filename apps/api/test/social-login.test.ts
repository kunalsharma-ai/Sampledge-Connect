import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { createServer as netServer } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  IntegrationTestResult,
  MyIdentitiesResponse,
  PlatformLinkedIdentitiesResponse,
  PlatformSocialEventsResponse,
  PlatformSocialOverview,
  Session,
  SocialOutcome,
  SocialProvidersResponse,
} from '@sampledge/contracts';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * A small Keycloak-like broker: discovery, JWKS, token endpoint (authorization code + PKCE and
 * client credentials), and the admin identity-provider list. The upstream provider is chosen by
 * kc_idp_hint and comes back in the identity_provider claim, as Keycloak does with a mapper.
 */
let kc: Server;
let base: string;
let issuer: string;
let privateKey: CryptoKey;
let jwk: JWK;
const SECRET = 'kc-secret';
const BASIC = 'Basic ' + Buffer.from(`sampconnect:${SECRET}`).toString('base64');
type Idp = {
  alias: string;
  displayName?: string;
  providerId: string;
  enabled: boolean;
  hideOnLogin?: boolean;
  config: Record<string, string>;
};
let idps: Idp[] = [];
const codes = new Map<
  string,
  { challenge: string; redirectUri: string; claims: object; nonce: string }
>();
let tokenTweaks: { aud?: string; nonce?: string } = {};

let h: Harness;
let owner: Session;
let slug: string;
let ravi: Session;
const WEB = 'http://localhost:3000';

const save = (values: Record<string, unknown>, enabled = true) =>
  api(h, 'PUT', '/v1/platform/integrations/auth.social', {
    token: owner.accessToken,
    body: {
      enabled,
      values: {
        issuer,
        clientId: 'sampconnect',
        clientSecret: SECRET,
        listSource: 'keycloak',
        hintParam: 'kc_idp_hint',
        providerClaim: 'identity_provider',
        scopes: 'openid email profile',
        allowSignUp: true,
        ...values,
      },
    },
  });

/** Plays the browser: start → broker (signs in at the provider) → callback. */
async function socialSignIn(
  provider: string,
  person: { sub: string; email?: string; verified?: boolean; name?: string },
  start: Record<string, string> = { returnTo: `${WEB}/login` },
) {
  const qs = new URLSearchParams({
    provider,
    deviceId: `dev-${randomBytes(4).toString('hex')}`,
    ...start,
  });
  const r = await fetch(`${h.url}/v1/auth/social/start?${qs}`, { redirect: 'manual' });
  if (r.status !== 302) return { status: r.status, body: await r.json(), location: '' };
  const auth = new URL(r.headers.get('location')!);
  expect(auth.origin + auth.pathname).toBe(`${issuer}/protocol/openid-connect/auth`);
  const p = auth.searchParams;
  expect(p.get('kc_idp_hint')).toBe(provider);
  expect(p.get('code_challenge_method')).toBe('S256');
  const code = randomBytes(12).toString('hex');
  codes.set(code, {
    challenge: p.get('code_challenge')!,
    redirectUri: p.get('redirect_uri')!,
    nonce: p.get('nonce')!,
    claims: {
      sub: person.sub,
      ...(person.email ? { email: person.email, email_verified: person.verified ?? true } : {}),
      name: person.name ?? 'Maya Social',
      identity_provider: provider,
    },
  });
  const cb = await fetch(`${p.get('redirect_uri')}?code=${code}&state=${p.get('state')}`, {
    redirect: 'manual',
  });
  expect(cb.status).toBe(302);
  return { status: 302, body: null, location: cb.headers.get('location')! };
}
const hashParam = (loc: string, key: string) =>
  new URLSearchParams(new URL(loc).hash.slice(1)).get(key);
const exchange = (code: string, codeVerifier?: string) =>
  api<SocialOutcome>(h, 'POST', '/v1/auth/social/exchange', {
    body: { code, ...(codeVerifier ? { codeVerifier } : {}) },
  });
async function outcomeOf(provider: string, person: Parameters<typeof socialSignIn>[1]) {
  const r = await socialSignIn(provider, person);
  const code = hashParam(r.location, 'social');
  if (!code) throw new Error(`no code: ${r.location}`);
  const x = await exchange(code);
  expect(x.status).toBe(200);
  return x.body;
}

beforeAll(async () => {
  const keys = await generateKeyPair('RS256');
  privateKey = keys.privateKey as CryptoKey;
  jwk = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  kc = createServer((req, res) => {
    const url = new URL(req.url!, base);
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const oidc = `${issuer}/protocol/openid-connect`;
    if (url.pathname === '/realms/sampconnect/.well-known/openid-configuration')
      return json(200, {
        issuer,
        authorization_endpoint: `${oidc}/auth`,
        token_endpoint: `${oidc}/token`,
        jwks_uri: `${oidc}/certs`,
        end_session_endpoint: `${oidc}/logout`,
      });
    if (url.pathname === '/realms/sampconnect/protocol/openid-connect/certs')
      return json(200, { keys: [jwk] });
    if (url.pathname === '/admin/realms/sampconnect/identity-provider/instances') {
      if (req.headers.authorization !== 'Bearer svc-token') return json(401, {});
      return json(200, idps);
    }
    if (
      url.pathname === '/realms/sampconnect/protocol/openid-connect/token' &&
      req.method === 'POST'
    ) {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        void (async () => {
          if (req.headers.authorization !== BASIC) return json(401, { error: 'invalid_client' });
          const f = new URLSearchParams(raw);
          if (f.get('grant_type') === 'client_credentials')
            return json(200, { access_token: 'svc-token', token_type: 'Bearer' });
          const c = codes.get(f.get('code') ?? '');
          codes.delete(f.get('code') ?? '');
          if (!c) return json(400, { error: 'invalid_grant' });
          const s256 = createHash('sha256')
            .update(f.get('code_verifier') ?? '')
            .digest('base64url');
          if (s256 !== c.challenge || f.get('redirect_uri') !== c.redirectUri)
            return json(400, { error: 'invalid_grant', error_description: 'PKCE mismatch' });
          const idToken = await new SignJWT({ nonce: tokenTweaks.nonce ?? c.nonce, ...c.claims })
            .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
            .setIssuer(issuer)
            .setAudience(tokenTweaks.aud ?? 'sampconnect')
            .setIssuedAt()
            .setExpirationTime('5m')
            .sign(privateKey);
          json(200, { access_token: 'x', token_type: 'Bearer', id_token: idToken });
        })();
      });
      return;
    }
    json(404, {});
  });
  await new Promise<void>((r) => kc.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(kc.address() as { port: number }).port}`;
  issuer = `${base}/realms/sampconnect`;
  idps = [
    {
      alias: 'linkedin',
      providerId: 'linkedin-openid-connect',
      enabled: true,
      config: { guiOrder: '2' },
    },
    {
      alias: 'google',
      displayName: 'Google',
      providerId: 'google',
      enabled: true,
      config: { guiOrder: '1' },
    },
    { alias: 'facebook', providerId: 'facebook', enabled: false, config: {} },
    { alias: 'corp-saml', providerId: 'saml', enabled: true, hideOnLogin: true, config: {} },
    { alias: 'x', providerId: 'twitter', enabled: true, config: { guiOrder: '3' } },
  ];

  const port = await freePort();
  h = await startHarness(
    { PUBLIC_WEB_URL: WEB, PUBLIC_API_URL: `http://127.0.0.1:${port}/api` },
    { port },
  );
  const t = await registerTenant(h);
  owner = t.session;
  slug = t.slug;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
  await grantPlatformRole(h, owner);
});
afterAll(async () => {
  await h?.close();
  kc?.close();
});

describe('social sign-in through the platform OIDC server', () => {
  it('is off until a super admin saves it; the test reads the provider list', async () => {
    const off = await api<SocialProvidersResponse>(h, 'GET', '/v1/auth/social/providers');
    expect(off.body.enabled).toBe(false);
    expect(off.body.providers).toEqual([]);
    expect((await save({})).status).toBe(200);
    const t = await api<IntegrationTestResult>(
      h,
      'POST',
      '/v1/platform/integrations/auth.social/test',
      {
        token: owner.accessToken,
        body: {},
      },
    );
    expect(t.body.ok).toBe(true);
    expect(t.body.message).toContain('3 providers');
    expect(t.body.message).toContain('/api/v1/auth/social/callback');
  });

  it('shows only the providers enabled on the server, in its order, with brand icons', async () => {
    const r = await api<SocialProvidersResponse>(h, 'GET', '/v1/auth/social/providers');
    expect(r.body.enabled).toBe(true);
    expect(r.body.providers).toEqual([
      { id: 'google', name: 'Google', icon: 'google', iconUrl: null },
      { id: 'linkedin', name: 'LinkedIn', icon: 'linkedin', iconUrl: null },
      { id: 'x', name: 'X', icon: 'x', iconUrl: null },
    ]);
    // Nothing secret reaches a client.
    expect(JSON.stringify(r.body)).not.toContain(SECRET);
  });

  it('refuses to start with a provider that is off', async () => {
    const r = await socialSignIn('facebook', { sub: 'fb-1' });
    expect(r.status).toBe(404);
    expect(JSON.stringify(r.body)).toContain('turned off');
  });

  let maya: Session;
  it('a new person gets a sign-up step (terms required), then a personal account', async () => {
    const o = await outcomeOf('google', {
      sub: 'g-maya',
      email: 'maya@gmail.test',
      name: 'Maya Rao',
    });
    expect(o.kind).toBe('signup');
    if (o.kind !== 'signup') return;
    expect(o.profile).toMatchObject({
      name: 'Maya Rao',
      email: 'maya@gmail.test',
      emailVerified: true,
    });
    expect(o.emailNeedsCode).toBe(false);
    const noTerms = await api(h, 'POST', '/v1/auth/social/register', {
      body: { ticket: o.ticket, displayName: 'Maya Rao', device: device() },
    });
    expect(noTerms.status).toBe(400);
    const r = await api<Session>(h, 'POST', '/v1/auth/social/register', {
      body: { ticket: o.ticket, displayName: 'Maya Rao', acceptTerms: true, device: device() },
    });
    expect(r.status).toBe(201);
    expect(r.body.tenant.slug).toBe('sampledge-network');
    expect(r.body.user.email).toBe('maya@gmail.test');
    maya = r.body;
    // The ticket works once.
    const again = await api(h, 'POST', '/v1/auth/social/register', {
      body: { ticket: o.ticket, displayName: 'Maya Rao', acceptTerms: true, device: device() },
    });
    expect(again.status).toBe(401);
  });

  it('the next sign-in goes straight in, keyed by issuer + subject', async () => {
    const o = await outcomeOf('google', { sub: 'g-maya', email: 'changed@gmail.test' });
    expect(o.kind).toBe('session');
    if (o.kind === 'session') expect(o.session.user.userId).toBe(maya.user.userId);
    const mine = await api<MyIdentitiesResponse>(h, 'GET', '/v1/me/identities', {
      token: maya.accessToken,
    });
    expect(mine.body.hasPassword).toBe(false);
    expect(mine.body.identities).toHaveLength(1);
    expect(mine.body.identities[0]).toMatchObject({
      provider: 'google',
      primary: true,
      available: true,
    });
    expect(
      mine.body.activity.some((a) => a.method === 'social:google' && a.result === 'success'),
    ).toBe(true);
  });

  it('never merges on email: same email from another provider asks to sign in and link', async () => {
    const o = await outcomeOf('linkedin', { sub: 'li-maya', email: 'maya@gmail.test' });
    expect(o.kind).toBe('signup');
    if (o.kind !== 'signup') return;
    const r = await api(h, 'POST', '/v1/auth/social/register', {
      body: { ticket: o.ticket, displayName: 'Maya', acceptTerms: true, device: device() },
    });
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.body)).toContain('Sign in to it once');
    // Signed in (here with her Google session), she claims the LinkedIn sign-in.
    const claim = await api(h, 'POST', '/v1/me/identities/claim', {
      token: maya.accessToken,
      body: { ticket: o.ticket },
    });
    expect(claim.status).toBe(200);
    const next = await outcomeOf('linkedin', { sub: 'li-maya' });
    expect(next.kind === 'session' && next.session.user.userId).toBe(maya.user.userId);
  });

  it('an unverified email must be confirmed before an account is created', async () => {
    const o = await outcomeOf('x', {
      sub: 'x-tom',
      email: 'tom@x.test',
      verified: false,
      name: 'Tom',
    });
    expect(o.kind === 'signup' && o.emailNeedsCode).toBe(true);
    if (o.kind !== 'signup') return;
    const r = await api(h, 'POST', '/v1/auth/social/register', {
      body: { ticket: o.ticket, displayName: 'Tom', acceptTerms: true, device: device() },
    });
    expect(r.status).toBe(400);
    const noEmail = await outcomeOf('x', { sub: 'x-ann', name: 'Ann' });
    expect(noEmail.kind === 'signup' && noEmail.profile.email).toBeNull();
  });

  it('can’t unlink the only way in; can once a password exists', async () => {
    const mine = await api<MyIdentitiesResponse>(h, 'GET', '/v1/me/identities', {
      token: maya.accessToken,
    });
    const [g, li] = mine.body.identities;
    expect(
      (await api(h, 'DELETE', `/v1/me/identities/${g!.id}`, { token: maya.accessToken })).status,
    ).toBe(200);
    const last = await api(h, 'DELETE', `/v1/me/identities/${li!.id}`, { token: maya.accessToken });
    expect(last.status).toBe(409);
    expect(JSON.stringify(last.body)).toContain('only way to sign in');
    const after = await api<MyIdentitiesResponse>(h, 'GET', '/v1/me/identities', {
      token: maya.accessToken,
    });
    expect(after.body.identities[0]!.primary).toBe(true);
  });

  it('links a work account from Settings; one identity in two spaces asks which one', async () => {
    const start = await api<{ url: string }>(h, 'POST', '/v1/me/identities/link', {
      token: ravi.accessToken,
      body: { provider: 'linkedin', returnTo: `${WEB}/app?settings=sign-in` },
    });
    expect(start.status).toBe(200);
    const auth = new URL(start.body.url);
    const p = auth.searchParams;
    const code = randomBytes(12).toString('hex');
    codes.set(code, {
      challenge: p.get('code_challenge')!,
      redirectUri: p.get('redirect_uri')!,
      nonce: p.get('nonce')!,
      claims: { sub: 'li-maya', identity_provider: 'linkedin', name: 'Maya' },
    });
    const cb = await fetch(`${p.get('redirect_uri')}?code=${code}&state=${p.get('state')}`, {
      redirect: 'manual',
    });
    expect(cb.headers.get('location')).toBe(`${WEB}/app?settings=sign-in#social_linked=LinkedIn`);
    const o = await outcomeOf('linkedin', { sub: 'li-maya' });
    expect(o.kind).toBe('choose');
    if (o.kind !== 'choose') return;
    expect(o.workspaces.map((w) => w.personal).sort()).toEqual([false, true]);
    const s = await api<SocialOutcome>(h, 'POST', '/v1/auth/social/choose', {
      body: { ticket: o.ticket, slug, device: device() },
    });
    expect(s.status).toBe(200);
    expect(s.body.kind === 'session' && s.body.session.user.userId).toBe(ravi.user.userId);
  });

  it('the app return needs PKCE; a wrong verifier gets nothing', async () => {
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const noChallenge = await socialSignIn(
      'google',
      { sub: 'g-maya' },
      { returnTo: 'sampledge://social' },
    );
    expect(noChallenge.status).toBe(400);
    const r = await socialSignIn(
      'google',
      { sub: 'g-app' },
      { returnTo: 'sampledge://social', codeChallenge: challenge },
    );
    expect(r.location.startsWith('sampledge://social#social=')).toBe(true);
    const code = hashParam(r.location, 'social')!;
    expect((await exchange(code, randomBytes(32).toString('base64url'))).status).toBe(401);
    const r2 = await socialSignIn(
      'google',
      { sub: 'g-app' },
      { returnTo: 'sampledge://social', codeChallenge: challenge },
    );
    expect((await exchange(hashParam(r2.location, 'social')!, verifier)).body.kind).toBe('signup');
  });

  it('rejects a token for another app or a replayed nonce', async () => {
    tokenTweaks = { aud: 'someone-else' };
    const a = await socialSignIn('google', { sub: 'g-maya' });
    expect(decodeURIComponent(hashParam(a.location, 'social_error') ?? '')).toContain(
      'didn’t verify',
    );
    tokenTweaks = { nonce: 'stale' };
    const b = await socialSignIn('google', { sub: 'g-maya' });
    expect(hashParam(b.location, 'social_error')).toContain('match');
    tokenTweaks = {};
    const cancelled = await fetch(
      `${h.url}/v1/auth/social/callback?error=access_denied&state=nope`,
      {
        redirect: 'manual',
      },
    );
    expect(hashParam(cancelled.headers.get('location')!, 'social_error')).toContain('expired');
  });

  it('super admins see health, can hide and reorder; others can’t', async () => {
    expect((await api(h, 'GET', '/v1/platform/social', { token: ravi.accessToken })).status).toBe(
      403,
    );
    const o = await api<PlatformSocialOverview>(h, 'GET', '/v1/platform/social?fresh=1', {
      token: owner.accessToken,
    });
    expect(o.status).toBe(200);
    expect(o.body.redirectUri).toMatch(/\/api\/v1\/auth\/social\/callback$/);
    const google = o.body.providers.find((p) => p.id === 'google')!;
    expect(google.signIns30d).toBeGreaterThan(0);
    expect(o.body.recentErrors.length).toBeGreaterThan(0);
    const put = await api(h, 'PUT', '/v1/platform/social/overrides', {
      token: owner.accessToken,
      body: { hidden: ['x'], order: ['linkedin', 'google'] },
    });
    expect(put.status).toBe(200);
    const pub = await api<SocialProvidersResponse>(h, 'GET', '/v1/auth/social/providers');
    expect(pub.body.providers.map((p) => p.id)).toEqual(['linkedin', 'google']);
    await api(h, 'PUT', '/v1/platform/social/overrides', {
      token: owner.accessToken,
      body: { hidden: [], order: [] },
    });
  });

  it('super admins see the sign-in log and who has which provider linked; others can’t', async () => {
    expect(
      (await api(h, 'GET', '/v1/platform/social/events', { token: ravi.accessToken })).status,
    ).toBe(403);
    expect(
      (await api(h, 'GET', '/v1/platform/social/identities', { token: ravi.accessToken })).status,
    ).toBe(403);
    const all = await api<PlatformSocialEventsResponse>(h, 'GET', '/v1/platform/social/events', {
      token: owner.accessToken,
    });
    expect(all.status).toBe(200);
    expect(all.body.events.some((e) => e.result === 'failure')).toBe(true);
    const mayas = await api<PlatformSocialEventsResponse>(
      h,
      'GET',
      '/v1/platform/social/events?q=maya%40gmail&result=signup',
      { token: owner.accessToken },
    );
    expect(mayas.body.events.length).toBeGreaterThan(0);
    for (const e of mayas.body.events) {
      expect(e.result).toBe('signup');
      expect(e.person?.email).toBe('maya@gmail.test');
      expect(e.person?.space).toBe('SampConnect Network');
    }
    const page = await api<PlatformSocialEventsResponse>(
      h,
      'GET',
      '/v1/platform/social/events?limit=1',
      { token: owner.accessToken },
    );
    expect(page.body.events).toHaveLength(1);
    expect(page.body.next).not.toBeNull();
    const links = await api<PlatformLinkedIdentitiesResponse>(
      h,
      'GET',
      '/v1/platform/social/identities?q=maya',
      { token: owner.accessToken },
    );
    expect(links.status).toBe(200);
    expect(links.body.identities.map((i) => i.provider)).toContain('linkedin');
    expect(links.body.identities.every((i) => i.person?.userId === maya.user.userId)).toBe(true);
    // A search string is text, never a pattern.
    const odd = await api(h, 'GET', '/v1/platform/social/identities?q=.*%28', {
      token: owner.accessToken,
    });
    expect(odd.status).toBe(200);
  });

  it('a provider turned off on the server disappears within the cache window and can’t be used', async () => {
    idps = idps.map((p) => (p.alias === 'x' ? { ...p, enabled: false } : p));
    await api(h, 'GET', '/v1/platform/social?fresh=1', { token: owner.accessToken });
    const pub = await api<SocialProvidersResponse>(h, 'GET', '/v1/auth/social/providers');
    expect(pub.body.providers.map((p) => p.id)).not.toContain('x');
    expect((await socialSignIn('x', { sub: 'x-tom' })).status).toBe(404);
    // Accounts stay; existing links stay.
    const mine = await api<MyIdentitiesResponse>(h, 'GET', '/v1/me/identities', {
      token: maya.accessToken,
    });
    expect(mine.status).toBe(200);
  });

  it('keeps showing the last good list if the server can’t be reached', async () => {
    const saved = idps;
    idps = null as never; // the admin endpoint now answers with junk
    const o = await api<PlatformSocialOverview>(h, 'GET', '/v1/platform/social?fresh=1', {
      token: owner.accessToken,
    });
    expect(o.body.listError).toBeTruthy();
    expect(o.body.providers.map((p) => p.id)).toEqual(['google', 'linkedin']);
    idps = saved;
  });
});

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = netServer();
    s.listen(0, '127.0.0.1', () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => resolve(p));
    });
  });
}
