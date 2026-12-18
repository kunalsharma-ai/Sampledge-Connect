import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createLocalJWKSet, decodeProtectedHeader, jwtVerify } from 'jose';
import type {
  AppActivityItem,
  AppLaunch,
  ApplicationAdmin,
  Session,
  SignedLaunchForm,
} from '@sampledge/contracts';
import { ApplicationsService } from '../src/applications/applications.service.js';
import { OidcService } from '../src/applications/oidc.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/**
 * My Applications stage 2 (docs/applications.md): signed launch for apps without OpenID
 * Connect, back-channel logout, scheduled health checks and signing key rotation.
 */
let h: Harness;
let owner: Session;
let ravi: Session;
let slug: string;
let appServer: Server;
let base: string;
let up = true;
const logouts: string[] = [];
const WEB = 'http://web.test';

const json = (path: string, body: unknown) =>
  fetch(h.url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: (await r.json()) as Record<string, unknown> }));

const history = async () =>
  (await api<AppActivityItem[]>(h, 'GET', '/v1/admin/apps/activity', { token: owner.accessToken }))
    .body;

beforeAll(async () => {
  // A stand-in for an app: answers its website, and records back-channel logouts.
  appServer = createServer((req, res) => {
    if (!up) {
      res.writeHead(503).end();
      return;
    }
    if (req.method === 'POST' && req.url === '/backchannel') {
      let b = '';
      req.on('data', (c: Buffer) => (b += c.toString()));
      req.on('end', () => {
        logouts.push(new URLSearchParams(b).get('logout_token') ?? '');
        res.writeHead(200).end();
      });
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html' }).end('ok');
  });
  await new Promise<void>((r) => appServer.listen(0, '127.0.0.1', r));
  base = `http://localhost:${(appServer.address() as AddressInfo).port}`;
  h = await startHarness({ PUBLIC_WEB_URL: WEB });
  const t = await registerTenant(h);
  owner = t.session;
  slug = t.slug;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
});
afterAll(async () => {
  await h.close();
  await new Promise((r) => appServer.close(r));
});

let launchApp: ApplicationAdmin;

describe('Signed launch', () => {
  it('sets up an app without OpenID Connect, honestly not connected until it confirms', async () => {
    const c = await api<ApplicationAdmin>(h, 'POST', '/v1/admin/apps', {
      token: owner.accessToken,
      body: {
        name: 'Legacy Tool',
        authType: 'signed_launch',
        environments: { production: { websiteUrl: base } },
        oidc: {
          initiateLoginUri: `${base}/sso/launch`,
          backchannelLogoutUri: `${base}/backchannel`,
        },
      },
    });
    expect(c.status).toBe(201);
    launchApp = c.body;
    expect(launchApp.oidc?.clientId).toMatch(/^sc_/);
    expect(launchApp.status).toBe('auth_required');
    expect(launchApp.statusText).toMatch(/confirm its first signed launch/);
  });

  it('launches with a one-minute ticket, then a signed token that works once', async () => {
    const l = await api<AppLaunch>(h, 'POST', `/v1/apps/${launchApp.id}/launch`, {
      token: ravi.accessToken,
    });
    expect(l.body.mode).toBe('signed');
    expect(l.body.url.startsWith(`${WEB}/oidc/launch#t=`)).toBe(true);
    const ticket = l.body.url.split('#t=')[1]!;

    const f = await json('/oidc/launch', { t: ticket });
    expect(f.status).toBe(200);
    const form = f.body as unknown as SignedLaunchForm;
    expect(form.action).toBe(`${base}/sso/launch`);
    expect(form.field).toBe('sampconnect_token');
    // The ticket works once.
    expect((await json('/oidc/launch', { t: ticket })).status).toBe(404);

    // The token verifies with the published keys, for this app only, for one minute.
    const jwks = (await (await fetch(h.url + '/oidc/jwks')).json()) as { keys: [] };
    const { payload } = await jwtVerify(form.token, createLocalJWKSet(jwks), {
      issuer: `${WEB}/api/oidc`,
      audience: launchApp.oidc!.clientId,
    });
    expect(decodeProtectedHeader(form.token).typ).toBe('sc-launch+jwt');
    expect(payload.sub).toBe(ravi.user.userId);
    expect(payload.name).toBe('Ravi Kumar');
    expect(payload.exp! - payload.iat!).toBe(60);

    // The app confirms it: first time OK, then refused (replay).
    const v1 = await fetch(h.url + '/oidc/launch/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: form.token }).toString(),
    });
    expect(v1.status).toBe(200);
    const claims = (await v1.json()) as Record<string, unknown>;
    expect(claims.active).toBe(true);
    expect(claims.sub).toBe(ravi.user.userId);
    const v2 = await json('/oidc/launch/verify', { token: form.token });
    expect(v2.status).toBe(400);
    expect(v2.body.error).toBe('invalid_token');

    const a = await api<ApplicationAdmin[]>(h, 'GET', '/v1/admin/apps', {
      token: owner.accessToken,
    });
    const now = (a.body as unknown as { apps: ApplicationAdmin[] }).apps.find(
      (x) => x.id === launchApp.id,
    )!;
    expect(now.status).toBe('connected');
    const kinds = (await history()).map((x) => x.kind);
    expect(kinds).toContain('launch_verified');
    expect(kinds).toContain('launch_rejected');
  });

  it('refuses the launch when access was taken away after Open', async () => {
    const l = await api<AppLaunch>(h, 'POST', `/v1/apps/${launchApp.id}/launch`, {
      token: ravi.accessToken,
    });
    const ticket = l.body.url.split('#t=')[1]!;
    await api(h, 'PUT', `/v1/admin/apps/${launchApp.id}/access`, {
      token: owner.accessToken,
      body: { mode: 'admins', userIds: [], groupIds: [], roles: [], blockedUserIds: [] },
    });
    expect((await json('/oidc/launch', { t: ticket })).status).toBe(403);
  });
});

