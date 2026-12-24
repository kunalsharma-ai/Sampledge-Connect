import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  AuditVerification,
  ControlOverview,
  FeatureControlView,
  InvitedMember,
  LockdownResult,
  ManagedAccount,
  ManagedAccounts,
  OrgRules,
  OrgSecurity,
  OrgStructure,
  PlatformAuditPage,
  PlatformOrg,
  PlatformOrgDetail,
  PreviewSession,
  PreviewStarted,
  Session,
  Subscription,
} from '@sampledge/contracts';
import {
  activate,
  api,
  connect,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Full console control (docs/console-control.md), with two client organizations and every role in
 * them, so each action is shown to do its work in one and to leave the other alone.
 */
let h: Harness;
let boss: Session;
let billingOnly: Session;
interface Org {
  id: string;
  slug: string;
  owner: Session;
  superAdmin: Session;
  admin: Session;
  member: Session;
}
let a: Org;
let b: Org;

type Res<T> = {
  status: number;
  body: T & { error?: { code: string; message: string; details?: { reason?: string } } };
};
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body }) as Promise<Res<T>>;
const con = async <T>(method: string, path: string, body?: unknown, status = 200) => {
  const r = await as<T>(boss, method, `/v1/platform${path}`, body);
  expect(r.status, `${method} ${path}: ${JSON.stringify(r.body).slice(0, 600)}`).toBe(status);
  return r.body;
};
const org = <T>(o: Org, method: string, path: string, body?: unknown, status = 200) =>
  con<T>(method, `/orgs/${o.id}${path}`, body, status);
const act = (o: Org, s: Session, body: unknown, status = 200) =>
  org<ManagedAccount>(o, 'POST', `/accounts/${s.user.userId}/actions`, body, status);
const works = async (s: Session) => (await as(s, 'GET', '/v1/workspace/access')).status;
const step = () => ({ clientActionId: crypto.randomUUID() });
const sid = (s: Session): string =>
  JSON.parse(Buffer.from(s.accessToken.split('.')[1]!, 'base64url').toString()).sid;
const PW = 'temporary password 123';
const login = async (o: Org, email: string, password = PW, platform = 'web') => {
  const d = { ...device(), platform };
  return (await api(h, 'POST', '/v1/auth/login', {
    body: { tenantSlug: o.slug, email, password, device: d },
  })) as Res<Session>;
};
const again = async (o: Org, s: Session, platform?: string) => {
  const r = await login(o, s.user.email, PW, platform);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const lastAudit = async (action: string) => {
  const p = await con<PlatformAuditPage>('GET', '/audit?limit=100');
  const e = p.items.find((x) => x.action === action);
  expect(e, action).toBeTruthy();
  expect(e!.actor?.email).toBe(boss.user.email);
  return e!;
};
const orgAudit = async (o: Org, action: string) =>
  db((d) => d.collection('audit_logs').findOne({ tenantId: o.id, action }, { sort: { at: -1 } }));

/** A look at (or a change to) the stored data, past the API. */
async function db<T>(fn: (d: Db) => Promise<T>): Promise<T> {
  const c = await MongoClient.connect(h.mongoUrl);
  try {
    return await fn(c.db(h.dbName));
  } finally {
    await c.close();
  }
}

async function makeOrg(name: string): Promise<Org> {
  const r = await registerTenant(h, name);
  const superAdmin = await inviteAndLogin(h, r.session, r.slug, 'Sara Super');
  const admin = await inviteAndLogin(h, r.session, r.slug, 'Adam Admin');
  const member = await inviteAndLogin(h, r.session, r.slug, 'Mia Member');
  const o = {
    id: r.session.tenant.tenantId,
    slug: r.slug,
    owner: r.session,
    superAdmin,
    admin,
    member,
  };
  const role = (s: Session, assign: unknown) =>
    as(r.session, 'POST', `/v1/admin/people/${s.user.userId}/actions`, {
      action: 'set_role',
      assign,
    });
  expect((await role(superAdmin, { role: 'super_admin' })).status).toBe(200);
  expect(
    (await role(admin, { role: 'admin', permissions: ['members.invite', 'members.manage'] }))
      .status,
  ).toBe(200);
  return o;
}

beforeAll(async () => {
  h = await startHarness();
  boss = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, boss, 'owner');
  billingOnly = (await registerTenant(h, 'SampConnect Billing')).session;
  await grantPlatformRole(h, billingOnly, 'billing');
  a = await makeOrg('Alpha Research');
  b = await makeOrg('Beta Foods');
}, 120_000);
afterAll(() => h.close());

