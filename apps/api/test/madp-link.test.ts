import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  readConnectionCode,
  type MadpLinkCode,
  type MadpLinkView,
  type MadpMembersPage,
  type PanelActivity,
  type PanelLaunchTicket,
  type PlatformAuditPage,
  type ProvisionResult,
  type Session,
} from '@sampledge/contracts';
import {
  api,
  device,
  grantPlatformRole,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * MADP connected from the Console with one code (docs/panel-network.md → Setting it up), Kunal
 * 2026-12-29: no settings on the server and no second address. Nothing about MADP is in this
 * installation's environment. People are made up.
 */
let h: Harness;
let boss: Session;
let owner: Session;
let key: string;
let panelKey: string;

const console_ = <T>(method: string, path = '', s = boss) =>
  api<T>(h, method, `/v1/platform/madp${path}`, { token: s.accessToken });
const madp = <T>(k: string, method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: k, body });
const launch = () =>
  api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: panelKey,
    body: { externalUserId: 'demo-asha' },
  });
const origins = async () =>
  (await api<{ origins: string[] }>(h, 'GET', '/v1/public/embed-origins')).body.origins;
const open = async () => {
  const t = await launch();
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device() },
  });
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  return { url: t.body.url, session: s.body };
};

beforeAll(async () => {
  h = await startHarness({ PUBLIC_WEB_URL: 'https://connect.example.com' });
  boss = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, boss, 'owner');
  owner = (await registerTenant(h, 'Globex')).session;
}, 60_000);
afterAll(() => h?.close());

