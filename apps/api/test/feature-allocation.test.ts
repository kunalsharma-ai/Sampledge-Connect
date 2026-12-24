import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  AccountEntitlements,
  AllocationHistoryPage,
  MemberGroup,
  MyEntitlements,
  Session,
  SectionLayoutView,
  SuperAdminsOverview,
  WorkspaceAccess,
  WorkspaceEntitlementsView,
  WorkspaceLimits,
} from '@sampledge/contracts';
import { sectionState } from '@sampledge/contracts';
import { MongoClient } from 'mongodb';
import { teamStatusWorkMigration } from '../src/database/migrations/141-team-status-work.js';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Console → Super Workspace → Admins → Members / Guests (docs/feature-allocation.md).
 * Each role uses its own account: the console admin, the primary super admin (owner), a full
 * super admin, a custom super admin, members in and out of a group, and a guest.
 */
let h: Harness;
let consoleAdmin: Session;
let owner: Session;
let tenantId: string;
let sales: MemberGroup;
const p: Record<string, Session> = {};

type Res<T> = { status: number; body: T & { error?: { message: string; details?: unknown } } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body }) as Promise<Res<T>>;
const mine = async (s: Session) => (await as<MyEntitlements>(s, 'GET', '/v1/me/entitlements')).body;
const access = async (s: Session, key: string) => (await mine(s)).features[key]?.access ?? 'on';
const id = (k: string) => p[k]!.user.userId;
const LIMITS: WorkspaceLimits = {
  maxSuperAdmins: 3,
  maxAdmins: null,
  maxMembers: null,
  maxIntegrations: null,
  allowedIntegrations: null,
  grantedIntegrations: [],
  allowDelegation: true,
  allowFullDelegation: true,
  maxBusinessSeats: null,
};
const allocate = (rules: Record<string, unknown>, note = '') =>
  as<AccountEntitlements>(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/entitlements`, {
    rules,
    note,
  });
const share = (path: string, rules: Record<string, unknown>, by: Session = owner) =>
  as<WorkspaceEntitlementsView>(by, 'PUT', `/v1/admin/entitlements/${path}`, { rules });

beforeAll(async () => {
  h = await startHarness();
  consoleAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, consoleAdmin, 'owner');
  const ws = await registerTenant(h, 'Frequent Research');
  owner = ws.session;
  tenantId = owner.tenant.tenantId;
  for (const n of ['Asha Full', 'Ben Custom', 'Mia Sales', 'Raj Member'])
    p[n.split(' ')[0]!.toLowerCase()] = await inviteAndLogin(h, owner, ws.slug, n);
  p.gus = await inviteAndLogin(h, owner, ws.slug, 'Gus Guest', 'guest');
  await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/limits`, LIMITS);
  await as(owner, 'PUT', `/v1/admin/super-admins/${id('asha')}`, { level: 'full' });
  await as(owner, 'PUT', `/v1/admin/super-admins/${id('ben')}`, {
    level: 'custom',
    permissions: ['members.invite', 'members.manage'],
  });
  sales = (
    await as<MemberGroup>(owner, 'POST', '/v1/admin/groups', {
      name: 'Sales',
      memberIds: [id('mia')],
    })
  ).body;
}, 120_000);

afterAll(async () => {
  await h?.close();
});

describe('1. Console allocates features to the Super Workspace', () => {
  it('a locked or hidden feature is unavailable to everyone in the workspace, owner included', async () => {
    const r = await allocate(
      {
        'calls.recording': { access: 'locked' },
        'messaging.games': { access: 'off' },
        'messaging.polls': {
          access: 'on',
          limits: [{ unit: 'uses', period: 'month', amount: 40, scope: 'workspace' }],
        },
      },
      'Starter allocation',
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.effective['calls.recording']!.access).toBe('locked');
    for (const k of ['owner', 'asha', 'raj', 'gus'] as const) {
      const s = k === 'owner' ? owner : p[k]!;
      expect(await access(s, 'calls.recording')).toBe('locked');
      expect(await access(s, 'messaging.games')).toBe('off');
    }
  });

  it('the workspace can’t share what it wasn’t given', async () => {
    const r = await share(`members/${id('raj')}`, { 'calls.recording': { access: 'on' } });
    expect(r.status).toBe(403);
    expect(r.body.error?.message).toMatch(/isn’t in what SampConnect allocated/);
    // Nor can the workspace touch its own allocation.
    expect((await allocate({})).status).toBe(200);
    expect(
      (await as(owner, 'PUT', `/v1/platform/orgs/${tenantId}/entitlements`, { rules: {} })).status,
    ).toBe(403);
    await allocate({ 'calls.recording': { access: 'locked' } });
  });
});

