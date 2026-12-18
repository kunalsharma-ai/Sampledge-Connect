import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  PlatformIntegrationHealth,
  CalendarApiKeyIssued,
  IntegrationHub,
  MemberGroup,
  MyIntegrationKeyIssued,
  MyIntegrations,
  Session,
  SuperAdminsOverview,
  WorkspaceAccess,
  WorkspaceLimits,
} from '@sampledge/contracts';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';
import { CalendarFeedsService } from '../src/calendar/calendar-feeds.service.js';

/**
 * Kunal's acceptance cases (docs/workspace-admins.md, docs/integration-hub.md):
 * 1 super admin allocation, 2 full delegation, 3 custom powers, 4 SampForce for one person,
 * 5 a calendar for one group, 6 clear connection errors, 7 demotion and revocation take effect.
 */
let h: Harness;
let consoleAdmin: Session;
let owner: Session;
let slug: string;
let tenantId: string;
const people: Record<string, Session> = {};

type Res<T> = { status: number; body: T & { error?: { message: string; details?: unknown } } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body }) as Promise<Res<T>>;
const sf = (key: string, method: string, path: string, body?: unknown) =>
  fetch(`${h.url}${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as never }));

const LIMITS: WorkspaceLimits = {
  maxBusinessSeats: null,
  maxSuperAdmins: 5,
  maxAdmins: null,
  maxMembers: null,
  maxIntegrations: null,
  allowedIntegrations: null,
  grantedIntegrations: [],
  allowDelegation: true,
  allowFullDelegation: true,
};

beforeAll(async () => {
  h = await startHarness();
  const hq = await registerTenant(h, 'SampConnect HQ');
  consoleAdmin = hq.session;
  await grantPlatformRole(h, consoleAdmin, 'owner');
  const ws = await registerTenant(h, 'Frequent Research');
  owner = ws.session;
  slug = ws.slug;
  tenantId = owner.tenant.tenantId;
  for (const name of [
    'Kunal Sharma',
    'Asha Rao',
    'Ben Ito',
    'Cara Diaz',
    'Dev Shah',
    'Eli Park',
    'Fay Lin',
  ])
    people[name.split(' ')[0]!.toLowerCase()] = await inviteAndLogin(h, owner, slug, name);
}, 90_000);

afterAll(async () => {
  await h?.close();
});

const id = (k: string) => people[k]!.user.userId;

describe('console limits', () => {
  it('the console sets a workspace’s limits and the workspace sees them', async () => {
    const r = await as<{ limits: WorkspaceLimits }>(
      consoleAdmin,
      'PUT',
      `/v1/platform/orgs/${tenantId}/limits`,
      LIMITS,
    );
    expect(r.status).toBe(200);
    expect(r.body.limits.maxSuperAdmins).toBe(5);
    const me = await as<WorkspaceAccess>(owner, 'GET', '/v1/workspace/access');
    expect(me.body.isPrimary).toBe(true);
    expect(me.body.limits.maxSuperAdmins).toBe(5);
    expect(me.body.permissions).toContain('admins.delegate');
  });

  it('workspace people can’t change their own limits', async () => {
    const r = await as(owner, 'PUT', `/v1/platform/orgs/${tenantId}/limits`, LIMITS);
    expect(r.status).toBe(403);
  });
});

describe('Test case 1: super admin allocation', () => {
  it('the primary super admin promotes up to 4 more, the 6th is refused with a clear reason', async () => {
    for (const k of ['asha', 'ben', 'cara', 'dev']) {
      const r = await as<SuperAdminsOverview>(owner, 'PUT', `/v1/admin/super-admins/${id(k)}`, {
        level: k === 'asha' ? 'full' : 'custom',
        permissions:
          k === 'ben'
            ? ['members.invite', 'members.manage']
            : k === 'cara'
              ? ['integrations.manage']
              : ['tenant.manage', 'audit.read', 'analytics.org'],
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
    const sixth = await as<SuperAdminsOverview>(
      owner,
      'PUT',
      `/v1/admin/super-admins/${id('eli')}`,
      {
        level: 'full',
      },
    );
    expect(sixth.status).toBe(409);
    expect(sixth.body.error?.message).toMatch(/all 5 super admin places/);
    const o = await as<SuperAdminsOverview>(owner, 'GET', '/v1/admin/super-admins');
    expect(o.body.admins).toHaveLength(5);
    expect(o.body.usage.superAdmins).toBe(5);
    expect(o.body.canPromote).toBe(false);
  });
});

describe('Test case 2: full delegation', () => {
  it('a full super admin manages members, integrations and settings', async () => {
    const asha = people.asha!;
    const me = await as<WorkspaceAccess>(asha, 'GET', '/v1/workspace/access');
    expect(me.body.superAdmin?.level).toBe('full');
    expect((await as(asha, 'GET', '/v1/admin/integrations')).status).toBe(200);
    expect((await as(asha, 'GET', '/v1/admin/integration-hub')).status).toBe(200);
    expect((await as(asha, 'GET', '/v1/admin/audit')).status).toBe(200);
    const inv = await as(asha, 'POST', '/v1/users', {
      email: `gita@${slug}.test`,
      displayName: 'Gita Bose',
      role: 'member',
      temporaryPassword: 'temporary password 123',
    });
    expect(inv.status).toBe(201);
  });
});

describe('Test case 3: custom powers', () => {
  it('an integrations-only admin can’t touch members or settings', async () => {
    const cara = people.cara!;
    expect((await as(cara, 'GET', '/v1/admin/integration-hub')).status).toBe(200);
    const inv = await as(cara, 'POST', '/v1/users', {
      email: `hal@${slug}.test`,
      displayName: 'Hal',
      role: 'member',
      temporaryPassword: 'temporary password 123',
    });
    expect(inv.status).toBe(403);
    expect((await as(cara, 'GET', '/v1/admin/audit')).status).toBe(403);
    expect(
      (await as(cara, 'PUT', `/v1/admin/super-admins/${id('fay')}`, { level: 'full' })).status,
    ).toBe(403);
  });

  it('nobody hands out powers they don’t hold, or changes someone more powerful', async () => {
    // Ben (members) gets "make other admins" from the owner…
    await as(owner, 'PUT', `/v1/admin/super-admins/${id('ben')}`, {
      level: 'custom',
      permissions: ['members.invite', 'members.manage', 'admins.delegate'],
    });
    await as(owner, 'DELETE', `/v1/admin/super-admins/${id('dev')}`);
    // …but can't give integrations, full access, or change Asha (full).
    const ben = people.ben!;
    const tooMuch = await as(ben, 'PUT', `/v1/admin/super-admins/${id('fay')}`, {
      level: 'custom',
      permissions: ['integrations.manage'],
    });
    expect(tooMuch.status).toBe(403);
    expect(
      (await as(ben, 'PUT', `/v1/admin/super-admins/${id('fay')}`, { level: 'full' })).status,
    ).toBe(403);
    expect((await as(ben, 'DELETE', `/v1/admin/super-admins/${id('asha')}`)).status).toBe(403);
    expect(
      (await as(ben, 'PATCH', `/v1/users/${id('asha')}`, { status: 'deactivated' })).status,
    ).toBe(403);
    // Within his own powers it works.
    const ok = await as(ben, 'PUT', `/v1/admin/super-admins/${id('fay')}`, {
      level: 'custom',
      permissions: ['members.invite'],
    });
    expect(ok.status).toBe(200);
    // And nobody changes their own powers.
    expect(
      (await as(ben, 'PUT', `/v1/admin/super-admins/${id('ben')}`, { level: 'full' })).status,
    ).toBe(400);
  });

  it('the primary super admin can’t be demoted', async () => {
    const r = await as(people.asha!, 'DELETE', `/v1/admin/super-admins/${owner.user.userId}`);
    expect(r.status).toBe(400);
  });
});

let kunalKey = '';
describe('Test case 4: SampForce for one person', () => {
  it('SampForce is hidden and refused until the console turns it on and someone is chosen', async () => {
    // Off by default: the workspace doesn't even see it.
    const hidden = await as<IntegrationHub>(owner, 'GET', '/v1/admin/integration-hub');
    expect(hidden.body.cards.map((c) => c.entry.id)).not.toContain('sampforce.calendar');
    const settings = await as<{ provider: { id: string } }[]>(
      owner,
      'GET',
      '/v1/admin/integrations',
    );
    expect(settings.body.map((v) => v.provider.id)).not.toContain('sampforce.calendar');
    expect((await as(owner, 'GET', '/v1/admin/calendar')).status).toBe(403);
    expect((await as(owner, 'POST', '/v1/admin/calendar/keys', { name: 'x' })).status).toBe(403);
    const access = await as(owner, 'PUT', '/v1/admin/integration-hub/sampforce.calendar/access', {
      enabled: true,
      mode: 'everyone',
      userIds: [],
      groupIds: [],
      disabledFeatures: [],
    });
    expect(access.status).toBe(403);

    // SampConnect's console turns it on for this workspace.
    const on = await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/limits`, {
      ...LIMITS,
      grantedIntegrations: ['sampforce.calendar'],
    });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    const shown = await as<IntegrationHub>(owner, 'GET', '/v1/admin/integration-hub');
    const card = shown.body.cards.find((c) => c.entry.id === 'sampforce.calendar')!;
    // ...but nobody has it until the owner or an admin chooses people.
    expect(card.assignedCount).toBe(0);
    for (const s of [owner, people.kunal!, people.eli!]) {
      const mine = await as<MyIntegrations>(s, 'GET', '/v1/me/integrations');
      expect(mine.body.items.map((i) => i.entry.id)).not.toContain('sampforce.calendar');
      const chip = await as<{ available: boolean }>(s, 'GET', '/v1/schedule/sampforce');
      expect(chip.body.available).toBe(false);
      expect((await as(s, 'PATCH', '/v1/schedule/sampforce', { enabled: true })).status).toBe(403);
    }
  });

  it('only Kunal gets SampForce; his personal key reaches only his calendar', async () => {
    const hub = await as<IntegrationHub>(
      owner,
      'PUT',
      '/v1/admin/integration-hub/sampforce.calendar/access',
      {
        enabled: true,
        mode: 'selected',
        userIds: [id('kunal')],
        groupIds: [],
        disabledFeatures: [],
      },
    );
    expect(hub.status, JSON.stringify(hub.body)).toBe(200);
    const card = hub.body.cards.find((c) => c.entry.id === 'sampforce.calendar')!;
    expect(card.assignedCount).toBe(1);

    const mine = await as<MyIntegrations>(people.kunal!, 'GET', '/v1/me/integrations');
    expect(mine.body.items.map((i) => i.entry.id)).toContain('sampforce.calendar');
    const others = await as<MyIntegrations>(people.eli!, 'GET', '/v1/me/integrations');
    expect(others.body.items.map((i) => i.entry.id)).not.toContain('sampforce.calendar');
    expect((await as(people.eli!, 'POST', '/v1/me/integrations/sampforce/keys')).status).toBe(403);

    const issued = await as<MyIntegrationKeyIssued>(
      people.kunal!,
      'POST',
      '/v1/me/integrations/sampforce/keys',
    );
    expect(issued.status).toBe(201);
    expect(issued.body.key).toMatch(/^sck_/);
    expect(issued.body.apiBaseUrl).toMatch(/\/api$/);
    kunalKey = issued.body.key;

    const health = await sf(kunalKey, 'GET', '/v1/calendar/health');
    expect(health.status).toBe(200);
    expect((health.body as { calendar: { id: string } }).calendar.id).toBe(
      people.kunal!.user.email,
    );

    // Asking for someone else's calendar with Kunal's key still answers for Kunal.
    const from = new Date(Date.now() + 86_400_000).toISOString();
    const to = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const av = await sf(
      kunalKey,
      'GET',
      `/v1/calendar/availability?from=${from}&to=${to}&calendar=${people.eli!.user.email}`,
    );
    expect(av.status).toBe(200);
    expect((av.body as { calendar: string }).calendar).toBe(people.kunal!.user.email);

    // A meeting booked with Kunal's key lands in Kunal's calendar.
    const start = new Date(Date.now() + 2 * 86_400_000);
    start.setUTCHours(9, 0, 0, 0);
    const put = await sf(kunalKey, 'PUT', '/v1/calendar/events/sf-1', {
      title: 'Client demo',
      start: start.toISOString(),
      end: new Date(start.getTime() + 30 * 60_000).toISOString(),
      calendar: people.eli!.user.email,
      attendees: [{ email: 'client@example.com', name: 'Client', role: 'client' }],
    });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
  });

  it('a workspace key can’t book for someone without SampForce access', async () => {
    const issued = await as<CalendarApiKeyIssued>(owner, 'POST', '/v1/admin/calendar/keys', {
      name: 'SampForce',
    });
    expect(issued.status).toBe(201);
    expect(issued.body.apiBaseUrl).toMatch(/\/api$/);
    const start = new Date(Date.now() + 3 * 86_400_000);
    start.setUTCHours(10, 0, 0, 0);
    const put = await sf(issued.body.key, 'PUT', '/v1/calendar/events/sf-2', {
      title: 'Not allowed',
      start: start.toISOString(),
      end: new Date(start.getTime() + 30 * 60_000).toISOString(),
      calendar: people.eli!.user.email,
    });
    expect(put.status).toBe(403);
    expect(JSON.stringify(put.body)).toMatch(/Eli Park isn’t set up to use SampForce/);
  });
});

