import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  ApplicationsAdmin,
  LaunchTicket,
  PartnerCredentials,
  PartnerOrgResult,
  PartnerPeopleResult,
  PartnerView,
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
import { IntegrationAccessService } from '../src/integration-hub/integration-access.service.js';
import { WorkspaceLimitsService } from '../src/workspace-admins/workspace-limits.service.js';

/**
 * Partner provisioning (docs/sampforce-partner.md): SampForce creates its customers' SampConnect
 * organizations and people, people open SampConnect through a one-use launch code, and a partner
 * only ever reaches its own organizations.
 */
let h: Harness;
let consoleAdmin: Session;
let partnerKey: string;
let partner: PartnerView;
let org: PartnerOrgResult;
const ORIGIN = 'https://sampforce.example.com';
const owner = {
  externalUserId: 'sf-user-owner',
  email: 'kunal@frequent.test',
  name: 'Kunal Owner',
};
const people = Array.from({ length: 13 }, (_, i) => ({
  externalUserId: `sf-user-${i + 1}`,
  email: `person${i + 1}@frequent.test`,
  name: `Person ${i + 1}`,
  title: i < 3 ? 'Manager Workspace' : 'Executive Workspace',
  role: 'member' as const,
}));

const asPartner = <T>(method: string, path: string, body?: unknown, key = partnerKey) =>
  fetch(h.url + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as T }));

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  consoleAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, consoleAdmin);
});
afterAll(() => h?.close());

describe('partner keys (SampConnect Console)', () => {
  it('makes a partner key, shown once, with the addresses allowed to show SampConnect', async () => {
    const r = await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
      token: consoleAdmin.accessToken,
      body: { name: 'SampForce', origins: [`${ORIGIN.toUpperCase()}:443/app/login?next=1`] },
    });
    expect(r.status).toBe(201);
    expect(r.body.partnerKey).toMatch(/^pk_sampforce_/);
    expect(r.body.partner.origins).toEqual([ORIGIN]);
    partnerKey = r.body.partnerKey;
    partner = r.body.partner;
    const list = await api<PartnerView[]>(h, 'GET', '/v1/platform/partners', {
      token: consoleAdmin.accessToken,
    });
    expect(JSON.stringify(list.body)).not.toContain(partnerKey);
    const origins = await api<{ origins: string[] }>(h, 'GET', '/v1/public/embed-origins');
    expect(origins.body.origins).toEqual([ORIGIN]);
  });

  it('refuses people who are not console admins, and requests without a valid key', async () => {
    const someone = (await registerTenant(h, 'Not Console')).session;
    expect(
      (await api(h, 'GET', '/v1/platform/partners', { token: someone.accessToken })).status,
    ).toBe(403);
    expect((await asPartner('GET', '/v1/partner/me', undefined, 'pk_sampforce_wrong')).status).toBe(
      401,
    );
    expect((await asPartner('GET', '/v1/partner/me')).body).toMatchObject({
      name: 'SampForce',
      webUrl: 'https://connect.example.com',
      orgCount: 0,
    });
  });
});

