import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppearanceState, Session, ZoneThemeState } from '@sampledge/contracts';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
});
afterAll(() => h.close());

const zones = {
  nav: { tone: 'royal-blue', source: 'royal-executive', mode: 'theme' },
  list: { tone: 'lavender', source: 'c-royal-trinity', mode: 'theme' },
  main: { tone: 'arctic-white', mode: 'theme', colors: { accent: '#ff0055' } },
};
const call = <T = ZoneThemeState>(
  s: Session,
  method: 'GET' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });
const policy = (p: object) =>
  call(owner, 'PUT', '/v1/admin/zone-themes', {
    enabled: true,
    personal: 'full',
    collections: null,
    defaultThemeId: null,
    ...p,
  });
const apply = (s: Session, trinity: unknown) =>
  call<AppearanceState>(s, 'PUT', '/v1/me/appearance', {
    palette: 'ocean',
    mode: 'light',
    trinity,
  });

describe('Trinity Theme Studio', () => {
  it('saves, renames and deletes your own themes on every device, for you only', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'zone-themes:changed', () => true);
    const r = await call(ravi, 'PUT', '/v1/me/zone-themes/ravistheme1', {
      name: 'Ravi’s Royal',
      zones,
    });
    expect(r.status).toBe(200);
    await live;
    expect(r.body.mine).toHaveLength(1);
    expect(r.body.mine[0]!.zones.main.colors).toEqual({ accent: '#FF0055' });
    expect(r.body.canManage).toBe(false);
    // Sent again (offline queue) with a new name: still one theme.
    const again = await call(ravi, 'PUT', '/v1/me/zone-themes/ravistheme1', {
      name: 'Night',
      zones,
    });
    expect(again.body.mine.map((t) => t.name)).toEqual(['Night']);
    await call(ravi, 'PUT', '/v1/me/zone-themes', {
      favourites: ['my:ravistheme1', 'black-diamond'],
    });
    expect((await call(owner, 'GET', '/v1/me/zone-themes')).body.mine).toEqual([]);
    const gone = await call(ravi, 'DELETE', '/v1/me/zone-themes/ravistheme1');
    expect(gone.body.mine).toEqual([]);
    expect(gone.body.favourites).toEqual(['black-diamond']);
    sock.close();
  });

  it('refuses incomplete themes, bad colours and unknown places', async () => {
    const put = (body: unknown) => call(ravi, 'PUT', '/v1/me/zone-themes/ravistheme2', body);
    expect((await put({ name: 'x', zones: { nav: zones.nav } })).status).toBe(400);
    expect(
      (
        await put({
          name: 'x',
          zones: { ...zones, nav: { ...zones.nav, colors: { text: 'red' } } },
        })
      ).status,
    ).toBe(400);
    expect((await apply(ravi, { rules: [{ scope: 'module:<x>', zones: {} }] })).status).toBe(400);
  });

  it('keeps what you applied with the rest of your look', async () => {
    const trinity = { rules: [{ scope: 'side:work', zones }] };
    const r = await apply(ravi, trinity);
    expect(r.status).toBe(200);
    // Changing light or dark leaves the zones alone.
    const after = await call<AppearanceState>(ravi, 'PUT', '/v1/me/appearance', { mode: 'dark' });
    expect(after.body.appearance?.trinity?.rules[0]?.scope).toBe('side:work');
  });

  it('lets only people with themes.manage set organization themes and rules', async () => {
    expect(
      (await call(ravi, 'PUT', '/v1/admin/zone-themes/orgtheme1', { name: 'House', zones })).status,
    ).toBe(403);
    expect((await call(ravi, 'PUT', '/v1/admin/zone-themes', {})).status).toBe(403);
    expect((await call(ravi, 'DELETE', '/v1/admin/zone-themes/orgtheme1')).status).toBe(403);
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'tenant:updated', (e) => e.area === 'zone_themes');
    const r = await call(owner, 'PUT', '/v1/admin/zone-themes/orgtheme1', { name: 'House', zones });
    expect(r.status).toBe(200);
    await live;
    expect((await call(ravi, 'GET', '/v1/me/zone-themes')).body.org.map((t) => t.name)).toEqual([
      'House',
    ]);
    // A default has to be one of them.
    expect((await policy({ defaultThemeId: 'nosuchtheme' })).status).toBe(400);
    sock.close();
  });

  it('holds people to the rules on the server, and keeps their choice for later', async () => {
    const saved = (await call<AppearanceState>(ravi, 'GET', '/v1/me/appearance')).body.appearance
      ?.trinity;
    // Locked: nothing changes, and the rest of the appearance still saves.
    expect((await policy({ personal: 'locked', defaultThemeId: 'orgtheme1' })).status).toBe(200);
    const locked = await apply(ravi, { rules: [] });
    expect(locked.status).toBe(200);
    expect(locked.body.appearance?.trinity).toEqual(saved);
    expect(
      (await call(ravi, 'PUT', '/v1/me/zone-themes/ravistheme3', { name: 'x', zones })).status,
    ).toBe(403);
    // Everyone uses it, so it can't be deleted.
    expect((await call(owner, 'DELETE', '/v1/admin/zone-themes/orgtheme1')).status).toBe(400);
    // Ready-made only: the zone with a colour of its own is left out.
    await policy({ personal: 'presets' });
    const presets = await apply(ravi, { rules: [{ scope: 'all', zones }] });
    expect(Object.keys(presets.body.appearance!.trinity!.rules[0]!.zones)).toEqual(['nav', 'list']);
    await policy({});
    expect((await call(owner, 'DELETE', '/v1/admin/zone-themes/orgtheme1')).body.org).toEqual([]);
  });
});
