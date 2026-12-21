import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import type { ConsoleSetupStatus, PlatformMe } from '@sampledge/contracts';
import { oneTimeCodeHash } from '../src/auth/one-time-code.js';
import { ConsoleSetupService } from '../src/platform/console-setup.service.js';
import { api, device, startHarness, type Harness } from './harness.js';

/** First console admin from the browser (docs/super-admin.md → The first console admin). */
let h: Harness;
let mongo: MongoClient;
const CODE = 'ABCD-EFGH-JKMN-PQRS';
const PASSWORD = 'Console setup password 1!';

/** Moves the API's start time so the no-code window is open (true) or long closed (false). */
function window(open: boolean) {
  h.app.get(ConsoleSetupService).startedAt = open ? Date.now() : 0;
}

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

const EMAIL_CODE = '482913';

/** "Send code" prints the 6-digit code in the log (no email here); tests swap in a known one. */
async function sendKnownEmailCode(email: string, extra: Record<string, unknown> = {}) {
  const sent = await api<{ sentTo: string }>(h, 'POST', '/v1/console/setup/code', {
    body: { name: 'Kunal', email, ...extra },
  });
  expect(sent.status).toBe(200);
  expect(sent.body.sentTo).toBe('log');
  await mongo
    .db(h.dbName)
    .collection<{ _id: string }>('console_setup')
    .updateOne(
      { _id: 'first-admin' },
      {
        $set: {
          'verify.codeHash': oneTimeCodeHash(`console-setup:${email}`, EMAIL_CODE),
          // Lets the next "Send code" in the same test go out at once.
          'verify.sentAt': new Date(0),
        },
      },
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
    // Just started: no code needed yet.
    expect(s.body.codeRequired).toBe(false);
    expect(Date.parse(s.body.openUntil!)).toBeGreaterThan(Date.now());
    const doc = await mongo.db(h.dbName).collection('console_setup').findOne({});
    expect(doc?.codeHash).toMatch(/^[0-9a-f]{64}$/);
    window(false);
    const later = await api<ConsoleSetupStatus>(h, 'GET', '/v1/console/setup');
    expect(later.body).toMatchObject({
      needed: true,
      codeRequired: true,
      openUntil: null,
      emailReady: false,
    });
  });

  it('after the no-code window, refuses a missing, wrong or expired code and a weak password', async () => {
    window(false);
    await useKnownCode();
    // Sending a one-time code needs the setup code too.
    const noSetup = await api(h, 'POST', '/v1/console/setup/code', {
      body: { name: 'Kunal', email: 'kunal@sampconnect.test' },
    });
    expect(noSetup.status).toBe(403);
    await sendKnownEmailCode('kunal@sampconnect.test', { setupCode: CODE });
    const body = {
      name: 'Kunal',
      email: 'kunal@sampconnect.test',
      password: PASSWORD,
      emailCode: EMAIL_CODE,
    };
    const wrong = await api(h, 'POST', '/v1/console/setup', {
      body: { ...body, setupCode: 'ZZZZ-ZZZZ-ZZZZ-ZZZZ' },
    });
    expect(wrong.status).toBe(403);
    const none = await api(h, 'POST', '/v1/console/setup', { body });
    expect(none.status).toBe(403);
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

  it('in the no-code window: a weak password is still refused', async () => {
    window(true);
    const weak = await api(h, 'POST', '/v1/console/setup', {
      body: {
        name: 'Kunal',
        email: 'kunal@sampconnect.test',
        password: 'short',
        emailCode: EMAIL_CODE,
      },
    });
    expect(weak.status).toBe(400);
  });

  it('needs the one-time code: missing, wrong, other email, expired, resend wait, 5 tries', async () => {
    window(true);
    const body = { name: 'Kunal', email: 'kunal@sampconnect.test', password: PASSWORD };
    // No code at all: refused by the contract.
    const none = await api(h, 'POST', '/v1/console/setup', { body });
    expect(none.status).toBe(400);
    await sendKnownEmailCode('kunal@sampconnect.test');
    // Resend straight away: wait 30 s.
    await mongo
      .db(h.dbName)
      .collection<{ _id: string }>('console_setup')
      .updateOne({ _id: 'first-admin' }, { $set: { 'verify.sentAt': new Date() } });
    const soon = await api(h, 'POST', '/v1/console/setup/code', {
      body: { name: 'Kunal', email: 'kunal@sampconnect.test' },
    });
    expect(soon.status).toBe(429);
    // The code was sent for another email: refused.
    const other = await api(h, 'POST', '/v1/console/setup', {
      body: { ...body, email: 'eve@evil.test', emailCode: EMAIL_CODE },
    });
    expect(other.status).toBe(403);
    // Expired.
    const coll = mongo.db(h.dbName).collection<{ _id: string }>('console_setup');
    await coll.updateOne(
      { _id: 'first-admin' },
      { $set: { 'verify.expiresAt': new Date(Date.now() - 1000), 'verify.sentAt': new Date(0) } },
    );
    const expired = await api(h, 'POST', '/v1/console/setup', {
      body: { ...body, emailCode: EMAIL_CODE },
    });
    expect(expired.status).toBe(403);
    expect(
      (expired.body as { error?: { details?: { reason?: string } } }).error?.details?.reason,
    ).toBe('setup_email_code_expired');
    // Five wrong tries throw the code away: even the right one fails after that.
    await sendKnownEmailCode('kunal@sampconnect.test');
    for (let i = 0; i < 5; i++) {
      const wrong = await api(h, 'POST', '/v1/console/setup', {
        body: { ...body, emailCode: '000000' },
      });
      expect(wrong.status).toBe(403);
    }
    const tooLate = await api(h, 'POST', '/v1/console/setup', {
      body: { ...body, emailCode: EMAIL_CODE },
    });
    expect(tooLate.status).toBe(403);
    const failed = await mongo
      .db(h.dbName)
      .collection('platform_audit')
      .countDocuments({ action: 'platform.admin_setup_code_failed' });
    expect(failed).toBeGreaterThanOrEqual(5);
  });

  it('creates the first Super admin once with the one-time code; the console opens without two-step', async () => {
    window(true);
    await sendKnownEmailCode('kunal@sampconnect.test');
    const created = await api(h, 'POST', '/v1/console/setup', {
      body: {
        name: 'Kunal',
        email: 'Kunal@SampConnect.test',
        password: PASSWORD,
        emailCode: '482 913',
      },
    });
    expect(created.status).toBe(201);
    // Single use: the code is gone.
    const doc = await mongo.db(h.dbName).collection('console_setup').findOne({});
    expect(doc?.verify).toBeNull();

    const after = await api<ConsoleSetupStatus>(h, 'GET', '/v1/console/setup');
    expect(after.body.needed).toBe(false);

    // Closed for good, with a code or in the window.
    await useKnownCode();
    const again = await api(h, 'POST', '/v1/console/setup', {
      body: {
        setupCode: CODE,
        name: 'Eve',
        email: 'eve@evil.test',
        password: PASSWORD,
        emailCode: EMAIL_CODE,
      },
    });
    expect(again.status).toBe(409);
    const noCode = await api(h, 'POST', '/v1/console/setup', {
      body: { name: 'Eve', email: 'eve@evil.test', password: PASSWORD, emailCode: EMAIL_CODE },
    });
    expect(noCode.status).toBe(409);
    const sendAgain = await api(h, 'POST', '/v1/console/setup/code', {
      body: { name: 'Eve', email: 'eve@evil.test' },
    });
    expect(sendAgain.status).toBe(409);

    // Console sign-in works; app sign-in doesn't; two-step is optional.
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
    expect(me.body.twoStepRequired).toBe(false);
    expect(me.body.twoStep).toBe(false);
    expect(me.body.permissions.length).toBeGreaterThan(0);
    const orgs = await api(h, 'GET', '/v1/platform/orgs', { token: login.body.accessToken });
    expect(orgs.status).toBe(200);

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
    expect(audit?.metadata?.withCode).toBe(false);
    expect(audit?.metadata?.oneTimeCode).toBe(true);
  });
});
