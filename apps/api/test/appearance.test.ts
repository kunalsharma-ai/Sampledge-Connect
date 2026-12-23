import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppearanceState, Session } from '@sampledge/contracts';
import {
  api,
  connect,
  device,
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

const get = async (s: Session) =>
  (await api<AppearanceState>(h, 'GET', '/v1/me/appearance', { token: s.accessToken })).body;

describe('appearance', () => {
  it('is empty until chosen, then syncs to every device of that person only', async () => {
    expect(await get(ravi)).toEqual({ appearance: null });
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'appearance:changed', (e) => e.appearance?.palette === 'rose');
    const r = await api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
      token: ravi.accessToken,
      body: { palette: 'rose', mode: 'light' },
    });
    expect(r.status).toBe(200);
    await live;
    expect(await get(ravi)).toEqual({ appearance: { palette: 'rose', mode: 'light' } });
    expect(await get(owner)).toEqual({ appearance: null });
    sock.close();
  });

  it('refuses unknown palettes, modes and extra fields', async () => {
    for (const body of [
      { palette: 'neon', mode: 'dark' },
      { palette: 'ocean', mode: 'dim' },
      { palette: 'ocean', mode: 'dark', extra: 1 },
    ]) {
      const r = await api(h, 'PUT', '/v1/me/appearance', { token: ravi.accessToken, body });
      expect(r.status).toBe(400);
    }
  });

  it('keeps contrast, clock, date order and number style, and refuses unknown ones', async () => {
    const put = (body: object) =>
      api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
        token: owner.accessToken,
        body: { palette: 'ocean', mode: 'dark', ...body },
      });
    const choice = { contrast: 'more', clock: '24h', dateOrder: 'ymd', numbers: 'indian' };
    expect((await put(choice)).status).toBe(200);
    expect((await get(owner)).appearance).toMatchObject(choice);
    // Back to automatic: the choice is really gone, not kept by the merge.
    expect((await put({ clock: null })).status).toBe(200);
    const after = (await get(owner)).appearance!;
    expect(after.clock ?? null).toBeNull();
    expect(after.numbers).toBe('indian');
    for (const bad of [
      { clock: '25h' },
      { dateOrder: 'ydm' },
      { numbers: 'x' },
      { contrast: 'max' },
    ])
      expect((await put(bad)).status).toBe(400);
  });

  it('merges the extra settings and keeps them when the header only sends palette and mode', async () => {
    const full = await api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
      token: ravi.accessToken,
      body: {
        palette: 'custom',
        mode: 'dark',
        custom: { primary: '#ff5500', secondary: '#0055ff' },
        schedule: { light: '07:00', dark: '19:30' },
        density: 'compact',
        fontSize: 'large',
        bubbleStyle: 'square',
        corners: 'round',
        motion: 'reduced',
        sidebar: 'solid',
        effects: false,
        appIcon: 'gold',
      },
    });
    expect(full.status).toBe(200);
    expect(full.body.appearance?.custom).toEqual({ primary: '#FF5500', secondary: '#0055FF' });
    const header = await api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
      token: ravi.accessToken,
      body: { palette: 'ocean', mode: 'light', schedule: null },
    });
    expect(header.body.appearance).toMatchObject({
      palette: 'ocean',
      mode: 'light',
      schedule: null,
      density: 'compact',
      fontSize: 'large',
      appIcon: 'gold',
    });
    // Only some fields: also merged.
    const one = await api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
      token: ravi.accessToken,
      body: { fontSize: 'small' },
    });
    expect(one.body.appearance).toMatchObject({ palette: 'ocean', fontSize: 'small' });
    const bad = await api(h, 'PUT', '/v1/me/appearance', {
      token: ravi.accessToken,
      body: { schedule: { light: '25:00', dark: '19:00' } },
    });
    expect(bad.status).toBe(400);
  });

  it('syncs the chat display settings (wrap text, snippet and message language)', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(
      sock,
      'appearance:changed',
      (e) => e.appearance?.chat?.wrapText === false,
    );
    const r = await api<AppearanceState>(h, 'PUT', '/v1/me/appearance', {
      token: ravi.accessToken,
      body: { chat: { wrapText: false, autoDetectCode: true, detectLanguage: false } },
    });
    expect(r.status).toBe(200);
    await live;
    sock.close();
    expect((await get(ravi)).appearance?.chat).toEqual({
      wrapText: false,
      autoDetectCode: true,
      detectLanguage: false,
    });
    // The header still only sends palette and mode: the chat settings stay.
    await api(h, 'PUT', '/v1/me/appearance', {
      token: ravi.accessToken,
      body: { palette: 'ocean', mode: 'dark' },
    });
    expect((await get(ravi)).appearance?.chat?.wrapText).toBe(false);
    const bad = await api(h, 'PUT', '/v1/me/appearance', {
      token: ravi.accessToken,
      body: { chat: { wrap: true } },
    });
    expect(bad.status).toBe(400);
  });

  it('keeps your own menu order, live on your devices, and clears it on restore', async () => {
    const { owner } = await registerTenant(h, 'Menu Order Ltd').then((t) => ({ owner: t.session }));
    const put = (body: unknown) =>
      api<AppearanceState>(h, 'PUT', '/v1/me/appearance', { token: owner.accessToken, body });
    const sock = await connect(h, owner.accessToken);
    const live = nextEvent(sock, 'appearance:changed', (e) => !!e.appearance?.menuOrder);
    const menuOrder = { work: ['tasks', 'messages'], business: ['crm', 'business-inbox'] };
    expect((await put({ menuOrder })).status).toBe(200);
    await live;
    sock.close();
    // The header's palette change leaves it alone.
    await put({ palette: 'ocean', mode: 'dark' });
    expect((await get(owner)).appearance?.menuOrder).toEqual(menuOrder);
    expect((await put({ menuOrder: { work: ['<script>'] } })).status).toBe(400);
    await put({ menuOrder: {} });
    expect((await get(owner)).appearance?.menuOrder).toEqual({});
  });

  it('is one look for a work account and its SampConnect Network account', async () => {
    const t = await registerTenant(h, 'Linked Look Ltd');
    const work = t.session;
    const linkRes = await api<Session>(h, 'POST', '/v1/network/link', {
      token: work.accessToken,
      body: { device: device() },
    });
    expect(linkRes.status).toBe(200);
    const net = linkRes.body;
    // Chosen in Work: Network shows the same look.
    await api(h, 'PUT', '/v1/me/appearance', {
      token: work.accessToken,
      body: { palette: 'rose', mode: 'light' },
    });
    expect((await get(net)).appearance).toMatchObject({ palette: 'rose', mode: 'light' });
    // Changed in Network: Work follows, live too.
    const sock = await connect(h, work.accessToken);
    const live = nextEvent(sock, 'appearance:changed', (e) => e.appearance?.mode === 'dark');
    await api(h, 'PUT', '/v1/me/appearance', {
      token: net.accessToken,
      body: { palette: 'ocean', mode: 'dark' },
    });
    await live;
    expect((await get(work)).appearance).toMatchObject({ palette: 'ocean', mode: 'dark' });
    sock.close();
    // Language too.
    await api(h, 'PUT', '/v1/me/language', { token: net.accessToken, body: { language: 'hi' } });
    const lang = await api<{ language: string | null }>(h, 'GET', '/v1/me/language', {
      token: work.accessToken,
    });
    expect(lang.body.language).toBe('hi');
  });
});
