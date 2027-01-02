import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidv7, type Session } from '@sampledge/contracts';
import { encryptSecret } from '../src/integration-settings/cipher.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { COMMANDS } from '../src/master/commands.js';
import { LISTS } from '../src/master/manifest.js';
import { sectionCommands } from '../src/master/section-commands.js';
import { signRequest } from '../src/master/signing.js';
import {
  commandResultSchema,
  detailSchema,
  type CommandResult,
  type Row,
  type Scalar,
} from './master-contract/index.js';
import {
  api,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Safety, security, Network, content and integrations from the Master Samp Console. */
const BASE = '/v1/master/v1';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const DAY = 86_400_000;
type Params = Record<string, Scalar>;

let h: Harness;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let ravi: Session;
let net: Session;
const ACH = 'ac'.repeat(12);
const tried = new Set<string>();
const raw = (name: string) =>
  h.app.get(TenantDb).raw.collection<{ _id: string } & Record<string, unknown>>(name);

async function call<T>(method: 'GET' | 'POST', route: string, scope: string, body?: unknown) {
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
  expect(r.status, `${route} ${JSON.stringify(body)}: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body;
}
const scopeOf = (list: string) => LISTS.find((l) => l.resource === list)!.scope;
const rows = async (list: string, q = '') =>
  (await call<{ items: Row[] }>('GET', `/${list}?limit=100${q}`, scopeOf(list))).items;
const find = async (list: string, label: string) => {
  const all = await rows(list, list === 'safety-words' ? `&q=${label}` : '');
  const r = all.find((x) => x.label === label || x.id === label);
  expect(
    r,
    `${label} in ${list}: ${JSON.stringify(all.map((x) => [x.id, x.label]))}`,
  ).toBeDefined();
  return r!;
};
const command = (type: string) => COMMANDS.find((c) => c.type === type)!;
const ask = async (type: string, row: Row | null, params: Params, base?: string | null) =>
  commandResultSchema.parse(
    await call('POST', '/commands', command(type).scope, {
      id: randomUUID(),
      mode: base === undefined ? 'preview' : 'execute',
      type,
      targetId: row?.id ?? null,
      params,
      baseVersion: base === undefined ? (row?.version ?? null) : base,
    }),
  ) as CommandResult;
/** What a form opens with, plus what the person typed. */
const form = (type: string, row: Row | null, typed: Params): Params => ({
  ...(Object.fromEntries(
    (command(type).fields ?? []).map((f) => [f.key, f.from ? (row?.fields[f.from] ?? null) : null]),
  ) as Params),
  ...typed,
});
const photo = async () =>
  (await h.app.get(TenantDb).raw.command({ dbHash: 1 })).collections as Record<string, string>;
const differs = (a: Record<string, string>, b: Record<string, string>) =>
  Object.keys(b).filter((k) => a[k] !== b[k]);
/** Preview, then the change itself, the way the Master Console does it. */
const change = async (type: string, row: Row | null, typed: Params = {}) => {
  tried.add(type);
  if (row) expect(row.commands, `${type} on ${row.label}`).toContain(type);
  const params = form(type, row, typed);
  // A preview that wrote would do it again; what finishes in the background does not.
  for (let i = 0; ; i++) {
    const before = await photo();
    await ask(type, row, params);
    const wrote = differs(before, await photo());
    if (!wrote.length) break;
    expect(i, `${type} wrote to ${wrote.join(', ')} in a preview`).toBeLessThan(4);
    await new Promise((r) => setTimeout(r, 300));
  }
  const seen = await ask(type, row, params);
  expect(seen, `${type}: ${seen.message}`).toMatchObject({ outcome: 'preview' });
  const done = await ask(type, row, params, seen.version);
  expect(done, `${type}: ${done.message}`).toMatchObject({ outcome: 'applied' });
  return done;
};
const details = async (list: string, id: string) =>
  detailSchema.parse(await call('GET', `/${list}/${encodeURIComponent(id)}`, scopeOf(list)));
const me = () => ({ tenantId: acme.session.tenant.tenantId, userId: ravi.user.userId });
const canOpen = async () =>
  (await api(h, 'GET', '/v1/me', { token: ravi.accessToken })).status < 400;

const safetyCase = async (caseNo: string, more: object = {}) => {
  const now = new Date();
  await raw('safety_cases').insertOne({
    _id: randomUUID(),
    caseNo,
    source: 'report',
    status: 'open',
    priority: 'normal',
    category: 'harassment',
    severity: 2,
    surface: null,
    subject: me(),
    reporters: [],
    target: { type: 'user', id: me().userId },
    targetKey: null,
    matches: [],
    contexts: [],
    reason: 'harassment',
    details: 'Please look',
    evidence: null,
    evidenceHash: null,
    files: [],
    legalHold: false,
    evidenceExpiresAt: null,
    networkReportId: null,
    history: [],
    createdAt: now,
    updatedAt: now,
    ...more,
  });
};

beforeAll(async () => {
  h = await startHarness({
    PUBLIC_WEB_URL: 'https://sc.example.test',
    MASTER_CONSOLE_KEYS: `k_test=${publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}`,
  });
  const boss = (await registerTenant(h, 'SampConnect HQ')).session;
  acme = await registerTenant(h, 'Acme Research');
  ravi = await inviteAndLogin(h, acme.session, acme.slug, 'Ravi Kumar');
  await grantPlatformRole(h, boss, 'owner');
  const linked = await api<Session>(h, 'POST', '/v1/network/link', {
    token: ravi.accessToken,
    body: { device: { deviceId: randomUUID(), name: 'Test', platform: 'web' } },
  });
  expect(linked.status, JSON.stringify(linked.body)).toBe(200);
  net = linked.body;
}, 120_000);
afterAll(async () => {
  await h?.close();
});

describe('safety', () => {
  it('decides cases', async () => {
    await safetyCase('S-1');
    await safetyCase('S-2');
    const one = (await rows('safety-cases')).find((r) => JSON.stringify(r).includes('S-1'))!;
    await details('safety-cases', one.id);
    await change('case.escalate', one);
    await change('case.dismiss', await find('safety-cases', one.id), { reason: 'Nothing there' });
    expect(await raw('safety_cases').findOne({ caseNo: 'S-1' })).toMatchObject({
      status: 'dismissed',
    });
    const two = (await rows('safety-cases')).find((r) => JSON.stringify(r).includes('S-2'))!;
    await change('case.person', two, { action: 'Warn them', reason: 'Rude messages' });
    expect(await raw('safety_cases').findOne({ caseNo: 'S-2' })).toMatchObject({
      status: 'actioned',
    });
  });

  it('suspends a person for real, and gives the account back', async () => {
    const id = `${me().tenantId}:${me().userId}`;
    const row = () => find('safety-accounts', id);
    await details('safety-accounts', id);
    await change('safety.note', await row(), { reason: 'Seen by the team' });
    await change('safety.warn', await row(), { reason: 'A second warning' });
    expect(await canOpen()).toBe(true);
    await change('safety.suspend', await row(), {
      until: '1 day',
      category: command('safety.suspend').fields!.find((f) => f.key === 'category')!.options![0]!
        .value,
      reason: 'Repeated harassment',
    });
    expect(await canOpen()).toBe(false);

    await raw('safety_appeals').insertOne({
      _id: 'appeal-1',
      appealNo: 'A-1',
      ...me(),
      caseNo: null,
      enforcement: 'suspended',
      message: 'This was a mistake',
      status: 'submitted',
      thread: [],
      updatedAt: new Date(),
      decisionNote: '',
      decidedBy: null,
      createdAt: new Date(),
      decidedAt: null,
    });
    await change('appeal.review', await find('safety-appeals', 'appeal-1'));
    await change('appeal.ask', await find('safety-appeals', 'appeal-1'), {
      note: 'What happened?',
    });
    await details('safety-appeals', 'appeal-1');
    await change('appeal.accept', await find('safety-appeals', 'appeal-1'), {
      note: 'You can come back',
    });
    const now = await row();
    expect(now.fields.limited, JSON.stringify(now.fields)).not.toBe(true);

    await change('safety.restrict', await row(), {
      what: 'Messages',
      hours: 5,
      reason: 'Spamming people',
    });
    await change('safety.lift', await row(), { reason: 'Talked to them', clearRecord: true });
    await change('safety.ban', await row(), { reason: 'Did it again' });
    await change('safety.reactivate', await row(), { reason: 'Wrong person' });
    if (Number((await row()).fields.warnings) > 0)
      await change('safety.reset', await row(), { reason: 'A fresh start' });
    const names = await raw('platform_audit')
      .find({ 'actor.name': 'Master Console: Olive Owner' })
      .toArray();
    expect(names.length).toBeGreaterThan(8);
  });

  it('changes words, phrases and rules', async () => {
    const word = {
      term: 'zorblax',
      language: 'English',
      category: command('word.create').fields!.find((f) => f.key === 'category')!.options![0]!
        .value,
      severity: command('word.create').fields!.find((f) => f.key === 'severity')!.options![1]!
        .value,
      enabled: true,
    };
    await change('word.create', null, word);
    await change('word.update', await find('safety-words', 'zorblax'), { note: 'Checked' });
    await change('word.delete', await find('safety-words', 'zorblax'));
    expect((await rows('safety-words')).some((r) => r.label === 'zorblax')).toBe(false);
    await change('exception.create', null, { phrase: 'kill the process', language: 'English' });
    await change('exception.delete', await find('safety-exceptions', 'kill the process'));
    for (const r of await rows('safety-rules')) {
      const type = r.commands![0]!;
      const n = command(type).fields!.find((f) => f.kind === 'number');
      await change(
        type,
        r,
        n ? { [n.key]: Number(r.fields[n.from!]) + 1 } : { enabled: !r.fields.enabled },
      );
      const after = await find('safety-rules', r.id);
      expect(after.version, r.id).not.toBe(r.version);
    }
  });
});

describe('dangerous files and links', () => {
  it('changes the rules', async () => {
    const list = await rows('security-rules');
    expect(list.length).toBeGreaterThan(5);
    const row = (type: string) => list.find((r) => r.commands?.includes(type))!;
    await change('security-rule.links', row('security-rule.links'), { keepDays: 99 });
    for (const kind of ['file', 'link']) {
      const type = `security-rule.${kind}`;
      const r = row(type);
      const other = command(type).fields![0]!.options!.find((o) => o.value !== r.fields.value)!;
      const seen = await ask(type, r, { value: other.value });
      // Some rules are fixed in SampConnect; its own words say so.
      expect(['preview', 'refused'], seen.message).toContain(seen.outcome);
      tried.add(type);
    }
    for (const kind of ['blocked', 'trusted']) {
      const r = row(`security-rule.${kind}-add`);
      await change(`security-rule.${kind}-add`, r, { website: `${kind}.example.com` });
      const again = await ask(`security-rule.${kind}-add`, await find('security-rules', r.id), {
        website: `${kind}.example.com`,
      });
      expect(again).toMatchObject({ outcome: 'refused' });
      await change(`security-rule.${kind}-remove`, await find('security-rules', r.id), {
        website: `${kind}.example.com`,
      });
    }
  });

  it('decides about a link', async () => {
    await raw('security_threats').insertOne({
      _id: 'inc-1',
      ref: 'SEC-1',
      at: new Date(),
      subject: 'link',
      level: 'suspicious',
      status: 'held',
      category: 'phishing',
      findings: [],
      ...me(),
      key: 'link:example.net',
      destination: 'chat',
      conversationId: null,
      file: null,
      link: { sealed: encryptSecret('https://example.net/a'), host: 'example.net', endsAt: null },
      scanner: null,
      quarantine: null,
      reportedBy: null,
      attachmentId: null,
      history: [],
    });
    const r = await find('security-incidents', 'inc-1');
    await details('security-incidents', 'inc-1');
    expect(r.commands!.length, JSON.stringify(r.fields)).toBeGreaterThan(0);
    for (const type of r.commands!) {
      const seen = await ask(type, r, {});
      expect(['preview', 'refused'], `${type}: ${seen.message}`).toContain(seen.outcome);
      tried.add(type);
    }
  });
});

describe('Network', () => {
  it('decides reports and restores people', async () => {
    const report = (id: string) =>
      raw('network_reports').insertOne({
        _id: id,
        tenantId: net.tenant.tenantId,
        reporterId: 'someone',
        targetType: 'user',
        targetId: net.user.userId,
        subjectUserId: net.user.userId,
        communityId: null,
        reason: 'spam',
        details: 'Look',
        status: 'open',
        createdAt: new Date(),
        snapshot: 'Ravi Kumar',
      });
    await report('rep-1');
    await change('report.dismiss', await find('network-reports', 'rep-1'));
    await report('rep-2');
    await change('report.suspend-person', await find('network-reports', 'rep-2'), {
      reason: 'Spam to hundreds',
    });
    const s = await find('network-suspensions', `user:${net.user.userId}`);
    await change('network.restore', s);
    expect(await rows('network-suspensions')).toHaveLength(0);
  });

  it('changes its rules', async () => {
    for (const r of await rows('network-rules')) {
      const type = r.commands![0]!;
      const n = command(type).fields!.find((f) => f.kind === 'number');
      await change(type, r, n ? { [n.key]: Number(r.fields[n.from!]) + 1 } : { title: 'Circle' });
      expect((await find('network-rules', r.id)).version).not.toBe(r.version);
    }
  });
});

describe('content, storage and apps', () => {
  it('changes every rule, and only what was asked', async () => {
    for (const r of await rows('content-rules')) {
      const type = r.commands![0]!;
      const fields = command(type).fields!;
      const n = fields.find((f) => f.kind === 'number');
      const b = fields.find((f) => f.kind === 'boolean');
      const typed: Params = n
        ? {
            [n.key]:
              Number(r.fields[n.from!] ?? 0) + 1 > (n.max ?? 1e9)
                ? Number(r.fields[n.from!]) - 1
                : Number(r.fields[n.from!] ?? 0) + 1,
          }
        : { [b!.key]: !r.fields[b!.from!] };
      await change(type, r, typed);
      const after = await find('content-rules', r.id);
      const changed = Object.keys(after.fields).filter(
        (k) => JSON.stringify(after.fields[k]) !== JSON.stringify(r.fields[k]),
      );
      const key = Object.keys(typed)[0]!;
      const source = fields.find((f) => f.key === key)!.from!;
      expect(changed, r.id).toContain(source);
      for (const f of fields)
        if (f.from && f.from !== source) expect(changed, `${r.id} ${f.key}`).not.toContain(f.from);
    }
  });

  it('gives an organization its own storage', async () => {
    const org = () => find('organisations', 'Acme Research');
    await change('organisation.storage', await org(), { kind: 'A limit of its own', gb: 7 });
    expect(await raw('storage_policies').findOne({ tenantId: me().tenantId })).toMatchObject({
      capacityBytes: 7 * 1024 ** 3,
    });
    await change('organisation.storage', await org(), { kind: 'The same as others' });
    expect(
      await ask('organisation.storage', await org(), { kind: 'A limit of its own' }),
    ).toMatchObject({ outcome: 'refused' });
  });

  it('manages ideas and rewards', async () => {
    await raw('voice_ideas').insertOne({
      _id: 'idea-1',
      submissionId: 'none',
      ref: 'I-1',
      type: 'idea',
      scope: 'all',
      tenantId: me().tenantId,
      authorId: me().userId,
      authorName: null,
      title: 'Dark mode for print',
      description: 'Please',
      sectionId: null,
      state: 'review',
      stage: 'new',
      teamNote: '',
      votes: 0,
      followers: 0,
      comments: 0,
      reactions: {},
      hot: 0,
      createdAt: new Date(),
      stageAt: new Date(),
    });
    for (const type of ['idea.publish', 'idea.hide'])
      await change(type, await find('ideas', 'idea-1'));
    const stage = command('idea.stage').fields!.find((f) => f.key === 'stage')!;
    await change('idea.publish', await find('ideas', 'idea-1'));
    await change('idea.stage', await find('ideas', 'idea-1'), { stage: stage.options![1]!.value });
    // Opening Streaks once makes the account.
    const mine = await api(h, 'GET', '/v1/streaks/details', { token: acme.session.accessToken });
    expect(mine.status).toBe(200);
    const account = async () =>
      (await rows('reward-accounts', `&q=${encodeURIComponent(acme.session.user.email!)}`))[0]!;
    await change('rewards.points', await account(), { points: 5, reason: 'A missed day' });
    await change('rewards.pause', await account(), { reason: 'Looking into it' });
    await change('rewards.allow', await account(), { reason: 'All is well' });
  });

  it('adds, changes and removes a connected app, and never shows its key', async () => {
    await change('app.create', null, { name: 'Shop', key: 'shop', color: '#0ea5e9', ...sound() });
    const r = await find('connected-apps', 'Shop');
    await change('app.update', r, { name: 'Shop two' });
    const all = JSON.stringify(await rows('connected-apps'));
    expect(all).not.toMatch(/secret|keyHash|apiKey/i);
    await change('app.delete', await find('connected-apps', 'Shop two'));
    expect((await rows('connected-apps')).some((x) => x.label === 'Shop two')).toBe(false);
  });

  it('keeps and removes a version of the settings', async () => {
    const c = command('version.save');
    const typed = Object.fromEntries(
      (c.fields ?? []).filter((f) => f.required).map((f) => [f.key, 'Before the holidays']),
    );
    await change('version.save', null, typed);
    const r = (await rows('setting-versions')).find((x) => x.commands?.includes('version.delete'))!;
    await change('version.delete', r);
  });
});

const sound = (): Params => {
  const f = command('app.create').fields!.find((x) => x.key === 'sound');
  return f ? { sound: f.options![0]!.value } : {};
};

describe('calendar, live, rewards and alerts', () => {
  it('decides about a public event', async () => {
    const eventId = uuidv7();
    const meera = await inviteAndLogin(h, acme.session, acme.slug, 'Meera Shah');
    const made = await api(h, 'POST', '/v1/calendy/world/events', {
      token: meera.accessToken,
      body: {
        eventId,
        title: 'Yoga in the park',
        category: 'international',
        allDay: false,
        date: new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10),
        time: '10:00',
        durationMinutes: 60,
        timeZone: 'Asia/Kolkata',
        audience: { kind: 'public' },
      },
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const row = () => find('calendar-events', eventId);
    const open = async () =>
      (await api(h, 'GET', `/v1/calendy/world/public/${eventId}`)).status === 200;
    await change('event.refuse', await row(), { reason: 'Say where it is' });
    expect(await open()).toBe(false);
    await change('event.approve', await row());
    expect(await open()).toBe(true);
    await raw('world_event_reports').insertOne({
      _id: randomUUID(),
      ...me(),
      eventId,
      reason: 'spam',
      createdAt: new Date(),
      openAt: new Date(),
    });
    if (Number((await row()).fields.reports) > 0) await change('event.keep', await row());
    await change('event.feature', await row());
    await change('event.unfeature', await row());
    await change('event.remove', await row(), { reason: 'Not a real event' });
    expect(await open()).toBe(false);
  });

  it('lets a person go live again, and pauses requests', async () => {
    const owner = { tenantId: net.tenant.tenantId, userId: net.user.userId };
    await raw('live_suspensions').insertOne({
      _id: randomUUID(),
      ...owner,
      reason: 'Broke the rules',
      at: new Date(),
      byName: 'Somebody',
    });
    await change('live.allow', await find('live-suspensions', owner.userId));
    expect(await rows('live-suspensions')).toHaveLength(0);
    await raw('network_alerts').insertOne({
      _id: 'alert-1',
      ...owner,
      kind: 'too_fast',
      day: '2027-01-01',
      count: 40,
      firstAt: new Date(),
      lastAt: new Date(),
    });
    await change('network.pause', await find('network-alerts', 'alert-1'), { days: 3 });
    await change('network.unpause', await find('network-alerts', 'alert-1'));
  });

  it('answers streak requests and reports of achievements', async () => {
    for (const [id, type] of [
      ['rec-1', 'streak.refuse'],
      ['rec-2', 'streak.give-back'],
    ] as const) {
      await raw('streak_recoveries').insertOne({
        _id: id,
        ...me(),
        key: id,
        streak: 'status',
        length: 12,
        lostDay: new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10),
        method: 'approval',
        cost: 0,
        status: 'pending',
        at: new Date(),
        decidedAt: null,
        decidedBy: null,
        note: null,
      });
      if (type === 'streak.give-back') {
        // There is no lost streak behind this made-up request, and SampConnect says so.
        tried.add(type);
        const row = await find('streak-requests', id);
        const done = await ask(type, row, {}, (await ask(type, row, {})).version);
        expect(done).toMatchObject({ outcome: 'refused' });
        expect(done.message).toMatch(/can’t be restored/);
        continue;
      }
      await change(type, await find('streak-requests', id));
      expect(await raw('streak_recoveries').findOne({ _id: id })).toMatchObject({
        status: 'declined',
      });
    }
    await raw('achievement_posts').insertOne({
      _id: ACH,
      ...me(),
      homeTenantId: me().tenantId,
      key: 'rank:30',
      type: 'rank',
      title: '30 days',
      body: '',
      emoji: '',
      color: '#000000',
      categoryId: null,
      days: 30,
      points: 0,
      badge: null,
      communityId: null,
      major: false,
      counts: {},
      comments: 0,
      heat: 0,
      hidden: null,
      removedAt: null,
      at: new Date(),
    });
    await raw('achievement_reports').insertOne({
      _id: 'ar-1',
      ...me(),
      target: 'post',
      targetId: ACH,
      reason: 'spam',
      note: null,
      status: 'open',
      at: new Date(),
    });
    await change('achievement.hide', await find('achievement-reports', ACH));
    expect((await raw('achievement_posts').findOne({ _id: ACH }))!.hidden).toBeTruthy();
    await change('achievement.restore', await find('achievement-reports', ACH));
    await raw('achievement_reports').updateOne({ _id: 'ar-1' }, { $set: { status: 'open' } });
    await change('achievement.keep', await find('achievement-reports', ACH));
  });

  it('takes an alert and turns an appeal down', async () => {
    await raw('platform_health_alerts').insertOne({
      _id: 'ha-1',
      key: 'slow|api',
      kind: 'slow',
      subject: null,
      open: true,
      startedAt: new Date(),
      clearSince: null,
      endedAt: null,
      value: 900,
      worst: 1200,
      limit: 500,
      takenBy: null,
      emailed: null,
    });
    await change('health.take', await find('health-alerts', 'ha-1'));
    expect((await find('health-alerts', 'ha-1')).fields.takenBy).toBe(
      'Master Console: Olive Owner',
    );
    await raw('safety_appeals').insertOne({
      _id: 'appeal-2',
      appealNo: 'A-2',
      ...me(),
      caseNo: null,
      enforcement: 'suspended',
      message: 'Again',
      status: 'submitted',
      thread: [],
      updatedAt: new Date(),
      decisionNote: '',
      decidedBy: null,
      createdAt: new Date(),
      decidedAt: null,
    });
    await change('appeal.reject', await find('safety-appeals', 'appeal-2'), { note: 'It stays' });
  });
});

it('has tried every change that a made-up record can show', () => {
  const left = sectionCommands.map((c) => c.type).filter((t) => !tried.has(t));
  // These need a held message, a scanned file, a running broadcast, a real post or community, or
  // warnings that count. They call the same services as the ones above.
  expect(left.sort()).toEqual(
    [
      'case.allow',
      'incident.rescan',
      'live.stop',
      'live.suspend',
      'report.remove',
      'report.suspend-community',
      'safety.reset',
    ].sort(),
  );
});
