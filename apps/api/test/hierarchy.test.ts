import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  uuidv7,
  type InvitedMember,
  type ManagedAccount,
  type ManagedAccounts,
  type MemberGroup,
  type OrgRole,
  type PersonActivity,
  type Session,
  type TenantPermission,
  type WorkspaceAccess,
} from '@sampledge/contracts';
import {
  rollbackHierarchy,
  universalHierarchyMigration,
} from '../src/database/migrations/151-universal-hierarchy.js';
import { archivedOrgIds } from '../src/platform/archived-orgs.js';
import {
  activate,
  api,
  connect,
  device,
  grantPlatformRole,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * One hierarchy for every organization (docs/hierarchy.md), with every role in two client
 * organizations: Console admin, Super admin (primary and not), Admin (all people, or their own
 * teams) and Member.
 */
let h: Harness;
let consoleAdmin: Session;
const PW = 'temporary password 123';
type Org = { owner: Session; slug: string; id: string; p: Record<string, Session> };
let acme: Org;
let beta: Org;

type Res<T> = { status: number; body: T & { error?: { message: string; details?: unknown } } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body }) as Promise<Res<T>>;
const add = (by: Session, org: Org, name: string, role: OrgRole, extra: object = {}) =>
  as<InvitedMember>(by, 'POST', '/v1/users', {
    email: `${name.toLowerCase()}@${org.slug}.test`,
    displayName: name,
    role,
    ...extra,
  });
const signIn = (org: Org, name: string) =>
  api<Session>(h, 'POST', '/v1/auth/login', {
    body: {
      tenantSlug: org.slug,
      email: `${name.toLowerCase()}@${org.slug}.test`,
      password: PW,
      device: device(),
    },
  });
const join = async (by: Session, org: Org, name: string, role: OrgRole, extra: object = {}) => {
  const r = await add(by, org, name, role, extra);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  await activate(h, r.body.invite, PW);
  org.p[name.toLowerCase()] = (await signIn(org, name)).body;
  return r.body.userId;
};
const act = (by: Session, userId: string, body: object) =>
  as<ManagedAccount>(by, 'POST', `/v1/admin/people/${userId}/actions`, body);
const role = (by: Session, userId: string, assign: object) =>
  act(by, userId, { action: 'set_role', assign });
const people = async (by: Session) =>
  (await as<ManagedAccounts>(by, 'GET', '/v1/admin/people')).body;
const access = async (s: Session) =>
  (await as<WorkspaceAccess>(s, 'GET', '/v1/workspace/access')).body;
const id = (org: Org, k: string) => org.p[k]!.user.userId;
const capacity = (org: Org, userCapacity: number | null) =>
  as(consoleAdmin, 'PUT', `/v1/platform/orgs/${org.id}/limits`, {
    userCapacity,
    maxIntegrations: null,
    allowedIntegrations: null,
    grantedIntegrations: [],
    maxBusinessSeats: null,
  });

beforeAll(async () => {
  h = await startHarness();
  consoleAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, consoleAdmin, 'owner');
  const make = async (name: string): Promise<Org> => {
    const r = await registerTenant(h, name);
    return { owner: r.session, slug: r.slug, id: r.session.tenant.tenantId, p: {} };
  };
  acme = await make('Acme Research');
  beta = await make('Beta Panels');
  for (const org of [acme, beta]) {
    await join(org.owner, org, 'Sue', 'super_admin');
    await join(org.owner, org, 'Adam', 'admin', {
      permissions: ['members.invite', 'members.manage'],
    });
    await join(org.owner, org, 'Mia', 'member');
    await join(org.owner, org, 'Max', 'member');
  }
}, 120_000);

afterAll(async () => {
  await h?.close();
});

