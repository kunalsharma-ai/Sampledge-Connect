import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer as createTcp, type AddressInfo, type Server } from 'node:net';
import { SMTPServer } from 'smtp-server';
import type {
  AccountInvitation,
  CreatedClient,
  EmailCheckResult,
  EmailDelivery,
  EmailLogPage,
  EmailOverview,
  EmailTemplateInfo,
  EmailTemplatePreview,
  InvitationPreview,
  InvitedMember,
  OwnerInvite,
  Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { InvitationsService } from '../src/invitations/invitations.service.js';
import { MailerService } from '../src/mail/mailer.service.js';
import {
  api,
  device,
  grantPlatformRole,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * SMTP and account emails against a real mail server (docs/email.md): settings are proven
 * before the console says "Connected", every new account gets an activation link instead of a
 * password, and every email is in the log with what became of it.
 */
const SMTP_USER = 'mailer@samp.test';
const SMTP_PASS = 'smtp-secret-9481';
const PW = 'a password I picked 1';

let h: Harness;
let consoleAdmin: Session;
let smtp: SMTPServer;
let port: number;
let inbox: { to: string; raw: string; text: string }[] = [];
let mode: 'ok' | 'busy' | 'refuse' = 'ok';
let hung: Server;

const as = <T>(s: Session | null, method: string, path: string, body?: unknown) =>
  api<T & { error?: { message: string; details?: { reason?: string } } }>(h, method, path, {
    token: s?.accessToken,
    body,
  });
const db = () => h.app.get(TenantDb).raw;

/** Undo quoted-printable and return the plain text part. */
function plain(raw: string) {
  const part = /content-type: text\/plain[^]*?\r\n\r\n([^]*?)\r\n--/i.exec(raw)?.[1] ?? raw;
  const quoted = /content-type: text\/plain[^]*?quoted-printable/i.test(raw);
  if (!quoted) return part;
  return Buffer.from(
    part
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-F]{2})/g, (_, x: string) => String.fromCharCode(parseInt(x, 16))),
    'latin1',
  ).toString('utf8');
}
async function mailTo(to: string, match = /./, after = 0) {
  for (let i = 0; i < 100; i++) {
    const m = inbox.slice(after).find((x) => x.to === to && match.test(x.raw));
    if (m) return m;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`no email for ${to}: ${inbox.map((x) => x.to).join(', ')}`);
}
const tokenIn = (text: string) => /activate#token=([\w-]+)/.exec(text)![1]!;
const accept = (token: string, newPassword = PW) =>
  as<{ tenantSlug: string }>(null, 'POST', '/v1/auth/invitation/accept', { token, newPassword });
const login = (email: string, password = PW, extra: object = {}) =>
  as<Session>(null, 'POST', '/v1/auth/login', { email, password, device: device(), ...extra });
const settings = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  values: {
    host: '127.0.0.1',
    port,
    security: 'none',
    username: SMTP_USER,
    password: SMTP_PASS,
    fromName: 'SampConnect',
    from: 'no-reply@samp.test',
    replyTo: 'help@samp.test',
    timeout: 5,
    allowSelfSigned: false,
    ...over,
  },
  options: { inviteDays: 5, supportEmail: 'support@samp.test' },
});

