import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import type {
  CompanyMatchView,
  LaunchTicket,
  MyPlanExpiry,
  PartnerCircle,
  PartnerCredentials,
  PartnerOrgLinkView,
  PartnerOrgResult,
  PartnerPeopleResult,
  PartnerProduct,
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
 * One chat for a company that uses several Samp apps (docs/company-chat.md): the Console confirms once that it is the
 * same company, then its people share one organization, have one account each, and notify each other in every app.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
let admin: Session;
const keys: Record<string, string> = {};
const moduleKeys: Record<string, string> = {};
let force: PartnerOrgResult;

type Err = { error: { code: string; message: string; details?: { reason?: string } } };
const call = async <T>(key: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as T };
};
const putOrg = async <T = PartnerOrgResult>(p: PartnerProduct, id: string, body: object) => {
  const r = await call<T>(keys[p]!, 'PUT', `/v1/partner/orgs/${id}`, {
    issueModuleKey: !moduleKeys[p],
    ...body,
  });
  const key = (r.body as Partial<PartnerOrgResult> | null)?.moduleKey?.connectApiKey;
  if (key && !moduleKeys[p]) moduleKeys[p] = key;
  return r;
};
const putPeople = async (p: PartnerProduct, id: string, people: object[]) => {
  const r = await call<PartnerPeopleResult>(keys[p]!, 'PUT', `/v1/partner/orgs/${id}/people`, {
    people,
  });
  expect(r.status).toBe(200);
  return r.body.results;
};
const launch = (p: PartnerProduct, externalUserId: string) =>
  call<LaunchTicket>(moduleKeys[p]!, 'POST', '/v1/integration/launch', {
    user: { externalUserId },
    view: 'embed',
    mode: 'communication',
  });
const signIn = async (p: PartnerProduct, externalUserId: string) => {
  const t = await launch(p, externalUserId);
  expect(t.status).toBe(201);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device() },
  });
  expect(s.status).toBe(200);
  return s.body;
};
const circle = async (s: Session) =>
  (await api<PartnerCircle>(h, 'GET', '/v1/me/partner-circle', { token: s.accessToken })).body;
const console_ = <T>(method: 'GET' | 'POST', path: string, body?: unknown, who = admin) =>
  api<T>(h, method, `/v1/platform/partners${path}`, { token: who.accessToken, body });
const matches = async () => (await console_<CompanyMatchView[]>('GET', '/company-matches')).body;
const userOf = (tenantId: string, email: string) =>
  db.collection('users').findOne({ tenantId, email });
const roleOf = async (tenantId: string, userId: unknown) =>
  (await db.collection('memberships').findOne({ tenantId, userId }))?.role;
