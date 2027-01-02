import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import type {
  AppLaunch,
  ApplicationAdmin,
  LaunchTicket,
  MyApplications,
  PartnerCredentials,
  PartnerOpenIdentity,
  PartnerOrgResult,
  PartnerPeopleResult,
  PartnerView,
  Session,
  SignedLaunchForm,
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
 * One-click opening (docs/applications.md → One-click opening): My Applications opens a connected app signed in, over
 * the connection its chat uses. The test plays the app's server, for two companies and for a client's own copy.
 */
let h: Harness;
let mongo: MongoClient;
let db: Db;
let admin: Session;
let key: string;
let partner: PartnerView;
const orgs: Record<string, PartnerOrgResult> = {};

const OPEN = 'https://sampbidx.example.com/sampconnect/open';
const call = async <T>(k: string, method: string, path: string, body?: unknown) => {
  const r = await fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${k}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: (await r.json().catch(() => null)) as T };
};
const makeKey = async (product: string, copyFor?: string) =>
  (
    await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
      token: admin.accessToken,
      body: { product, ...(copyFor ? { copyFor } : {}) },
    })
  ).body;
const company = async (k: string, id: string, name: string, email: string) => {
  const r = await call<PartnerOrgResult>(k, 'PUT', `/v1/partner/orgs/${id}`, {
    name,
    owner: { externalUserId: `${id}-owner`, email, name: `${name} owner` },
  });
  expect(r.status).toBe(200);
  return r.body;
};
const people = async (k: string, id: string, list: object[]) => {
  const r = await call<PartnerPeopleResult>(k, 'PUT', `/v1/partner/orgs/${id}/people`, {
    people: list,
  });
  expect(r.body.results.filter((x) => x.outcome === 'failed')).toEqual([]);
};
const signIn = async (moduleKey: string, externalUserId: string) => {
  const t = await call<LaunchTicket>(moduleKey, 'POST', '/v1/integration/launch', {
    user: { externalUserId },
  });
  expect(t.status).toBe(201);
  return (
    await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device() },
    })
  ).body;
};
const card = async (s: Session, name = 'SampBidx') =>
  (await api<MyApplications>(h, 'GET', '/v1/apps', { token: s.accessToken })).body.apps.find(
    (a) => a.name === name,
  );
const launch = async (s: Session, name = 'SampBidx') =>
  api<AppLaunch>(h, 'POST', `/v1/apps/${(await card(s, name))!.id}/launch`, {
    token: s.accessToken,
    body: {},
  });
const page = (url: string) =>
  api<SignedLaunchForm>(h, 'POST', '/oidc/launch', { body: { t: url.split('#t=')[1] } });
