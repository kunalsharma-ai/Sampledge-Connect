import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_HEALTH_ALERT_SETTINGS,
  type HealthAlertSettings,
  type HealthAlertsView,
  type PlatformAuditPage,
  type Session,
} from '@sampledge/contracts';
import { HealthAlertsService, gaps } from '../src/health/health-alerts.service.js';
import { HealthHistoryService } from '../src/health/health-history.service.js';
import { Metrics } from '../src/health/metrics.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { MailerService, type OutgoingMail } from '../src/mail/mailer.service.js';
import { api, grantPlatformRole, registerTenant, startHarness, type Harness } from './harness.js';

/** Health alerts to console admins (docs/monitoring.md → Health alerts). */
const MIN = 60_000;
let h: Harness;
let owner: Session;
let support: Session;
let acme: Session;
let alerts: HealthAlertsService;
let history: HealthHistoryService;
let metrics: Metrics;
const mails: OutgoingMail[] = [];
let failMail = false;
let now = Date.now();

const as = <T = HealthAlertsView>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/platform/health/alerts${path}`, { token: s.accessToken, body });
const settings = (x: Partial<HealthAlertSettings>): HealthAlertSettings => ({
  ...DEFAULT_HEALTH_ALERT_SETTINGS,
  ...x,
});
/** `n` calls requests, `bad` of them failed, saved and checked at `now`. */
const pass = async (n = 0, bad = 0) => {
  metrics.drain();
  for (let i = 0; i < n; i++) metrics.tally('calls', 0.02, i < bad);
  await history.save(now);
  await alerts.check(now);
};

beforeAll(async () => {
  h = await startHarness();
  acme = (await registerTenant(h, 'Acme Research')).session;
  owner = { ...(await registerTenant(h, 'HQ')).session };
  support = { ...(await registerTenant(h, 'Help')).session };
  await grantPlatformRole(h, owner, 'owner');
  await grantPlatformRole(h, support, 'support');
  alerts = h.app.get(HealthAlertsService);
  history = h.app.get(HealthHistoryService);
  metrics = h.app.get(Metrics);
  const mailer = h.app.get(MailerService);
  vi.spyOn(mailer, 'enabled').mockResolvedValue(true);
  vi.spyOn(mailer, 'send').mockImplementation(async (_t, m) => {
    if (failMail) throw new Error('refused');
    mails.push(m);
  });
}, 60_000);

beforeEach(async () => {
  mails.length = 0;
  failMail = false;
  const raw = h.app.get(TenantDb).raw;
  for (const c of ['hours', 'recent', 'alerts'])
    await raw.collection(`platform_health_${c}`).deleteMany({});
  await raw.collection('platform_settings').deleteMany({});
  now = Date.now();
});

afterAll(async () => {
  await h?.close();
});

describe('health alerts', () => {
  it('finds interruptions between signs of life only', () => {
    const at = new Date('2026-12-24T10:00:00Z');
    const up = Object.fromEntries([1, 2, 9, 10].map((m) => [m, true as const]));
    expect(gaps([{ at, up }], 5)).toEqual([
      { from: at.getTime() + 3 * MIN, to: at.getTime() + 9 * MIN, minutes: 6 },
    ]);
    expect(gaps([{ at, up }], 7)).toEqual([]);
    expect(gaps([], 2)).toEqual([]);
  });

  it('emails the admins once when a part fails, and once when it is over', async () => {
    // Time jumps in this test, which would count as interruptions.
    const { rules } = DEFAULT_HEALTH_ALERT_SETTINGS;
    await as(owner, 'PUT', '', settings({ rules: { ...rules, down: { on: false, limit: 5 } } }));
    await pass(100, 20);
    expect(mails).toHaveLength(1); // the Super admin; Support only reads
    expect(mails[0]!.to.email).toBe(owner.user.email);
    expect(mails[0]!.subject).toBe('SampConnect problem: Calls: 20% of requests failed (limit 5%)');
    now += MIN;
    await Promise.all([alerts.check(now), alerts.check(now)]);
    expect(mails).toHaveLength(1);
    expect((await as(support, 'GET', '')).body.open).toMatchObject([
      { kind: 'errors', subject: 'calls', worst: 20, emailed: 1 },
    ]);

    now += 30 * MIN; // the bad minutes are out of the window
    await pass(100, 0);
    expect(mails).toHaveLength(1);
    now += 5 * MIN;
    await pass(100, 0);
    expect(mails).toHaveLength(1); // not sure yet
    now += 6 * MIN;
    await pass(100, 0);
    expect(mails[1]!.subject).toBe('Over: Calls: 20% of requests failed (limit 5%)');
    const { body } = await as(owner, 'GET', '');
    expect(body.open).toEqual([]);
    expect(body.past).toHaveLength(1);

    // Back within the hour: the same problem again, without another email.
    now += 10 * MIN;
    await pass(100, 40);
    expect(mails).toHaveLength(2);
    expect((await as(owner, 'GET', '')).body.open).toHaveLength(1);
  });

  it('two servers finding the same problem at once send one email', async () => {
    metrics.drain();
    for (let i = 0; i < 100; i++) metrics.tally('calls', 0.02, i < 50);
    await history.save(now);
    await Promise.all([1, 2, 3, 4].map(() => alerts.check(now)));
    expect(mails).toHaveLength(1);
  });

  it('says nothing about a handful of requests', async () => {
    await pass(10, 10);
    expect(mails).toHaveLength(0);
  });

  it('tells about an interruption once, after it', async () => {
    now = Math.floor(now / 3_600_000) * 3_600_000 + 30 * MIN;
    await history.save(now - 12 * MIN);
    await history.save(now);
    await alerts.check(now);
    await alerts.check(now + MIN);
    expect(mails.map((m) => m.subject)).toEqual([
      'SampConnect problem: SampConnect was unavailable for 11 min (limit 5 min)',
    ]);
    expect((await as(owner, 'GET', '')).body.past[0]).toMatchObject({ kind: 'down', open: false });
  });

  it('follows the rules and people set in the console', async () => {
    const supportId = support.user.userId;
    const r = await as(
      owner,
      'PUT',
      '',
      settings({
        recipients: [supportId, 'someone-gone'],
        rules: { ...DEFAULT_HEALTH_ALERT_SETTINGS.rules, errors: { on: true, limit: 50 } },
      }),
    );
    expect(r.status).toBe(200);
    expect(r.body.settings.recipients).toEqual([supportId]);
    await pass(100, 20);
    expect(mails).toHaveLength(0);
    await pass(100, 90);
    expect(mails.map((m) => m.to.email)).toEqual([support.user.email]);

    // Off: what was open is closed quietly.
    await as(owner, 'PUT', '', settings({ on: false }));
    expect((await as(owner, 'GET', '')).body.open).toEqual([]);
    await pass(100, 90);
    expect(mails).toHaveLength(1);

    const log = await api<PlatformAuditPage>(h, 'GET', '/v1/platform/audit?area=system', {
      token: owner.accessToken,
    });
    expect(log.body.items[0]).toMatchObject({
      action: 'platform.system_health_alerts_changed',
      area: 'system',
    });
  });

  it('a mail server that refuses does not stop the watching', async () => {
    failMail = true;
    await pass(100, 90);
    expect((await as(owner, 'GET', '')).body.open[0]!.emailed).toBe(0);
  });

  it('only admins who run the platform change it or take a problem on', async () => {
    await pass(100, 90);
    const id = (await as(owner, 'GET', '')).body.open[0]!.id;
    for (const [method, path, body] of [
      ['PUT', '', settings({ on: false })],
      ['POST', `/${id}/take`, undefined],
      ['POST', '/test', undefined],
    ] as const) {
      expect((await as(support, method, path, body)).status).toBe(403);
      expect((await as(acme, method, path, body)).status).toBe(403);
    }
    expect((await as(acme, 'GET', '')).status).toBe(403);
    const taken = await as(owner, 'POST', `/${id}/take`);
    expect(taken.body.open[0]!.takenBy?.name).toBe(owner.user.displayName);
    expect((await as(owner, 'POST', '/nope/take')).status).toBe(404);
    expect((await as(owner, 'PUT', '', { ...settings({}), windowMinutes: 1 })).status).toBe(400);
  });

  it('sends an example email to yourself', async () => {
    const r = await as<{ sentTo: string }>(owner, 'POST', '/test');
    expect(r.body.sentTo).toBe(owner.user.email);
    expect(mails[0]!.subject).toMatch(/^Example: /);
    expect(mails[0]!.text).toContain('Nothing is wrong');
  });
});