describe('2. Super Workspace shares with roles, groups and people', () => {
  it('role takes away, group gives back, person rule beats both', async () => {
    expect((await share('roles/member', { 'messaging.polls': { access: 'off' } })).status).toBe(
      200,
    );
    expect(
      (await share(`groups/${sales.id}`, { 'messaging.polls': { access: 'on' } })).status,
    ).toBe(200);
    expect(await access(p.raj!, 'messaging.polls')).toBe('off');
    expect(await access(p.mia!, 'messaging.polls')).toBe('on');
    // A person rule gives it to Raj alone, with his own limit on top.
    const r = await share(`members/${id('raj')}`, {
      'messaging.polls': {
        access: 'on',
        limits: [{ unit: 'uses', period: 'day', amount: 2, scope: 'member' }],
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.restrictions.find((x) => x.subjectId === id('raj'))?.subjectName).toBe(
      'Raj Member',
    );
    expect(await access(p.raj!, 'messaging.polls')).toBe('on');
    expect((await mine(p.raj!)).features['messaging.polls']!.limits).toHaveLength(1);
  });

  it('the server refuses what was taken away, whatever the app shows', async () => {
    await share('roles/guest', { 'messaging.groups': { access: 'off' } });
    const r = await as(p.gus!, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Sneaky',
      memberIds: [id('raj')],
    });
    expect(r.status).toBe(403);
  });

  it('the owner and full super admins get the whole allocation; custom ones follow the sharing', async () => {
    await share('roles/admin', { 'messaging.scheduled': { access: 'off' } });
    expect(await access(owner, 'messaging.scheduled')).toBe('on');
    expect(await access(p.asha!, 'messaging.scheduled')).toBe('on');
    expect(await access(p.ben!, 'messaging.scheduled')).toBe('off');
  });

  it('only people who manage the workspace can change the sharing', async () => {
    expect((await share('roles/member', {}, p.raj!)).status).toBe(403);
    expect((await share('roles/member', {}, p.ben!)).status).toBe(403);
    expect((await share(`members/${id('raj')}`, {}, p.asha!)).status).toBe(200);
  });
});

describe('3. Console revokes: everyone below loses it at once', () => {
  it('turning a feature off for the workspace beats every group and person grant', async () => {
    expect(await access(p.mia!, 'messaging.polls')).toBe('on');
    await allocate({
      'calls.recording': { access: 'locked' },
      'messaging.polls': { access: 'off' },
    });
    for (const s of [owner, p.asha!, p.mia!, p.raj!])
      expect(await access(s, 'messaging.polls')).toBe('off');
  });
});

describe('4. Console controls full access for super admins', () => {
  it('switching full access off pauses it and refuses new full super admins', async () => {
    await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/limits`, {
      ...LIMITS,
      allowFullDelegation: false,
    });
    const me = await as<WorkspaceAccess>(p.asha!, 'GET', '/v1/workspace/access');
    expect(me.body.permissions).not.toContain('admins.delegate');
    // Asha now follows the admin sharing like anyone else.
    expect(await access(p.asha!, 'messaging.scheduled')).toBe('off');
    const r = await as<SuperAdminsOverview>(owner, 'PUT', `/v1/admin/super-admins/${id('mia')}`, {
      level: 'full',
    });
    expect(r.status).toBe(403);
    expect(r.body.error?.message).toMatch(/only custom access/);
    // Custom access still works, within the console's number of places (3 incl. owner).
    expect(
      (
        await as(owner, 'PUT', `/v1/admin/super-admins/${id('mia')}`, {
          level: 'custom',
          permissions: ['audit.read'],
        })
      ).status,
    ).toBe(409);
    await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/limits`, LIMITS);
    expect(await access(p.asha!, 'messaging.scheduled')).toBe('on');
  });
});

