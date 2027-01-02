import { generateKeyPairSync } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CheckoutResponse, Session } from '@sampledge/contracts';
import { PlanCatalogue } from '../src/billing/plan-catalogue.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { signRequest } from '../src/master/signing.js';
import {
  manifestSchema,
  plansSaveResultSchema,
  plansStatusSchema,
  publicPlans,
  publicPlansSchema,
  type PlanEdit,
  type PlansChange,
} from './master-contract/index.js';
import { api, grantPlatformRole, registerTenant, startHarness, type Harness } from './harness.js';

/** Plans, features and prices from the Master Console (docs/master-console.md → Plans). */
const master = generateKeyPairSync('ed25519');
let h: Harness;
let boss: Session;
let client: Session;
let stripe: Server;
const sent: URLSearchParams[] = [];

async function call<T>(method: string, scope: string, body?: unknown, route = '/plan-catalogue') {
  const path = `/v1/master/v1${route}`;
  const token = signRequest({
    privateKey: master.privateKey,
    keyId: 'k_test',
    app: 'sampconnect',
    actor: { id: 'm1', name: 'Olive Owner' },
    scope,
    method,
    path: `/api${path}`,
    body: body === undefined ? '' : JSON.stringify(body),
  });
  return api<T>(h, method, path, { token, ...(body === undefined ? {} : { body }) });
}
const status = async () => plansStatusSchema.parse((await call('GET', 'plans.read')).body);
async function save(change: PlansChange, baseVersion?: string) {
  const r = await call('POST', 'plans.write', {
    baseVersion: baseVersion ?? (await status()).version,
    change,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return plansSaveResultSchema.parse(r.body);
}
async function applied(change: PlansChange) {
  const r = await save(change);
  expect(r, JSON.stringify([r.message, r.fields])).toMatchObject({ outcome: 'applied' });
  return r.status;
}
const edit = (id: string, plan: PlanEdit) => applied({ kind: 'change', id, plan });
const site = async () => {
  // Another server keeps its answer for 25 seconds; here the next question is what counts.
  h.app.get(PlanCatalogue).changed();
  const r = await api<Record<string, unknown>>(h, 'GET', '/v1/public/plans');
  expect(r.status).toBe(200);
  const { trialDays, ...rest } = r.body;
  return { ...publicPlansSchema.strict().parse(rest), trialDays };
};
const checkout = (planId: string, interval = 'month') =>
  api<CheckoutResponse & { error?: { message: string } }>(h, 'POST', '/v1/billing/checkout', {
    token: client.accessToken,
    body: { planId, interval },
  });
const byName = (s: Awaited<ReturnType<typeof status>>, name: string) =>
  s.plans.find((p) => p.name === name)!;

beforeAll(async () => {
  stripe = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      if (req.url?.includes('checkout')) sent.push(new URLSearchParams(raw));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: 'x_1', url: 'https://pay.example.test/1' }));
    });
  });
  await new Promise<void>((r) => stripe.listen(0, '127.0.0.1', r));
  h = await startHarness({
    MASTER_CONSOLE_KEYS: `k_test=${master.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}`,
  });
  boss = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, boss, 'owner');
  client = (await registerTenant(h, 'Bright Mills')).session;
}, 120_000);
afterAll(async () => {
  await h?.close();
  stripe?.close();
});

