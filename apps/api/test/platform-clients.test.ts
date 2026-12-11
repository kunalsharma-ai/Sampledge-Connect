import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  BillingPlan,
  CreatedClient,
  PlatformOrgDetail,
  Session,
  SignupOptions,
  SignupPolicy,
} from '@sampledge/contracts';
import { api, grantPlatformRole, registerTenant, startHarness, type Harness } from './harness.js';

/** The console creates client workspaces; the owner sets a password from the welcome link. */
let h: Harness;
let superAdmin: Session;

const as = <T>(s: Session | null, method: string, path: string, body?: unknown) =>
  api<T & { error?: { code: string; message: string } }>(h, method, path, {
    token: s?.accessToken,
    body,
  });
const device = () => ({ deviceId: crypto.randomUUID(), name: 'Test', platform: 'web' });

beforeAll(async () => {
  h = await startHarness();
  superAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, superAdmin, 'owner');
});
afterAll(() => h.close());

describe('new clients', () => {
  it('creates the workspace, owner, plan and client record, and the owner signs in from the link', async () => {
    const plan = (
      await as<BillingPlan>(superAdmin, 'POST', '/v1/platform/billing/plans', {
        name: 'Business',
        currency: 'usd',
        monthlyPerSeat: 800,
        yearlyPerSeat: null,
        limits: { seats: null, storageGb: null, recordingHours: null },
      })
    ).body;
    const r = await as<CreatedClient>(superAdmin, 'POST', '/v1/platform/clients', {
      company: {
        name: 'Saurabh Technologies',
        slug: 'saurabh-tech',
        industry: 'Software',
        size: '11-50',
        country: 'IN',
      },
      owner: { name: 'Saurabh Gupta', email: 'saurabh@saurabh.test', title: 'CEO' },
      billingContact: { name: 'Accounts', email: 'accounts@saurabh.test' },
      plan: { planId: plan.planId, seats: 25, interval: 'month', trialDays: 14 },
    });
    expect(r.status).toBe(201);
    expect(r.body.org.slug).toBe('saurabh-tech');
    expect(r.body.invite.link).toMatch(/reset-password#token=.+&w=saurabh-tech/);
    const d = await as<PlatformOrgDetail>(
      superAdmin,
      'GET',
      `/v1/platform/orgs/${r.body.org.tenantId}`,
    );
    expect(d.body.client?.owner.email).toBe('saurabh@saurabh.test');
    expect(d.body.client?.industry).toBe('Software');
    expect(d.body.org.subscription?.status ?? 'trialing').toBe('trialing');

    const token = /token=([^&]+)/.exec(r.body.invite.link)![1];
    const set = await as(null, 'POST', '/v1/auth/password/reset', {
      token,
      newPassword: 'a brand new owner password',
    });
    expect(set.status).toBeLessThan(300);
    const login = await as<Session>(null, 'POST', '/v1/auth/login', {
      tenantSlug: 'saurabh-tech',
      email: 'saurabh@saurabh.test',
      password: 'a brand new owner password',
      device: device(),
    });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe('owner');
  });

  it('only platform admins can create clients', async () => {
    const other = (await registerTenant(h, 'Acme')).session;
    const r = await as(other, 'POST', '/v1/platform/clients', {
      company: { name: 'Nope', slug: 'nope-co' },
      owner: { name: 'N', email: 'n@nope.test' },
      plan: { planId: null, seats: 1 },
    });
    expect(r.status).toBe(403);
  });
});

describe('workspace sign-up', () => {
  it('can be closed in the console so only SampConnect creates workspaces', async () => {
    const closed = await as<SignupPolicy>(superAdmin, 'PUT', '/v1/platform/signup-policy', {
      workspaceSignup: false,
    });
    expect(closed.body).toMatchObject({ workspaceSignup: false, source: 'setting' });
    expect(
      (await as<SignupOptions>(null, 'GET', '/v1/auth/signup-options')).body.workspaceSignup,
    ).toBe(false);
    const reg = await as(null, 'POST', '/v1/auth/register', {
      organizationName: 'Self Serve',
      tenantSlug: 'self-serve',
      ownerName: 'Sam',
      ownerEmail: 'sam@self.test',
      password: 'correct horse battery staple',
      device: device(),
    });
    expect(reg.status).toBe(403);
    await as(superAdmin, 'PUT', '/v1/platform/signup-policy', { workspaceSignup: true });
    expect(
      (await as<SignupOptions>(null, 'GET', '/v1/auth/signup-options')).body.workspaceSignup,
    ).toBe(true);
  });
});
