import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import type {
  LaunchTicket,
  PartnerCredentials,
  PartnerOrgResult,
  PartnerPeopleResult,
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

/**
 * Same email, one account (docs/sampforce-partner.md): when SampForce has proved its person's address, SampConnect uses
 * the account and organization that person already has here instead of making new ones, with no Console step.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
let key: string;
let moduleKey: string;

type Err = { error: { code: string; message: string } };
const call = async <T>(k: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${k}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as T };
};
const putOrg = <T = PartnerOrgResult>(id: string, body: object) =>
  call<T>(key, 'PUT', `/v1/partner/orgs/${id}`, { issueModuleKey: true, ...body });
const putPeople = async (id: string, people: object[]) => {
  const r = await call<PartnerPeopleResult>(key, 'PUT', `/v1/partner/orgs/${id}/people`, {
    people,
  });
  expect(r.status).toBe(200);
  return r.body.results;
};
/** A company that started in SampConnect by itself; its owner's address verified or not. */
const ownCompany = async (name: string, verified: boolean) => {
  const t = await registerTenant(h, name);
  const owner = await db.collection('users').findOne({ email: `priya@${t.slug}.test` });
  await db
    .collection('users')
    .updateOne({ _id: owner!._id }, { $set: { emailVerifiedAt: verified ? new Date() : null } });
  return {
    tenantId: owner!.tenantId as string,
    userId: owner!._id as unknown as string,
    email: owner!.email as string,
    session: t.session,
  };
};

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  const admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin);
  const r = await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
    token: admin.accessToken,
    body: { product: 'sampforce', origins: ['https://sampforce.example.com'] },
  });
  key = r.body.partnerKey;
}, 60_000);
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('the company already uses SampConnect', () => {
  it('joins the organization its owner already runs here when SampForce proved the address, with no Console step', async () => {
    const mine = await ownCompany('Frequent Research Solution Private Limited', true);
    const body = {
      name: 'Frequent Research Solutions Pvt Ltd',
      owner: { externalUserId: 'sf-kunal', email: mine.email, name: 'Kunal' },
    };
    // Not proved by SampForce: a Console Admin decides, as before.
    expect((await putOrg<Err>('sf-1', body)).status).toBe(409);
    const r = await putOrg('sf-1', { ...body, owner: { ...body.owner, emailProved: true } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      tenantId: mine.tenantId,
      created: false,
      ownerUserId: mine.userId,
    });
    moduleKey = r.body.moduleKey!.connectApiKey;
    expect(await db.collection('partner_orgs').findOne({ externalOrgId: 'sf-1' })).toMatchObject({
      tenantId: mine.tenantId,
      origin: 'adopted',
    });
    expect(
      await db.collection('partner_org_requests').findOne({ externalOrgId: 'sf-1' }),
    ).toMatchObject({ status: 'joined' });
    // SampForce, the company's first app, names it from now on (as when a Console Admin joins them).
    expect((await db.collection('tenants').findOne({ _id: mine.tenantId as never }))?.name).toBe(
      'Frequent Research Solutions Pvt Ltd',
    );

    // People sync links the owner's own account: no second account, and SampForce opens it.
    const [owner] = await putPeople('sf-1', [
      {
        externalUserId: 'sf-kunal',
        email: mine.email,
        name: 'Kunal',
        role: 'admin',
        emailProved: true,
      },
    ]);
    expect(owner).toMatchObject({ outcome: 'linked', userId: mine.userId });
    expect(await db.collection('users').countDocuments({ email: mine.email })).toBe(1);
    const t = await call<LaunchTicket>(moduleKey, 'POST', '/v1/integration/launch', {
      user: { externalUserId: 'sf-kunal' },
      view: 'embed',
    });
    expect(t.status).toBe(201);
    const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device() },
    });
    expect(s.status).toBe(200);
    expect(s.body.user.userId).toBe(mine.userId);
    // The password Kunal chose in SampConnect keeps working: nothing about his account changed.
    expect(
      (await db.collection('users').findOne({ _id: mine.userId as never }))?.passwordUnset,
    ).not.toBe(true);
  });

  it('waits for the Console when the address was never verified in SampConnect', async () => {
    const theirs = await ownCompany('Unverified Co', false);
    const r = await putOrg<Err>('sf-2', {
      name: 'Unverified Co',
      owner: { externalUserId: 'sf-x', email: theirs.email, name: 'X', emailProved: true },
    });
    expect(r.status).toBe(409);
    expect(await db.collection('partner_orgs').findOne({ externalOrgId: 'sf-2' })).toBeNull();
  });

  it('never joins an organization where the person is only a member', async () => {
    const other = await ownCompany('Client Company', true);
    const email = 'visitor@frequentvisitor.test';
    const userId = randomUUID();
    await db.collection('users').insertOne({
      _id: userId,
      tenantId: other.tenantId,
      email,
      passwordHash: 'x',
      displayName: 'Visitor',
      status: 'active',
      emailVerifiedAt: new Date(),
      createdAt: new Date(),
    } as never);
    const ws = await db.collection('workspaces').findOne({ tenantId: other.tenantId });
    await db.collection('memberships').insertOne({
      _id: randomUUID(),
      tenantId: other.tenantId,
      userId,
      workspaceId: ws!._id,
      role: 'member',
      createdAt: new Date(),
    } as never);
    const r = await putOrg<Err>('sf-3', {
      name: 'Visitor Ltd',
      owner: { externalUserId: 'sf-v', email, name: 'Visitor', emailProved: true },
    });
    // Not joined by itself: a Console Admin decides, as before.
    expect(r.status).toBe(409);
    expect(await db.collection('partner_orgs').findOne({ externalOrgId: 'sf-3' })).toBeNull();
  });
});

describe('an account in the organization whose address was never verified here', () => {
  it('is linked when SampForce proved the address; a password chosen before stops working', async () => {
    const org = (
      await putOrg('sf-4', {
        name: 'New Company',
        owner: { externalUserId: 'sf-o', email: 'owner@newcompany.test', name: 'Owner' },
      })
    ).body;
    const userId = randomUUID();
    await db.collection('users').insertOne({
      _id: userId,
      tenantId: org.tenantId,
      email: 'meera@newcompany.test',
      passwordHash: 'x',
      displayName: 'Meera',
      status: 'active',
      createdAt: new Date(),
    } as never);
    const person = { externalUserId: 'sf-meera', email: 'meera@newcompany.test', name: 'Meera' };
    const [refused] = await putPeople('sf-4', [person]);
    expect(refused).toMatchObject({ outcome: 'failed' });
    const [linked] = await putPeople('sf-4', [{ ...person, emailProved: true }]);
    expect(linked).toMatchObject({ outcome: 'linked', userId });
    const u = await db.collection('users').findOne({ _id: userId as never });
    expect(u?.emailVerifiedAt).toBeTruthy();
    expect(u?.passwordUnset).toBe(true);
    expect(u?.passwordHash).not.toBe('x');
    expect(await db.collection('users').countDocuments({ email: 'meera@newcompany.test' })).toBe(1);
  });
});
