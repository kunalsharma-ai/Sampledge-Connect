import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_MAINTENANCE,
  type AnnouncementInput,
  type ApiError,
  type ConsoleNotices,
  type MaintenanceSettings,
  type PlatformAuditPage,
  type Session,
  type SystemChangedEvent,
  type SystemNotices,
  type SystemStatus,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { Metrics } from '../src/health/metrics.js';
import { MaintenanceService } from '../src/system/maintenance.service.js';
import {
  api,
  connect,
  grantPlatformRole,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Maintenance mode and announcements (docs/maintenance.md). */
const HOUR = 3600_000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
let h: Harness;
let owner: Session;
let support: Session;
let acme: Session;
let beta: Session;

const as = <T>(s: Session | null, method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/${path}`, { token: s?.accessToken, body });
const maintain = (x: Partial<MaintenanceSettings>, who = owner) =>
  as<ConsoleNotices>(who, 'PUT', 'platform/notices/maintenance', { ...DEFAULT_MAINTENANCE, ...x });
const news = (x: Partial<AnnouncementInput> = {}): AnnouncementInput => ({
  title: 'New: Vault',
  text: 'All your files in one place.',
  tone: 'info',
  link: null,
  audience: 'everyone',
  tenantIds: [],
  planIds: [],
  startsAt: null,
  endsAt: null,
  dismissible: true,
  ...x,
});
const announce = (x: Partial<AnnouncementInput> = {}) =>
  as<ConsoleNotices>(owner, 'POST', 'platform/notices/announcements', news(x));
const seen = async (s: Session) =>
  (await as<SystemNotices>(s, 'GET', 'system/notices')).body.announcements.map((a) => a.title);

beforeAll(async () => {
  h = await startHarness();
  acme = (await registerTenant(h, 'Acme Research')).session;
  beta = (await registerTenant(h, 'Beta Labs')).session;
  owner = { ...(await registerTenant(h, 'HQ')).session };
  support = { ...(await registerTenant(h, 'Help')).session };
  await grantPlatformRole(h, owner, 'owner');
  await grantPlatformRole(h, support, 'support');
}, 60_000);

beforeEach(async () => {
  const raw = h.app.get(TenantDb).raw;
  for (const c of ['platform_settings', 'platform_announcements', 'announcement_dismissals'])
    await raw.collection(c).deleteMany({});
  await h.app.get(MaintenanceService).changed();
});

afterAll(async () => {
  await h?.close();
});

describe('maintenance mode', () => {
  it('refuses work with a reason, and keeps sign-in, health and the console open', async () => {
    const metrics = h.app.get(Metrics);
    expect((await maintain({ on: true, message: 'Back at ten.', endsAt: at(HOUR) })).status).toBe(
      200,
    );
    metrics.drain();
    const r = await as<{ error: ApiError }>(acme, 'GET', 'conversations');
    expect(r.status).toBe(503);
    expect(r.body.error).toMatchObject({
      code: 'UNAVAILABLE',
      message: 'Back at ten.',
      details: { reason: 'maintenance' },
      retryAfterMs: 600_000,
    });
    // Planned work must not look like a failure in System health.
    expect([...metrics.drain().tallies.values()].reduce((n, t) => n + t.errors, 0)).toBe(0);

    for (const path of ['me', 'branding', 'auth/mfa', 'system/notices'])
      expect((await as(acme, 'GET', path)).status, path).toBe(200);
    // Open, so the normal checks answer instead.
    expect((await as(null, 'POST', 'auth/login', {})).status).toBe(400);
    expect((await as(acme, 'GET', 'platform/notices')).status).toBe(403);
    expect((await as(null, 'GET', 'conversations')).status).toBe(503);
    expect((await as(acme, 'PATCH', 'me', {})).status).toBe(503);
    expect((await as<SystemStatus>(null, 'GET', 'system/status')).body.maintenance).toMatchObject({
      message: 'Back at ten.',
    });
    // The console works with everything it uses.
    expect((await as(owner, 'GET', 'platform/overview')).status).toBe(200);
    expect((await as(owner, 'GET', 'conversations')).status).toBe(200);

    await maintain({ on: false });
    expect((await as(acme, 'GET', 'conversations')).status).toBe(200);
  });

  it('pauses the live connection too, tells it at once, and lets test workspaces work', async () => {
    const a = await connect(h, acme.accessToken);
    const b = await connect(h, beta.accessToken);
    try {
      const heard = new Promise<SystemChangedEvent>((r) => a.once('system:changed', r));
      await maintain({ on: true, allowTenants: [beta.tenant.tenantId, 'gone'] });
      expect((await heard).maintenance).toMatchObject({ message: '' });
      const refused = await a.emitWithAck('reaction:set', {} as never);
      expect(refused).toMatchObject({
        ok: false,
        error: { code: 'UNAVAILABLE', details: { reason: 'maintenance' } },
      });
      expect(await b.emitWithAck('reaction:set', {} as never)).toMatchObject({
        error: { code: 'VALIDATION_FAILED' },
      });
      expect((await as(beta, 'GET', 'conversations')).status).toBe(200);
      const n = (await as<SystemNotices>(beta, 'GET', 'system/notices')).body;
      expect(n.exempt).toBe(true);
      const view = (await as<ConsoleNotices>(owner, 'GET', 'platform/notices')).body;
      expect(view.maintenance.allowTenants).toEqual([beta.tenant.tenantId]);
    } finally {
      a.close();
      b.close();
    }
  });

  it('starts and ends on time by itself', async () => {
    await maintain({ on: true, startsAt: at(HOUR), endsAt: at(2 * HOUR), autoEnd: true });
    expect((await as(acme, 'GET', 'conversations')).status).toBe(200);
    expect((await as<SystemStatus>(null, 'GET', 'system/status')).body.maintenance).not.toBeNull();
    const put = async (m: Partial<MaintenanceSettings>) => {
      await h.app
        .get(TenantDb)
        .platformSettings.updateOne(
          { _id: 'maintenance' },
          { $set: { maintenance: { ...DEFAULT_MAINTENANCE, on: true, ...m } } },
        );
      await h.app.get(MaintenanceService).changed();
    };
    await put({ startsAt: at(-HOUR), endsAt: at(HOUR), autoEnd: true });
    expect((await as(acme, 'GET', 'conversations')).status).toBe(503);
    await put({ startsAt: at(-2 * HOUR), endsAt: at(-HOUR), autoEnd: true });
    expect((await as(acme, 'GET', 'conversations')).status).toBe(200);
    expect((await as<SystemStatus>(null, 'GET', 'system/status')).body.maintenance).toBeNull();
    // Without that, it stays until an admin turns it off, however late it gets.
    await put({ startsAt: at(-2 * HOUR), endsAt: at(-HOUR), autoEnd: false });
    expect((await as(acme, 'GET', 'conversations')).status).toBe(503);
  });

  it('is changed only by admins who manage the system, checked and recorded', async () => {
    expect((await maintain({ on: true }, acme)).status).toBe(403);
    expect((await maintain({ on: true }, support)).status).toBe(403);
    expect((await as(support, 'GET', 'platform/notices')).status).toBe(200);
    expect((await maintain({ on: true, autoEnd: true })).status).toBe(400);
    expect((await maintain({ on: true, endsAt: at(-HOUR) })).status).toBe(400);
    expect((await maintain({ on: true, startsAt: at(HOUR), endsAt: at(1) })).status).toBe(400);
    await maintain({ on: true });
    const log = (await as<PlatformAuditPage>(owner, 'GET', 'platform/audit?area=system')).body;
    expect(log.items[0]).toMatchObject({
      action: 'platform.system_maintenance_changed',
      metadata: { before: { on: false }, after: { on: true } },
    });
  });
});

describe('copy protection', () => {
  it('is on by default, switched by system admins only, told at once and recorded', async () => {
    const on = async () =>
      (await as<SystemStatus>(null, 'GET', 'system/status')).body.copyProtection;
    expect(await on()).toBe(true);
    const put = (who: Session, body: unknown) => as(who, 'PUT', 'platform/copy-protection', body);
    expect((await put(acme, { on: false })).status).toBe(403);
    expect((await put(support, { on: false })).status).toBe(403);
    expect((await put(owner, {})).status).toBe(400);
    expect(await on()).toBe(true);

    const a = await connect(h, acme.accessToken);
    try {
      const heard = new Promise<SystemChangedEvent>((r) => a.once('system:changed', r));
      expect((await put(owner, { on: false })).body).toEqual({ on: false });
      expect(await heard).toEqual({ copyProtection: false });
    } finally {
      a.close();
    }
    expect(await on()).toBe(false);
    const mine = (await as<SystemNotices>(acme, 'GET', 'system/notices')).body;
    expect(mine.copyProtection).toBe(false);
    const log = (await as<PlatformAuditPage>(owner, 'GET', 'platform/audit?area=system')).body;
    expect(log.items[0]).toMatchObject({
      action: 'platform.system_copy_protection_changed',
      metadata: { before: { on: true }, after: { on: false } },
    });
    expect((await put(owner, { on: true })).status).toBe(200);
    expect(await on()).toBe(true);
  });
});

describe('announcements', () => {
  it('reach only the people they are for, in their time', async () => {
    await announce({ title: 'All' });
    await announce({ title: 'Work', audience: 'work' });
    await announce({ title: 'Personal', audience: 'personal' });
    await announce({ title: 'Beta', audience: 'workspaces', tenantIds: [beta.tenant.tenantId] });
    await announce({ title: 'Over soon', endsAt: at(400) });
    await announce({ title: 'Next week', startsAt: at(7 * 24 * HOUR) });
    await new Promise((r) => setTimeout(r, 450));
    expect((await seen(acme)).sort()).toEqual(['All', 'Work']);
    expect((await seen(beta)).sort()).toEqual(['All', 'Beta', 'Work']);
  });

  it('closed by a person stays closed for that person only, until the text changes', async () => {
    const id = (await announce()).body.announcements[0]!.id;
    const firm = (await announce({ title: 'Must see', dismissible: false })).body.announcements[0]!;
    // Closing works during maintenance.
    await maintain({ on: true });
    expect((await as(acme, 'POST', `system/announcements/${id}/dismiss`)).status).toBe(204);
    expect((await as(acme, 'POST', `system/announcements/${id}/dismiss`)).status).toBe(204);
    expect((await as(acme, 'POST', `system/announcements/${firm.id}/dismiss`)).status).toBe(404);
    expect(await seen(acme)).toEqual(['Must see']);
    expect(await seen(beta)).toEqual(['Must see', 'New: Vault']);
    const change = (x: Partial<AnnouncementInput>) =>
      as<ConsoleNotices>(owner, 'PUT', `platform/notices/announcements/${id}`, news(x));
    const v = (await change({ tone: 'success' })).body;
    expect(v.announcements.find((a) => a.id === id)?.dismissed).toBe(1);
    expect(await seen(acme)).toEqual(['Must see']);
    await change({ text: 'Now with folders.' });
    expect(await seen(acme)).toEqual(['Must see', 'New: Vault']);
  });

  it('is checked, for the right admins only, and recorded', async () => {
    const path = 'platform/notices/announcements';
    for (const s of [acme, support]) expect((await as(s, 'POST', path, news())).status).toBe(403);
    expect((await announce({ link: 'javascript:alert(1)' })).status).toBe(400);
    expect((await announce({ link: 'http://plain.example' })).status).toBe(400);
    expect((await announce({ audience: 'workspaces' })).status).toBe(400);
    expect((await announce({ title: ' ' })).status).toBe(400);
    const id = (await announce({ link: 'https://sampconnect.example/news' })).body.announcements[0]!
      .id;
    expect((await as(support, 'DELETE', `${path}/${id}`)).status).toBe(403);
    expect((await as(owner, 'DELETE', `${path}/${id}`)).status).toBe(200);
    expect(await seen(acme)).toEqual([]);
    const log = (await as<PlatformAuditPage>(owner, 'GET', 'platform/audit?area=system')).body;
    expect(log.items.slice(0, 2).map((i) => i.action)).toEqual([
      'platform.system_announcement_deleted',
      'platform.system_announcement_created',
    ]);
  });
});
