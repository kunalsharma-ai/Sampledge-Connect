import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidv7, type Session } from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { COMMANDS } from '../src/master/commands.js';
import { LISTS } from '../src/master/manifest.js';
import { signRequest } from '../src/master/signing.js';
import {
  commandResultSchema,
  detailSchema,
  emailSaveResultSchema,
  emailStatusSchema,
  emailTestResultSchema,
  launchResultSchema,
  manifestSchema,
  oidcSaveResultSchema,
  oidcStatusSchema,
  oidcTestResultSchema,
  type CommandResult,
  type Row,
  type Scalar,
} from './master-contract/index.js';
import {
  api,
  enableTwoStepFor,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Changes, one sign-in and email from the Master Samp Console (docs/master-console.md). */
const BASE = '/v1/master/v1';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const PASS = 'smtp-secret-7261';
const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

let h: Harness;
let boss: Session;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let ravi: Session;
let smtp: SMTPServer;
let port: number;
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
  expect(r.status, `${route} ${JSON.stringify(body)}: ${JSON.stringify(r.body)}`).toBe(status);
  return r.body;
}
const scopeOf = (list: string) => LISTS.find((l) => l.resource === list)!.scope;
const rows = async (list: string, q = '') =>
  (await call<{ items: Row[] }>('GET', `/${list}?limit=100${q}`, scopeOf(list))).items;
const find = async (list: string, label: string) => {
  const r = (await rows(list)).find((x) => x.label === label || x.id === label);
  expect(r, `${label} in ${list}`).toBeDefined();
  return r!;
};
type Params = Record<string, Scalar>;
const ask = async (
  type: string,
  row: Row | null,
  params: Params,
  o: { mode?: 'preview' | 'execute'; id?: string; base?: string | null } = {},
): Promise<CommandResult> =>
  commandResultSchema.parse(
    await call('POST', '/commands', COMMANDS.find((c) => c.type === type)!.scope, {
      id: o.id ?? randomUUID(),
      mode: o.mode ?? 'preview',
      type,
      targetId: row?.id ?? null,
      params,
      baseVersion: o.base === undefined ? (row?.version ?? null) : o.base,
    }),
  );
/** Preview, then the change itself, the way the Master Console does it. */
const change = async (type: string, row: Row | null, params: Params = {}) => {
  const seen = await ask(type, row, params);
  expect(seen, `${type}: ${seen.message}`).toMatchObject({ outcome: 'preview' });
  const done = await ask(type, row, params, { mode: 'execute', base: seen.version });
  expect(done, `${type}: ${done.message}`).toMatchObject({ outcome: 'applied' });
  return done;
};
/** What a form opens with, plus what the person typed. */
const form = (type: string, row: Row | null, typed: Params = {}): Params => {
  const c = COMMANDS.find((x) => x.type === type)!;
  const filled = (c.fields ?? []).map((f) => [
    f.key,
    f.from ? (row?.fields[f.from] ?? null) : null,
  ]);
  const days = filled.map(([k, v]) => [
    k,
    typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? v.slice(0, 10) : v,
  ]);
  return { ...(Object.fromEntries(days) as Params), ...typed };
};
const photo = async () => {
  const db = h.app.get(TenantDb).raw;
  const { usage_counters: _, ...rest } = (await db.command({ dbHash: 1 })).collections as Record<
    string,
    string
  >; // Counted in the background from what people do in SampConnect.
  return rest;
};
/** Once what came before has finished in the background, such as its notifications. */
const settled = async () => {
  let last = await photo();
  for (;;) {
    await new Promise((r) => setTimeout(r, 400));
    const now = await photo();
    if (JSON.stringify(now) === JSON.stringify(last)) return now;
    last = now;
  }
};
const lastAudit = () =>
  h.app.get(TenantDb).raw.collection('platform_audit').find().sort({ at: -1, seq: -1 }).next();

