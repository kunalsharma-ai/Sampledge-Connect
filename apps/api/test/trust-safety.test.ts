import type { AddressInfo } from 'node:net';
import { SMTPServer } from 'smtp-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Conversation,
  type SafetyAccountDetail,
  type SafetyAccountPage,
  type SafetyAppealFile,
  type SafetyAppealRow,
  type SafetyBlockDetails,
  type SafetyCaseDetail,
  type SafetyCasePage,
  type SafetyNotificationRow,
  type SafetyPortal,
  type SafetyReport,
  type SafetyRestrictedDetails,
  type SafetySettings,
  type SafetyStanding,
  type SafetyViolationPage,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { SafetyService } from '../src/safety/safety.service.js';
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

/**
 * Trust & Safety from the first blocked message to the restored account (docs/safety.md). The
 * "bad" words are invented and added in the Console, so no harmful text is needed as test data.
 */
let h: Harness;
let slug: string;
let owner: Session;
let ravi: Session;
let raviPhone: Session;
let lena: Session;
let admin: Session;
let reviewer: Session;
let dm: Conversation;
let smtp: SMTPServer;
const inbox: { to: string; subject: string; raw: string; text: string }[] = [];

const PW = 'temporary password 123';
type Failure<D> = { error: { code: string; message: string; details?: D } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const say = (s: Session, text: string, clientMessageId = uuidv7()) =>
  as<Failure<SafetyBlockDetails>>(s, 'POST', `/v1/conversations/${dm.conversationId}/messages`, {
    clientMessageId,
    content: { text },
  });
const emailOf = (name: string) => `${name.toLowerCase().replace(' ', '.')}@${slug}.test`;
const login = (name: string) =>
  api<Session & Failure<SafetyRestrictedDetails & { reason: string }>>(
    h,
    'POST',
    '/v1/auth/login',
    { body: { tenantSlug: slug, email: emailOf(name), password: PW, device: device() } },
  );
const portal = <T = SafetyPortal>(token: string, method = 'GET', path = '', body?: unknown) =>
  fetch(`${h.url}/v1/safety/portal${path}`, {
    method,
    headers: {
      authorization: `Appeal ${token}`,
      ...(body && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: body instanceof Uint8Array ? body : JSON.stringify(body) } : {}),
  }).then(async (r) => ({ status: r.status, body: (await r.json().catch(() => null)) as T }));
const accountPath = (s: Session) =>
  `/v1/platform/safety/accounts/${owner.tenant.tenantId}/${s.user.userId}`;
const db = () => h.app.get(TenantDb).raw;

async function mail(to: string, subject: RegExp) {
  for (let i = 0; i < 100; i++) {
    const m = inbox.find((x) => x.to === to && subject.test(x.subject));
    if (m) return m;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`no "${subject}" for ${to}: ${inbox.map((x) => `${x.to} ${x.subject}`)}`);
}
const decode = (raw: string) =>
  Buffer.from(
    raw
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-F]{2})/g, (_, x: string) => String.fromCharCode(parseInt(x, 16))),
    'latin1',
  ).toString('utf8');
const subjectOf = (raw: string) =>
  /^Subject: ([^]*?)\r\n(?!\s)/m
    .exec(raw)![1]!
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?UTF-8\?Q\?([^?]*)\?=/gi, (_, x: string) => decode(x.replace(/_/g, ' ')))
    .replace(/=\?UTF-8\?B\?([^?]*)\?=/gi, (_, x: string) => Buffer.from(x, 'base64').toString())
    .replace(/\r\n\s/g, ' ');