describe('5. Allocation history', () => {
  it('both the console and the workspace see every change with before and after', async () => {
    const c = await as<AllocationHistoryPage>(
      consoleAdmin,
      'GET',
      `/v1/platform/orgs/${tenantId}/allocation-history`,
    );
    expect(c.status).toBe(200);
    const byConsole = c.body.entries.find(
      (e) =>
        e.action === 'features.allocated_by_sampconnect' &&
        e.changes.some((x) => x.feature === 'messaging.polls' && x.after?.access === 'off'),
    );
    expect(byConsole?.by).toBe('sampconnect');
    // Before that save the workspace simply followed its plan for polls (no console rule).
    expect(byConsole?.changes.find((x) => x.feature === 'messaging.polls')?.before).toBeNull();
    const first = c.body.entries.find((e) => e.note === 'Starter allocation');
    expect(
      first?.changes.find((x) => x.feature === 'messaging.polls')?.after?.limits[0]?.amount,
    ).toBe(40);
    const shared = c.body.entries.find(
      (e) => e.action === 'features.shared_in_workspace' && e.subject.kind === 'group',
    );
    expect(shared?.subject.name).toBe('Sales');
    expect(shared?.actorName).toBe(owner.user.displayName);
    const limits = c.body.entries.find((e) => e.subject.kind === 'limits');
    expect(limits?.fields.some((f) => f.field === 'allowFullDelegation')).toBe(true);
    const admin = c.body.entries.find(
      (e) => e.action === 'admin.access_changed' || e.action === 'admin.promoted',
    );
    expect(admin?.fields[0]?.after).toBeTruthy();

    const w = await as<AllocationHistoryPage>(owner, 'GET', '/v1/admin/entitlements/history');
    expect(w.status).toBe(200);
    expect(w.body.entries.length).toBe(c.body.entries.length);
    expect((await as(p.raj!, 'GET', '/v1/admin/entitlements/history')).status).toBe(403);
    expect(
      (await as(owner, 'GET', `/v1/platform/orgs/${tenantId}/allocation-history`)).status,
    ).toBe(403);
  });
});

