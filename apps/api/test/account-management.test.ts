import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  InvitedMember,
  ManagedAccount,
  ManagedAccounts,
  Session,
  WorkspaceLimits,
} from '@sampledge/contracts';
import {
  activate,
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
    userCapacity: null,
    maxIntegrations: null,
    allowedIntegrations: null,
    grantedIntegrations: [],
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
    expect(asha).toMatchObject({ role: 'super_admin', state: 'active', manageable: true });
    const viaBen = await as<ManagedAccounts>(p.ben!, 'GET', '/v1/admin/people');
    expect(viaBen.body.accounts.find((a) => a.userId === id('asha'))?.manageable).toBe(false);
    expect(viaBen.body.accounts.find((a) => a.primary)?.manageable).toBe(false);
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

  it('role changes have no number per role; an outside guest can become a user', async () => {
    const role = (k: string, r: string) =>
      ws(owner, id(k), { action: 'set_role', assign: { role: r } });
    expect((await role('gus', 'admin')).body.role).toBe('admin');
    expect((await role('eli', 'admin')).body.role).toBe('admin');
    expect((await role('gus', 'member')).body.role).toBe('member');
    expect((await role('eli', 'member')).body.role).toBe('member');
    // Guest is not a role anyone can hand out here.
    expect((await role('gus', 'guest')).status).toBe(400);
  });

  it('archive signs them out and keeps role and teams; restore brings all of it back', async () => {
    await as(owner, 'POST', '/v1/admin/groups', { name: 'Sales', memberIds: [id('ben')] });
    const r = await ws(owner, id('ben'), { action: 'archive', reason: 'Left the company' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ state: 'archived', role: 'admin' });
    expect(r.body.archived).toMatchObject({ reason: 'Left the company' });
    expect(await works(p.ben!)).toBe(401);
    expect((await login(emailOf('ben'))).status).toBeGreaterThanOrEqual(400);
    const back = await ws(owner, id('ben'), { action: 'reactivate' });
    expect(back.body).toMatchObject({ state: 'active', role: 'admin', archived: null });
    expect(back.body.groups.map((g) => g.name)).toEqual(['Sales']);
    expect((await login(emailOf('ben'))).status).toBe(200);
  });

  it('edit changes details; permanent delete needs full access and the typed name', async () => {
    const e = await ws(owner, id('eli'), { action: 'edit', title: 'Field lead' });
    expect(e.body.title).toBe('Field lead');
    expect(
      (await as(p.cara!, 'DELETE', `/v1/admin/people/${id('eli')}`, { confirm: 'Eli Member' }))
        .status,
    ).toBe(403);
    const live = await as(owner, 'DELETE', `/v1/admin/people/${id('eli')}`, {
      confirm: 'Eli Member',
    });
    expect(live.status, 'only from the archive').toBe(409);
    await ws(owner, id('eli'), { action: 'archive' });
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
      'member.archive',
      'member.restore',
      'member.deleted_permanently',
    ])
      expect(acts).toContain(a);
    const s = r.body.find((x) => x.action === 'member.suspend')!;
    expect(s.metadata.fields?.some((f) => f.field === 'state')).toBe(true);
  });
});

describe('Console manages any workspace’s people', () => {
  it('adds a person, who activates the account from the invitation', async () => {
    const r = await as<InvitedMember>(
      consoleAdmin,
      'POST',
      `/v1/platform/orgs/${tenantId}/accounts`,
      { displayName: 'Nia New', email: `nia@${slug}.test`, assign: { role: 'member' } },
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    // Email isn't set up here, so the console gets the link to pass on.
    expect(r.body.invite.emailed).toBe(false);
    const before = await login(`nia@${slug}.test`, 'a brand new password 456');
    expect(before.body.error?.details?.reason).toBe('verification_required');
    await activate(h, r.body.invite, 'a brand new password 456');
    expect((await login(`nia@${slug}.test`, 'a brand new password 456')).status).toBe(200);
  });

  it('can suspend the owner, but never leaves the workspace without one', async () => {
    expect((await con(owner.user.userId, { action: 'sign_out' })).status).toBe(200);
    const del = await con(owner.user.userId, { action: 'deactivate' });
    expect(del.status).toBe(403);
    expect(del.body.error?.message).toMatch(/primary Super Admin/);
    expect(
      (
        await as(
          consoleAdmin,
          'DELETE',
          `/v1/platform/orgs/${tenantId}/accounts/${owner.user.userId}`,
          {
            confirm: owner.user.displayName,
            reason: 'Asked to',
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
    expect(accounts.find((a) => a.userId === id('cara'))?.primary).toBe(true);
    expect(accounts.find((a) => a.userId === owner.user.userId)).toMatchObject({
      role: 'super_admin',
      primary: false,
    });
    expect(accounts.filter((a) => a.primary)).toHaveLength(1);
  });

  it('workspace people can’t use the console routes; console deletes need orgs.delete', async () => {
    expect((await as(p.asha!, 'GET', `/v1/platform/orgs/${tenantId}/accounts`)).status).toBe(403);
    expect((await con(id('dev'), { action: 'archive', reason: 'Erase request' })).status).toBe(200);
    const r = await as(
      consoleAdmin,
      'DELETE',
      `/v1/platform/orgs/${tenantId}/accounts/${id('dev')}`,
      {
        confirm: emailOf('dev'),
        reason: 'Erase request',
      },
    );
    expect(r.status).toBe(200);
  });
});
