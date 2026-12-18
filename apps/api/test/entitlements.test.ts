import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type AccountEntitlements,
  type BillingPlan,
  type CatalogueFeature,
  type Conversation,
  type MyEntitlements,
  type PlanBlockDetails,
  type Session,
  type StudioPlan,
} from '@sampledge/contracts';
import {
  api,
  connect,
  grantPlatformRole,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Feature catalogue, plan rules, limits, overrides and owner restrictions (docs/entitlements.md). */
let h: Harness;
let superAdmin: Session;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let saurabh: Session; // Acme's owner
let ravi: Session; // Acme member
let group: Conversation;
let plan: BillingPlan;

const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & { error?: { code: string; message: string; details?: PlanBlockDetails } }>(
    h,
    method,
    path,
    { token: s.accessToken, body },
  );
const poll = (s: Session) =>
  as(s, 'POST', `/v1/conversations/${group.conversationId}/polls`, {
    clientMessageId: uuidv7(),
    question: 'Lunch?',
    options: ['Yes', 'No'],
  });
const mine = async (s: Session) => (await as<MyEntitlements>(s, 'GET', '/v1/me/entitlements')).body;

beforeAll(async () => {
  h = await startHarness();
  const hq = await registerTenant(h, 'SampConnect HQ');
  superAdmin = hq.session;
  await grantPlatformRole(h, superAdmin, 'owner');
  acme = await registerTenant(h, 'Acme Research');
  saurabh = acme.session;
  ravi = await inviteAndLogin(h, saurabh, acme.slug, 'Ravi Kumar');
  const mia = await inviteAndLogin(h, saurabh, acme.slug, 'Mia Chen');
  group = (
    await as<Conversation>(saurabh, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Team',
      memberIds: [ravi.user.userId, mia.user.userId],
    })
  ).body;
  if (!group.conversationId) throw new Error(`group: ${JSON.stringify(group)}`);
  plan = (
    await as<BillingPlan>(superAdmin, 'POST', '/v1/platform/billing/plans', {
      name: 'Starter',
      currency: 'usd',
      monthlyPerSeat: 500,
      yearlyPerSeat: null,
      limits: { seats: null, storageGb: null, recordingHours: null },
    })
  ).body;
});
afterAll(() => h.close());

describe('feature catalogue', () => {
  it('lists every built-in feature and lets super admins add, change and remove their own', async () => {
    const list = await as<CatalogueFeature[]>(superAdmin, 'GET', '/v1/platform/features');
    expect(list.status).toBe(200);
    expect(list.body.find((f) => f.key === 'calls.video')).toMatchObject({
      builtIn: true,
      rollout: 'live',
      units: ['uses', 'minutes'],
    });
    expect((await as(ravi, 'GET', '/v1/platform/features')).status).toBe(403);

    const add = await as<CatalogueFeature>(superAdmin, 'POST', '/v1/platform/features', {
      key: 'custom.live_streaming',
      label: 'Live streaming',
      category: 'calls',
      audiences: ['workspace'],
      units: ['uses'],
    });
    expect(add.status).toBe(201);
    expect(add.body).toMatchObject({ builtIn: false, label: 'Live streaming' });
    const dup = await as(superAdmin, 'POST', '/v1/platform/features', {
      key: 'custom.live_streaming',
      label: 'Again',
      category: 'calls',
      audiences: ['workspace'],
    });
    expect(dup.status).toBe(409);
    expect((await as(superAdmin, 'DELETE', '/v1/platform/features/calls.video')).status).toBe(409);
    // Deleting first archives: off everywhere, restorable with its plan rules.
    const url = '/v1/platform/features/custom.live_streaming';
    expect((await as(superAdmin, 'DELETE', url)).status).toBe(200);
    const find = async () =>
      (await as<CatalogueFeature[]>(superAdmin, 'GET', '/v1/platform/features')).body.find(
        (f) => f.key === 'custom.live_streaming',
      );
    expect(await find()).toMatchObject({ rollout: 'off' });
    expect((await find())?.archivedAt).toBeTruthy();
    expect((await as(ravi, 'POST', `${url}/restore`)).status).toBe(403);
    const back = await as<CatalogueFeature>(superAdmin, 'POST', `${url}/restore`);
    expect(back.status).toBe(200);
    expect(back.body).toMatchObject({ rollout: 'live', archivedAt: null });
    // Permanently deleting needs an archive first; then it's gone.
    await as(superAdmin, 'DELETE', url);
    expect((await as(superAdmin, 'DELETE', `${url}?permanent=true`)).status).toBe(200);
    expect(await find()).toBeUndefined();
  });
});