describe('the four roles', () => {
  it('each sign-in knows its role, in both organizations', async () => {
    for (const org of [acme, beta]) {
      expect(await access(org.owner)).toMatchObject({ orgRole: 'super_admin', isPrimary: true });
      expect(await access(org.p.sue!)).toMatchObject({ orgRole: 'super_admin', isPrimary: false });
      expect((await access(org.p.adam!)).orgRole).toBe('admin');
      expect((await access(org.p.mia!)).orgRole).toBe('member');
    }
  });

  it('a super admin promotes and demotes freely, and it applies on the next request', async () => {
    const mia = id(acme, 'mia');
    const socket = await connect(h, acme.p.mia!.accessToken);
    const live = nextEvent(socket, 'tenant:updated', (e) => e.area === 'access');
    expect((await role(acme.p.sue!, mia, { role: 'super_admin' })).body.role).toBe('super_admin');
    await live;
    socket.disconnect();
    expect((await as(acme.p.mia!, 'GET', '/v1/admin/people')).status).toBe(200);
    expect((await role(acme.owner, mia, { role: 'member' })).body.role).toBe('member');
    expect((await as(acme.p.mia!, 'GET', '/v1/admin/people')).status).toBe(403);
  });

  it('an admin manages people but gives no admin role unless a super admin allows it', async () => {
    const adam = acme.p.adam!;
    expect((await role(adam, id(acme, 'mia'), { role: 'admin' })).status).toBe(403);
    expect((await role(adam, id(acme, 'mia'), { role: 'super_admin' })).status).toBe(403);
    expect((await add(adam, acme, 'Sneaky', 'super_admin')).status).toBe(403);
    expect((await add(adam, acme, 'Sneaky', 'admin')).status).toBe(403);
    expect(
      (await as(adam, 'PATCH', `/v1/users/${id(acme, 'mia')}`, { role: 'admin' })).status,
    ).toBe(403);
    expect((await act(adam, id(acme, 'mia'), { action: 'deactivate' })).status).toBe(200);
    expect((await act(adam, id(acme, 'mia'), { action: 'reactivate' })).status).toBe(200);
    acme.p.mia = (await signIn(acme, 'Mia')).body;
    // Allowed to: only with powers they hold themselves.
    await role(acme.owner, id(acme, 'adam'), {
      role: 'admin',
      permissions: ['members.invite', 'members.manage', 'admins.delegate'],
    });
    expect(
      (await role(adam, id(acme, 'mia'), { role: 'admin', permissions: ['audit.read'] })).status,
    ).toBe(403);
    expect(
      (await role(adam, id(acme, 'mia'), { role: 'admin', permissions: ['members.invite'] }))
        .status,
    ).toBe(200);
    expect((await role(adam, id(acme, 'mia'), { role: 'super_admin' })).status).toBe(403);
    expect((await role(adam, id(acme, 'sue'), { role: 'member' })).status).toBe(403);
    await role(acme.owner, id(acme, 'mia'), { role: 'member' });
    await role(acme.owner, id(acme, 'adam'), {
      role: 'admin',
      permissions: ['members.invite', 'members.manage'],
    });
  });

  it('nobody takes over someone with more powers through a password or 2-step reset', async () => {
    const adam = acme.p.adam!;
    for (const target of [acme.owner.user.userId, id(acme, 'sue')]) {
      const pw = await as(adam, 'POST', `/v1/users/${target}/password`, {
        temporaryPassword: 'taken over 12345',
      });
      expect(pw.status).toBe(403);
      expect((await as(adam, 'POST', `/v1/users/${target}/mfa/reset`)).status).toBe(403);
    }
    expect((await as(acme.p.mia!, 'POST', `/v1/users/${id(acme, 'max')}/mfa/reset`)).status).toBe(
      403,
    );
  });

  it('the primary super admin can’t be demoted, deactivated, archived or deleted', async () => {
    const primary = acme.owner.user.userId;
    const sue = acme.p.sue!;
    expect((await role(sue, primary, { role: 'member' })).status).toBeGreaterThanOrEqual(400);
    for (const action of ['deactivate', 'archive', 'suspend'])
      expect((await act(sue, primary, { action })).status).toBe(403);
    expect(
      (await as(sue, 'DELETE', `/v1/admin/people/${primary}`, { confirm: 'Priya Owner' })).status,
    ).toBe(403);
    expect((await access(acme.owner)).isPrimary).toBe(true);
  });
});

