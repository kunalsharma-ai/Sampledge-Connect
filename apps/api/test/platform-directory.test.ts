import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  DirectoryPage,
  DirectoryPersonDetail,
  PlatformDashboard,
  Session,
} from '@sampledge/contracts';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Super admin dashboard and Users & identity (docs/entitlements.md). */
let h: Harness;
let superAdmin: Session;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let ravi: Session;

const as = <T>(s: Session, method: string, path: string) =>
  api<T & { error?: { code: string } }>(h, method, path, { token: s.accessToken });

beforeAll(async () => {
  h = await startHarness();
  superAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, superAdmin, 'owner');
  acme = await registerTenant(h, 'Acme Research');
  ravi = await inviteAndLogin(h, acme.session, acme.slug, 'Ravi Kumar');
});
afterAll(() => h.close());

describe('users & identity', () => {
  it('lists people across workspaces with owner, sign-in methods and last login', async () => {
    const r = await as<DirectoryPage>(
      superAdmin,
      'GET',
      `/v1/platform/people?tenantId=${acme.session.tenant.tenantId}`,
    );
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(2);
    const owner = r.body.items.find((p) => p.isOwner)!;
    expect(owner.userId).toBe(acme.session.user.userId);
    expect(owner.orgName).toBe('Acme Research');
    expect(owner.orgRole).toBe('super_admin');
    expect(owner.methods.map((m) => m.kind)).toContain('password');
    expect(owner.lastLoginAt).not.toBeNull();
    const member = r.body.items.find((p) => p.userId === ravi.user.userId)!;
    expect(member.lastLoginMethod).toBe('password');
    expect(member.orgRole).toBe('member');
    expect(member.planName).toBeNull();
    expect(owner.activeSessions).toBeGreaterThan(0);
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|\$argon|\$2[aby]\$/);
    expect(r.body.summary.owners).toBe(1);
  });

  it('filters by search, role and space', async () => {
    const q = await as<DirectoryPage>(superAdmin, 'GET', '/v1/platform/people?q=ravi');
    expect(q.body.items.map((p) => p.userId)).toEqual([ravi.user.userId]);
    const owners = await as<DirectoryPage>(superAdmin, 'GET', '/v1/platform/people?role=owner');
    expect(owners.body.items.every((p) => p.role === 'owner')).toBe(true);
    const personal = await as<DirectoryPage>(
      superAdmin,
      'GET',
      '/v1/platform/people?space=personal',
    );
    expect(personal.body.items.every((p) => p.space === 'personal')).toBe(true);
  });

  it('opens a person with sessions and sign-ins, never the password, and logs the look', async () => {
    const r = await as<DirectoryPersonDetail>(
      superAdmin,
      'GET',
      `/v1/platform/people/${acme.session.tenant.tenantId}/${ravi.user.userId}`,
    );
    expect(r.status).toBe(200);
    expect(r.body.person.name).toBe('Ravi Kumar');
    expect(r.body.password.set).toBe(true);
    expect(r.body.sessions.length).toBeGreaterThan(0);
    expect(r.body.signIns.some((s) => s.ok && s.method === 'password')).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|refreshTokenHash|\$argon|\$2[aby]\$/);
    // The organization sees that support looked.
    const log = await as<{ items: { action: string }[] }>(acme.session, 'GET', '/v1/admin/audit');
    expect(log.body.items.some((e) => e.action === 'tenant.support_person_viewed')).toBe(true);
  });

  it('is only for platform admins', async () => {
    expect((await as(ravi, 'GET', '/v1/platform/people')).status).toBe(403);
    expect((await as(ravi, 'GET', '/v1/platform/dashboard')).status).toBe(403);
  });
});

describe('dashboard', () => {
  it('counts people, workspaces, sign-in methods and largest workspaces', async () => {
    const r = await as<PlatformDashboard>(superAdmin, 'GET', '/v1/platform/dashboard');
    expect(r.status).toBe(200);
    expect(r.body.people.work).toBeGreaterThanOrEqual(3);
    expect(r.body.people.active7Days).toBeGreaterThanOrEqual(3);
    expect(r.body.workspaces.total).toBeGreaterThanOrEqual(2);
    expect(r.body.signups).toHaveLength(30);
    expect(r.body.signInMethods.find((m) => m.method === 'password')?.count).toBeGreaterThan(0);
    const top = r.body.topWorkspaces.find((w) => w.name === 'Acme Research')!;
    expect(top.members).toBe(2);
    expect(top.ownerName).toBeTruthy();
  });
});
