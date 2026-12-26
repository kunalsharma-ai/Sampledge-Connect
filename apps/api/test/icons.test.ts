import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_ICON_POLICY,
  type AppearanceState,
  type IconStudioState,
  type Session,
  type UploadedIcon,
} from '@sampledge/contracts';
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
let meera: Session;
let stranger: Session;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  meera = await inviteAndLogin(h, owner, t.slug, 'Meera Shah');
  stranger = (await registerTenant(h)).session;
});
afterAll(() => h.close());

const call = <T = IconStudioState>(
  s: Session,
  m: 'GET' | 'PUT' | 'POST' | 'DELETE',
  p: string,
  body?: object,
) => api<T>(h, m, p, { token: s.accessToken, ...(body ? { body } : {}) });
const state = async (s: Session) => (await call(s, 'GET', '/v1/me/icons')).body;
const wear = (s: Session, icons: object | null, more: object = {}) =>
  call<AppearanceState>(s, 'PUT', '/v1/me/appearance', {
    palette: 'ocean',
    mode: 'dark',
    icons,
    ...more,
  });
const policy = (body: object) =>
  call(owner, 'PUT', '/v1/admin/icons/policy', { ...DEFAULT_ICON_POLICY, ...body });
const id = (n: number) => n.toString(16).padStart(24, '0');

const RED = { items: { 'nav.messages': { icon: 'lib:rocket', colors: { primary: '#FF0000' } } } };
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg>';

