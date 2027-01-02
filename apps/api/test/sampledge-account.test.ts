import { createHash, generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  InvitationPreview,
  InvitedMember,
  MyIdentitiesResponse,
  SampledgeOutcome,
  Session,
  SocialProvidersResponse,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { SafetyGate } from '../src/safety/gate.js';
import { base32Decode, hotp, totpStep } from '../src/auth/totp.js';
import { signRequest } from '../src/master/signing.js';
import {
  identityAccountsSchema,
  identityStateResultSchema,
  manifestSchema,
  oidcSaveResultSchema,
  oidcStatusSchema,
  trialStartResultSchema,
} from './master-contract/index.js';
import {
  activate,
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** One Sampledge account for every Samp app (docs/sampledge-account.md), with a stand-in server. */
const WEB = 'https://sc.example.test';
const EVENT = 'http://schemas.openid.net/event/backchannel-logout';
const PASSWORD = 'correct horse battery staple';
const MEMBER_PASSWORD = 'temporary password 123';
const master = generateKeyPairSync('ed25519');

let h: Harness;
let boss: Session;
let idp: Server;
let issuer: string;
let key: CryptoKey;
let other: CryptoKey;
let jwk: JWK;
let smtp: SMTPServer;
const inbox: { to: string; raw: string }[] = [];
const codes = new Map<string, { challenge: string; claims: object }>();

const db = () => h.app.get(TenantDb);
const find = <T = Record<string, unknown>>(c: string, q: object) =>
  db().raw.collection(c).find(q).toArray() as unknown as Promise<T[]>;

async function call<T>(method: string, route: string, scope: string, body?: unknown, status = 200) {
  const path = `/v1/master/v1${route}`;
  const token = signRequest({
    privateKey: master.privateKey,
    keyId: 'k_test',
    app: 'sampconnect',
    actor: { id: 'm1', name: 'Olive Owner' },
    scope,
    method,
    path: `/api${path}`,
    body: body === undefined ? '' : JSON.stringify(body),
  });
  const r = await api<T>(h, method, path, { token, ...(body === undefined ? {} : { body }) });
  expect(r.status, `${route}: ${JSON.stringify(r.body)}`).toBe(status);
  return r.body;
}
const connectServer = async (o: object = {}) =>
  oidcSaveResultSchema.parse(
    await call('POST', '/oidc', 'settings.oidc.write', {
      baseVersion: oidcStatusSchema.parse(await call('GET', '/oidc', 'settings.oidc.read')).version,
      settings: {
        enabled: true,
        issuer,
        clientId: 'sampconnect',
        clientSecret: 'kc-secret',
        buttons: [],
        newAccounts: 'off',
        ...o,
      },
    }),
  );
const lookUp = async (sub: string, email: string | null, iss = issuer) =>
  identityAccountsSchema.parse(
    await call('POST', '/identity/find', 'identity.read', { issuer: iss, sub, email }),
  ).accounts;
const setState = async (sub: string, active: boolean, at: Date) =>
  identityStateResultSchema.parse(
    await call('POST', '/identity/state', 'identity.write', { issuer, sub, active, at }),
  ).accounts;

interface Person {
  sub: string;
  email?: string;
  verified?: boolean;
  sid?: string;
}
/** The identity server signs the person in and sends the browser back. */
async function comeBack(authorize: string, p: Person) {
  const q = new URL(authorize).searchParams;
  const code = randomBytes(12).toString('hex');
  codes.set(code, {
    challenge: q.get('code_challenge')!,
    claims: {
      nonce: q.get('nonce'),
      sub: p.sub,
      name: 'Sam Person',
      ...(p.sid ? { sid: p.sid } : {}),
      ...(p.email ? { email: p.email, email_verified: p.verified ?? true } : {}),
    },
  });
  const cb = new URL(q.get('redirect_uri')!);
  const r = await fetch(`${h.url}${cb.pathname.replace('/api', '')}?code=${code}&state=${q.get('state')}`, { redirect: 'manual' }); // prettier-ignore
  expect(r.status).toBe(302);
  return new URL(r.headers.get('location')!);
}
const totp = (b32: string, steps = 0) => hotp(base32Decode(b32), totpStep() + steps);
const secret = () => randomBytes(32).toString('base64url');
const s256 = (v: string) => createHash('sha256').update(v).digest('base64url');
async function begin(verifier: string, more: Record<string, string> = {}) {
  const qs = new URLSearchParams({ deviceId: device().deviceId, codeChallenge: s256(verifier), ...more }); // prettier-ignore
  const r = await fetch(`${h.url}/v1/auth/sampledge/start?${qs}`, { redirect: 'manual' });
  expect(r.status, r.status === 302 ? '' : await r.clone().text()).toBe(302);
  return r.headers.get('location')!;
}
const hash = (u: URL, k: string) => new URLSearchParams(u.hash.slice(1)).get(k);
const exchange = (code: string, codeVerifier?: string) =>
  api<SampledgeOutcome>(h, 'POST', '/v1/auth/social/exchange', { body: { code, codeVerifier } });
async function arrive(p: Person): Promise<SampledgeOutcome | { kind: 'error'; message: string }> {
  const v = secret();
  const back = await comeBack(await begin(v), p);
  expect(`${back.origin}${back.pathname}`).toBe(`${WEB}/sampledge`);
  const code = hash(back, 'social');
  if (!code) return { kind: 'error', message: hash(back, 'social_error')! };
  const x = await exchange(code, v);
  expect(x.status, JSON.stringify(x.body)).toBe(200);
  return x.body;
}
async function signedIn(p: Person) {
  const o = await arrive(p);
  if (o.kind !== 'session') throw new Error(JSON.stringify(o));
  return o;
}
const login = (email: string, password: string, tenantSlug = '') =>
  api<Session & { error?: { message: string } }>(h, 'POST', '/v1/auth/login', {
    body: { ...(tenantSlug ? { tenantSlug } : {}), email, password, device: device() },
  });
const me = async (s: { accessToken: string }) =>
  (await api(h, 'GET', '/v1/me/identities', { token: s.accessToken })).status;
const logoutToken = (claims: object, o: { aud?: string; key?: CryptoKey; age?: number } = {}) =>
  new SignJWT({ events: { [EVENT]: {} }, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1', typ: 'logout+jwt' })
    .setIssuer(issuer)
    .setAudience(o.aud ?? 'sampconnect')
    .setIssuedAt(Math.floor(Date.now() / 1000) - (o.age ?? 0))
    .setJti(randomUUID())
    .sign(o.key ?? key);
const backchannel = async (token: string) =>
  (
    await fetch(`${h.url}/v1/auth/sampledge/backchannel-logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ logout_token: token }),
    })
  ).status;
/** A workspace with its owner (email never confirmed) and one invited member (confirmed). */
async function workspace(name: string) {
  const t = await registerTenant(h, name);
  const member = await inviteAndLogin(h, t.session, t.slug, `${name} Member`);
  // Once email is set up, the test helper does not open the emailed link.
  await db()
    .raw.collection('users')
    .updateOne({ _id: member.user.userId as never }, { $set: { emailVerifiedAt: new Date() } });
  return { ...t, member, ownerEmail: t.session.user.email, email: member.user.email };
}

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  key = pair.privateKey as CryptoKey;
  other = (await generateKeyPair('RS256')).privateKey as CryptoKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  idp = createServer((req, res) => {
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.url === '/realms/sampledge/.well-known/openid-configuration')
      return json(200, {
        issuer,
        authorization_endpoint: `${issuer}/auth`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/certs`,
        end_session_endpoint: `${issuer}/logout`,
      });
    if (req.url === '/realms/sampledge/certs') return json(200, { keys: [jwk] });
    if (req.url !== '/realms/sampledge/token') return json(404, {});
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const f = new URLSearchParams(raw);
      const c = codes.get(f.get('code')!);
      codes.delete(f.get('code')!);
      if (!c || s256(f.get('code_verifier')!) !== c.challenge)
        return json(400, { error: 'invalid_grant' });
      void new SignJWT({ ...c.claims })
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(issuer)
        .setAudience('sampconnect')
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(key)
        .then((id_token) => json(200, { access_token: 'x', token_type: 'Bearer', id_token }));
    });
  });
  await new Promise<void>((r) => idp.listen(0, '127.0.0.1', r));
  issuer = `http://127.0.0.1:${(idp.address() as AddressInfo).port}/realms/sampledge`;
  smtp = new SMTPServer({
    authOptional: true,
    hideSTARTTLS: true,
    onData: (stream, s, cb) => {
      let raw = '';
      stream.on('data', (d: Buffer) => (raw += d.toString()));
      stream.on('end', () => {
        for (const r of s.envelope.rcptTo) inbox.push({ to: r.address, raw });
        cb();
      });
    },
  });
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  h = await startHarness({
    PUBLIC_WEB_URL: WEB,
    SAMPLEDGE_WEBSITE_URL: 'https://www.example.test',
    PUBLIC_API_URL: `${WEB}/api`,
    MASTER_CONSOLE_KEYS: `k_test=${master.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}`,
  });
  boss = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, boss, 'owner');
}, 120_000);
afterAll(async () => {
  await h?.close();
  idp?.close();
  smtp?.close();
});

