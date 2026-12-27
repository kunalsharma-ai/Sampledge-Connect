import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import { uuidv7 } from '@sampledge/contracts';
import type {
  LaunchTicket,
  PartnerCircle,
  PartnerCredentials,
  PartnerOrgLinkView,
  PartnerOrgResult,
  PartnerPeopleResult,
  PartnerSignOutResult,
  Session,
} from '@sampledge/contracts';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * SampCrew as a second partner (docs/sampcrew-partner.md): its own key and module, its people sign
 * in through launch codes and are signed out with SampCrew, an organization that used SampConnect
 * before is adopted without a second account for anyone, and a person keeps their personal
 * SampConnect Network account (connections and all) by proving it with its own sign-in.
 */
let h: Harness;
let consoleAdmin: Session;
let crewKey: string;
let crewPartnerId: string;
let org: PartnerOrgResult;
const ORIGIN = 'https://crew.example.com';

const asPartner = <T>(method: string, path: string, body?: unknown, key = crewKey) =>
  fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as T }));

const launch = (key: string, externalUserId: string) =>
  fetch(`${h.url}/v1/integration/launch`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ user: { externalUserId }, view: 'embed' }),
  }).then(async (r) => ({ status: r.status, body: (await r.json()) as LaunchTicket }));

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  consoleAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, consoleAdmin);
}, 60_000);
afterAll(() => h?.close());

describe('SampCrew partner key', () => {
  it('is made for the SampCrew product and named after it', async () => {
    const r = await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
      token: consoleAdmin.accessToken,
      body: { product: 'sampcrew', origins: [ORIGIN] },
    });
    expect(r.status).toBe(201);
    expect(r.body.partnerKey).toMatch(/^pk_sampcrew_/);
    expect(r.body.partner).toMatchObject({ product: 'sampcrew', name: 'SampCrew' });
    crewKey = r.body.partnerKey;
    crewPartnerId = r.body.partner.partnerId;
    const me = await asPartner<{ product: string; name: string }>('GET', '/v1/partner/me');
    expect(me.body).toMatchObject({ product: 'sampcrew', name: 'SampCrew' });
  });

  it('keys made without a product stay SampForce keys', async () => {
    const r = await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
      token: consoleAdmin.accessToken,
      body: { origins: [] },
    });
    expect(r.body.partnerKey).toMatch(/^pk_sampforce_/);
    expect(r.body.partner).toMatchObject({ product: 'sampforce', name: 'SampForce' });
  });
});

