import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_TENANT_POLICY,
  TENANT_PERMISSIONS,
  PASSWORD_CHANGE_REQUIRED,
  type ActivityRetention,
  type ForcedPasswordReset,
  type PlatformActivityPage,
  type RolePermissions,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { PlatformControlService } from '../src/platform/platform-control.service.js';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Super admin controls: permissions, passwords, activity (docs/super-admin.md). */
let h: Harness;
let hq: Awaited<ReturnType<typeof registerTenant>>;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let beta: Awaited<ReturnType<typeof registerTenant>>;
let superAdmin: Session;
let platformAdmin: Session;
let ravi: Session; // member of Acme
let maya: Session; // member of Beta
const TEMP = 'temporary password 123';

const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const login = (slug: string, email: string, password: string, extra: object = {}) =>
  api<Session & { error?: { code: string; details?: { reason: string } } }>(
    h,
    'POST',
    '/v1/auth/login',
    {
      body: { tenantSlug: slug, email, password, device: device(), ...extra },
    },
  );
const channel = (s: Session, name: string) =>
  as(s, 'POST', '/v1/conversations', { kind: 'channel_public', name, memberIds: [] });

beforeAll(async () => {
  h = await startHarness();
  hq = await registerTenant(h, 'SampConnect HQ');
  acme = await registerTenant(h, 'Acme Research');
  beta = await registerTenant(h, 'Beta Panels');
  superAdmin = hq.session;
  platformAdmin = await inviteAndLogin(h, superAdmin, hq.slug, 'Ada Admin');
  await grantPlatformRole(h, superAdmin, 'owner');
  await grantPlatformRole(h, platformAdmin, 'admin');
  ravi = await inviteAndLogin(h, acme.session, acme.slug, 'Ravi Kumar');
  maya = await inviteAndLogin(h, beta.session, beta.slug, 'Maya Chen');
}, 60_000);

afterAll(async () => {
  await h?.close();
});