describe('only Console Admins', () => {
  it('refuses every client role, and console roles without the right', async () => {
    const calls: [string, string, unknown?][] = [
      ['POST', `/orgs/${b.id}/terminate`, { reason: 'test', confirmSlug: b.slug }],
      ['POST', `/orgs/${b.id}/lockdown`, { reason: 'test' }],
      ['PATCH', `/orgs/${b.id}/client`, { industry: 'x' }],
      ['POST', `/orgs/${b.id}/reset-settings`, { areas: ['branding'], reason: 'test' }],
      ['GET', `/orgs/${b.id}/rules`],
      ['PUT', `/orgs/${b.id}/rules`, { denied: [] }],
      ['GET', `/orgs/${b.id}/security`],
      ['POST', `/orgs/${b.id}/sessions/end-all`, {}],
      ['GET', `/orgs/${b.id}/structure`],
      ['POST', `/orgs/${b.id}/subscription`, { action: 'resume' }],
      ['POST', `/orgs/${b.id}/preview`, { userId: b.member.user.userId, reason: 'test' }],
      [
        'POST',
        `/orgs/${b.id}/accounts`,
        { displayName: 'X', email: 'x@x.test', assign: { role: 'member' } },
      ],
      ['POST', '/feature-control/emergency', { keys: ['games.hub'], off: true, reason: 'test' }],
      ['GET', '/control-overview'],
      ['GET', '/audit/export'],
      ['GET', '/audit/verify'],
      ['GET', '/exports/users'],
      ['GET', '/exports/organizations'],
      ['PUT', '/password-policy', { minLength: 12, mixedCase: true, number: true, symbol: true }],
    ];
    for (const s of [b.owner, b.superAdmin, b.admin, b.member])
      for (const [m, path, body] of calls)
        expect((await as(s, m, `/v1/platform${path}`, body)).status, `${m} ${path}`).toBe(403);
    // A console account that only does billing.
    for (const path of ['lockdown', 'preview', 'reset-settings'])
      expect(
        (await as(billingOnly, 'POST', `/v1/platform/orgs/${b.id}/${path}`, { reason: 'test' }))
          .status,
      ).toBe(403);
    expect(await works(b.owner)).toBe(200);
  });

  it('never lets the account tools reach the console’s own accounts', async () => {
    const r = await as(
      boss,
      'POST',
      `/v1/platform/orgs/${boss.tenant.tenantId}/accounts/${boss.user.userId}/actions`,
      { action: 'sign_out' },
    );
    expect(r.status).toBe(404);
  });
});

