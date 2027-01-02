import { generateKeyPairSync, randomUUID, type KeyObject } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MAINTENANCE,
  DEFAULT_SITE_SETTINGS,
  uuidv7,
  type ControlOverview,
  type PlatformOrgPage,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { LISTS, SCOPES } from '../src/master/manifest.js';
import { MasterOperators, masterContext } from '../src/master/master-operators.js';
import { masterKeys } from '../src/master/master.guard.js';
import { manifestSchema, pageSchema } from './master-contract/index.js';
import { signRequest } from '../src/master/signing.js';
import { PlatformAdmins } from '../src/platform/platform-admins.js';
import {
  api,
  enableBusiness,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Who gets in, and what can be read (docs/master-console.md). Changes: master-manage.test.ts. */
const BASE = '/v1/master/v1';
const pair = () => generateKeyPairSync('ed25519');
const line = (k: KeyObject) => k.export({ type: 'spki', format: 'der' }).toString('base64');
const { privateKey, publicKey } = pair();
const DAY = 86_400_000;

interface Page {
  items: { id: string; version: string; label: string; fields: Record<string, unknown> }[];
  next: string | null;
  total?: number;
}
let h: Harness;
let boss: Session; // Console Admin
let acme: Awaited<ReturnType<typeof registerTenant>>;
let beta: Session;

const token = (path: string, scope: string, o: Partial<Parameters<typeof signRequest>[0]> = {}) =>
  signRequest({
    privateKey,
    keyId: 'k_test',
    app: 'sampconnect',
    actor: { id: 'm1', name: 'Olive Owner' },
    scope,
    method: 'GET',
    path: `/api${BASE}${path}`,
    body: '',
    ...o,
  });
const send = (path: string, bearer?: string, to = h) =>
  api<Record<string, unknown>>(to, 'GET', BASE + path, bearer ? { token: bearer } : {});
const read = async <T = Page>(path: string, scope: string) => {
  const r = await send(path, token(path, scope));
  expect(r.status, `${path}: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body as T;
};
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });

beforeAll(async () => {
  h = await startHarness({
    PUBLIC_WEB_URL: 'https://sc.example.test',
    MASTER_CONSOLE_KEYS: `k_old=${line(pair().publicKey)}, k_test=${line(publicKey)}`,
  });
  boss = (await registerTenant(h, 'SampConnect HQ')).session;
  acme = await registerTenant(h, 'Acme Research');
  await inviteAndLogin(h, acme.session, acme.slug, 'Ravi Kumar');
  await inviteAndLogin(h, acme.session, acme.slug, 'Gus Guest', 'guest');
  beta = (await registerTenant(h, 'Beta Works')).session;
  const closed = (await registerTenant(h, 'Closed Company')).session;
  const old = (await registerTenant(h, 'Old Company')).session;
  await grantPlatformRole(h, boss, 'owner');
  const ok = async (r: Promise<{ status: number; body: unknown }>) => {
    const { status, body } = await r;
    expect([200, 201], JSON.stringify(body)).toContain(status);
    return body;
  };
  const plan = (await ok(
    as(boss, 'POST', '/v1/platform/billing/plans', {
      name: 'Team',
      currency: 'inr',
      monthlyPerSeat: 49900,
      yearlyPerSeat: null,
      limits: { seats: 20, storageGb: 50, recordingHours: null },
    }),
  )) as { planId: string };
  const give = (tenantId: string, status: string, days: number) =>
    ok(
      as(boss, 'PUT', `/v1/platform/orgs/${tenantId}/plan`, {
        planId: plan.planId,
        status,
        seats: 20,
        currentPeriodEnd: new Date(Date.now() + days * DAY).toISOString(),
      }),
    );
  await give(acme.session.tenant.tenantId, 'active', 10);
  await give(beta.tenant.tenantId, 'active', -2);
  const act = { clientActionId: randomUUID(), reason: 'Unpaid invoice' };
  await ok(as(boss, 'POST', `/v1/platform/orgs/${closed.tenant.tenantId}/suspend`, act));
  await ok(
    as(boss, 'POST', `/v1/platform/orgs/${old.tenant.tenantId}/archive`, {
      ...act,
      clientActionId: randomUUID(),
    }),
  );
}, 120_000);
afterAll(() => h?.close());

describe('who gets in', () => {
  it('refuses everything that is not signed for it, once, now', async () => {
    const path = '/manifest';
    const refused = async (bearer?: string) => expect((await send(path, bearer)).status).toBe(401);
    await refused();
    await refused(boss.accessToken);
    await refused(token(path, 'connection', { privateKey: pair().privateKey }));
    await refused(token(path, 'connection', { keyId: 'k_other' }));
    await refused(token(path, 'connection', { app: 'sampcrew' }));
    await refused(token('/health', 'connection'));
    await refused(token(path, 'connection', { now: Date.now() - 120_000 }));
    const once = token(path, 'connection');
    expect((await send(path, once)).status).toBe(200);
    await refused(once);
    const twins = token(path, 'connection');
    const both = await Promise.all([send(path, twins), send(path, twins)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('opens only the list its scope covers, and nothing of the Console itself', async () => {
    for (const l of LISTS) {
      const other = SCOPES.find((s) => s.key !== l.scope)!.key;
      const one = `/${l.resource}/x`;
      expect((await send(one, token(one, other))).status).toBe(403);
      const path = `/${l.resource}`;
      expect((await send(path, token(path, other))).status).toBe(403);
    }
    expect((await send('/nothing', token('/nothing', 'clients.read'))).status).toBe(404);
    const signed = token('', 'clients.read', { path: '/api/v1/platform/orgs' });
    expect((await api(h, 'GET', '/v1/platform/orgs', { token: signed })).status).toBe(401);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const t = token('/organisations', 'clients.read', { method });
      expect((await api(h, method, `${BASE}/organisations`, { token: t })).status).toBe(404);
    }
  });

  it('keeps its permissions and the Console Admins’ apart', async () => {
    const mine = h.app.get(MasterOperators);
    const theirs = h.app.get(PlatformAdmins);
    const ctx = masterContext(['orgs.view']);
    await expect(mine.assert(ctx, 'orgs.view')).resolves.toBe('support');
    await expect(mine.assert(ctx, 'orgs.manage')).rejects.toThrow();
    await expect(theirs.assert(ctx, 'orgs.view')).rejects.toThrow();
    const admin = { ...ctx, masterMay: undefined as never, ...{ userId: boss.user.userId } };
    await expect(mine.assert(admin, 'orgs.view')).rejects.toThrow();
  });
});

describe('what it reads', () => {
  it('describes itself and its health', async () => {
    const m = await read<Record<string, unknown>>('/manifest', 'connection');
    // The Master Console's own check of a manifest.
    manifestSchema.parse(m);
    expect(m).toMatchObject({
      contract: 1,
      application: { key: 'sampconnect', name: 'SampConnect', environment: 'test' },
    });
    expect(await read('/health', 'connection')).toEqual({
      status: 'ok',
      checks: [
        { name: 'Database', ok: true },
        { name: 'Live messages (Redis)', ok: true },
        { name: 'Database updates', ok: true },
      ],
    });
  });

  it('counts what the Console counts', async () => {
    const board = (await as<ControlOverview>(boss, 'GET', '/v1/platform/control-overview')).body;
    const expiry = (
      await as<{ counts: Record<string, number> }>(boss, 'GET', '/v1/platform/plan-expiry')
    ).body.counts;
    const s = await read<Record<string, number>>('/stats', 'stats.read');
    const o = board.organizations;
    expect(s).toMatchObject({
      clientsTotal: o.total - o.archived,
      clientsActive: o.active,
      clientsSuspended: o.suspended + o.locked,
      clientsInactive: o.terminated,
      clientsTrial: 0,
      usersTotal: board.users.total,
      subscriptionsActive: board.subscriptions.find((x) => x.status === 'active')!.organizations,
      subscriptionsExpiringSoon: expiry.reminder,
      subscriptionsExpired: expiry.grace! + expiry.locked!,
    });
    expect([s.clientsSuspended, s.subscriptionsExpiringSoon, s.subscriptionsExpired]).toEqual([
      1, 1, 1,
    ]);
    // Not known is left out, never sent as zero.
    expect(s).not.toHaveProperty('clientsPendingApproval');
    expect(s).not.toHaveProperty('enquiriesNew');
  });

  it('shows the Console’s records, and writes nothing', async () => {
    const db = h.app.get(TenantDb).raw;
    const sizes = () =>
      Promise.all(['platform_audit', 'audit_logs'].map((c) => db.collection(c).countDocuments()));
    const before = await sizes();
    const theirs = (await as<PlatformOrgPage>(boss, 'GET', '/v1/platform/orgs')).body;
    const orgs = await read('/organisations', 'clients.read');
    expect(orgs.items.map((i) => i.id)).toEqual(theirs.items.map((i) => i.tenantId));
    const mine = (await read('/organisations?q=acme%20res', 'clients.read')).items;
    expect(mine).toHaveLength(1);
    expect(mine[0]!.fields).toMatchObject({
      name: 'Acme Research',
      plan: 'Team',
      status: 'Active',
      subscription: 'Active',
      users: 2,
    });
    // The contact person, for the registrations in the Master Console.
    expect(mine[0]!.fields.email).toMatch(/^priya@/);

    const people = await read('/users?q=ravi', 'users.read');
    expect(people.items.map((p) => p.fields)).toMatchObject([
      { name: 'Ravi Kumar', organization: 'Acme Research', role: 'Member', status: 'Active' },
    ]);
    const admins = await read('/admins', 'admins.read');
    expect(admins.items[0]!.fields).toMatchObject({
      email: boss.user.email,
      role: 'Console Admin',
    });
    const plans = await read('/plans?q=team', 'plans.read');
    expect(plans.items[0]!.fields).toMatchObject({ monthly: '₹499', yearly: null, subscribers: 2 });
    for (const l of LISTS) {
      const of = 'parent' in l ? `&parent=${acme.session.tenant.tenantId}` : '';
      const p = pageSchema.parse(await read(`/${l.resource}?limit=5${of}`, l.scope));
      expect(p.items.length).toBeLessThanOrEqual(5);
      for (const r of p.items) {
        expect(Object.keys(r.fields)).toEqual(expect.arrayContaining(l.columns.map((c) => c.key)));
        expect(JSON.stringify(r.fields)).not.toMatch(/hash"|secret|\$argon/i);
      }
    }
    expect(await sizes()).toEqual(before);
  });

  it('pages without a gap or a repeat', async () => {
    const all = async (path: string, scope: string, limit: number) => {
      const ids: string[] = [];
      let next: string | null = null;
      do {
        const after: string = next ? `&after=${encodeURIComponent(next)}` : '';
        const p: Page = await read(`/${path}limit=${limit}${after}`, scope);
        ids.push(...p.items.map((i) => i.id));
        next = p.next;
      } while (next);
      expect(new Set(ids).size).toBe(ids.length);
      return ids.length;
    };
    const t = h.app.get(TenantDb).for(acme.session.tenant.tenantId);
    for (let i = 0; i < 2; i++) {
      const r = await as(acme.session, 'POST', '/v1/voice/submissions', {
        clientId: uuidv7(),
        categoryId: 'feature',
        title: `Question for the team ${i}`,
        body: 'Kept out of the list: only the title is shown.',
        route: 'platform',
      });
      expect([200, 201], JSON.stringify(r.body)).toContain(r.status);
    }
    const one = (await t.support_queries.findOne({}))!;
    // Made at the same moment, so the order has to fall back on the id.
    await t.support_queries.insertMany(
      Array.from({ length: 68 }, (_, i) => {
        const { tenantId: _tenant, ...doc } = one;
        return { ...doc, _id: uuidv7(), clientId: uuidv7(), ref: `T-${i}` };
      }) as never,
    );
    for (const limit of [7, 30, 100]) expect(await all('tickets?', 'tickets.read', limit)).toBe(70);
    const some = await read('/tickets?limit=1', 'tickets.read');
    expect(some.items[0]!.fields.client).toBe('Acme Research');
    expect(JSON.stringify(some)).not.toContain('Kept out');
    expect((await read<Record<string, number>>('/stats', 'stats.read')).ticketsOpen).toBe(70);

    const orgs = (await read('/organisations', 'clients.read')).total;
    expect(await all('organisations?', 'clients.read', 2)).toBe(orgs);
    expect(await all('features?', 'features.read', 40)).toBeGreaterThan(40);
    expect(await all('audit?', 'audit.read', 2)).toBeGreaterThan(4);
    for (const [path, scope] of [
      ['/plans?after=x', 'plans.read'],
      ['/organisations?limit=10&after=3', 'clients.read'],
      ['/tickets?after=x', 'tickets.read'],
      ['/audit?after=x', 'audit.read'],
      ['/plans?limit=1000', 'plans.read'],
    ] as const)
      expect((await send(path, token(path, scope))).status, path).toBe(400);
  });

  it('shows requests from the website only, once the Console says where they go', async () => {
    expect(await read('/enquiries', 'enquiries.read')).toEqual({ items: [], next: null, total: 0 });
    await enableBusiness(h, beta.tenant.tenantId);
    const S = '/v1/business/support';
    const home = await as<{ settings: { slug: string } }>(beta, 'GET', `${S}/home`);
    const { slug } = home.body.settings;
    const on = await as(beta, 'PUT', `${S}/settings`, { ...home.body.settings, on: true });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    const sent = await api(h, 'POST', `/v1/support-pages/${slug}/tickets`, {
      body: {
        key: randomUUID(),
        name: 'Lena Visitor',
        email: 'lena@shopper.test',
        subject: 'A demo, please',
        text: 'Forty people, from March.',
      },
    });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    const t = h.app.get(TenantDb).for(beta.tenant.tenantId);
    const { tenantId: _tenant, ...one } = (await t.support_tickets.findOne({}))!;
    const own = { ...one, _id: uuidv7(), key: randomUUID(), number: 99, source: 'team' };
    await t.support_tickets.insertOne(own as never);

    const settings = structuredClone(DEFAULT_SITE_SETTINGS);
    settings.support.desk = slug;
    const saved = await as(boss, 'PUT', '/v1/platform/site', { rev: 0, settings });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const r = await read('/enquiries?q=LENA', 'enquiries.read');
    expect(r.total).toBe(1);
    expect(r.items[0]!.fields).toMatchObject({
      name: 'Lena Visitor',
      email: 'lena@shopper.test',
      subject: 'A demo, please',
      message: 'Forty people, from March.',
      status: 'New',
    });
    expect((await read<Record<string, number>>('/stats', 'stats.read')).enquiriesNew).toBe(1);
  });

  it('keeps answering during maintenance, when everybody else waits', async () => {
    const r = await as(boss, 'PUT', '/v1/platform/notices/maintenance', {
      ...DEFAULT_MAINTENANCE,
      on: true,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await as(acme.session, 'GET', '/v1/conversations')).status).toBe(503);
    await read('/health', 'connection');
  });
});

describe('the setting', () => {
  it('is off without a key, and a mistake in it keeps only the connection off', async () => {
    expect(masterKeys(undefined)).toEqual({});
    expect(Object.keys(masterKeys(`k_a=${line(publicKey)}`))).toEqual(['k_a']);
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
    for (const bad of ['nonsense', `k_a=${line(rsa)}`]) expect(() => masterKeys(bad)).toThrow();
    for (const MASTER_CONSOLE_KEYS of ['', 'nonsense']) {
      const off = await startHarness({ MASTER_CONSOLE_KEYS });
      try {
        for (const bearer of [undefined, token('/manifest', 'connection')])
          expect((await send('/manifest', bearer, off)).status).toBe(404);
        expect((await api(off, 'GET', '/health/ready')).status).toBe(200);
      } finally {
        await off.close();
      }
    }
  }, 60_000);
});