describe('an admin of chosen teams', () => {
  let north: MemberGroup;
  let south: MemberGroup;
  let tess: Session;

  it('sees and manages only the people in their teams', async () => {
    const team = async (name: string, memberIds: string[]) =>
      (await as<MemberGroup>(acme.owner, 'POST', '/v1/admin/groups', { name, memberIds })).body;
    north = await team('North', [id(acme, 'mia')]);
    south = await team('South', [id(acme, 'max')]);
    await join(acme.owner, acme, 'Tess', 'admin', {
      permissions: ['members.invite', 'members.manage'],
      groupIds: [north.id],
    });
    tess = acme.p.tess!;
    const me = await access(tess);
    expect(me.teams?.groups.map((g) => g.name)).toEqual(['North']);
    expect(me.permissions).not.toContain('members.manage');
    const list = await people(tess);
    expect(list.accounts.map((a) => a.displayName)).toEqual(['Mia']);
    expect((await act(tess, id(acme, 'mia'), { action: 'sign_out' })).status).toBe(200);
    acme.p.mia = (await signIn(acme, 'Mia')).body;
    expect((await act(tess, id(acme, 'max'), { action: 'sign_out' })).status).toBe(403);
    expect((await as(tess, 'POST', `/v1/users/${id(acme, 'max')}/mfa/reset`)).status).toBe(403);
    expect((await as(tess, 'GET', `/v1/admin/people/${id(acme, 'max')}/activity`)).status).toBe(
      403,
    );
  });

  it('can’t widen their own reach by editing teams', async () => {
    const grab = await as(tess, 'PATCH', `/v1/admin/groups/${north.id}`, {
      name: 'North',
      memberIds: [id(acme, 'mia'), id(acme, 'max')],
    });
    expect(grab.status).toBe(403);
    expect(
      (await as(tess, 'POST', '/v1/admin/groups', { name: 'Mine', memberIds: [id(acme, 'max')] }))
        .status,
    ).toBe(403);
  });

  it('adds new people straight into their team', async () => {
    const nia = await join(tess, acme, 'Nia', 'member');
    const list = await people(tess);
    expect(list.accounts.map((a) => a.userId)).toContain(nia);
    expect((await add(tess, acme, 'Boss', 'admin')).status).toBe(403);
  });

  it('manages nobody once the team is deleted', async () => {
    expect((await as(acme.owner, 'DELETE', `/v1/admin/groups/${north.id}`)).status).toBeLessThan(
      300,
    );
    expect((await act(tess, id(acme, 'mia'), { action: 'sign_out' })).status).toBe(403);
    void south;
  });
});

describe('one total number of users', () => {
  it('any mix of roles, invited people count, inactive and archived don’t', async () => {
    const now = (await people(beta.owner)).capacity;
    expect(now).toMatchObject({ used: 5, invited: 0, max: null });
    expect((await capacity(beta, 7)).status).toBe(200);
    expect((await add(beta.owner, beta, 'Ivy', 'super_admin')).status).toBe(201);
    expect((await people(beta.owner)).capacity).toMatchObject({
      max: 7,
      used: 6,
      invited: 1,
      available: 1,
      source: 'organization',
    });
    expect((await add(beta.owner, beta, 'Jon', 'admin')).status).toBe(201);
    const full = await add(beta.owner, beta, 'Kim', 'member');
    expect(full.status).toBe(409);
    expect(full.body.error?.details).toMatchObject({ limit: 'userCapacity', max: 7, used: 7 });
    // Changing a role never needs a place.
    expect((await role(beta.owner, id(beta, 'mia'), { role: 'admin' })).status).toBe(200);
    await role(beta.owner, id(beta, 'mia'), { role: 'member' });

    await act(beta.owner, id(beta, 'max'), { action: 'archive' });
    expect((await people(beta.owner)).capacity).toMatchObject({ used: 6, archived: 1 });
    expect((await add(beta.owner, beta, 'Kim', 'member')).status).toBe(201);
    expect((await act(beta.owner, id(beta, 'max'), { action: 'reactivate' })).status).toBe(409);
  });

  it('people added at the same moment never go over it', async () => {
    await capacity(beta, 9);
    const r = await Promise.all(
      ['Una', 'Vic', 'Wes', 'Xan', 'Yve'].map((n) => add(beta.owner, beta, n, 'member')),
    );
    expect(r.filter((x) => x.status === 201)).toHaveLength(2);
    expect(r.filter((x) => x.status === 409)).toHaveLength(3);
    expect((await people(beta.owner)).capacity.used).toBe(9);
    // A lower number removes nobody; it only stops new people.
    await capacity(beta, 3);
    expect((await people(beta.owner)).capacity).toMatchObject({ used: 9, available: 0 });
    await capacity(beta, null);
  });
});