describe('organization lifecycle', () => {
  it('suspends and reactivates one organization only', async () => {
    const r = await org<PlatformOrg>(a, 'POST', '/suspend', {
      ...step(),
      reason: 'Unpaid invoice',
    });
    expect(r.state).toBe('suspended');
    expect(await works(a.owner)).toBe(401);
    expect((await login(a, a.member.user.email)).status).not.toBe(200);
    expect(await works(b.owner)).toBe(200);
    expect((await org<PlatformOrg>(a, 'POST', '/reactivate')).state).toBe('active');
    // Suspended people were not signed out for good: the same session works again.
    expect(await works(a.owner)).toBe(200);
  });

  it('locks down in one action: sessions, live updates and links end at once', async () => {
    const socket = await connect(h, a.member.accessToken);
    const gone = new Promise((ok) => socket.once('disconnect', ok));
    const r = await org<LockdownResult>(a, 'POST', '/lockdown', {
      reason: 'Stolen laptop',
      requireNewPasswords: true,
    });
    expect(r.org.state).toBe('locked');
    expect(r.sessionsEnded).toBeGreaterThanOrEqual(4);
    await gone;
    for (const s of [a.owner, a.superAdmin, a.admin, a.member]) expect(await works(s)).toBe(401);
    expect(await works(b.member)).toBe(200);
    // Nobody inside, a partner included, can lift it; suspending on top makes no sense.
    expect((await as(a.owner, 'POST', `/v1/platform/orgs/${a.id}/reactivate`)).status).toBe(401);
    await org(a, 'POST', '/suspend', { ...step(), reason: 'again' }, 409);
    const page = await con<{ items: PlatformOrg[] }>('GET', '/orgs?status=locked');
    expect(page.items.map((o) => o.tenantId)).toEqual([a.id]);
    const e = await lastAudit('platform.org_locked_down');
    expect(e.reason).toBe('Stolen laptop');
    expect(e.changes).toEqual([{ label: 'Value', before: 'Active', after: 'Locked down' }]);
    expect(await orgAudit(a, 'tenant.locked_down')).toBeTruthy();

    expect((await org<PlatformOrg>(a, 'POST', '/reactivate')).state).toBe('active');
    // Old sessions stay ended, and a new password has to be chosen.
    expect(await works(a.owner)).toBe(401);
    const old = await login(a, a.owner.user.email, 'correct horse battery staple');
    expect(old.status).toBe(403);
    await db((d) =>
      d.collection('users').updateMany({ tenantId: a.id }, { $set: { mustChangePassword: false } }),
    );
    a.superAdmin = await again(a, a.superAdmin);
    a.admin = await again(a, a.admin);
    a.member = await again(a, a.member);
    const o = await login(a, a.owner.user.email, 'correct horse battery staple');
    expect(o.status, JSON.stringify(o.body)).toBe(200);
    a.owner = o.body;
  });

  it('terminates with the subscription, keeps every record and can reinstate', async () => {
    const plan = await con<{ planId: string }>(
      'POST',
      '/billing/plans',
      {
        name: 'Team',
        description: '',
        currency: 'inr',
        monthlyPerSeat: 1000,
        yearlyPerSeat: null,
        limits: { seats: null, storageGb: null, recordingHours: null },
        features: [],
        trialDays: 0,
        public: true,
        active: true,
        sortOrder: 1,
      },
      201,
    );
    await org(b, 'PUT', '/plan', {
      planId: plan.planId,
      status: 'active',
      interval: 'month',
      seats: 10,
    });
    const users = () => db((d) => d.collection('users').countDocuments({ tenantId: b.id }));
    const before = await users();
    await org(b, 'POST', '/terminate', { reason: 'Contract ended', confirmSlug: 'wrong' }, 400);
    const t = await org<PlatformOrg>(b, 'POST', '/terminate', {
      reason: 'Contract ended',
      confirmSlug: b.slug,
    });
    expect(t.state).toBe('terminated');
    expect(t.subscription.status).toBe('canceled');
    expect(await users()).toBe(before);
    expect(await works(b.owner)).toBe(401);
    const denied = await login(b, b.member.user.email);
    expect(denied.status).not.toBe(200);
    // Not the same as suspended: reactivating is refused.
    await org(b, 'POST', '/reactivate', undefined, 409);
    const back = await org<PlatformOrg>(b, 'POST', '/reinstate', { reason: 'Signed again' });
    expect(back.state).toBe('active');
    expect(back.subscription.status).toBe('active');
    b.superAdmin = await again(b, b.superAdmin);
    b.admin = await again(b, b.admin);
    b.member = await again(b, b.member);
    b.owner = (await login(b, b.owner.user.email, 'correct horse battery staple')).body;
    expect(await works(b.owner)).toBe(200);
  });

  it('archives, restores, and only then deletes for good', async () => {
    await org(b, 'POST', '/deletion', { ...step(), confirmSlug: b.slug, password: 'x' }, 409);
    expect(
      (await org<PlatformOrg>(b, 'POST', '/archive', { ...step(), reason: 'Quiet' })).state,
    ).toBe('archived');
    await org(b, 'POST', '/terminate', { reason: 'test', confirmSlug: b.slug }, 409);
    expect((await org<PlatformOrg>(b, 'POST', '/restore')).state).toBe('active');
    expect(await works(b.owner)).toBe(200);
  });

  it('edits the client’s details and shows what they were', async () => {
    const d = await org<PlatformOrgDetail>(a, 'PATCH', '/client', {
      industry: 'Research',
      billingContact: { name: 'Pay Er', email: 'pay@alpha.test', phone: null },
    });
    expect(d.client).toMatchObject({ industry: 'Research' });
    await org(a, 'PATCH', '/client', { industry: 'Market research' });
    const e = await lastAudit('platform.org_client_changed');
    expect(e.changes).toEqual([
      { label: 'Industry', before: 'Research', after: 'Market research' },
    ]);
  });
});