describe('plans from the Master Console', () => {
  let starter = '';
  let pro = '';

  it('offers them, each with its own scope', async () => {
    const m = manifestSchema.parse((await call('GET', 'connection', undefined, '/manifest')).body);
    expect(m.plans).toEqual({ readScope: 'plans.read', writeScope: 'plans.write' });
    expect((await call('GET', 'clients.read')).status).toBe(403);
    expect((await call('POST', 'plans.read', {})).status).toBe(403);
    const s = await status();
    expect(s).toMatchObject({
      plans: [],
      subscriptions: { on: true, canSwitch: false },
      priceAppliesTo: 'new',
      contentsApplyTo: 'all',
    });
    expect(s.features.length).toBeGreaterThan(20);
    expect(await site()).toMatchObject({ subscriptions: true, per: 'user', plans: [] });
  });

  it('adds a plan that starts hidden and empty, and shows it once it is public', async () => {
    const s = await applied({
      kind: 'add',
      plan: {
        name: 'Starter',
        text: 'For small teams',
        prices: [
          { currency: 'INR', every: 'month', amount: 499.5 },
          { currency: 'INR', every: 'year', amount: 4990 },
        ],
        features: ['messaging.chat', 'messaging.groups'],
        limits: { users: 5 },
        points: ['Help by email'],
      },
    });
    const p = byName(s, 'Starter');
    starter = p.id;
    expect(p).toMatchObject({
      prices: [
        { currency: 'INR', every: 'month', amount: 499.5 },
        { currency: 'INR', every: 'year', amount: 4990 },
      ],
      features: ['messaging.chat', 'messaging.groups'],
      limits: { users: 5 },
      points: ['Help by email'],
      public: false,
      active: true,
      highlighted: false,
      subscribers: 0,
      locked: null,
    });
    expect((await site()).plans).toEqual([]);
    const now = await edit(starter, { public: true });
    const { trialDays: _, ...shown } = await site();
    // The same answer as the Sampledge website gets, and nothing about who has a plan.
    expect(shown).toEqual(publicPlans(now));
    expect(shown.plans).toMatchObject([{ key: starter, name: 'Starter', limits: [{ value: 5 }] }]);
    expect(JSON.stringify(shown)).not.toContain('subscribers');
    expect(await h.app.get(TenantDb).raw.collection('platform_audit').countDocuments({ action: 'platform.plan_created', 'actor.name': /Olive Owner/ })).toBe(1); // prettier-ignore
  });

  it('refuses what SampConnect can’t keep, and then nothing changes', async () => {
    const before = await status();
    const refused = async (plan: PlanEdit, field: string, says: RegExp) => {
      const r = await save({ kind: 'change', id: starter, plan });
      expect(r.outcome).toBe('refused');
      expect(r.fields?.[field]).toMatch(says);
      expect(r.status.version).toBe(before.version);
    };
    const price = (currency: string, every: 'month' | 'quarter' | 'year', amount: number) => ({ currency, every, amount }); // prettier-ignore
    await refused({ prices: [price('INR', 'month', 1), price('USD', 'month', 1)] }, 'prices', /one currency/); // prettier-ignore
    await refused({ prices: [price('INR', 'quarter', 9)] }, 'prices', /month or by the year/);
    await refused({ prices: [price('JPY', 'month', 9.5)] }, 'prices', /no decimals/);
    await refused({ prices: [price('INR', 'month', 0), price('INR', 'year', 9)] }, 'prices', /free/); // prettier-ignore
    await refused({ limits: { users: 0 } }, 'limits.users', /from 1/);
    await refused({ limits: { rockets: 3 } }, 'limits.rockets', /no such limit/);
    await refused({ features: ['messaging.rockets'] }, 'features.messaging.rockets', /no such/);
    await refused({ features: ['messaging.voice_notes'] }, 'features.messaging.voice_notes', /Needs One-to-one/); // prettier-ignore
    expect((await save({ kind: 'subscriptions', on: false })).outcome).toBe('refused');
    expect((await save({ kind: 'order', ids: [] })).outcome).toBe('refused');
    expect(
      await save({ kind: 'change', id: starter, plan: { name: 'Late' } }, 'older'),
    ).toMatchObject({ outcome: 'conflict', status: { version: before.version } });
  });

  it('charges a new client what the page shows, also after a new price', async () => {
    const r = await api(h, 'PUT', '/v1/platform/integrations/billing.stripe', {
      token: boss.accessToken,
      body: {
        enabled: true,
        values: {
          secretKey: 'sk_test_1',
          webhookSecret: 'whsec_1',
          apiBase: `http://127.0.0.1:${(stripe.address() as AddressInfo).port}`,
        },
      },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    for (const amount of [499.5, 650]) {
      await edit(starter, {
        prices: [
          { currency: 'INR', every: 'month', amount },
          { currency: 'INR', every: 'year', amount: 6000 },
        ],
      });
      expect((await site()).plans[0]!.prices[0]).toMatchObject({ amount });
      const c = await checkout(starter);
      expect(c.body.url, JSON.stringify(c.body)).toContain('pay.example.test');
      const form = sent.at(-1)!;
      expect(form.get('line_items[0][price_data][unit_amount]')).toBe(String(amount * 100));
      expect(form.get('line_items[0][price_data][currency]')).toBe('inr');
    }
  });

  it('never gives a plan without a price away for free', async () => {
    const s = await applied({
      kind: 'add',
      plan: { name: 'Pro', public: true, highlighted: true },
    });
    pro = byName(s, 'Pro').id;
    expect(byName(s, 'Pro')).toMatchObject({ prices: [], highlighted: true });
    expect((await checkout(pro)).body.error?.message).toMatch(/Contact us/);
    await edit(pro, { prices: [{ currency: 'USD', every: 'year', amount: 120 }] });
    expect((await checkout(pro)).body.error?.message).toMatch(/no monthly option/);
    expect((await checkout(pro, 'year')).status).toBe(200);
    await edit(pro, { priceText: 'On request' });
    expect((await site()).plans[1]).toMatchObject({ priceText: 'On request' });
    expect((await checkout(pro, 'year')).body.error?.message).toMatch(/Contact us/);
    // The Console's own plan screen doesn't know these parts, and keeps them.
    const own = await api(h, 'PUT', `/v1/platform/billing/plans/${pro}`, {
      token: boss.accessToken,
      body: {
        name: 'Pro',
        currency: 'usd',
        monthlyPerSeat: 0,
        yearlyPerSeat: 12000,
        limits: { seats: 50, storageGb: 100, recordingHours: null },
      },
    });
    expect(own.status).toBe(200);
    const kept = byName(await edit(pro, { text: 'For bigger teams' }), 'Pro');
    expect(kept).toMatchObject({ priceText: 'On request', limits: { users: 50 } });
    expect(kept.prices).toEqual([{ currency: 'USD', every: 'year', amount: 120 }]);
    const doc = await h.app.get(TenantDb).billingPlans.findOne({ _id: pro });
    expect(doc!.limits.storageGb).toBe(100);
  });

  it('really switches a feature off and on for the clients of the plan', async () => {
    const all = (await status()).features.filter((f) => !f.always).map((f) => f.key);
    const usable = all.filter((k) => !k.startsWith('business.'));
    await edit(pro, { features: usable, priceText: '', prices: [{ currency: 'INR', every: 'month', amount: 0 }] }); // prettier-ignore
    expect((await checkout(pro)).status).toBe(200);
    const access = async (key: string) =>
      (
        await api<{ features: Record<string, { access: string }> }>(
          h,
          'GET',
          '/v1/me/entitlements',
          {
            token: client.accessToken,
          },
        )
      ).body.features[key]?.access ?? 'on';
    expect(await access('messaging.groups')).toBe('on');
    const group = () =>
      api(h, 'POST', '/v1/conversations', {
        token: client.accessToken,
        body: { type: 'group', name: 'Team', memberIds: [] },
      });
    const s = await edit(pro, { features: usable.filter((k) => k !== 'messaging.groups') });
    expect(byName(s, 'Pro').features).not.toContain('messaging.groups');
    // What needs it goes with it, without being refused.
    expect(byName(s, 'Pro').features).not.toContain('messaging.channels');
    expect(await access('messaging.groups')).toBe('locked');
    const no = await group();
    expect([no.status, JSON.stringify(no.body)]).toEqual([403, expect.stringContaining('plan')]);
    const back = byName(await edit(pro, { features: usable }), 'Pro');
    expect(back.features).toContain('messaging.channels');
    expect(await access('messaging.groups')).toBe('on');
    const shown = (await site()).plans;
    expect(shown[0]!.features.map((f) => f.name)).toEqual(shown[1]!.features.map((f) => f.name));
  });

  it('keeps clients on a plan nobody can choose any more, and follows a new order', async () => {
    const s = await applied({ kind: 'order', ids: [pro, starter] });
    expect(s.plans.map((p) => p.id)).toEqual([pro, starter]);
    expect((await site()).plans.map((p) => p.key)).toEqual([pro, starter]);
    const off = await edit(pro, { active: false });
    expect(byName(off, 'Pro')).toMatchObject({ active: false, subscribers: 1 });
    expect((await site()).plans.map((p) => p.key)).toEqual([starter]);
    expect((await checkout(pro)).status).toBe(404);
    const mine = await api<{ plan: { name: string } }>(h, 'GET', '/v1/billing', {
      token: client.accessToken,
    });
    expect(mine.body.plan.name).toBe('Pro');

    const db = h.app.get(TenantDb).billingPlans;
    await db.updateOne({ _id: starter }, { $set: { isDefault: true } });
    const r = await save({ kind: 'change', id: starter, plan: { active: false } });
    expect(r).toMatchObject({ outcome: 'refused', fields: { active: expect.any(String) } });
    // Plans for personal accounts never reach a website for companies.
    await db.updateOne({ _id: pro }, { $set: { audience: 'personal', active: true } });
    expect(byName(await status(), 'Pro')).toMatchObject({
      public: false,
      locked: expect.stringContaining('personal'),
    });
    expect((await site()).plans.map((p) => p.key)).toEqual([starter]);
  });
});
