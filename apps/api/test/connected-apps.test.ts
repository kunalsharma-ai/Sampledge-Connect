import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  readConnectionCode,
  type LaunchTicket,
  type PartnerCredentials,
  type PartnerOrgResult,
  type PartnerPeopleResult,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  device,
  grantPlatformRole,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Connected apps (docs/connecting-apps.md), Kunal 2026-12-28: one connection code per app, the app names its own web
 * address, a company already here twice is put together by itself when the same proved owner runs both, and everyone
 * an app makes shows in SampConnect Network.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
let code: string;

const call = async <T>(k: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${k}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as T };
};

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  const admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin);
  const r = await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
    token: admin.accessToken,
    body: { product: 'sampforce' },
  });
  expect(r.status).toBe(201);
  code = r.body.connectionCode!;
}, 60_000);
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('one connection code', () => {
  it('carries the address and the key, and works as the key itself', async () => {
    const inside = readConnectionCode(code);
    expect(inside?.apiUrl).toBe('https://connect.example.com/api');
    expect(inside?.partnerKey.startsWith('pk_sampforce_')).toBe(true);
    const me = await call<{ product: string }>(code, 'GET', '/v1/partner/me');
    expect(me.status).toBe(200);
    expect(me.body.product).toBe('sampforce');
    expect((await call(inside!.partnerKey, 'GET', '/v1/partner/me')).status).toBe(200);
    expect((await call('scc1_bm9wZQ', 'GET', '/v1/partner/me')).status).toBe(401);
  });

  it('lets the app name its own web address, so the Console never asks for it', async () => {
    const r = await call<{ origins: string[] }>(code, 'PUT', '/v1/partner/me/origins', {
      origins: ['https://sampforce.example.com/app/home'],
    });
    expect(r.status).toBe(200);
    expect(r.body.origins).toContain('https://sampforce.example.com');
    const again = await call<{ origins: string[] }>(code, 'PUT', '/v1/partner/me/origins', {
      origins: ['https://sampforce.example.com'],
    });
    expect(again.body.origins.filter((o) => o === 'https://sampforce.example.com')).toHaveLength(1);
    const embed = await api<string[]>(h, 'GET', '/v1/public/embed-origins');
    expect(JSON.stringify(embed.body)).toContain('https://sampforce.example.com');
    expect(
      (await call(code, 'PUT', '/v1/partner/me/origins', { origins: ['not an address'] })).status,
    ).toBe(400);
  });
});