describe('plans', () => {
  it('everyone keeps everything while no plan has rules', async () => {
    const e = await mine(ravi);
    expect(e).toMatchObject({ audience: 'workspace', source: 'none', features: {} });
    const p = await poll(ravi);
    expect(p.body.error ?? null).toBe(null);
    expect(p.status).toBe(200);
  });

  it('applies a workspace plan to every member, with limits and locks', async () => {
    const set = await as<StudioPlan>(
      superAdmin,
      'PUT',
      `/v1/platform/plans/${plan.planId}/entitlements`,
      {
        audience: 'workspace',
        rules: {
          'messaging.polls': { access: 'on', limits: [{ period: 'day', amount: 2 }] },
          'ai.assistant': { access: 'locked' },
          'personalisation.app_icons': { allow: ['classic'] },
        },
      },
    );
    expect(set.status).toBe(200);
    expect(set.body).toMatchObject({ audience: 'workspace', subscribers: 0 });
    const bad = await as(superAdmin, 'PUT', `/v1/platform/plans/${plan.planId}/entitlements`, {
      audience: 'workspace',
      rules: { 'nope.feature': { access: 'on' } },
    });
    expect(bad.status).toBe(400);

    const assign = await as(
      superAdmin,
      'PUT',
      `/v1/platform/orgs/${acme.session.tenant.tenantId}/plan`,
      {
        planId: plan.planId,
        status: 'active',
        seats: 5,
      },
    );
    expect(assign.status).toBe(200);

    // The member gets the plan without anyone configuring them.
    const e = await mine(ravi);
    expect(e.plan?.name).toBe('Starter');
    expect(e.source).toBe('workspace');
    expect(e.upgradeBy).toBe(null);
    expect(e.features['ai.assistant']).toMatchObject({ access: 'locked', reason: 'plan' });
    expect(e.features['messaging.polls']!.limits[0]).toMatchObject({ amount: 2, period: 'day' });
  });

  it('refuses a locked feature with plan details', async () => {
    const r = await as(ravi, 'POST', '/v1/ai/ask', { question: 'hi' });
    expect(r.status).toBe(403);
    expect(r.body.error?.details).toMatchObject({
      reason: 'plan',
      feature: 'ai.assistant',
      kind: 'locked',
    });
  });

  it('counts uses and refuses past the limit, and warns the person live', async () => {
    const socket = await connect(h, ravi.accessToken);
    const warned = nextEvent(socket, 'entitlements:changed', (e) => e.reason === 'usage');
    expect((await poll(ravi)).status).toBe(200);
    await warned; // the poll before the plan counted too: this is 2 of 2
    socket.close();
  });

  it('stops at the limit', async () => {
    const over = await poll(ravi);
    expect(over.status).toBe(403);
    expect(over.body.error?.details).toMatchObject({ kind: 'limit', feature: 'messaging.polls' });
    expect(over.body.error?.details?.limit).toMatchObject({ used: 2, remaining: 0 });
    const e = await mine(ravi);
    expect(e.features['messaging.polls']).toMatchObject({ exhausted: true, warning: true });
    // Saurabh has his own allowance (per member).
    expect((await poll(saurabh)).status).toBe(200);
  });

  it('limits app icon choices to the plan’s groups', async () => {
    expect((await as(ravi, 'PUT', '/v1/me/appearance', { appIcon: 'brand' })).status).toBe(200);
    const gold = await as(ravi, 'PUT', '/v1/me/appearance', { appIcon: 'gold' });
    expect(gold.status).toBe(403);
    expect(gold.body.error?.details?.feature).toBe('personalisation.app_icons');
    // Other appearance changes are never gated.
    expect((await as(ravi, 'PUT', '/v1/me/appearance', { mode: 'light' })).status).toBe(200);
  });

  it('super admins can grant one workspace more than its plan', async () => {
    const tenantId = acme.session.tenant.tenantId;
    const r = await as<AccountEntitlements>(
      superAdmin,
      'PUT',
      `/v1/platform/orgs/${tenantId}/entitlements`,
      {
        rules: { 'ai.assistant': { access: 'on' } },
        note: 'Pilot',
      },
    );
    expect(r.status).toBe(200);
    expect(r.body.override?.note).toBe('Pilot');
    expect(r.body.effective['ai.assistant']!.access).toBe('on');
    expect((await mine(ravi)).features['ai.assistant']).toBeUndefined();
  });

  it('workspace owners narrow features for members, never beyond the plan', async () => {
    expect(
      (
        await as(saurabh, 'PUT', `/v1/admin/entitlements/members/${ravi.user.userId}`, {
          rules: { 'messaging.scheduled': { access: 'off' } },
        })
      ).status,
    ).toBe(200);
    expect(
      (await as(ravi, 'PUT', `/v1/admin/entitlements/roles/member`, { rules: {} })).status,
    ).toBe(403);
    const e = await mine(ravi);
    expect(e.features['messaging.scheduled']).toMatchObject({ access: 'off', reason: 'workspace' });
    const s = await as(
      ravi,
      'POST',
      `/v1/conversations/${group.conversationId}/scheduled-messages`,
      {
        clientMessageId: uuidv7(),
        content: { text: 'later', mentions: [] },
        sendAt: new Date(Date.now() + 3_600_000).toISOString(),
      },
    );
    expect(s.status).toBe(403);
    // Trying to widen a locked feature does nothing.
    await as(superAdmin, 'PUT', `/v1/platform/orgs/${acme.session.tenant.tenantId}/entitlements`, {
      rules: {},
    });
    await as(saurabh, 'PUT', `/v1/admin/entitlements/roles/member`, {
      rules: { 'ai.assistant': { access: 'on' } },
    });
    expect((await mine(ravi)).features['ai.assistant']).toMatchObject({ access: 'locked' });
  });

  it('keeps personal plans away from workspaces, and plans in use can’t be deleted', async () => {
    const personal = (
      await as<BillingPlan>(superAdmin, 'POST', '/v1/platform/billing/plans', {
        name: 'Social Plus',
        currency: 'usd',
        monthlyPerSeat: 300,
        yearlyPerSeat: null,
        limits: { seats: null, storageGb: null, recordingHours: null },
      })
    ).body;
    await as(superAdmin, 'PUT', `/v1/platform/plans/${personal.planId}/entitlements`, {
      audience: 'personal',
      isDefault: true,
      rules: {},
    });
    const wrong = await as(
      superAdmin,
      'PUT',
      `/v1/platform/orgs/${acme.session.tenant.tenantId}/plan`,
      {
        planId: personal.planId,
        status: 'active',
        seats: 5,
      },
    );
    expect(wrong.status).toBe(400);
    const billing = await as<{ plans: BillingPlan[] }>(saurabh, 'GET', '/v1/billing');
    expect(billing.body.plans.some((p) => p.planId === personal.planId)).toBe(false);

    expect((await as(superAdmin, 'DELETE', `/v1/platform/plans/${plan.planId}`)).status).toBe(409);
    const copy = await as<StudioPlan>(
      superAdmin,
      'POST',
      `/v1/platform/plans/${plan.planId}/duplicate`,
    );
    expect(copy.body).toMatchObject({ name: 'Starter (copy)', public: false });
    expect(copy.body.rules['ai.assistant']).toMatchObject({ access: 'locked' });
    expect((await as(superAdmin, 'DELETE', `/v1/platform/plans/${copy.body.planId}`)).status).toBe(
      200,
    );

    const studio = await as<StudioPlan[]>(superAdmin, 'GET', '/v1/platform/plans');
    expect(studio.body.find((p) => p.planId === plan.planId)?.subscribers).toBe(1);
    expect(studio.body.find((p) => p.planId === personal.planId)).toMatchObject({
      audience: 'personal',
      isDefault: true,
    });
  });

  it('switching a feature off everywhere wins over every plan', async () => {
    const f = (await as<CatalogueFeature[]>(superAdmin, 'GET', '/v1/platform/features')).body.find(
      (x) => x.key === 'messaging.reactions',
    )!;
    await as(superAdmin, 'PUT', '/v1/platform/features/messaging.reactions', {
      ...f,
      rollout: 'off',
    });
    expect((await mine(saurabh)).features['messaging.reactions']).toMatchObject({
      access: 'off',
      reason: 'rollout',
    });
    await as(superAdmin, 'PUT', '/v1/platform/features/messaging.reactions', {
      ...f,
      rollout: 'live',
    });
    expect((await mine(saurabh)).features['messaging.reactions']).toBeUndefined();
  });
});