const orgBody = {
  name: 'Northwind Research',
  owner: { externalUserId: 'f_owner', email: 'owner@northwind.test', name: 'Asha Rao' },
};
const bidxBody = {
  name: 'Northwind Research Pvt. Ltd.',
  owner: { externalUserId: 'b_omar', email: 'omar@northwind.test', name: 'Omar Diaz' },
};

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin);
  for (const product of ['sampforce', 'sampbidx', 'samptrek'] as const) {
    const r = await console_<PartnerCredentials>('POST', '', {
      product,
      origins: [`https://${product}.example.com`],
    });
    keys[product] = r.body.partnerKey;
  }
  force = (await putOrg('sampforce', 'f-1', orgBody)).body;
  moduleKeys.sampforce = force.moduleKey!.connectApiKey;
  await putPeople('sampforce', 'f-1', [
    { externalUserId: 'f_owner', email: 'owner@northwind.test', name: 'Asha Rao', role: 'admin' },
    {
      externalUserId: 'f_meera',
      email: 'meera@northwind.test',
      name: 'Meera Shah',
      title: 'Sales',
    },
  ]);
}, 60_000);
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('the same company in a second Samp app', () => {
  it('waits for the Console instead of making a second organization', async () => {
    for (let i = 0; i < 2; i++) {
      const r = await putOrg<Err>('sampbidx', 'b-1', bidxBody);
      expect(r.status).toBe(409);
      expect(JSON.stringify(r.body)).toContain('company_confirmation');
      // It does not tell the other app which company it found.
      expect(JSON.stringify(r.body)).not.toContain(force.tenantId);
    }
    expect(await db.collection('partner_orgs').countDocuments()).toBe(1);
    const list = await matches();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      product: 'sampbidx',
      name: 'Northwind Research Pvt. Ltd.',
      candidates: [
        {
          tenantId: force.tenantId,
          ownerEmail: 'owner@northwind.test',
          people: 2,
          products: ['sampforce'],
        },
      ],
    });
  });

  it('is decided by Console operators only, among the companies shown', async () => {
    const [m] = await matches();
    const other = (await registerTenant(h, 'Outsider Ltd')).session;
    const join = { decision: 'join', tenantId: force.tenantId };
    expect((await console_('GET', '/company-matches', undefined, other)).status).toBe(403);
    expect((await console_('POST', `/company-matches/${m!.requestId}`, join, other)).status).toBe(
      403,
    );
    expect(
      (
        await console_('POST', `/company-matches/${m!.requestId}`, {
          decision: 'join',
          tenantId: other.tenant.tenantId,
        })
      ).status,
    ).toBe(404);
  });

  it('joins once confirmed, and the first app keeps naming the organization', async () => {
    const [m] = await matches();
    const done = await console_<CompanyMatchView[]>('POST', `/company-matches/${m!.requestId}`, {
      decision: 'join',
      tenantId: force.tenantId,
    });
    expect(done.status).toBe(200);
    expect(done.body).toEqual([]);
    const r = await putOrg('sampbidx', 'b-1', bidxBody);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      tenantId: force.tenantId,
      created: false,
      name: 'Northwind Research',
    });
    moduleKeys.sampbidx = r.body.moduleKey!.connectApiKey;
    const partners = (await console_<{ partnerId: string; product: string }[]>('GET', '')).body;
    const forceId = partners.find((p) => p.product === 'sampforce')!.partnerId;
    const orgs = (await console_<PartnerOrgLinkView[]>('GET', `/${forceId}/orgs`)).body;
    expect(orgs[0]!.alsoIn).toEqual(['sampbidx']);
  });

  it('gives one account per person, with the first app’s details and the highest role', async () => {
    const results = await putPeople('sampbidx', 'b-1', [
      { externalUserId: 'b_omar', email: 'omar@northwind.test', name: 'Omar Diaz', role: 'admin' },
      { externalUserId: 'b_lena', email: 'lena@northwind.test', name: 'Lena Fox' },
      {
        externalUserId: 'b_meera',
        email: 'meera@northwind.test',
        name: 'M. Shah',
        title: 'Bids',
        role: 'admin',
      },
    ]);
    const meera = (await userOf(force.tenantId, 'meera@northwind.test'))!;
    expect(results.map((x) => x.userId)).toContain(meera._id);
    expect(meera).toMatchObject({ displayName: 'Meera Shah', title: 'Sales' });
    expect(await roleOf(force.tenantId, meera._id)).toBe('admin');
    // SampForce still lists Meera as a member: SampBidx's admin role stands.
    await putPeople('sampforce', 'f-1', [
      { externalUserId: 'f_meera', email: 'meera@northwind.test', name: 'Meera Shah' },
    ]);
    expect(await roleOf(force.tenantId, meera._id)).toBe('admin');
    // Until SampBidx takes it back.
    await putPeople('sampbidx', 'b-1', [
      { externalUserId: 'b_meera', email: 'meera@northwind.test', name: 'M. Shah' },
    ]);
    expect(await roleOf(force.tenantId, meera._id)).toBe('member');
    expect(await roleOf(force.tenantId, force.ownerUserId)).toBe('owner');
  });

  it('lets a SampForce person and a SampBidx person write to and notify each other', async () => {
    const asha = await signIn('sampforce', 'f_owner');
    const lena = await signIn('sampbidx', 'b_lena');
    const ca = await circle(asha);
    const cl = await circle(lena);
    expect(ca.userIds).toContain(lena.user.userId);
    expect(cl.userIds).toContain(asha.user.userId);
    expect(ca.apps[lena.user.userId]).toEqual(['sampbidx']);
    expect(cl.apps[asha.user.userId]).toEqual(['sampforce']);
    const both = (await userOf(force.tenantId, 'meera@northwind.test'))!._id as unknown as string;
    expect([...ca.apps[both]!].sort()).toEqual(['sampbidx', 'sampforce']);
    const dm = await api<{ conversationId: string }>(h, 'POST', '/v1/conversations', {
      token: asha.accessToken,
      body: { kind: 'dm', memberIds: [lena.user.userId] },
    });
    expect(dm.status).toBeLessThan(300);
    const hers = await api<{ conversationId: string }[]>(h, 'GET', '/v1/conversations', {
      token: lena.accessToken,
    });
    expect(JSON.stringify(hers.body)).toContain(dm.body.conversationId);
  });

  it('keeps the chat open while one app’s plan runs, and names the app to renew in', async () => {
    const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
    const plan = async (p: PartnerProduct, id: string, endsAt: string) =>
      (
        await call<{ stage: string }>(keys[p]!, 'PUT', `/v1/partner/orgs/${id}/plan`, {
          planName: 'Pro',
          endsAt,
        })
      ).body.stage;
    expect(await plan('sampforce', 'f-1', days(-60))).toBe('locked');
    expect(await plan('sampbidx', 'b-1', days(200))).toBe('active');
    expect(await plan('sampforce', 'f-1', days(-50))).toBe('active');
    expect(await plan('sampbidx', 'b-1', days(-40))).toBe('locked');
    const asha = await signIn('sampforce', 'f_owner');
    const mine = await api<MyPlanExpiry>(h, 'GET', '/v1/plan-expiry', { token: asha.accessToken });
    expect(mine.body).toMatchObject({ stage: 'locked', renewIn: 'sampbidx' });
    expect(await plan('sampforce', 'f-1', days(300))).toBe('active');
  });

  it('switches a feature off only when no app has it on', async () => {
    const off = async () =>
      Object.keys(
        (
          await db
            .collection('entitlement_overrides')
            .findOne({ tenantId: force.tenantId, subject: 'workspace', by: 'workspace' })
        )?.rules ?? {},
      ).sort();
    const video = ['calls.group_video', 'calls.video'];
    // SampBidx says nothing about video calls: SampForce decides.
    await putOrg('sampforce', 'f-1', { ...orgBody, features: { videoCalls: false } });
    expect(await off()).toEqual(video);
    await putOrg('sampbidx', 'b-1', { ...bidxBody, features: { videoCalls: true } });
    expect(await off()).toEqual([]);
    await putOrg('sampbidx', 'b-1', { ...bidxBody, features: { videoCalls: false } });
    expect(await off()).toEqual(video);
    await putOrg('sampforce', 'f-1', { ...orgBody, features: { videoCalls: true } });
    expect(await off()).toEqual([]);
  });

  it('ends an account only when no app has the person any more', async () => {
    const off = (p: PartnerProduct, id: string, ext: string) =>
      putPeople(p, id, [
        {
          externalUserId: ext,
          email: 'meera@northwind.test',
          name: 'Meera Shah',
          status: 'removed',
        },
      ]);
    const status = async () => (await userOf(force.tenantId, 'meera@northwind.test'))!.status;
    expect((await off('sampforce', 'f-1', 'f_meera'))[0]!.outcome).toBe('deactivated');
    expect(await status()).toBe('active');
    expect((await launch('sampforce', 'f_meera')).status).toBe(404);
    expect((await launch('sampbidx', 'b_meera')).status).toBe(201);
    await off('sampbidx', 'b-1', 'b_meera');
    expect(await status()).toBe('deactivated');
  });

  it('suspends for one app’s people only, until every app suspends', async () => {
    const lena = await signIn('sampbidx', 'b_lena');
    const asha = await signIn('sampforce', 'f_owner');
    const works = async (s: Session) =>
      (await api(h, 'GET', '/v1/me/partner-circle', { token: s.accessToken })).status === 200;
    await putOrg('sampbidx', 'b-1', { ...bidxBody, status: 'suspended' });
    expect(await works(asha)).toBe(true);
    expect(await works(lena)).toBe(false);
    expect((await launch('sampbidx', 'b_lena')).status).toBe(404);
    const r = await putOrg('sampforce', 'f-1', { ...orgBody, status: 'suspended' });
    expect(r.body.status).toBe('suspended');
    expect((await launch('sampforce', 'f_owner')).status).not.toBe(201);
    await putOrg('sampbidx', 'b-1', bidxBody);
    await putOrg('sampforce', 'f-1', orgBody);
    expect((await launch('sampbidx', 'b_lena')).status).toBe(201);
    expect((await launch('sampforce', 'f_owner')).status).toBe(201);
  });
});