let sales: MemberGroup;
describe('Test case 5: a calendar for one team', () => {
  it('Google Calendar for the Sales group only', async () => {
    const g = await as<MemberGroup>(owner, 'POST', '/v1/admin/groups', {
      name: 'Sales',
      memberIds: [id('fay')],
    });
    expect(g.status).toBe(201);
    sales = g.body;
    const r = await as<IntegrationHub>(
      owner,
      'PUT',
      '/v1/admin/integration-hub/calendar.google/access',
      {
        enabled: true,
        mode: 'selected',
        userIds: [],
        groupIds: [sales.id],
      },
    );
    expect(r.status).toBe(200);
    const feeds = h.app.get(CalendarFeedsService);
    feeds.fetcher = async () => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
    const body = {
      provider: 'google',
      url: 'https://calendar.google.com/calendar/ical/x/private-abc/basic.ics',
    };
    expect((await as(people.fay!, 'POST', '/v1/schedule/calendars', body)).status).toBe(201);
    const no = await as(people.eli!, 'POST', '/v1/schedule/calendars', body);
    expect(no.status).toBe(403);
    expect(no.body.error?.message).toMatch(/Google Calendar/);
    // Outlook has no rule: everyone keeps it, as before.
    expect(
      (await as(people.eli!, 'POST', '/v1/schedule/calendars', { ...body, provider: 'outlook' }))
        .status,
    ).toBe(201);
  });
});

