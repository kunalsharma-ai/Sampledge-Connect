import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LookState, RichProfile, Session, UserSummary } from '@sampledge/contracts';
import { WARDROBE_LIMITS } from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
/** The same picture with a different tail, so each one can be told apart. */
const pic = (n: number) => Buffer.concat([PNG, Buffer.from([n])]);
const dataUrl = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;
const look = { design: 'anime-street-spark', palette: 'coral', frame: 'neon', motion: 'float' };

const setPhoto = (s: Session, n: number, l?: unknown) =>
  api<UserSummary>(h, 'PUT', '/v1/me/avatar', {
    token: s.accessToken,
    body: { image: dataUrl(pic(n)), ...(l ? { look: l } : {}) },
  });
const state = (s: Session) => api<LookState>(h, 'GET', '/v1/me/look', { token: s.accessToken });
const bytes = async (path: string, token?: string) => {
  const r = await fetch(h.url + path, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: r.status, body: Buffer.from(await r.arrayBuffer()) };
};

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Look Co');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
});
afterAll(() => h?.close());

describe('Avatar & Cover Studio', () => {
  it('keeps the photo a new one replaces, for its owner only', async () => {
    const first = await setPhoto(owner, 1);
    expect(first.status).toBe(200);
    const second = await setPhoto(owner, 2, look);
    expect(second.body.avatarUrl).not.toBe(first.body.avatarUrl);

    const s = (await state(owner)).body;
    expect(s.photo).toEqual(look);
    expect(s.recent).toEqual(['anime-street-spark']);
    expect(s.wardrobe).toHaveLength(1);
    const path = `/v1/me/look/items/${s.wardrobe[0]!.id}/image`;
    expect((await bytes(path, owner.accessToken)).body).toEqual(pic(1));
    // The old public address, a colleague and a visitor all get nothing.
    expect((await bytes(first.body.avatarUrl!)).status).toBe(404);
    expect((await bytes(path, ravi.accessToken)).status).toBe(404);
    expect((await bytes(path)).status).toBe(401);
    expect((await state(ravi)).body.wardrobe).toEqual([]);
  });

  it('puts a kept photo back with its design, and keeps the one it replaces', async () => {
    const id = (await state(owner)).body.wardrobe[0]!.id;
    const r = await api<LookState>(h, 'POST', `/v1/me/look/items/${id}/wear`, {
      token: owner.accessToken,
    });
    expect(r.status).toBeLessThan(300);
    expect(r.body.photo).toBeNull();
    expect(r.body.wardrobe).toHaveLength(1);
    expect(r.body.wardrobe[0]).toMatchObject({ kind: 'photo', photo: look });
    const me = await api<UserSummary>(h, 'GET', `/v1/users/${owner.user.userId}`, {
      token: owner.accessToken,
    });
    expect((await bytes(me.body.avatarUrl!)).body).toEqual(pic(1));
    // Back to the studio design: others see how it moves.
    await api(h, 'POST', `/v1/me/look/items/${r.body.wardrobe[0]!.id}/wear`, {
      token: owner.accessToken,
    });
    const seen = await api<RichProfile>(h, 'GET', `/v1/profiles/${owner.user.userId}`, {
      token: ravi.accessToken,
    });
    expect(seen.body.photoMotion).toBe('float');
  });

  it('nobody can wear, rename or delete somebody else’s picture', async () => {
    const id = (await state(owner)).body.wardrobe[0]!.id;
    const token = ravi.accessToken;
    expect((await api(h, 'POST', `/v1/me/look/items/${id}/wear`, { token })).status).toBe(404);
    expect(
      (await api(h, 'PATCH', `/v1/me/look/items/${id}`, { token, body: { name: 'x' } })).status,
    ).toBe(404);
    expect((await api(h, 'DELETE', `/v1/me/look/items/${id}`, { token })).status).toBe(404);
    expect((await state(owner)).body.wardrobe).toHaveLength(1);
  });

  it('makes room by dropping the oldest one that is not pinned', async () => {
    const before = (await state(owner)).body.wardrobe[0]!.id;
    const r = await api<LookState>(h, 'PATCH', `/v1/me/look/items/${before}`, {
      token: owner.accessToken,
      body: { pinned: true, name: 'My best' },
    });
    expect(r.body.wardrobe[0]).toMatchObject({ pinned: true, name: 'My best' });
    for (let i = 10; i < 12 + WARDROBE_LIMITS.photo; i++) await setPhoto(owner, i);
    const s = (await state(owner)).body.wardrobe;
    expect(s).toHaveLength(WARDROBE_LIMITS.photo);
    expect(s.some((x) => x.id === before)).toBe(true);
  });

  it('removing a photo still deletes it for good', async () => {
    const n = (await state(ravi)).body.wardrobe.length;
    const set = await setPhoto(ravi, 90, look);
    await api(h, 'DELETE', '/v1/me/avatar', { token: ravi.accessToken });
    const s = (await state(ravi)).body;
    expect(s.wardrobe).toHaveLength(n);
    expect(s.photo).toBeNull();
    expect((await bytes(set.body.avatarUrl!)).status).toBe(404);
  });

  it('covers keep their framing and design', async () => {
    const put = (n: number, q: string) =>
      fetch(`${h.url}/v1/me/banner/image?${q}`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${owner.accessToken}`, 'content-type': 'image/png' },
        body: big(n),
      });
    const cover = { design: 'sakura', palette: 'pink', text: 'Hello', align: 'left' };
    expect(
      (
        await put(
          1,
          `x=10&y=20&zoom=1.5&fit=cover&look=${encodeURIComponent(JSON.stringify(cover))}`,
        )
      ).status,
    ).toBe(200);
    expect((await state(owner)).body.cover).toEqual(cover);
    expect((await put(2, '')).status).toBe(200);
    const kept = (await state(owner)).body.wardrobe.find((w) => w.kind === 'cover')!;
    expect(kept).toMatchObject({ cover, framing: { x: 10, y: 20, zoom: 1.5 } });
    await api(h, 'POST', `/v1/me/look/items/${kept.id}/wear`, { token: owner.accessToken });
    const me = await api<RichProfile>(h, 'GET', '/v1/me/profile/full', {
      token: owner.accessToken,
    });
    expect(me.body.bannerFraming).toMatchObject({ x: 10, y: 20, zoom: 1.5, width: 1500 });
  });

  it('remembers favourites, and refuses made-up designs', async () => {
    const fav = (design: string, on: boolean) =>
      api<LookState>(h, 'PUT', '/v1/me/look/favourites', {
        token: owner.accessToken,
        body: { design, on },
      });
    await fav('fox', true);
    expect((await fav('panda', true)).body.favourites).toEqual(['panda', 'fox']);
    expect((await fav('fox', false)).body.favourites).toEqual(['panda']);
    expect((await fav('<b>', true)).status).toBe(400);
    expect((await setPhoto(owner, 5, { ...look, frame: 'unknown' })).status).toBe(400);
  });
});

/** A PNG header that says 1500 × 500. */
function big(n: number) {
  const b = Buffer.from(pic(n));
  b.writeUInt32BE(1500, 16);
  b.writeUInt32BE(500, 20);
  return b;
}
