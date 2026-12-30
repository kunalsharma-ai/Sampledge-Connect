import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mailboxOf, type Session } from '@sampledge/contracts';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { EmailKeys } from '../src/network/email-keys.service.js';
import { emailKeysMigration } from '../src/database/migrations/207-email-keys.js';
import { MONGO_DB } from '../src/database/database.module.js';
import type { Db } from 'mongodb';

/** One e-mail, one account in the Network (docs/network.md → One e-mail, one account). */
const PASSWORD = 'correct horse battery staple';
let h: Harness;
const signup = (email: string, name = 'Demo Person') =>
  api<Session & { error?: { code: string; message: string; details?: { reason?: string } } }>(
    h,
    'POST',
    '/v1/network/public/signup',
    { body: { displayName: name, email, password: PASSWORD, device: device() } },
  );

beforeAll(async () => {
  h = await startHarness();
}, 60_000);
afterAll(() => h?.close());

describe('the same mailbox', () => {
  it('has one spelling', () => {
    for (const e of [
      'Demo.Person@gmail.com',
      ' demoperson+x@googlemail.com ',
      'd.e.m.operson@GMAIL.com',
    ])
      expect(mailboxOf(e)).toBe('demoperson@gmail.com');
    // Dots mean something everywhere else.
    expect(mailboxOf('a.b+news@example.test')).toBe('a.b@example.test');
    expect(mailboxOf('+x@example.test')).toBe('+x@example.test');
    for (const e of ['x@panel.invalid', 'nothing', '@example.test', 'a@'])
      expect(mailboxOf(e)).toBe(null);
  });
});

describe('signing up', () => {
  it('refuses the same mailbox in another spelling and leaves nothing behind', async () => {
    expect((await signup('demo.one@gmail.com')).status).toBe(201);
    const net = await h.app.get(NetworkTenant).scoped();
    const before = await net.users.countDocuments({});
    for (const e of ['demo.one@gmail.com', 'demoone@gmail.com', 'Demo.One+2@googlemail.com']) {
      const r = await signup(e);
      expect(r.status, e).toBe(409);
      expect(r.body.error!.message).not.toMatch(/panel|t2o|mfr|mho|organi/i);
    }
    expect(await net.users.countDocuments({})).toBe(before);
  });
  it('lets one through when several arrive at the same moment', async () => {
    const all = await Promise.all(
      ['a+1', 'a+2', 'a+3', 'a', 'a+4'].map((x) => signup(`demo-race-${x}@example.test`)),
    );
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    const net = await h.app.get(NetworkTenant).scoped();
    expect(await net.users.countDocuments({ email: /^demo-race-/ })).toBe(1);
  });
  it('keeps the rule when the e-mail is changed, and frees the old one', async () => {
    const s = await signup('demo-old@example.test');
    expect((await signup('demo-other@example.test')).status).toBe(201);
    const change = (email: string) =>
      api(h, 'PUT', '/v1/me/email', {
        token: s.body.accessToken,
        body: { email, currentPassword: PASSWORD },
      });
    expect((await change('demo-other+x@example.test')).status).toBe(409);
    expect((await change('demo-old+tag@example.test')).status).toBe(200);
    expect((await signup('demo-old@example.test')).status).toBe(409);
    expect((await change('demo-new@example.test')).status).toBe(200);
    expect((await signup('demo-new+1@example.test')).status).toBe(409);
    expect((await signup('demo-old@example.test')).status).toBe(201);
  });
});

describe('a company login', () => {
  it('does not open a second profile next to a personal account with the same e-mail', async () => {
    const w = await registerTenant(h, 'Demo Company');
    const email = w.session.user.email!;
    const own = await signup(email.replace('@', '+me@'));
    expect(own.status).toBe(201);
    const link = await api<{ error: { details: { reason: string } } }>(
      h,
      'POST',
      '/v1/network/link',
      {
        token: w.session.accessToken,
        body: { device: device() },
      },
    );
    expect(link.status).toBe(409);
    expect(link.body.error.details.reason).toBe('same_person');
    const net = await h.app.get(NetworkTenant).scoped();
    expect(await net.network_profiles.countDocuments({ homeUserId: w.session.user.userId })).toBe(
      0,
    );
  });
});

describe('accounts from before', () => {
  it('are entered oldest first, the own sign-up before the company’s, and repeating changes nothing', async () => {
    const db = h.app.get<Db>(MONGO_DB);
    const net = await h.app.get(NetworkTenant).scoped();
    const a = await signup('demo-first@example.test');
    const b = await signup('demo-second@example.test');
    await net.network_profiles.updateOne(
      { userId: b.body.user.userId },
      { $set: { email: 'demo-first+b@example.test' } },
    );
    await db.collection('network_email_keys').deleteMany({});
    await emailKeysMigration.up(db);
    await emailKeysMigration.up(db);
    const keys = h.app.get(EmailKeys);
    const owner = await keys.owner(await keys.keyOf('demo.first@example.test'));
    expect(owner).toBe(null);
    expect((await keys.owner(await keys.keyOf('demo-first@example.test')))!.userId).toBe(
      a.body.user.userId,
    );
  });
});
