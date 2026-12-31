import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AVATAR_STARTERS,
  DEFAULT_CHARACTER,
  SHOWCASE_MAX,
  avatar3dFrom2d,
  uuidv7,
  withBody3d,
  type GalleryPage,
  type ModerationQueue,
  type MyShownAvatar,
  type PublicShownAvatar,
  type Session,
  type ShownAvatar,
} from '@sampledge/contracts';
import { SocialAccounts } from '../src/network/social-accounts.service.js';
import { api, device, grantPlatformRole, registerTenant, startHarness, type Harness } from './harness.js'; // prettier-ignore

/** Avatars people show to others (docs/avatar-cover-studio.md → Showing your avatars). */
let h: Harness;
let work: Session; // Asha at work
let asha: Session;
let bela: Session;
let operator: Session;
const OPERATOR = `ops-${Date.now().toString(36)}@platform.test`;
const call = <T = { items: MyShownAvatar[] }>(
  s: Session | null,
  method: string,
  path = '',
  body?: unknown,
) => api<T>(h, method, `/v1/shown-avatars${path}`, { token: s?.accessToken, body });
const flat = (over: object = {}) => ({
  kind: '2d',
  look: { ...DEFAULT_CHARACTER, hair: 'afro' },
  name: 'Sunday me',
  ...over,
});
const starter = AVATAR_STARTERS[0]!.spec;
const solid = withBody3d(starter, avatar3dFrom2d(starter));
const show = async (s: Session, over: object = {}) => {
  const r = await call(s, 'POST', '', flat(over));
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.items[0]!;
};
const gallery = async (s: Session, q = '') =>
  (await call<GalleryPage>(s, 'GET', `/gallery?${q}`)).body.items;
const act = () => ({ clientActionId: uuidv7() });

beforeAll(async () => {
  h = await startHarness({ PLATFORM_ADMIN_EMAILS: OPERATOR });
  const link = async (s: Session) =>
    (
      await api<Session>(h, 'POST', '/v1/network/link', {
        token: s.accessToken,
        body: { device: device() },
      })
    ).body;
  const a = await registerTenant(h, 'Asha Co');
  work = a.session;
  asha = await link(a.session);
  bela = await link((await registerTenant(h, 'Bela Co')).session);
  operator = (
    await api<Session>(h, 'POST', '/v1/auth/register', {
      body: {
        organizationName: 'Platform Ops',
        tenantSlug: `ops-${Date.now().toString(36)}`,
        ownerName: 'Olivia Ops',
        ownerEmail: OPERATOR,
        password: 'correct horse battery staple',
        device: device(),
      },
    })
  ).body;
  await grantPlatformRole(h, operator);
}, 60_000);
afterAll(() => h?.close());

