import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MongoClient } from 'mongodb';
import type { EmailCodeStatus, MfaChallenge, OneTimeCodeSent } from '@sampledge/contracts';
import { MailerService, type OutgoingMail } from '../src/mail/mailer.service.js';
import { ConsoleSetupService } from '../src/platform/console-setup.service.js';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/**
 * One-time codes by email (docs/super-admin.md): the setup page code goes to the email typed,
 * and console accounts can turn on email sign-in codes in My account (off by default).
 */
let h: Harness;
let mongo: MongoClient;
const EMAIL = 'kunal@sampconnect.test';
const PASSWORD = 'Console setup password 1!';
/** Emails "sent" by the API in this test (SMTP is faked). */
const outbox: OutgoingMail[] = [];
let smtpOn = true;
const lastCode = () => /\b(\d{3}) (\d{3})\b/.exec(outbox.at(-1)!.text)!.slice(1).join('');

beforeAll(async () => {
  h = await startHarness();
  mongo = await MongoClient.connect(h.mongoUrl);
  const mailer = h.app.get(MailerService);
  vi.spyOn(mailer, 'enabled').mockImplementation(async () => smtpOn);
  vi.spyOn(mailer, 'send').mockImplementation(async (_t, mail) => {
    outbox.push(mail);
  });
});
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

const login = () =>
  api<MfaChallenge & { accessToken?: string }>(h, 'POST', '/v1/auth/login', {
    body: { console: true, email: EMAIL, password: PASSWORD, device: device() },
  });

/** Moves the last "sent" time back so "Send a new code" works at once. */
async function skipResendWait() {
  await mongo
    .db(h.dbName)
    .collection<{ _id: string }>('console_setup')
    .updateOne({ _id: 'first-admin' }, { $set: { 'verify.sentAt': new Date(0) } });
}

