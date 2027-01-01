import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { createLocalJWKSet, jwtVerify } from 'jose';
import { MongoClient } from 'mongodb';
import type {
  AppClientSecret,
  AppLaunch,
  AppTestResult,
  ApplicationAdmin,
  ApplicationsAdmin,
  MyApplications,
  Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let other: Session;
let slug: string;
let app: ApplicationAdmin;
let secret: AppClientSecret;
const WEB = 'http://web.test';
const REDIRECT = 'https://sampforce.example.com/auth/callback';

const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
};

/** GET without following redirects; returns the Location. */
const location = async (path: string) => {
  const r = await fetch(h.url + path, { redirect: 'manual' });
  return { status: r.status, location: r.headers.get('location') ?? '' };
};

const authorize = async (clientId: string, challenge: string, extra = '') =>
  location(
    `/oidc/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(REDIRECT)}&response_type=code&scope=openid%20profile%20email%20offline_access&state=xyz&nonce=n-1&code_challenge=${challenge}&code_challenge_method=S256${extra}`,
  );

const form = (body: Record<string, string>, basic?: [string, string]) =>
  fetch(h.url + '/oidc/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      ...(basic
        ? { authorization: `Basic ${Buffer.from(`${basic[0]}:${basic[1]}`).toString('base64')}` }
        : {}),
    },
    body: new URLSearchParams(body).toString(),
  }).then(async (r) => ({ status: r.status, body: (await r.json()) as Record<string, string> }));

/** Runs the whole single sign-on for `who`; returns the code. */
const signIn = async (who: Session, verifierChallenge = pkce()) => {
  const a = await authorize(secret.clientId, verifierChallenge.challenge);
  expect(a.status).toBe(302);
  const rid = new URL(a.location).searchParams.get('rid')!;
  expect(a.location.startsWith(`${WEB}/oidc/continue?rid=`)).toBe(true);
  const ok = await api<{ redirect: string }>(h, 'POST', `/v1/oidc/requests/${rid}/approve`, {
    token: who.accessToken,
  });
  return { ...ok, ...verifierChallenge };
};

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: WEB });
  const t = await registerTenant(h);
  owner = t.session;
  slug = t.slug;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, slug, 'Mia Chen');
  other = (await registerTenant(h, 'Other Co')).session;
});
afterAll(() => h.close());