describe('Blocking one person beats group and workspace access', () => {
  it('a blocked person never gets the integration, whatever the group or mode says', async () => {
    const feeds = h.app.get(CalendarFeedsService);
    feeds.fetcher = async () => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
    const url = 'https://outlook.office365.com/owa/calendar/x/reachcalendar.ics';
    // Everyone gets Outlook except Eli.
    const r = await as<IntegrationHub>(
      owner,
      'PUT',
      '/v1/admin/integration-hub/calendar.outlook/access',
      { enabled: true, mode: 'everyone', excludedUserIds: [id('eli')] },
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const card = r.body.cards.find((c) => c.entry.id === 'calendar.outlook')!;
    expect(card.access.excludedUserIds).toEqual([id('eli')]);
    const no = await as(people.eli!, 'POST', '/v1/schedule/calendars', {
      provider: 'outlook',
      url,
    });
    expect(no.status).toBe(403);
    expect(
      (await as(people.fay!, 'POST', '/v1/schedule/calendars', { provider: 'outlook', url }))
        .status,
    ).toBe(201);
    // Fay is in Sales, which gets Google Calendar; blocking her wins over the group.
    await as(owner, 'PUT', '/v1/admin/integration-hub/calendar.google/access', {
      enabled: true,
      mode: 'selected',
      groupIds: [sales.id],
      excludedUserIds: [id('fay')],
    });
    const google = {
      provider: 'google',
      url: 'https://calendar.google.com/calendar/ical/y/private-def/basic.ics',
    };
    expect((await as(people.fay!, 'POST', '/v1/schedule/calendars', google)).status).toBe(403);
  });

  it('the primary super admin can’t be blocked', async () => {
    const r = await as(owner, 'PUT', '/v1/admin/integration-hub/calendar.outlook/access', {
      enabled: true,
      mode: 'everyone',
      excludedUserIds: [owner.user.userId],
    });
    expect(r.status).toBe(400);
    await as(owner, 'PUT', '/v1/admin/integration-hub/calendar.outlook/access', {
      enabled: true,
      mode: 'everyone',
    });
    await as(owner, 'PUT', '/v1/admin/integration-hub/calendar.google/access', {
      enabled: true,
      mode: 'selected',
      groupIds: [sales.id],
    });
  });
});

describe('Integrations follow the plan', () => {
  it('an integration the console takes out of the allocation is locked for everyone', async () => {
    await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/entitlements`, {
      rules: { 'integrations.calendars': { access: 'locked' } },
    });
    const hub = await as<IntegrationHub>(owner, 'GET', '/v1/admin/integration-hub');
    const card = hub.body.cards.find((c) => c.entry.id === 'calendar.outlook')!;
    expect(card).toMatchObject({ allowed: false, status: 'locked' });
    const url = 'https://outlook.office365.com/owa/calendar/z/reachcalendar.ics';
    expect(
      (await as(people.fay!, 'POST', '/v1/schedule/calendars', { provider: 'outlook', url }))
        .status,
    ).toBe(403);
    expect(
      (
        await as(owner, 'PUT', '/v1/admin/integration-hub/calendar.outlook/access', {
          enabled: true,
          mode: 'everyone',
        })
      ).status,
    ).toBe(403);
    // The console sees every workspace's integrations, including what is locked.
    const health = await as<PlatformIntegrationHealth>(
      consoleAdmin,
      'GET',
      '/v1/platform/integration-health',
    );
    expect(health.status).toBe(200);
    const ws = health.body.workspaces.find((w) => w.tenantId === tenantId);
    expect(ws?.integrations.find((i) => i.id === 'calendar.outlook')?.status).toBe('locked');
    expect(health.body.totals.locked).toBeGreaterThan(0);
    expect((await as(owner, 'GET', '/v1/platform/integration-health')).status).toBe(403);
    await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/entitlements`, { rules: {} });
    expect(
      (await as(people.fay!, 'POST', '/v1/schedule/calendars', { provider: 'outlook', url }))
        .status,
    ).toBe(201);
  });
});