describe('what each role may do is the organization’s own choice', () => {
  const standard = { admin: DEFAULT_TENANT_POLICY.admin, member: DEFAULT_TENANT_POLICY.member };

  it('starts from the standard rules; only super admins see and change them', async () => {
    const r = await as<RolePermissions>(acme.session, 'GET', '/v1/admin/role-permissions');
    expect(r.status).toBe(200);
    expect(r.body.customized).toBe(false);
    expect(r.body.member).toEqual(standard.member);
    expect((await as(ravi, 'GET', '/v1/admin/role-permissions')).status).toBe(403);
    expect((await as(ravi, 'PUT', '/v1/admin/role-permissions', { rules: standard })).status).toBe(
      403,
    );
  });

  it('a change applies to that organization only, and the console has no say', async () => {
    const rules = {
      ...standard,
      member: standard.member.filter((p) => p !== 'channel.public.create'),
    };
    const r = await as<RolePermissions>(acme.session, 'PUT', '/v1/admin/role-permissions', {
      rules,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.customized).toBe(true);
    expect((await channel(ravi, 'not-allowed')).status).toBe(403);
    expect((await channel(maya, 'still-fine')).status).toBe(201);
    // Super admins are never narrowed by the rules of the other roles.
    expect((await channel(acme.session, 'owner-can')).status).toBe(201);
    const log = await as<{ items: { action: string }[] }>(acme.session, 'GET', '/v1/admin/audit');
    expect(log.body.items.map((i) => i.action)).toContain('roles.permissions_changed');
    for (const path of [
      '/v1/platform/permissions',
      `/v1/platform/orgs/${acme.session.tenant.tenantId}/permissions`,
    ])
      expect((await as(superAdmin, 'PUT', path, { policy: null })).status).toBe(404);
    await as(acme.session, 'PUT', '/v1/admin/role-permissions', { rules: null });
    expect((await channel(ravi, 'allowed-again')).status).toBe(201);
  });
});

describe('owner-only governance', () => {
  it('no saved policy can give an admin the owner’s areas', async () => {
    const all = [...TENANT_PERMISSIONS];
    const r = await as<RolePermissions>(beta.session, 'PUT', '/v1/admin/role-permissions', {
      rules: { admin: all, member: all },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const betaAdmin = await inviteAndLogin(h, beta.session, beta.slug, 'Bea Admin', 'admin');
    for (const [method, path, body] of [
      ['PUT', '/v1/branding', { name: 'Hijacked' }],
      ['GET', '/v1/billing', undefined],
      ['GET', '/v1/admin/overview', undefined],
      ['GET', '/v1/admin/integrations', undefined],
      ['PUT', '/v1/ai/settings', { enabled: false }],
      ['GET', '/v1/admin/recording-settings', undefined],
    ] as const)
      expect((await as(betaAdmin, method, path, body)).status, `${method} ${path}`).toBe(403);
    // ai.use is not owner-only: a super admin may hand the assistant to everyone.
    expect((await as<{ canUse: boolean }>(betaAdmin, 'GET', '/v1/ai/status')).body.canUse).toBe(
      true,
    );
    await as(beta.session, 'PUT', '/v1/admin/role-permissions', { rules: null });
    const member = await inviteAndLogin(h, beta.session, beta.slug, 'Mo Member', 'member');
    const st = await as<{ canUse: boolean; enabled: boolean }>(member, 'GET', '/v1/ai/status');
    expect(st.body).toMatchObject({ canUse: false, enabled: false });
    expect((await as(member, 'POST', '/v1/ai/ask', { question: 'hi' })).status).toBe(403);
    // The owner still has every area.
    expect((await as(beta.session, 'GET', '/v1/billing')).status).toBe(200);
    expect((await as(beta.session, 'GET', '/v1/admin/overview')).status).toBe(200);
  });
});

describe('passwords', () => {
  it('changing your own password signs your other devices out and shows to the super admin', async () => {
    const email = `ravi.kumar@${acme.slug}.test`;
    const second = (await login(acme.slug, email, TEMP)).body;
    expect(
      (
        await as(ravi, 'POST', '/v1/auth/password', {
          currentPassword: 'wrong one',
          newPassword: 'a brand new password',
        })
      ).status,
    ).toBe(403);
    const r = await as<{ signedOutDevices: number }>(ravi, 'POST', '/v1/auth/password', {
      currentPassword: TEMP,
      newPassword: 'a brand new password',
    });
    expect(r.status).toBe(200);
    expect(r.body.signedOutDevices).toBe(1);
    expect((await as(second, 'GET', '/v1/me')).status).toBe(401);
    expect((await as(ravi, 'GET', '/v1/me')).status).toBe(200);

    const act = await as<PlatformActivityPage>(
      superAdmin,
      'GET',
      `/v1/platform/activity?category=security&tenantId=${acme.session.tenant.tenantId}`,
    );
    expect(act.status).toBe(200);
    const actions = act.body.items.map((i) => i.action);
    expect(actions).toContain('auth.password_changed');
    expect(actions).toContain('auth.password_change_failed');
    const changed = act.body.items.find((i) => i.action === 'auth.password_changed')!;
    expect(changed.actor?.name).toBe('Ravi Kumar');
    expect(changed.org.name).toBe('Acme Research');
    // Never the password itself.
    expect(JSON.stringify(act.body)).not.toContain('a brand new password');
  });

  it('an admin reset makes the member choose a new password at next sign-in', async () => {
    const email = `maya.chen@${beta.slug}.test`;
    const r = await as(beta.session, 'POST', `/v1/users/${maya.user.userId}/password`, {
      temporaryPassword: 'given out by the admin',
    });
    expect(r.status).toBe(200);
    expect((await as(maya, 'GET', '/v1/me')).status).toBe(401);
    const first = await login(beta.slug, email, 'given out by the admin');
    expect(first.status).toBe(403);
    expect(first.body.error?.details?.reason).toBe(PASSWORD_CHANGE_REQUIRED);
    const ok = await login(beta.slug, email, 'given out by the admin', {
      newPassword: 'maya picked this one',
    });
    expect(ok.status).toBe(200);
    maya = ok.body;
    expect((await login(beta.slug, email, 'maya picked this one')).status).toBe(200);
  });

  it('a super admin can force a reset; nobody sees the password', async () => {
    const r = await as<ForcedPasswordReset>(
      superAdmin,
      'POST',
      `/v1/platform/orgs/${beta.session.tenant.tenantId}/people/${maya.user.userId}/password-reset`,
    );
    expect(r.status).toBe(200);
    expect(r.body.signedOutDevices).toBeGreaterThan(0);
    expect((await as(maya, 'GET', '/v1/me')).status).toBe(401);
    const email = `maya.chen@${beta.slug}.test`;
    const again = await login(beta.slug, email, 'maya picked this one');
    expect(again.body.error?.details?.reason).toBe(PASSWORD_CHANGE_REQUIRED);
    expect(
      (
        await login(beta.slug, email, 'maya picked this one', {
          newPassword: 'maya picked this one',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await login(beta.slug, email, 'maya picked this one', {
          newPassword: 'and now another one',
        })
      ).status,
    ).toBe(200);
    const act = await as<PlatformActivityPage>(
      superAdmin,
      'GET',
      `/v1/platform/activity?q=password&tenantId=${beta.session.tenant.tenantId}`,
    );
    expect(act.body.items.map((i) => i.action)).toEqual(
      expect.arrayContaining([
        'auth.password_reset_by_admin',
        'auth.password_reset_forced',
        'auth.password_change_required',
        'auth.password_changed',
      ]),
    );
  });
});

describe('activity across organizations', () => {
  it('lists every organization, pages, filters and exports', async () => {
    const all = await as<PlatformActivityPage>(superAdmin, 'GET', '/v1/platform/activity?limit=5');
    expect(all.status).toBe(200);
    expect(all.body.items).toHaveLength(5);
    expect(all.body.nextCursor).toBeTruthy();
    const next = await as<PlatformActivityPage>(
      superAdmin,
      'GET',
      `/v1/platform/activity?limit=5&before=${all.body.nextCursor}`,
    );
    expect(next.body.items[0]!.id).not.toBe(all.body.items[0]!.id);
    const orgs = new Set(
      (
        await as<PlatformActivityPage>(superAdmin, 'GET', '/v1/platform/activity?limit=200')
      ).body.items.map((i) => i.org.name),
    );
    expect([...orgs]).toEqual(expect.arrayContaining(['Acme Research', 'Beta Panels']));

    const res = await fetch(`${h.url}/v1/platform/activity/export?category=security`, {
      headers: { authorization: `Bearer ${superAdmin.accessToken}` },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    const csv = await res.text();
    expect(csv).toContain('organization');
    expect(csv).toContain('auth.password_changed');
    // Members of an organization can't read anyone's activity here.
    expect((await as(ravi, 'GET', '/v1/platform/activity')).status).toBe(403);
  });

  it('keeps activity for as long as the super admin says', async () => {
    const db = h.app.get(TenantDb);
    const old = new Date(Date.now() - 400 * 86_400_000);
    await db.for(acme.session.tenant.tenantId).audit_logs.insertOne({
      actorId: null,
      action: 'auth.login',
      target: null,
      ip: null,
      userAgent: null,
      at: old,
      metadata: { marker: 'ancient' },
    });
    const before = await as<ActivityRetention>(
      superAdmin,
      'GET',
      '/v1/platform/activity/retention',
    );
    expect(before.body.days).toBeNull();
    expect(new Date(before.body.oldestAt!).getTime()).toBe(old.getTime());
    expect(
      (await as(platformAdmin, 'PUT', '/v1/platform/activity/retention', { days: 365 })).status,
    ).toBe(403);
    const r = await as<ActivityRetention>(superAdmin, 'PUT', '/v1/platform/activity/retention', {
      days: 365,
    });
    expect(r.status).toBe(200);
    expect(r.body.days).toBe(365);
    expect(new Date(r.body.oldestAt!).getTime()).toBeGreaterThan(old.getTime());
    expect(await h.app.get(PlatformControlService).applyRetention()).toBe(0);
  });
});
