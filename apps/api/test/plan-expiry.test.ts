import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type BillingPlan,
  type Conversation,
  type MyPlanExpiry,
  type PartnerCredentials,
  type PartnerOrgResult,
  type PlanExpiryConsoleView,
  type Session,
} from '@sampledge/contracts';
import { PlanExpiryService } from '../src/plan-expiry/plan-expiry.service.js';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Plan expiry (docs/plan-expiry.md): every stage (30 days, 1 day, ended with grace, locked, renewed) across more
 * than one organization, what keeps working while locked (history, support), the Console Admin's rules, per-org
 * override and actions, and SampForce organizations following SampForce's dates.
 */
const DAY = 86_400_000;
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString();

let h: Harness;
let consoleAdmin: Session;
let owner: Session;
let member: Session;
let guest: Session;
let other: Session;
let otherMember: Session;
let tenantId: string;
let otherId: string;
let plan: BillingPlan;
let group: Conversation;
let supportChat: Conversation;
let sweep: () => Promise<{ tenantId: string; kind: string }[]>;

const assign = (id: string, currentPeriodEnd: string | null) =>
  api(h, 'PUT', `/v1/platform/billing/tenants/${id}`, {
    token: consoleAdmin.accessToken,
    body: { planId: plan.planId, status: 'active', seats: 10, currentPeriodEnd },
  });
const mine = (s: Session) =>
  api<MyPlanExpiry>(h, 'GET', '/v1/plan-expiry', { token: s.accessToken });
const send = (s: Session, c: Conversation) =>
  api(h, 'POST', `/v1/conversations/${c.conversationId}/messages`, {
    token: s.accessToken,
    body: {
      conversationId: c.conversationId,
      clientMessageId: uuidv7(),
      content: { text: 'hello' },
    },
  });
const expiryNotices = async (s: Session) => {
  const r = await api<{ items: { kind: string; preview: string }[] }>(
    h,
    'GET',
    '/v1/notifications?limit=100',
    { token: s.accessToken },
  );
  return r.body.items.filter((n) => n.kind === 'plan_expiry');
};

beforeAll(async () => {
  h = await startHarness();
  sweep = () => h.app.get(PlanExpiryService).sweep();
  consoleAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, consoleAdmin);
  const reg = await registerTenant(h, 'Frequent Research');
  owner = reg.session;
  tenantId = owner.tenant.tenantId;
  member = await inviteAndLogin(h, owner, reg.slug, 'Ravi Member');
  guest = await inviteAndLogin(h, owner, reg.slug, 'Sam Support', 'guest');
  const otherReg = await registerTenant(h, 'Other Org');
  other = otherReg.session;
  otherMember = await inviteAndLogin(h, other, otherReg.slug, 'Olu Other');
  otherId = other.tenant.tenantId;
  plan = (
    await api<BillingPlan>(h, 'POST', '/v1/platform/billing/plans', {
      token: consoleAdmin.accessToken,
      body: {
        name: 'Business',
        description: '',
        currency: 'inr',
        monthlyPerSeat: 49900,
        yearlyPerSeat: null,
        limits: { seats: null, storageGb: null, recordingHours: null },
        features: [],
        trialDays: 0,
      },
    })
  ).body;
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', memberIds: [member.user.userId], name: 'Fieldwork' },
    })
  ).body;
  supportChat = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', memberIds: [guest.user.userId], name: 'Support' },
    })
  ).body;
  expect(group.conversationId).toBeTruthy();
  expect(supportChat.conversationId).toBeTruthy();
});
afterAll(() => h?.close());

