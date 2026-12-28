import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ClientAppKey,
  ClientAppTicket,
  ClientAppView,
  ClientAppWelcome,
  CreatedClient,
  PartnerCircle,
  PartnerCredentials,
  PartnerOrgResult,
  Session,
} from '@sampledge/contracts';
import {
  api,
  device,
  grantPlatformRole,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Clients' own apps (docs/client-apps.md): connected from New client, each client strictly on its own. */
let h: Harness;
let operator: Session;
const as = <T>(s: Session | null, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { ...(s ? { token: s.accessToken } : {}), body });
const client = (name: string, slug: string, email: string, connect?: unknown) =>
  as<CreatedClient>(operator, 'POST', '/v1/platform/clients', {
    company: { name, slug },
    owner: { name: 'Olivia Owner', email },
    plan: { planId: null, seats: 10 },
    sendInvite: false,
    connect,
  });
const origins = async () =>
  (await as<{ origins: string[] }>(null, 'GET', '/v1/public/embed-origins')).body.origins;
const publicId = (a: ClientAppView) => /data-client="([^"]+)"/.exec(a.line!)![1]!;
const open = (a: ClientAppView, origin: string) =>
  as<ClientAppWelcome>(null, 'POST', `/v1/public/client-apps/${publicId(a)}/open`, { origin });
const withKey = (key: string, email: string) =>
  api<ClientAppTicket>(h, 'POST', '/v1/client-apps/launch', { token: key, body: { email } });
const exchange = (code: string) =>
  as<Session>(null, 'POST', '/v1/auth/launch/exchange', { code, device: device() });

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  operator = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, operator);
});
afterAll(() => h?.close());

describe("a client's own app", () => {
  let app: ClientAppView;
  let tenantId: string;

  it('is connected while the client is made: one line, waiting until it is in place', async () => {
    const r = await client('Northwind Research', 'northwind', 'olivia@northwind.test', {
      kind: 'own',
      name: 'Northwind Portal',
      address: 'portal.northwind.test/login?next=1',
    });
    expect(r.status).toBe(201);
    app = r.body.app!;
    tenantId = r.body.org.tenantId;
    expect(app).toMatchObject({ address: 'https://portal.northwind.test', state: 'waiting' });
    expect(app.line).toMatch(
      /^<script src="https:\/\/connect\.example\.com\/chat\.js" data-client="[\w-]{12}" defer><\/script>$/,
    );
    expect(await origins()).toEqual([
      'https://portal.northwind.test',
      'https://www.portal.northwind.test',
    ]);
  });

  it('refuses an address that is not a website before making the client', async () => {
    const r = await client('Bad Address', 'bad-address', 'a@bad.test', {
      kind: 'own',
      name: 'Portal',
      address: 'http://portal.bad.test',
    });
    expect(r.status).toBe(400);
    const orgs = await as<{ total: number }>(operator, 'GET', '/v1/platform/orgs?q=bad-address');
    expect(orgs.body.total).toBe(0);
  });

  it('greets only the saved address, and turns connected the first time', async () => {
    expect((await open(app, 'https://evil.test')).status).toBe(403);
    const list = () => as<ClientAppView[]>(operator, 'GET', `/v1/platform/orgs/${tenantId}/apps`);
    expect((await list()).body[0]!.state).toBe('waiting');
    const r = await open(app, 'https://www.portal.northwind.test');
    expect(r.body).toEqual({
      appName: 'Northwind Portal',
      full: true,
      organizationName: 'Northwind Research',
      organizationSlug: 'northwind',
    });
    expect((await list()).body[0]!.state).toBe('connected');
  });

  it('lets members of that client in, and nobody else', async () => {
    const other = (await registerTenant(h, 'Other Co')).session;
    const path = `/v1/client-apps/${publicId(app)}/approve`;
    expect((await as(null, 'POST', path)).status).toBe(401);
    expect((await as(other, 'POST', path)).status).toBe(403);

    const member = await registerTenant(h, 'Member Co');
    const own = (
      await as<ClientAppView>(
        operator,
        'POST',
        `/v1/platform/orgs/${member.session.tenant.tenantId}/apps`,
        { kind: 'own', name: 'Member Portal', address: 'https://member.test' },
      )
    ).body;
    const t = await as<ClientAppTicket>(
      member.session,
      'POST',
      `/v1/client-apps/${publicId(own)}/approve`,
    );
    expect(t.status).toBe(200);
    const s = await exchange(t.body.code);
    expect(s.body.user.userId).toBe(member.session.user.userId);
    expect((await exchange(t.body.code)).status).toBe(401);
    // Inside the app everyone in the organization counts, and the personal side stays shut.
    const circle = await as<PartnerCircle>(s.body, 'GET', '/v1/me/partner-circle');
    expect(circle.body.linked).toBe(true);
    // The session from inside the app can't open another one.
    expect((await as(s.body, 'POST', `/v1/client-apps/${publicId(own)}/approve`)).status).toBe(403);
  });

  it('signs people in with its key, only its own people, until the key or the app is off', async () => {
    const base = `/v1/platform/orgs/${tenantId}/apps/${app.id}`;
    const made = await as<ClientAppKey>(operator, 'POST', `${base}/key`);
    expect(made.status).toBe(201);
    const key = made.body.key;
    const listed = await as<ClientAppView[]>(operator, 'GET', `/v1/platform/orgs/${tenantId}/apps`);
    expect(JSON.stringify(listed.body)).not.toContain(key);
    const t = await withKey(key, 'olivia@northwind.test');
    expect(t.status).toBe(201);
    expect((await exchange(t.body.code)).body.tenant.slug).toBe('northwind');
    expect((await withKey(key, 'nobody@northwind.test')).status).toBe(404);
    expect((await withKey('ck_wrong', 'olivia@northwind.test')).status).toBe(401);

    await as(operator, 'PATCH', base, { on: false });
    expect((await withKey(key, 'olivia@northwind.test')).status).toBe(401);
    expect((await open(app, 'https://portal.northwind.test')).status).toBe(404);
    expect(await origins()).not.toContain('https://portal.northwind.test');

    const on = await as<ClientAppView>(operator, 'PATCH', base, {
      on: true,
      address: 'https://new.northwind.test',
    });
    expect(on.body).toMatchObject({ state: 'waiting', address: 'https://new.northwind.test' });
    expect((await as(operator, 'DELETE', `${base}/key`)).status).toBe(200);
    expect((await withKey(key, 'olivia@northwind.test')).status).toBe(401);
  });

  it('belongs to its client: another client’s path and other people can’t touch it', async () => {
    const other = await registerTenant(h, 'Stranger Co');
    const theirs = `/v1/platform/orgs/${other.session.tenant.tenantId}/apps/${app.id}`;
    expect((await as(operator, 'PATCH', theirs, { on: false })).status).toBe(404);
    expect((await as(operator, 'DELETE', theirs)).status).toBe(404);
    expect((await as(other.session, 'GET', `/v1/platform/orgs/${tenantId}/apps`)).status).toBe(403);
  });

  it('stops everywhere when the client is suspended', async () => {
    expect(await origins()).toContain('https://new.northwind.test');
    await as(operator, 'POST', `/v1/platform/orgs/${tenantId}/suspend`, {
      reason: 'Unpaid bill',
      clientActionId: crypto.randomUUID(),
    });
    expect(await origins()).not.toContain('https://new.northwind.test');
    expect((await open(app, 'https://new.northwind.test')).status).toBe(404);
  });
});

