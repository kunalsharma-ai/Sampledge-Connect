import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PlatformHealthHistory, Session } from '@sampledge/contracts';
import {
  HealthHistoryService,
  availability,
  percentile,
} from '../src/health/health-history.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { runJob } from '../src/health/jobs.js';
import { BUCKETS, Metrics } from '../src/health/metrics.js';
import { api, grantPlatformRole, registerTenant, startHarness, type Harness } from './harness.js';

/** System health over time in the console (docs/monitoring.md). */
const HOUR = 3_600_000;
let h: Harness;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let owner: Session;
let health: HealthHistoryService;
let metrics: Metrics;

const read = (range: string, s: Session = owner) =>
  api<PlatformHealthHistory>(h, 'GET', `/v1/platform/health/history?range=${range}`, {
    token: s.accessToken,
  });

beforeAll(async () => {
  h = await startHarness();
  acme = await registerTenant(h, 'Acme Research');
  owner = { ...(await registerTenant(h, 'HQ')).session };
  await grantPlatformRole(h, owner, 'owner');
  health = h.app.get(HealthHistoryService);
  metrics = h.app.get(Metrics);
}, 60_000);

afterAll(async () => {
  await h?.close();
});

describe('figures', () => {
  it('reads times from the bands and never invents one', () => {
    const bands = [...BUCKETS.map(() => 0), 0];
    expect(percentile(bands, 0.95)).toBeNull();
    bands[2] = 100; // 25 to 50 ms
    expect(percentile(bands, 0.5)).toBe(38);
    bands[9] = 100; // slower than everything we measure
    expect(percentile(bands, 0.95)).toBe(5000);
  });

  it('counts the minutes without a mark as down, from the first mark on', () => {
    const at = new Date('2026-12-24T10:00:00Z');
    const now = at.getTime() + 10 * 60_000 + 30_000;
    const up = Object.fromEntries([2, 3, 4, 7, 8, 9].map((m) => [m, true as const]));
    expect(availability([{ at, up, cacheDown: { 4: true } }], at.getTime(), now)).toEqual({
      percent: 75,
      downMinutes: 2,
      cacheDownMinutes: 1,
    });
    expect(availability([], at.getTime(), now).percent).toBeNull();
    // Just started: nothing to hold against it yet.
    expect(availability([{ at, up: { 10: true } }], at.getTime(), now).percent).toBe(100);
  });
});

describe('system health history', () => {
  it('is for console admins only', async () => {
    expect((await read('24h', acme.session)).status).toBe(403);
    expect((await read('1y')).status).toBe(400);
  });

  it('adds up what the servers counted, across saves, and puts failing parts first', async () => {
    metrics.drain();
    await api(h, 'GET', '/v1/tasks', { token: acme.session.accessToken });
    await api(h, 'GET', '/v1/no-such-address', { token: acme.session.accessToken });
    await health.save();
    for (let i = 0; i < 30; i++) metrics.tally('calendar', 0.02, i < 6);
    for (let i = 0; i < 30; i++) metrics.tally('contacts', 2, false);
    metrics.clientError('phone', 'render');
    await runJob('test.broken', async () => {
      throw new Error('no');
    });
    await health.save();
    const { status, body } = await read('24h');
    expect(status).toBe(200);
    expect(body.series).toHaveLength(24);
    expect(body.series.at(-1)!.requests).toBe(body.totals.requests);
    expect(body.modules.slice(0, 2).map((m) => [m.id, m.state, m.errors])).toEqual([
      ['calendar', 'failing', 6],
      ['contacts', 'slow', 0],
    ]);
    expect(body.modules.find((m) => m.id === 'work')?.requests).toBe(1);
    expect(body.totals.requests).toBe(body.modules.reduce((n, m) => n + m.requests, 0));
    expect(body.failedJobs).toContainEqual({ job: 'test.broken', failures: 1 });
    expect(body.appErrors).toEqual({ web: 0, phone: 1, desktop: 0 });
    expect(body.availability.percent).toBe(100);
    // Nothing was recorded a day earlier, so there is nothing to compare with.
    expect(body.before).toBeNull();
  });

  it('compares with the stretch before once there is one', async () => {
    const now = Date.now();
    metrics.drain();
    for (let i = 0; i < 40; i++) metrics.tally('calendar', 0.02, false);
    await health.save(now - 30 * HOUR);
    await health.save(now - 49 * HOUR);
    const { body } = await read('24h');
    expect(body.before?.requests).toBe(40);
    expect(body.modules.find((m) => m.id === 'calendar')?.before?.errors).toBe(0);
    // Two days are 8 of the week's 28 six-hour steps; all of it is in the totals.
    const week = (await read('7d')).body;
    expect(week.series).toHaveLength(28);
    expect(week.totals.requests).toBeGreaterThanOrEqual(body.totals.requests + 40);
  });

  it('keeps the counts when the database is away', async () => {
    metrics.drain();
    metrics.tally('contacts', 0.02, false);
    const real = h.app.get(HealthHistoryService);
    const hours = Object.getOwnPropertyDescriptor(HealthHistoryService.prototype, 'hours')!;
    Object.defineProperty(real, 'hours', {
      configurable: true,
      get: () => ({ bulkWrite: async () => Promise.reject(new Error('away')) }),
    });
    await expect(real.save()).rejects.toThrow('away');
    Object.defineProperty(real, 'hours', { ...hours, configurable: true });
    expect(metrics.drain().tallies.get('contacts')?.requests).toBe(1);
  });

  it("counts a day's use without the console's own people, and holds no names or text", async () => {
    await health.countDays();
    const { body } = await read('24h');
    expect(body.days).toHaveLength(30);
    const today = body.days.at(-1)!;
    // Acme's owner and the HQ workspace's owner; the console account isn't a user of the app.
    expect(today.people).toBe(2);
    expect(today.people30).toBe(2);
    // Days before counting began can't know who was there.
    expect(body.days.at(-2)!.people).toBeNull();
    const kept = JSON.stringify([
      await h.app.get(TenantDb).raw.collection('platform_health_hours').find().toArray(),
      await h.app.get(TenantDb).raw.collection('platform_health_days').find().toArray(),
    ]);
    expect(kept).not.toContain(acme.session.user.userId);
    expect(kept).not.toContain(acme.session.user.displayName);
  });
});