describe('Test case 6: connection errors in plain words', () => {
  it('a wrong webhook address is explained', async () => {
    const r = await as<{ ok: boolean; message: string }>(
      owner,
      'POST',
      '/v1/admin/integrations/sampforce.calendar/test',
      {
        values: { webhookUrl: 'https://sampforce.invalid/hooks/x', signingSecret: 'whsec_x' },
      },
    );
    expect(r.status).toBe(200);
    expect(r.body.ok).toBe(false);
    expect(r.body.message).toMatch(
      /can’t find sampforce\.invalid|Could not reach|refused|didn’t answer/,
    );
  });

  it('the hub shows where SampForce is in the setup', async () => {
    const hub = await as<IntegrationHub>(owner, 'GET', '/v1/admin/integration-hub');
    const card = hub.body.cards.find((c) => c.entry.id === 'sampforce.calendar')!;
    // Keys exist but SampForce's webhook details aren't saved yet: the card says what's next.
    expect(card.status).toBe('pending');
    expect(card.statusText).toMatch(/webhook address and secret/);
    expect(card.personalConnections).toBe(1);
    const overview = await as<{ addressProblem: string | null; webhookSaved: boolean }>(
      owner,
      'GET',
      '/v1/admin/calendar',
    );
    expect(overview.body.webhookSaved).toBe(false);
    expect(overview.body.addressProblem).toMatch(/isn’t set on the server/);
  });
});

