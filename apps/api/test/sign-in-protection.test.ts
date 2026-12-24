import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MongoClient } from 'mongodb';
import {
  NETWORK_TENANT_SLUG,
  TWO_STEP_REQUIRED,
  type MfaStatus,
  type NotificationPage,
  type InvitedMember,
  type Session,
  type SessionPolicy,
  type SignInHistory,
  type TotpSetup,
} from '@sampledge/contracts';
import { MailerService, type OutgoingMail } from '../src/mail/mailer.service.js';
import { SessionService } from '../src/auth/session.service.js';
import { base32Decode, hotp, totpStep } from '../src/auth/totp.js';
import {
  activate,
  api,
  connect,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Sign-in protection (docs/sign-in.md): new device alert, own history, sign out everywhere, two-step rule. */
let h: Harness;
let mongo: MongoClient;
let owner: Session;
let slug: string;
const PW = 'temporary password 123';
const OWNER_PW = 'correct horse battery staple';
const outbox: OutgoingMail[] = [];
let mailFails = false;

beforeAll(async () => {
  h = await startHarness();
  mongo = await MongoClient.connect(h.mongoUrl);
  const mailer = h.app.get(MailerService);
  vi.spyOn(mailer, 'enabled').mockResolvedValue(true);
  vi.spyOn(mailer, 'send').mockImplementation(async (_t, mail) => {
    if (mailFails) throw new Error('SMTP down');
    outbox.push(mail);
  });
  const t = await registerTenant(h);
  owner = t.session;
  slug = t.slug;
});
afterAll(async () => {
  await mongo?.close();
  await h?.close();
});

const login = (email: string, d = device(), password = PW) =>
  api<Session>(h, 'POST', '/v1/auth/login', {
    body: { tenantSlug: slug, email, password, device: d },
  });
const bell = async (s: Session) =>
  (
    await api<NotificationPage>(h, 'GET', '/v1/notifications', { token: s.accessToken })
  ).body.items.filter((n) => n.kind === 'security_sign_in');
const history = async (s: Session) =>
  (await api<SignInHistory>(h, 'GET', '/v1/auth/sign-ins', { token: s.accessToken })).body.items;
const alerts = () => outbox.filter((m) => m.subject.startsWith('New sign-in'));

async function turnOnTwoStep(s: Session) {
  const setup = await api<TotpSetup>(h, 'POST', '/v1/auth/mfa/totp/setup', {
    token: s.accessToken,
  });
  const code = hotp(base32Decode(setup.body.secret), totpStep());
  const r = await api(h, 'POST', '/v1/auth/mfa/totp/enable', {
    token: s.accessToken,
    body: { code },
  });
  expect(r.status).toBe(200);
  return setup.body.secret;
}

describe('new device alert', () => {
  it('says nothing on the first sign-in, alerts once on a new device, never for a known one', async () => {
    const asha = await inviteAndLogin(h, owner, slug, 'Asha Rao');
    const email = `asha.rao@${slug}.test`;
    expect(await bell(asha)).toHaveLength(0);
    expect(alerts()).toHaveLength(0);

    const laptop = device('Chrome on Windows');
    const second = await login(email, laptop);
    expect(second.status).toBe(200);
    await vi.waitFor(async () => {
      expect(await bell(asha)).toHaveLength(1);
      expect(alerts()).toHaveLength(1);
    });
    expect((await bell(asha))[0]).toMatchObject({
      messageId: second.body.refreshToken.split('.')[1],
      actorId: asha.user.userId,
      conversationId: null,
    });
    expect((await bell(asha))[0]!.preview).toContain('Chrome on Windows');
    expect(alerts()[0]!.to.email).toBe(email);
    expect(alerts()[0]!.text).toContain('/app?s=settings-security');

    // The same laptop again, also after signing out there.
    await api(h, 'POST', '/v1/auth/logout', { token: second.body.accessToken });
    expect((await login(email, laptop)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 300));
    expect(await bell(asha)).toHaveLength(1);
    expect(alerts()).toHaveLength(1);
    // Nobody else hears about it.
    expect(await bell(owner)).toHaveLength(0);
  });

  it('a mail failure never stops the sign-in or the bell', async () => {
    const dev = await inviteAndLogin(h, owner, slug, 'Dev Shah');
    mailFails = true;
    expect((await login(`dev.shah@${slug}.test`)).status).toBe(200);
    await vi.waitFor(async () => expect(await bell(dev)).toHaveLength(1));
    mailFails = false;
  });
});

describe('own sign-in history', () => {
  it('lists your sign-ins and failed tries, and never anyone else’s', async () => {
    const isha = await inviteAndLogin(h, owner, slug, 'Isha Nair');
    const email = `isha.nair@${slug}.test`;
    expect((await login(email, device(), 'not the password')).status).toBe(401);
    expect((await login(email, device('Firefox on Linux'))).status).toBe(200);
    const items = await history(isha);
    expect(items.map((i) => i.kind)).toEqual(['signed_in', 'failed', 'signed_in']);
    expect(items[0]).toMatchObject({
      via: 'Password',
      device: 'Firefox on Linux',
      newDevice: true,
      current: false,
    });
    expect(items[2]).toMatchObject({ newDevice: false, current: true });
    // The owner's own list holds none of Isha's entries.
    const mine = new Set((await history(owner)).map((i) => i.id));
    expect(items.some((i) => mine.has(i.id))).toBe(false);
    expect((await api(h, 'GET', '/v1/auth/sign-ins')).status).toBe(401);
  });

  it('shows an admin’s reset without the admin’s address', async () => {
    const om = await inviteAndLogin(h, owner, slug, 'Om Das');
    await api(h, 'POST', `/v1/users/${om.user.userId}/password`, {
      token: owner.accessToken,
      body: { temporaryPassword: 'another temporary 123' },
    });
    const again = await api<Session>(h, 'POST', '/v1/auth/login', {
      body: {
        tenantSlug: slug,
        email: `om.das@${slug}.test`,
        password: 'another temporary 123',
        newPassword: 'my own new password 1',
        device: device(),
      },
    });
    expect(again.status).toBe(200);
    const reset = (await history(again.body)).find((i) => i.kind === 'password_reset');
    expect(reset).toMatchObject({ ip: null, device: null });
  });
});

describe('sign out all other devices', () => {
  it('ends the other work and linked network sessions, keeps this device’s', async () => {
    const lee = await inviteAndLogin(h, owner, slug, 'Lee Wong');
    const email = `lee.wong@${slug}.test`;
    const here = device('This laptop');
    const there = device('Old phone');
    const mine = (await login(email, here)).body;
    const other = (await login(email, there)).body;
    const link = (s: Session, d: ReturnType<typeof device>) =>
      api<Session>(h, 'POST', '/v1/network/link', { token: s.accessToken, body: { device: d } });
    const myNet = (await link(mine, here)).body;
    const otherNet = (await link(other, there)).body;
    expect(otherNet.tenant.slug).toBe(NETWORK_TENANT_SLUG);

    const r = await api<{ signedOutDevices: number }>(h, 'POST', '/v1/auth/sign-out-others', {
      token: mine.accessToken,
    });
    expect(r.status).toBe(200);
    expect(r.body.signedOutDevices).toBe(2); // the first sign-in and the old phone
    const me = (s: Session) => api(h, 'GET', '/v1/devices', { token: s.accessToken });
    for (const s of [lee, other, otherNet]) expect((await me(s)).status).toBe(401);
    for (const s of [mine, myNet]) expect((await me(s)).status).toBe(200);
    expect((await me(owner)).status).toBe(200);
    expect(
      (await api(h, 'POST', '/v1/auth/refresh', { body: { refreshToken: other.refreshToken } }))
        .status,
    ).toBe(401);
    expect((await history(mine))[0]!.kind).toBe('others_signed_out');
  });
});

describe('workspace two-step rule', () => {
  const put = (s: Session, body: Partial<SessionPolicy>) =>
    api<SessionPolicy>(h, 'PUT', '/v1/auth/session-policy', {
      token: s.accessToken,
      body: { idleDays: 365, maxAgeDays: null, ...body },
    });
  const status = async (s: Session) =>
    (await api<MfaStatus>(h, 'GET', '/v1/auth/mfa', { token: s.accessToken })).body;
  /** Moves the end of the grace into the past, as if the week had gone by. */
  const endGrace = async () => {
    await mongo
      .db(h.dbName)
      .collection('tenant_settings')
      .updateOne(
        { tenantId: owner.tenant.tenantId },
        { $set: { 'sessionPolicy.twoStepDueAt': new Date(Date.now() - 1000).toISOString() } },
      );
    const { Redis } = await import('ioredis');
    const r = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
    const stale = [
      ...(await r.keys(`*session-policy:${owner.tenant.tenantId}`)),
      ...(await r.keys(`*member:${owner.tenant.tenantId}:*`)),
    ];
    if (stale.length) await r.del(...stale);
    r.disconnect();
  };

  it('is off by default, owner only, and needs the owner’s own two-step first', async () => {
    const kim = await inviteAndLogin(h, owner, slug, 'Kim Park');
    expect((await status(kim)).required).toBeUndefined();
    expect((await put(kim, { requireTwoStep: true })).status).toBe(403);
    expect((await put(owner, { requireTwoStep: true })).status).toBe(409);
  });

  it('gives a week, then only sign-in settings open until two-step is set up', async () => {
    const zoe = await inviteAndLogin(h, owner, slug, 'Zoe Hart');
    await turnOnTwoStep(owner);
    const on = await put(owner, { requireTwoStep: true });
    expect(on.status).toBe(200);
    const days = (Date.parse(on.body.twoStepDueAt!) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    // An older app that doesn't know the rule changes the days: the rule and its date stay.
    const old = await put(owner, { idleDays: 180 });
    expect(old.body).toMatchObject({
      idleDays: 180,
      requireTwoStep: true,
      twoStepDueAt: on.body.twoStepDueAt,
    });

    const chats = (s: Session) => api(h, 'GET', '/v1/conversations', { token: s.accessToken });
    expect((await status(zoe)).required).toBe(true);
    expect((await chats(zoe)).status).toBe(200); // still within the week

    await endGrace();
    const blocked = await api<{ error?: unknown }>(h, 'GET', '/v1/conversations', {
      token: zoe.accessToken,
    });
    expect(blocked.status).toBe(403);
    expect(JSON.stringify(blocked.body)).toContain(TWO_STEP_REQUIRED);
    await expect(connect(h, zoe.accessToken)).rejects.toThrow();
    // A new session (or a trick with the path) changes nothing.
    const fresh = (await login(`zoe.hart@${slug}.test`)).body;
    expect((await chats(fresh)).status).toBe(403);
    expect(
      (await api(h, 'GET', '/v1/auth/../conversations', { token: zoe.accessToken })).status,
    ).toBe(403);
    // The owner has it on and works as before.
    expect((await chats(owner)).status).toBe(200);

    await turnOnTwoStep(zoe);
    expect((await chats(zoe)).status).toBe(200);
    const s = await connect(h, zoe.accessToken);
    s.disconnect();
    // Required: it can't be turned off again.
    expect(
      (
        await api(h, 'POST', '/v1/auth/mfa/disable', {
          token: zoe.accessToken,
          body: { password: PW, code: '000000' },
        })
      ).status,
    ).toBe(409);
  });

  it('leaves single sign-on sessions alone', async () => {
    const sso = await h.app.get(SessionService).create({
      tenantId: owner.tenant.tenantId,
      userId: (await inviteId('Sso Person'))!,
      role: 'member',
      device: device(),
      method: 'sso',
    });
    expect((await api(h, 'GET', '/v1/conversations', { token: sso.accessToken })).status).toBe(200);
  });

  it('turning the rule off opens everything again', async () => {
    const off = await put(owner, { requireTwoStep: false });
    expect(off.body.requireTwoStep ?? false).toBe(false);
    expect((await put(owner, {})).body.requireTwoStep ?? false).toBe(false);
  });

  async function inviteId(name: string) {
    const r = await api<InvitedMember>(h, 'POST', '/v1/users', {
      token: owner.accessToken,
      body: {
        email: `${name.toLowerCase().replace(' ', '.')}@${slug}.test`,
        displayName: name,
        role: 'member',
      },
    });
    await activate(h, r.body.invite, PW);
    return r.body.userId;
  }
});