describe('accounts', () => {
  it('adds someone with any role, who activates the account themselves', async () => {
    for (const role of ['super_admin', 'admin', 'member'] as const) {
      const r = await org<InvitedMember>(
        a,
        'POST',
        '/accounts',
        {
          displayName: `New ${role}`,
          email: `new-${role}@${a.slug}.test`,
          assign: { role, permissions: role === 'admin' ? ['audit.read'] : [] },
          lockRole: role === 'super_admin',
        },
        201,
      );
      await activate(h, r.invite, 'a brand new password 456');
      expect(
        (await login(a, `new-${role}@${a.slug}.test`, 'a brand new password 456')).status,
      ).toBe(200);
      const list = await org<ManagedAccounts>(a, 'GET', '/accounts');
      expect(list.accounts.find((x) => x.userId === r.userId)).toMatchObject({
        role,
        console: { role: role === 'super_admin' },
      });
    }
  });

  it('changes a role, and nobody in the organization can change it back', async () => {
    const promoted = await act(a, a.member, {
      action: 'set_role',
      assign: { role: 'admin', permissions: ['audit.read'] },
      reason: 'Asked by phone',
    });
    expect(promoted).toMatchObject({ role: 'admin', powers: ['audit.read'] });
    // Takes effect on the session they already have.
    expect((await as(a.member, 'GET', '/v1/admin/audit')).status).toBe(200);
    for (const who of [a.owner, a.superAdmin])
      for (const body of [
        { action: 'set_role', assign: { role: 'member' } },
        { action: 'deactivate', reason: '' },
        { action: 'suspend', reason: '' },
      ]) {
        const r = await as(who, 'POST', `/v1/admin/people/${a.member.user.userId}/actions`, body);
        expect(r.status, JSON.stringify(body)).toBe(403);
      }
    const e = await lastAudit('platform.member_set_role');
    expect(e.reason).toBe('Asked by phone');
    expect(e.changes[0]).toMatchObject({ label: 'Role', before: 'Member' });
    // Unlocked again: their own Super Admin decides.
    await org(a, 'PUT', `/accounts/${a.member.user.userId}/rules`, { denied: [], lockRole: false });
    const own = await as(a.owner, 'POST', `/v1/admin/people/${a.member.user.userId}/actions`, {
      action: 'set_role',
      assign: { role: 'member' },
    });
    expect(own.status).toBe(200);
  });

  it('keeps an account off until SampConnect brings it back', async () => {
    for (const [off, state] of [
      ['suspend', 'suspended'],
      ['deactivate', 'deactivated'],
      ['terminate', 'terminated'],
      ['archive', 'archived'],
    ] as const) {
      const r = await act(a, a.member, { action: off, reason: 'Security check' });
      expect(r).toMatchObject({ state, console: { account: true } });
      expect(await works(a.member)).toBe(401);
      expect((await login(a, a.member.user.email)).status).not.toBe(200);
      for (const who of [a.owner, a.superAdmin, a.admin]) {
        const back = await as(who, 'POST', `/v1/admin/people/${a.member.user.userId}/actions`, {
          action: 'reactivate',
        });
        expect(back.status, off).toBe(403);
      }
      expect((await act(a, a.member, { action: 'reactivate' })).state).toBe('active');
      a.member = await again(a, a.member);
    }
    // Ending access and 2-step resets are the console's alone.
    const no = await as(a.owner, 'POST', `/v1/admin/people/${a.member.user.userId}/actions`, {
      action: 'terminate',
      reason: 'not theirs to do',
    });
    expect(no.status).toBe(403);
  });

  it('names a new primary Super Admin that the organization can’t hand on', async () => {
    await org(a, 'POST', '/owner', { userId: a.superAdmin.user.userId, reason: 'Owner left' });
    const back = await as(
      a.superAdmin,
      'POST',
      `/v1/admin/super-admins/${a.owner.user.userId}/primary`,
    );
    expect(back.status).toBe(403);
    expect(back.body.error?.details?.reason).toBe('console_decision');
    await org(a, 'POST', '/owner', { userId: a.owner.user.userId, lock: false });
    const list = await org<ManagedAccounts>(a, 'GET', '/accounts');
    expect(list.accounts.filter((x) => x.primary).map((x) => x.userId)).toEqual([
      a.owner.user.userId,
    ]);
  });

  it('shows where someone is signed in and ends one session, or all of an organization', async () => {
    const second = await again(a, a.member);
    const rows = await org<{ sessionId: string }[]>(
      a,
      'GET',
      `/accounts/${a.member.user.userId}/sessions`,
    );
    expect(rows.length).toBe(2);
    await org(a, 'POST', `/sessions/${sid(second)}/end`, { reason: 'Unknown device' });
    expect(await works(second)).toBe(401);
    expect(await works(a.member)).toBe(200);
    // A session of another organization can't be reached through this one.
    await org(a, 'POST', `/sessions/${sid(b.member)}/end`, {}, 404);

    const { ended } = await org<{ ended: number }>(b, 'POST', '/sessions/end-all', {
      reason: 'Password leak',
    });
    expect(ended).toBeGreaterThan(3);
    expect(await works(b.owner)).toBe(401);
    expect(await works(a.owner)).toBe(200);
    b.superAdmin = await again(b, b.superAdmin);
    b.admin = await again(b, b.admin);
    b.member = await again(b, b.member);
    b.owner = (await login(b, b.owner.user.email, 'correct horse battery staple')).body;
  });
});