describe('Test case 7: revocation and demotion take effect at once', () => {
  it('removing Kunal from SampForce stops his personal key', async () => {
    await as(owner, 'PUT', '/v1/admin/integration-hub/sampforce.calendar/access', {
      enabled: true,
      mode: 'selected',
      userIds: [],
      groupIds: [],
    });
    const r = await sf(kunalKey, 'GET', '/v1/calendar/health');
    expect(r.status).toBe(403);
    const mine = await as<MyIntegrations>(people.kunal!, 'GET', '/v1/me/integrations');
    expect(mine.body.items.map((i) => i.entry.id)).not.toContain('sampforce.calendar');
  });

  it('a demoted super admin loses admin areas on the next request', async () => {
    expect((await as(people.cara!, 'GET', '/v1/admin/integration-hub')).status).toBe(200);
    expect((await as(owner, 'DELETE', `/v1/admin/super-admins/${id('cara')}`)).status).toBe(200);
    expect((await as(people.cara!, 'GET', '/v1/admin/integration-hub')).status).toBe(403);
    const me = await as<WorkspaceAccess>(people.cara!, 'GET', '/v1/workspace/access');
    expect(me.body.superAdmin).toBeNull();
    expect(me.body.permissions).not.toContain('integrations.manage');
  });

  it('leaving the Sales group pauses the calendar; the console switch ends delegation', async () => {
    await as(owner, 'PATCH', `/v1/admin/groups/${sales.id}`, { name: 'Sales', memberIds: [] });
    const feeds = h.app.get(CalendarFeedsService);
    const list = await as<{ feedId: string }[]>(people.fay!, 'GET', '/v1/schedule/calendars');
    const refreshed = await as<{ status: string; error: string }>(
      people.fay!,
      'POST',
      `/v1/schedule/calendars/${list.body[0]!.feedId}/refresh`,
    );
    expect(refreshed.body.status).toBe('error');
    expect(refreshed.body.error).toMatch(/Paused/);
    void feeds;

    await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/limits`, {
      ...LIMITS,
      allowDelegation: false,
    });
    expect((await as(people.asha!, 'GET', '/v1/admin/integration-hub')).status).toBe(403);
    await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/limits`, LIMITS);
    expect((await as(people.asha!, 'GET', '/v1/admin/integration-hub')).status).toBe(200);
  });

  it('the primary role can be handed over, never lost', async () => {
    const r = await as<SuperAdminsOverview>(
      owner,
      'POST',
      `/v1/admin/super-admins/${id('asha')}/primary`,
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const asha = await as<WorkspaceAccess>(people.asha!, 'GET', '/v1/workspace/access');
    expect(asha.body.isPrimary).toBe(true);
    const old = await as<WorkspaceAccess>(owner, 'GET', '/v1/workspace/access');
    expect(old.body.superAdmin?.level).toBe('full');
  });

  it('integrations the console doesn’t allow can’t be switched on', async () => {
    await as(consoleAdmin, 'PUT', `/v1/platform/orgs/${tenantId}/limits`, {
      ...LIMITS,
      allowedIntegrations: ['sampforce.calendar'],
    });
    const r = await as(people.asha!, 'PUT', '/v1/admin/integrations/smtp', {
      enabled: true,
      values: { host: 'smtp.example.com', port: 587, from: 'x@example.com' },
    });
    expect(r.status).toBe(403);
    expect(r.body.error?.message).toMatch(/isn’t included/);
  });
});