describe('organizations, people and launch through the sampcrew module', () => {
  it('creates the company with a sampcrew module key and no SampForce extras', async () => {
    const r = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/crew-tenant-1', {
      name: 'Frequent Research',
      owner: { externalUserId: 'crew-owner', email: 'owner@frequent.test', name: 'Owner' },
    });
    expect(r.status).toBe(200);
    org = r.body;
    expect(org.moduleKey?.connectApiKey).toMatch(/^sk_sampcrew_/);
    const c = await MongoClient.connect(h.mongoUrl);
    try {
      const t = await c
        .db(h.dbName)
        .collection<{ _id: string }>('tenants')
        .findOne({ _id: org.tenantId });
      expect(
        (t as { limits?: { grantedIntegrations?: string[] } }).limits?.grantedIntegrations,
      ).toBeUndefined();
      const links = await c
        .db(h.dbName)
        .collection('identity_links')
        .find({ tenantId: org.tenantId })
        .toArray();
      expect(links.map((l) => l.module)).toEqual(['sampcrew']);
    } finally {
      await c.close();
    }
  });

  it('creates 105 people over two calls (bulk), each exactly once', async () => {
    const all = Array.from({ length: 105 }, (_, i) => ({
      externalUserId: `crew-user-${i}`,
      email: `p${i}@frequent.test`,
      name: `Person ${i}`,
      title: i < 5 ? 'HR Workspace' : 'Employee Workspace',
    }));
    const first = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/crew-tenant-1/people',
      { people: all.slice(0, 100) },
    );
    const second = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/crew-tenant-1/people',
      { people: all.slice(100) },
    );
    const outcomes = [...first.body.results, ...second.body.results].map((x) => x.outcome);
    expect(outcomes).toEqual(Array(105).fill('created'));
    const again = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/crew-tenant-1/people',
      { people: all.slice(0, 100) },
    );
    expect(again.body.results.every((x) => x.outcome === 'unchanged')).toBe(true);
  });

  it('opens SampConnect as "SampCrew" and signs out only what SampCrew opened', async () => {
    const t = await launch(org.moduleKey!.connectApiKey, 'crew-user-1');
    expect(t.status).toBe(201);
    expect(t.body.url).toMatch(
      /^https:\/\/connect\.example\.com\/launch#code=.+&embed=1&app=sampcrew$/,
    );
    const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device() },
    });
    expect(s.status).toBe(200);
    const c = await MongoClient.connect(h.mongoUrl);
    try {
      const d = await c
        .db(h.dbName)
        .collection('devices')
        .findOne({ tenantId: org.tenantId, userId: s.body.user.userId, revokedAt: null });
      expect(d).toMatchObject({ name: 'SampCrew (inside the app)', signInMethod: 'launch' });
    } finally {
      await c.close();
    }
    expect((await api(h, 'GET', '/v1/me', { token: s.body.accessToken })).status).toBe(200);
    // Inside SampCrew, SampConnect notifies for the organization's other SampCrew people.
    const circle = await api<PartnerCircle>(h, 'GET', '/v1/me/partner-circle', {
      token: s.body.accessToken,
    });
    expect(circle.body.linked).toBe(true);
    expect(circle.body.userIds).toHaveLength(105); // 104 other people and the owner
    expect(circle.body.userIds).not.toContain(s.body.user.userId);
    const out = await asPartner<PartnerSignOutResult>(
      'POST',
      '/v1/partner/orgs/crew-tenant-1/people/crew-user-1/sign-out',
    );
    expect(out.body).toEqual({ externalUserId: 'crew-user-1', ended: 1 });
    expect((await api(h, 'GET', '/v1/me', { token: s.body.accessToken })).status).toBe(401);
    // Another partner's people, or an unknown person, are not found.
    expect(
      (await asPartner('POST', '/v1/partner/orgs/crew-tenant-1/people/nobody/sign-out')).status,
    ).toBe(404);
  });
});

