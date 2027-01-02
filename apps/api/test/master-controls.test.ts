import { generateKeyPairSync } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  closedBySwitch,
  type EmailCategory,
  type PlatformAuditPage,
  type Session,
} from '@sampledge/contracts';
import { PlatformAdmins } from '../src/platform/platform-admins.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { runJob } from '../src/health/jobs.js';
import { MailerService } from '../src/mail/mailer.service.js';
import { signRequest } from '../src/master/signing.js';
import {
  controlResultSchema,
  controlsStatusSchema,
  manifestSchema,
  pageSchema,
  statsSchema,
  type ControlChange,
} from './master-contract/index.js';
import {
  api,
  connect,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** The switches of the Master Console (docs/master-console.md → Switches), on two servers. */
const master = generateKeyPairSync('ed25519');
const signing = generateKeyPairSync('ed25519');
/** The servers share their keys, as in production. */
const settings = {
  MASTER_CONSOLE_KEYS: `k_test=${master.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}`,
  JWT_PRIVATE_KEY: signing.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  JWT_PUBLIC_KEY: signing.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
};
let h: Harness;
/** A second server on the same database, as in production. */
let other: Harness;
let boss: Session;
let owner: Session;
let admin: Session;
let member: Session;
let slug: string;
let password: string;

interface Failure {
  error: { code: string; message: string; details?: unknown };
}

async function call<T>(method: string, scope: string, body?: unknown, route = '/controls', on = h) {
  const path = `/v1/master/v1${route}`;
  const token = signRequest({
    privateKey: master.privateKey,
    keyId: 'k_test',
    app: 'sampconnect',
    actor: { id: 'm1', name: 'Olive Owner' },
    scope,
    method,
    path: `/api${path.split('?')[0]}${path.includes('?') ? `?${path.split('?')[1]}` : ''}`,
    body: body === undefined ? '' : JSON.stringify(body),
  });
  return api<T>(on, method, path, { token, ...(body === undefined ? {} : { body }) });
}
const status = async (on = h) => {
  const r = await call('GET', 'controls.read', undefined, '/controls', on);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return controlsStatusSchema.parse(r.body);
};
const one = async (key: string, on = h) => (await status(on)).controls.find((c) => c.key === key)!;
async function post(c: Partial<ControlChange> & { key: string; on: boolean }) {
  const r = await call('POST', 'controls.write', {
    baseVersion: null,
    reason: '',
    message: '',
    ...c,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return controlResultSchema.parse(r.body);
}
async function set(key: string, on: boolean, message = '') {
  const r = await post({ key, on, message, reason: 'A test of the switches' });
  expect(r, r.message).toMatchObject({ outcome: 'applied' });
  expect(r.status.controls.find((c) => c.key === key)?.on).toBe(on);
}
const me = (s: Session, on = h) =>
  api<Failure>(on, 'GET', '/v1/me/entitlements', { token: s.accessToken });
const refresh = (s: Session, on = h) =>
  api<Session & Failure>(on, 'POST', '/v1/auth/refresh', {
    body: { refreshToken: s.refreshToken },
  });
/** What another server answers once it noticed: a few seconds, never more than ten. */
async function soon(ask: () => Promise<{ status: number }>, want: number) {
  const until = Date.now() + 10_000;
  for (;;) {
    const r = await ask();
    if (r.status === want) return r;
    if (Date.now() > until) expect(r.status).toBe(want);
    await new Promise((ok) => setTimeout(ok, 200));
  }
}
const login = (on = h) =>
  api<Session & Failure>(on, 'POST', '/v1/auth/login', {
    body: {
      tenantSlug: slug,
      email: owner.user.email,
      password,
      device: device(),
    },
  });
const closed = (r: { status: number; body: Failure }, by: string, message?: string) => {
  expect(r.status, JSON.stringify(r.body)).toBe(503);
  expect(r.body.error.code).toBe('UNAVAILABLE');
  expect(closedBySwitch(r.body.error.details)).toBe(by);
  if (message) expect(r.body.error.message).toBe(message);
};

beforeAll(async () => {
  h = await startHarness(settings);
  other = await startHarness(settings, { dbName: h.dbName });
  boss = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, boss, 'owner');
  other.app.get(PlatformAdmins).forget();
  const t = await registerTenant(h, 'Bright Mills');
  ({ session: owner, slug, password } = t);
  admin = await inviteAndLogin(h, owner, slug, 'Adil Admin', 'admin');
  member = await inviteAndLogin(h, owner, slug, 'Mira Member');
}, 180_000);
afterAll(async () => {
  await other?.close(false);
  await h?.close();
});
afterEach(async () => {
  for (const c of (await status()).controls)
    if (c.on === (c.key === 'maintenance')) await set(c.key, c.key !== 'maintenance');
});

describe('switches from the Master Console', () => {
  it('offers them, each with its own scope, and everything starts switched on', async () => {
    const m = manifestSchema.parse((await call('GET', 'connection', undefined, '/manifest')).body);
    expect(m.controls).toEqual({ readScope: 'controls.read', writeScope: 'controls.write' });
    expect((await call('GET', 'settings.read')).status).toBe(403);
    expect((await call('POST', 'controls.read', {})).status).toBe(403);
    const { controls } = await status();
    expect(controls.every((c) => c.on === (c.key !== 'maintenance'))).toBe(true);
    const keys = controls.map((c) => c.key);
    for (const k of [
      'application',
      'maintenance',
      'login',
      'registration',
      'client-access',
      'super-admin-access',
      'admin-access',
      'notifications',
      'module.calls',
      'feature.messaging.chat',
      'integration.webhooks',
      'integration.social.linkedin',
      'integration.sampforce.calendar',
    ])
      // prettier-ignore
      expect(keys).toContain(k);
  });

  it('checks the version, skips it in an emergency, and takes the same state twice', async () => {
    const before = await status();
    const off = { key: 'integration.webhooks', on: false };
    const first = await post({ ...off, baseVersion: before.version });
    expect(first.outcome).toBe('applied');
    expect(first.status.version).not.toBe(before.version);
    expect((await post({ ...off, on: true, baseVersion: before.version })).outcome).toBe(
      'conflict',
    );
    expect((await one('integration.webhooks')).on).toBe(false);
    const again = await post(off);
    expect(again).toMatchObject({ outcome: 'applied', status: { version: first.status.version } });
    expect((await post({ ...off, on: true })).status.version).toBe(before.version);
    expect((await post({ key: 'module.nothing', on: false })).outcome).toBe('refused');
    const log = await api<PlatformAuditPage>(h, 'GET', '/v1/platform/audit?limit=5', {
      token: boss.accessToken,
    });
    const mine = log.body.items.filter((e) => e.action === 'platform.system_switch_changed');
    expect(mine).toHaveLength(2);
    expect(JSON.stringify(mine)).toContain('Olive Owner');
  });

  it('closes everything, keeps its own ways in, and opens as it was', async () => {
    const live = await connect(h, member.accessToken);
    const far = await connect(other, owner.accessToken);
    const gone = Promise.all([live, far].map((s) => new Promise((r) => s.once('disconnect', r))));
    let expired = 0;
    for (const s of [live, far]) s.on('session:expired', () => expired++);
    await set('application', false, 'Closed <until> Monday');

    closed(await me(member), 'application', 'Closed <until> Monday');
    await soon(() => me(member, other), 503);
    await gone;
    expect(expired).toBe(0);
    closed(await refresh(member), 'application');
    closed(await login(), 'application');
    for (const path of [
      '/v1/site',
      '/v1/public/plans',
      '/v1/system/status',
      '/v1/auth/signup-options',
    ])
      closed(await api<Failure>(h, 'GET', path), 'application');
    closed(await api<Failure>(h, 'GET', '/v1/public/embed-origins', { token: 'sck_key' }), 'application'); // prettier-ignore
    await expect(connect(h, member.accessToken)).rejects.toThrow();
    let ran = false;
    await runJob('reminders', async () => void (ran = true));
    expect(ran).toBe(false);

    // Its own Console, health and the Master Console.
    expect((await fetch(`${h.url}/health/ready`)).status).toBe(200);
    expect((await api(h, 'GET', '/v1/platform/me', { token: boss.accessToken })).status).toBe(200);
    boss = { ...boss, ...(await refresh(boss)).body };
    expect(boss.accessToken).toBeTruthy();
    const back = await api<Failure>(h, 'POST', '/v1/auth/login', {
      body: { console: true, email: boss.user.email, password: 'wrong', device: device() },
    });
    expect(back.body.error.code).not.toBe('UNAVAILABLE');

    // A server that starts now starts closed.
    const late = await startHarness(settings, { dbName: h.dbName });
    try {
      closed(await me(member, late), 'application');
      expect((await one('application', late)).on).toBe(false);
    } finally {
      await late.close(false);
    }

    await set('application', true);
    expect((await me(member)).status).toBe(200);
    await soon(() => me(member, other), 200);
    member = (await refresh(member)).body;
    (await connect(h, member.accessToken)).disconnect();
    await runJob('reminders', async () => void (ran = true));
    expect(ran).toBe(true);
  });

  it('maintenance is the one of SampConnect’s own console, with the message', async () => {
    await set('maintenance', true, 'Back at six');
    const r = await me(member);
    expect(r.body.error?.message ?? (await api<Failure>(h, 'GET', '/v1/conversations', { token: member.accessToken })).body.error.message).toBe('Back at six'); // prettier-ignore
    expect((await api(h, 'GET', '/v1/public/plans')).status).toBe(200);
    expect((await api(h, 'GET', '/v1/site')).status).toBe(200);
    await set('maintenance', false);
    expect((await api(h, 'GET', '/v1/conversations', { token: member.accessToken })).status).toBe(200); // prettier-ignore
    expect((await post({ key: 'maintenance', on: true, message: 'x'.repeat(301) })).outcome).toBe('refused'); // prettier-ignore
  });

  it('login: nobody new, and who is in stays in', async () => {
    await set('login', false);
    for (const on of [h, other]) {
      await soon(() => login(on), 503);
      expect((await me(owner, on)).status).toBe(200);
    }
    owner = (await refresh(owner)).body;
    expect(owner.accessToken).toBeTruthy();
    await set('login', true);
    expect((await login()).status).toBe(200);
  });

  it('registration: no workspace and no personal account, while invitations go on', async () => {
    await set('registration', false);
    await expect(registerTenant(h, 'Late Ltd')).rejects.toThrow('503');
    const personal = await api<Failure>(h, 'POST', '/v1/network/public/signup', {
      body: {
        email: 'nina@example.test',
        password: 'correct horse battery staple',
        displayName: 'Nina New',
        device: device(),
      },
    });
    expect(personal.status, JSON.stringify(personal.body)).toBe(503);
    const options = await api<{ workspaceSignup: boolean }>(h, 'GET', '/v1/auth/signup-options');
    expect(options.body.workspaceSignup).toBe(false);
    await inviteAndLogin(h, owner, slug, 'Ina Invited');
    await set('registration', true);
    await registerTenant(h, 'In Time Ltd');
  });

  it('client access and the two levels stop exactly who they name', async () => {
    await set('client-access', false);
    for (const s of [owner, admin, member]) closed(await me(s), 'client-access');
    closed(await login(), 'client-access');
    expect((await api(h, 'GET', '/v1/platform/me', { token: boss.accessToken })).status).toBe(200);
    expect((await api(h, 'GET', '/v1/public/plans')).status).toBe(200);
    await set('client-access', true);

    await set('super-admin-access', false);
    closed(await me(owner), 'super-admin-access');
    closed(await refresh(owner), 'super-admin-access');
    closed(await login(), 'super-admin-access');
    for (const s of [admin, member]) expect((await me(s)).status).toBe(200);
    expect((await api(h, 'GET', '/v1/platform/me', { token: boss.accessToken })).status).toBe(200);
    await set('super-admin-access', true);

    await set('admin-access', false);
    closed(await me(admin), 'admin-access');
    await soon(() => me(admin, other), 503);
    for (const s of [owner, member]) expect((await me(s)).status).toBe(200);
    await set('admin-access', true);
    for (const s of [owner, admin, member]) expect((await me(s)).status).toBe(200);
    await soon(() => me(admin, other), 200);
  });

  it('notifications: no notices by email, and sign-in emails still go', async () => {
    await set('notifications', false);
    const mail = {
      to: { name: 'A', email: 'a@example.test' },
      subject: 'x',
      text: 'x',
      html: '<p>x</p>',
    };
    const send = (category: EmailCategory) =>
      h.app
        .get(MailerService)
        .send(owner.tenant.tenantId, mail, { category })
        .then(
          () => '',
          (e: Error) => e.message,
        );
    expect(await send('meeting')).toContain('switched off');
    expect(await send('password_reset')).not.toContain('switched off');
  });

  it('a module or a feature is refused on both servers and comes back as it was', async () => {
    const rules = async (s: Session, on = h) =>
      (await api<{ features: Record<string, { access: string }> }>(on, 'GET', '/v1/me/entitlements', { token: s.accessToken })).body; // prettier-ignore
    const group = (on = h) =>
      api<Failure>(on, 'POST', '/v1/conversations', {
        token: owner.accessToken,
        body: { kind: 'group', name: 'Team', memberIds: [admin.user.userId, member.user.userId] },
      });
    const db = h.app.get(TenantDb);
    const before = await rules(member);
    const plans = await db.billingPlans.find({}).toArray();
    expect((await group()).status).toBe(201);

    await set('feature.messaging.groups', false);
    expect((await one('module.messages')).on).toBe(true);
    for (const on of [h, other]) expect((await group(on)).status).toBe(403);
    await set('feature.messaging.groups', true);
    expect((await group(other)).status).toBe(201);

    // Off by itself first: the module brings back everything else, and not this one.
    await set('feature.messaging.reactions', false);
    await set('module.messages', false);
    expect((await one('feature.messaging.groups')).note).toContain('module');
    expect((await one('feature.messaging.groups')).on).toBe(true);
    for (const on of [h, other]) expect((await group(on)).status).toBe(403);
    await set('module.messages', true);
    for (const on of [h, other]) expect((await group(on)).status).toBe(201);
    expect((await one('feature.messaging.reactions')).on).toBe(false);
    await set('feature.messaging.reactions', true);
    expect(await rules(member)).toEqual({ ...before, computedAt: expect.any(String) });
    expect(await db.billingPlans.find({}).toArray()).toEqual(plans);
  });

  it('an integration is refused, and its settings stay', async () => {
    await set('integration.calendar.ical', false);
    const add = () =>
      api<Failure>(h, 'POST', '/v1/schedule/calendars', {
        token: owner.accessToken,
        body: { provider: 'other', url: 'https://calendar.example.test/me.ics' },
      });
    expect((await add()).status).toBe(503);
    await set('integration.calendar.ical', true);
    expect((await add()).status).not.toBe(503);
  });

  it('lists the contact email of a client and counts who was active', async () => {
    const r = await call('GET', 'clients.read', undefined, '/organisations?q=Bright');
    const [row] = pageSchema.parse(r.body).items;
    expect(row!.fields.email).toBe(owner.user.email);
    const s = statsSchema.parse((await call('GET', 'stats.read', undefined, '/stats')).body);
    expect(s.usersActive).toBeGreaterThanOrEqual(3);
    expect(s.usersActive).toBeLessThanOrEqual(s.usersTotal!);
  });
});
