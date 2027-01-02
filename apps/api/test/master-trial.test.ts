import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Session } from '@sampledge/contracts';
import { AccountMailService } from '../src/mail/account-mail.service.js';
import { EntitlementsService } from '../src/entitlements/entitlements.service.js';
import { InvitationsService } from '../src/invitations/invitations.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { LISTS } from '../src/master/manifest.js';
import { signRequest } from '../src/master/signing.js';
import {
  trialSaveResultSchema,
  trialStartResultSchema,
  trialStatusSchema,
  type Row,
  type TrialSettings,
} from './master-contract/index.js';
import { api, grantPlatformRole, registerTenant, startHarness, type Harness } from './harness.js';

/** Free trials asked for on the website (docs/master-console.md → Free trials). */
const BASE = '/v1/master/v1';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const DAY = 86_400_000;
const READ = 'subscriptions.trial.read';
const WRITE = 'subscriptions.trial.write';
const START = 'clients.trial.write';

let h: Harness;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let boss: Session;
let smtp: SMTPServer;
const inbox: { to: string; raw: string }[] = [];

async function call<T>(
  method: 'GET' | 'POST',
  route: string,
  scope: string,
  body?: unknown,
  status = 200,
) {
  const path = BASE + route;
  const token = signRequest({
    privateKey,
    keyId: 'k_test',
    app: 'sampconnect',
    actor: { id: 'm1', name: 'Olive Owner' },
    scope,
    method,
    path: `/api${path}`,
    body: body === undefined ? '' : JSON.stringify(body),
  });
  const r = await api<T>(h, method, path, { token, ...(body === undefined ? {} : { body }) });
  expect(r.status, `${route}: ${JSON.stringify(r.body)}`).toBe(status);
  return r.body;
}
const status = async () => trialStatusSchema.parse(await call('GET', '/trial', READ));
const save = async (settings: Partial<TrialSettings>, baseVersion?: string) => {
  const now = await status();
  return trialSaveResultSchema.parse(
    await call('POST', '/trial', WRITE, {
      baseVersion: baseVersion ?? now.version,
      settings: { days: now.days, plan: now.plan, features: {}, limits: {}, ...settings },
    }),
  );
};
const visitor = (n: string, more: object = {}) => ({
  id: `req-${randomUUID()}`,
  company: `${n} Traders`,
  name: `${n} Rao`,
  email: `${n.toLowerCase()}@visitor.test`,
  phone: '+91 98765 43210',
  country: 'IN',
  source: 'sampledge.com',
  answers: {
    website: 'https://visitor.test',
    companySize: '1001+',
    designation: 'Buyer',
    industry: 7,
    terms: true,
  },
  ...more,
});
const start = async (v: object) =>
  trialStartResultSchema.parse(await call('POST', '/trial/start', START, v));
const mails = (to: string) => inbox.filter((m) => m.to === to);
const db = () => h.app.get(TenantDb).raw;
/** Every collection that still holds something of this email or organization. */
const traces = async (words: string[]) => {
  const out: string[] = [];
  for (const { name } of await db().listCollections({}, { nameOnly: true }).toArray())
    for (const d of await db().collection(name).find({}).toArray())
      if (words.some((w) => JSON.stringify(d).includes(w))) out.push(name);
  return [...new Set(out)];
};

beforeAll(async () => {
  smtp = new SMTPServer({
    authOptional: true,
    hideSTARTTLS: true,
    onData: (stream, s, cb) => {
      let raw = '';
      stream.on('data', (d: Buffer) => (raw += d.toString()));
      stream.on('end', () => {
        for (const r of s.envelope.rcptTo) inbox.push({ to: r.address, raw });
        cb();
      });
    },
  });
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  h = await startHarness({
    PUBLIC_WEB_URL: 'https://sc.example.test',
    MASTER_CONSOLE_KEYS: `k_test=${publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}`,
  });
  boss = (await registerTenant(h, 'SampConnect HQ')).session;
  acme = await registerTenant(h, 'Acme Research');
  await grantPlatformRole(h, boss, 'owner');
  await db()
    .collection<{ _id: string }>('billing_plans')
    .insertMany(
      [
        { _id: 'team', name: 'Team', seats: 20, sortOrder: 1, rules: {} },
        {
          _id: 'small',
          name: 'Small',
          seats: 5,
          sortOrder: 2,
          rules: { 'meetings.calls': { access: 'off', limits: [], allow: null } },
        },
      ].map(({ seats, ...p }) => ({
        ...p,
        description: '',
        currency: 'inr',
        monthlyPerSeat: 100,
        yearlyPerSeat: null,
        limits: { seats, storageGb: null, recordingHours: null },
        features: [],
        trialDays: 0,
        public: true,
        active: true,
        audience: 'workspace',
        updatedAt: new Date(),
        updatedBy: null,
      })),
    );
}, 120_000);
afterAll(async () => {
  await h?.close();
  smtp?.close();
});