describe('console one-time codes by email', () => {
  it('setup page: the code goes to the email typed, and creates the Super admin once', async () => {
    h.app.get(ConsoleSetupService).startedAt = Date.now();
    const status = await api<{ emailReady: boolean }>(h, 'GET', '/v1/console/setup');
    expect(status.body.emailReady).toBe(true);
    const sent = await api<OneTimeCodeSent>(h, 'POST', '/v1/console/setup/code', {
      body: { name: 'Kunal', email: EMAIL },
    });
    expect(sent.status).toBe(200);
    expect(sent.body.sentTo).toBe('email');
    expect(outbox.at(-1)!.to.email).toBe(EMAIL);
    // Only a hash is stored.
    const doc = await mongo.db(h.dbName).collection('console_setup').findOne({});
    expect(JSON.stringify(doc)).not.toContain(lastCode());

    // A newer code replaces the older one.
    const first = lastCode();
    await skipResendWait();
    await api(h, 'POST', '/v1/console/setup/code', { body: { name: 'Kunal', email: EMAIL } });
    const second = lastCode();
    if (first !== second) {
      const old = await api(h, 'POST', '/v1/console/setup', {
        body: { name: 'Kunal', email: EMAIL, password: PASSWORD, emailCode: first },
      });
      expect(old.status).toBe(403);
    }
    const created = await api(h, 'POST', '/v1/console/setup', {
      body: { name: 'Kunal', email: EMAIL, password: PASSWORD, emailCode: second },
    });
    expect(created.status).toBe(201);
    const sentAudit = await mongo
      .db(h.dbName)
      .collection('platform_audit')
      .countDocuments({ action: 'platform.admin_setup_code_sent' });
    expect(sentAudit).toBe(2);
  });

  it('sign-in codes are off by default; turning on needs a code from your inbox', async () => {
    const first = await login();
    expect(first.status).toBe(200);
    const token = first.body.accessToken!;
    const st = await api<EmailCodeStatus>(h, 'GET', '/v1/auth/email-code', { token });
    expect(st.body).toEqual({ enabled: false, emailReady: true, authenticatorOn: false });

    // Without email set up it can't be turned on.
    smtpOn = false;
    const noMail = await api(h, 'POST', '/v1/auth/email-code/start', { token });
    expect(noMail.status).toBe(409);
    smtpOn = true;

    const start = await api<OneTimeCodeSent>(h, 'POST', '/v1/auth/email-code/start', { token });
    expect(start.status).toBe(200);
    const code = lastCode();
    const wrong = await api(h, 'POST', '/v1/auth/email-code/enable', {
      token,
      body: { code: code === '000000' ? '111111' : '000000' },
    });
    expect(wrong.status).toBe(400);
    const on = await api<EmailCodeStatus>(h, 'POST', '/v1/auth/email-code/enable', {
      token,
      body: { code },
    });
    expect(on.status).toBe(200);
    expect(on.body.enabled).toBe(true);
    // Single use.
    const again = await api(h, 'POST', '/v1/auth/email-code/enable', { token, body: { code } });
    expect(again.status).toBe(400);
  });

  it('sign-in then asks for an emailed code: wrong code, resend wait, single use', async () => {
    const ch = await login();
    expect(ch.status).toBe(200);
    expect(ch.body.mfaRequired).toBe(true);
    expect(ch.body.methods).toEqual(['email']);
    expect(ch.body.sent?.sentTo).toBe('email');
    expect(ch.body.sent?.email).toBe('k•••@sampconnect.test');
    const code = lastCode();

    const wrong = await api(h, 'POST', '/v1/auth/mfa/verify', {
      body: { challengeId: ch.body.challengeId, code: code === '000000' ? '111111' : '000000' },
    });
    expect(wrong.status).toBe(401);
    const soon = await api(h, 'POST', '/v1/auth/mfa/resend', {
      body: { challengeId: ch.body.challengeId },
    });
    expect(soon.status).toBe(429);

    const ok = await api<{ accessToken: string }>(h, 'POST', '/v1/auth/mfa/verify', {
      body: { challengeId: ch.body.challengeId, code },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.accessToken).toBeTruthy();
    const replay = await api(h, 'POST', '/v1/auth/mfa/verify', {
      body: { challengeId: ch.body.challengeId, code },
    });
    expect(replay.status).toBe(401);
  });

  it('five wrong codes end the sign-in; email failure falls back to the API log', async () => {
    const ch = await login();
    for (let i = 0; i < 5; i++)
      await api(h, 'POST', '/v1/auth/mfa/verify', {
        body: {
          challengeId: ch.body.challengeId,
          code: '999999' === lastCode() ? '888888' : '999999',
        },
      });
    const late = await api(h, 'POST', '/v1/auth/mfa/verify', {
      body: { challengeId: ch.body.challengeId, code: lastCode() },
    });
    expect(late.status).toBe(401);

    smtpOn = false;
    const viaLog = await login();
    expect(viaLog.body.sent?.sentTo).toBe('log');
    smtpOn = true;
  });

  it('turning it off needs your password; then sign-in has no code step', async () => {
    const ch = await login();
    const ok = await api<{ accessToken: string }>(h, 'POST', '/v1/auth/mfa/verify', {
      body: { challengeId: ch.body.challengeId, code: lastCode() },
    });
    const token = ok.body.accessToken;
    const bad = await api(h, 'POST', '/v1/auth/email-code/disable', {
      token,
      body: { password: 'wrong password' },
    });
    expect(bad.status).toBe(400);
    const off = await api<EmailCodeStatus>(h, 'POST', '/v1/auth/email-code/disable', {
      token,
      body: { password: PASSWORD },
    });
    expect(off.body.enabled).toBe(false);
    const plain = await login();
    expect(plain.body.accessToken).toBeTruthy();
    const audit = await mongo
      .db(h.dbName)
      .collection('audit_logs')
      .distinct('action', { action: /^auth\.email_code/ });
    expect(audit).toEqual(
      expect.arrayContaining([
        'auth.email_code_enabled',
        'auth.email_code_challenge',
        'auth.email_code_failed',
        'auth.email_code_disabled',
      ]),
    );
  });

  it('workspace accounts cannot use email sign-in codes', async () => {
    const owner = await registerTenant(h);
    const st = await api(h, 'GET', '/v1/auth/email-code', { token: owner.session.accessToken });
    expect(st.status).toBe(403);
  });
});
