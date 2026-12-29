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

describe('exact lookups use their own index, not a read of the whole workspace', () => {
  const T = 'tenant';
  const cases: [string, string, Record<string, unknown>][] = [
    ['your chat with someone', 'conversations', { tenantId: T, dmKey: 'a:b' }],
    ['a group invite link', 'conversations', { tenantId: T, 'invite.code': 'x' }],
    ['a community chat', 'conversations', { tenantId: T, communityId: { $in: ['x', 'y'] } }],
    ['a meeting guest link', 'meetings', { 'guests.guestId': 'x' }],
    ['a call recording that finished', 'calls', { 'recording.egressId': 'x' }],
    ['an app signing in', 'applications', { 'oidc.clientId': 'x' }],
    ['a repeated task request', 'tasks', { tenantId: T, requestKey: 'x' }],
    ['a delivery report', 'marketing_sends', { providerMessageId: 'x' }],
    ['a panel opening Connect', 'panel_panels', { keyHash: 'x' }],
  ];
  it.each(cases)('%s', async (_name, collection, filter) => {
    const plan = await db.collection(collection).find(filter).explain('queryPlanner');
    const text = JSON.stringify(plan.queryPlanner.winningPlan);
    expect(text).toContain('_eq"');
    expect(stages(plan.queryPlanner.winningPlan)).not.toContain('"stage":"COLLSCAN"');
  });

  it('has no new index that exact lookups could never use', async () => {
    const readByType = [
      'messages.disappearing_due',
      'attachments.conversation_recordings',
      'attachments.recordings_by_age',
    ];
    const unusable: string[] = [];
    for (const c of await db.listCollections({ type: 'collection' }).toArray())
      if (!c.name.startsWith('system.'))
        for (const i of await db.collection(c.name).indexes())
          if (JSON.stringify(i.partialFilterExpression ?? {}).includes('"$type":"string"'))
            unusable.push(`${c.name}.${i.name}`);
    // Use `{ field: { $gt: '' } }` for new ones (docs/monitoring.md).
    expect(unusable.filter((x) => !readByType.includes(x))).toEqual([]);
  });

  it('still refuses a second chat for the same two people', async () => {
    const col = db.collection('conversations');
    const doc = (n: number) => ({ _id: `dup-${n}` as never, tenantId: T, dmKey: 'dup:key' });
    const raw = { bypassDocumentValidation: true };
    await col.insertOne(doc(1), raw);
    await expect(col.insertOne(doc(2), raw)).rejects.toMatchObject({ code: 11000 });
    await col.deleteOne({ _id: 'dup-1' as never });
  });
});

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