describe('a company SampForce made a second time before same-email joining existed', () => {
  it('is put together by itself once SampForce proves the owner: one account each, and new people show in Network', async () => {
    // Frequent Research started in SampConnect by itself: Kunal owns it, Manish works there, both verified.
    const own = await registerTenant(h, 'Frequent Research Solutions Pvt Ltd');
    const kunal = (await db.collection('users').findOne({ email: `priya@${own.slug}.test` }))!;
    const nativeId = kunal.tenantId as string;
    await db
      .collection('users')
      .updateOne({ _id: kunal._id }, { $set: { emailVerifiedAt: new Date() } });
    const ws = await db.collection('workspaces').findOne({ tenantId: nativeId });
    const manishId = randomUUID();
    const manishEmail = `manish@${own.slug}.test`;
    await db.collection('users').insertOne({
      _id: manishId,
      tenantId: nativeId,
      email: manishEmail,
      passwordHash: 'x',
      displayName: 'Manish Arora',
      status: 'active',
      emailVerifiedAt: new Date(),
      createdAt: new Date(),
    } as never);
    await db.collection('memberships').insertOne({
      _id: randomUUID(),
      tenantId: nativeId,
      userId: manishId,
      workspaceId: ws!._id,
      role: 'member',
      createdAt: new Date(),
    } as never);

    // Before 2026-12-28 SampForce made its own organization with second accounts for them (simulated: the company
    // was not found then).
    await db
      .collection('tenants')
      .updateOne({ _id: nativeId as never }, { $set: { archive: { at: new Date() } } });
    const made = await call<PartnerOrgResult>(code, 'PUT', '/v1/partner/orgs/sf-frequent', {
      name: 'Frequent Research',
      owner: { externalUserId: 'sf-kunal', email: kunal.email, name: 'Kunal Sharma' },
      issueModuleKey: true,
    });
    expect(made.status).toBe(200);
    expect(made.body.created).toBe(true);
    const moduleKey = made.body.moduleKey!.connectApiKey;
    const before = await call<PartnerPeopleResult>(
      code,
      'PUT',
      '/v1/partner/orgs/sf-frequent/people',
      {
        people: [{ externalUserId: 'sf-manish', email: manishEmail, name: 'Manish Arora' }],
      },
    );
    expect(before.body.results[0]).toMatchObject({ outcome: 'created' });
    await db
      .collection('tenants')
      .updateOne({ _id: nativeId as never }, { $set: { archive: null } });
    expect(
      await db.collection('users').countDocuments({ email: kunal.email, status: 'active' }),
    ).toBe(2);

    // Not proved by SampForce yet: nothing happens by itself.
    const notYet = await call<PartnerOrgResult>(code, 'PUT', '/v1/partner/orgs/sf-frequent', {
      name: 'Frequent Research',
      owner: { externalUserId: 'sf-kunal', email: kunal.email, name: 'Kunal Sharma' },
    });
    expect(notYet.body.tenantId).toBe(made.body.tenantId);

    // SampForce proved Kunal's address: the two become one, the organization Kunal made here stays.
    const r = await call<PartnerOrgResult>(code, 'PUT', '/v1/partner/orgs/sf-frequent', {
      name: 'Frequent Research',
      owner: {
        externalUserId: 'sf-kunal',
        email: kunal.email,
        name: 'Kunal Sharma',
        emailProved: true,
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.tenantId).toBe(nativeId);
    expect(r.body.moduleKey).toBeNull();
    // The organization SampForce made is closed (merged), so its second accounts can no longer be used.
    expect(
      await db.collection('tenants').findOne({ _id: made.body.tenantId as never }),
    ).toMatchObject({
      mergedInto: nativeId,
    });
    for (const email of [kunal.email, manishEmail])
      expect(await db.collection('users').countDocuments({ email, tenantId: nativeId })).toBe(1);

    // SampForce's key keeps working and opens Kunal's own account.
    const t = await call<LaunchTicket>(moduleKey, 'POST', '/v1/integration/launch', {
      user: { externalUserId: 'sf-kunal' },
      view: 'embed',
    });
    expect(t.status).toBe(201);
    const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device() },
    });
    expect(s.body.user.userId).toBe(kunal._id);

    // People sync: Manish is his own account, Vijinder is new and shows in Network.
    const people = await call<PartnerPeopleResult>(
      code,
      'PUT',
      '/v1/partner/orgs/sf-frequent/people',
      {
        people: [
          {
            externalUserId: 'sf-manish',
            email: manishEmail,
            name: 'Manish Arora',
            emailProved: true,
          },
          {
            externalUserId: 'sf-vijinder',
            email: `vijinder@${own.slug}.test`,
            name: 'Vijinder Singh',
          },
        ],
      },
    );
    expect(people.body.results[0]).toMatchObject({ userId: manishId });
    expect(people.body.results[1]).toMatchObject({ outcome: 'created' });
    const vijinder = people.body.results[1]!.userId!;
    await expect
      .poll(
        () =>
          db
            .collection('network_profiles')
            .countDocuments({ homeTenantId: nativeId, homeUserId: vijinder }),
        {
          timeout: 5000,
        },
      )
      .toBe(1);
  });

  it('lists the people of a company an app creates in Network', async () => {
    const r = await call<PartnerOrgResult>(code, 'PUT', '/v1/partner/orgs/sf-new', {
      name: 'Brand New Company',
      owner: { externalUserId: 'sf-new-owner', email: 'owner@brandnewcompany.test', name: 'Owner' },
    });
    expect(r.body.created).toBe(true);
    const settings = await db.collection('tenant_settings').findOne({ tenantId: r.body.tenantId });
    expect(settings?.networkPolicy?.listMembers).toBe(true);
    const p = await call<PartnerPeopleResult>(code, 'PUT', '/v1/partner/orgs/sf-new/people', {
      people: [{ externalUserId: 'sf-asha', email: 'asha@brandnewcompany.test', name: 'Asha Rao' }],
    });
    const asha = p.body.results[0]!.userId!;
    await expect
      .poll(() => db.collection('network_profiles').countDocuments({ homeUserId: asha }), {
        timeout: 5000,
      })
      .toBe(1);
  });
});