describe('rules (Console Admin)', () => {
  it('has defaults; only Console Admins read or change them', async () => {
    const v = await api<PlanExpiryConsoleView>(h, 'GET', '/v1/platform/plan-expiry', {
      token: consoleAdmin.accessToken,
    });
    expect(v.status).toBe(200);
    expect(v.body.rules.reminderDays).toEqual([30, 15, 7, 3, 1]);
    expect(v.body.rules.graceDays).toBe(7);
    expect(v.body.rules.lockMode).toBe('read_only');
    const denied = await api(h, 'GET', '/v1/platform/plan-expiry', { token: owner.accessToken });
    expect(denied.status).toBe(403);
    const bad = await api(h, 'PUT', '/v1/platform/plan-expiry/rules', {
      token: consoleAdmin.accessToken,
      body: { ...v.body.rules, graceDays: 500 },
    });
    expect(bad.status).toBe(400);
    const ok = await api<PlanExpiryConsoleView>(h, 'PUT', '/v1/platform/plan-expiry/rules', {
      token: consoleAdmin.accessToken,
      body: {
        ...v.body.rules,
        messages: { ...v.body.rules.messages, locked: 'Call 1800 000 000.' },
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.rules.messages.locked).toBe('Call 1800 000 000.');
  });
});

describe('stages', () => {
  it('no end date: nothing changes', async () => {
    const r = await mine(owner);
    expect(r.body.stage).toBe('none');
    expect(r.body.access).toBe('full');
  });

  it('30 days before: a reminder, once, to everyone; other organizations untouched', async () => {
    expect((await assign(tenantId, inDays(29.5))).status).toBe(200);
    const r = await mine(member);
    expect(r.body).toMatchObject({
      stage: 'reminder',
      reminderDay: 30,
      access: 'full',
      planName: 'Business',
    });
    expect(r.body.canRenew).toBe(false);
    expect((await mine(owner)).body.canRenew).toBe(true);
    const done = await sweep();
    expect(done).toContainEqual({ tenantId, kind: 'reminder' });
    expect(await sweep()).not.toContainEqual({ tenantId, kind: 'reminder' });
    expect(await expiryNotices(member)).toHaveLength(1);
    expect((await mine(other)).body.stage).toBe('none');
    expect(await expiryNotices(other)).toHaveLength(0);
  });

  it('1 day before: the 1-day reminder', async () => {
    await assign(tenantId, inDays(0.5));
    const r = await mine(owner);
    expect(r.body).toMatchObject({ stage: 'reminder', reminderDay: 1, daysLeft: 0 });
    expect(await sweep()).toContainEqual({ tenantId, kind: 'reminder' });
    expect(await expiryNotices(owner)).toHaveLength(2);
  });

  it('ended: grace period, everything still works', async () => {
    await assign(tenantId, inDays(-1));
    const r = await mine(owner);
    expect(r.body).toMatchObject({ stage: 'grace', access: 'full', graceDaysLeft: 6 });
    expect((await send(member, group)).status).toBe(200);
    expect(await sweep()).toContainEqual({ tenantId, kind: 'expired' });
  });

  it('after grace: read only; history, support and settings keep working', async () => {
    await assign(tenantId, inDays(-8));
    const r = await mine(member);
    expect(r.body).toMatchObject({
      stage: 'locked',
      access: 'read_only',
      message: 'Call 1800 000 000.',
    });
    const blocked = await send(member, group);
    expect(blocked.status).toBe(403);
    expect((blocked.body as { error: { details: { reason: string } } }).error.details.reason).toBe(
      'plan_locked',
    );
    // History stays readable.
    expect(
      (
        await api(h, 'GET', `/v1/conversations/${group.conversationId}/messages`, {
          token: member.accessToken,
        })
      ).status,
    ).toBe(200);
    expect((await api(h, 'POST', '/v1/sync', { token: member.accessToken, body: {} })).status).toBe(
      200,
    );
    // Chat with Support: a chat with support (a guest) and support requests.
    expect((await send(owner, supportChat)).status).toBe(200);
    const q = await api(h, 'POST', '/v1/support/queries', {
      token: member.accessToken,
      body: {
        clientId: uuidv7(),
        subject: 'Renewal',
        body: 'How do we renew?',
        category: 'billing',
      },
    });
    expect([200, 201]).toContain(q.status);
    // Calls pause.
    expect(
      (
        await api(h, 'POST', `/v1/conversations/${group.conversationId}/calls`, {
          token: owner.accessToken,
          body: { kind: 'audio' },
        })
      ).status,
    ).toBe(403);
    expect(await sweep()).toContainEqual({ tenantId, kind: 'locked' });
    // The other organization is untouched.
    const otherGroup = await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: other.accessToken,
      body: { kind: 'group', memberIds: [otherMember.user.userId], name: 'Ours' },
    });
    expect(otherGroup.status).toBe(201);
  });

  it('full lock (per-organization override): only support, renewal and settings', async () => {
    const r = await api<PlanExpiryConsoleView>(
      h,
      'PUT',
      `/v1/platform/plan-expiry/orgs/${tenantId}/override`,
      { token: consoleAdmin.accessToken, body: { override: { lockMode: 'locked' } } },
    );
    expect(r.status).toBe(200);
    expect(r.body.orgs.find((o) => o.tenantId === tenantId)?.state.access).toBe('locked');
    expect(
      (
        await api(h, 'GET', `/v1/conversations/${group.conversationId}/messages`, {
          token: member.accessToken,
        })
      ).status,
    ).toBe(403);
    expect((await mine(member)).status).toBe(200);
    expect((await api(h, 'GET', '/v1/me', { token: member.accessToken })).status).toBe(200);
    expect((await api(h, 'GET', '/v1/support/queries', { token: member.accessToken })).status).toBe(
      200,
    );
    await api(h, 'PUT', `/v1/platform/plan-expiry/orgs/${tenantId}/override`, {
      token: consoleAdmin.accessToken,
      body: { override: null },
    });
  });

  it('Unlock for a time, then Renew: everything opens at once and "Welcome back!" is offered', async () => {
    const u = await api<PlanExpiryConsoleView>(
      h,
      'POST',
      `/v1/platform/plan-expiry/orgs/${tenantId}/unlock`,
      {
        token: consoleAdmin.accessToken,
        body: { until: inDays(1) },
      },
    );
    expect(u.status).toBe(200);
    expect((await send(member, group)).status).toBe(200);
    const renew = await api<PlanExpiryConsoleView>(
      h,
      'POST',
      `/v1/platform/plan-expiry/orgs/${tenantId}/renew`,
      { token: consoleAdmin.accessToken, body: { endsAt: inDays(365) } },
    );
    expect(renew.status).toBe(200);
    const r = await mine(member);
    expect(r.body).toMatchObject({ stage: 'active', access: 'full' });
    expect(r.body.renewedAt).toBeTruthy();
    const notices = await expiryNotices(member);
    expect(notices[0]?.preview).toMatch(/Welcome back/);
    // The audit shows every stage.
    const audit = await api<{ items: { action: string }[] }>(
      h,
      'GET',
      '/v1/admin/audit?limit=100',
      {
        token: owner.accessToken,
      },
    );
    const actions = audit.body.items?.map((i) => i.action) ?? [];
    for (const a of ['plan.reminder_sent', 'plan.expired', 'plan.locked', 'plan.renewed'])
      expect(actions).toContain(a);
  });

  it('Extend moves the end date; Message reaches everyone', async () => {
    await assign(tenantId, inDays(-30));
    expect((await mine(member)).body.stage).toBe('locked');
    await api(h, 'POST', `/v1/platform/plan-expiry/orgs/${tenantId}/extend`, {
      token: consoleAdmin.accessToken,
      body: { until: inDays(10) },
    });
    expect((await mine(member)).body).toMatchObject({ stage: 'reminder', reminderDay: 15 });
    const m = await api(h, 'POST', `/v1/platform/plan-expiry/orgs/${tenantId}/message`, {
      token: consoleAdmin.accessToken,
      body: { text: 'Your quotation is ready.' },
    });
    expect(m.status).toBe(200);
    expect((await expiryNotices(member))[0]?.preview).toMatch(/quotation is ready/);
    expect((await mine(other)).body.stage).toBe('none');
  });
});