beforeAll(async () => {
  smtp = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    onData(stream, session, cb) {
      const chunks: Buffer[] = [];
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        for (const r of session.envelope.rcptTo)
          inbox.push({ to: r.address, raw, subject: subjectOf(raw), text: decode(raw) });
        cb();
      });
    },
  });
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  h = await startHarness({ PUBLIC_WEB_URL: 'https://app.samp.test' });
  const acme = await registerTenant(h, 'Acme Trust');
  slug = acme.slug;
  owner = acme.session;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
  lena = await inviteAndLogin(h, owner, slug, 'Lena Fischer');
  raviPhone = (await login('Ravi Kumar')).body;
  dm = (
    await as<Conversation>(ravi, 'POST', '/v1/conversations', {
      kind: 'dm',
      memberIds: [lena.user.userId],
    })
  ).body;
  const hq = await registerTenant(h, 'SampConnect HQ');
  admin = hq.session;
  reviewer = await inviteAndLogin(h, admin, hq.slug, 'Mod Erator');
  await grantPlatformRole(h, admin, 'owner');
  await grantPlatformRole(h, reviewer, 'moderator');
  const set = await as(admin, 'PUT', '/v1/platform/email', {
    enabled: true,
    values: {
      host: '127.0.0.1',
      port: (smtp.server.address() as AddressInfo).port,
      security: 'none',
      username: '',
      password: '',
      fromName: 'SampConnect',
      from: 'no-reply@samp.test',
      timeout: 5,
    },
    options: { inviteDays: 5, supportEmail: 'support@samp.test' },
  });
  expect(set.status, JSON.stringify(set.body)).toBe(200);
  for (const [term, severity, ambiguous] of [
    ['zorgblat', 3, false],
    ['mildblat', 1, false],
    ['maybeblat', 4, true],
    ['critblat', 5, false],
  ] as const) {
    const r = await as(admin, 'POST', '/v1/platform/safety/terms', {
      term,
      language: 'en',
      category: 'harassment',
      severity,
      ambiguous,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  }
}, 90_000);

afterAll(async () => {
  await h?.close();
  await new Promise<void>((r) => smtp.close(() => r()));
});

