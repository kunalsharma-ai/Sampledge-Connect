import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  AppLayoutView,
  ClientAppWelcome,
  CreatedClient,
  LaunchTicket,
  MyAppLayout,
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

/** What "Open full SampConnect" shows for each connected app (docs/app-layout.md). */
let h: Harness;
let operator: Session;
const ALL = { open: true, connect: true, hidden: [] as string[] };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const layout = (app: string, body: unknown) =>
  as<AppLayoutView>(operator, 'PUT', `/v1/platform/app-layouts/${app}`, body);
const mine = async (s: Session, from: string) =>
  (await as<MyAppLayout>(s, 'GET', `/v1/me/app-layout?from=${from}`)).body;
const withKey = <T>(key: string, method: string, path: string, body: unknown) =>
  api<T>(h, method, path, { token: key, body });

interface Company {
  tenantId: string;
  key: string;
  boss: string;
}
const launch = (c: Company, extra: object = {}) =>
  withKey<LaunchTicket>(c.key, 'POST', '/v1/integration/launch', {
    user: { externalUserId: c.boss },
    ...extra,
  });
const hashOf = (t: LaunchTicket) => new URLSearchParams(new URL(t.url).hash.slice(1));
const signIn = async (c: Company) =>
  (
    await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: (await launch(c)).body.code, device: device() },
    })
  ).body;

let acme: Company;
let globex: Company;
beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  operator = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, operator);
  const p = await as<PartnerCredentials>(operator, 'POST', '/v1/platform/partners', {
    name: 'SampForce',
    product: 'sampforce',
    origins: [],
  });
  const company = async (id: string, name: string): Promise<Company> => {
    const r = await withKey<PartnerOrgResult>(p.body.partnerKey, 'PUT', `/v1/partner/orgs/${id}`, {
      name,
      owner: { externalUserId: `${id}-boss`, email: `boss@${id}.test`, name: 'The Boss' },
      issueModuleKey: true,
    });
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
    return { tenantId: r.body.tenantId, key: r.body.moduleKey!.connectApiKey, boss: `${id}-boss` };
  };
  acme = await company('acme', 'Acme Research');
  globex = await company('globex', 'Globex Insights');
});
afterAll(() => h?.close());

describe('a Samp app', () => {
  it('shows everything until the Console hides something, and says where the tab came from', async () => {
    const t = await launch(acme);
    expect(hashOf(t.body).get('from')).toBe('sampforce');
    const panel = await launch(acme, { view: 'embed', mode: 'communication' });
    expect(hashOf(panel.body).has('from')).toBe(false);
    expect(await mine(await signIn(acme), 'sampforce')).toEqual({ connect: true, hidden: [] });
  });

  it('hides for every client, one client has its own, and everything comes back', async () => {
    const [a, g] = [await signIn(acme), await signIn(globex)];
    const all = await layout('sampforce', { ...ALL, hidden: ['games', 'journey'] });
    expect(all.status).toBe(200);
    expect(all.body.clients.map((c) => [c.name, c.own])).toEqual([
      ['Acme Research', false],
      ['Globex Insights', false],
    ]);
    expect((await mine(a, 'sampforce')).hidden).toEqual(['games', 'journey']);
    // Another app, or none, is untouched.
    expect(await mine(a, 'samptrek')).toEqual({ connect: true, hidden: [] });
    expect(await mine(a, '')).toEqual({ connect: true, hidden: [] });

    const one = await layout('sampforce', { ...ALL, connect: false, tenantId: acme.tenantId });
    expect(one.body).toMatchObject({ inherited: false, layout: { connect: false, hidden: [] } });
    expect(await mine(a, 'sampforce')).toEqual({ connect: false, hidden: [] });
    expect((await mine(g, 'sampforce')).hidden).toEqual(['games', 'journey']);

    const back = await as<AppLayoutView>(
      operator,
      'DELETE',
      `/v1/platform/app-layouts/sampforce/clients/${acme.tenantId}`,
    );
    expect(back.body).toMatchObject({ inherited: true, layout: { hidden: ['games', 'journey'] } });
    await layout('sampforce', ALL);
    expect(await mine(a, 'sampforce')).toEqual({ connect: true, hidden: [] });
  });

  it('does not open the full SampConnect once switched off, while the panel still does', async () => {
    await layout('sampforce', { ...ALL, open: false, tenantId: acme.tenantId });
    expect((await launch(acme)).status).toBe(403);
    expect((await launch(acme, { view: 'embed', mode: 'communication' })).status).toBe(201);
    expect((await launch(globex)).status).toBe(201);
    await layout('sampforce', { ...ALL, tenantId: acme.tenantId });
    expect((await launch(acme)).status).toBe(201);
  });

  it('takes only Console Admins, known apps, their clients and sections that can be hidden', async () => {
    const boss = await signIn(acme);
    expect((await as(boss, 'GET', '/v1/platform/app-layouts/sampforce')).status).toBe(403);
    expect((await as(boss, 'PUT', '/v1/platform/app-layouts/sampforce', ALL)).status).toBe(403);
    expect((await layout('nosuchapp', ALL)).status).toBe(404);
    expect((await layout('samptrek', { ...ALL, tenantId: acme.tenantId })).status).toBe(404);
    expect((await layout('sampforce', { ...ALL, hidden: ['messages'] })).status).toBe(400);
  });
});

describe('a client’s own app', () => {
  it('has its own setting, seen only by its own client', async () => {
    const made = await as<CreatedClient>(operator, 'POST', '/v1/platform/clients', {
      company: { name: 'Northwind', slug: 'northwind' },
      owner: { name: 'Olivia Owner', email: 'olivia@northwind.test' },
      plan: { planId: null, seats: 10 },
      sendInvite: false,
      connect: { kind: 'own', name: 'Portal', address: 'https://portal.northwind.test' },
    });
    const app = made.body.app!;
    const publicId = /data-client="([^"]+)"/.exec(app.line!)![1]!;
    const opened = async () =>
      (
        await api<ClientAppWelcome>(h, 'POST', `/v1/public/client-apps/${publicId}/open`, {
          body: { origin: 'https://portal.northwind.test' },
        })
      ).body.full;
    expect(await opened()).toBe(true);
    const token = decodeURIComponent(/token=([\w%.~-]+)/.exec(JSON.stringify(made.body))![1]!);
    await api(h, 'POST', '/v1/auth/invitation/accept', {
      body: { token, newPassword: 'Correct-Horse-9-Battery' },
    });
    const olivia = (
      await api<Session>(h, 'POST', '/v1/auth/login', {
        body: {
          email: 'olivia@northwind.test',
          password: 'Correct-Horse-9-Battery',
          device: device(),
        },
      })
    ).body;
    const ref = `client-app:${app.id}`;
    const r = await layout(ref, { open: false, connect: true, hidden: ['games'] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await mine(olivia, `client-app:${publicId}`)).hidden).toEqual(['games']);
    expect((await mine(await signIn(acme), `client-app:${publicId}`)).hidden).toEqual([]);
    expect(await opened()).toBe(false);
    expect((await layout(ref, { ...ALL, tenantId: acme.tenantId })).status).toBe(404);

    const path = `/v1/platform/orgs/${made.body.org.tenantId}/apps/${app.id}`;
    expect((await as(operator, 'DELETE', path)).status).toBe(204);
    expect((await mine(olivia, `client-app:${publicId}`)).hidden).toEqual([]);
  });
});