beforeAll(async () => {
  smtp = new SMTPServer({
    authOptional: true,
    hideSTARTTLS: true,
    allowInsecureAuth: true,
    onAuth: (auth, _s, cb) =>
      auth.password === PASS
        ? cb(null, { user: auth.username })
        : cb(new Error(`Invalid login ${auth.password}`)),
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
  port = (smtp.server.address() as AddressInfo).port;
  h = await startHarness({
    PUBLIC_WEB_URL: 'https://sc.example.test',
    MASTER_CONSOLE_KEYS: `k_test=${publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}`,
  });
  boss = (await registerTenant(h, 'SampConnect HQ')).session;
  acme = await registerTenant(h, 'Acme Research');
  ravi = await inviteAndLogin(h, acme.session, acme.slug, 'Ravi Kumar');
  await grantPlatformRole(h, boss, 'owner');
  const sent = await api(h, 'POST', '/v1/voice/submissions', {
    token: acme.session.accessToken,
    body: {
      clientId: uuidv7(),
      categoryId: 'feature',
      title: 'A question for the team',
      body: 'How do we add a second office?',
      route: 'platform',
    },
  });
  expect([200, 201], JSON.stringify(sent.body)).toContain(sent.status);
}, 120_000);
afterAll(async () => {
  await h?.close();
  smtp?.close();
});

describe('changes', () => {
  const PLAN = {
    name: 'Team',
    currency: 'INR',
    monthlyPrice: 499,
    seats: 20,
    trialDays: 14,
    public: true,
    active: true,
    features: 'Chat\nCalls',
  };

  it('previews with the Console’s own rules and changes nothing', async () => {
    const before = await settled();
    const seen = await ask('plan.create', null, PLAN);
    expect(seen.outcome, seen.message).toBe('preview');
    expect(seen.changes).toContainEqual({
      field: 'monthlyPrice',
      label: 'Price per user, monthly',
      from: null,
      to: 499,
    });
    // A rule of the service itself, not of this connection.
    const taken = await ask('organisation.create', null, {
      name: 'Another Acme',
      slug: acme.slug,
      ownerName: 'Ann',
      ownerEmail: 'ann@another.test',
      seats: 5,
    });
    expect(taken).toMatchObject({ outcome: 'refused' });
    expect(taken.message).toBeTruthy();
    expect(await ask('plan.create', null, { ...PLAN, name: null })).toMatchObject({
      outcome: 'refused',
    });
    expect(await ask('plan.create', null, { ...PLAN, planId: 'x' })).toMatchObject({
      outcome: 'refused',
    });
    expect(await photo()).toEqual(before);
  });

  it('makes a change once, in the name of the person who asked', async () => {
    const id = randomUUID();
    const run = () => ask('plan.create', null, PLAN, { mode: 'execute', id });
    const both = await Promise.allSettled([run(), run()]);
    expect(both.some((r) => r.status === 'fulfilled' && r.value.outcome === 'applied')).toBe(true);
    expect(await run()).toMatchObject({ outcome: 'applied' });
    expect((await rows('plans')).filter((p) => p.label === 'Team')).toHaveLength(1);
    const audit = await rows('audit');
    expect(audit[0]!.fields.who).toBe('Master Console: Olive Owner');
  });

  it('previews every other change on a real record without touching the database', async () => {
    const plan = await find('plans', 'Team');
    await change('subscription.change', await find('organisations', 'Acme Research'), {
      planId: plan.id,
      status: 'Active',
      seats: 20,
      interval: 'Monthly',
      endsOn: inDays(5),
    });
    const acmeRow = await find('organisations', 'Acme Research');
    const due = await find('plan-expiry', acmeRow.id);
    const user = await find('users', 'Ravi Kumar');
    const admin = (await rows('admins'))[0]!;
    const feature = (await rows('features')).find((f) => f.commands?.includes('feature.off'))!;
    const ticket = (await rows('tickets'))[0]!;
    const why = { reason: 'Asked by the client' };
    const cases: [string, Row | null, Params][] = [
      ['organisation.create', null, { name: 'New Co', slug: 'new-co', ownerName: 'Nia', ownerEmail: 'nia@new.test', seats: 5 }], // prettier-ignore
      ['organisation.update', acmeRow, { industry: 'Research' }],
      ['organisation.suspend', acmeRow, why],
      ['organisation.lockdown', acmeRow, why],
      ['organisation.terminate', acmeRow, { ...why, confirmSlug: acme.slug }],
      ['organisation.archive', acmeRow, why],
      ['subscription.extend', acmeRow, { days: 5 }],
      ['subscription.renew', acmeRow, {}],
      ['subscription.suspend', acmeRow, why],
      ['subscription.terminate', acmeRow, why],
      ['expiry.extend', due, { until: inDays(40) }],
      ['expiry.renew', due, { endsAt: inDays(40) }],
      ['expiry.message', due, { text: 'Your plan ends soon.' }],
      ['user.create', null, { organisation: acmeRow.id, displayName: 'Mo', email: 'mo@acme.test', role: 'Member' }], // prettier-ignore
      ['user.update', user, { title: 'Analyst' }],
      ['user.suspend', user, why],
      ['user.lock', user, { minutes: 30 }],
      ['user.deactivate', user, why],
      ['user.terminate', user, why],
      ['user.sign-out', user, {}],
      ['user.new-password', user, {}],
      [
        'admin.create',
        null,
        { name: 'Lee', email: 'lee@team.test', role: 'Console Admin · Support' },
      ],
      ['plan.update', plan, { monthlyPrice: 599 }],
      ['plan.duplicate', plan, {}],
      ['feature.settings', feature, { hidden: feature.fields.hidden !== true }],
      ['feature.plan', feature, { where: plan.id, access: 'No rule of its own' }],
      ['feature.client', feature, { where: acmeRow.id, access: 'No rule of its own' }],
      ['feature.off', feature, why],
      ['ticket.reply', ticket, { text: 'Hello' }],
      ['ticket.note', ticket, { text: 'Ask sales' }],
      ['ticket.update', ticket, { escalated: true }],
      ['announcement.create', null, { title: 'News', tone: 'Information', audience: 'Everyone' }],
      ['setting.maintenance', await find('settings', 'maintenance'), { on: true }],
      ['setting.signup', await find('settings', 'signup'), { workspaceSignup: false }],
      ['setting.plan-expiry', await find('settings', 'plan-expiry'), { graceDays: 9 }],
      ['setting.password', await find('settings', 'password'), { minLength: 20 }],
      ['setting.copying', await find('settings', 'copying'), {}],
      ['setting.activity', await find('settings', 'activity'), {}],
    ];
    const before = await settled();
    const mails = inbox.length;
    const wrong: string[] = [];
    for (const [type, row, typed] of cases) {
      const params = form(type, row, typed);
      if (type === 'setting.copying')
        params.value = COMMANDS.find((c) => c.type === type)!
          .fields![0]!.options!.map((o) => o.value)
          .find((v) => v !== params.value)!;
      const r = await ask(type, row, params);
      const same = type === 'setting.activity' && r.message === 'Nothing would change.';
      if (r.outcome !== 'preview' && !same) wrong.push(`${type}: ${r.message}`);
      const now = await photo();
      for (const k of new Set([...Object.keys(now), ...Object.keys(before)]))
        if (now[k] !== before[k]) {
          wrong.push(`${type} wrote to ${k}`);
          before[k] = now[k]!;
        }
    }
    expect(wrong).toEqual([]);
    expect(inbox).toHaveLength(mails);
  }, 120_000);

  it('stops when the record changed, and when the change does not fit', async () => {
    const old = await find('organisations', 'Acme Research');
    await change('organisation.update', old, form('organisation.update', old, { industry: 'Law' }));
    const reason = { reason: 'Late' };
    expect(await ask('organisation.suspend', old, reason, { mode: 'execute' })).toMatchObject({
      outcome: 'conflict',
    });
    const now = await find('organisations', 'Acme Research');
    expect(now.fields.status).toBe('Active');
    expect(now.commands).not.toContain('organisation.reactivate');
    expect(await ask('organisation.reactivate', now, {})).toMatchObject({ outcome: 'refused' });
    expect(await ask('organisation.suspend', { ...now, id: 'gone' }, reason)).toMatchObject({
      outcome: 'refused',
    });
  });

  it('needs the scope of the change itself', async () => {
    const body = { id: randomUUID(), mode: 'preview', type: 'user.suspend', targetId: 'x', params: {}, baseVersion: null }; // prettier-ignore
    await call('POST', '/commands', 'users.read', body, 403);
    await call('POST', '/commands', 'clients.write', body, 403);
    await call('POST', '/commands', 'users.write', { ...body, type: 'user.nothing' }, 404);
    await call('POST', '/email', 'settings.write', {}, 403);
    await call('POST', '/launch', 'admins.write', {}, 403);
  });

  it('takes effect in SampConnect', async () => {
    const org = () => find('organisations', 'Acme Research');
    await change('organisation.suspend', await org(), { reason: 'Unpaid' });
    const shut = () => api(h, 'GET', '/v1/conversations', { token: ravi.accessToken });
    expect((await shut()).status).toBe(401);
    expect(await lastAudit()).toMatchObject({
      actor: { name: 'Master Console: Olive Owner' },
    });
    await change('organisation.reactivate', await org());

    await change('user.suspend', await find('users', 'Ravi Kumar'), { reason: 'Left' });
    const gone = await find('users', 'Ravi Kumar');
    expect(gone.fields.status).toBe('Suspended');
    await change('user.reactivate', gone);

    const plan = await find('plans', 'Team');
    await change('plan.update', plan, form('plan.update', plan, { monthlyPrice: 650 }));
    expect((await find('plans', 'Team')).fields.monthlyPrice).toBe(650);

    const t = (await rows('tickets'))[0]!;
    await change('ticket.reply', t, { text: 'You can add it under Offices.' });
    const d = detailSchema.parse(await call('GET', `/tickets/${t.id}`, 'tickets.read'));
    expect(JSON.stringify(d)).toContain('You can add it under Offices.');

    await change('announcement.create', null, {
      title: 'New year',
      tone: 'Good news',
      audience: 'Everyone',
      dismissible: true,
    });
    await change('announcement.delete', await find('announcements', 'New year'));

    const f = (await rows('features')).find((x) => x.commands?.includes('feature.off'))!;
    await change('feature.off', f, { reason: 'A fault' });
    expect((await find('features', f.id)).fields.status).toBe('Emergency off');
    await change('feature.on', await find('features', f.id), { reason: 'Repaired' });

    // Maintenance can be ended from the same place it was started.
    const m = await find('settings', 'maintenance');
    await change('setting.maintenance', m, form('setting.maintenance', m, { on: true }));
    const on = await find('settings', 'maintenance');
    expect(on.fields.on).toBe(true);
    await change('setting.maintenance', on, form('setting.maintenance', on, { on: false }));

    for (const [list, id] of [
      ['organisations', (await org()).id],
      ['users', gone.id],
      ['features', f.id],
    ] as const)
      detailSchema.parse(await call('GET', `/${list}/${encodeURIComponent(id)}`, scopeOf(list)));
  }, 60_000);

  it('adds and removes Console Admins, never the last one', async () => {
    const done = await change('admin.create', null, {
      name: 'Lee',
      email: 'lee@team.test',
      role: 'Console Admin · Support',
    });
    expect(JSON.stringify(done)).not.toMatch(/https?:|password/i);
    await change('admin.remove', await find('admins', 'Lee'));
    const only = await find('admins', boss.user.displayName);
    expect(await ask('admin.remove', only, {})).toMatchObject({ outcome: 'refused' });
  });
});

describe('one sign-in', () => {
  const device = { deviceId: uuidv7(), name: 'Chrome on Windows', platform: 'web' };
  const start = async (admin: string) =>
    launchResultSchema.parse(await call('POST', '/launch', 'console.open', { admin }));
  const open = (code: string) =>
    api<Session & { message?: string }>(h, 'POST', '/v1/console/open', { body: { code, device } });
  const codeOf = (r: Awaited<ReturnType<typeof start>>) => {
    if (r.outcome !== 'ready') throw new Error(r.message);
    const u = new URL(r.url);
    expect(u.origin + u.pathname + u.search).toBe('https://sc.example.test/console/open');
    return new URLSearchParams(u.hash.slice(1)).get('code')!;
  };

  it('opens the console as the linked account, once, with its own role', async () => {
    const row = await find('admins', boss.user.displayName);
    expect(row.fields).toMatchObject({ email: boss.user.email, status: 'Active' });
    // Two-step verification is on for this account; the Master Console has asked for it already.
    await enableTwoStepFor(h, boss.tenant.tenantId, boss.user.userId);
    const code = codeOf(await start(row.id));
    expect((await lastAudit())!.action).toBe('platform.admin_console_requested');
    const tries = await Promise.all([open(code), open(code)]);
    expect(tries.map((t) => t.status).sort()).toEqual([200, 401]);
    const s = tries.find((t) => t.status === 200)!.body;
    expect(s.user.userId).toBe(boss.user.userId);
    const me = await api<{ role: string }>(h, 'GET', '/v1/platform/me', { token: s.accessToken });
    expect(me).toMatchObject({ status: 200, body: { role: 'owner' } });
    expect(await lastAudit()).toMatchObject({
      action: 'platform.admin_console_opened',
      actor: { name: 'Master Console: Olive Owner' },
      target: { label: boss.user.displayName },
    });
  });

  it('answers every bad code alike, and refuses an account that is switched off', async () => {
    const used = codeOf(await start((await find('admins', boss.user.displayName)).id));
    await open(used);
    const texts = new Set<string>();
    for (const c of [used, 'x', 'A'.repeat(43)]) {
      const r = await open(c);
      expect(r.status).toBe(401);
      texts.add(JSON.stringify(r.body).replace(/"(requestId|traceId)":"[^"]*"/g, ''));
    }
    expect(texts.size).toBe(1);
    expect((await start('nobody')).outcome).toBe('refused');

    await change('admin.create', null, {
      name: 'Pat',
      email: 'pat@team.test',
      role: 'Console Admin · Support',
    });
    const pat = await find('admins', 'Pat');
    const users = h.app.get(TenantDb).for(boss.tenant.tenantId).users;
    const waiting = codeOf(await start(pat.id));
    await users.updateOne({ email: 'pat@team.test' }, { $set: { status: 'deactivated' } });
    expect((await open(waiting)).status).toBe(401);
    expect((await start(pat.id)).outcome).toBe('refused');
    expect((await find('admins', 'Pat')).fields.status).toBe('Switched off');
  });
});

describe('email', () => {
  const status = async () =>
    emailStatusSchema.parse(await call('GET', '/email', 'settings.email.read'));
  const settings = (o: object = {}) => ({
    host: '127.0.0.1',
    port,
    security: 'starttls',
    username: 'mailer@samp.test',
    password: PASS,
    fromName: 'SampConnect',
    fromEmail: 'hello@samp.test',
    replyTo: null,
    automatic: { 'client.invitation': true },
    ...o,
  });
  const save = async (o: object = {}, base?: string) =>
    emailSaveResultSchema.parse(
      await call('POST', '/email', 'settings.email.write', {
        baseVersion: base ?? (await status()).version,
        settings: settings(o),
      }),
    );
  const client = (n: string) => ({
    name: `Client ${n}`,
    slug: `client-${n}`,
    ownerName: 'Ina',
    ownerEmail: `ina@client-${n}.test`,
    seats: 5,
  });
  const to = (n: string) => inbox.filter((m) => m.to === `ina@client-${n}.test`);

  it('uses the Console’s own settings and never shows the password', async () => {
    expect(await status()).toMatchObject({ version: '0', configured: false, source: 'none' });
    const r = await save();
    expect(r.outcome, r.message).toBe('applied');
    // The certificate here can't be trusted, so the check after saving has to fail.
    expect(r.message).toContain('has a security certificate that can’t be trusted');
    const theirs = await api(h, 'GET', '/v1/platform/email', { token: boss.accessToken });
    expect(JSON.stringify(theirs.body)).toContain('hello@samp.test');

    expect((await save({}, '0')).outcome).toBe('conflict');
    for (const o of [{ host: 'evil.example.com' }, { username: 'other@samp.test' }, { port: 2525 }])
      expect(await save({ ...o, password: undefined })).toMatchObject({
        outcome: 'refused',
        fields: { password: expect.any(String) },
      });
    expect(await save({ port: 465 })).toMatchObject({ outcome: 'refused' });
    const kept = await save({ password: undefined, fromName: 'Samp' });
    expect(kept.outcome).toBe('applied');
    expect(kept.status).toMatchObject({ fromName: 'Samp', hasPassword: true, configured: true });

    const quiet = await save({ password: undefined, automatic: { 'client.invitation': false } });
    expect(quiet.status.automatic[0]!.enabled).toBe(false);
    expect((await lastAudit())!.action).toBe('platform.email_invitation_switched');
    await save({ password: undefined });

    const db = h.app.get(TenantDb).raw;
    for (const c of [
      'platform_audit',
      'email_deliveries',
      'integration_settings',
      'master_commands',
    ])
      expect(JSON.stringify(await db.collection(c).find().toArray())).not.toContain(PASS);
    expect(JSON.stringify(kept)).not.toContain(PASS);
  }, 60_000);

  it('sends a test, and invites each new client once, never an existing one', async () => {
    // The test server speaks no TLS; only SampConnect's own Console can choose that.
    const plain = await api(h, 'PUT', '/v1/platform/email', {
      token: boss.accessToken,
      body: { enabled: true, values: { security: 'none' } },
    });
    expect(plain.status, JSON.stringify(plain.body)).toBe(200);
    const t = emailTestResultSchema.parse(
      await call('POST', '/email/test', 'settings.email.write', { to: 'me@samp.test' }),
    );
    expect(t, t.message).toMatchObject({ ok: true, status: { lastTest: { ok: true } } });
    expect(inbox.at(-1)!.raw).toContain('Master Console: Olive Owner');

    const before = inbox.length;
    const made = await change('organisation.create', null, client('one'));
    expect(made.message).toBe('The invitation was emailed to ina@client-one.test.');
    expect(to('one')).toHaveLength(1);
    expect(inbox).toHaveLength(before + 1);
    expect((await status()).recent[0]).toMatchObject({
      to: 'ina@client-one.test',
      status: 'sent',
    });

    const off = (on: boolean) =>
      h.app
        .get(TenantDb)
        .raw.collection<{ _id: string }>('email_settings')
        .updateOne({ _id: 'platform' }, { $set: { inviteNewClients: on } }, { upsert: true });
    await off(false);
    expect((await status()).automatic[0]!.enabled).toBe(false);
    const quiet = await change('organisation.create', null, client('two'));
    expect(quiet.message).not.toMatch(/https?:/);
    expect(to('two')).toHaveLength(0);
    await off(true);
    expect(inbox).toHaveLength(before + 1);
    await change('organisation.invite', await find('organisations', 'Client two'));
    expect(to('two')).toHaveLength(1);
  }, 60_000);

  it('puts a refused sign-in in its own words', async () => {
    await api(h, 'PUT', '/v1/platform/email', {
      token: boss.accessToken,
      body: { enabled: true, values: { password: 'wrong-pass-1' } },
    });
    const t = await call<{ ok: boolean }>('POST', '/email/test', 'settings.email.write', {
      to: 'me@samp.test',
    });
    expect(t.ok).toBe(false);
    expect(JSON.stringify(t)).not.toContain('wrong-pass-1');
    // Trouble with email never stops a client from being added.
    await change('organisation.create', null, client('three'));
  }, 60_000);
});

describe('sign-in providers (OIDC)', () => {
  const SECRET = 'oidc-secret-5512';
  const basic = `Basic ${Buffer.from(`sampconnect:${SECRET}`).toString('base64')}`;
  let issuer: string;
  const server = createServer((req, res) => {
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.url === '/.well-known/openid-configuration')
      return json(200, {
        issuer,
        authorization_endpoint: `${issuer}/auth`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/keys`,
      });
    if (req.url === '/keys') return json(200, { keys: [{ kid: 'k1' }] });
    if (req.url === '/token')
      return req.headers.authorization === basic
        ? json(400, { error: 'invalid_grant' })
        : json(401, { error: 'invalid_client', error_description: req.headers.authorization });
    json(404, {});
  });
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => void server.close());

  const status = async () =>
    oidcStatusSchema.parse(await call('GET', '/oidc', 'settings.oidc.read'));
  const save = async (o: object = {}, base?: string) =>
    oidcSaveResultSchema.parse(
      await call('POST', '/oidc', 'settings.oidc.write', {
        baseVersion: base ?? (await status()).version,
        settings: {
          enabled: true,
          issuer,
          clientId: 'sampconnect',
          clientSecret: SECRET,
          buttons: [
            { id: 'google', name: 'Google' },
            { id: 'linkedin', name: 'LinkedIn' },
          ],
          newAccounts: 'create',
          ...o,
        },
      }),
    );
  const test = async () =>
    oidcTestResultSchema.parse(await call('POST', '/oidc/test', 'settings.oidc.write', {}));
  const screen = async () =>
    (
      await api<{ enabled: boolean; signUp: boolean; providers: { id: string }[] }>(
        h,
        'GET',
        '/v1/auth/social/providers',
      )
    ).body;

  it('sets up SampConnect’s own social sign-in, and keeps the secret', async () => {
    manifestSchema.parse(await call('GET', '/manifest', 'connection'));
    expect(await status()).toMatchObject({ version: '0', live: false, source: 'none' });
    expect((await test()).ok).toBe(false);
    const r = await save();
    expect(r, r.message).toMatchObject({ outcome: 'applied', status: { live: true } });
    expect(r.status.redirectUris[0]).toMatch(/\/v1\/auth\/social\/callback$/);
    expect(await screen()).toMatchObject({
      enabled: true,
      signUp: true,
      providers: [{ id: 'google' }, { id: 'linkedin' }],
    });
    expect(await test()).toMatchObject({ ok: true, status: { lastTest: { ok: true } } });

    expect((await save({}, '0')).outcome).toBe('conflict');
    for (const o of [{ issuer: 'https://evil.example.com' }, { clientId: 'other' }])
      expect(await save({ ...o, clientSecret: undefined })).toMatchObject({
        outcome: 'refused',
        fields: { clientSecret: expect.any(String) },
      });
    expect((await save({ newAccounts: 'approval' })).outcome).toBe('refused');
    const kept = await save({ clientSecret: undefined, newAccounts: 'off' });
    expect(kept.status).toMatchObject({ hasSecret: true, newAccounts: 'off', lastTest: null });
    expect((await screen()).signUp).toBe(false);

    await save({ clientSecret: 'wrong-secret-9' });
    const bad = await test();
    expect(bad).toMatchObject({ ok: false });
    const db = h.app.get(TenantDb).raw;
    const kept2 = await Promise.all(
      ['platform_audit', 'integration_settings'].map((c) => db.collection(c).find().toArray()),
    );
    for (const s of [SECRET, 'wrong-secret-9', Buffer.from('sampconnect:wrong').toString('base64')])
      expect(JSON.stringify([bad, kept, kept2])).not.toContain(s);

    await save({ enabled: false });
    expect((await screen()).enabled).toBe(false);
  });

  it('leaves a list read from the OIDC server alone', async () => {
    const r = await api(h, 'PUT', '/v1/platform/integrations/auth.social', {
      token: boss.accessToken,
      body: { enabled: true, values: { listSource: 'keycloak' } },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await status()).buttonsFromServer).toBe(true);
    await save({ clientSecret: undefined, buttons: [] });
    expect((await status()).buttonsFromServer).toBe(true);
  });
});