describe('support conversations for SampCrew help questions', () => {
  type Conv = { conversationId: string; created: boolean; added: number; missing: string[] };
  const ref = 'help-query-0001';

  it('adds the "SampCrew Support" account as a guest: no seat, not in #general', async () => {
    const r = await asPartner<PartnerPeopleResult>('PUT', '/v1/partner/orgs/crew-tenant-1/people', {
      people: [
        {
          externalUserId: 'sampcrew-support',
          email: 'support@sampcrew.test',
          name: 'SampCrew Support',
          role: 'guest',
        },
      ],
    });
    expect(r.body.results[0]).toMatchObject({ outcome: 'created' });
    const c = await MongoClient.connect(h.mongoUrl);
    try {
      const db = c.db(h.dbName);
      const userId = r.body.results[0]!.userId!;
      expect(
        await db.collection('memberships').findOne({ tenantId: org.tenantId, userId }),
      ).toMatchObject({ role: 'guest' });
      const general = await db
        .collection('conversations')
        .findOne({ tenantId: org.tenantId, name: 'general' });
      expect(
        await db
          .collection('conversation_members')
          .findOne({ tenantId: org.tenantId, conversationId: general?._id, userId }),
      ).toBeNull();
    } finally {
      await c.close();
    }
    // A member's account is never turned into a guest, nor the other way round.
    const swap = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/crew-tenant-1/people',
      {
        people: [
          {
            externalUserId: 'crew-user-2',
            email: 'p2@frequent.test',
            name: 'Person 2',
            role: 'guest',
          },
        ],
      },
    );
    expect(swap.body.results[0]).toMatchObject({ outcome: 'failed' });
  });

  it('makes one conversation per question, adds people later, never twice', async () => {
    const first = await asPartner<Conv>(
      'PUT',
      `/v1/partner/orgs/crew-tenant-1/support-conversations/${ref}`,
      {
        title: 'HQ-00001 · Leave not showing',
        ownerExternalUserId: 'crew-user-10',
        memberExternalUserIds: ['crew-user-1', 'not-made-yet'],
      },
    );
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ created: true, added: 2, missing: ['not-made-yet'] });
    const again = await asPartner<Conv>(
      'PUT',
      `/v1/partner/orgs/crew-tenant-1/support-conversations/${ref}`,
      {
        title: 'HQ-00001 · Leave not showing',
        ownerExternalUserId: 'crew-user-10',
        memberExternalUserIds: ['crew-user-1', 'sampcrew-support'],
      },
    );
    expect(again.body).toMatchObject({
      conversationId: first.body.conversationId,
      created: false,
      added: 1,
    });
    const c = await MongoClient.connect(h.mongoUrl);
    try {
      const db = c.db(h.dbName);
      const members = await db
        .collection('conversation_members')
        .find({ tenantId: org.tenantId, conversationId: first.body.conversationId })
        .toArray();
      expect(members).toHaveLength(3);
      expect(
        await db
          .collection('conversations')
          .countDocuments({ tenantId: org.tenantId, name: 'HQ-00001 · Leave not showing' }),
      ).toBe(1);
    } finally {
      await c.close();
    }
  });

  it('posts messages and notices once each, only from members', async () => {
    const id = uuidv7();
    const path = `/v1/partner/orgs/crew-tenant-1/support-conversations/${ref}/messages`;
    const m1 = await asPartner<{ messageId: string; duplicate: boolean }>('POST', path, {
      clientMessageId: id,
      externalUserId: 'crew-user-10',
      text: 'Written while SampConnect was away',
    });
    expect(m1.status).toBe(200);
    expect(m1.body.duplicate).toBe(false);
    const m2 = await asPartner<{ messageId: string; duplicate: boolean }>('POST', path, {
      clientMessageId: id,
      externalUserId: 'crew-user-10',
      text: 'Written while SampConnect was away',
    });
    expect(m2.body).toEqual({ messageId: m1.body.messageId, duplicate: true });
    const noticeId = uuidv7();
    const n1 = await asPartner<{ messageId: string; duplicate: boolean }>('POST', path, {
      clientMessageId: noticeId,
      externalUserId: null,
      text: 'Status: In Progress',
    });
    const n2 = await asPartner<{ messageId: string; duplicate: boolean }>('POST', path, {
      clientMessageId: noticeId,
      externalUserId: null,
      text: 'Status: In Progress',
    });
    expect(n2.body).toEqual({ messageId: n1.body.messageId, duplicate: true });
    const guest = await asPartner('POST', path, {
      clientMessageId: uuidv7(),
      externalUserId: 'sampcrew-support',
      text: 'Hello from SampCrew Support',
    });
    expect(guest.status).toBe(200);
    const outsider = await asPartner('POST', path, {
      clientMessageId: uuidv7(),
      externalUserId: 'crew-user-50',
      text: 'Not mine',
    });
    expect(outsider.status).toBe(403);
    expect(
      (
        await asPartner(
          'POST',
          '/v1/partner/orgs/crew-tenant-1/support-conversations/unknown/messages',
          { clientMessageId: uuidv7(), externalUserId: null, text: 'x' },
        )
      ).status,
    ).toBe(404);
  });

  it('opens SampConnect straight in the conversation', async () => {
    const conv = await asPartner<Conv>(
      'PUT',
      `/v1/partner/orgs/crew-tenant-1/support-conversations/${ref}`,
      { title: 'HQ-00001 · Leave not showing', ownerExternalUserId: 'crew-user-10' },
    );
    const r = await fetch(`${h.url}/v1/integration/launch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
      },
      body: JSON.stringify({
        user: { externalUserId: 'sampcrew-support' },
        view: 'tab',
        conversationId: conv.body.conversationId,
      }),
    });
    expect(r.status).toBe(201);
  });
});

describe('an organization that used SampConnect before SampCrew', () => {
  it('is adopted by a Console operator and its people are linked, not duplicated', async () => {
    const before = await registerTenant(h, 'Already On Connect');
    const ravi = await inviteAndLogin(h, before.session, before.slug, 'Ravi Kumar');
    const someone = (await registerTenant(h, 'Not Console')).session;
    expect(
      (
        await api(h, 'POST', `/v1/platform/partners/${crewPartnerId}/orgs`, {
          token: someone.accessToken,
          body: { tenantSlug: before.slug, externalOrgId: 'crew-tenant-2' },
        })
      ).status,
    ).toBe(403);
    const r = await api<PartnerOrgLinkView>(
      h,
      'POST',
      `/v1/platform/partners/${crewPartnerId}/orgs`,
      {
        token: consoleAdmin.accessToken,
        body: { tenantSlug: before.slug, externalOrgId: 'crew-tenant-2' },
      },
    );
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ origin: 'adopted', externalOrgId: 'crew-tenant-2' });
    const twice = await api(h, 'POST', `/v1/platform/partners/${crewPartnerId}/orgs`, {
      token: consoleAdmin.accessToken,
      body: { tenantSlug: before.slug, externalOrgId: 'crew-tenant-3' },
    });
    expect(twice.status).toBe(409);
    // SampCrew's next organization call gets the launch key; the people call links Ravi.
    const o = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/crew-tenant-2', {
      name: 'Already On Connect',
      owner: {
        externalUserId: 'crew-2-owner',
        email: `priya@${before.slug}.test`,
        name: 'Priya Owner',
      },
      issueModuleKey: true,
    });
    expect(o.body).toMatchObject({ created: false, tenantId: before.session.tenant.tenantId });
    expect(o.body.moduleKey?.connectApiKey).toMatch(/^sk_sampcrew_/);
    const p = await asPartner<PartnerPeopleResult>('PUT', '/v1/partner/orgs/crew-tenant-2/people', {
      people: [
        {
          externalUserId: 'crew-2-owner',
          email: `priya@${before.slug}.test`,
          name: 'Priya Owner',
          role: 'admin',
        },
        {
          externalUserId: 'crew-2-ravi',
          email: `ravi.kumar@${before.slug}.test`,
          name: 'Ravi Kumar',
        },
      ],
    });
    expect(p.body.results.map((x) => [x.outcome, x.userId])).toEqual([
      ['linked', before.session.user.userId],
      ['linked', ravi.user.userId],
    ]);
    const list = await api<PartnerOrgLinkView[]>(
      h,
      'GET',
      `/v1/platform/partners/${crewPartnerId}/orgs`,
      { token: consoleAdmin.accessToken },
    );
    expect(list.body.map((x) => [x.externalOrgId, x.origin]).sort()).toEqual([
      ['crew-tenant-1', 'created'],
      ['crew-tenant-2', 'adopted'],
    ]);
  });
});

describe('linking an existing personal SampConnect Network account', () => {
  it('keeps the personal account and its connections, proven by its own sign-in', async () => {
    const work = await registerTenant(h, 'Claim Co');
    const friendOrg = await registerTenant(h, 'Friend Org');
    // Meera had a personal account and a connection before her company joined.
    const meera = await api<Session>(h, 'POST', '/v1/network/public/signup', {
      body: {
        displayName: 'Meera Shah',
        email: 'meera@gmail.example',
        password: 'a long personal password',
        device: device(),
      },
    });
    expect(meera.status).toBe(201);
    const friendNet = await api<Session>(h, 'POST', '/v1/network/link', {
      token: friendOrg.session.accessToken,
      body: { device: device() },
    });
    const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
      token: meera.body.accessToken,
      body: { clientActionId: uuidv7(), toUserId: friendNet.body.user.userId, circle: 'friends' },
    });
    expect(req.status).toBe(201);
    await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      token: friendNet.body.accessToken,
      body: { clientActionId: uuidv7(), accept: true, circle: 'friends' },
    });
    const member = await inviteAndLogin(h, work.session, work.slug, 'Meera Work');

    const wrong = await api(h, 'POST', '/v1/network/link/existing', {
      token: member.accessToken,
      body: { email: 'meera@gmail.example', password: 'not her password', device: device() },
    });
    expect(wrong.status).toBe(401);

    const ok = await api<Session>(h, 'POST', '/v1/network/link/existing', {
      token: member.accessToken,
      body: {
        email: 'meera@gmail.example',
        password: 'a long personal password',
        device: device(),
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.user.userId).toBe(meera.body.user.userId);
    const conns = await api<{ person: { displayName: string } }[]>(
      h,
      'GET',
      '/v1/network/connections',
      { token: ok.body.accessToken },
    );
    expect(conns.body.length).toBe(1);
    // Opening the Network from work now lands on the same personal identity.
    const again = await api<Session>(h, 'POST', '/v1/network/link', {
      token: member.accessToken,
      body: { device: device() },
    });
    expect(again.body.user.userId).toBe(meera.body.user.userId);
    // Her personal sign-in still works.
    const login = await api<Session>(h, 'POST', '/v1/auth/login', {
      body: {
        tenantSlug: 'sampledge-network',
        email: 'meera@gmail.example',
        password: 'a long personal password',
        device: device(),
      },
    });
    expect(login.status).toBe(200);
    // Someone else cannot take the same personal account for their work account.
    const other = await inviteAndLogin(h, work.session, work.slug, 'Other Person');
    const taken = await api(h, 'POST', '/v1/network/link/existing', {
      token: other.accessToken,
      body: {
        email: 'meera@gmail.example',
        password: 'a long personal password',
        device: device(),
      },
    });
    expect(taken.status).toBe(409);
  });

  it('replaces an unused work Network identity, and refuses one that is in use', async () => {
    const work = await registerTenant(h, 'Busy Co');
    const other = await registerTenant(h, 'Busy Friend');
    const opened = await api<Session>(h, 'POST', '/v1/network/link', {
      token: work.session.accessToken,
      body: { device: device() },
    });
    await api<Session>(h, 'POST', '/v1/network/public/signup', {
      body: {
        displayName: 'Sam Personal',
        email: 'sam@gmail.example',
        password: 'another long password',
        device: device(),
      },
    });
    const otherNet = await api<Session>(h, 'POST', '/v1/network/link', {
      token: other.session.accessToken,
      body: { device: device() },
    });
    // The work identity sent a connection request: it is in use, so it stays.
    const req = await api(h, 'POST', '/v1/network/requests', {
      token: opened.body.accessToken,
      body: { clientActionId: uuidv7(), toUserId: otherNet.body.user.userId, circle: 'business' },
    });
    expect(req.status).toBe(201);
    const r = await api(h, 'POST', '/v1/network/link/existing', {
      token: work.session.accessToken,
      body: { email: 'sam@gmail.example', password: 'another long password', device: device() },
    });
    expect(r.status).toBe(409);
    // A colleague who only opened the Network (nothing else) can switch to their personal account.
    const quiet = await inviteAndLogin(h, work.session, work.slug, 'Quiet Person');
    const quietNet = await api<Session>(h, 'POST', '/v1/network/link', {
      token: quiet.accessToken,
      body: { device: device() },
    });
    const sam = await api<Session>(h, 'POST', '/v1/network/link/existing', {
      token: quiet.accessToken,
      body: { email: 'sam@gmail.example', password: 'another long password', device: device() },
    });
    expect(sam.status).toBe(200);
    expect(sam.body.user.userId).not.toBe(quietNet.body.user.userId);
    expect((await api(h, 'GET', '/v1/me', { token: quietNet.body.accessToken })).status).toBe(401);
  });
});
