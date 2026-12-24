import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  appGuide,
  guideAddresses,
  type AppClientSecret,
  type AppLaunch,
  type AppTestResult,
  type ApplicationAdmin,
  type ApplicationsAdmin,
  type Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** An app that starts sign-in the way SampForce does; `answer` decides where it sends people. */
let answer: (url: URL) => string | null = () => null;
let appServer: Server;
let base: string;
let h: Harness;
let owner: Session;
let ravi: Session;
let app: ApplicationAdmin;
let secret: AppClientSecret;
const WEB = 'http://web.test';
const guide = appGuide('sampforce');

const start = 'Single sign-on start address';
const test = async () => {
  const r = await api<AppTestResult>(h, 'POST', `/v1/admin/apps/${app.id}/test`, {
    token: owner.accessToken,
  });
  return { status: r.body.status, start: r.body.checks.find((c) => c.label === start)! };
};
const toSampConnect = (clientId: string, redirect = `${base}/api/v1/auth/sso/callback`) =>
  `${WEB}/api/oidc/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirect)}`;

beforeAll(async () => {
  appServer = createServer((req, res) => {
    const u = new URL(req.url!, 'http://x');
    const to = u.pathname.endsWith('/sso/start') ? answer(u) : null;
    res.writeHead(to ? 302 : 200, to ? { location: to } : {}).end('ok');
  });
  await new Promise<void>((ok) => appServer.listen(0, '127.0.0.1', ok));
  base = `http://localhost:${(appServer.address() as AddressInfo).port}`;
  h = await startHarness({ PUBLIC_WEB_URL: WEB });
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
});
afterAll(async () => {
  await h.close();
  await new Promise((r) => appServer.close(r));
});

describe('Connecting SampForce from two details', () => {
  it('saves every address the guide works out, and waits for verification', async () => {
    const list = await api<ApplicationsAdmin>(h, 'GET', '/v1/admin/apps', {
      token: owner.accessToken,
    });
    const sf = list.body.apps.find((a) => a.identifier === 'sampforce')!;
    const a = guideAddresses(guide, base, 'mycompany');
    const r = await api<ApplicationAdmin>(h, 'PUT', `/v1/admin/apps/${sf.id}`, {
      token: owner.accessToken,
      body: {
        name: 'SampForce',
        provider: 'Sales team',
        logo: sf.logo,
        authType: 'oidc',
        environments: {
          production: { websiteUrl: a.websiteUrl, loginUrl: a.loginUrl, apiEndpoint: '' },
        },
        oidc: { redirectUris: [a.redirectUri], initiateLoginUri: a.initiateLoginUri },
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('config_required');
    expect(r.body.provider).toBe('Sales team');
    app = r.body;
    secret = (
      await api<AppClientSecret>(h, 'POST', `/v1/admin/apps/${sf.id}/oidc/secret`, {
        token: owner.accessToken,
      })
    ).body;
  });

  it('passes only when the app sends people to this SampConnect with the right details', async () => {
    let asked: URL | null = null;
    answer = (u) => ((asked = u), toSampConnect(secret.clientId));
    const r = await test();
    expect(r.start).toMatchObject({ ok: true });
    expect(r.start.detail).toMatch(/right details/);
    // Reachable and set up, but nobody signed in yet: never "connected" from a test alone.
    expect(r.status).toBe('pending');
    // Tried exactly as Open does.
    expect(asked!.searchParams.get('workspace')).toBe('mycompany');
    expect(asked!.searchParams.get('client_id')).toBe(secret.clientId);
    expect(asked!.searchParams.get('iss')).toBe(`${WEB}/api/oidc`);
  });

  it.each([
    ['another client ID', () => toSampConnect('sc_other'), /different Client ID/],
    [
      'an unsaved callback',
      () => toSampConnect(secret.clientId, `${base}/elsewhere`),
      /isn’t saved here/,
    ],
    ['another sign-in server', () => 'https://login.example.com/authorize', /login\.example\.com/],
    [
      'a sign-in name it does not know',
      () => '/login/sso?sso_error=unknown_workspace',
      /sign-in name/,
    ],
    ['no way to reach SampConnect', () => '/login/sso?sso_error=provider_error', /Issuer URL/],
    ['a loop', (u: URL) => u.pathname + u.search, /keeps redirecting/],
  ])('explains %s', async (_, to, says) => {
    answer = to;
    const r = await test();
    expect(r.start.ok).toBe(false);
    expect(r.start.detail).toMatch(says);
    expect(r.status).toBe('error');
  });

  it('never follows a redirect to cloud metadata', async () => {
    answer = () => 'http://169.254.169.254/latest/meta-data';
    const r = await test();
    expect(r.start.ok).toBe(false);
    expect(r.start.detail).not.toMatch(/Answered/);
  });

  it('tells people which account they need the first time they open it', async () => {
    answer = () => toSampConnect(secret.clientId);
    const l = await api<AppLaunch>(h, 'POST', `/v1/apps/${app.id}/launch`, {
      token: ravi.accessToken,
    });
    expect(l.body.mode).toBe('sso');
    expect(l.body.note).toBeNull();
    expect(l.body.hint).toContain(ravi.user.email);
    expect(l.body.url).not.toContain(secret.clientSecret);
  });
});

describe('Checklist PDF', () => {
  it('is for the people who manage applications', async () => {
    const get = (key: string, s: Session) =>
      fetch(`${h.url}/v1/admin/apps/guides/${key}/checklist`, {
        headers: { authorization: `Bearer ${s.accessToken}` },
      });
    for (const key of ['sampforce', 'samptrek', 'other']) {
      const r = await get(key, owner);
      expect(r.status).toBe(200);
      expect(r.headers.get('content-type')).toBe('application/pdf');
      expect(
        Buffer.from(await r.arrayBuffer())
          .subarray(0, 4)
          .toString(),
      ).toBe('%PDF');
    }
    expect((await get('nope', owner)).status).toBe(404);
    expect((await get('sampforce', ravi)).status).toBe(403);
  });
});
