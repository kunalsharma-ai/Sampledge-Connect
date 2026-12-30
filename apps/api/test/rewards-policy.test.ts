import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import {
  REDEEMABLE_ITEMS,
  REWARDS_POLICY_TEXT,
  uuidv7,
  type RedeemResult,
  type RewardTxnPage,
  type RewardsSummary,
  type Session,
} from '@sampledge/contracts';
import { StreaksService } from '../src/streaks/streaks.service.js';
import { api, registerTenant, startHarness, type Harness } from './harness.js';

/** Points stay in SampConnect and are no money (docs/streaks.md → What points are for). */
let h: Harness;
let me: Session;
let mongo: MongoClient;
const call = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: me.accessToken, body });

beforeAll(async () => {
  h = await startHarness();
  me = (await registerTenant(h)).session;
  mongo = await MongoClient.connect(h.mongoUrl);
});
afterAll(async () => {
  await mongo.close();
  await h.close();
});

it('refuses every address that would take rewards out, signed in or not', async () => {
  for (const [method, path] of [
    ['POST', '/v1/rewards/redeem'],
    ['POST', '/v1/rewards/withdraw'],
    ['POST', '/v1/rewards/transfer'],
    ['PUT', '/v1/points/convert'],
    ['GET', '/v1/games/cashout'],
    ['POST', '/v1/panel-network/admin/payouts'],
  ] as const)
    for (const token of [me.accessToken, undefined]) {
      const r = await api<{ error: { code: string; message: string } }>(h, method, path, {
        token,
        ...(method === 'GET' ? {} : { body: { amount: 100 } }),
      });
      expect(r.status, `${method} ${path}`).toBe(403);
      expect(r.body.error.message).toBe(REWARDS_POLICY_TEXT);
    }
});

it('keeps points and survey rewards apart: the database takes no other ledger', async () => {
  await h.app
    .get(StreaksService)
    .track(me.tenant.tenantId, me.user.userId, { kind: 'status', key: uuidv7() });
  const ledger = mongo.db(h.dbName).collection('reward_ledger');
  await expect.poll(() => ledger.countDocuments({ userId: me.user.userId })).toBeGreaterThan(0);
  const item = REDEEMABLE_ITEMS[0]!;
  await mongo
    .db(h.dbName)
    .collection('reward_profiles')
    .updateOne({ userId: me.user.userId }, { $inc: { xp: item.unlock.points } });
  const used = await call<RedeemResult>('POST', '/v1/rewards/unlock', {
    clientId: uuidv7(),
    item: item.id,
  });
  expect(used.body.status).toBe('completed');
  expect(await ledger.countDocuments({ ledger: { $ne: 'engagement' } })).toBe(0);
  const summary = await call<RewardsSummary>('GET', '/v1/rewards/summary');
  expect(summary.body).toMatchObject({ ledger: 'engagement' });
  const rows = await call<RewardTxnPage>('GET', '/v1/rewards/transactions');
  expect(rows.body.items.length).toBeGreaterThan(1);
  for (const x of rows.body.items) expect(x.ledger).toBe('engagement');

  const row = (await ledger.findOne({ userId: me.user.userId }))!;
  for (const bad of [{ ledger: 'survey' }]) {
    await expect(ledger.updateOne({ _id: row._id }, { $set: bad })).rejects.toThrow(/validation/i);
    const { _id, ...rest } = row;
    await expect(ledger.insertOne({ ...rest, key: uuidv7(), ...bad })).rejects.toThrow(
      /validation/i,
    );
  }
});

it('unlocks nothing that is not part of the app', async () => {
  for (const item of ['cash', 'gift-card-50', 'survey-points']) {
    const r = await call('POST', '/v1/rewards/unlock', { clientId: uuidv7(), item });
    expect(r.status).toBe(400);
  }
});

it('has no line of code that gives points to a panel, a partner or another app', () => {
  const src = join(import.meta.dirname, '../src');
  for (const dir of ['panel-network', 'partner', 'client-apps', 'applications', 'integration-hub'])
    for (const f of readdirSync(join(src, dir), { recursive: true }) as string[]) {
      // Joining two accounts of one person inside SampConnect keeps their own points.
      if (!f.endsWith('.ts') || f === 'org-merge.ts') continue;
      const text = readFileSync(join(src, dir, f), 'utf8');
      expect(text, `${dir}/${f}`).not.toMatch(/reward_ledger|reward_profiles|availablePoints/);
    }
});
