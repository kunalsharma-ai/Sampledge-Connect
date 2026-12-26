import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import type {
  LaunchTicket,
  MyPlanExpiry,
  PartnerCircle,
  PartnerCredentials,
  PartnerOrgResult,
  PartnerPeopleResult,
  PartnerSignOutResult,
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
 * SampBidx as a partner (docs/sampbidx-partner.md): its own key on the existing `sampbidx` module, people, Console
 * guests, launch and plan dates, without changing whose circle applies in SampForce's organizations.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
let admin: Session;
let bidxKey: string;
let forceKey: string;
let org: PartnerOrgResult;

const call = async <T>(key: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as T };
};
const signIn = async (moduleKey: string, body: object) => {
  const t = await call<LaunchTicket>(moduleKey, 'POST', '/v1/integration/launch', body);
  expect(t.status).toBe(201);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device() },
  });
  expect(s.status).toBe(200);
  return { ticket: t.body, session: s.body };
};
const circle = async (s: Session) =>
  (await api<PartnerCircle>(h, 'GET', '/v1/me/partner-circle', { token: s.accessToken })).body;
const makeKey = async (product: string) =>
  (
    await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
      token: admin.accessToken,
      body: { product, origins: [`https://${product}.example.com`] },
    })
  ).body;

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin);
}, 60_000);
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('SampBidx partner', () => {
  it('has its own key, name and module key', async () => {
    const made = await makeKey('sampbidx');
    expect(made.partnerKey).toMatch(/^pk_sampbidx_/);
    expect(made.partner).toMatchObject({ product: 'sampbidx', name: 'SampBidx' });
    bidxKey = made.partnerKey;
    const r = await call<PartnerOrgResult>(bidxKey, 'PUT', '/v1/partner/orgs/bidx-1', {
      name: 'Acme Research',
      owner: { externalUserId: 'u_owner', email: 'owner@acme.test', name: 'Asha Rao' },
    });
    expect(r.status).toBe(200);
    org = r.body;
    expect(org.moduleKey?.connectApiKey).toMatch(/^sk_sampbidx_/);
    expect(org).toMatchObject({ calendarKey: null, sso: null });
    const links = await db.collection('identity_links').find({ tenantId: org.tenantId }).toArray();
    expect(links.map((l) => l.module)).toEqual(['sampbidx']);
  });

  it('makes people and Console guests, who find each other', async () => {
    const r = await call<PartnerPeopleResult>(bidxKey, 'PUT', '/v1/partner/orgs/bidx-1/people', {
      people: [
        { externalUserId: 'u_meera', email: 'meera@acme.test', name: 'Meera Shah' },
        {
          externalUserId: 'operator:op_1',
          email: 'console@sampbidx.test',
          name: 'Ravi (SampBidx Console)',
          role: 'guest',
          dmWith: ['u_owner'],
        },
      ],
    });
    expect(r.body.results.map((x) => x.outcome)).toEqual(['created', 'created']);
    const guest = r.body.results[1]!.userId!;
    expect(
      await db.collection('memberships').findOne({ tenantId: org.tenantId, userId: guest }),
    ).toMatchObject({ role: 'guest' });
    expect(
      await db
        .collection('conversation_members')
        .countDocuments({ tenantId: org.tenantId, userId: guest }),
    ).toBe(1);
  });

  it('opens as SampBidx, on a colleague, with the SampBidx circle, and signs out', async () => {
    const { ticket, session } = await signIn(org.moduleKey!.connectApiKey, {
      user: { externalUserId: 'u_meera' },
      withUser: { externalUserId: 'u_owner' },
      view: 'embed',
      mode: 'communication',
    });
    expect(ticket.url).toMatch(/^https:\/\/connect\.example\.com\/launch#code=.+&c=.+&embed=1/);
    expect(
      await db
        .collection('devices')
        .findOne({ tenantId: org.tenantId, userId: session.user.userId, revokedAt: null }),
    ).toMatchObject({ name: 'SampBidx (inside the app)', context: 'workplace' });
    const c = await circle(session);
    expect(c.linked).toBe(true);
    expect(c.userIds).toContain(org.ownerUserId);
    const out = await call<PartnerSignOutResult>(
      bidxKey,
      'POST',
      '/v1/partner/orgs/bidx-1/people/u_meera/sign-out',
    );
    expect(out.body.ended).toBe(1);
  });

  it('takes the plan dates and says to renew in SampBidx', async () => {
    const plan = (endsAt: string) =>
      call<{ stage: string }>(bidxKey, 'PUT', '/v1/partner/orgs/bidx-1/plan', {
        planName: 'Pro',
        endsAt,
      });
    const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    expect((await plan(days(200))).body.stage).toBe('active');
    expect((await plan(days(-60))).body.stage).toBe('locked');
    const { session } = await signIn(org.moduleKey!.connectApiKey, {
      user: { externalUserId: 'u_owner' },
    });
    const mine = await api<MyPlanExpiry>(h, 'GET', '/v1/plan-expiry', {
      token: session.accessToken,
    });
    expect(mine.body).toMatchObject({ stage: 'locked', canRenew: true, renewIn: 'sampbidx' });
  });
});

describe('SampForce organizations stay as they were', () => {
  it('a sampbidx module link never replaces the SampForce circle or renewal text', async () => {
    forceKey = (await makeKey('sampforce')).partnerKey;
    const o = await call<PartnerOrgResult>(forceKey, 'PUT', '/v1/partner/orgs/force-1', {
      name: 'Force Client',
      owner: { externalUserId: 'f_owner', email: 'owner@force.test', name: 'Owner' },
    });
    await call(forceKey, 'PUT', '/v1/partner/orgs/force-1/people', {
      people: [{ externalUserId: 'f_two', email: 'two@force.test', name: 'Two' }],
    });
    // The same organization also connected the SampBidx module by hand: only the owner is linked there.
    const links = db.collection('identity_links');
    const own = (await links.findOne({
      tenantId: o.body.tenantId,
      userId: o.body.ownerUserId,
    }))!;
    await links.deleteOne({ _id: own._id });
    // The sampbidx link comes first in the collection, so a query that takes any link would take it.
    await links.insertOne({ ...own, _id: `${own._id}-b` as never, module: 'sampbidx' });
    await links.insertOne(own);
    const { session } = await signIn(o.body.moduleKey!.connectApiKey, {
      user: { externalUserId: 'f_owner' },
    });
    const c = await circle(session);
    expect(c.linked).toBe(true);
    expect(c.userIds).toHaveLength(1);
    await call(forceKey, 'PUT', '/v1/partner/orgs/force-1/plan', {
      planName: 'Pro',
      endsAt: new Date(Date.now() + 90 * 86_400_000).toISOString(),
    });
    const mine = await api<MyPlanExpiry>(h, 'GET', '/v1/plan-expiry', {
      token: session.accessToken,
    });
    expect(mine.body.renewIn).toBe('sampforce');
  });
});