describe('avatars on show', () => {
  it('shows nobody anything until its owner says so', async () => {
    const mine = await show(asha);
    expect(mine).toMatchObject({ showcase: false, gallery: false, url: null, remix: false });
    expect(await gallery(bela)).toEqual([]);
    const of = `/of/${asha.user.userId}`;
    expect((await call<{ items: ShownAvatar[] }>(bela, 'GET', of)).body.items).toEqual([]);
    expect((await call(bela, 'PUT', `/${mine.id}/like`)).status).toBe(404);
    // Another person's avatar cannot be changed or removed.
    expect((await call(bela, 'PATCH', `/${mine.id}`, { gallery: true })).status).toBe(404);
    expect((await call(bela, 'DELETE', `/${mine.id}`)).status).toBe(404);
  });

  it('is in the gallery with the name only when credit is on, and can be liked once', async () => {
    const mine = await show(asha, { gallery: true, name: 'Rooftop' });
    let [seen] = await gallery(bela);
    expect(seen).toMatchObject({ name: 'Rooftop', by: { userId: asha.user.userId }, mine: false });
    expect(seen).not.toHaveProperty('url');
    await call(bela, 'PUT', `/${mine.id}/like`);
    expect((await call<{ likes: number }>(bela, 'PUT', `/${mine.id}/like`)).body.likes).toBe(1);
    expect((await gallery(bela, 'liked=1')).map((x) => x.id)).toEqual([mine.id]);
    expect((await gallery(asha, 'liked=1'))).toEqual([]); // prettier-ignore
    await call(asha, 'PATCH', `/${mine.id}`, { credit: false });
    [seen] = await gallery(bela);
    expect(seen).toMatchObject({ by: null, likes: 1, liked: true });
    expect((await call<{ likes: number }>(bela, 'DELETE', `/${mine.id}/like`)).body.likes).toBe(0);
    expect(await gallery(bela, 'kind=3d')).toEqual([]);
    // The gallery is for the Network, not for a company's workspace.
    expect((await call(work, 'GET', '/gallery')).status).toBeGreaterThanOrEqual(400);
  });

  it('keeps the words of a 3D avatar at home', async () => {
    const r = await call(asha, 'POST', '', {
      kind: '3d',
      spec: { ...solid, nameplate: 'call 98765' },
      name: 'Hero',
      gallery: true,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const [seen] = await gallery(bela, 'kind=3d');
    expect(seen).toMatchObject({ kind: '3d', spec: { nameplate: null } });
    // The flat head-and-shoulders avatar is not a 3D one.
    const { body3d: _, ...head } = solid;
    expect((await call(asha, 'POST', '', { kind: '3d', spec: head, name: 'x' })).status).toBe(400);
    expect((await call(asha, 'POST', '', flat({ sound: 'loud' }))).status).toBe(400);
  });

  it('follows the avatar privacy on a profile, up to the limit', async () => {
    const of = async () =>
      (await call<{ items: ShownAvatar[] }>(bela, 'GET', `/of/${asha.user.userId}`)).body.items;
    for (let i = 0; i < SHOWCASE_MAX; i++) await show(asha, { showcase: true, name: `s${i}` });
    expect((await call(asha, 'POST', '', flat({ showcase: true }))).status).toBe(400);
    const privacy = (visibility: string) =>
      api(h, 'PUT', '/v1/avatar-studio/privacy', {
        token: asha.accessToken,
        body: { visibility },
      });
    expect((await privacy('everyone')).status).toBeLessThan(300);
    expect(await of()).toHaveLength(SHOWCASE_MAX);
    await privacy('nobody');
    expect(await of()).toEqual([]);
    await privacy('everyone');
  });

  it('opens by link for anyone, until the link is closed', async () => {
    const mine = await show(bela, { link: true, name: 'For you' });
    const open = (url: string) =>
      api<PublicShownAvatar>(h, 'GET', `/v1/avatar-share/${url.split('/').at(-1)}`);
    const r = await open(mine.url!);
    expect(r.body).toMatchObject({ name: 'For you', kind: '2d' });
    // A first name and the parts, nothing else about the person.
    expect(Object.keys(r.body).sort()).toEqual(['by', 'kind', 'look', 'name']);
    expect(r.body.by).not.toContain(' ');
    await call(bela, 'PATCH', `/${mine.id}`, { link: false });
    expect((await open(mine.url!)).status).toBe(404);
    const again = await call(bela, 'PATCH', `/${mine.id}`, { link: true });
    expect(again.body.items.find((i) => i.id === mine.id)!.url).not.toBe(mine.url);
    expect((await api(h, 'GET', '/v1/avatar-share/nope')).status).toBe(404);
  });

  it('is taken out of the gallery by a moderator and cannot come back', async () => {
    const mine = await show(asha, { gallery: true, link: true, name: 'Not nice' });
    const told = await api(h, 'POST', '/v1/network/reports', {
      token: bela.accessToken,
      body: { ...act(), targetType: 'avatar', targetId: mine.id, reason: 'other', details: '' },
    });
    expect(told.status, JSON.stringify(told.body)).toBeLessThan(300);
    const q = await api<ModerationQueue>(h, 'GET', '/v1/platform/network/reports?status=open', {
      token: operator.accessToken,
    });
    const report = q.body.reports.find((r) => r.targetId === mine.id)!;
    expect(report).toMatchObject({ targetType: 'avatar', targetState: 'active' });
    const done = await api(h, 'POST', `/v1/platform/network/reports/${report.reportId}/action`, {
      token: operator.accessToken,
      body: { ...act(), action: 'remove_content', note: '' },
    });
    expect(done.status, JSON.stringify(done.body)).toBeLessThan(300);
    expect((await gallery(bela)).some((x) => x.id === mine.id)).toBe(false);
    const own = (await call(asha, 'GET')).body.items.find((x) => x.id === mine.id)!;
    expect(own).toMatchObject({ removed: true, gallery: false, url: null });
    expect((await call(asha, 'PATCH', `/${mine.id}`, { gallery: true })).status).toBe(400);
    expect((await call(asha, 'PATCH', `/${mine.id}`, { link: true })).status).toBe(400);
  });

  it('is not shown to people who blocked its owner, and goes with the account', async () => {
    const theirs = await show(bela, { gallery: true, name: 'Bela here' });
    await call(asha, 'PUT', `/${theirs.id}/like`);
    expect((await gallery(asha)).some((x) => x.id === theirs.id)).toBe(true);
    const b = await api(h, 'PUT', `/v1/network/blocks/${bela.user.userId}`, {
      token: asha.accessToken,
    });
    expect(b.status, JSON.stringify(b.body)).toBeLessThan(300);
    expect((await gallery(asha)).some((x) => x.id === theirs.id)).toBe(false);
    expect((await gallery(bela)).every((x) => x.mine)).toBe(true);
    await h.app.get(SocialAccounts).erase(asha.user.userId);
    expect(await gallery(bela)).toHaveLength(1);
    // The like went with the person who gave it.
    expect((await call(bela, 'GET')).body.items.find((x) => x.id === theirs.id)!.likes).toBe(0);
  });
});