describe('6. Permissions flow downwards only', () => {
  it('an admin with Share features passes on only what they have, never to themselves or above', async () => {
    const promoted = await as(owner, 'PUT', `/v1/admin/super-admins/${id('ben')}`, {
      level: 'custom',
      permissions: ['members.invite', 'members.manage', 'features.share'],
    });
    expect(promoted.status, JSON.stringify(promoted.body)).toBe(200);
    // Ben sees the sharing screen, marked with what he has himself.
    const v = await as<WorkspaceEntitlementsView>(p.ben!, 'GET', '/v1/admin/entitlements');
    expect(v.status).toBe(200);
    expect(v.body.canEdit).toBe(true);
    expect(v.body.yours?.['messaging.scheduled']).toBe('off');
    expect(v.body.selfId).toBe(id('ben'));
    // Ben doesn't have scheduled messages (admins have them off), so he can't give them out.
    const notYours = await share(
      `members/${id('raj')}`,
      { 'messaging.scheduled': { access: 'on' } },
      p.ben!,
    );
    expect(notYours.status).toBe(403);
    expect(notYours.body.error?.details).toMatchObject({ reason: 'not_yours' });
    expect(
      (await share(`groups/${sales.id}`, { 'messaging.scheduled': { access: 'on' } }, p.ben!))
        .status,
    ).toBe(403);
    // Taking something away, or sharing what he has, is fine.
    expect(
      (
        await share(
          `members/${id('raj')}`,
          { 'messaging.scheduled': { access: 'off' }, 'messaging.reactions': { access: 'on' } },
          p.ben!,
        )
      ).status,
    ).toBe(200);
    // Nobody changes their own rules.
    const self = await share(
      `members/${id('ben')}`,
      { 'messaging.reactions': { access: 'on' } },
      p.ben!,
    );
    expect(self.status).toBe(403);
    expect(self.body.error?.details).toMatchObject({ reason: 'self' });
    // Nor those of someone with more powers (Asha has full access), nor the owner's.
    const above = await share(
      `members/${id('asha')}`,
      { 'messaging.reactions': { access: 'off' } },
      p.ben!,
    );
    expect(above.status).toBe(403);
    expect(above.body.error?.details).toMatchObject({ reason: 'hierarchy' });
    expect((await share(`members/${owner.user.userId}`, {}, p.ben!)).status).toBe(400);
  });

  it('nobody can grant themselves admin powers', async () => {
    expect(
      (
        await as(p.raj!, 'PUT', `/v1/admin/super-admins/${id('raj')}`, {
          level: 'custom',
          permissions: ['features.share'],
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await as(p.ben!, 'PUT', `/v1/admin/super-admins/${id('ben')}`, {
          level: 'full',
        })
      ).status,
    ).toBe(403);
    // A member can't reach the console or another workspace's sharing.
    expect((await as(p.raj!, 'GET', `/v1/platform/orgs/${tenantId}/entitlements`)).status).toBe(
      403,
    );
    expect((await share('roles/member', {}, p.raj!)).status).toBe(403);
  });
});

describe('7. Console Sections & menus', () => {
  it('renames, orders and hides sections for everyone; menus follow the features', async () => {
    const r = await as<SectionLayoutView>(consoleAdmin, 'PUT', '/v1/platform/sections', {
      sections: [
        { id: 'projects', label: 'Client projects', order: 1, hidden: false },
        { id: 'games', label: null, order: null, hidden: true },
      ],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.sections.find((s) => s.id === 'projects')?.customLabel).toBe('Client projects');
    const m = await mine(p.raj!);
    expect(m.sections.projects).toMatchObject({ label: 'Client projects', order: 1 });
    expect(sectionState('games', m.features, m.sections.games)).toBe('hidden');
    // A side's first section can't be hidden; only the console may change menus.
    const req = await as(consoleAdmin, 'PUT', '/v1/platform/sections', {
      sections: [{ id: 'messages', hidden: true }],
    });
    expect(req.status).toBe(400);
    expect((await as(owner, 'PUT', '/v1/platform/sections', { sections: [] })).status).toBe(403);
    // A feature off for the workspace takes its section away; locked shows a lock.
    await allocate({
      'workspace.projects': { access: 'off' },
      'workspace.tasks': { access: 'locked' },
    });
    const after = await mine(p.raj!);
    expect(sectionState('projects', after.features, after.sections.projects)).toBe('hidden');
    expect(sectionState('tasks', after.features, after.sections.tasks)).toBe('locked');
    expect(sectionState('messages', after.features, after.sections.messages)).toBe('shown');
    // Putting it back restores the built-in menu.
    await as(consoleAdmin, 'PUT', '/v1/platform/sections', {
      sections: [
        { id: 'projects', label: null, order: null, hidden: false },
        { id: 'games', label: null, order: null, hidden: false },
      ],
    });
    expect((await mine(p.raj!)).sections).toEqual({});
  });

  it('Team status keeps its console name but not its old Connect place in Work', async () => {
    const save = (order: number | null, label: string | null) =>
      as<SectionLayoutView>(consoleAdmin, 'PUT', '/v1/platform/sections', {
        sections: [
          { id: 'team-status', label, order, hidden: false },
          { id: 'feed', label: null, order, hidden: false },
        ],
      });
    await save(1, 'Who is in');
    const c = await MongoClient.connect(h.mongoUrl);
    await teamStatusWorkMigration.up(c.db(h.dbName));
    await c.close();
    const r = await as<SectionLayoutView>(consoleAdmin, 'GET', '/v1/platform/sections');
    const row = (id: string) => r.body.sections.find((s) => s.id === id);
    expect(row('team-status')).toMatchObject({
      side: 'work',
      customLabel: 'Who is in',
      order: null,
    });
    expect(row('feed')?.order).toBe(1);
    await save(null, null);
  });
});
