import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import type { ConsoleSetupStatus, PlatformMe } from '@sampledge/contracts';
import { api, device, startHarness, type Harness } from './harness.js';

/** First console admin from the browser (docs/super-admin.md → The first console admin). */
let h: Harness;
let mongo: MongoClient;
const CODE = 'ABCD-EFGH-JKMN-PQRS';
const PASSWORD = 'Console setup password 1!';

/** The real code is only printed in the API log; tests put a known one in its place. */
async function useKnownCode(expiresAt = new Date(Date.now() + 60_000)) {
  await mongo
    .db(h.dbName)
    .collection<{ _id: string }>('console_setup')
    .updateOne(
      { _id: 'first-admin' },
      {
        $set: {
          codeHash: createHash('sha256').update(CODE.replace(/-/g, '')).digest('hex'),
          expiresAt,
          usedAt: null,
        },
      },
      { upsert: true },
    );
}

beforeAll(async () => {
  h = await startHarness();
  mongo = await MongoClient.connect(h.mongoUrl);
});
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

describe('console setup page', () => {
  it('is open while no Super admin exists, and issued a code at start-up', async () => {
    const s = await api<ConsoleSetupStatus>(h, 'GET', '/v1/console/setup');
    expect(s.status).toBe(200);
    expect(s.body.needed).toBe(true);
    const doc = await mongo.db(h.dbName).collection('console_setup').findOne({});
    expect(doc?.codeHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses a wrong or expired code and a weak password', async () => {
    await useKnownCode();
    const body = { name: 'Kunal', email: 'kunal@sampconnect.test', password: PASSWORD };
    const wrong = await api(h, 'POST', '/v1/console/setup', {
      body: { ...body, setupCode: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' },
    });
    expect(wrong.status).toBe(403);
    const weak = await api(h, 'POST', '/v1/console/setup', {
      body: { ...body, setupCode: CODE, password: 'short' },
    });
    expect(weak.status).toBe(400);
    await useKnownCode(new Date(Date.now() - 1000));
    const expired = await api(h, 'POST', '/v1/console/setup', {
      body: { ...body, setupCode: CODE },
    });
    expect(expired.status).toBe(403);
  });

  it('creates the first Super admin once; sign-in then requires two-step', async () => {
    await useKnownCode();
    const created = await api(h, 'POST', '/v1/console/setup', {
      body: {
        setupCode: CODE.toLowerCase(),
        name: 'Kunal',
        email: 'Kunal@SampConnect.test',
        password: PASSWORD,
      },
    });
    expect(created.status).toBe(201);

    const after = await api<ConsoleSetupStatus>(h, 'GET', '/v1/console/setup');
    expect(after.body.needed).toBe(false);

    // Closed for good, even with the same code.
    await useKnownCode();
    const again = await api(h, 'POST', '/v1/console/setup', {
      body: { setupCode: CODE, name: 'Eve', email: 'eve@evil.test', password: PASSWORD },
    });
    expect(again.status).toBe(409);

    // Console sign-in works; app sign-in doesn't; every console action waits for two-step.
    const login = await api<{ accessToken: string }>(h, 'POST', '/v1/auth/login', {
      body: {
        console: true,
        email: 'kunal@sampconnect.test',
        password: PASSWORD,
        device: device(),
      },
    });
    expect(login.status).toBe(200);
    const me = await api<PlatformMe>(h, 'GET', '/v1/platform/me', {
      token: login.body.accessToken,
    });
    expect(me.status).toBe(200);
    expect(me.body.role).toBe('owner');
    expect(me.body.twoStepRequired).toBe(true);
    const orgs = await api(h, 'GET', '/v1/platform/orgs', { token: login.body.accessToken });
    expect(orgs.status).toBe(403);

    const app = await api(h, 'POST', '/v1/auth/login', {
      body: { email: 'kunal@sampconnect.test', password: PASSWORD, device: device() },
    });
    expect(app.status).not.toBe(200);

    // Recorded in the console audit log.
    const audit = await mongo
      .db(h.dbName)
      .collection('platform_audit')
      .findOne({ action: 'platform.admin_setup' });
    expect(audit?.actor?.email).toBe('kunal@sampconnect.test');
  });
});