describe('one Sampledge account', () => {
  it('changes nothing until the identity server is connected', async () => {
    const screen = () => api<SocialProvidersResponse>(h, 'GET', '/v1/auth/social/providers');
    expect((await screen()).body).toMatchObject({ enabled: false, sampledge: false });
    const start = await fetch(`${h.url}/v1/auth/sampledge/start`, { redirect: 'manual' });
    expect(start.status).toBe(404);
    await call('POST', '/identity/find', 'identity.read', { issuer, sub: 'x', email: null }, 400);

    // Another server than Sampledge's keeps the earlier rules.
    expect(await connectServer({ newAccounts: 'create' })).toMatchObject({ outcome: 'applied' });
    expect((await screen()).body).toMatchObject({ sampledge: false, signUp: true });
    const r = await connectServer();
    expect(r, r.message).toMatchObject({ outcome: 'applied', status: { live: true } });
    expect((await screen()).body).toMatchObject({
      enabled: true,
      sampledge: true,
      signUp: false,
      providers: [],
      otherLabel: null,
    });
    const m = manifestSchema.parse(await call('GET', '/manifest', 'connection'));
    expect(m.identity).toEqual({
      readScope: 'identity.read',
      writeScope: 'identity.write',
      startUrl: `${WEB}/sampledge`,
      backchannelUrl: `${WEB}/api/v1/auth/sampledge/backchannel-logout`,
    });
  });

  it('links a confirmed email once, also from two tabs, and keeps the password', async () => {
    const w = await workspace('Alpha');
    const p = { sub: 'alpha', email: w.email };
    expect(await lookUp('alpha', w.email)).toMatchObject([
      { client: { id: w.session.tenant.tenantId, name: 'Alpha' }, status: 'active', linked: false },
    ]);
    expect(await find('social_identities', { subject: 'alpha' })).toHaveLength(0);
    const two = await Promise.all([arrive(p), arrive(p)]);
    for (const o of two) expect(o).toMatchObject({ kind: 'session' });
    expect(await find('social_identities', { subject: 'alpha' })).toHaveLength(1);
    expect(await signedIn({ sub: 'alpha', email: 'new@mail.test' })).toMatchObject({
      linked: false,
      session: { user: { userId: w.member.user.userId, email: w.email } },
    });
    expect((await login(w.email, MEMBER_PASSWORD)).status).toBe(200);
    const log = await find('audit_logs', { actorId: w.member.user.userId, action: 'auth.identity_linked' }); // prettier-ignore
    expect(log).toMatchObject([{ metadata: { provider: 'sampledge', how: 'email' } }]);
    // Somebody else's Sampledge account with the same email finds nothing to take.
    expect(await arrive({ sub: 'alpha-2', email: w.email })).toMatchObject({ kind: 'no_access' });
  });

  it('asks once for the password when the email was never confirmed here', async () => {
    const w = await workspace('Beta');
    const p = { sub: 'beta', email: w.ownerEmail };
    const o = await arrive(p);
    expect(o).toMatchObject({
      kind: 'confirm',
      email: w.ownerEmail,
      hasPassword: true,
      workspace: { slug: w.slug, name: 'Beta' },
    });
    if (o.kind !== 'confirm') return;
    const confirm = (password: string) =>
      api<SampledgeOutcome>(h, 'POST', '/v1/auth/sampledge/confirm', {
        body: { ticket: o.ticket, slug: w.slug, password, device: device() },
      });
    expect((await confirm('not the password')).status).toBe(401);
    expect(await find('social_identities', { subject: 'beta' })).toHaveLength(0);
    expect((await confirm(PASSWORD)).body).toMatchObject({ kind: 'session', linked: true });
    expect(await signedIn(p)).toMatchObject({ linked: false });
    // An email the identity server did not confirm opens nothing.
    expect(await arrive({ sub: 'beta-2', email: w.email, verified: false })).toMatchObject({
      kind: 'no_access',
      email: null,
    });
  });

  it('creates nothing for somebody new, and can be connected after the old sign-in', async () => {
    const before = await db().raw.collection('users').countDocuments();
    const o = await arrive({ sub: 'gamma', email: 'gamma@home.test' });
    expect(o).toMatchObject({
      kind: 'no_access',
      registerUrl: 'https://www.example.test/register?product=sampconnect',
    });
    expect(await db().raw.collection('users').countDocuments()).toBe(before);
    expect(await lookUp('gamma', 'gamma@home.test')).toEqual([]);
    if (o.kind !== 'no_access') return;
    const w = await workspace('Gamma');
    const claim = (ticket: string, s: Session, fromSettings = false) =>
      api(h, 'POST', '/v1/me/identities/sampledge/claim', {
        token: s.accessToken,
        body: { ticket, fromSettings },
      });
    // Not by a Console Admin.
    expect((await claim(o.ticket, boss)).status).toBe(403);
    const again = await arrive({ sub: 'gamma', email: 'gamma@home.test' });
    const ticket = again.kind === 'no_access' ? again.ticket : '';
    // In a link somebody sent, it connects nothing.
    expect((await claim(ticket, w.member, true)).status).toBe(403);
    expect((await claim(ticket, w.member)).status).toBe(200);
    expect((await signedIn({ sub: 'gamma' })).session.user.userId).toBe(w.member.user.userId);

    // A second Sampledge account for the same account, and the same one for a colleague: refused.
    const more = await arrive({ sub: 'gamma-3' });
    expect((await claim(more.kind === 'no_access' ? more.ticket : '', w.member)).status).toBe(409);
    const mine = await api<MyIdentitiesResponse>(h, 'GET', '/v1/me/identities', {
      token: w.member.accessToken,
    });
    const row = mine.body.identities[0]!;
    expect(row).toMatchObject({ provider: 'sampledge', available: true });
    const unlink = () =>
      api(h, 'DELETE', `/v1/me/identities/${row.id}`, { token: w.member.accessToken });
    const users = db().raw.collection('users');
    const of = { _id: w.member.user.userId as never };
    await users.updateOne(of, { $set: { passwordUnset: true } });
    expect((await unlink()).status).toBe(409);
    await users.updateOne(of, { $set: { passwordUnset: false } });
    expect((await unlink()).status).toBe(200);
    expect(await find('audit_logs', { actorId: w.member.user.userId, action: 'auth.identity_unlinked' })).toHaveLength(1); // prettier-ignore

    // Settings → Connect: only the account that started it, in its own browser.
    const link = await api<{ url: string }>(h, 'POST', '/v1/me/identities/link', {
      token: w.member.accessToken,
      body: { provider: 'sampledge', returnTo: `${WEB}/app?settings=sign-in` },
    });
    const back = await comeBack(link.body.url, { sub: 'gamma-4' });
    expect(back.pathname).toBe('/app');
    const t = hash(back, 'sampledge_claim')!;
    expect(await find('social_identities', { subject: 'gamma-4' })).toHaveLength(0);
    expect((await claim(t, w.session, true)).status).toBe(403);
    expect((await claim(t, w.member, true)).status).toBe(200);
  });

  it('gives a choice of somebody’s own workspaces, and never a Console Admin', async () => {
    const a = await workspace('Delta');
    const b = await workspace('Epsilon');
    const email = 'two@work.test';
    const users = db().raw.collection('users');
    for (const s of [a.member, b.member])
      await users.updateOne({ _id: s.user.userId as never }, { $set: { email } });
    const o = await arrive({ sub: 'two', email });
    expect(o.kind).toBe('choose');
    if (o.kind !== 'choose') return;
    expect(o.workspaces.map((w) => w.slug).sort()).toEqual([a.slug, b.slug].sort());
    const choose = (slug: string) =>
      api<SampledgeOutcome>(h, 'POST', '/v1/auth/sampledge/choose', {
        body: { ticket: o.ticket, slug, device: device() },
      });
    expect((await choose('sampconnect-console')).status).toBe(404);
    expect((await choose((await registerTenant(h)).slug)).status).toBe(404);
    const r = await choose(b.slug);
    expect(r.body).toMatchObject({ session: { user: { userId: b.member.user.userId } } });
    expect(await lookUp('two', email)).toHaveLength(2);

    const c = await arrive({ sub: 'boss', email: boss.user.email });
    // Its workspace account has the same email; the console account is never offered.
    expect(JSON.stringify(c)).not.toMatch(/console/i);
    const found = await lookUp('boss', boss.user.email);
    expect(found.map((x) => x.id)).not.toContain(boss.user.userId);
    // Not even through a link that somehow exists.
    await db().socialIdentities.insertOne({
      _id: randomUUID(),
      issuer,
      subject: 'boss-2',
      provider: 'google',
      providerName: 'Google',
      tenantId: boss.tenant.tenantId,
      userId: boss.user.userId,
      email: null,
      emailVerified: false,
      primary: false,
      linkedAt: new Date(),
      lastUsedAt: null,
    });
    expect(await lookUp('boss-2', null)).toEqual([]);
    expect(await arrive({ sub: 'boss-2' })).toMatchObject({ kind: 'no_access' });
    expect(await setState('boss-2', false, new Date())).toBe(0);
    expect(await me(boss)).toBe(200);
  });

  it('keeps two-step verification, suspensions and a company’s own login provider', async () => {
    const w = await workspace('Zeta');
    const p = { sub: 'zeta', email: w.email };
    const users = db().raw.collection('users');
    const of = { _id: w.member.user.userId as never };

    const begin2 = await api<{ secret: string }>(h, 'POST', '/v1/auth/mfa/totp/setup', {
      token: w.member.accessToken,
      body: {},
    });
    const on = await api(h, 'POST', '/v1/auth/mfa/totp/enable', {
      token: w.member.accessToken,
      body: { code: totp(begin2.body.secret) },
    });
    expect(on.status, JSON.stringify([begin2.body, on.body])).toBeLessThan(300);
    const o = await arrive({ ...p, sid: 'zeta-1' });
    expect(o).toMatchObject({ kind: 'mfa', linked: true });
    if (o.kind !== 'mfa') return;
    await db().raw.collection('users');
    const done = await api<Session>(h, 'POST', '/v1/auth/mfa/verify', {
      body: { challengeId: o.challenge.challengeId, code: totp(begin2.body.secret, 1) }, // prettier-ignore
    });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(await find('devices', { 'idp.sid': 'zeta-1' })).toHaveLength(1);
    await users.updateOne(of, { $unset: { mfa: '' } });

    await users.updateOne(of, { $set: { status: 'deactivated' } });
    expect(await arrive(p)).toMatchObject({ kind: 'error', message: /deactivated/ });
    expect((await lookUp('zeta', w.email))[0]).toMatchObject({ status: 'suspended', linked: true });
    await users.updateOne(of, { $set: { status: 'active' } });

    const sso = await api(h, 'PUT', '/v1/admin/integrations/sso.oidc', {
      token: w.session.accessToken,
      body: {
        enabled: true,
        values: {
          issuer: 'https://login.zeta.test',
          clientId: 'zeta',
          clientSecret: 'zeta-secret',
          allowPasswordLogin: false,
        },
      },
    });
    expect(sso.status, JSON.stringify(sso.body)).toBe(200);
    expect(await arrive(p)).toMatchObject({ message: expect.stringContaining('single sign-on') });
  });

  it('suspends everywhere: both ways in, open sessions, and back again', async () => {
    const w = await workspace('Eta');
    const p = { sub: 'eta', email: w.email };
    const s = await signedIn(p);
    const at = Date.now();
    expect(await setState('eta', false, new Date(at))).toBe(1);
    expect(await me(s.session)).toBe(401);
    expect(await me(w.member)).toBe(401);
    const ended = await api(h, 'POST', '/v1/auth/refresh', { body: { refreshToken: s.session.refreshToken } }); // prettier-ignore
    expect(ended).toMatchObject({ status: 401, body: { error: { details: { reason: 'sampledge_suspended' } } } }); // prettier-ignore
    expect(await arrive(p)).toMatchObject({ message: /suspended/ });
    expect(await login(w.email, MEMBER_PASSWORD)).toMatchObject({
      status: 403,
      body: { error: { message: expect.stringContaining('Sampledge account is suspended') } },
    });
    // Older messages change nothing, whatever order they arrive in.
    expect(await setState('eta', true, new Date(at - 1000))).toBe(1);
    expect((await login(w.email, MEMBER_PASSWORD)).status).toBe(403);
    expect((await lookUp('eta', null))[0]!.status).toBe('suspended');
    await setState('eta', true, new Date(at + 1000));
    expect((await login(w.email, MEMBER_PASSWORD)).status).toBe(200);
    await signedIn(p);

    // Suspended before anything is linked: remembered, and nothing gets linked.
    const o = await workspace('Theta');
    expect(await setState('theta', false, new Date())).toBe(0);
    expect(await arrive({ sub: 'theta', email: o.email })).toMatchObject({ message: /suspended/ });
    expect(await find('social_identities', { subject: 'theta' })).toHaveLength(0);
    await call('POST', '/identity/state', 'identity.write', { issuer: 'https://evil.test', sub: 'eta', active: false, at: new Date() }, 400); // prettier-ignore
    const log = await find('platform_audit', { action: /^platform\.person_/ });
    expect(log.length).toBeGreaterThanOrEqual(3);

    // Whoever SampConnect suspended by itself stays suspended.
    const users = db().raw.collection('users');
    await users.updateOne({ _id: w.member.user.userId as never }, { $set: { status: 'deactivated' } }); // prettier-ignore
    await setState('eta', false, new Date(at + 2000));
    await setState('eta', true, new Date(at + 3000));
    await h.app.get(SafetyGate).invalidate(w.member.tenant.tenantId, w.member.user.userId);
    expect((await login(w.email, MEMBER_PASSWORD)).status).toBe(403);
  });

  it('ends the right sessions when the identity server says so, and only then', async () => {
    const w = await workspace('Iota');
    const p = { sub: 'iota', email: w.email };
    const one = (await signedIn({ ...p, sid: 's1' })).session;
    const two = (await signedIn({ ...p, sid: 's2' })).session;
    const claims = { sub: 'iota', sid: 's1' };
    const bad = [
      await logoutToken(claims, { aud: 'sampforce' }),
      await logoutToken(claims, { key: other }),
      await logoutToken(claims, { age: 200 }),
      await logoutToken({ ...claims, nonce: 'n' }),
      await logoutToken({ ...claims, events: {} }),
      await logoutToken({}),
      'nonsense',
    ];
    for (const t of bad) expect(await backchannel(t)).toBe(400);
    expect(await me(one)).toBe(200);

    const url = async (s: Session) =>
      (
        await api<{ url: string | null }>(h, 'GET', '/v1/me/identities/sampledge/logout-url', {
          token: s.accessToken,
        })
      ).body.url;
    const out = new URL((await url(one))!);
    expect(`${out.origin}${out.pathname}`).toBe(`${issuer}/logout`);
    expect(out.searchParams.get('id_token_hint')!.split('.')).toHaveLength(3);
    expect(out.searchParams.get('post_logout_redirect_uri')).toBe(`${WEB}/login`);
    expect(await url(w.member)).toBeNull();
    // The ID token is kept encrypted.
    const row = await find('devices', { 'idp.sid': 's1' });
    expect(JSON.stringify(row)).not.toContain(out.searchParams.get('id_token_hint')!);

    // The Network opened from this sign-in ends with it, and a device learns why, only with its own token.
    const net = (await api<Session>(h, 'POST', '/v1/network/link', { token: one.accessToken, body: { device: { deviceId: randomUUID(), name: 'Web', platform: 'web' } } })).body; // prettier-ignore
    const refresh = async (t: string) => (await api<{ error?: { details?: unknown } }>(h, 'POST', '/v1/auth/refresh', { body: { refreshToken: t } })).body.error?.details; // prettier-ignore
    const good = await logoutToken(claims);
    expect(await backchannel(good)).toBe(200);
    expect(await refresh(one.refreshToken)).toEqual({ reason: 'sampledge_logout' });
    expect(await refresh(net.refreshToken)).toEqual({ reason: 'sampledge_logout' });
    expect(await refresh(one.refreshToken.replace(/.{4}$/, 'AAAA'))).toBeUndefined();
    expect(await me(one)).toBe(401);
    expect(await me(two)).toBe(200);
    expect(await backchannel(good)).toBe(400);
    expect(await backchannel(await logoutToken({ sub: 'iota' }))).toBe(200);
    expect(await me(two)).toBe(401);
    // Signed in with the password: not the identity server's session.
    expect(await me(w.member)).toBe(200);
  });

  it('finishes only in the browser that started', async () => {
    const w = await workspace('Kappa');
    const v = secret();
    const code = hash(await comeBack(await begin(v), { sub: 'kappa', email: w.email }), 'social')!;
    expect((await exchange(code, secret())).status).toBe(401);
    const live = await find('devices', { userId: w.member.user.userId, 'idp.subject': 'kappa', revokedAt: null }); // prettier-ignore
    expect(live).toHaveLength(0);
    const none = await fetch(`${h.url}/v1/auth/sampledge/start`, { redirect: 'manual' });
    expect(none.status).toBe(400);
    const hinted = await begin(v, { login_hint: w.email, return: 'https://evil.test' });
    expect(new URL(hinted).searchParams.get('login_hint')).toBe(w.email);
    expect(hinted).not.toContain('evil');
  });

  it('accepts an invitation without a password, for the same email only', async () => {
    const w = await workspace('Lambda');
    const invite = async (name: string) => {
      const email = `${name}@lambda.test`;
      const r = await api<InvitedMember>(h, 'POST', '/v1/users', {
        token: w.session.accessToken,
        body: { email, displayName: name, role: 'member' },
      });
      return {
        email,
        invite: r.body.invite,
        token: /token=([^&]+)/.exec(r.body.invite.link!)![1]!,
      };
    };
    const nina = await invite('nina');
    const shown = await api<InvitationPreview>(h, 'POST', '/v1/auth/invitation', {
      body: { token: nina.token },
    });
    expect(shown.body.sampledge).toBe(true);
    const come = async (p: Person) => {
      const v = secret();
      const r = await api<{ url: string }>(h, 'POST', '/v1/auth/sampledge/invitation', {
        body: { token: nina.token, device: device(), codeChallenge: s256(v) },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const back = await comeBack(r.body.url, p);
      const code = hash(back, 'social');
      return code ? (await exchange(code, v)).body : hash(back, 'social_error');
    };
    expect(await come({ sub: 'nina', email: 'else@lambda.test' })).toMatch(/is for nina@lambda/);
    expect(await come({ sub: 'nina', email: nina.email })).toMatchObject({ kind: 'session' });
    expect(await find('users', { email: nina.email })).toMatchObject([
      { passwordUnset: true, pendingInvite: false },
    ]);
    // Without the invitation the same email needs the link once. And the old way still works.
    const omar = await invite('omar');
    expect(await arrive({ sub: 'omar', email: omar.email })).toMatchObject({
      kind: 'confirm',
      hasPassword: false,
    });
    await activate(h, omar.invite);
    expect((await login(omar.email, MEMBER_PASSWORD)).status).toBe(200);
  });

  it('starts a trial for a Sampledge account, which opens without choosing a password', async () => {
    const e = await call<{ version: string }>('GET', '/email', 'settings.email.read');
    await call('POST', '/email', 'settings.email.write', {
      baseVersion: e.version,
      settings: {
        host: '127.0.0.1',
        port: (smtp.server.address() as AddressInfo).port,
        security: 'starttls',
        username: null,
        fromName: 'SampConnect',
        fromEmail: 'hello@sc.example.test',
        replyTo: null,
        automatic: { 'client.invitation': true },
      },
    });
    await api(h, 'PUT', '/v1/platform/email', {
      token: boss.accessToken,
      body: { enabled: true, values: { security: 'none' } },
    });
    await db()
      .raw.collection<{ _id: string }>('billing_plans')
      .insertOne({
        _id: 'team',
        name: 'Team',
        description: '',
        currency: 'inr',
        monthlyPerSeat: 100,
        yearlyPerSeat: null,
        limits: { seats: 20, storageGb: null, recordingHours: null },
        features: [],
        rules: {},
        trialDays: 0,
        public: true,
        active: true,
        audience: 'workspace',
        sortOrder: 1,
        updatedAt: new Date(),
        updatedBy: null,
      } as never);
    const start = async (n: string, identity?: object) =>
      trialStartResultSchema.parse(
        await call('POST', '/trial/start', 'clients.trial.write', {
          id: `req-${n}-${randomUUID()}`,
          company: `${n} Traders`,
          name: `${n} Rao`,
          email: `${n}@trial.test`,
          phone: null,
          country: 'IN',
          source: 'sampledge.com',
          ...(identity ? { identity } : {}),
        }),
      );
    const mail = async (to: string) => {
      await vi.waitFor(() => expect(inbox.some((m) => m.to === to)).toBe(true), 10_000);
      const all = inbox.filter((m) => m.to === to);
      expect(all).toHaveLength(1);
      return all[0]!.raw.replace(/=\r?\n/g, '').replace(/=3D/g, '=');
    };
    expect(await start('wrong', { issuer: 'https://evil.test', sub: 'w' })).toMatchObject({
      outcome: 'refused',
    });
    expect(await start('tara', { issuer, sub: 'tara' })).toMatchObject({ outcome: 'started' });
    const raw = await mail('tara@trial.test');
    expect(raw).toContain(`${WEB}/sampledge`);
    expect(raw).not.toContain('/activate');
    const s = await signedIn({ sub: 'tara', email: 'tara@trial.test' });
    expect(s).toMatchObject({ linked: false, session: { user: { role: 'owner' } } });
    expect(await start('tara', { issuer, sub: 'tara' })).toMatchObject({ outcome: 'exists' });

    expect(await start('uma')).toMatchObject({ outcome: 'started' });
    expect(await mail('uma@trial.test')).toContain('/activate#token=');

    // The notice about a connected account.
    const w = await workspace('Mu');
    await signedIn({ sub: 'mu', email: w.email });
    await vi.waitFor(
      () => expect(inbox.some((m) => m.to === w.email && /connected to/i.test(m.raw))).toBe(true),
      10_000,
    );
  }, 60_000);

  it('leaves passwords working while the identity server is away or switched off', async () => {
    const w = await workspace('Nu');
    await signedIn({ sub: 'nu', email: w.email });
    await connectServer({ enabled: false, clientSecret: undefined });
    expect((await login(w.email, MEMBER_PASSWORD)).status).toBe(200);
    const start = await fetch(`${h.url}/v1/auth/sampledge/start`, { redirect: 'manual' });
    expect(start.status).toBe(404);
  });
});