describe('My Applications registry', () => {
  it('starts every workspace with the ten Samp apps, none falsely connected', async () => {
    const r = await api<MyApplications>(h, 'GET', '/v1/apps', { token: owner.accessToken });
    expect(r.status).toBe(200);
    const names = r.body.apps.map((a) => a.name).sort();
    expect(names).toEqual(
      [
        'MADP',
        'Samp360 DIY',
        'SampBidx',
        'SampBuzz',
        'SampCode',
        'SampConnect',
        'SampCrew',
        'SampForce',
        'SampTrek',
        'Talk2Tax',
      ].sort(),
    );
    for (const a of r.body.apps)
      expect(a.status).toBe(a.name === 'SampConnect' ? 'connected' : 'not_connected');
    expect(r.body.categories.length).toBeGreaterThanOrEqual(8);
    expect(r.body.canManage).toBe(true);
    // Seeding happens once: a second read doesn't duplicate.
    const again = await api<MyApplications>(h, 'GET', '/v1/apps', { token: ravi.accessToken });
    // MADP starts for admins only.
    expect(again.body.apps).toHaveLength(9);
    expect(again.body.apps.map((a) => a.name)).not.toContain('MADP');
    expect(again.body.canManage).toBe(false);
  });

  it('gives a workspace from before the newer apps once, and never brings back a deleted one', async () => {
    const old = (await registerTenant(h, 'Older Co')).session;
    const read = async () =>
      (await api<MyApplications>(h, 'GET', '/v1/apps', { token: old.accessToken })).body.apps;
    await read();
    const mongo = new MongoClient(h.mongoUrl);
    const db = mongo.db(h.dbName);
    const tenantId = old.tenant.tenantId;
    await db.collection('applications').deleteMany({ tenantId, seedKey: 'samp360diy' });
    // This company had made its own MADP entry by hand: it stays, and no second one comes.
    await db
      .collection<{ seedKey: string | null }>('applications')
      .updateOne({ tenantId, seedKey: 'madp' } as never, { $set: { seedKey: null } });
    await db.collection('app_hub_state').updateOne({ tenantId }, { $unset: { later: '' } });
    await Promise.all([read(), read()]);
    const names = (await read()).map((a) => a.name);
    expect(names.filter((n) => n === 'Samp360 DIY')).toHaveLength(1);
    expect(names.filter((n) => n === 'MADP')).toHaveLength(1);
    await db.collection('applications').deleteMany({ tenantId, seedKey: 'samp360diy' });
    expect((await read()).map((a) => a.name)).not.toContain('Samp360 DIY');
    await mongo.close();
  });

  it('only the owner (or delegated super admins) manage applications', async () => {
    const r = await api(h, 'GET', '/v1/admin/apps', { token: ravi.accessToken });
    expect(r.status).toBe(403);
    const c = await api(h, 'POST', '/v1/admin/apps', {
      token: ravi.accessToken,
      body: { name: 'Sneaky', authType: 'login_page' },
    });
    expect(c.status).toBe(403);
  });

  it('adds an application with single sign-on and a one-time client secret', async () => {
    const list = await api<ApplicationsAdmin>(h, 'GET', '/v1/admin/apps', {
      token: owner.accessToken,
    });
    expect(list.body.issuer).toBe(`${WEB}/api/oidc`);
    const sf = list.body.apps.find((a) => a.identifier === 'sampforce')!;
    const r = await api<ApplicationAdmin>(h, 'PUT', `/v1/admin/apps/${sf.id}`, {
      token: owner.accessToken,
      body: {
        name: 'SampForce',
        description: 'CRM & lead management',
        logo: '/apps/sampforce.svg',
        categoryId: sf.categoryId,
        authType: 'oidc',
        environments: {
          production: {
            websiteUrl: 'https://sampforce.example.com',
            loginUrl: '',
            apiEndpoint: '',
          },
        },
        oidc: { publicClient: false, redirectUris: [REDIRECT] },
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.oidc!.clientId).toMatch(/^sc_/);
    expect(r.body.status).toBe('config_required'); // no secret yet
    const s = await api<AppClientSecret>(h, 'POST', `/v1/admin/apps/${sf.id}/oidc/secret`, {
      token: owner.accessToken,
    });
    expect(s.status).toBe(201);
    secret = s.body;
    const after = await api<ApplicationsAdmin>(h, 'GET', '/v1/admin/apps', {
      token: owner.accessToken,
    });
    app = after.body.apps.find((a) => a.id === sf.id)!;
    expect(app.oidc!.hasSecret).toBe(true);
    expect(JSON.stringify(after.body)).not.toContain(secret.clientSecret);
    // Set up but never signed in through SampConnect: not "connected" yet.
    expect(app.status).toBe('pending');
  });

  it('refuses unsafe addresses', async () => {
    const r = await api(h, 'POST', '/v1/admin/apps', {
      token: owner.accessToken,
      body: { name: 'Bad', authType: 'oidc', oidc: { redirectUris: ['javascript:alert(1)'] } },
    });
    expect(r.status).toBe(400);
  });
});

describe('Single sign-on (OpenID Connect)', () => {
  it('publishes discovery and keys', async () => {
    const d = (await (
      await fetch(`${h.url}/oidc/.well-known/openid-configuration`)
    ).json()) as Record<string, unknown>;
    expect(d.issuer).toBe(`${WEB}/api/oidc`);
    expect(d.code_challenge_methods_supported).toEqual(['S256']);
    const k = (await (await fetch(`${h.url}/oidc/jwks`)).json()) as {
      keys: { kty: string; d?: string }[];
    };
    expect(k.keys[0]!.kty).toBe('EC');
    expect(k.keys[0]!.d).toBeUndefined();
  });

  it('requires PKCE and an exact redirect address', async () => {
    const noPkce = await location(
      `/oidc/authorize?client_id=${secret.clientId}&redirect_uri=${encodeURIComponent(REDIRECT)}&response_type=code&scope=openid`,
    );
    expect(new URL(noPkce.location).searchParams.get('error')).toBe('invalid_request');
    const badRedirect = await location(
      `/oidc/authorize?client_id=${secret.clientId}&redirect_uri=${encodeURIComponent('https://evil.example.com/cb')}&response_type=code&scope=openid&code_challenge=${pkce().challenge}&code_challenge_method=S256`,
    );
    expect(badRedirect.location).toBe(`${WEB}/oidc/continue?error=bad_redirect`);
  });

  it('signs a member in with one approval, and the code works once with the right verifier', async () => {
    const r = await signIn(ravi);
    expect(r.status).toBe(201);
    const back = new URL(r.body.redirect);
    expect(back.origin + back.pathname).toBe(REDIRECT);
    expect(back.searchParams.get('state')).toBe('xyz');
    expect(back.searchParams.get('iss')).toBe(`${WEB}/api/oidc`);
    const code = back.searchParams.get('code')!;

    const wrong = await form(
      {
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT,
        code_verifier: pkce().verifier,
      },
      [secret.clientId, secret.clientSecret],
    );
    expect(wrong.body.error).toBe('invalid_grant');
    // The failed attempt used the code up.
    const r2 = await signIn(ravi);
    const code2 = new URL(r2.body.redirect).searchParams.get('code')!;
    const badSecret = await form(
      {
        grant_type: 'authorization_code',
        code: code2,
        redirect_uri: REDIRECT,
        code_verifier: r2.verifier,
      },
      [secret.clientId, 'nope'],
    );
    expect(badSecret.status).toBe(401);
    const r3 = await signIn(ravi);
    const code3 = new URL(r3.body.redirect).searchParams.get('code')!;
    const tok = await form(
      {
        grant_type: 'authorization_code',
        code: code3,
        redirect_uri: REDIRECT,
        code_verifier: r3.verifier,
      },
      [secret.clientId, secret.clientSecret],
    );
    expect(tok.status).toBe(200);
    expect(tok.body.token_type).toBe('Bearer');
    const replay = await form(
      {
        grant_type: 'authorization_code',
        code: code3,
        redirect_uri: REDIRECT,
        code_verifier: r3.verifier,
      },
      [secret.clientId, secret.clientSecret],
    );
    expect(replay.body.error).toBe('invalid_grant');

    const jwks = createLocalJWKSet((await (await fetch(`${h.url}/oidc/jwks`)).json()) as never);
    const { payload } = await jwtVerify(tok.body.id_token!, jwks, {
      issuer: `${WEB}/api/oidc`,
      audience: secret.clientId,
    });
    expect(payload.sub).toBe(ravi.user.userId);
    expect(payload.nonce).toBe('n-1');
    expect(payload.email).toBe(ravi.user.email);
    expect(payload.email_verified).toBe(true);
    expect(payload.org_id).toBe(ravi.tenant.tenantId);

    const ui = await fetch(`${h.url}/oidc/userinfo`, {
      headers: { authorization: `Bearer ${tok.body.access_token}` },
    });
    expect(ui.status).toBe(200);
    expect(((await ui.json()) as { name: string }).name).toBe('Ravi Kumar');

    // Refresh rotation: the new token works, the old one ends the whole family.
    const ref = await form(
      { grant_type: 'refresh_token', refresh_token: tok.body.refresh_token! },
      [secret.clientId, secret.clientSecret],
    );
    expect(ref.status).toBe(200);
    expect(ref.body.refresh_token).not.toBe(tok.body.refresh_token);
    const reuse = await form(
      { grant_type: 'refresh_token', refresh_token: tok.body.refresh_token! },
      [secret.clientId, secret.clientSecret],
    );
    expect(reuse.body.error).toBe('invalid_grant');
    const killed = await form(
      { grant_type: 'refresh_token', refresh_token: ref.body.refresh_token! },
      [secret.clientId, secret.clientSecret],
    );
    expect(killed.body.error).toBe('invalid_grant');
  });

  it('shows Connected only after that real sign-in', async () => {
    const r = await api<MyApplications>(h, 'GET', '/v1/apps', { token: ravi.accessToken });
    const sf = r.body.apps.find((a) => a.id === app.id)!;
    expect(sf.status).toBe('connected');
    const launch = await api<AppLaunch>(h, 'POST', `/v1/apps/${app.id}/launch`, {
      token: ravi.accessToken,
    });
    expect(launch.status).toBe(201);
    expect(launch.body.mode).toBe('sso');
    expect(launch.body.url).toBe('https://sampforce.example.com');
  });

  it('keeps people of another workspace out', async () => {
    const a = await authorize(secret.clientId, pkce().challenge);
    const rid = new URL(a.location).searchParams.get('rid')!;
    const r = await api<{ error: { details: { reason: string } } }>(
      h,
      'POST',
      `/v1/oidc/requests/${rid}/approve`,
      { token: other.accessToken },
    );
    expect(r.status).toBe(403);
    expect(r.body.error.details.reason).toBe('wrong_workspace');
  });

  it('enforces per-app access on the server: hidden, launch refused, sign-in refused, sessions ended', async () => {
    // Ravi has a live session with the app.
    const s = await signIn(ravi);
    const code = new URL(s.body.redirect).searchParams.get('code')!;
    const tok = await form(
      { grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: s.verifier },
      [secret.clientId, secret.clientSecret],
    );
    expect(tok.status).toBe(200);
    const r = await api<ApplicationAdmin>(h, 'PUT', `/v1/admin/apps/${app.id}/access`, {
      token: owner.accessToken,
      body: { mode: 'selected', userIds: [mia.user.userId] },
    });
    expect(r.status).toBe(200);
    expect(r.body.coveredCount).toBe(2); // Mia + the owner
    const list = await api<MyApplications>(h, 'GET', '/v1/apps', { token: ravi.accessToken });
    expect(list.body.apps.find((a) => a.id === app.id)).toBeUndefined();
    const launch = await api(h, 'POST', `/v1/apps/${app.id}/launch`, { token: ravi.accessToken });
    expect(launch.status).toBe(404);
    const denied = await signIn(ravi);
    expect(new URL(denied.body.redirect).searchParams.get('error')).toBe('access_denied');
    const ref = await form(
      { grant_type: 'refresh_token', refresh_token: tok.body.refresh_token! },
      [secret.clientId, secret.clientSecret],
    );
    expect(ref.body.error).toBe('invalid_grant');
    const miaList = await api<MyApplications>(h, 'GET', '/v1/apps', { token: mia.accessToken });
    expect(miaList.body.apps.find((a) => a.id === app.id)).toBeDefined();
    const blocked = await api(h, 'PUT', `/v1/admin/apps/${app.id}/access`, {
      token: owner.accessToken,
      body: { mode: 'everyone', blockedUserIds: [owner.user.userId] },
    });
    expect(blocked.status).toBe(400);
  });

  it('hands a phone-app launch over once, through an httpOnly cookie for that app only', async () => {
    const l = await api<AppLaunch>(h, 'POST', `/v1/apps/${app.id}/launch`, {
      token: mia.accessToken,
      body: { handoff: true },
    });
    expect(l.body.url.startsWith(`${WEB}/oidc/handoff#h=`)).toBe(true);
    const code = l.body.url.split('#h=')[1]!;
    const red = await fetch(`${h.url}/oidc/handoff`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ h: code }),
    });
    expect(red.status).toBe(200);
    const cookie = red.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/oidc/);
    const again = await fetch(`${h.url}/oidc/handoff`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ h: code }),
    });
    expect(again.status).toBe(404);
    const a = await authorize(secret.clientId, pkce().challenge);
    const rid = new URL(a.location).searchParams.get('rid')!;
    const ok = await fetch(`${h.url}/oidc/requests/${rid}/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookie.split(';')[0]! },
      body: '{}',
    });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { redirect: string };
    expect(new URL(body.redirect).searchParams.get('code')).toBeTruthy();
  });

  it('signs out of one app, revoking its sessions', async () => {
    const s = await signIn(mia);
    const code = new URL(s.body.redirect).searchParams.get('code')!;
    const tok = await form(
      { grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: s.verifier },
      [secret.clientId, secret.clientSecret],
    );
    const out = await api<{ revoked: number }>(h, 'POST', `/v1/apps/${app.id}/sign-out`, {
      token: mia.accessToken,
    });
    expect(out.body.revoked).toBeGreaterThan(0);
    const ref = await form(
      { grant_type: 'refresh_token', refresh_token: tok.body.refresh_token! },
      [secret.clientId, secret.clientSecret],
    );
    expect(ref.body.error).toBe('invalid_grant');
  });
});

describe('Other sign-in types, tests and history', () => {
  it('a sign-in page app is honest about not being single sign-on', async () => {
    const c = await api<ApplicationAdmin>(h, 'POST', '/v1/admin/apps', {
      token: owner.accessToken,
      body: {
        name: 'Research Portal',
        authType: 'login_page',
        environments: {
          production: {
            websiteUrl: 'https://portal.example.com',
            loginUrl: 'https://portal.example.com/login',
          },
        },
      },
    });
    expect(c.status).toBe(201);
    expect(c.body.status).toBe('auth_required');
    const l = await api<AppLaunch>(h, 'POST', `/v1/apps/${c.body.id}/launch`, {
      token: ravi.accessToken,
    });
    expect(l.body.mode).toBe('login_page');
    expect(l.body.url).toBe('https://portal.example.com/login');
    expect(l.body.note).toMatch(/doesn’t support single sign-on/);
  });

  it('Test connection reports a real failure', async () => {
    const c = await api<ApplicationAdmin>(h, 'POST', '/v1/admin/apps', {
      token: owner.accessToken,
      body: {
        name: 'Gone',
        authType: 'login_page',
        environments: { production: { websiteUrl: 'http://127.0.0.1:59999/' } },
      },
    });
    const t = await api<AppTestResult>(h, 'POST', `/v1/admin/apps/${c.body.id}/test`, {
      token: owner.accessToken,
    });
    expect(t.body.ok).toBe(false);
    expect(t.body.status).toBe('error');
    expect(t.body.checks[0]!.detail).toMatch(/refused/);
  });

  it('records access history, including refusals', async () => {
    const r = await api<{ kind: string }[]>(h, 'GET', `/v1/admin/apps/activity?appId=${app.id}`, {
      token: owner.accessToken,
    });
    const kinds = new Set(r.body.map((x) => x.kind));
    for (const k of [
      'opened',
      'approved',
      'signed_in',
      'sign_in_failed',
      'token_reuse',
      'denied',
      'access_changed',
      'signed_out',
    ])
      expect(kinds.has(k)).toBe(true);
  });

  it('favourites and order are per person', async () => {
    const r = await api<MyApplications>(h, 'PUT', '/v1/apps/prefs', {
      token: mia.accessToken,
      body: { favourite: { appId: app.id, on: true }, order: [app.id] },
    });
    expect(r.body.apps[0]!.id).toBe(app.id);
    expect(r.body.apps[0]!.favourite).toBe(true);
    const ravis = await api<MyApplications>(h, 'GET', '/v1/apps', { token: ravi.accessToken });
    expect(ravis.body.apps.some((a) => a.favourite)).toBe(false);
  });

  it('delete removes the entry and disconnect clears single sign-on', async () => {
    const d = await api<ApplicationAdmin>(h, 'POST', `/v1/admin/apps/${app.id}/disconnect`, {
      token: owner.accessToken,
    });
    expect(d.body.oidc).toBeNull();
    expect(d.body.status).toBe('not_connected');
    const self = (
      await api<ApplicationsAdmin>(h, 'GET', '/v1/admin/apps', { token: owner.accessToken })
    ).body.apps.find((a) => a.authType === 'self')!;
    expect(
      (await api(h, 'DELETE', `/v1/admin/apps/${self.id}`, { token: owner.accessToken })).status,
    ).toBe(400);
    expect(
      (await api(h, 'DELETE', `/v1/admin/apps/${app.id}`, { token: owner.accessToken })).status,
    ).toBe(200);
    const list = await api<MyApplications>(h, 'GET', '/v1/apps', { token: owner.accessToken });
    expect(list.body.apps.find((a) => a.id === app.id)).toBeUndefined();
  });
});