describe('rules an organization can’t undo', () => {
  it('takes a permission from everyone there, Super Admins included, at once', async () => {
    const create = (s: Session, name: string) =>
      as(s, 'POST', '/v1/conversations', { kind: 'channel_public', name, memberIds: [] });
    expect((await create(a.owner, 'before-rule')).status).toBe(201);
    const { TENANT_PERMISSIONS } = await import('@sampledge/contracts');
    const denied = TENANT_PERMISSIONS.filter((p) => /channel|conversation.*create/.test(p));
    expect(denied.length).toBeGreaterThan(0);
    const r = await org<OrgRules>(a, 'PUT', '/rules', {
      denied: [...denied, 'members.invite'],
      lockRolePermissions: true,
      lockSignIn: true,
      reason: 'Review',
    });
    expect(r.lockRolePermissions).toBe(true);
    for (const s of [a.owner, a.superAdmin, a.member])
      expect((await create(s, `after-${s.user.userId.slice(-4)}`)).status).toBe(403);
    const add = { displayName: 'Nope', email: `nope@${a.slug}.test`, role: 'member' };
    for (const s of [a.owner, a.superAdmin, a.admin])
      expect((await as(s, 'POST', '/v1/users', add)).status).toBe(403);
    // Not by changing what roles may do, nor the sign-in rules.
    const perms = await as(a.owner, 'PUT', '/v1/admin/role-permissions', { rules: null });
    expect(perms.status).toBe(403);
    expect(perms.body.error?.details?.reason).toBe('console_decision');
    const sign = await as(a.owner, 'PUT', '/v1/auth/session-policy', {
      idleDays: 30,
      maxAgeDays: null,
    });
    expect(sign.status).toBe(403);
    // A Super Admin is still one for everything else, and Beta is untouched.
    expect((await as(a.superAdmin, 'GET', '/v1/admin/role-permissions')).status).toBe(200);
    expect((await create(b.owner, 'beta-channel')).status).toBe(201);
    await org(a, 'PUT', '/rules', { denied: [] });
    expect((await create(a.owner, 'after-lift')).status).toBe(201);
  });

  it('takes a permission from one person', async () => {
    const invite = (s: Session, n: string) =>
      as(s, 'POST', '/v1/users', {
        displayName: n,
        email: `${n.toLowerCase()}@${a.slug}.test`,
        role: 'member',
      });
    await org(a, 'PUT', `/accounts/${a.admin.user.userId}/rules`, {
      denied: ['members.invite'],
      lockRole: true,
    });
    expect((await invite(a.admin, 'Zed')).status).toBe(403);
    expect((await invite(a.owner, 'Zoe')).status).toBe(201);
    await org(a, 'PUT', `/accounts/${a.admin.user.userId}/rules`, { denied: [], lockRole: false });
    expect((await invite(a.admin, 'Zed')).status).toBe(201);
  });

  it('puts settings back to the standard, by area', async () => {
    const perms = { admin: [], member: [] };
    expect((await as(a.owner, 'PUT', '/v1/admin/role-permissions', { rules: perms })).status).toBe(
      200,
    );
    await org(a, 'POST', '/reset-settings', {
      areas: ['role_permissions', 'sign_in', 'sharing', 'messages', 'branding', 'console_rules'],
      reason: 'Start over',
    });
    const now = await as<{ customized: boolean }>(a.owner, 'GET', '/v1/admin/role-permissions');
    expect(now.body.customized).toBe(false);
    const e = await lastAudit('platform.org_settings_reset');
    expect(e.changes.length).toBe(6);
    expect(e.changes[0]!.before).toContain('permissions');
  });
});