describe('free trials', () => {
  it('starts nothing while email is not set up', async () => {
    const s = await status();
    expect(s.blocked).toMatch(/Email is not set up/);
    const v = visitor('Early');
    expect(await start(v)).toMatchObject({ outcome: 'refused' });
    expect(await traces([v.email])).toEqual([]);

    const e = await call<{ version: string }>('GET', '/email', 'settings.email.read');
    await call('POST', '/email', 'settings.email.write', {
      baseVersion: e.version,
      settings: {
        host: '127.0.0.1',
        port: (smtp.server.address() as AddressInfo).port,
        security: 'starttls',
        username: null,
        fromName: 'SampConnect',
        fromEmail: 'hello@sc.example.test',
        replyTo: null,
        automatic: { 'client.invitation': true },
      },
    });
    // The test server speaks no TLS; only SampConnect's own Console can choose that.
    const plain = await api(h, 'PUT', '/v1/platform/email', {
      token: boss.accessToken,
      body: { enabled: true, values: { security: 'none' } },
    });
    expect(plain.status, JSON.stringify(plain.body)).toBe(200);
    expect((await status()).blocked).toBeNull();
    const mail = h.app.get(AccountMailService);
    await mail.inviteNewClients(false);
    expect((await status()).blocked).toMatch(/switched off/);
    await mail.inviteNewClients(true);
  });

  it('makes the organization once, with its end date and one invitation', async () => {
    const v = visitor('Asha');
    // The same request twice at the same moment, and a third time later.
    const both = await Promise.all([start(v), start(v)]);
    const again = await start(v);
    expect(both[0]).toMatchObject({ outcome: 'started' });
    expect(both[1]).toEqual(both[0]);
    expect(again).toEqual(both[0]);
    if (again.outcome !== 'started') return;
    expect(Date.parse(again.endsAt!) - Date.now()).toBeGreaterThan(13.9 * DAY);
    expect(Date.parse(again.endsAt!) - Date.now()).toBeLessThan(14.1 * DAY);
    expect(await db().collection('users').countDocuments({ email: v.email })).toBe(1);
    await vi.waitFor(() => expect(mails(v.email)).toHaveLength(1), 10_000);

    const scope = LISTS.find((l) => l.resource === 'organisations')!.scope;
    const list = await call<{ items: Row[] }>('GET', '/organisations?q=Asha', scope);
    expect(list.items).toMatchObject([{ id: again.client.id, label: 'Asha Traders' }]);
    expect(
      await db().collection<{ _id: string }>('tenants').findOne({ _id: again.client.id }),
    ).toMatchObject({
      client: {
        website: 'https://visitor.test',
        size: '1000+',
        industry: null,
        country: 'IN',
        owner: { title: 'Buyer' },
      },
    });
    const log = await db()
      .collection('platform_audit')
      .findOne({ action: 'platform.org_trial_started' });
    expect(log).toMatchObject({
      actor: { name: 'Master Console: Olive Owner' },
      metadata: { source: 'sampledge.com' },
    });

    // The link in the email chooses the password, and the person is in.
    const body = mails(v.email)[0]!
      .raw.replace(/=\r?\n/g, '')
      .replace(/=3D/g, '=');
    const token = /activate#token=([\w-]+)/.exec(body)![1]!;
    const PW = 'correct horse battery 9';
    const done = await api(h, 'POST', '/v1/auth/invitation/accept', {
      body: { token, newPassword: PW },
    });
    expect(done.status, JSON.stringify(done.body)).toBeLessThan(300);

    // The same person asks again with another request: nothing happens.
    const users = await db().collection('users').find({ email: v.email }).toArray();
    expect(await start(visitor('Asha', { company: 'Another' }))).toMatchObject({
      outcome: 'exists',
    });
    expect(await db().collection('users').find({ email: v.email }).toArray()).toEqual(users);
    const invitations = { to: v.email, category: { $regex: '^invite' } };
    expect(await db().collection('email_deliveries').countDocuments(invitations)).toBe(1);
  }, 30_000);

  it('leaves existing accounts alone', async () => {
    const email = acme.session.user.email;
    const before = await db()
      .collection('users')
      .findOne({ email: email as string });
    expect(await start(visitor('Acme', { email }))).toMatchObject({ outcome: 'exists' });
    expect(
      await db()
        .collection('users')
        .findOne({ email: email as string }),
    ).toEqual(before);
  });

  it('lets one of two requests for one address through', async () => {
    const v = visitor('Twin');
    const path = `${BASE}/trial/start`;
    const go = (b: object) =>
      api<{ outcome?: string }>(h, 'POST', path, {
        token: signRequest({
          privateKey,
          keyId: 'k_test',
          app: 'sampconnect',
          actor: { id: 'm1', name: 'O' },
          scope: START,
          method: 'POST',
          path: `/api${path}`,
          body: JSON.stringify(b),
        }),
        body: b,
      });
    await Promise.all([go(v), go({ ...v, id: `req-${randomUUID()}` })]);
    expect(await db().collection('users').countDocuments({ email: v.email })).toBe(1);
  }, 30_000);

  it('leaves nothing behind after a failure halfway, and can be asked again', async () => {
    const v = visitor('Halfway');
    await save({ features: {}, limits: { storageGb: 4 } });
    const spy = vi
      .spyOn(h.app.get(InvitationsService), 'create')
      .mockImplementationOnce(
        InvitationsService.prototype.create.bind(h.app.get(InvitationsService)),
      )
      .mockRejectedValueOnce(new Error('The server stopped here'));
    await call('POST', '/trial/start', START, v, 500);
    spy.mockRestore();
    expect(
      (await traces([v.email, 'Halfway Traders'])).filter((c) => c !== 'platform_audit'),
    ).toEqual([]);
    expect(mails(v.email)).toHaveLength(0);
    expect(await start(v)).toMatchObject({ outcome: 'started' });
  }, 30_000);

  it('picks up a start whose server stopped', async () => {
    const v = visitor('Lost');
    await db()
      .collection<{ _id: string }>('master_trials')
      .insertOne({
        _id: v.id,
        startedAt: new Date(Date.now() - 10 * 60_000),
        slug: null,
        result: null,
      } as never);
    expect(await start(v)).toMatchObject({ outcome: 'started' });
  }, 30_000);

  it('gives the next trial what was chosen, and holds it to that', async () => {
    const before = await status();
    const wanted =
      before.features.find((f) => f.included && !f.fixed && f.key === 'messaging.chat') ??
      before.features.find((f) => f.included && !f.fixed)!;
    const off = before.features.find((f) => f.key === 'polls.create') ?? wanted;
    const r = await save({
      days: 30,
      features: { [off.key]: false },
      limits: { users: 3, storageGb: 2 },
    });
    expect(r, JSON.stringify(r.fields)).toMatchObject({
      outcome: 'applied',
      status: { days: 30, plan: 'team' },
    });
    expect(r.status.features.find((f) => f.key === off.key)!.included).toBe(false);
    expect(r.status.limits.map((l) => l.value)).toEqual([3, 2]);

    const got = await start(visitor('Chosen'));
    if (got.outcome !== 'started') throw new Error(got.outcome);
    const t = got.client.id;
    expect(Date.parse(got.endsAt!) - Date.now()).toBeGreaterThan(29.9 * DAY);
    const owner = (await db().collection('memberships').findOne({ tenantId: t, role: 'owner' }))!;
    const rules = h.app.get(EntitlementsService);
    const can = (tenantId: string, userId: string) =>
      rules.can({ tenantId, userId, role: 'owner' }, off.key);
    expect(await can(t, owner.userId as string)).toBe(false);
    const other = acme.session as Session;
    expect(await can(other.tenant.tenantId, other.user.userId)).toBe(true);
    expect(await db().collection('storage_policies').findOne({ tenantId: t })).toMatchObject({
      capacityBytes: 2 * 1024 ** 3,
    });
    expect(await db().collection<{ _id: string }>('tenants').findOne({ _id: t })).toMatchObject({
      limits: { userCapacity: 3 },
    });
  }, 30_000);

  it('refuses what does not fit, and an old version', async () => {
    const s = await status();
    expect(await save({ days: 7 }, 'old')).toMatchObject({ outcome: 'conflict' });
    const r = await save({
      plan: 'small',
      features: { nonsense: true },
      limits: { users: 6, seats: 1 },
    });
    expect(r.outcome).toBe('refused');
    expect(Object.keys(r.fields!).sort()).toEqual(['nonsense', 'seats', 'users']);
    expect(await save({ plan: 'gone' })).toMatchObject({ outcome: 'refused' });
    expect((await status()).version).toBe(s.version);
    // A plan that no longer exists stops new trials.
    await db()
      .collection<{ _id: string }>('billing_plans')
      .updateOne({ _id: 'team' }, { $set: { active: false } });
    expect((await status()).blocked).toMatch(/no longer available/);
    expect(await start(visitor('Noplan'))).toMatchObject({ outcome: 'refused' });
  });

  it('keeps public sign-up as it was', async () => {
    const r = await api<object>(h, 'GET', '/v1/auth/signup-options', {});
    expect(r.status).toBe(200);
    const own = await registerTenant(h, 'Signs Up Alone');
    expect(own.session.user.userId).toBeTruthy();
  });
});