describe('Back-channel logout', () => {
  it('told the app when Ravi lost access, and when the owner signs out of all apps', async () => {
    // Losing access (previous test) sent one logout for Ravi.
    const set = createLocalJWKSet(
      (await (await fetch(h.url + '/oidc/jwks')).json()) as { keys: [] },
    );
    expect(logouts.length).toBe(1);
    const { payload, protectedHeader } = await jwtVerify(logouts[0]!, set, {
      audience: launchApp.oidc!.clientId,
    });
    expect(protectedHeader.typ).toBe('logout+jwt');
    expect(payload.sub).toBe(ravi.user.userId);
    expect(payload.events).toHaveProperty(['http://schemas.openid.net/event/backchannel-logout']);
    expect(payload.nonce).toBeUndefined();

    await api(h, 'POST', `/v1/apps/${launchApp.id}/launch`, { token: owner.accessToken });
    const r = await api(h, 'POST', '/v1/apps/sign-out', { token: owner.accessToken });
    expect(r.status).toBe(201);
    expect(logouts.length).toBe(2);
    const second = await jwtVerify(logouts[1]!, set);
    expect(second.payload.sub).toBe(owner.user.userId);
    expect((await history()).map((x) => x.kind)).toContain('logout_sent');
  });
});

describe('Scheduled health checks', () => {
  it('checks due apps, keeps a history and records a change to failing and back', async () => {
    const svc = h.app.get(ApplicationsService);
    const later = new Date(Date.now() + 60 * 60_000);
    expect(await svc.healthSweep(later)).toBeGreaterThanOrEqual(1);
    up = false;
    await svc.healthSweep(new Date(later.getTime() + 60 * 60_000));
    up = true;
    await svc.healthSweep(new Date(later.getTime() + 2 * 60 * 60_000));
    const a = (
      await api<{ apps: ApplicationAdmin[] }>(h, 'GET', '/v1/admin/apps', {
        token: owner.accessToken,
      })
    ).body.apps.find((x) => x.id === launchApp.id)!;
    expect(a.healthChecks).toBe(true);
    expect(a.health.slice(0, 3).map((x) => x.ok)).toEqual([true, false, true]);
    expect(a.uptime).toBeGreaterThan(0);
    expect(a.uptime).toBeLessThan(100);
    const kinds = (await history()).map((x) => x.kind);
    expect(kinds).toContain('health_failed');
    expect(kinds).toContain('health_recovered');
  });

  it('skips apps with checks switched off', async () => {
    await api(h, 'PUT', `/v1/admin/apps/${launchApp.id}`, {
      token: owner.accessToken,
      body: {
        name: 'Legacy Tool',
        authType: 'signed_launch',
        healthChecks: false,
        environments: { production: { websiteUrl: base } },
        oidc: {
          initiateLoginUri: `${base}/sso/launch`,
          backchannelLogoutUri: `${base}/backchannel`,
        },
      },
    });
    const svc = h.app.get(ApplicationsService);
    const count = async () =>
      (
        await api<{ apps: ApplicationAdmin[] }>(h, 'GET', '/v1/admin/apps', {
          token: owner.accessToken,
        })
      ).body.apps.find((x) => x.id === launchApp.id)!.health.length;
    const n = await count();
    await svc.healthSweep(new Date(Date.now() + 10 * 3600_000));
    expect(await count()).toBe(n);
  });
});

describe('Signing key rotation', () => {
  it('rotates to a new key and keeps the old one published, so tokens still verify', async () => {
    const before = (await (await fetch(h.url + '/oidc/jwks')).json()) as {
      keys: { kid: string }[];
    };
    const oidc = h.app.get(OidcService);
    expect(await oidc.rotateKeysIfDue()).toBe(false); // the key is new
    expect(await oidc.rotateKeysIfDue(new Date(), true)).toBe(true);
    const after = (await (await fetch(h.url + '/oidc/jwks')).json()) as {
      keys: { kid: string }[];
    };
    expect(after.keys.length).toBe(before.keys.length + 1);
    for (const k of before.keys) expect(after.keys.map((x) => x.kid)).toContain(k.kid);
  });
});