describe('features', () => {
  it('switches a module off everywhere at once and puts it back exactly', async () => {
    const read = (s: Session) => as(s, 'GET', '/v1/knowledge/overview');
    const status = [(await read(a.member)).status, (await read(b.member)).status];
    const f = (v: FeatureControlView) => v.features.find((x) => x.key === 'knowledge.hub')!;
    const before = f(await con<FeatureControlView>('GET', '/feature-control'));
    await con('POST', '/feature-control/emergency', {
      keys: ['knowledge.hub'],
      off: true,
      reason: 'Data problem',
    });
    for (const s of [a.owner, a.member, b.owner, b.member]) {
      const r = await read(s);
      expect(r.status).toBe(403);
      expect(r.body.error?.message).toMatch(/switched off on SampConnect for now/);
      const me = await as<{ features: Record<string, { access: string }> }>(
        s,
        'GET',
        '/v1/me/entitlements',
      );
      expect(me.body.features['knowledge.hub']?.access).toBe('off');
    }
    // Other modules go on.
    expect((await as(a.member, 'GET', '/v1/vault')).status).not.toBe(403);
    const back = f(
      await con<FeatureControlView>('POST', '/feature-control/emergency', {
        keys: ['knowledge.hub'],
        off: false,
        reason: 'Fixed',
      }),
    );
    expect(back).toMatchObject({
      emergency: null,
      rollout: before.rollout,
      hidden: before.hidden,
      clients: before.clients,
    });
    expect([(await read(a.member)).status, (await read(b.member)).status]).toEqual(status);
    expect((await lastAudit('platform.features_emergency_off')).reason).toBe('Data problem');
  });

  it('closes the phone or desktop app for one organization, not the browser', async () => {
    const phone = await again(a, a.member, 'ios');
    const desktop = await again(a, a.member, 'desktop');
    const other = await again(b, b.member, 'android');
    expect(await works(phone)).toBe(200);
    await con('POST', '/feature-control/bulk', {
      keys: ['apps.mobile'],
      target: { kind: 'clients', ids: [a.id] },
      access: 'off',
      note: '',
    });
    const r = await as(phone, 'GET', '/v1/workspace/access');
    expect(r.status).toBe(403);
    expect((await as(phone, 'GET', '/v1/me/entitlements')).status).toBe(200);
    await expect(connect(h, phone.accessToken)).rejects.toThrow();
    expect(await works(desktop)).toBe(200);
    expect(await works(a.member)).toBe(200);
    expect(await works(other)).toBe(200);
    await con('POST', '/feature-control/bulk', {
      keys: ['apps.mobile'],
      target: { kind: 'clients', ids: [a.id] },
      access: 'on',
      note: '',
    });
    expect(await works(phone)).toBe(200);
  });
});

describe('subscription', () => {
  it('extends, renews, suspends, resumes, ends and starts a trial', async () => {
    const change = (body: unknown) => org<Subscription>(b, 'POST', '/subscription', body);
    const days = (s: Subscription) =>
      Math.round((Date.parse(s.currentPeriodEnd!) - Date.now()) / 86_400_000);
    expect(days(await change({ action: 'extend', days: 10 }))).toBe(10);
    expect(days(await change({ action: 'renew' }))).toBeGreaterThan(36);

    const task = () => as(b.member, 'GET', '/v1/me/entitlements');
    const paused = await change({ action: 'suspend', reason: 'Payment late' });
    expect(paused.suspended?.reason).toBe('Payment late');
    const f = (await task()).body as unknown as { features: Record<string, { access: string }> };
    expect(f.features['calls.video']?.access).toBe('locked');
    expect(f.features['messaging.chat']?.access ?? 'on').toBe('on');
    expect((await change({ action: 'resume' })).suspended ?? null).toBeNull();
    const g = (await task()).body as unknown as { features: Record<string, { access: string }> };
    expect(g.features['calls.video']?.access ?? 'on').toBe('on');

    expect((await change({ action: 'terminate', reason: 'Left' })).status).toBe('canceled');
    const plans = await con<{ planId: string }[]>('GET', '/billing/plans');
    const trial = await change({ action: 'trial', planId: plans[0]!.planId, days: 14 });
    expect(trial.status).toBe('trialing');
    expect(days(trial)).toBe(14);
    const e = await lastAudit('platform.plan_subscription_changed');
    expect(e.changes[0]).toMatchObject({ before: 'canceled', after: 'trialing' });
  });
});

describe('teams and chats', () => {
  it('creates, edits, removes and restores a team with its admin', async () => {
    const ids = [a.member.user.userId];
    const made = await org<OrgStructure>(
      a,
      'POST',
      '/teams',
      { name: 'Field', description: '', color: '#0f766e', memberIds: ids },
      201,
    );
    const team = made.teams.find((t) => t.name === 'Field')!;
    await act(a, a.admin, {
      action: 'set_role',
      assign: { role: 'admin', permissions: ['members.manage'], groupIds: [team.id] },
      lock: false,
    });
    const gone = await org<OrgStructure>(a, 'DELETE', `/teams/${team.id}`);
    expect(gone.teams.some((t) => t.id === team.id)).toBe(false);
    expect(gone.removedTeams[0]).toMatchObject({ name: 'Field', members: 1 });
    const back = await org<OrgStructure>(a, 'POST', `/teams/${team.id}/restore`);
    expect(back.teams.find((t) => t.id === team.id)?.memberIds).toEqual(ids);
    const list = await org<ManagedAccounts>(a, 'GET', '/accounts');
    expect(list.accounts.find((x) => x.userId === a.admin.user.userId)?.manages).toEqual([team.id]);
    // Another organization's team is not found here.
    await org(b, 'DELETE', `/teams/${team.id}`, undefined, 404);
  });

  it('lists rooms by name and count, never one-to-one chats, and can archive them', async () => {
    const dm = await as<{ conversationId: string }>(a.owner, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [a.member.user.userId],
    });
    expect(dm.status).toBe(201);
    const s = await org<OrgStructure>(a, 'GET', '/structure');
    expect(JSON.stringify(s)).not.toContain(dm.body.conversationId);
    const general = s.chats.find((c) => c.name === 'general')!;
    const after = await org<OrgStructure>(a, 'POST', `/chats/${general.id}`, {
      action: 'archive',
      reason: 'Clean up',
    });
    expect(after.chats.find((c) => c.id === general.id)?.archived).toBe(true);
    await org(a, 'POST', `/chats/${general.id}`, { action: 'unarchive' });
    await org(a, 'POST', `/chats/${dm.body.conversationId}`, { action: 'archive' }, 404);
  });
});