describe('other companies', () => {
  it('get their own organization when the Console says so, and stay invisible to each other', async () => {
    const body = {
      name: 'Northwind Research',
      owner: { externalUserId: 't_1', email: 'tom@elsewhere.test', name: 'Tom Hill' },
    };
    expect((await putOrg('samptrek', 't-1', body)).status).toBe(409);
    const [m] = await matches();
    await console_('POST', `/company-matches/${m!.requestId}`, { decision: 'separate' });
    const r = await putOrg('samptrek', 't-1', body);
    expect(r.body).toMatchObject({ created: true });
    expect(r.body.tenantId).not.toBe(force.tenantId);
    moduleKeys.samptrek = r.body.moduleKey!.connectApiKey;
    expect(moduleKeys.samptrek).toMatch(/^sk_samptrek_/);
    const tom = await signIn('samptrek', 't_1');
    expect(await circle(tom)).toEqual({
      linked: true,
      userIds: [],
      apps: {},
      via: 'samptrek',
    });
  });

  it('are never held when nothing matches, also with a public mail address', async () => {
    await putOrg('sampforce', 'f-2', {
      name: 'One Person',
      owner: { externalUserId: 'x', email: 'one@gmail.com', name: 'One' },
    });
    const r = await putOrg('sampbidx', 'b-2', {
      name: 'Another Person',
      owner: { externalUserId: 'y', email: 'two@gmail.com', name: 'Two' },
    });
    expect(r.status).toBe(200);
    expect(r.body.created).toBe(true);
    expect(await matches()).toEqual([]);
  });
});