describe('organizations never touch each other', () => {
  it('no admin of one organization reaches a person or team of another', async () => {
    const other = id(beta, 'mia');
    for (const s of [acme.owner, acme.p.sue!, acme.p.adam!]) {
      expect((await act(s, other, { action: 'suspend' })).status).toBe(404);
      expect((await role(s, other, { role: 'super_admin' })).status).toBeGreaterThanOrEqual(403);
      expect((await as(s, 'POST', `/v1/users/${other}/mfa/reset`)).status).toBe(404);
      expect((await as(s, 'GET', `/v1/admin/people/${other}/activity`)).status).toBe(404);
      expect((await as(s, 'GET', `/v1/platform/orgs/${beta.id}/accounts`)).status).toBe(403);
      expect((await as(s, 'POST', `/v1/platform/orgs/${beta.id}/archive`)).status).toBe(403);
    }
    const team = await as<MemberGroup>(beta.owner, 'POST', '/v1/admin/groups', {
      name: 'Beta team',
      memberIds: [other],
    });
    const cross = await role(acme.owner, id(acme, 'max'), {
      role: 'admin',
      permissions: ['members.manage'],
      groupIds: [team.body.id],
    });
    expect(cross.status).toBe(400);
    const names = (await people(acme.owner)).accounts.map((a) => a.userId);
    expect(names).not.toContain(other);
  });
});

describe('activity history', () => {
  it('shows what was done to a person, by whom', async () => {
    const r = await as<PersonActivity>(
      acme.owner,
      'GET',
      `/v1/admin/people/${id(acme, 'mia')}/activity`,
    );
    expect(r.status).toBe(200);
    const actions = r.body.items.map((i) => i.action);
    expect(actions).toContain('admin.promoted');
    expect(actions).toContain('admin.demoted');
    expect(
      (await as(acme.p.mia!, 'GET', `/v1/admin/people/${id(acme, 'max')}/activity`)).status,
    ).toBe(403);
  });
});