describe('security', () => {
  it('shows sessions and alerts, and sets the sign-in rules', async () => {
    for (let i = 0; i < 12; i++) {
      await db((d) =>
        d.collection('audit_logs').insertOne({
          tenantId: b.id,
          _id: `failed-sign-in-${i}`,
          action: 'auth.login_failed',
          actorId: null,
          target: { type: 'user', id: b.member.user.userId },
          at: new Date(),
          metadata: {},
        } as never),
      );
    }
    const s = await org<OrgSecurity>(b, 'GET', '/security');
    expect(s.sessions.every((x) => x.email.includes('@'))).toBe(true);
    expect(s.alerts.find((x) => x.kind === 'failed_sign_ins')).toMatchObject({
      person: 'Mia Member',
      // One more from signing in while the organization was closed.
      count: 13,
    });
    await org(b, 'PUT', '/sign-in', { idleDays: 30, maxAgeDays: 90 });
    expect((await org<OrgSecurity>(b, 'GET', '/security')).policy).toMatchObject({ idleDays: 30 });
    expect(await works(b.owner)).toBe(200);
  });

  it('holds every new password to the platform’s rules', async () => {
    await con('PUT', '/password-policy', {
      minLength: 14,
      mixedCase: true,
      number: true,
      symbol: false,
    });
    const change = (newPassword: string) =>
      as(b.member, 'POST', '/v1/auth/password', { currentPassword: PW, newPassword });
    const weak = await change('all small letters');
    expect(weak.status).toBe(400);
    expect(weak.body.error?.message).toMatch(/capital letter, a number/);
    expect((await change('Good enough 12345')).status).toBeLessThan(300);
    await con('PUT', '/password-policy', {
      minLength: 12,
      mixedCase: false,
      number: false,
      symbol: false,
    });
  });
});

describe('preview', () => {
  it('shows what a person sees, changes nothing, shows nothing private, and is logged', async () => {
    const devices = () => db((d) => d.collection('devices').countDocuments({ tenantId: a.id }));
    const before = await devices();
    await org(a, 'POST', '/preview', { userId: a.member.user.userId }, 400);
    const p = await org<PreviewStarted>(a, 'POST', '/preview', {
      userId: a.member.user.userId,
      reason: 'Menu is missing',
    });
    const open = (code: string) =>
      api<PreviewSession>(h, 'POST', '/v1/auth/preview', { body: { code } });
    const s = await open(p.code);
    expect(s.status).toBe(200);
    // The code works once.
    expect((await open(p.code)).status).toBe(404);
    const token = s.body.accessToken;
    const get = (path: string) =>
      api<{ userId: string; error?: { details?: { reason: string } } }>(h, 'GET', path, { token });
    expect((await get('/v1/me/entitlements')).status).toBe(200);
    expect((await get('/v1/users')).status).toBe(200);
    // As the member: no more than the member has.
    expect((await get('/v1/admin/audit')).status).toBe(403);
    for (const path of [
      '/v1/conversations',
      '/v1/notifications',
      '/v1/calls/history',
      '/v1/admin/people/x/chats',
      '/v1/storage/me/files',
      '/v1/vault',
      '/v1/devices',
    ]) {
      const r = await get(path);
      expect(r.status, path).toBe(403);
      expect(r.body.error?.details?.reason, path).toBe('preview_private');
    }
    const post = await api<{ error: { details: { reason: string } } }>(
      h,
      'POST',
      '/v1/conversations',
      {
        token,
        body: { kind: 'group', name: 'No', memberIds: [] },
      },
    );
    expect(post.status).toBe(403);
    expect(post.body.error.details.reason).toBe('preview_read_only');
    await expect(connect(h, token)).rejects.toThrow();
    expect(await devices()).toBe(before);
    expect(await works(a.member)).toBe(200);

    expect((await lastAudit('platform.support_preview_started')).reason).toBe('Menu is missing');
    const seen = (await con<PlatformAuditPage>('GET', '/audit?limit=100')).items
      .filter((x) => x.action === 'platform.support_preview_viewed')
      .map((x) => x.target?.label);
    expect(seen).toContain('People, as Mia Member');
    expect(await orgAudit(a, 'tenant.preview_started')).toBeTruthy();
    expect((await api(h, 'POST', '/v1/auth/preview/end', { token })).status).toBe(200);
    expect((await get('/v1/users')).status).toBe(401);
  });

  it('ends as soon as whoever started it may no longer look', async () => {
    const { previewId, code } = await org<PreviewStarted>(a, 'POST', '/preview', {
      userId: a.member.user.userId,
      reason: 'Menu is missing',
    });
    const s = await api<PreviewSession>(h, 'POST', '/v1/auth/preview', { body: { code } });
    const see = async () =>
      (await api(h, 'GET', '/v1/users', { token: s.body.accessToken })).status;
    expect(await see()).toBe(200);
    const role = (r: string) =>
      db((d) =>
        d
          .collection('platform_admins')
          .updateOne({ userId: boss.user.userId }, { $set: { role: r } }),
      );
    await role('billing');
    try {
      expect(await see(), previewId).toBe(401);
    } finally {
      await role('owner');
    }
    // It doesn't come back with the right.
    expect(await see()).toBe(401);
  });
});

