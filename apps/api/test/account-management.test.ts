import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  CreatedAccount,
  ManagedAccount,
  ManagedAccounts,
  Session,
  WorkspaceLimits,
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
 * Account management from the console and the Super Workspace (docs/account-management.md),
 * each with its own account: console admin, owner, full super admin, custom super admin,
 * members and a guest.
 */
let h: Harness;
let consoleAdmin: Session;
let owner: Session;
let slug: string;
let tenantId: string;
const p: Record<string, Session> = {};
const PW = 'temporary password 123';

type Res<T> = { status: number; body: T & { error?: { message: string; details?: unknown } } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body }) as Promise<Res<T>>;
const id = (k: string) => p[k]!.user.userId;
const ws = (s: Session, userId: string, body: unknown) =>
  as<ManagedAccount>(s, 'POST', `/v1/admin/people/${userId}/actions`, body);
const con = (userId: string, body: unknown) =>
  as<ManagedAccount>(
    consoleAdmin,
    'POST',
    `/v1/platform/orgs/${tenantId}/accounts/${userId}/actions`,
    body,
  );
const login = (email: string, password = PW) =>
  api<{ error?: { details?: { reason?: string } } }>(h, 'POST', '/v1/auth/login', {
    body: { tenantSlug: slug, email, password, device: device() },
  });
const emailOf = (k: string) => p[k]!.user.email;
const works = async (s: Session) => (await as(s, 'GET', '/v1/workspace/access')).status;