describe('MADP in the Console', () => {
  it('is not there before the first code', async () => {
    expect((await madp('x'.repeat(40), 'GET', 'settings')).status).toBe(404);
    expect((await console_<MadpLinkView>('GET')).body).toMatchObject({
      state: 'none',
      people: 0,
      panels: [],
      open: false,
    });
  });

  it('is for Console admins only', async () => {
    expect((await console_('GET', '', owner)).status).toBe(403);
    expect((await console_('POST', '/code', owner)).status).toBe(403);
    expect((await console_('DELETE', '/code', owner)).status).toBe(403);
    expect((await api(h, 'POST', '/v1/platform/madp/code')).status).toBe(401);
  });

  it('gives a code with the address and a key that works at once', async () => {
    const r = await console_<MadpLinkCode>('POST', '/code');
    expect(r.status).toBe(200);
    const inside = readConnectionCode(r.body.connectionCode!);
    expect(inside?.apiUrl).toBe('https://connect.example.com/api');
    key = inside!.partnerKey;
    expect(r.body.link.state).toBe('waiting');
    expect((await madp('x'.repeat(40), 'GET', 'settings')).status).toBe(401);
    expect((await madp<{ enabled: boolean }>(key, 'GET', 'settings')).body.enabled).toBe(false);
    const now = await console_<MadpLinkView>('GET');
    expect(now.body.state).toBe('connected');
    expect(JSON.stringify(now.body)).not.toContain(key);
    // The key of MADP is no Samp app's key.
    expect((await api(h, 'GET', '/v1/partner/me', { token: key })).status).toBe(401);
  });

  it('lets members in on the same address as everybody, with their own rules', async () => {
    await madp(key, 'PATCH', 'settings', { enabled: true });
    const p = await madp(key, 'PUT', 'panels/t2o', {
      name: 'T2O',
      origins: ['https://t2o.example.invalid'],
      enabled: true,
      listing: 'notice',
    });
    expect(p.status).toBe(200);
    panelKey = (await madp<{ key: string }>(key, 'POST', 'panels/t2o/key')).body.key;
    const made = await madp<ProvisionResult>(key, 'POST', 'people', {
      people: [
        {
          personId: randomUUID(),
          displayName: 'Asha Demo',
          audience: 'adult',
          active: true,
          accounts: [{ panel: 't2o', externalUserId: 'demo-asha' }],
          noticeAt: new Date(Date.now() - 40 * 86_400_000).toISOString(),
        },
      ],
    });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    expect(await origins()).toContain('https://t2o.example.invalid');
    const { url, session } = await open();
    expect(url).toMatch(/^https:\/\/connect\.example\.com\/launch#.*connect=1/);
    const as = (method: string, path: string) =>
      api(h, method, path, { token: session.accessToken });
    expect((await as('GET', '/v1/panel-network/me')).status).toBe(200);
    // Not one of the members' routes.
    expect((await as('GET', '/v1/network/posts')).status).toBe(404);
    expect((await console_<MadpLinkView>('GET')).body).toMatchObject({
      open: true,
      people: 1,
      panels: [{ panel: 't2o', name: 'T2O', enabled: true }],
    });
    // Nobody else's SampConnect changed.
    expect((await api(h, 'GET', '/v1/users', { token: owner.accessToken })).status).toBe(200);
  });

  it('shows the Console who came from MADP, without contact details', async () => {
    const counts = (await console_<PanelActivity>('GET', '/activity')).body;
    expect(counts.all).toMatchObject({ accounts: 1, day: 1, week: 1, month: 1 });
    expect(counts.panels).toMatchObject([{ panel: 't2o', accounts: 1 }]);
    const list = async (query = '') =>
      (await console_<MadpMembersPage>('GET', `/members${query}`)).body;
    const all = await list();
    expect(all).toMatchObject({ total: 1 });
    expect(Object.keys(all.items[0]!).sort()).toEqual(
      ['audience', 'createdAt', 'lastActiveAt', 'name', 'panels', 'state', 'userId'].sort(),
    );
    expect(all.items[0]).toMatchObject({ audience: 'adult', panels: ['t2o'] });
    expect((await list('?panel=t2o&active=day&audience=adult')).total).toBe(1);
    expect((await list('?panel=mfr')).total).toBe(0);
    expect((await list('?active=never')).total).toBe(0);
    expect((await list('?state=deleted')).total).toBe(0);
    expect((await list('?q=nobody-with-this-name')).total).toBe(0);
    expect((await console_('GET', '/members?active=year')).status).toBe(400);
    // Company owners never see it.
    for (const path of ['/members', '/activity'])
      expect((await console_('GET', path, owner)).status).toBe(403);
  });

  it('replaces the code without closing SampConnect for members', async () => {
    const next = (await console_<MadpLinkCode>('POST', '/code')).body.key;
    expect((await madp(key, 'GET', 'settings')).status).toBe(401);
    expect((await madp<{ enabled: boolean }>(next, 'GET', 'settings')).body.enabled).toBe(true);
    expect((await launch()).status).toBe(200);
    key = next;
  });

  it('closes for members when it is disconnected, and keeps protecting them', async () => {
    const { session } = await open();
    const r = await console_<MadpLinkView>('DELETE', '/code');
    expect(r.body).toMatchObject({ state: 'none', open: false, people: 1 });
    expect((await madp(key, 'GET', 'settings')).status).toBe(401);
    const get = (path: string) => api(h, 'GET', path, { token: session.accessToken });
    expect((await get('/v1/conversations')).status).toBe(403);
    // Still on the members' short list of routes, not on everybody's.
    expect((await get('/v1/network/posts')).status).toBe(404);
    // Connected again: the same people, still closed until MADP switches it on.
    key = (await console_<MadpLinkCode>('POST', '/code')).body.key;
    const s = await madp<{ enabled: boolean }>(key, 'GET', 'settings');
    expect(s.body.enabled).toBe(false);
    expect((await madp<{ people: number }>(key, 'GET', 'counts')).body.people).toBe(1);
  });

  it('is in the Console’s log, without the key', async () => {
    const log = await api<PlatformAuditPage>(h, 'GET', '/v1/platform/audit?limit=50', {
      token: boss.accessToken,
    });
    const actions = log.body.items.map((x) => x.action);
    expect(actions).toContain('platform.madp_code_made');
    expect(actions).toContain('platform.madp_disconnected');
    expect(JSON.stringify(log.body)).not.toContain(key);
  });
});