describe('an archived client', () => {
  it('nobody signs in, other clients carry on, nothing is lost, restore reopens it', async () => {
    const mongo = await MongoClient.connect(h.mongoUrl);
    try {
      const db = mongo.db(h.dbName);
      const count = async () => ({
        users: await db.collection('users').countDocuments({ tenantId: beta.id }),
        memberships: await db.collection('memberships').countDocuments({ tenantId: beta.id }),
        messages: await db.collection('messages').countDocuments({ tenantId: beta.id }),
        teams: await db.collection('member_groups').countDocuments({ tenantId: beta.id }),
      });
      const before = await count();
      const r = await as(consoleAdmin, 'POST', `/v1/platform/orgs/${beta.id}/archive`, {
        reason: 'Contract ended',
        clientActionId: uuidv7(),
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      for (const s of [beta.owner, beta.p.sue!, beta.p.adam!, beta.p.mia!])
        expect((await as(s, 'GET', '/v1/me')).status).toBe(401);
      expect((await signIn(beta, 'Mia')).status).toBeGreaterThanOrEqual(400);
      expect((await as(acme.owner, 'GET', '/v1/me')).status).toBe(200);
      // Clean-up jobs leave its records alone.
      expect([...(await archivedOrgIds(db))]).toEqual([beta.id]);
      expect(await count()).toEqual(before);
      expect(
        (
          await as(consoleAdmin, 'POST', `/v1/platform/orgs/${beta.id}/restore`, {
            clientActionId: uuidv7(),
          })
        ).status,
      ).toBe(200);
      expect((await signIn(beta, 'Mia')).status).toBe(200);
      const { capacity: c } = (
        await as<ManagedAccounts>(consoleAdmin, 'GET', `/v1/platform/orgs/${beta.id}/accounts`)
      ).body;
      expect(c.used).toBe(9);
      expect(await count()).toEqual(before);
    } finally {
      await mongo.close();
    }
  });
});

describe('migration 151 and going back', () => {
  let mongo: MongoClient;
  let db: Db;
  const col = (n: string) => db.collection<Record<string, unknown> & { _id: string }>(n);
  const powers: TenantPermission[] = ['members.manage'];
  const limits = {
    maxSuperAdmins: 2,
    maxAdmins: 1,
    maxMembers: 10,
    allowDelegation: false,
    allowFullDelegation: false,
    maxIntegrations: 4,
  };

  beforeAll(async () => {
    mongo = await MongoClient.connect(h.mongoUrl);
    db = mongo.db(`${h.dbName}_mig`);
    await col('tenants').insertMany([
      { _id: 'small', status: 'active', limits: { ...limits, maxMembers: 10 } },
      { _id: 'plan-wins', status: 'active', limits: { ...limits, maxMembers: 50 } },
      { _id: 'plain', status: 'active' },
      {
        _id: 'leaving',
        status: 'suspended',
        deletion: {
          requestedAt: new Date('2026-12-01'),
          requestedBy: 'Ops',
          scheduledFor: new Date('2026-12-25'),
          previousStatus: 'active',
        },
        suspension: { at: new Date('2026-12-01'), reason: 'Scheduled for deletion' },
      },
    ]);
    await col('billing_plans').insertOne({ _id: 'p25', limits: { seats: 25 } });
    await col('billing_subscriptions').insertMany(
      ['small', 'plan-wins'].map((t) => ({
        _id: `s-${t}`,
        tenantId: t,
        planId: 'p25',
        status: 'active',
      })),
    );
    await col('platform_settings').insertOne({ _id: 'permissions', policy: { member: ['x'] } });
    await col('memberships').insertMany([
      { _id: 'm1', tenantId: 'small', userId: 'u1', role: 'owner' },
      {
        _id: 'm2',
        tenantId: 'small',
        userId: 'u2',
        role: 'admin',
        adminAccess: { level: 'custom', permissions: powers },
      },
      {
        _id: 'm3',
        tenantId: 'small',
        userId: 'u3',
        role: 'member',
        adminAccess: { level: 'full', permissions: [] },
      },
    ]);
  });
  afterAll(async () => {
    await db.dropDatabase();
    await mongo.close();
  });

  it('moves everything over without losing an account, and running twice changes nothing', async () => {
    const original = {
      tenants: await col('tenants').find().toArray(),
      memberships: await col('memberships').find().toArray(),
    };
    await universalHierarchyMigration.up(db);
    const get = (t: string) => col('tenants').findOne({ _id: t });
    expect((await get('small'))!.limits).toEqual({ maxIntegrations: 4, userCapacity: 10 });
    // The plan already allowed fewer, so the plan keeps deciding.
    expect((await get('plan-wins'))!.limits).toEqual({ maxIntegrations: 4 });
    expect((await get('plain'))!.permissions).toEqual({ member: ['x'] });
    expect(await get('leaving')).toMatchObject({
      status: 'suspended',
      deletion: null,
      archive: { byName: 'Ops', previousStatus: 'active' },
    });
    expect((await col('memberships').findOne({ _id: 'm2' }))!.adminAccess).toMatchObject({
      permissions: powers,
    });
    // Forgotten powers on a member don't come back with a later promotion.
    expect((await col('memberships').findOne({ _id: 'm3' }))!.adminAccess).toBeNull();
    const once = await col('tenants').find().toArray();
    await universalHierarchyMigration.up(db);
    expect(await col('tenants').find().toArray()).toEqual(once);

    // Since then: one client archived, one admin limited to a team.
    await col('tenants').updateOne(
      { _id: 'plain' },
      { $set: { archive: { at: new Date(), byName: 'Ops' }, status: 'suspended' } },
    );
    await col('memberships').updateOne({ _id: 'm2' }, { $set: { 'adminAccess.groupIds': ['g1'] } });
    await rollbackHierarchy(db);
    expect((await get('small'))!.limits).toEqual(limits);
    expect((await get('plan-wins'))!.limits).toEqual({ ...limits, maxMembers: 50 });
    expect(await get('leaving')).toMatchObject({ archive: null, status: 'suspended' });
    const due = ((await get('leaving'))!.deletion as { scheduledFor: Date }).scheduledFor;
    expect(due.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    expect(await get('plain')).toMatchObject({ status: 'suspended' });
    expect((await col('memberships').findOne({ _id: 'm2' }))!.adminAccess).toBeNull();
    expect((await col('memberships').findOne({ _id: 'm3' }))!.adminAccess).toEqual(
      original.memberships.find((m) => m._id === 'm3')!.adminAccess,
    );
    expect(await col('platform_settings').findOne({ _id: 'permissions' })).toMatchObject({
      policy: { member: ['x'] },
    });
    expect(await col('tenants').countDocuments()).toBe(original.tenants.length);
    expect(await col('memberships').countDocuments()).toBe(original.memberships.length);
  });
});