describe('icons', () => {
  it('keeps one person’s icons, on every device, and out of everyone else’s', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'appearance:changed', (e) => !!e.appearance?.icons);
    expect((await wear(ravi, RED)).status).toBe(200);
    await live;
    sock.close();
    const saved = await call<AppearanceState>(ravi, 'GET', '/v1/me/appearance');
    expect(saved.body.appearance?.icons).toMatchObject(RED);
    const other = await call<AppearanceState>(meera, 'GET', '/v1/me/appearance');
    expect(other.body.appearance).toBeNull();
    // Changing only the theme leaves the icons alone.
    await call(ravi, 'PUT', '/v1/me/appearance', { palette: 'rose', mode: 'light' });
    const after = await call<AppearanceState>(ravi, 'GET', '/v1/me/appearance');
    expect(after.body.appearance?.icons).toMatchObject(RED);
  });

  it('refuses icons that don’t exist and values that aren’t colours', async () => {
    for (const items of [
      { 'nav.made-up': { icon: 'lib:rocket' } },
      { 'nav.messages': { colors: { primary: 'red;background:url(//x)' } } },
      { 'nav.messages': { icon: '"><script>' } },
      { 'nav.messages': { style: 'nope' } },
    ])
      expect((await wear(ravi, { items })).status, JSON.stringify(items)).toBe(400);
  });

  it('saves, changes, copies and deletes collections, private to their owner', async () => {
    const save = (s: Session, n: number, body: object = {}) =>
      call(s, 'PUT', `/v1/me/icons/collections/${id(n)}`, {
        name: 'Red set',
        prefs: RED,
        shared: false,
        ...body,
      });
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'icons:changed');
    expect((await save(ravi, 1)).status).toBe(200);
    await live;
    sock.close();
    expect((await save(ravi, 1, { name: 'Renamed' })).body.collections).toMatchObject([
      { id: id(1), name: 'Renamed', mine: true },
    ]);
    expect((await state(meera)).collections).toEqual([]);
    // Nobody else can write over it, delete it or share with everyone.
    expect((await save(meera, 1)).status).toBe(404);
    expect((await call(meera, 'DELETE', `/v1/me/icons/collections/${id(1)}`)).status).toBe(404);
    expect((await save(ravi, 2, { shared: true })).status).toBe(403);
    expect((await save(owner, 3, { shared: true, name: 'Company set' })).status).toBe(200);
    expect((await state(meera)).collections).toMatchObject([{ name: 'Company set', mine: false }]);
    expect((await state(stranger)).collections).toEqual([]);
    expect((await call(meera, 'DELETE', `/v1/me/icons/collections/${id(3)}`)).status).toBe(404);
    expect((await call(ravi, 'DELETE', `/v1/me/icons/collections/${id(1)}`)).status).toBe(200);
    expect((await state(ravi)).collections).toHaveLength(1);
  });

  it('keeps only the shapes of an uploaded icon and refuses anything active', async () => {
    const up = (s: Session, svg: string, shared = false) =>
      call<{ icon: UploadedIcon }>(s, 'POST', '/v1/me/icons/uploads', {
        name: 'Mine',
        svg,
        shared,
      });
    const ok = await up(ravi, SVG);
    expect(ok.status).toBe(200);
    expect(ok.body.icon.parts).toHaveLength(1);
    expect(JSON.stringify(ok.body)).not.toContain('<');
    for (const bad of [
      SVG.replace('<path', '<script>alert(1)</script><path'),
      SVG.replace('<path', '<path onload="alert(1)"'),
      SVG.replace('<path', '<foreignObject><iframe src="//x"/></foreignObject><path'),
      SVG.replace('<path', '<image href="https://x/y.png"/><path'),
      SVG.replace('<path', '<a href="javascript:alert(1)"/><path'),
      `<!DOCTYPE svg [<!ENTITY x "y">]>${SVG}`,
      'not an svg',
    ])
      expect((await up(ravi, bad)).status, bad).toBe(400);
    expect((await up(ravi, SVG, true)).status).toBe(403);
    expect(
      (await wear(ravi, { items: { 'nav.calls': { icon: `my:${ok.body.icon.id}` } } })).status,
    ).toBe(200);
    expect((await state(meera)).uploads).toEqual([]);
    expect((await call(meera, 'DELETE', `/v1/me/icons/uploads/${ok.body.icon.id}`)).status).toBe(
      404,
    );
    expect(
      (await call(ravi, 'DELETE', `/v1/me/icons/uploads/${ok.body.icon.id}`)).body.uploads,
    ).toEqual([]);
  });

  it('lets only workspace admins set the rules and default icons, live for everyone', async () => {
    expect((await call(ravi, 'PUT', '/v1/admin/icons/policy', DEFAULT_ICON_POLICY)).status).toBe(
      403,
    );
    expect((await call(ravi, 'PUT', '/v1/admin/icons/defaults', { defaults: RED })).status).toBe(
      403,
    );
    const sock = await connect(h, meera.accessToken);
    const live = nextEvent(sock, 'tenant:updated', (e) => e.area === 'icons');
    expect((await call(owner, 'PUT', '/v1/admin/icons/defaults', { defaults: RED })).status).toBe(
      200,
    );
    await live;
    sock.close();
    expect((await state(meera)).defaults).toMatchObject(RED);
    expect((await state(stranger)).defaults).toBeNull();
    expect(
      (await call(owner, 'PUT', '/v1/admin/icons/defaults', { defaults: null })).body.defaults,
    ).toBeNull();
  });

  it('follows the rules, but never blocks another appearance change', async () => {
    expect((await wear(ravi, RED)).status).toBe(200);
    expect((await policy({ customize: 'admins', uploads: 'nobody' })).status).toBe(200);
    expect((await state(ravi)).can).toEqual({ manage: false, customize: false, upload: false });
    const other = { items: { 'nav.calls': { icon: 'lib:rocket' } } };
    expect((await wear(ravi, other)).status).toBe(403);
    // The same icons sent again with a new theme still save, and so does taking them off.
    expect((await wear(ravi, RED, { mode: 'light' })).status).toBe(200);
    expect((await wear(ravi, null)).status).toBe(200);
    expect((await wear(owner, other)).status).toBe(200);
    expect(
      (await call(ravi, 'POST', '/v1/me/icons/uploads', { name: 'x', svg: SVG, shared: false }))
        .status,
    ).toBe(403);
    await policy({ styles: ['outline'] });
    const neon = { items: { 'nav.calls': { style: 'neon' } } };
    expect((await wear(ravi, neon)).status).toBe(400);
    expect((await wear(ravi, other)).status).toBe(200);
    await policy({});
  });
});