describe('a client in a Samp app', () => {
  it('connects by itself when the app adds the same Super Admin, and only then', async () => {
    const r = await client('Fabrikam', 'fabrikam', 'omar@fabrikam.test', {
      kind: 'samp',
      product: 'sampforce',
    });
    expect(r.body.app).toMatchObject({ state: 'waiting', appReady: false, line: null });
    const { partnerKey } = (
      await as<PartnerCredentials>(operator, 'POST', '/v1/platform/partners', {
        product: 'sampforce',
      })
    ).body;
    const add = (id: string, email: string, name: string) =>
      api<PartnerOrgResult>(h, 'PUT', `/v1/partner/orgs/${id}`, {
        token: partnerKey,
        body: { name, owner: { externalUserId: `${id}-owner`, email, name: 'Omar' } },
      });
    const stranger = await add('sf-1', 'someone@else.test', 'Someone Else');
    expect(stranger.body.tenantId).not.toBe(r.body.org.tenantId);
    // Same company mail, another person: the Console is asked, nothing joins by itself.
    expect((await add('sf-2', 'zoe@fabrikam.test', 'Fabrikam Ltd')).status).toBe(409);

    const joined = await add('sf-3', 'omar@fabrikam.test', 'Fabrikam');
    expect(joined.status).toBe(200);
    expect(joined.body).toMatchObject({ tenantId: r.body.org.tenantId, created: false });
    expect(joined.body.moduleKey).toBeTruthy();
    const apps = await as<ClientAppView[]>(
      operator,
      'GET',
      `/v1/platform/orgs/${r.body.org.tenantId}/apps`,
    );
    expect(apps.body).toHaveLength(1);
    expect(apps.body[0]).toMatchObject({ name: 'SampForce', state: 'connected', appReady: true });
  });
  it('takes several Samp apps while the client is created, all waiting for their app', async () => {
    const r = await as<CreatedClient>(operator, 'POST', '/v1/platform/clients', {
      company: { name: 'Northwind', slug: 'northwind-apps' },
      owner: { name: 'Nia Owner', email: 'nia@northwind.test' },
      plan: { planId: null, seats: 10 },
      sendInvite: false,
      apps: ['sampforce', 'sampbidx', 'sampcrew', 'sampforce'],
      connect: { kind: 'own', name: 'Client Portal', address: 'https://portal.northwind.test' },
    });
    expect(r.status).toBe(201);
    expect(r.body.apps.map((a) => a.name)).toEqual([
      'SampForce',
      'SampBidx',
      'SampCrew',
      'Client Portal',
    ]);
    expect(r.body.apps.slice(0, 3).every((a) => a.state === 'waiting')).toBe(true);
    expect(r.body.app).toMatchObject({ kind: 'own' });
  });
});
