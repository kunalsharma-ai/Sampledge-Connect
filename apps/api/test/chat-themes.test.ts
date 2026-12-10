import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ChatThemeState, Session } from '@sampledge/contracts';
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

const state = async (s: Session) =>
  (await api<ChatThemeState>(h, 'GET', '/v1/me/chat-theme', { token: s.accessToken })).body;

describe('chat themes', () => {
  it('starts on the app theme and syncs a choice to your other devices', async () => {
    expect(await state(ravi)).toMatchObject({ themeId: null, effective: 'default' });
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'chat-theme:changed', (e) => e.themeId === 'library');
    const r = await api<ChatThemeState>(h, 'PUT', '/v1/me/chat-theme', {
      token: ravi.accessToken,
      body: { themeId: 'library' },
    });
    expect(r.status).toBe(200);
    expect(r.body.effective).toBe('library');
    await live;
    expect((await state(ravi)).themeId).toBe('library');
    // Only your own: someone else still sees their own default.
    expect((await state(owner)).effective).toBe('default');
    sock.disconnect();
  });

  it('lets admins set the default and limit the choice', async () => {
    const member = await api(h, 'PUT', '/v1/admin/chat-themes', {
      token: ravi.accessToken,
      body: { defaultThemeId: 'boardroom', allowed: ['boardroom'] },
    });
    expect(member.status).toBe(403);

    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'tenant:updated', (e) => e.area === 'chat_themes');
    const r = await api<ChatThemeState>(h, 'PUT', '/v1/admin/chat-themes', {
      token: owner.accessToken,
      body: { defaultThemeId: 'executive-navy', allowed: ['blueprint', 'skyline-office'] },
    });
    expect(r.status).toBe(200);
    // The default is always allowed.
    expect(r.body.policy.allowed).toEqual(['executive-navy', 'blueprint', 'skyline-office']);
    await live;
    // Ravi's earlier pick is no longer offered: he sees the default, his choice is kept.
    expect(await state(ravi)).toMatchObject({ themeId: 'library', effective: 'executive-navy' });
    const refused = await api(h, 'PUT', '/v1/me/chat-theme', {
      token: ravi.accessToken,
      body: { themeId: 'library' },
    });
    expect(refused.status).toBe(400);
    expect(
      (
        await api(h, 'PUT', '/v1/me/chat-theme', {
          token: ravi.accessToken,
          body: { themeId: 'blueprint' },
        })
      ).status,
    ).toBe(200);
    sock.disconnect();
  });

  it('lets admins switch personal pictures off and on', async () => {
    // Rules saved before the switch existed still allow pictures.
    expect((await state(ravi)).policy.allowCustomImages).toBe(true);
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'tenant:updated', (e) => e.area === 'chat_themes');
    const off = await api<ChatThemeState>(h, 'PUT', '/v1/admin/chat-themes', {
      token: owner.accessToken,
      body: { defaultThemeId: 'default', allowed: null, allowCustomImages: false },
    });
    expect(off.status).toBe(200);
    await live;
    expect((await state(ravi)).policy).toMatchObject({ allowed: null, allowCustomImages: false });
    // Leaving the field out means allowed.
    await api(h, 'PUT', '/v1/admin/chat-themes', {
      token: owner.accessToken,
      body: { defaultThemeId: 'default', allowed: null },
    });
    expect((await state(ravi)).policy.allowCustomImages).toBe(true);
    sock.disconnect();
  });

  it('rejects unknown themes', async () => {
    const r = await api(h, 'PUT', '/v1/me/chat-theme', {
      token: ravi.accessToken,
      body: { themeId: 'neon-party' },
    });
    expect(r.status).toBe(400);
  });

  it('keeps per-chat themes, My themes and favourites personal and synced', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'chat-theme:changed', (e) => e.refetch === true);
    const perChat = await api<ChatThemeState>(h, 'PUT', '/v1/me/chat-theme/chats/conv_abc123', {
      token: ravi.accessToken,
      body: { themeId: 'blueprint' },
    });
    expect(perChat.status).toBe(200);
    expect(perChat.body.perChat).toEqual({ conv_abc123: 'blueprint' });
    await live;
    // A theme of your own that doesn't exist: refused.
    const refused = await api(h, 'PUT', '/v1/me/chat-theme/chats/conv_abc123', {
      token: ravi.accessToken,
      body: { themeId: 'my:missing12345' },
    });
    expect(refused.status).toBe(400);
    // The other person sees nothing of it.
    expect((await state(owner)).perChat).toEqual({});

    const mine = await api<ChatThemeState>(h, 'PUT', '/v1/me/chat-themes/abcd1234efgh', {
      token: ravi.accessToken,
      body: {
        name: 'Team green',
        background: { kind: 'gradient', colors: ['#00aa55', '#005522'], angle: 135 },
        bubbles: { own: '#112233', other: '#eeeeee' },
      },
    });
    expect(mine.status).toBe(200);
    expect(mine.body.mine[0]).toMatchObject({ id: 'abcd1234efgh', name: 'Team green' });
    expect(mine.body.mine[0]!.bubbles.own).toBe('#112233');
    // Your own themes are always yours to use.
    const use = await api<ChatThemeState>(h, 'PUT', '/v1/me/chat-theme/chats/conv_xyz789', {
      token: ravi.accessToken,
      body: { themeId: 'my:abcd1234efgh' },
    });
    expect(use.body.perChat.conv_xyz789).toBe('my:abcd1234efgh');
    const fav = await api<ChatThemeState>(h, 'PUT', '/v1/me/chat-theme/favourites', {
      token: ravi.accessToken,
      body: { favourites: ['my:abcd1234efgh', 'blueprint'] },
    });
    expect(fav.body.favourites).toEqual(['my:abcd1234efgh', 'blueprint']);

    // Deleting the theme clears the chats and favourites that used it.
    const del = await api<ChatThemeState>(h, 'DELETE', '/v1/me/chat-themes/abcd1234efgh', {
      token: ravi.accessToken,
    });
    expect(del.body.mine).toEqual([]);
    expect(del.body.perChat).toEqual({ conv_abc123: 'blueprint' });
    expect(del.body.favourites).toEqual(['blueprint']);
    const reset = await api<ChatThemeState>(h, 'DELETE', '/v1/me/chat-theme/chats', {
      token: ravi.accessToken,
    });
    expect(reset.body.perChat).toEqual({});
    sock.disconnect();
  });

  it('stores imported pictures and serves them by an unguessable key', async () => {
    // A 1x1 PNG.
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const up = await fetch(`${h.url}/v1/me/chat-theme-images`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ravi.accessToken}`, 'content-type': 'image/png' },
      body: png,
    });
    expect(up.status).toBe(201);
    const { imageId, url } = (await up.json()) as { imageId: string; url: string };
    const got = await fetch(`${h.url}${url}`);
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/png');
    const saved = await api<ChatThemeState>(h, 'PUT', `/v1/me/chat-themes/photo0001x`, {
      token: ravi.accessToken,
      body: { name: 'Holiday', background: { kind: 'image', imageId } },
    });
    expect(saved.status).toBe(200);
    expect(saved.body.mine[0]!.background).toMatchObject({ kind: 'image', imageId });
    const notImage = await fetch(`${h.url}/v1/me/chat-theme-images`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ravi.accessToken}`, 'content-type': 'image/png' },
      body: Buffer.from('hello'),
    });
    expect(notImage.status).toBe(400);
    // Deleting the theme deletes the picture.
    await api(h, 'DELETE', '/v1/me/chat-themes/photo0001x', { token: ravi.accessToken });
    expect((await fetch(`${h.url}${url}`)).status).toBe(404);
  });
});