beforeAll(async () => {
  smtp = new SMTPServer({
    authMethods: ['PLAIN', 'LOGIN'],
    disabledCommands: ['STARTTLS'],
    allowInsecureAuth: true,
    onAuth(auth, _s, cb) {
      if (auth.username === SMTP_USER && auth.password === SMTP_PASS)
        return cb(null, { user: auth.username });
      cb(Object.assign(new Error('5.7.8 Authentication failed'), { responseCode: 535 }));
    },
    onRcptTo(_a, _s, cb) {
      if (mode === 'busy')
        return cb(Object.assign(new Error('4.7.1 Try again later'), { responseCode: 451 }));
      if (mode === 'refuse')
        return cb(Object.assign(new Error('5.1.1 No such mailbox'), { responseCode: 550 }));
      cb();
    },
    onData(stream, session, cb) {
      const chunks: Buffer[] = [];
      stream.on('data', (c: Buffer) => chunks.push(c));
      stream.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        for (const r of session.envelope.rcptTo)
          inbox.push({ to: r.address, raw, text: plain(raw) });
        cb();
      });
    },
  });
  await new Promise<void>((r) => smtp.listen(0, '127.0.0.1', r));
  port = (smtp.server.address() as AddressInfo).port;
  hung = createTcp(() => undefined);
  await new Promise<void>((r) => hung.listen(0, '127.0.0.1', r));

  h = await startHarness({ PUBLIC_WEB_URL: 'https://app.samp.test' });
  const t = await registerTenant(h, 'Console seed');
  consoleAdmin = t.session;
  await grantPlatformRole(h, consoleAdmin);
});
afterAll(async () => {
  await h?.close();
  await new Promise<void>((r) => smtp.close(() => r()));
  hung.close();
});

describe('Email (SMTP) settings', () => {
  it('starts as not set up, and only Console Admins get in', async () => {
    const o = await as<EmailOverview>(consoleAdmin, 'GET', '/v1/platform/email');
    expect(o.status, JSON.stringify(o.body)).toBe(200);
    expect(o.body.connection.state).toBe('not_set_up');
    const org = (await registerTenant(h, 'Outsider')).session;
    for (const [m, p] of [
      ['GET', ''],
      ['GET', '/log'],
      ['GET', '/templates'],
      ['GET', '/templates/test'],
      ['POST', '/templates/test/test'],
      ['PUT', ''],
      ['POST', '/check'],
      ['POST', '/test'],
      ['POST', '/log/retry-failed'],
    ] as const)
      expect(
        (await as(org, m, `/v1/platform/email${p}`, m === 'GET' ? undefined : {})).status,
      ).toBe(403);
  });

  it('a wrong password is saved as failing, never as connected', async () => {
    const r = await as<EmailOverview>(
      consoleAdmin,
      'PUT',
      '/v1/platform/email',
      settings({ password: 'wrong' }),
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.connection.state).toBe('failing');
    expect(r.body.connection.message).toMatch(/password/i);
    const conn = await as<EmailCheckResult>(consoleAdmin, 'POST', '/v1/platform/email/check', {
      what: 'connection',
    });
    expect(conn.body.ok, conn.body.message).toBe(true);
    const auth = await as<EmailCheckResult>(consoleAdmin, 'POST', '/v1/platform/email/check', {
      what: 'authentication',
    });
    expect(auth.body.ok).toBe(false);
  });

  it('a server that never answers ends at the chosen timeout', async () => {
    const started = Date.now();
    const r = await as<EmailCheckResult>(consoleAdmin, 'POST', '/v1/platform/email/check', {
      what: 'connection',
      values: { ...settings().values, port: (hung.address() as AddressInfo).port },
    });
    expect(r.body.ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(9000);
  });

  it('is "verified" after the sign-in and "connected" only once an email was accepted', async () => {
    const saved = await as<EmailOverview>(consoleAdmin, 'PUT', '/v1/platform/email', settings());
    expect(saved.body.connection.state, saved.body.connection.message).toBe('verified');
    expect(JSON.stringify(saved.body)).not.toContain(SMTP_PASS);
    const sent = await as<EmailDelivery>(consoleAdmin, 'POST', '/v1/platform/email/test', {
      to: 'me@samp.test',
    });
    expect(sent.body.status, sent.body.failureReason ?? '').toBe('sent');
    expect(sent.body.smtpResponse).toMatch(/^250/);
    const got = await mailTo('me@samp.test');
    expect(got.raw).toMatch(/From: "?SampConnect"? <no-reply@samp\.test>/);
    expect(got.raw).toMatch(/Reply-To: .*help@samp\.test/);
    const o = await as<EmailOverview>(consoleAdmin, 'GET', '/v1/platform/email');
    expect(o.body.connection.state).toBe('connected');
    expect(o.body.options).toEqual({ inviteDays: 5, supportEmail: 'support@samp.test' });
  });

  it('changed settings have to prove themselves again', async () => {
    const r = await as<EmailOverview>(
      consoleAdmin,
      'PUT',
      '/v1/platform/email',
      settings({ fromName: 'SampConnect Team' }),
    );
    expect(r.body.connection.state).toBe('verified');
  });
});

let org: CreatedClient['org'];
let owner: Session;

describe('Email templates', () => {
  it('lists, previews and sends any of them', async () => {
    const list = await as<{ items: EmailTemplateInfo[] }>(
      consoleAdmin,
      'GET',
      '/v1/platform/email/templates',
    );
    expect(list.body.items.length).toBeGreaterThan(30);
    const p = await as<EmailTemplatePreview>(
      consoleAdmin,
      'GET',
      '/v1/platform/email/templates/invite_member?color=%23B91C1C',
    );
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body.html).toContain('#B91C1C');
    expect(p.body.html).toContain('data:image/png;base64,');
    expect(p.body.html).not.toContain('cid:');
    const bad = '/v1/platform/email/templates/invite_member?color=red;x';
    expect((await as(consoleAdmin, 'GET', bad)).status).toBe(400);
    expect((await as(consoleAdmin, 'GET', '/v1/platform/email/templates/nope')).status).toBe(404);

    const n = inbox.length;
    const sent = await as<EmailDelivery>(
      consoleAdmin,
      'POST',
      '/v1/platform/email/templates/meeting_invite/test',
      { to: 'look@samp.test' },
    );
    expect(sent.body).toMatchObject({ status: 'sent', category: 'test' });
    const { raw } = await mailTo('look@samp.test', /./, n);
    expect(raw).toMatch(/Subject: \[Test\] Invitation: Project kickoff/);
    // The pictures travel inside the email.
    expect(raw).toMatch(/Content-ID: <sc-meeting>/i);
    expect(raw).toMatch(/Content-ID: <sc-logo>/i);
  });
});