describe('SampForce organizations follow SampForce plan dates', () => {
  let key: string;
  let org: PartnerOrgResult;
  const asPartner = <T>(method: string, path: string, body?: unknown) =>
    fetch(h.url + path, {
      method,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as T }));

  it('locks when SampForce says the plan ended, unlocks when it is renewed there', async () => {
    key = (
      await api<PartnerCredentials>(h, 'POST', '/v1/platform/partners', {
        token: consoleAdmin.accessToken,
        body: { name: 'SampForce', origins: ['https://sampforce.example.com'] },
      })
    ).body.partnerKey;
    org = (
      await asPartner<PartnerOrgResult>('PUT', '/v1/partner/orgs/sf-client-1', {
        name: 'SF Client',
        owner: { externalUserId: 'sf-owner', email: 'owner@sfclient.test', name: 'SF Owner' },
      })
    ).body;
    const ended = await asPartner<{ stage: string; access: string }>(
      'PUT',
      '/v1/partner/orgs/sf-client-1/plan',
      { planName: 'Velocity', endsAt: inDays(-2), graceEndsAt: inDays(-1) },
    );
    expect(ended.status).toBe(200);
    expect(ended.body).toMatchObject({ stage: 'locked', access: 'read_only' });
    const view = await api<PlanExpiryConsoleView>(h, 'GET', '/v1/platform/plan-expiry', {
      token: consoleAdmin.accessToken,
    });
    const row = view.body.orgs.find((o) => o.tenantId === org.tenantId);
    expect(row).toMatchObject({ partner: 'SampForce', planName: 'Velocity' });
    // Renewing it in SampConnect is refused: SampForce rules it.
    const renew = await api(h, 'POST', `/v1/platform/plan-expiry/orgs/${org.tenantId}/renew`, {
      token: consoleAdmin.accessToken,
      body: { endsAt: inDays(30) },
    });
    expect(renew.status).toBe(409);
    const renewed = await asPartner<{ stage: string; access: string }>(
      'PUT',
      '/v1/partner/orgs/sf-client-1/plan',
      { planName: 'Velocity', endsAt: inDays(365) },
    );
    expect(renewed.body).toMatchObject({ stage: 'active', access: 'full' });
    const unknown = await asPartner('PUT', '/v1/partner/orgs/nobody/plan', {
      planName: 'X',
      endsAt: null,
    });
    expect(unknown.status).toBe(404);
  });
});