describe('from the first warning to the restored account', () => {
  let token = '';
  let caseNo = '';
  let appealId = '';

  it('1-3: blocks before delivery and gives three numbered warnings', async () => {
    const id = uuidv7();
    const r = await say(ravi, 'you zorgblat', id);
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('CONTENT_BLOCKED');
    expect(r.body.error.details!.safety).toMatchObject({
      kind: 'strike',
      category: 'harassment',
      strikes: 1,
      warningsLeft: 2,
      nextSuspendHours: 48,
      title: 'First warning: inappropriate activity detected',
      warning: { number: 1, of: 3, mustAcknowledge: true },
      supportEmail: 'support@samp.test',
    });
    // The same send tried again (a lost answer, the Retry button) is not a second violation.
    expect((await say(ravi, 'you zorgblat', id)).body.error.details!.safety.strikes).toBe(1);

    const chat = await as<{ messages: { content: { text: string } }[] }>(
      lena,
      'GET',
      `/v1/conversations/${dm.conversationId}/messages`,
    );
    expect(JSON.stringify(chat.body)).not.toContain('zorgblat');
    const me = await as<SafetyStanding>(ravi, 'GET', '/v1/safety/me');
    expect(me.body).toMatchObject({ status: 'warned', points: 1, warningsLeft: 2 });
    // Acknowledged once, by the person it is for and nobody else.
    const w = r.body.error.details!.safety.warning!;
    const ack = `/v1/safety/warnings/${w.id}/acknowledge`;
    const mark = async () =>
      (await as<SafetyStanding>(ravi, 'GET', '/v1/safety/me')).body.violations[0]!.acknowledgedAt;
    await as(lena, 'POST', ack);
    expect(await mark()).toBeNull();
    expect((await as(ravi, 'POST', ack)).status).toBe(200);
    expect(await mark()).toBeTruthy();
    // Everything else still works.
    expect((await say(ravi, 'Sorry. Shall we meet at 4 pm?')).status).toBe(200);
    // The second one in a task: every section counts towards the same three warnings.
    const task = await as<Failure<SafetyBlockDetails>>(ravi, 'POST', '/v1/tasks', {
      title: 'Tell them z-o-r-g-b-l-a-t',
    });
    expect(task.body.error.details!.safety).toMatchObject({
      surface: 'work',
      strikes: 2,
      warningsLeft: 1,
      warning: { number: 2, of: 3 },
    });
    expect((await say(ravi, '#ZorgblatDay')).body.error.details!.safety).toMatchObject({
      strikes: 3,
      warningsLeft: 0,
      title: 'Final warning: account suspension imminent',
      warning: { number: 3, of: 3 },
    });
    for (const n of [/^First warning/, /^Second warning/, /^Final warning/]) {
      const m = await mail(emailOf('Ravi Kumar'), n);
      expect(m.text).toContain('2 days');
      expect(m.text.toLowerCase()).not.toContain('zorgblat');
    }
  });

  it('4: the fourth violation locks the account for 2 days on every device at once', async () => {
    const socket = await connect(h, raviPhone.accessToken);
    const gone = new Promise<void>((r) => socket.on('disconnect', () => r()));
    const r = await say(ravi, 'zorgblat again');
    const s = r.body.error.details!.safety;
    expect(s).toMatchObject({ kind: 'suspended', standing: 'suspended', strikes: 4 });
    expect(s.restriction).toMatchObject({ kind: 'suspended', needsApproval: false });
    const hours = (Date.parse(s.restriction!.until!) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(47.9);
    expect(hours).toBeLessThan(48.1);
    caseNo = s.caseNo!;
    token = s.appealToken!;
    expect(caseNo).toMatch(/^SC-/);
    await gone;

    // Both devices: requests and refreshing the session. The reason comes with the refusal.
    for (const d of [ravi, raviPhone]) {
      const req = await as<Failure<SafetyRestrictedDetails & { reason: string }>>(
        d,
        'GET',
        '/v1/conversations',
      );
      expect(req.status).toBe(401);
      expect(req.body.error.details!.reason).toBe('safety_suspended');
      expect(req.body.error.details!.appealToken).toBeUndefined();
      const again = await api<Failure<SafetyRestrictedDetails & { reason: string }>>(
        h,
        'POST',
        '/v1/auth/refresh',
        { body: { refreshToken: d.refreshToken } },
      );
      expect(again.status).toBe(401);
      expect(again.body.error.details).toMatchObject({ reason: 'safety_suspended', caseNo });
      expect(again.body.error.details!.appealToken).toBeTruthy();
    }
    const l = await login('Ravi Kumar');
    expect(l.status).toBe(403);
    expect(l.body.error.details).toMatchObject({ reason: 'safety_suspended', caseNo });
    // Others are not affected.
    expect((await say(lena, 'Hello')).status).toBe(200);
  });

  it('7-8: emails the person and the Console, without what was written', async () => {
    const mine = await mail(emailOf('Ravi Kumar'), /Account Suspension – Action Required/);
    expect(mine.text).toContain(caseNo);
    expect(mine.text).toMatch(/appeal#t=[\w-]{43}/);
    const alert = await mail(admin.user.email!, /Security Alert – User Account Suspended/);
    for (const x of ['Ravi Kumar', emailOf('Ravi Kumar'), 'Acme Trust', ravi.user.userId, caseNo])
      expect(alert.text).toContain(x);
    for (const m of inbox) expect(m.text).not.toContain('zorgblat');
    // People who can't give accounts back don't get the alerts.
    expect(inbox.some((m) => m.to === reviewer.user.email && /Alert/.test(m.subject))).toBe(false);
  });

  it('9: appeals from the locked screen, with a screenshot', async () => {
    const page = await portal(token);
    expect(page.body, JSON.stringify(page.body)).toMatchObject({
      state: 'suspended',
      caseNo,
      category: 'harassment',
      canAppeal: true,
      needsApproval: false,
      supportEmail: 'support@samp.test',
    });
    expect(JSON.stringify(page.body)).not.toContain('zorgblat');
    // The token opens nothing else.
    expect((await api(h, 'GET', '/v1/conversations', { token })).status).toBe(401);
    expect((await portal('x'.repeat(43))).status).toBe(401);

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const fake = new TextEncoder().encode('<html><script>alert(1)</script>');
    expect((await portal(token, 'POST', '/files?name=x.png', fake)).status).toBe(422);
    const file = await portal<SafetyAppealFile>(token, 'POST', '/files?name=proof.png', png);
    expect(file.status, JSON.stringify(file.body)).toBe(201);
    const sent = await portal(token, 'POST', '/messages', {
      message: 'It was a joke between friends, please look at the screenshot.',
      fileIds: [file.body.fileId],
    });
    expect(sent.body.appeals[0]).toMatchObject({ status: 'submitted', caseNo });
    expect(sent.body.appeals[0]!.appealNo).toMatch(/^AP-/);
    expect(sent.body.appeals[0]!.thread[0]!.files[0]!.name).toBe('proof.png');
    expect(sent.body.canAppeal).toBe(false);
    appealId = sent.body.appeals[0]!.appealId;
    await mail(admin.user.email!, /New appeal/);

    const got = await fetch(`${h.url}/v1/platform/safety/appeals/files/${file.body.fileId}`, {
      headers: { authorization: `Bearer ${admin.accessToken}` },
    });
    expect(got.status).toBe(200);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(png);
    expect(got.headers.get('content-disposition')).toContain('attachment');
    const other = await as(lena, 'GET', `/v1/platform/safety/appeals/files/${file.body.fileId}`);
    expect(other.status).toBe(403);
  });

  it('10: the Console reviews it, sees the evidence, and asks for more', async () => {
    const list = await as<SafetyAccountPage>(
      admin,
      'GET',
      '/v1/platform/safety/accounts?status=locked',
    );
    expect(list.body.items[0]!.lock).toMatchObject({ kind: 'suspension', caseNo });
    const c = await as<SafetyCaseDetail>(admin, 'GET', `/v1/platform/safety/cases/${caseNo}`);
    const text = await as<{ text: string }>(
      admin,
      'POST',
      `/v1/platform/safety/cases/${c.body.caseId}/evidence`,
    );
    expect(text.body.text).toBe('zorgblat again');

    const ask = await as<SafetyAppealRow>(
      reviewer,
      'POST',
      `/v1/platform/safety/appeals/${appealId}/decision`,
      { decision: 'ask', note: 'Who were you talking to?' },
    );
    expect(ask.body.status).toBe('info_required');
    await mail(emailOf('Ravi Kumar'), /additional information required/);
    const back = await portal(token, 'POST', '/messages', {
      message: 'To Lena, we play the same game.',
    });
    expect(back.body.appeals[0]!.status).toBe('under_review');
    expect(back.body.appeals[0]!.thread.map((m) => m.from)).toEqual([
      'person',
      'console',
      'person',
    ]);
  });

  it('11: only a Console Admin can give it back early', async () => {
    const lift = { action: 'lift', note: 'Looks fine' };
    expect((await as(owner, 'POST', `${accountPath(ravi)}/action`, lift)).status).toBe(403);
    expect((await as(reviewer, 'POST', `${accountPath(ravi)}/action`, lift)).status).toBe(403);
    const accept = { decision: 'accept', note: 'Thanks, that explains it.' };
    const decide = `/v1/platform/safety/appeals/${appealId}/decision`;
    expect((await as(reviewer, 'POST', decide, accept)).status).toBe(403);
    // The organization's owner switching the member on doesn't help either.
    await as(owner, 'PATCH', `/v1/users/${ravi.user.userId}`, { status: 'active' });
    expect((await login('Ravi Kumar')).status).toBe(403);

    const ok = await as<SafetyAppealRow>(admin, 'POST', decide, accept);
    expect(ok.body, JSON.stringify(ok.body)).toMatchObject({ status: 'approved' });
    expect((await as(admin, 'POST', decide, accept)).status).toBe(409);
  });

  it('12: the account works again, with its chats, and the trail is complete', async () => {
    const back = await login('Ravi Kumar');
    expect(back.status).toBe(200);
    ravi = back.body;
    const chats = await as<unknown>(ravi, 'GET', `/v1/conversations/${dm.conversationId}/messages`);
    expect(JSON.stringify(chats.body)).toContain('Shall we meet at 4 pm?');
    await mail(emailOf('Ravi Kumar'), /open again/);
    expect((await portal(token)).body).toMatchObject({ state: 'active', canAppeal: false });
    const d = await as<SafetyAccountDetail>(admin, 'GET', accountPath(ravi));
    expect(d.body.history.map((x) => x.action)).toEqual(
      expect.arrayContaining([
        'safety.strike',
        'safety.auto_suspension',
        'safety.appeal_filed',
        'safety.appeal_answered',
        'safety.evidence_viewed',
        'safety.lift',
        'safety.appeal_decided',
      ]),
    );
  });

  it('7 days after that, open again by itself, then locked until the Console decides', async () => {
    const again = await say(ravi, 'zorgblat number three');
    const s = again.body.error.details!.safety;
    expect(s.kind).toBe('suspended');
    expect((Date.parse(s.restriction!.until!) - Date.now()) / 3_600_000).toBeGreaterThan(167);
    expect(s.title).toBe('Second account suspension');
    // Taken back as a mistake: the suspension it brought goes with it.
    const seen = await as<SafetyAccountDetail>(admin, 'GET', accountPath(ravi));
    const wrong = seen.body.standing.violations[0]!.id;
    const act = (body: object) =>
      as<SafetyAccountDetail>(admin, 'POST', `${accountPath(ravi)}/action`, body);
    const undone = await act({
      action: 'dismiss_violation',
      violationId: wrong,
      note: 'It was a product name',
    });
    expect(undone.body, JSON.stringify(undone.body)).toMatchObject({ suspensions: 1, lock: null });
    expect(undone.body.standing.violations[0]).toMatchObject({ dismissed: true, points: 0 });
    ravi = (await login('Ravi Kumar')).body;

    await say(ravi, 'zorgblat number four');
    expect((await login('Ravi Kumar')).status).toBe(403);
    await db()
      .collection('safety_accounts')
      .updateMany(
        { userId: ravi.user.userId },
        { $set: { 'lock.until': new Date(Date.now() - 1000) } },
      );
    await h.app.get(SafetyService).sweepLocks();
    const open = await login('Ravi Kumar');
    expect(open.status).toBe(200);
    ravi = open.body;
    const after = await as<SafetyAccountDetail>(admin, 'GET', accountPath(ravi));
    expect(after.body.suspensions).toBe(2);
    expect(after.body.standing.violations.length).toBeGreaterThanOrEqual(5);

    // Written on a sticker from the Creative Studio it counts the same.
    const sticker = await as<Failure<SafetyBlockDetails>>(
      ravi,
      'POST',
      `/v1/conversations/${dm.conversationId}/messages`,
      {
        clientMessageId: uuidv7(),
        content: { text: 'Hello' },
        creative: { kind: 'sticker', spec: { art: { e: '🤣', s: '3d' }, caption: 'you zorgblat' } },
      },
    );
    const last = sticker.body.error.details!.safety;
    expect(last.restriction).toMatchObject({ kind: 'suspended', until: null, needsApproval: true });
    expect(last.title).toBe('Account disabled');
    await mail(admin.user.email!, /permanent restriction/);
    const due = await as<SafetyAccountPage>(
      admin,
      'GET',
      '/v1/platform/safety/accounts?status=due',
    );
    expect(due.body.total).toBe(1);

    // Disabling for good, and giving it back, are for a Console Admin with a written reason.
    const ban = { action: 'ban', note: 'Two suspensions and it went on' };
    expect((await as(reviewer, 'POST', `${accountPath(ravi)}/action`, ban)).status).toBe(403);
    expect((await act({ action: 'ban' })).status).toBe(400);
    expect((await act(ban)).body.person.status).toBe('banned');
    expect((await act({ action: 'reactivate', note: 'Appeal by phone' })).body.lock).toBeNull();
    ravi = (await login('Ravi Kumar')).body;
    expect(ravi.accessToken).toBeTruthy();
    // Unblocking keeps the count; starting it again is a separate step.
    const kept = await as<SafetyAccountDetail>(admin, 'GET', accountPath(ravi));
    expect(kept.body.points).toBeGreaterThan(3);
    const reset = await act({ action: 'reset_strikes', note: 'A fresh start' });
    expect(reset.body).toMatchObject({ points: 0, suspensions: 0 });
    expect(reset.body.standing.violations.length).toBe(kept.body.standing.violations.length);
    expect(
      (await say(ravi, 'zorgblat once more')).body.error.details!.safety.warning,
    ).toMatchObject({
      number: 1,
    });
  });
});

describe('proportionate', () => {
  it('mild words warn without counting, until they add up', async () => {
    const kinds = [];
    for (let i = 0; i < 3; i++)
      kinds.push((await say(lena, `mildblat ${i}`)).body.error.details!.safety.kind);
    expect(kinds).toEqual(['mild', 'mild', 'strike']);
    expect((await say(lena, 'All good now')).status).toBe(200);
  });

  it('holds what is uncertain, and lets it through once a person allows it', async () => {
    const text = 'maybeblat at the workshop';
    const held = await say(lena, text);
    expect(held.body.error.details!.safety).toMatchObject({ kind: 'held', strikes: 1 });
    const id = held.body.error.details!.safety.caseNo!;
    expect((await say(lena, text)).body.error.details!.safety.caseNo).toBe(id);
    const q = await as<SafetyCasePage>(admin, 'GET', '/v1/platform/safety/cases?source=held');
    expect(q.body.items.map((c) => c.caseNo)).toEqual([id]);
    const ok = await as(
      admin,
      'POST',
      `/v1/platform/safety/cases/${q.body.items[0]!.caseId}/action`,
      { action: 'approve_content', note: 'A workshop tool' },
    );
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect((await say(lena, text)).status).toBe(200);
  });

  it('critical incidents lock at once, without an end date, as the first alert', async () => {
    const kim = await inviteAndLogin(h, owner, slug, 'Kim Park');
    const r = await as<Failure<SafetyBlockDetails>>(kim, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'critblat club',
      memberIds: [lena.user.userId],
    });
    expect(r.body.error.details!.safety).toMatchObject({ kind: 'suspended', severity: 5 });
    expect(r.body.error.details!.safety.restriction!.until).toBeNull();
    const m = await mail(admin.user.email!, /URGENT/);
    expect(m.raw).toMatch(/X-Priority: 1/i);
  });
});

describe('every section', () => {
  let mia: Session;
  beforeAll(async () => {
    mia = await inviteAndLogin(h, owner, slug, 'Mia Costa');
    const saved = await as<{ settings: SafetySettings }>(
      admin,
      'GET',
      '/v1/platform/safety/settings',
    );
    const { settings } = saved.body;
    // Only the coverage is of interest here.
    settings.enforcement.warnings = 10;
    const r = await as(admin, 'PUT', '/v1/platform/safety/settings', settings);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  });

  it.each([
    ['work', 'POST', '/v1/projects', { name: 'you zorgblat' }],
    ['work', 'POST', '/v1/boards', { name: 'Plan', description: 'you zorgblat' }],
    ['work', 'POST', '/v1/approvals', { title: 'Budget', description: 'z_o_r_g_b_l_a_t' }],
    ['event', 'POST', '/v1/meetings', { title: 'you zorgblat' }],
    ['event', 'POST', '/v1/calendy/events', { title: 'Lunch', notes: 'you zorgblat' }],
    ['games', 'POST', '/v1/games/teams', { name: 'zorgblat team' }],
    ['profile', 'PUT', '/v1/me/status', { text: 'you zorgblat' }],
    ['comment', 'POST', '/v1/celebrations/birthdays/x/wishes', { text: 'you zorgblat' }],
    ['group_info', 'POST', '/v1/network/communities', { name: 'Zorg-blat club' }],
    ['other', 'POST', '/v1/a-section-added-later', { title: 'you zorgblat' }],
  ] as const)('%s: %s %s', async (surface, method, path, body) => {
    const r = await as<Failure<SafetyBlockDetails>>(mia, method, path, body);
    // A route that does not exist yet has no handler to protect.
    if (path.includes('added-later')) return expect(r.status).toBe(404);
    expect(r.status, JSON.stringify(r.body)).toBe(422);
    expect(r.body.error.details!.safety.surface).toBe(surface);
  });

  it('a report that quotes the words is never held against the reporter', async () => {
    const before = await as<SafetyStanding>(lena, 'GET', '/v1/safety/me');
    const msg = await as<{ messageId: string }>(
      mia,
      'POST',
      `/v1/conversations/${dm.conversationId}/messages`,
      { clientMessageId: uuidv7(), content: { text: 'hi' } },
    );
    expect(msg.status).not.toBe(200); // not in that chat
    const r = await as(lena, 'POST', '/v1/safety/reports', {
      targetType: 'profile',
      targetId: mia.user.userId,
      reason: 'harassment',
      details: 'She wrote “you zorgblat” to me',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const after = await as<SafetyStanding>(lena, 'GET', '/v1/safety/me');
    expect(after.body.points).toBe(before.body.points);
  });

  it('messages that only add up together are delivered and shown to a person', async () => {
    const talk = [
      'I will send the customer list',
      'the whole customer database',
      'to our competitor before I leave',
    ];
    for (const t of talk) expect((await say(lena, t)).status).toBe(200);
    const q = await as<SafetyCasePage>(
      admin,
      'GET',
      '/v1/platform/safety/cases?category=organizational',
    );
    expect(q.body.total).toBe(1);
  });
});

describe('Console', () => {
  it('lists violations, reports a range and exports it without any text', async () => {
    const v = await as<SafetyViolationPage>(
      reviewer,
      'GET',
      '/v1/platform/safety/violations?kind=strike&q=ravi',
    );
    expect(v.body.total).toBe(7);
    expect(v.body.items[0]).toMatchObject({ language: 'en', strike: true, evidenceKept: true });
    const text = await as<{ text: string }>(
      admin,
      'POST',
      `/v1/platform/safety/violations/${v.body.items.at(-1)!.id}/evidence`,
    );
    expect(text.body.text).toBe('you zorgblat');

    const r = await as<SafetyReport>(reviewer, 'GET', '/v1/platform/safety/report');
    expect(r.body.totals).toMatchObject({ suspensions: 5, appeals: 1, appealsApproved: 1 });
    expect(r.body.daily).toHaveLength(30);
    expect(r.body.repeatOffenders.map((x) => x.person.name)).toContain('Ravi Kumar');
    for (const kind of ['violations', 'summary']) {
      const file = await fetch(`${h.url}/v1/platform/safety/report/export?kind=${kind}`, {
        headers: { authorization: `Bearer ${admin.accessToken}` },
      });
      expect(file.headers.get('content-type')).toContain('text/csv');
      expect(await file.text()).not.toContain('zorgblat');
    }
    expect((await as(owner, 'GET', '/v1/platform/safety/report')).status).toBe(403);
    const n = await as<SafetyNotificationRow[]>(admin, 'GET', '/v1/platform/safety/notifications');
    expect(
      n.body.some((x) => x.category === 'account_safety_suspended' && x.status === 'sent'),
    ).toBe(true);
  });
});