describe('accounts are activated by email', () => {
  it('1: the Console Admin creates a client and its Super Admin gets the invitation', async () => {
    const r = await as<CreatedClient>(consoleAdmin, 'POST', '/v1/platform/clients', {
      company: { name: 'Saurabh Technologies', slug: 'saurabh-tech' },
      owner: { name: 'Saurabh Gupta', email: 'saurabh@st.test' },
      plan: { planId: null, seats: 25 },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.invite).toMatchObject({ emailed: true, link: null });
    org = r.body.org;
    const m = await mailTo('saurabh@st.test');
    for (const s of [
      'Saurabh Technologies',
      'SampConnect',
      'Saurabh Gupta',
      'Super Admin',
      'saurabh@st.test',
      'https://app.samp.test/activate#token=',
      'https://app.samp.test/login',
      'support@samp.test',
    ])
      expect(m.text, s).toContain(s);
    expect(m.text).toMatch(/Expires: \d+ \w+ \d{4}/);
    expect(m.text).not.toMatch(/your password is|temporary password/i);
  });

  it('6, 7: nobody can sign in before activating; the link shows the account and works once', async () => {
    const early = await login('saurabh@st.test');
    expect(early.body.error?.details?.reason).toBe('verification_required');
    const token = tokenIn((await mailTo('saurabh@st.test')).text);
    const stored = await db()
      .collection('account_invitations')
      .findOne({ email: 'saurabh@st.test' });
    expect(JSON.stringify(stored)).not.toContain(token);
    const p = await as<InvitationPreview>(null, 'POST', '/v1/auth/invitation', { token });
    expect(p.body).toMatchObject({
      status: 'pending',
      email: 'saurabh@st.test',
      roleLabel: 'Super Admin',
      organizationName: 'Saurabh Technologies',
    });
    expect((await accept(token, 'short')).status).toBe(400);
    const both = await Promise.all([accept(token), accept(token)]);
    expect(both.map((x) => x.status).filter((s) => s === 200)).toHaveLength(1);
    expect((await accept(token, 'another password 2')).status).toBeGreaterThanOrEqual(400);
    await mailTo('saurabh@st.test', /Subject: .*active/i);
    const s = await login('saurabh@st.test');
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    owner = s.body;
    expect((await accept('x'.repeat(43))).status).toBe(404);
  });

  it('2 to 5: people added by the Super Admin are emailed with their role', async () => {
    for (const [name, role] of [
      ['Asha Admin', 'admin'],
      ['Mohan Member', 'member'],
    ] as const) {
      const email = `${role}@st.test`;
      const r = await as<InvitedMember>(owner, 'POST', '/v1/users', {
        displayName: name,
        email,
        role,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.invite).toMatchObject({ emailed: true, link: null });
      const m = await mailTo(email);
      expect(m.text).toContain(role === 'admin' ? 'Admin' : 'Member');
      expect(m.text).toContain('Saurabh Technologies');
      expect((await accept(tokenIn(m.text))).status).toBe(200);
      const s = await login(email);
      expect(s.status).toBe(200);
      expect(s.body.user.role).toBe(role);
    }
  });

  it('a repeated click makes neither a second account nor a second email', async () => {
    const body = { displayName: 'Dia Double', email: 'dia@st.test', role: 'member' };
    const r = await Promise.all([
      as<InvitedMember>(owner, 'POST', '/v1/users', body),
      as<InvitedMember>(owner, 'POST', '/v1/users', body),
    ]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    const id = r.find((x) => x.status === 201)!.body.userId;
    const again = await as(owner, 'POST', `/v1/admin/invitations/${id}/resend`);
    expect(again.status).toBe(429);
    expect(inbox.filter((m) => m.to === 'dia@st.test')).toHaveLength(1);
  });

  it('sending again replaces the link, cancelling ends it', async () => {
    const list = await as<AccountInvitation[]>(owner, 'GET', '/v1/admin/invitations');
    const dia = list.body.find((i) => i.email === 'dia@st.test')!;
    expect(dia).toMatchObject({ status: 'pending', roleLabel: 'Member' });
    expect(dia.delivery?.status).toBe('sent');
    const first = tokenIn((await mailTo('dia@st.test')).text);
    await db()
      .collection('account_invitations')
      .updateOne({ userId: dia.userId }, { $set: { lastSentAt: new Date(0) } });
    const n = inbox.length;
    const r = await as(owner, 'POST', `/v1/admin/invitations/${dia.userId}/resend`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const second = tokenIn((await mailTo('dia@st.test', /./, n)).text);
    expect(second).not.toBe(first);
    expect((await accept(first)).status).toBe(404);
    const revoked = await as(owner, 'POST', `/v1/admin/invitations/${dia.userId}/revoke`);
    expect(revoked.status).toBe(200);
    expect((await accept(second)).status).toBe(404);
    expect((await login('dia@st.test')).status).toBeGreaterThanOrEqual(400);
  });

  it('members can’t invite, list or resend', async () => {
    const m = (await login('member@st.test')).body;
    expect(
      (await as(m, 'POST', '/v1/users', { displayName: 'X', email: 'x@st.test', role: 'member' }))
        .status,
    ).toBe(403);
    expect((await as(m, 'GET', '/v1/admin/invitations')).status).toBe(403);
    const admin = (await login('admin@st.test')).body;
    // Another organization's people are out of reach, whatever the id.
    const other = (await registerTenant(h, 'Elsewhere')).session;
    expect(
      (await as(other, 'POST', `/v1/admin/invitations/${admin.user.userId}/resend`)).status,
    ).toBe(404);
  });
});

describe('when email fails', () => {
  it('12, 13: a busy server is logged and tried again by itself', async () => {
    mode = 'busy';
    const r = await as<InvitedMember>(owner, 'POST', '/v1/users', {
      displayName: 'Bela Busy',
      email: 'bela@st.test',
      role: 'member',
    });
    expect(r.status).toBe(201);
    expect(r.body.invite.emailed).toBe(false);
    const log = await as<EmailLogPage>(
      consoleAdmin,
      'GET',
      '/v1/platform/email/log?q=bela%40st.test',
    );
    expect(log.status, JSON.stringify(log.body)).toBe(200);
    expect(log.body.items[0]).toMatchObject({
      to: 'bela@st.test',
      category: 'invite_member',
      status: 'queued',
      organization: { id: org.tenantId, name: 'Saurabh Technologies' },
      userId: r.body.userId,
    });
    expect(log.body.items[0]!.smtpResponse).toMatch(/451/);
    expect(JSON.stringify(log.body)).not.toContain('token=');
    mode = 'ok';
    await db()
      .collection('email_deliveries')
      .updateOne({ to: 'bela@st.test' }, { $set: { nextAttemptAt: new Date(0) } });
    await h.app.get(MailerService).sweep();
    const m = await mailTo('bela@st.test');
    expect((await accept(tokenIn(m.text))).status).toBe(200);
    await mailTo('bela@st.test', /Subject: .*active/i);
    const after = await as<EmailLogPage>(
      consoleAdmin,
      'GET',
      '/v1/platform/email/log?q=bela%40st.test&category=invite_member',
    );
    expect(after.body.items[0]).toMatchObject({ status: 'sent', retryCount: 1 });
  });

  it('a refused address is a failure with the reason, and can be retried from the console', async () => {
    mode = 'refuse';
    const r = await as<InvitedMember>(owner, 'POST', '/v1/users', {
      displayName: 'Rita Refused',
      email: 'rita@st.test',
      role: 'member',
    });
    expect(r.body.invite.emailed).toBe(false);
    expect(r.body.invite.link).toMatch(/activate#token=/);
    const failed = await as<EmailLogPage>(
      consoleAdmin,
      'GET',
      '/v1/platform/email/log?status=failed',
    );
    const row = failed.body.items.find((i) => i.to === 'rita@st.test')!;
    expect(row.failureReason).toBeTruthy();
    expect(row.retryable).toBe(true);
    mode = 'ok';
    const again = await as<EmailDelivery>(
      consoleAdmin,
      'POST',
      `/v1/platform/email/log/${row.id}/retry`,
    );
    expect(again.body.status, JSON.stringify(again.body)).toBe('sent');
    await mailTo('rita@st.test');
    expect((await as(consoleAdmin, 'POST', `/v1/platform/email/log/${row.id}/retry`)).status).toBe(
      409,
    );
  });

  it('"Retry failed" sends everything that failed', async () => {
    mode = 'refuse';
    await as(owner, 'POST', '/v1/users', {
      displayName: 'Fay Failed',
      email: 'fay@st.test',
      role: 'member',
    });
    mode = 'ok';
    const r = await as<{ queued: number }>(
      consoleAdmin,
      'POST',
      '/v1/platform/email/log/retry-failed',
    );
    expect(r.body.queued).toBe(1);
    await h.app.get(MailerService).sweep();
    await mailTo('fay@st.test');
  });

  it('an organization whose own email is switched off still gets account emails', async () => {
    const own = await as(owner, 'PUT', '/v1/admin/integrations/smtp', {
      enabled: false,
      values: settings({ host: 'mail.invalid' }).values,
    });
    expect([200, 403]).toContain(own.status);
    const r = await as<InvitedMember>(owner, 'POST', '/v1/users', {
      displayName: 'Omar Own',
      email: 'omar@st.test',
      role: 'member',
    });
    expect(r.body.invite.emailed).toBe(true);
  });
});

describe('the rest of an account’s life', () => {
  it('reminds a day before the end, says when it ended, and the person can ask again', async () => {
    const inv = await db().collection('account_invitations').findOne({ email: 'omar@st.test' });
    const set = (x: object) =>
      db().collection('account_invitations').updateOne({ _id: inv!._id }, { $set: x });
    await set({
      expiresAt: new Date(Date.now() + 3_600_000),
      lastSentAt: new Date(Date.now() - 4 * 86_400_000),
    });
    let n = inbox.length;
    await h.app.get(InvitationsService).sweep();
    await h.app.get(InvitationsService).sweep();
    await mailTo('omar@st.test', /./, n);
    expect(inbox.slice(n)).toHaveLength(1);
    await set({ expiresAt: new Date(Date.now() - 1000) });
    n = inbox.length;
    await h.app.get(InvitationsService).sweep();
    const ended = await mailTo('omar@st.test', /./, n);
    const token = tokenIn(ended.text);
    const p = await as<InvitationPreview>(null, 'POST', '/v1/auth/invitation', { token });
    expect(p.body.status).toBe('expired');
    const no = await accept(token);
    expect(no.body.error?.details?.reason).toBe('invitation_expired');
    n = inbox.length;
    expect((await as(null, 'POST', '/v1/auth/invitation/renew', { token })).status).toBe(200);
    const fresh = await mailTo('omar@st.test', /./, n);
    expect((await accept(tokenIn(fresh.text))).status).toBe(200);
    expect((await login('omar@st.test')).status).toBe(200);
  });

  it('11: forgot password sends a reset link, or the invitation if never activated', async () => {
    let n = inbox.length;
    await as(null, 'POST', '/v1/auth/password/forgot', {
      tenantSlug: 'saurabh-tech',
      email: 'member@st.test',
    });
    const m = await mailTo('member@st.test', /./, n);
    const token = /reset-password#token=([\w-]+)/.exec(m.text)![1]!;
    expect(
      (
        await as(null, 'POST', '/v1/auth/password/reset', {
          token,
          newPassword: 'a changed password 3',
        })
      ).status,
    ).toBeLessThan(300);
    expect((await login('member@st.test', 'a changed password 3')).status).toBe(200);
    await db()
      .collection('account_invitations')
      .updateOne({ email: 'fay@st.test' }, { $set: { lastSentAt: new Date(0) } });
    n = inbox.length;
    await as(null, 'POST', '/v1/auth/password/forgot', {
      tenantSlug: 'saurabh-tech',
      email: 'fay@st.test',
    });
    expect((await mailTo('fay@st.test', /./, n)).text).toContain('/activate#token=');
  });

  it('suspending and reactivating tells the person', async () => {
    const id = (await login('member@st.test', 'a changed password 3')).body.user.userId;
    const act = (action: string) =>
      as(consoleAdmin, 'POST', `/v1/platform/orgs/${org.tenantId}/accounts/${id}/actions`, {
        action,
        reason: 'Checking',
      });
    let n = inbox.length;
    const r = await act('suspend');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await mailTo('member@st.test', /suspended|paused/i, n);
    n = inbox.length;
    expect((await act('reactivate')).status).toBe(200);
    await mailTo('member@st.test', /reactivated|active/i, n);
  });

  it('a Console Admin is invited as "Console Admin", never as Super Admin', async () => {
    const r = await as<{ invite: OwnerInvite }>(
      consoleAdmin,
      'POST',
      '/v1/platform/admins/console',
      { name: 'Cora Console', email: 'cora@samp.test', role: 'owner' },
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.invite.emailed).toBe(true);
    const m = await mailTo('cora@samp.test');
    expect(m.text).toContain('Console Admin');
    expect(m.text).not.toContain('Super Admin');
    expect(m.text).toContain('https://app.samp.test/console');
  });

  it('keeps an audit trail and never logs a secret', async () => {
    const acts = (
      await db().collection('audit_logs').find({ tenantId: org.tenantId }).toArray()
    ).map((a) => a.action);
    for (const a of [
      'member.invitation_sent',
      'member.invitation_resent',
      'member.invitation_revoked',
      'member.account_activated',
    ])
      expect(acts).toContain(a);
    const all = JSON.stringify([
      await db().collection('audit_logs').find().toArray(),
      await db().collection('email_deliveries').find().toArray(),
      await db().collection('integration_settings').find().toArray(),
    ]);
    expect(all).not.toContain(SMTP_PASS);
    expect(all).not.toContain('token=');
  });
});