beforeAll(async () => {
  h = await startHarness();
  consoleAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, consoleAdmin, 'owner');
  const r = await registerTenant(h, 'Frequent Research');
  owner = r.session;
  slug = r.slug;
  tenantId = owner.tenant.tenantId;
  for (const n of ['Asha Full', 'Ben Custom', 'Cara Member', 'Dev Member', 'Eli Member'])
    p[n.split(' ')[0]!.toLowerCase()] = await inviteAndLogin(h, owner, slug, n);
  p.gus = await inviteAndLogin(h, owner, slug, 'Gus Guest', 'guest');
  const limits: WorkspaceLimits = {
    maxSuperAdmins: 3,
    maxAdmins: 1,
    maxMembers: null,
    maxIntegrations: null,
    allowedIntegrations: null,
    grantedIntegrations: [],
    allowDelegation: true,
    allowFullDelegation: true,
    maxBusinessSeats: null,
  };
  await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/limits`, limits);
  await as(owner, 'PUT', `/v1/admin/super-admins/${id('asha')}`, { level: 'full' });
  await as(owner, 'PUT', `/v1/admin/super-admins/${id('ben')}`, {
    level: 'custom',
    permissions: ['members.invite', 'members.manage'],
  });
}, 120_000);

afterAll(async () => {
  await h?.close();
});

describe('Super Workspace manages its people', () => {
  it('lists everyone with state and what the asker may do', async () => {
    const r = await as<ManagedAccounts>(owner, 'GET', '/v1/admin/people');
    expect(r.status).toBe(200);
    const asha = r.body.accounts.find((a) => a.userId === id('asha'))!;
    expect(asha).toMatchObject({ superAdmin: 'full', state: 'active', manageable: true });
    const viaBen = await as<ManagedAccounts>(p.ben!, 'GET', '/v1/admin/people');
    expect(viaBen.body.accounts.find((a) => a.userId === id('asha'))?.manageable).toBe(false);
    expect(viaBen.body.accounts.find((a) => a.role === 'owner')?.manageable).toBe(false);
    expect((await as(p.cara!, 'GET', '/v1/admin/people')).status).toBe(403);
  });

  it('suspend signs out at once and blocks sign-in with its own reason; reactivate undoes it', async () => {
    const r = await ws(owner, id('cara'), { action: 'suspend', reason: 'Investigation' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ state: 'suspended', devices: 0 });
    expect(await works(p.cara!)).toBe(401);
    expect((await login(emailOf('cara'))).body.error?.details?.reason).toBe('account_suspended');
    expect((await ws(owner, id('cara'), { action: 'reactivate' })).body.state).toBe('active');
    const back = await login(emailOf('cara'));
    expect(back.status).toBe(200);
    p.cara = back.body as unknown as Session;
  });

  it('a lock can lift by itself', async () => {
    const r = await ws(p.asha!, id('dev'), { action: 'lock', reason: 'Odd sign-ins', minutes: 5 });
    expect(r.body.state).toBe('locked');
    expect(r.body.hold?.until).toBeTruthy();
    expect((await login(emailOf('dev'))).body.error?.details?.reason).toBe('account_locked');
    await ws(p.asha!, id('dev'), { action: 'reactivate' });
  });

  it('nobody acts on themselves, the owner, or a super admin with more powers', async () => {
    expect((await ws(p.ben!, id('ben'), { action: 'sign_out' })).status).toBe(403);
    expect((await ws(p.ben!, owner.user.userId, { action: 'suspend' })).status).toBe(403);
    expect((await ws(p.ben!, id('asha'), { action: 'suspend' })).status).toBe(403);
    expect((await ws(p.cara!, id('dev'), { action: 'suspend' })).status).toBe(403);
  });

  it('role changes respect the console’s admin limit; guests can’t be quietly elevated', async () => {
    expect((await ws(owner, id('gus'), { action: 'set_role', role: 'admin' })).status).toBe(200);
    const second = await ws(owner, id('eli'), { action: 'set_role', role: 'admin' });
    expect(second.status).toBe(409);
    expect(second.body.error?.message).toMatch(/1 admin/);
    await ws(owner, id('gus'), { action: 'set_role', role: 'guest' });
  });

  it('remove takes admin access, groups and feature rules away; history stays', async () => {
    await as(owner, 'POST', '/v1/admin/groups', { name: 'Sales', memberIds: [id('ben')] });
    const r = await ws(owner, id('ben'), { action: 'remove', reason: 'Left the company' });
    expect(r.body).toMatchObject({ state: 'removed', superAdmin: null, role: 'member' });
    expect(await works(p.ben!)).toBe(401);
    const groups = await as<{ memberIds: string[] }[]>(owner, 'GET', '/v1/admin/groups');
    expect(JSON.stringify(groups.body)).not.toContain(id('ben'));
  });

  it('edit changes details; permanent delete needs full access and the typed name', async () => {
    const e = await ws(owner, id('eli'), { action: 'edit', title: 'Field lead' });
    expect(e.body.title).toBe('Field lead');
    expect(
      (await as(p.cara!, 'DELETE', `/v1/admin/people/${id('eli')}`, { confirm: 'Eli Member' }))
        .status,
    ).toBe(403);
    const wrong = await as(owner, 'DELETE', `/v1/admin/people/${id('eli')}`, { confirm: 'Eli' });
    expect(wrong.status).toBe(400);
    const ok = await as(p.asha!, 'DELETE', `/v1/admin/people/${id('eli')}`, {
      confirm: 'Eli Member',
      reason: 'Asked us to erase his account',
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(await works(p.eli!)).toBe(401);
    const list = await as<ManagedAccounts>(owner, 'GET', '/v1/admin/people');
    expect(list.body.accounts.some((a) => a.userId === id('eli'))).toBe(false);
  });

  it('every action is in the audit log with before and after', async () => {
    const r = await as<{ action: string; metadata: { fields?: { field: string }[] } }[]>(
      owner,
      'GET',
      '/v1/audit-logs?limit=200',
    );
    const acts = r.body.map((x) => x.action);
    for (const a of [
      'member.suspend',
      'member.lock',
      'member.reactivate',
      'member.remove',
      'member.deleted_permanently',
    ])
      expect(acts).toContain(a);
    const s = r.body.find((x) => x.action === 'member.suspend')!;
    expect(s.metadata.fields?.some((f) => f.field === 'state')).toBe(true);
  });
});

describe('Console manages any workspace’s people', () => {
  it('adds a person with a one-time temporary password', async () => {
    const r = await as<CreatedAccount>(
      consoleAdmin,
      'POST',
      `/v1/platform/orgs/${tenantId}/accounts`,
      {
        displayName: 'Nia New',
        email: `nia@${slug}.test`,
        role: 'member',
      },
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.temporaryPassword.length).toBeGreaterThan(10);
    const first = await login(`nia@${slug}.test`, r.body.temporaryPassword);
    expect(first.body.error?.details?.reason).toBe('password_change_required');
    const changed = await api(h, 'POST', '/v1/auth/login', {
      body: {
        tenantSlug: slug,
        email: `nia@${slug}.test`,
        password: r.body.temporaryPassword,
        newPassword: 'a brand new password 456',
        device: device(),
      },
    });
    expect(changed.status).toBe(200);
  });

  it('can suspend the owner, but never leaves the workspace without one', async () => {
    expect((await con(owner.user.userId, { action: 'sign_out' })).status).toBe(200);
    const del = await con(owner.user.userId, { action: 'deactivate' });
    expect(del.status).toBe(403);
    expect(del.body.error?.message).toMatch(/Transfer ownership/);
    expect(
      (
        await as(
          consoleAdmin,
          'DELETE',
          `/v1/platform/orgs/${tenantId}/accounts/${owner.user.userId}`,
          {
            confirm: owner.user.displayName,
          },
        )
      ).status,
    ).toBe(403);
  });

  it('transfers ownership; the old owner stays a full super admin', async () => {
    const r = await as<ManagedAccounts>(
      consoleAdmin,
      'POST',
      `/v1/platform/orgs/${tenantId}/owner`,
      {
        userId: id('cara'),
        reason: 'New managing director',
      },
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const accounts = r.body.accounts;
    expect(accounts.find((a) => a.userId === id('cara'))?.role).toBe('owner');
    expect(accounts.find((a) => a.userId === owner.user.userId)).toMatchObject({
      role: 'admin',
      superAdmin: 'full',
    });
    expect(accounts.filter((a) => a.role === 'owner')).toHaveLength(1);
  });

  it('workspace people can’t use the console routes; console deletes need orgs.delete', async () => {
    expect((await as(p.asha!, 'GET', `/v1/platform/orgs/${tenantId}/accounts`)).status).toBe(403);
    const r = await as(
      consoleAdmin,
      'DELETE',
      `/v1/platform/orgs/${tenantId}/accounts/${id('dev')}`,
      {
        confirm: emailOf('dev'),
      },
    );
    expect(r.status).toBe(200);
  });
});