describe('archived clients', () => {
  it('get no plan notices until they are restored', async () => {
    await assign(otherId, inDays(-1));
    const org = `/v1/platform/orgs/${otherId}`;
    const post = (path: string) =>
      api(h, 'POST', `${org}/${path}`, {
        token: consoleAdmin.accessToken,
        body: { clientActionId: uuidv7(), reason: '' },
      });
    expect((await post('archive')).status).toBeLessThan(300);
    h.app.get(PlanExpiryService).forget();
    expect((await sweep()).filter((x) => x.tenantId === otherId)).toEqual([]);
    expect((await post('restore')).status).toBeLessThan(300);
    h.app.get(PlanExpiryService).forget();
    expect((await sweep()).filter((x) => x.tenantId === otherId)).toHaveLength(1);
  });

  it('get none while terminated either', async () => {
    await assign(otherId, inDays(-2));
    const org = `/v1/platform/orgs/${otherId}`;
    const { body } = await api<{ org: { slug: string } }>(h, 'GET', org, {
      token: consoleAdmin.accessToken,
    });
    const post = (path: string, b: object) =>
      api(h, 'POST', `${org}/${path}`, { token: consoleAdmin.accessToken, body: b });
    const ended = { reason: 'Contract ended', confirmSlug: body.org.slug };
    expect((await post('terminate', ended)).status).toBeLessThan(300);
    expect((await sweep()).filter((x) => x.tenantId === otherId)).toEqual([]);
    expect((await post('reinstate', { reason: '' })).status).toBeLessThan(300);
    expect((await sweep()).filter((x) => x.tenantId === otherId)).toHaveLength(1);
  });
});