/** The whole click: Open, SampConnect's page, and the code it posts to the app. */
const click = async (s: Session, name?: string) => {
  const l = await launch(s, name);
  expect(l.status).toBe(201);
  const f = await page(l.body.url);
  expect(f.status).toBe(200);
  return f.body;
};
const exchange = (k: string, code: string) =>
  call<PartnerOpenIdentity>(k, 'POST', '/v1/partner/open/exchange', { code });

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  admin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, admin);
  const made = await makeKey('sampbidx');
  key = made.partnerKey;
  partner = made.partner;
  orgs.a = await company(key, 'c1', 'Acme Research', 'owner@acme.test');
  orgs.b = await company(key, 'c2', 'Birla Foods', 'owner@birla.test');
  // The same name and email work in both companies: two different accounts in the app.
  await people(key, 'c1', [
    { externalUserId: '101', email: 'manish@shared.test', name: 'Manish Arora' },
    { externalUserId: '102', email: 'asha@acme.test', name: 'Asha Rao' },
    {
      externalUserId: 'operator:9',
      email: 'console@bidx.test',
      name: 'Bidx Console',
      role: 'guest',
    },
  ]);
  await people(key, 'c2', [
    { externalUserId: '201', email: 'manish@shared.test', name: 'Manish Arora' },
  ]);
}, 90_000);
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('One-click opening', () => {
  it('is off until the app says where it opens', async () => {
    const s = await signIn(orgs.a!.moduleKey!.connectApiKey, '101');
    expect((await card(s))?.oneClick).toBeNull();
    for (const openUrl of [
      'http://sampbidx.example.com/open',
      'https://sampbidx.example.com/open?next=1',
      'https://u:p@sampbidx.example.com/open',
      'javascript:alert(1)',
    ])
      expect((await call(key, 'PUT', '/v1/partner/me/open', { openUrl })).status).toBe(400);
    expect((await call(key, 'PUT', '/v1/partner/me/open', { openUrl: OPEN })).status).toBe(200);
    expect(await card(s)).toMatchObject({
      oneClick: 'ready',
      status: 'connected',
      openable: true,
      domain: 'sampbidx.example.com',
    });
  });

  it('opens each person in their own account, also with the same email in two companies', async () => {
    const cases = [
      ['a', '101', 'c1'],
      ['a', '102', 'c1'],
      ['b', '201', 'c2'],
    ] as const;
    for (const [org, user, externalOrgId] of cases) {
      const s = await signIn(orgs[org]!.moduleKey!.connectApiKey, user);
      const f = await click(s);
      expect(f).toMatchObject({ action: OPEN, field: 'code', person: { id: s.user.userId } });
      const r = await exchange(key, f.token);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({
        externalOrgId,
        externalUserId: user,
        sampconnectUserId: s.user.userId,
        email: s.user.email,
        twoStep: false,
      });
    }
  });

  it('opens the account the app sends now, not one left over from before', async () => {
    const s = await signIn(orgs.a!.moduleKey!.connectApiKey, '101');
    const tenantId = orgs.a!.tenantId;
    const links = db.collection<{ _id: string; [k: string]: unknown }>('identity_links');
    const base = { tenantId, module: 'sampbidx', userId: s.user.userId, email: s.user.email };
    // An account the app deleted and made again (from before links noted their company), and one from a company the
    // app closed: both older than the link the app sent for the account the person has now.
    await links.insertMany([
      {
        ...base,
        _id: 'stale-old-101',
        externalUserId: 'old-101',
        matchedBy: 'manual',
        createdAt: new Date('2020-01-01'),
        partnerRole: 'member',
        partnerStatus: 'active',
      },
      {
        ...base,
        _id: 'stale-gone-101',
        externalUserId: 'gone-101',
        matchedBy: 'manual',
        createdAt: new Date('2019-01-01'),
        partnerRole: 'member',
        partnerStatus: 'active',
        partnerId: partner.partnerId,
        partnerOrgId: 'gone',
      },
    ]);
    await links.updateOne(
      { tenantId, externalUserId: '101' },
      { $unset: { partnerId: '', partnerOrgId: '' } },
    );
    expect((await exchange(key, (await click(s)).token)).body).toMatchObject({
      externalOrgId: 'c1',
      externalUserId: '101',
    });

    // Once the app sends the person again, their link notes its company and wins even over a newer link from before.
    await people(key, 'c1', [
      { externalUserId: '101', email: 'manish@shared.test', name: 'Manish Arora' },
    ]);
    expect(await links.findOne({ tenantId, externalUserId: '101' })).toMatchObject({
      partnerId: partner.partnerId,
      partnerOrgId: 'c1',
    });
    await links.updateOne({ _id: 'stale-old-101' }, { $set: { createdAt: new Date() } });
    expect((await exchange(key, (await click(s)).token)).body.externalUserId).toBe('101');
    // Nothing is switched off: chat and launch keep every link.
    expect((await links.findOne({ _id: 'stale-old-101' }))?.partnerStatus).toBe('active');

    await links.deleteMany({ _id: { $in: ['stale-old-101', 'stale-gone-101'] } });
  });

  it('works once: the ticket, the code, and two requests at the same moment', async () => {
    const s = await signIn(orgs.a!.moduleKey!.connectApiKey, '101');
    const l = await launch(s);
    const f = await page(l.body.url);
    expect((await page(l.body.url)).status).toBeGreaterThanOrEqual(400);
    const both = await Promise.all([exchange(key, f.body.token), exchange(key, f.body.token)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 404]);
    expect((await exchange(key, 'x'.repeat(43))).status).toBe(404);
  });

  it('refuses the code to another app, and it is spent', async () => {
    const other = (await makeKey('samptrek')).partnerKey;
    const s = await signIn(orgs.a!.moduleKey!.connectApiKey, '101');
    const f = await click(s);
    expect((await exchange(other, f.token)).status).toBe(404);
    expect((await exchange(key, f.token)).status).toBe(404);
  });

  it('says when two-step verification was passed', async () => {
    const s = await signIn(orgs.a!.moduleKey!.connectApiKey, '101');
    await db
      .collection('devices')
      .updateMany({ userId: s.user.userId }, { $set: { signInMethod: 'password+totp' } });
    expect((await exchange(key, (await click(s)).token)).body.twoStep).toBe(true);
  });

  it('shows a clear message to someone without an account there, and makes none', async () => {
    const s = await signIn(orgs.a!.moduleKey!.connectApiKey, '102');
    await db
      .collection('identity_links')
      .updateOne(
        { externalUserId: '102' },
        { $set: { externalUserId: '102', module: 'sampcrew' } },
      );
    expect(await card(s)).toMatchObject({
      oneClick: 'no_account',
      status: 'no_account',
      openable: false,
    });
    const before = await db.collection('identity_links').countDocuments({});
    const l = await launch(s);
    expect(l.status).toBe(409);
    expect(JSON.stringify(l.body)).toContain('Ask your SampBidx admin');
    expect(await db.collection('identity_links').countDocuments({})).toBe(before);
    await db
      .collection('identity_links')
      .updateOne({ externalUserId: '102' }, { $set: { module: 'sampbidx' } });
  });

  it('never opens the app’s own Console account', async () => {
    const s = await signIn(orgs.a!.moduleKey!.connectApiKey, 'operator:9');
    expect((await card(s))?.oneClick ?? null).toBeNull();
  });

  it('refuses after the click when the person left the app or an admin took access away', async () => {
    const s = await signIn(orgs.a!.moduleKey!.connectApiKey, '101');
    const gone = await click(s);
    await db
      .collection('identity_links')
      .updateOne({ externalUserId: '101' }, { $set: { partnerStatus: 'inactive' } });
    expect((await exchange(key, gone.token)).status).toBe(404);
    await db
      .collection('identity_links')
      .updateOne({ externalUserId: '101' }, { $set: { partnerStatus: 'active' } });

    const off = await click(s);
    const appId = (await card(s))!.id;
    await db
      .collection<{ _id: string }>('applications')
      .updateOne({ _id: appId }, { $set: { enabled: false } });
    expect((await exchange(key, off.token)).status).toBe(404);
    await db
      .collection<{ _id: string }>('applications')
      .updateOne({ _id: appId }, { $set: { enabled: true } });
    expect((await exchange(key, (await click(s)).token)).status).toBe(200);
  });

  it('tells the admin there is nothing to set up', async () => {
    const s = await signIn(orgs.a!.moduleKey!.connectApiKey, 'c1-owner');
    const r = await api<{ apps: ApplicationAdmin[] }>(h, 'GET', '/v1/admin/apps', {
      token: s.accessToken,
    });
    expect(r.body.apps.find((a) => a.name === 'SampBidx')).toMatchObject({
      oneClick: 'ready',
      status: 'connected',
    });
  });
});