describe('organizations and people', () => {
  it('creates the organization with its owner and returns its module key once', async () => {
    const r = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/tenant-frequent', {
      name: 'Frequent Research',
      owner,
    });
    expect(r.status).toBe(200);
    org = r.body;
    expect(org).toMatchObject({ created: true, name: 'Frequent Research', status: 'active' });
    expect(org.moduleKey?.connectApiKey).toMatch(/^sk_sampforce_/);
    const me = await fetch(`${h.url}/v1/integration/me`, {
      headers: { authorization: `Bearer ${org.moduleKey!.connectApiKey}` },
    });
    expect(me.status).toBe(200);
    // The same call again changes nothing and issues no new key.
    const again = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/tenant-frequent', {
      name: 'Frequent Research',
      owner,
    });
    expect(again.body).toMatchObject({ created: false, tenantId: org.tenantId, moduleKey: null });
  });

  it('creates 13 people in one call, with no password and no invitation; repeating it changes nothing', async () => {
    const r = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      { people },
    );
    expect(r.status).toBe(200);
    expect(r.body.results.map((x) => x.outcome)).toEqual(Array(13).fill('created'));
    const again = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      { people },
    );
    expect(again.body.results.every((x) => x.outcome === 'unchanged')).toBe(true);
    expect(new Set(again.body.results.map((x) => x.userId)).size).toBe(13);
  });

  it('links an existing account with the same email instead of making a second one', async () => {
    const r = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      {
        people: [
          {
            externalUserId: 'sf-user-owner-2',
            email: owner.email,
            name: owner.name,
            role: 'admin',
          },
        ],
      },
    );
    expect(r.body.results[0]).toMatchObject({ outcome: 'linked', userId: org.ownerUserId });
  });

  it('links an account someone made themselves only once its email is verified', async () => {
    const c = await MongoClient.connect(h.mongoUrl);
    const users = c.db(h.dbName).collection('users');
    const now = new Date();
    // An account in the organization with a password its maker chose and an address never proved.
    await users.insertOne({
      _id: randomUUID(),
      tenantId: org.tenantId,
      email: 'selfmade@frequent.test',
      passwordHash: 'x',
      displayName: 'Self Made',
      title: null,
      status: 'active',
      createdAt: now,
    } as never);
    const person = {
      externalUserId: 'sf-selfmade',
      email: 'selfmade@frequent.test',
      name: 'Self Made',
    };
    const first = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      { people: [person] },
    );
    expect(first.body.results[0]).toMatchObject({ outcome: 'failed', userId: null });
    expect(first.body.results[0]!.error).toMatch(/not verified/);
    await users.updateOne(
      { tenantId: org.tenantId, email: 'selfmade@frequent.test' },
      { $set: { emailVerifiedAt: now } },
    );
    const second = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      { people: [person] },
    );
    expect(second.body.results[0]!.outcome).toBe('linked');
    await c.close();
  });

  it('changes names, titles and roles, and deactivating ends their sessions', async () => {
    const p1 = { ...people[0]!, name: 'Person One Renamed', role: 'admin' as const };
    const r = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      { people: [p1] },
    );
    expect(r.body.results[0]!.outcome).toBe('updated');
    const launch = await fetch(`${h.url}/v1/integration/launch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
      },
      body: JSON.stringify({ user: { externalUserId: p1.externalUserId } }),
    }).then((x) => x.json() as Promise<LaunchTicket>);
    const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: launch.code, device: device() },
    });
    expect(s.body.user).toMatchObject({ displayName: 'Person One Renamed', role: 'admin' });
    const gone = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      {
        people: [{ ...p1, status: 'removed' }],
      },
    );
    expect(gone.body.results[0]!.outcome).toBe('deactivated');
    expect((await api(h, 'GET', '/v1/me', { token: s.body.accessToken })).status).toBe(401);
  });

  it('reports a person who cannot be added on their own, without failing the others', async () => {
    const r = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      {
        people: [
          { externalUserId: 'sf-clash', email: people[1]!.email, name: 'Clash' },
          { externalUserId: 'sf-new', email: 'new@frequent.test', name: 'New Person' },
        ],
      },
    );
    expect(r.body.results.map((x) => x.outcome)).toEqual(['linked', 'created']);
    const bad = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      {
        people: [{ externalUserId: 'sf-new', email: people[2]!.email, name: 'New Person' }],
      },
    );
    expect(bad.body.results[0]).toMatchObject({
      outcome: 'failed',
      error: expect.stringMatching(/uses that email/),
    });
  });

  it('keeps every partner to its own organizations', async () => {
    const other = await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
      token: consoleAdmin.accessToken,
      body: { name: 'Another product' },
    });
    const k = other.body.partnerKey;
    expect((await asPartner('GET', '/v1/partner/orgs/tenant-frequent', undefined, k)).status).toBe(
      404,
    );
    expect(
      (await asPartner('PUT', '/v1/partner/orgs/tenant-frequent/people', { people }, k)).status,
    ).toBe(404);
    // The same external id for the other partner is a different organization.
    const mine = await asPartner<PartnerOrgResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent',
      { name: 'Theirs', owner: { ...owner, email: 'x@theirs.test' } },
      k,
    );
    expect(mine.body.tenantId).not.toBe(org.tenantId);
  });
});

describe('calendar sync made by SampForce', () => {
  it('turns the SampForce calendar on with SampForce’s webhook, for everyone, and returns a calendar key once', async () => {
    const calendar = {
      webhookUrl: 'https://sampforce.example.com/api/v1/hooks/sampconnect-calendar/abc',
      signingSecret: 'whsec_0123456789abcdefghijklmnop',
    };
    const r = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/tenant-frequent', {
      name: 'Frequent Research',
      owner,
      calendar: { ...calendar, issueKey: true },
    });
    expect(r.status).toBe(200);
    expect(r.body.calendarKey?.key).toMatch(/^sck_/);
    expect(r.body.calendarKey?.apiBaseUrl).toMatch(/\/api$/);
    const key = r.body.calendarKey!.key;
    const health = await fetch(`${h.url}/v1/calendar/health`, {
      headers: { authorization: `Bearer ${key}` },
    });
    expect(health.status).toBe(200);
    // A member (not an admin) of the organization: the sync is open to everyone, so their free times are readable.
    const from = new Date(Date.now() + 86_400_000).toISOString();
    const to = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const free = await fetch(
      `${h.url}/v1/calendar/availability?from=${from}&to=${to}&calendar=${encodeURIComponent(people[5]!.email)}`,
      { headers: { authorization: `Bearer ${key}` } },
    );
    expect(free.status).toBe(200);
    // Asked again without issueKey: settings stay, no new key.
    const again = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/tenant-frequent', {
      name: 'Frequent Research',
      owner,
      calendar,
    });
    expect(again.body.calendarKey).toBeNull();
    const still = await fetch(`${h.url}/v1/calendar/health`, {
      headers: { authorization: `Bearer ${key}` },
    });
    expect(still.status).toBe(200);
  });
});

describe('calendar for every SampForce person, even after access was narrowed', () => {
  it('a 403 for meetings is healed when SampForce asks for the calendar again: grant, everyone, no plan gate', async () => {
    const c = await MongoClient.connect(h.mongoUrl);
    const db = c.db(h.dbName);
    try {
      // How a calendar sync ends in 403: the grant missing (an organization made before it existed) and the access
      // rule left at "selected people" with nobody chosen, and the meeting feature switched off.
      await db
        .collection('tenants')
        .updateOne({ _id: org.tenantId as never }, { $set: { 'limits.grantedIntegrations': [] } });
      await db.collection('integration_access').updateOne(
        { tenantId: org.tenantId, integrationId: 'sampforce.calendar' },
        {
          $set: {
            enabled: false,
            mode: 'selected',
            userIds: [],
            groupIds: [],
            disabledFeatures: ['meetings'],
          },
        },
      );
      h.app.get(WorkspaceLimitsService).invalidate(org.tenantId);
      await h.app.get(IntegrationAccessService).invalidate(org.tenantId, 'sampforce.calendar');
    } finally {
      await c.close();
    }
    const calendar = {
      webhookUrl: 'https://sampforce.example.com/api/v1/hooks/sampconnect-calendar/abc',
      signingSecret: 'whsec_0123456789abcdefghijklmnop',
    };
    const r = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/tenant-frequent', {
      name: 'Frequent Research',
      owner,
      calendar: { ...calendar, issueKey: true },
    });
    expect(r.status).toBe(200);
    const key = r.body.calendarKey!.key;
    const start = new Date(Date.now() + 2 * 86_400_000);
    start.setUTCHours(6, 0, 0, 0);
    // A meeting organised by a member (not an admin): SampConnect takes it.
    const put = await fetch(`${h.url}/v1/calendar/events/sf-mtg-heal-1`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        title: 'Discovery call',
        start: start.toISOString(),
        end: new Date(start.getTime() + 30 * 60_000).toISOString(),
        timeZone: 'Asia/Kolkata',
        status: 'confirmed',
        attendees: [
          { name: people[4]!.name, email: people[4]!.email, role: 'organizer' },
          { name: 'Client', email: 'client@northwind.test', role: 'client' },
        ],
        revision: 1,
      }),
    });
    expect(put.status).toBe(200);
    expect(((await put.json()) as { joinUrl: string }).joinUrl).toMatch(/^https?:\/\//);
  });
});

describe('single sign-on made by SampForce', () => {
  const token = (clientId: string, secret: string) =>
    fetch(`${h.url}/oidc/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: 'not-a-real-code',
        redirect_uri: 'https://sampforce.example.com/api/v1/auth/sso/callback',
        client_id: clientId,
        client_secret: secret,
      }),
    }).then(async (r) => ((await r.json()) as { error: string }).error);

  it('sets up the SampForce entry with worked-out addresses and answers with the issuer, client ID and secret once', async () => {
    const sso = { websiteUrl: 'https://sampforce.example.com/', workspace: 'Frequent' };
    const r = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/tenant-frequent', {
      name: 'Frequent Research',
      owner,
      sso,
    });
    expect(r.status).toBe(200);
    expect(r.body.sso).toMatchObject({ issuer: expect.stringMatching(/\/oidc$/) });
    const { clientId, clientSecret, appId } = r.body.sso!;
    expect(clientSecret).toMatch(/^scs_/);
    // The secret really authenticates SampForce (the made-up code is what fails, not the client).
    expect(await token(clientId, clientSecret!)).toBe('invalid_grant');
    expect(await token(clientId, 'scs_wrong')).toBe('invalid_client');

    // The owner sees it under My Applications, waiting for the first real sign-in, never Connected yet.
    const launch = await fetch(`${h.url}/v1/integration/launch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
      },
      body: JSON.stringify({ user: { externalUserId: owner.externalUserId }, view: 'embed' }),
    });
    const code = ((await launch.json()) as LaunchTicket).code;
    const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code, device: device() },
    });
    const list = await api<ApplicationsAdmin>(h, 'GET', '/v1/admin/apps', {
      token: s.body.accessToken,
    });
    const app = list.body.apps.find((a) => a.id === appId)!;
    expect(app.oidc).toMatchObject({
      clientId,
      redirectUris: ['https://sampforce.example.com/api/v1/auth/sso/callback'],
      initiateLoginUri: 'https://sampforce.example.com/api/v1/auth/sso/start?workspace=frequent',
    });
    expect(app.status).not.toBe('connected');
    expect(list.body.apps.filter((a) => a.seedKey === 'sampforce')).toHaveLength(1);

    // Again: same entry and client ID, no new secret, the old one still works.
    const again = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/tenant-frequent', {
      name: 'Frequent Research',
      owner,
      sso,
    });
    expect(again.body.sso).toMatchObject({ clientId, appId, clientSecret: null });
    expect(await token(clientId, clientSecret!)).toBe('invalid_grant');

    // A fresh secret when asked: the old one stops working.
    const fresh = await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/tenant-frequent', {
      name: 'Frequent Research',
      owner,
      sso: { ...sso, issueSecret: true },
    });
    expect(fresh.body.sso?.clientSecret).toMatch(/^scs_/);
    expect(await token(clientId, clientSecret!)).toBe('invalid_client');
    expect(await token(clientId, fresh.body.sso!.clientSecret!)).toBe('invalid_grant');
  });
});

describe('launch', () => {
  it('swaps a one-use, one-minute code for a session; the code works once', async () => {
    const r = await fetch(`${h.url}/v1/integration/launch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
      },
      body: JSON.stringify({ user: { externalUserId: people[4]!.externalUserId }, view: 'embed' }),
    });
    expect(r.status).toBe(201);
    const t = (await r.json()) as LaunchTicket;
    expect(t.url).toMatch(
      /^https:\/\/connect\.example\.com\/launch#code=.+&u=.+&embed=1&app=sampforce$/,
    );
    const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.code, device: device() },
    });
    expect(s.status).toBe(200);
    expect(s.body.user.email).toBe(people[4]!.email);
    expect(s.body.tenant.tenantId).toBe(org.tenantId);
    const twice = await api(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.code, device: device() },
    });
    expect(twice.status).toBe(401);
  });

  it('opens a communication-only session (organization only, no Network, games or social) when SampForce asks', async () => {
    const r = await fetch(`${h.url}/v1/integration/launch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
      },
      body: JSON.stringify({
        user: { externalUserId: people[5]!.externalUserId },
        view: 'embed',
        mode: 'communication',
      }),
    });
    expect(r.status).toBe(201);
    const t = (await r.json()) as LaunchTicket;
    expect(t.url).toMatch(/[#&]mode=communication(&|$)/);
    const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.code, device: device() },
    });
    expect(s.status).toBe(200);
    const token = s.body.accessToken;
    expect((await api(h, 'GET', '/v1/conversations', { token })).status).toBe(200);
    for (const path of ['/v1/network/link', '/v1/games/teams', '/v1/streaks/me'])
      expect((await api(h, 'GET', path, { token })).status, path).toBe(403);
  });

  it('opens the direct chat with a colleague (made once, the same one next time) from a person’s chat button', async () => {
    const go = () =>
      fetch(`${h.url}/v1/integration/launch`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
        },
        body: JSON.stringify({
          user: { externalUserId: people[6]!.externalUserId },
          withUser: { externalUserId: people[7]!.externalUserId },
          view: 'embed',
          mode: 'communication',
        }),
      }).then(async (r) => ({ status: r.status, body: (await r.json()) as LaunchTicket }));
    const a = await go();
    expect(a.status).toBe(201);
    const c = new URLSearchParams(a.body.url.split('#')[1]).get('c');
    expect(c).toBeTruthy();
    const b = await go();
    expect(new URLSearchParams(b.body.url.split('#')[1]).get('c')).toBe(c);
    const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: b.body.code, device: device() },
    });
    const conv = await api<{ kind: string }>(h, 'GET', `/v1/conversations/${c}`, {
      token: s.body.accessToken,
    });
    expect(conv.status).toBe(200);
    expect(conv.body.kind).toBe('dm');
    const nobody = await fetch(`${h.url}/v1/integration/launch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
      },
      body: JSON.stringify({
        user: { externalUserId: people[6]!.externalUserId },
        withUser: { externalUserId: 'sf-not-linked' },
      }),
    });
    expect(nobody.status).toBe(404);
  });

  it('opens on Calendar & Meetings when SampForce asks for that section, and only on sections it may ask for', async () => {
    const launch = (body: unknown) =>
      fetch(`${h.url}/v1/integration/launch`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
        },
        body: JSON.stringify(body),
      });
    const r = await launch({
      user: { externalUserId: people[4]!.externalUserId },
      view: 'embed',
      section: 'meetings',
    });
    expect(r.status).toBe(201);
    const t = (await r.json()) as LaunchTicket;
    const hash = new URLSearchParams(t.url.split('#')[1]);
    expect(hash.get('s')).toBe('meetings');
    expect(hash.get('embed')).toBe('1');
    const bad = await launch({
      user: { externalUserId: people[4]!.externalUserId },
      section: 'console',
    });
    expect(bad.status).toBe(400);
  });

  it('signs the same browser in twice at once (two SampConnect frames in one SampForce page) without failing', async () => {
    const code = async () => {
      const r = await fetch(`${h.url}/v1/integration/launch`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
        },
        body: JSON.stringify({
          user: { externalUserId: people[6]!.externalUserId },
          view: 'embed',
        }),
      });
      return ((await r.json()) as LaunchTicket).code;
    };
    const same = device();
    const [a, b] = await Promise.all([code(), code()]);
    const both = await Promise.all(
      [a, b].map((c) =>
        api<Session>(h, 'POST', '/v1/auth/launch/exchange', { body: { code: c, device: same } }),
      ),
    );
    expect(both.map((x) => x.status)).toEqual([200, 200]);
  });

  it('refuses people the module does not know', async () => {
    const r = await fetch(`${h.url}/v1/integration/launch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
      },
      body: JSON.stringify({ user: { externalUserId: 'nobody' } }),
    });
    expect(r.status).toBe(404);
  });
});

describe('SampForce circle (who SampConnect notifies you about inside SampForce)', () => {
  it('lists only the other active SampForce people of your own organization', async () => {
    const launchFor = async (externalUserId: string) => {
      const t = (await fetch(`${h.url}/v1/integration/launch`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
        },
        body: JSON.stringify({ user: { externalUserId }, view: 'embed' }),
      }).then((x) => x.json())) as LaunchTicket;
      return (
        await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
          body: { code: t.code, device: device() },
        })
      ).body;
    };
    const me = await launchFor(people[5]!.externalUserId);
    const other = await launchFor(people[6]!.externalUserId);
    const r = await api<{ linked: boolean; userIds: string[] }>(h, 'GET', '/v1/me/partner-circle', {
      token: me.accessToken,
    });
    expect(r.status).toBe(200);
    expect(r.body.linked).toBe(true);
    expect(r.body.userIds).toContain(other.user.userId);
    expect(r.body.userIds).not.toContain(me.user.userId);

    // Someone else's organization (not SampForce's): no circle, and nobody from here in it.
    const outsider = (await registerTenant(h, 'Friends Org')).session;
    const o = await api<{ linked: boolean; userIds: string[] }>(h, 'GET', '/v1/me/partner-circle', {
      token: outsider.accessToken,
    });
    expect(o.body).toEqual({ linked: false, userIds: [], apps: {}, via: null });
    expect(r.body.userIds).not.toContain(outsider.user.userId);
    expect((await api(h, 'GET', '/v1/me/partner-circle')).status).toBe(401);
  });
});

describe('guests (the SampForce Console talking with a client)', () => {
  const launchFor = async (externalUserId: string) => {
    const t = (await fetch(`${h.url}/v1/integration/launch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${org.moduleKey!.connectApiKey}`,
      },
      body: JSON.stringify({ user: { externalUserId }, view: 'tab' }),
    }).then((x) => x.json())) as LaunchTicket;
    return (
      await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
        body: { code: t.code, device: device() },
      })
    ).body;
  };
  type Conv = { conversationId: string; kind: string; name: string | null; memberIds: string[] };

  it('adds a guest with a ready chat with the Super admin; no #general, no directory', async () => {
    const guest = {
      externalUserId: 'operator:op-1',
      email: 'console@sampforce.test',
      name: 'Asha (SampForce Console)',
      title: 'SampForce Console',
      role: 'guest' as const,
      dmWith: [owner.externalUserId, 'nobody-here'],
    };
    const r = await asPartner<PartnerPeopleResult>(
      'PUT',
      '/v1/partner/orgs/tenant-frequent/people',
      {
        people: [guest],
      },
    );
    expect(r.status).toBe(200);
    expect(r.body.results[0]).toMatchObject({ outcome: 'created' });
    // Sent again: nothing new, still one chat.
    await asPartner('PUT', '/v1/partner/orgs/tenant-frequent/people', { people: [guest] });

    const g = await launchFor(guest.externalUserId);
    const mine = (await api<Conv[]>(h, 'GET', '/v1/conversations', { token: g.accessToken })).body;
    const dms = mine.filter((c) => c.kind === 'dm');
    expect(dms).toHaveLength(1);
    expect(mine.some((c) => c.name === 'general')).toBe(false);
    // No directory to browse: only themselves and the people in their own chats, so names show.
    const seen = (await api<{ userId: string }[]>(h, 'GET', '/v1/users', { token: g.accessToken }))
      .body;
    expect(seen.map((u) => u.userId).sort()).toEqual([g.user.userId, org.ownerUserId].sort());

    const o = await launchFor(owner.externalUserId);
    const theirs = (await api<Conv[]>(h, 'GET', '/v1/conversations', { token: o.accessToken }))
      .body;
    expect(theirs.some((c) => c.conversationId === dms[0]!.conversationId)).toBe(true);
    // The guest is in the owner's SampForce circle, so their messages notify inside SampForce.
    const circle = (
      await api<{ userIds: string[] }>(h, 'GET', '/v1/me/partner-circle', { token: o.accessToken })
    ).body;
    expect(circle.userIds).toContain(g.user.userId);
  });

  it('leaves a member who is also listed as a guest as they are (SampCrew refuses it instead)', async () => {
    const both = { externalUserId: 'both-1', email: 'both@frequent.test', name: 'Bo Both' };
    const put = async (role: 'member' | 'guest') =>
      (
        await asPartner<PartnerPeopleResult>('PUT', '/v1/partner/orgs/tenant-frequent/people', {
          people: [{ ...both, role }],
        })
      ).body.results[0]!;
    const made = await put('member');
    expect(made).toMatchObject({ outcome: 'created' });
    expect(await put('guest')).toMatchObject({ userId: made.userId, outcome: 'unchanged' });
    expect((await launchFor(both.externalUserId)).user).toMatchObject({ role: 'member' });
  });
});