describe('dashboard and audit log', () => {
  it('counts organizations and people by state', async () => {
    await act(a, a.member, { action: 'terminate', reason: 'Left the company' });
    const o = await con<ControlOverview>('GET', '/control-overview?days=30');
    const { total, ...states } = o.organizations;
    expect(Object.values(states).reduce((x, y) => x + y, 0)).toBe(total);
    expect(o.users.terminated).toBe(1);
    expect(o.recent.length).toBe(10);
    expect(o.subscriptions.find((s) => s.status === 'trialing')?.organizations).toBe(1);
    expect(o.alerts.some((x) => x.kind === 'locked_account')).toBe(true);
  });

  it('exports as CSV', async () => {
    const csv = async (path: string) => {
      const r = await fetch(`${h.url}/v1/platform${path}`, {
        headers: { authorization: `Bearer ${boss.accessToken}` },
      });
      expect(r.status, path).toBe(200);
      expect(r.headers.get('content-type')).toContain('text/csv');
      return r.text();
    };
    expect(await csv('/exports/organizations')).toContain('"Alpha Research"');
    const users = await csv(`/exports/users?tenantId=${b.id}`);
    expect(users).toContain('"Beta Foods"');
    expect(users).not.toContain('Alpha');
    expect(await csv('/audit/export')).toContain('Emergency lockdown of an organization');
  });

  it('filters by day and organization and proves nothing was changed', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const mine = await con<PlatformAuditPage>(
      'GET',
      `/audit?tenantId=${b.id}&from=${today}&to=${today}`,
    );
    expect(mine.items.length).toBeGreaterThan(5);
    expect(mine.items.every((e) => e.org?.tenantId === b.id)).toBe(true);
    expect((await con<PlatformAuditPage>('GET', '/audit?to=2020-01-01')).items).toEqual([]);

    expect(await con<AuditVerification>('GET', '/audit/verify')).toMatchObject({ ok: true });
    // Someone with the database edits an entry, or removes the newest.
    const e = await db((d) =>
      d
        .collection('platform_audit')
        .findOneAndUpdate(
          { action: 'platform.org_locked_down' },
          { $set: { 'metadata.reason': 'nothing happened' } },
        ),
    );
    const bad = await con<AuditVerification>('GET', '/audit/verify');
    expect(bad.ok).toBe(false);
    expect(bad.problem).toContain(`Entry ${(e as unknown as { seq: number }).seq} was changed`);
    await db((d) =>
      d
        .collection('platform_audit')
        .updateOne(
          { action: 'platform.org_locked_down' },
          { $set: { 'metadata.reason': 'Stolen laptop' } },
        ),
    );
    expect((await con<AuditVerification>('GET', '/audit/verify')).ok).toBe(true);
    await db(async (d) => {
      const last = await d.collection('platform_audit').findOne({}, { sort: { seq: -1 } });
      await d.collection('platform_audit').deleteOne({ _id: last!._id });
    });
    expect((await con<AuditVerification>('GET', '/audit/verify')).problem).toMatch(/missing/);
  });
});