describe('An app added in the Console later', () => {
  it('gets its card by itself, once, and a deleted card stays deleted', async () => {
    const made = await api(h, 'POST', '/v1/platform/samp-apps', {
      token: admin.accessToken,
      body: { key: 'sampnext', name: 'SampNext', color: '#0ea5e9' },
    });
    expect(made.status).toBe(201);
    const k = (await makeKey('sampnext')).partnerKey;
    const org = await company(k, 'n1', 'Nexa', 'owner@nexa.test');
    const openUrl = 'https://next.example.com/sampconnect/open';
    await call(k, 'PUT', '/v1/partner/me/open', { openUrl });
    const s = await signIn(org.moduleKey!.connectApiKey, 'n1-owner');
    await Promise.all([card(s, 'SampNext'), card(s, 'SampNext')]);
    expect(
      await db
        .collection('applications')
        .countDocuments({ tenantId: org.tenantId, seedKey: 'sampnext' }),
    ).toBe(1);
    expect((await exchange(k, (await click(s, 'SampNext')).token)).body.externalOrgId).toBe('n1');
    await db.collection('applications').deleteOne({ tenantId: org.tenantId, seedKey: 'sampnext' });
    expect(await card(s, 'SampNext')).toBeUndefined();
  });
});

describe('A client with its own copy of the app', () => {
  let copy: string;
  let own: PartnerOrgResult;
  it('gets its own code; the shared one keeps working', async () => {
    const made = await makeKey('sampbidx', 'Cipla');
    copy = made.partnerKey;
    expect(made.partner).toMatchObject({ copyFor: 'Cipla', name: 'SampBidx (Cipla)' });
    own = await company(copy, 'c1', 'Cipla', 'owner@cipla.test');
    // The same company id and user id as Acme in the shared app: no mix-up.
    await people(copy, 'c1', [{ externalUserId: '101', email: 'ravi@cipla.test', name: 'Ravi' }]);
    const openUrl = 'https://bids.cipla.example/sampconnect/open';
    await call(copy, 'PUT', '/v1/partner/me/open', { openUrl });
    const ravi = await signIn(own.moduleKey!.connectApiKey, '101');
    const f = await click(ravi);
    expect(f.action).toBe(openUrl);
    expect((await exchange(key, f.token)).status).toBe(404);
    const r = await exchange(copy, (await click(ravi)).token);
    expect(r.body).toMatchObject({ externalUserId: '101', email: 'ravi@cipla.test' });

    const manish = await signIn(orgs.a!.moduleKey!.connectApiKey, '101');
    const g = await click(manish);
    expect(g.action).toBe(OPEN);
    expect((await exchange(copy, g.token)).status).toBe(404);
  });

  it('cannot walk into another organization by saying an email is proved', async () => {
    const victim = (await registerTenant(h, 'Victim Ltd')).session;
    await db
      .collection<{ _id: string }>('users')
      .updateOne({ _id: victim.user.userId }, { $set: { emailVerifiedAt: new Date() } });
    const r = await call<PartnerOrgResult>(copy, 'PUT', '/v1/partner/orgs/evil', {
      name: 'Something Else',
      owner: {
        externalUserId: 'evil',
        email: victim.user.email,
        name: 'Not them',
        emailProved: true,
      },
    });
    expect(r.body?.tenantId).not.toBe(victim.tenant.tenantId);
    expect(
      await db.collection('partner_orgs').countDocuments({ tenantId: victim.tenant.tenantId }),
    ).toBe(0);
  });

  it('stops at once when its code is switched off', async () => {
    const ravi = await signIn(own.moduleKey!.connectApiKey, '101');
    const f = await click(ravi);
    const list = await api<PartnerView[]>(h, 'GET', '/v1/platform/partners', {
      token: admin.accessToken,
    });
    const id = list.body.find((p) => p.copyFor === 'Cipla')!.partnerId;
    expect(id).not.toBe(partner.partnerId);
    await api(h, 'DELETE', `/v1/platform/partners/${id}/key`, { token: admin.accessToken });
    expect((await exchange(copy, f.token)).status).toBe(401);
    expect((await card(ravi))?.oneClick ?? null).toBeNull();
    const manish = await signIn(orgs.a!.moduleKey!.connectApiKey, '101');
    expect((await card(manish))?.oneClick).toBe('ready');
  });
});
