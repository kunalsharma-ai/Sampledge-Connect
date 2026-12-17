import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import type { Session } from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * App-wide stability audit (docs/monitoring.md): background sweeps read through indexes,
 * the network account can open the rewards wallet, and screen errors reach monitoring.
 */
let h: Harness;
let owner: Session;
let net: Session;
let mongo: MongoClient;
let db: Db;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  const ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  net = (
    await api<Session>(h, 'POST', '/v1/network/link', {
      token: ravi.accessToken,
      body: { device: device() },
    })
  ).body;
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
});
afterAll(async () => {
  await mongo.close();
  await h.close();
});

/** The stage names of a query plan, flattened. */
function stages(plan: unknown): string[] {
  return JSON.stringify(plan).match(/"stage":"[A-Z_]+"/g) ?? [];
}

describe('background sweeps use indexes, not whole-collection reads', () => {
  const now = new Date();
  const cases: [string, Record<string, unknown>, string?][] = [
    [
      'messages',
      { 'metadata.expiresAt': { $type: 'string', $lte: now.toISOString() }, deletedAt: null },
    ],
    ['users', { 'userStatus.expiresAt': { $lte: now } }],
    ['calls', { recording: { $type: 'object' }, 'recording.startedAt': { $type: 'date' } }],
    ['call_records', { session: { $type: 'object' } }, 'sessions'],
    ['call_notes', { remindedAt: null, remindAt: { $type: 'date', $lte: now }, deletedAt: null }],
    ['game_matches', { state: 'settling', at: { $lt: now } }],
    [
      'external_conversations',
      { slaDueAt: { $type: 'date', $lte: now }, slaBreachedAt: null, status: { $in: ['open'] } },
    ],
    ['external_conversations', { status: 'snoozed', snoozedUntil: { $lte: now } }],
    [
      'tasks',
      {
        status: { $in: ['open', 'in_progress'] },
        archivedAt: null,
        reminderMinutes: { $gte: 0 },
        dueAt: { $type: 'date', $gt: now },
      },
    ],
    ['audit_logs', { sealed: false, tenantId: { $type: 'string' } }],
  ];
  for (const [col, filter, hint] of cases)
    it(`${col} ${Object.keys(filter).join(', ')}`, async () => {
      const cursor = db.collection(col).find(filter);
      if (hint) cursor.hint(hint);
      const plan = (await cursor.explain()) as { queryPlanner: { winningPlan: unknown } };
      const s = stages(plan.queryPlanner.winningPlan);
      expect(s.join(',')).toContain('IXSCAN');
      expect(s.join(',')).not.toContain('COLLSCAN');
    });
});

describe('network account', () => {
  it('opens the rewards wallet (was 403 on Streaks)', async () => {
    const r = await api(h, 'GET', '/v1/rewards/summary', { token: net.accessToken });
    expect(r.status).toBe(200);
  });
  it('is still refused organization-only routes', async () => {
    const r = await api(h, 'GET', '/v1/search/recent', { token: net.accessToken });
    expect(r.status).toBe(403);
  });
});

describe('screen error reports', () => {
  it('accepts a short report from a signed-in person', async () => {
    const r = await api(h, 'POST', '/v1/client-errors', {
      token: owner.accessToken,
      body: {
        app: 'web',
        kind: 'render',
        message: 'TypeError: x is undefined',
        where: '/app?s=tasks',
      },
    });
    expect(r.status).toBe(204);
    const n = await api(h, 'POST', '/v1/client-errors', {
      token: net.accessToken,
      body: { app: 'web', kind: 'promise', message: 'Error: y' },
    });
    expect(n.status).toBe(204);
  });
  it('refuses anonymous and oversized reports', async () => {
    const anon = await api(h, 'POST', '/v1/client-errors', {
      body: { app: 'web', kind: 'render', message: 'x' },
    });
    expect(anon.status).toBe(401);
    const big = await api(h, 'POST', '/v1/client-errors', {
      token: owner.accessToken,
      body: { app: 'web', kind: 'render', message: 'x'.repeat(1000) },
    });
    expect(big.status).toBe(400);
  });
});
