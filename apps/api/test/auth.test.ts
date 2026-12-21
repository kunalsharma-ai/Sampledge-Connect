import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import { Redis } from 'ioredis';
import type { Session } from '@sampledge/contracts';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(() => h.close());

describe('organization onboarding and auth', () => {
  it('registers a tenant with owner, workspace and #general', async () => {
    const { session } = await registerTenant(h);
    expect(session.user.role).toBe('owner');
    expect(session.accessTokenExpiresIn).toBe(900);
    const convs = await api<{ name: string; kind: string }[]>(h, 'GET', '/v1/conversations', {
      token: session.accessToken,
    });
    // Plus everyone's own Personal Space (docs/chat-spaces.md).
    expect(convs.body.filter((c) => c.kind !== 'personal').map((c) => c.name)).toEqual(['general']);
    const audit = await api<{ action: string }[]>(h, 'GET', '/v1/audit-logs', {
      token: session.accessToken,
    });
    expect(audit.body.map((a) => a.action)).toContain('tenant.created');
  });

  it('rejects a duplicate workspace slug with CONFLICT', async () => {
    const { slug } = await registerTenant(h);
    const res = await api<{ error: { code: string } }>(h, 'POST', '/v1/auth/register', {
      body: {
        organizationName: 'Other',
        tenantSlug: slug,
        ownerName: 'X',
        ownerEmail: 'x@x.test',
        password: 'another long password',
        device: device(),
      },
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('validates registration input', async () => {
    const res = await api<{ error: { code: string } }>(h, 'POST', '/v1/auth/register', {
      body: { tenantSlug: 'Bad Slug!' },
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('logs in with the right password and says why otherwise', async () => {
    const { slug, password, session } = await registerTenant(h);
    const ok = await api<Session>(h, 'POST', '/v1/auth/login', {
      body: { tenantSlug: slug, email: session.user.email, password, device: device() },
    });
    expect(ok.status).toBe(200);
    type Err = { error: { code: string; message: string; details?: { reason: string } } };
    const bad = await api<Err>(h, 'POST', '/v1/auth/login', {
      body: { tenantSlug: slug, email: session.user.email, password: 'wrong', device: device() },
    });
    expect(bad.status).toBe(401);
    expect(bad.body.error.details?.reason).toBe('wrong_password');
    expect(bad.body.error.message).toBe('The password you entered is incorrect.');
    const noUser = await api<Err>(h, 'POST', '/v1/auth/login', {
      body: { tenantSlug: slug, email: 'nobody@x.test', password: 'wrong', device: device() },
    });
    expect(noUser.status).toBe(401);
    expect(noUser.body.error.details?.reason).toBe('account_not_found');
    expect(noUser.body.error.message).toBe('No account was found with these details.');
    const noWorkspace = await api<Err>(h, 'POST', '/v1/auth/login', {
      body: { tenantSlug: 'no-such-ws-x', email: 'nobody@x.test', password: 'x', device: device() },
    });
    expect(noWorkspace.body.error.details?.reason).toBe('workspace_not_found');
  });

  it('accepts emails with capitals and spaces, and a missing or wrong workspace', async () => {
    const { slug, password, session } = await registerTenant(h);
    const other = await registerTenant(h, 'Other Org');
    const email = session.user.email;
    for (const body of [
      { tenantSlug: slug, email: `  ${email.toUpperCase()} ` },
      { email },
      { tenantSlug: '', email },
      // Typed another organization's workspace by mistake.
      { tenantSlug: other.slug, email },
      // Picked "Personal account" for a work login.
      { tenantSlug: 'sampledge-network', email },
    ]) {
      const r = await api<Session>(h, 'POST', '/v1/auth/login', {
        body: { ...body, password, device: device() },
      });
      expect(r.status, JSON.stringify(body)).toBe(200);
      expect(r.body.tenant.slug).toBe(slug);
    }
  });

  it('asks which workspace when the password matches in several', async () => {
    const a = await registerTenant(h, 'Org A');
    const b = await registerTenant(h, 'Org B');
    const email = `shared-${Date.now()}@x.test`;
    for (const t of [a, b])
      expect(
        (
          await api(h, 'POST', '/v1/users', {
            token: t.session.accessToken,
            body: {
              email,
              displayName: 'Sam',
              role: 'member',
              temporaryPassword: 'the same password 1',
            },
          })
        ).status,
      ).toBe(201);
    const r = await api<{
      error: { code: string; details: { reason: string; workspaces: { slug: string }[] } };
    }>(h, 'POST', '/v1/auth/login', {
      body: { email, password: 'the same password 1', device: device() },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body.error.details.reason).toBe('choose_workspace');
    expect(r.body.error.details.workspaces.map((w) => w.slug).sort()).toEqual(
      [a.slug, b.slug].sort(),
    );
    // Naming one signs in there.
    const ok = await api<Session>(h, 'POST', '/v1/auth/login', {
      body: { tenantSlug: b.slug, email, password: 'the same password 1', device: device() },
    });
    expect(ok.body.tenant.slug).toBe(b.slug);
  });

  it('rotates refresh tokens; a just-replaced token returns the current one; later reuse revokes', async () => {
    const { session } = await registerTenant(h);
    const r1 = await api<Session>(h, 'POST', '/v1/auth/refresh', {
      body: { refreshToken: session.refreshToken },
    });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(session.refreshToken);
    // Another tab still holding the old token, within the grace: same current token back.
    const tab2 = await api<Session>(h, 'POST', '/v1/auth/refresh', {
      body: { refreshToken: session.refreshToken },
    });
    expect(tab2.status).toBe(200);
    expect(tab2.body.refreshToken).toBe(r1.body.refreshToken);
    // Two rotations behind still finds the current one.
    const r2 = await api<Session>(h, 'POST', '/v1/auth/refresh', {
      body: { refreshToken: r1.body.refreshToken },
    });
    const behind = await api<Session>(h, 'POST', '/v1/auth/refresh', {
      body: { refreshToken: session.refreshToken },
    });
    expect(behind.body.refreshToken).toBe(r2.body.refreshToken);

    // After the grace, replaying an old token is a theft signal: whole session revoked.
    const c = await MongoClient.connect(process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017');
    const sid = session.refreshToken.split('.')[1];
    await c
      .db(h.dbName)
      .collection('devices')
      .updateOne({ _id: sid as never }, { $set: { 'graceRefreshTokens.$[].until': new Date(0) } });
    await c.close();
    const replay = await api(h, 'POST', '/v1/auth/refresh', {
      body: { refreshToken: session.refreshToken },
    });
    expect(replay.status).toBe(401);
    const r3 = await api(h, 'POST', '/v1/auth/refresh', {
      body: { refreshToken: r2.body.refreshToken },
    });
    expect(r3.status).toBe(401);
    const me = await api(h, 'GET', '/v1/me', { token: r2.body.accessToken });
    expect(me.status).toBe(401);
  });

  it('lets several tabs refresh the same token at once', async () => {
    const { session } = await registerTenant(h);
    const all = await Promise.all(
      Array.from({ length: 5 }, () =>
        api<Session>(h, 'POST', '/v1/auth/refresh', {
          body: { refreshToken: session.refreshToken },
        }),
      ),
    );
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(all.map((r) => r.body.refreshToken)).size).toBe(1);
    for (const r of all)
      expect((await api(h, 'GET', '/v1/me', { token: r.body.accessToken })).status).toBe(200);
  });

  it('keeps the session policy in the database and applies it at refresh', async () => {
    const { session } = await registerTenant(h);
    const token = session.accessToken;
    const get = await api<{ idleDays: number; maxAgeDays: number | null }>(
      h,
      'GET',
      '/v1/auth/session-policy',
      { token },
    );
    expect(get.body).toEqual({ idleDays: 365, maxAgeDays: null });
    expect(
      (
        await api(h, 'PUT', '/v1/auth/session-policy', {
          token,
          body: { idleDays: 7, maxAgeDays: null },
        })
      ).status,
    ).toBe(400);
    const put = await api(h, 'PUT', '/v1/auth/session-policy', {
      token,
      body: { idleDays: 90, maxAgeDays: 30 },
    });
    expect(put.body).toEqual({ idleDays: 90, maxAgeDays: 30 });
    const r = await api<Session>(h, 'POST', '/v1/auth/refresh', {
      body: { refreshToken: session.refreshToken },
    });
    expect(r.status).toBe(200);
    const c = await MongoClient.connect(process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017');
    const d = await c
      .db(h.dbName)
      .collection('devices')
      .findOne({ _id: session.refreshToken.split('.')[1] as never });
    await c.close();
    const days = (d!.refreshExpiresAt.getTime() - Date.now()) / 86_400_000;
    // The 30-day fixed limit wins over 90 idle days.
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThanOrEqual(30);
  });

  it('"Remember me" off gives a session that ends a day after sign-in, even when used', async () => {
    const { slug, password } = await registerTenant(h);
    const email = `priya@${slug}.test`;
    const login = async (remember?: boolean) =>
      api<Session>(h, 'POST', '/v1/auth/login', {
        body: {
          tenantSlug: slug,
          email,
          password,
          device: device(),
          ...(remember === undefined ? {} : { remember }),
        },
      });
    const short = await login(false);
    const long = await login();
    expect(short.status).toBe(200);
    expect(long.status).toBe(200);
    const refreshed = await api<Session>(h, 'POST', '/v1/auth/refresh', {
      body: { refreshToken: short.body.refreshToken },
    });
    expect(refreshed.status).toBe(200);
    const c = await MongoClient.connect(process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017');
    const devices = c.db(h.dbName).collection('devices');
    const hoursLeft = async (s: Session) => {
      const d = await devices.findOne({ _id: s.refreshToken.split('.')[1] as never });
      return (d!.refreshExpiresAt.getTime() - Date.now()) / 3_600_000;
    };
    const shortHours = await hoursLeft(refreshed.body);
    const longHours = await hoursLeft(long.body);
    const audit = await c
      .db(h.dbName)
      .collection('audit_log')
      .findOne({ action: 'auth.login', 'target.id': short.body.refreshToken.split('.')[1] });
    await c.close();
    expect(shortHours).toBeGreaterThan(23);
    expect(shortHours).toBeLessThanOrEqual(24);
    expect(longHours).toBeGreaterThan(24 * 300);
    if (audit) expect(audit.metadata?.remember).toBe(false);
  });

  it('logout revokes the access token immediately', async () => {
    const { session } = await registerTenant(h);
    expect((await api(h, 'GET', '/v1/me', { token: session.accessToken })).status).toBe(200);
    expect((await api(h, 'POST', '/v1/auth/logout', { token: session.accessToken })).status).toBe(
      204,
    );
    expect((await api(h, 'GET', '/v1/me', { token: session.accessToken })).status).toBe(401);
  });

  it('rejects forged and missing tokens', async () => {
    expect((await api(h, 'GET', '/v1/me')).status).toBe(401);
    expect((await api(h, 'GET', '/v1/me', { token: 'eyJhbGciOiJub25lIn0.e30.' })).status).toBe(401);
  });
});

describe('sign-in rate limits', () => {
  let rl: Harness;
  beforeAll(async () => {
    rl = await startHarness({ RATE_LIMIT_DISABLED: 'false' });
    // Redis outlives test runs: start from a clean per-IP count.
    const r = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
    const keys = [...(await r.keys('rl:login_ip:*')), ...(await r.keys('rl:register_ip:*'))];
    if (keys.length) await r.del(...keys);
    await r.quit();
  });
  afterAll(() => rl.close());

  it('counts only failed attempts per account, and a success clears them', async () => {
    const { slug, password, session } = await registerTenant(rl);
    const email = session.user.email;
    const login = (pw: string) =>
      api<{ error?: { code: string } }>(rl, 'POST', '/v1/auth/login', {
        body: { tenantSlug: slug, email, password: pw, device: device() },
      });
    // Many good sign-ins (several devices, tabs) never lock anyone out.
    for (let i = 0; i < 5; i++) expect((await login(password)).status).toBe(200);
    for (let i = 0; i < 9; i++) expect((await login('wrong password')).status).toBe(401);
    expect((await login(password)).status).toBe(200);
    for (let i = 0; i < 10; i++) await login('wrong password');
    const blocked = await login(password);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error?.code).toBe('RATE_LIMITED');
  });
});
