import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SMTPServer } from 'smtp-server';
import type { Session, UserSummary } from '@sampledge/contracts';
import { api, device, startHarness, type Harness } from './harness.js';

function smtpSink() {
  const inbox: { to: string[]; raw: string }[] = [];
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    logger: false,
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (c: Buffer) => (raw += c.toString('utf8')));
      stream.on('end', () => {
        inbox.push({ to: session.envelope.rcptTo.map((r) => r.address), raw });
        cb();
      });
    },
  });
  return { server, inbox };
}

/** The token from the reset link (quoted-printable may wrap it). */
const tokenIn = (raw: string) =>
  /reset-password#token=([A-Za-z0-9_-]{40,})/.exec(
    raw.replace(/=\r?\n/g, '').replace(/=3D/g, '='),
  )?.[1];

let h: Harness;
let smtp: ReturnType<typeof smtpSink>;
const waitForMail = async (email: string, n = 1) => {
  for (let i = 0; i < 50; i++) {
    const got = smtp.inbox.filter((m) => m.to.includes(email));
    if (got.length >= n) return got[n - 1]!;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`no mail to ${email}`);
};

beforeAll(async () => {
  smtp = smtpSink();
  await new Promise<void>((r) => smtp.server.listen(0, '127.0.0.1', r));
  h = await startHarness({
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String((smtp.server.server.address() as AddressInfo).port),
    SMTP_FROM: 'SampConnect <no-reply@sampconnect.test>',
    PUBLIC_WEB_URL: 'https://connect.acme.test',
  });
});
afterAll(async () => {
  await h?.close();
  await new Promise((r) => smtp.server.close(() => r(undefined)));
});

describe('sign-up with country and phone', () => {
  it('stores the E.164 number and country and rejects invalid numbers', async () => {
    const slug = `phone-${Date.now().toString(36)}`;
    const ok = await api<Session>(h, 'POST', '/v1/auth/register', {
      body: {
        organizationName: 'Phone Co',
        tenantSlug: slug,
        ownerName: 'Asha',
        ownerEmail: `asha@${slug}.test`,
        password: 'a long enough password',
        ownerPhone: '+91 98765 43210',
        ownerCountry: 'in',
        device: device(),
      },
    });
    expect(ok.status).toBe(201);
    expect(ok.body.user).toMatchObject({ phone: '+919876543210', country: 'IN' });
    const me = await api<UserSummary>(h, 'GET', `/v1/users/${ok.body.user.userId}`, {
      token: ok.body.accessToken,
    });
    expect(me.body).toMatchObject({ phone: '+919876543210', country: 'IN' });

    const bad = await api<{ error: { code: string } }>(h, 'POST', '/v1/auth/register', {
      body: {
        organizationName: 'Bad Phone',
        tenantSlug: `${slug}-b`,
        ownerName: 'B',
        ownerEmail: `b@${slug}.test`,
        password: 'a long enough password',
        ownerPhone: '+91 12345',
        device: device(),
      },
    });
    expect(bad.status).toBe(400);
  });
});

describe('forgot password', () => {
  it('emails a one-time link that sets a new password and signs devices out', async () => {
    const slug = `reset-${Date.now().toString(36)}`;
    const email = `ravi@${slug}.test`;
    const reg = await api<Session>(h, 'POST', '/v1/auth/register', {
      body: {
        organizationName: 'Reset Co',
        tenantSlug: slug,
        ownerName: 'Ravi',
        ownerEmail: email,
        password: 'the first long password',
        device: device(),
      },
    });
    expect(reg.status).toBe(201);

    // Unknown accounts get the same answer and no email.
    const unknown = await api(h, 'POST', '/v1/auth/password/forgot', {
      body: { tenantSlug: slug, email: 'nobody@nowhere.test' },
    });
    expect(unknown.status).toBe(202);

    const asked = await api<{ accepted: boolean }>(h, 'POST', '/v1/auth/password/forgot', {
      body: { tenantSlug: slug, email: email.toUpperCase() },
    });
    expect(asked).toEqual({ status: 202, body: { accepted: true } });
    const mail = await waitForMail(email);
    expect(mail.raw).toContain('Reset your SampConnect password');
    expect(mail.raw.replace(/=\r?\n/g, '')).toContain(
      `https://connect.acme.test/reset-password#token=`,
    );
    const token = tokenIn(mail.raw)!;
    expect(token).toBeTruthy();

    const weak = await api(h, 'POST', '/v1/auth/password/reset', {
      body: { token, newPassword: 'short' },
    });
    expect(weak.status).toBe(400);

    const done = await api<{ tenantSlug: string; email: string }>(
      h,
      'POST',
      '/v1/auth/password/reset',
      { body: { token, newPassword: 'a brand new long password' } },
    );
    expect(done).toEqual({ status: 200, body: { tenantSlug: slug, email } });

    // The old session is gone, the old password fails, the new one works.
    const old = await api(h, 'GET', '/v1/conversations', { token: reg.body.accessToken });
    expect(old.status).toBe(401);
    const oldPw = await api(h, 'POST', '/v1/auth/login', {
      body: { tenantSlug: slug, email, password: 'the first long password', device: device() },
    });
    expect(oldPw.status).toBe(401);
    const newPw = await api(h, 'POST', '/v1/auth/login', {
      body: { tenantSlug: slug, email, password: 'a brand new long password', device: device() },
    });
    expect(newPw.status).toBe(200);

    // One use only.
    const again = await api<{ error: { message: string } }>(h, 'POST', '/v1/auth/password/reset', {
      body: { token, newPassword: 'yet another long password' },
    });
    expect(again.status).toBe(404);
    expect(again.body.error.message).toMatch(/expired or was already used/);
  });

  it('makes an older link stale once the password changes', async () => {
    const slug = `stale-${Date.now().toString(36)}`;
    const email = `mia@${slug}.test`;
    await api<Session>(h, 'POST', '/v1/auth/register', {
      body: {
        organizationName: 'Stale Co',
        tenantSlug: slug,
        ownerName: 'Mia',
        ownerEmail: email,
        password: 'the first long password',
        device: device(),
      },
    });
    await api(h, 'POST', '/v1/auth/password/forgot', { body: { tenantSlug: slug, email } });
    await api(h, 'POST', '/v1/auth/password/forgot', { body: { tenantSlug: slug, email } });
    const first = tokenIn((await waitForMail(email, 1)).raw)!;
    const second = tokenIn((await waitForMail(email, 2)).raw)!;
    const used = await api(h, 'POST', '/v1/auth/password/reset', {
      body: { token: second, newPassword: 'a brand new long password' },
    });
    expect(used.status).toBe(200);
    const stale = await api(h, 'POST', '/v1/auth/password/reset', {
      body: { token: first, newPassword: 'yet another long password' },
    });
    expect(stale.status).toBe(404);
  });
});
