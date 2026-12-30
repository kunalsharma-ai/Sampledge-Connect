import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CP_PIECE_BYTES,
  SAM_TERMS_VERSION,
  type ConnectionRequest,
  type CpAdminComment,
  type CpAdminCommunity,
  type CpAdminPage,
  type CpAdminPost,
  type CpComments,
  type CpMediaStarted,
  type CpPage,
  type CpPost,
  type CpSettings,
  type CpSetup,
  type Notification,
  type PanelLaunchTicket,
  type ProvisionResult,
  type Session,
} from '@sampledge/contracts';
import { CommunityPostsService } from '../src/community-posts/community-posts.service.js';
import { NetworkService } from '../src/network/network.service.js';
import { SocialAccounts } from '../src/network/social-accounts.service.js';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/** Community Posts: MADP writes, members read and answer (docs/community-posts.md). */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const AGREED = { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' };
let h: Harness;
let key = '';
const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T = { error?: { message: string; details?: { reason?: string } } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });

async function member(id: string, over: object = {}) {
  const r = await admin<ProvisionResult>('POST', 'people', {
    people: [
      {
        personId: `demo-${id}`,
        displayName: `Demo ${id}`,
        audience: 'adult',
        accounts: [{ panel: 't2o', externalUserId: `demo-t2o-${id}` }],
        noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
        place: { country: 'IN', city: 'Pune' },
        ...over,
      },
    ],
  });
  expect(r.body.outcomes[0]!.result, JSON.stringify(r.body)).toBe('created');
}
async function enter(id: string): Promise<Session> {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: { externalUserId: `demo-t2o-${id}`, terms: AGREED },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device('Browser') },
  });
  return s.body;
}

const P = 'community-posts';
const ok = <T>(r: { status: number; body: T }): T => {
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  return r.body;
};
const make = async (over: object = {}) =>
  ok(
    await admin<CpAdminPost>('POST', P, {
      title: 'Hello',
      text: 'Something new',
      everyone: true,
      alert: false,
      when: 'now',
      ...over,
    }),
  );
const change = (id: string, body: object) => admin<CpAdminPost>('PATCH', `${P}/${id}`, body);
const remove = (...ids: string[]) =>
  admin<{ deleted: number }>('POST', `${P}/delete`, { ids }).then(ok);
const settings = (patch: Partial<CpSettings>) =>
  admin<CpSettings>('PATCH', `${P}/settings`, patch).then(ok);
const list = async (s: Session, query = '') => ok(await as<CpPage>(s, 'GET', `/v1/${P}?${query}`));
const titles = async (s: Session, query = '') => (await list(s, query)).items.map((p) => p.title);
const setup = async (s: Session) => ok(await as<CpSetup>(s, 'GET', `/v1/${P}/setup`));
const svc = () => h.app.get(CommunityPostsService);
const news = async (s: Session) =>
  (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications')).body.items.filter((n) =>
    n.kind.startsWith('cpost_'),
  );
const mp4 = (size: number) =>
  Buffer.concat([
    Buffer.from([0, 0, 0, 24]),
    Buffer.from('ftypisom'),
    Buffer.alloc(12),
    randomBytes(size - 24),
  ]);
// One white dot.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
  'base64',
);
const piece = (id: string, n: number, bytes: Buffer) =>
  fetch(`${h.url}/v1/panel-network/admin/${P}/media/${id}/pieces/${n}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${MADP}`, 'content-type': 'application/octet-stream' },
    body: new Uint8Array(bytes),
  });
async function upload(bytes: Buffer, over: object = {}): Promise<string> {
  const video = bytes.subarray(4, 8).toString() === 'ftyp';
  const m = ok(
    await admin<CpMediaStarted>('POST', `${P}/media`, {
      kind: video ? 'video' : 'image',
      mimeType: video ? 'video/mp4' : 'image/png',
      size: bytes.length,
      width: 720,
      height: 1280,
      seconds: video ? 20 : null,
      ...over,
    }),
  );
  for (let n = 0; n < m.pieces; n++)
    expect(
      (await piece(m.mediaId, n, bytes.subarray(n * CP_PIECE_BYTES, (n + 1) * CP_PIECE_BYTES)))
        .status,
    ).toBe(204);
  ok(await admin('POST', `${P}/media/${m.mediaId}/finish`));
  return m.mediaId;
}
const befriend = async (a: Session, b: Session) => {
  const r = ok(
    await as<ConnectionRequest>(a, 'POST', '/v1/network/requests', {
      toUserId: b.user.userId,
      circle: 'friends',
      message: '',
      clientActionId: randomUUID(),
    }),
  );
  ok(
    await as(b, 'POST', `/v1/network/requests/${r.requestId}/respond`, {
      accept: true,
      clientActionId: randomUUID(),
      circle: 'friends',
    }),
  );
};

// asha, bela and chen are members; app is somebody of SampConnect's own app; tim is a teen.
let asha: Session, bela: Session, chen: Session, app: Session;
let all: CpAdminCommunity[];
const id = (name: string) => all.find((c) => c.name === name)!.communityId;
beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  await member('asha', { groups: ['g1'] });
  await member('bela', { groups: ['g2'] });
  await member('chen');
  asha = await enter('asha');
  bela = await enter('bela');
  chen = await enter('chen');
  const t = (await registerTenant(h, 'Demo Studio')).session;
  app = (await as<Session>(t, 'POST', '/v1/network/link', { device: device() })).body;
  await befriend(asha, bela);
  all = ok(await admin<CpAdminCommunity[]>('GET', `${P}/communities`));
}, 90_000);
afterAll(() => h?.close());

describe('communities', () => {
  it('start with the five, also when everybody asks at once', async () => {
    const names = [
      'Consumer',
      'Business Professional',
      'Healthcare Professional',
      'Caregiver',
      'Patient',
    ];
    expect(all.map((c) => c.name)).toEqual(names);
    for (const s of [asha, app])
      expect((await setup(s)).communities.map((c) => c.name)).toEqual(names);
  });
  it('are made, changed, put in order, switched off and deleted by MADP only', async () => {
    const add = (over: object) =>
      admin<CpAdminCommunity[]>('POST', `${P}/communities`, {
        name: 'Students',
        icon: 'graduation-cap',
        color: 'green',
        ...over,
      });
    all = ok(await add({}));
    expect((await add({ name: ' students ' })).status).toBe(400);
    expect((await add({ name: 'X', icon: 'skull' })).status).toBe(400);
    const s = id('Students');
    all = ok(
      await admin('PUT', `${P}/communities/order`, { ids: [s, id('Consumer')] }),
    ) as CpAdminCommunity[];
    expect(all.slice(0, 2).map((c) => c.name)).toEqual(['Students', 'Consumer']);
    const put = (over: object) =>
      admin<CpAdminCommunity[]>('PUT', `${P}/communities/${s}`, {
        name: 'Students',
        icon: 'graduation-cap',
        color: 'green',
        ...over,
      });
    ok(await put({ on: false }));
    expect((await setup(asha)).communities.some((c) => c.communityId === s)).toBe(false);
    expect((await as(asha, 'GET', `/v1/${P}?community=${s}`)).status).toBe(404);
    // A member has no way in.
    expect((await as(asha, 'POST', `/v1/${P}/communities`, { name: 'Mine' })).status).toBe(404);
    expect(
      (await as(asha, 'POST', `/v1/panel-network/admin/${P}/communities`, { name: 'Mine' })).status,
    ).toBeGreaterThanOrEqual(400);
    const p = await make({ everyone: false, communityIds: [s] });
    expect((await admin('DELETE', `${P}/communities/${s}`)).status).toBe(400);
    await remove(p.postId);
    all = ok(await admin<CpAdminCommunity[]>('DELETE', `${P}/communities/${s}`));
    expect(all).toHaveLength(5);
  });
  it('about health have no groups, so a code never says who is a patient', async () => {
    const c = all.find((x) => x.name === 'Patient')!;
    const r = await admin('PUT', `${P}/communities/${c.communityId}`, {
      name: c.name,
      icon: c.icon,
      color: c.color,
      careful: true,
      groups: ['g1'],
    });
    expect(r.status).toBe(400);
  });
  it('tell nobody who follows them', async () => {
    const follow = (s: Session, name: string, on: boolean) =>
      as<CpSetup>(s, 'PUT', `/v1/${P}/communities/${id(name)}/follow`, { on }).then(ok);
    const mine = (x: CpSetup, name: string) =>
      x.communities.find((c) => c.name === name)!.following;
    expect(mine(await setup(chen), 'Patient')).toBe(false);
    expect(mine(await follow(chen, 'Patient', true), 'Patient')).toBe(true);
    // Not to another member, and not to MADP.
    expect(mine(await setup(asha), 'Patient')).toBe(false);
    expect(
      JSON.stringify(ok(await as(asha, 'GET', `/v1/network/people/${chen.user.userId}`))),
    ).not.toContain('Patient');
    expect(JSON.stringify(ok(await admin('GET', `${P}/communities`)))).not.toContain(
      chen.user.userId,
    );
    await follow(chen, 'Patient', false);
  });
});

describe('posting', () => {
  it('is for MADP: a member has no route for a post or a file', async () => {
    for (const s of [asha, app])
      for (const [m, path] of [
        ['POST', ''],
        ['POST', '/media'],
        ['PUT', '/media/aaaaaaaaaaaaaaaaaaaaaaaa/pieces/0'],
        ['POST', '/delete'],
        ['PATCH', '/settings'],
      ] as const)
        expect((await as(s, m, `/v1/${P}${path}`, { text: 'mine' })).status, path).toBe(404);
    const r = await api(h, 'POST', `/v1/panel-network/admin/${P}`, {
      token: 'a-wrong-key',
      body: { text: 'x', everyone: true, when: 'now' },
    });
    expect(r.status).toBe(401);
  });
  it('takes words, links, pictures, a video and a reel; every adult reads all of it', async () => {
    const pic = await upload(PNG);
    const big = mp4(CP_PIECE_BYTES * 2 + 1234);
    const reel = await upload(big);
    const still = await upload(PNG, { kind: 'poster' });
    await make({ title: 'Words', everyone: false, communityIds: [id('Patient')] });
    await make({
      title: 'Mixed',
      everyone: false,
      communityIds: [id('Consumer'), id('Caregiver')],
      media: [{ mediaId: pic, alt: 'A dot' }],
      links: [{ label: 'Read more', url: 'example.com/news' }],
    });
    await make({
      format: 'reel',
      title: 'Reel',
      text: '',
      media: [{ mediaId: reel, posterId: still }],
    });
    for (const s of [asha, chen, app]) expect(await titles(s)).toEqual(['Reel', 'Mixed', 'Words']);
    expect(await titles(asha, `community=${id('Consumer')}`)).toEqual(['Reel', 'Mixed']);
    expect(await titles(asha, 'view=reels')).toEqual(['Reel']);
    expect(await titles(asha, 'q=mix')).toEqual(['Mixed']);
    const [r, m] = (await list(asha)).items as [CpPost, CpPost];
    expect(m.links).toEqual([{ label: 'Read more', url: 'https://example.com/news' }]);
    expect(m.communities.map((c) => c.name).sort()).toEqual(['Caregiver', 'Consumer']);
    expect(r).toMatchObject({ format: 'reel', everyone: true, communities: [] });
    // The whole file, and a part of it for a player.
    const file = await fetch(`${h.url}${r.media[0]!.url}`);
    expect(file.headers.get('content-type')).toBe('video/mp4');
    expect(Buffer.from(await file.arrayBuffer()).equals(big)).toBe(true);
    const part = await fetch(`${h.url}${r.media[0]!.url}`, {
      headers: { range: 'bytes=900000-1000000' },
    });
    expect(part.status).toBe(206);
    expect(Buffer.from(await part.arrayBuffer()).equals(big.subarray(900_000, 1_000_001))).toBe(
      true,
    );
    expect((await fetch(`${h.url}${r.media[0]!.posterUrl}`)).status).toBe(200);
  });
  it('a file link belongs to one person and ends with the post', async () => {
    const pic = await upload(PNG);
    const p = await make({ title: 'Picture', media: [{ mediaId: pic }] });
    const [mine] = (await list(asha, 'q=picture')).items;
    const url = mine!.media[0]!.url!;
    expect((await fetch(`${h.url}${url}`)).status).toBe(200);
    const other = url.replace(asha.user.userId, bela.user.userId);
    expect((await fetch(`${h.url}${other}`)).status).toBe(404);
    expect((await fetch(`${h.url}/v1/${P}/media/${pic}`)).status).toBe(404);
    ok(await change(p.postId, { hidden: true }));
    expect((await fetch(`${h.url}${url}`)).status).toBe(404);
    ok(await change(p.postId, { hidden: false }));
    expect((await fetch(`${h.url}${url}`)).status).toBe(200);
    await remove(p.postId);
    expect((await fetch(`${h.url}${url}`)).status).toBe(404);
    expect((await admin('GET', `${P}/media/${pic}`)).status).toBe(404);
  });
  it('refuses what is wrong with a file, a reel or a link', async () => {
    const start = (o: object) =>
      admin<CpMediaStarted>('POST', `${P}/media`, {
        kind: 'image',
        mimeType: 'image/png',
        size: 100,
        width: 10,
        height: 10,
        ...o,
      });
    expect((await start({ size: 6 * 1024 * 1024 })).status).toBe(400);
    expect((await start({ mimeType: 'image/svg+xml' })).status).toBe(400);
    expect((await start({ mimeType: 'video/mp4' })).status).toBe(400);
    // A program that says it is a picture.
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(98)]);
    expect((await piece(ok(await start({})).mediaId, 0, exe)).status).toBe(400);
    const open = ok(await start({ size: PNG.length })).mediaId;
    expect((await admin('POST', `${P}/media/${open}/finish`)).status).toBe(400);
    const post = (o: object) =>
      admin('POST', P, { everyone: true, when: 'now', alert: false, ...o }).then((r) => r.status);
    expect(await post({ text: 'x', media: [{ mediaId: open }] })).toBe(400);
    expect(await post({})).toBe(400);
    expect(await post({ text: 'x', everyone: false })).toBe(400);
    for (const url of ['javascript:alert(1)', 'https://user:pw@example.com', 'file:///etc/passwd'])
      expect([400, 422], url).toContain(await post({ text: 'x', links: [{ url }] }));
    const wide = await upload(mp4(500), { width: 1280, height: 720 });
    expect(await post({ format: 'reel', media: [{ mediaId: wide }] })).toBe(400);
    const long = await upload(mp4(500), { seconds: 400 });
    expect(await post({ format: 'reel', media: [{ mediaId: long }] })).toBe(400);
    expect(await post({ format: 'reel', media: [{ mediaId: await upload(PNG) }] })).toBe(400);
  });
  it('is written first, sent at its time, changed later and shown on top', async () => {
    const draft = await make({ title: 'Draft', when: 'draft' });
    const at = new Date(Date.now() + 3_600_000).toISOString();
    const later = await make({ title: 'Later', when: at });
    expect([draft.state, later.state]).toEqual(['draft', 'scheduled']);
    expect(await titles(asha)).not.toContain('Later');
    expect((await as(asha, 'GET', `/v1/${P}/${later.postId}`)).status).toBe(404);
    await svc().tick(new Date(Date.now() + 3_500_000));
    expect(await titles(asha)).not.toContain('Later');
    await svc().publishDue(new Date(Date.now() + 3_700_000));
    expect((await titles(asha))[0]).toBe('Later');
    const words = (await list(asha, 'q=words')).items[0]!;
    ok(
      await admin('PUT', `${P}/${words.postId}`, {
        title: 'New words',
        text: 'Changed',
        everyone: true,
        pinned: true,
        when: 'now',
      }),
    );
    const [first] = (await list(asha)).items;
    expect(first).toMatchObject({ title: 'New words', pinned: true });
    expect(first!.publishedAt).toBe(words.publishedAt);
    expect(first!.editedAt).not.toBeNull();
    ok(await change(words.postId, { pinned: false }));
    const page = ok(await admin<CpAdminPage>('GET', `${P}?state=draft`));
    expect(page.items.map((p) => p.title)).toEqual(['Draft']);
    expect(page.counts.published).toBe(4);
    await remove(draft.postId, later.postId);
  });
  it('the same request again makes no second post', async () => {
    const clientActionId = randomUUID();
    const a = await make({ title: 'Once', clientActionId });
    const b = await make({ title: 'Once', clientActionId });
    expect(b.postId).toBe(a.postId);
    await remove(a.postId);
  });
  it('comes in pages, without gaps or doubles', async () => {
    const made: string[] = [];
    for (let i = 0; i < 7; i++) made.push((await make({ title: `Page ${i}` })).postId);
    ok(await as(asha, 'PATCH', `/v1/${P}/${made[2]}/mine`, { pinned: true }));
    const got: string[] = [];
    let cursor: string | null = '';
    while (cursor !== null) {
      const p: CpPage = await list(asha, `limit=3${cursor ? `&cursor=${cursor}` : ''}`);
      got.push(...p.items.map((x) => x.title));
      cursor = p.next;
    }
    expect(got[0]).toBe('Page 2');
    expect(new Set(got).size).toBe(got.length);
    expect(got).toHaveLength(10);
    expect((await titles(bela))[0]).toBe('Page 6');
    await remove(...made);
  });
});

describe('what members do', () => {
  let p: CpAdminPost;
  const now = async () => ok(await admin<CpAdminPost>('GET', `${P}/${p.postId}`));
  beforeAll(async () => {
    p = await make({ title: 'Launch', everyone: false, communityIds: [id('Consumer')] });
  });
  it('one reaction each, which can change', async () => {
    const react = (s: Session, reaction: string | null) =>
      as<CpPost>(s, 'PUT', `/v1/${P}/${p.postId}/reaction`, { reaction });
    ok(await react(asha, 'like'));
    ok(await react(asha, 'like'));
    ok(await react(bela, 'like'));
    const r = ok(await react(asha, 'love'));
    expect(r.reactions).toEqual({ like: 1, love: 1 });
    expect(r.mine.reaction).toBe('love');
    ok(await react(asha, null));
    expect((await now()).reactions).toEqual({ like: 1, love: 0 });
    expect((await react(asha, 'rocket')).status).toBe(400);
    await settings({ reactions: false });
    expect((await react(asha, 'like')).status).toBe(403);
    await settings({ reactions: true });
  });
  it('counts who saw it once, and says who to nobody', async () => {
    const before = (await now()).views;
    for (let i = 0; i < 3; i++) ok(await as(chen, 'POST', `/v1/${P}/seen`, { ids: [p.postId] }));
    expect((await now()).views).toBe(before + 1);
    expect(JSON.stringify(await now())).not.toContain(chen.user.userId);
  });
  it('saves and pins for oneself, five at most', async () => {
    const mine = (s: Session, postId: string, body: object) =>
      as<CpPost>(s, 'PATCH', `/v1/${P}/${postId}/mine`, body);
    ok(await mine(chen, p.postId, { saved: true }));
    ok(await mine(chen, p.postId, { saved: true }));
    expect(await titles(chen, 'view=saved')).toEqual(['Launch']);
    expect(await titles(asha, 'view=saved')).toEqual([]);
    expect((await now()).saves).toBe(1);
    ok(await mine(chen, p.postId, { saved: false }));
    expect((await now()).saves).toBe(0);
    const more: string[] = [];
    for (let i = 0; i < 6; i++) more.push((await make({ title: `Pin ${i}` })).postId);
    for (const x of more.slice(0, 5)) ok(await mine(bela, x, { pinned: true }));
    expect((await mine(bela, more[5]!, { pinned: true })).status).toBe(400);
    ok(await mine(bela, more[0]!, { pinned: false }));
    ok(await mine(bela, more[5]!, { pinned: true }));
    await remove(...more);
    ok(await mine(bela, p.postId, { pinned: true }));
  });
  it('comments are words; contact details stay hidden', async () => {
    const say = (s: Session, text: string, o: object = {}) =>
      as<CpComments>(s, 'POST', `/v1/${P}/${p.postId}/comments`, { text, ...o });
    ok(await say(asha, 'Nice, call me on +91 98765 43210'));
    expect((await say(asha, 'nice, call me on +91 98765 43210')).status).toBe(400);
    expect((await say(asha, 'With a file', { attachmentId: 'x' })).status).toBe(400);
    expect((await say(asha, ' ')).status).toBe(400);
    const c = ok(await as<CpComments>(bela, 'GET', `/v1/${P}/${p.postId}/comments`));
    expect(c.items[0]).toMatchObject({ masked: true, mine: false });
    expect(c.items[0]!.text).not.toContain('98765');
    const cid = c.items[0]!.commentId;
    expect((await as(bela, 'DELETE', `/v1/${P}/comments/${cid}`)).status).toBe(404);
    const told = await as(bela, 'POST', '/v1/network/reports', {
      targetType: 'cpost_comment',
      targetId: cid,
      reason: 'spam',
      clientActionId: randomUUID(),
    });
    ok(told);
    ok(await as(asha, 'DELETE', `/v1/${P}/comments/${cid}`));
    expect((await now()).comments).toBe(0);
    ok(await say(bela, 'Second'));
    const mod = ok(await admin<{ items: CpAdminComment[] }>('GET', `${P}/${p.postId}/comments`));
    expect(mod.items).toMatchObject([{ name: 'Demo bela', text: 'Second' }]);
    ok(await admin('DELETE', `${P}/comments/${mod.items[0]!.commentId}`));
    expect((await now()).comments).toBe(0);
    ok(await change(p.postId, { comments: false }));
    expect((await say(asha, 'Closed?')).status).toBe(403);
    ok(await change(p.postId, { comments: true }));
    await settings({ commentsPerHour: 2 });
    ok(await say(chen, 'One'));
    ok(await say(chen, 'Two'));
    expect((await say(chen, 'Three')).status).toBe(429);
    await settings({ commentsPerHour: 20 });
  });
  it('under a health subject the name is agreed to first, once', async () => {
    const q = await make({ title: 'Care', everyone: false, communityIds: [id('Patient')] });
    const at = `/v1/${P}/${q.postId}/comments`;
    expect(ok(await as<CpComments>(asha, 'GET', at)).askName).toBe(true);
    const r = await as(asha, 'POST', at, { text: 'Thank you' });
    expect(r.status).toBe(400);
    expect(r.body.error!.details!.reason).toBe('name_shows');
    ok(await as(asha, 'POST', at, { text: 'Thank you', nameOk: true }));
    ok(await as(asha, 'POST', at, { text: 'Again' }));
    expect(ok(await as<CpComments>(asha, 'GET', at)).askName).toBe(false);
    await remove(q.postId);
  });
  it('is shared with connections only', async () => {
    const share = (s: Session, ...to: Session[]) =>
      as<{ sent: number }>(s, 'POST', `/v1/${P}/${p.postId}/share`, {
        to: to.map((x) => x.user.userId),
      });
    expect((await share(asha, chen)).status).toBe(403);
    expect((await share(asha, bela, chen)).status).toBe(403);
    expect(await news(bela)).toEqual([]);
    expect(ok(await share(asha, bela)).sent).toBe(1);
    expect(await news(bela)).toMatchObject([
      { kind: 'cpost_share', actorName: 'Demo asha', messageId: `cpshare:${p.postId}` },
    ]);
    await settings({ sharing: false });
    expect((await share(asha, bela)).status).toBe(403);
    await settings({ sharing: true });
  });
});

describe('telling members', () => {
  const tell = async (over: object) => {
    const p = await make({ alert: true, ...over });
    await svc().tellDue();
    return p;
  };
  const has = async (s: Session, p: CpAdminPost) =>
    (await news(s)).some((n) => n.kind === 'cpost_new' && n.messageId === `cpost:${p.postId}`);
  it('reaches everybody once, and a change tells nobody again', async () => {
    const p = await tell({ title: 'To all' });
    for (const s of [asha, bela, chen, app]) expect(await has(s, p)).toBe(true);
    const now = ok(await admin<CpAdminPost>('GET', `${P}/${p.postId}`));
    expect(now.telling).toBe(false);
    expect(now.told).toBe(
      ok(
        await admin<{ members: number }>('POST', `${P}/reach`, {
          everyone: true,
          communityIds: [],
        }),
      ).members,
    );
    ok(await as(asha, 'POST', '/v1/notifications/read', { all: true }));
    const edit = { title: 'To all!', text: 'x', everyone: true, alert: true, when: 'now' };
    ok(await admin('PUT', `${P}/${p.postId}`, edit));
    await svc().tellDue();
    expect(ok(await admin<CpAdminPost>('GET', `${P}/${p.postId}`)).told).toBe(now.told);
    // Deleted here is gone from the bell too.
    await remove(p.postId);
    expect(await has(asha, p)).toBe(false);
  });
  it('follows the groups MADP chose and what each member chose', async () => {
    const c = all.find((x) => x.name === 'Consumer')!;
    ok(
      await admin('PUT', `${P}/communities/${c.communityId}`, {
        name: c.name,
        icon: c.icon,
        color: c.color,
        groups: ['g1', 'g2'],
      }),
    );
    const follow = (s: Session, cid: string, on: boolean) =>
      as(s, 'PUT', `/v1/${P}/communities/${cid}/follow`, { on }).then(ok);
    await follow(bela, c.communityId, false);
    await follow(chen, c.communityId, true);
    const p = await tell({ title: 'Offer', everyone: false, communityIds: [c.communityId] });
    expect([await has(asha, p), await has(bela, p), await has(chen, p), await has(app, p)]).toEqual(
      [true, false, true, false],
    );
    // Health: only who follows it, and the line in the bell doesn't say which community.
    await follow(chen, id('Patient'), true);
    const q = await tell({ title: 'New study', everyone: false, communityIds: [id('Patient')] });
    expect([await has(asha, q), await has(chen, q)]).toEqual([false, true]);
    const n = (await news(chen)).find((x) => x.messageId === `cpost:${q.postId}`)!;
    expect(JSON.stringify(n)).not.toMatch(/Patient|New study/);
    await remove(p.postId, q.postId);
  });
  it('stays quiet when MADP or the panel says so', async () => {
    await settings({ alerts: false });
    const p = await tell({ title: 'Quiet' });
    expect(await has(asha, p)).toBe(false);
    await settings({ alerts: true });
    await admin('PATCH', 'settings', { sectionsOffFor: { g1: [P] } });
    const q = await tell({ title: 'Not for g1' });
    expect([await has(asha, q), await has(bela, q)]).toEqual([false, true]);
    await admin('PATCH', 'settings', { sectionsOffFor: {} });
    await remove(p.postId, q.postId);
  });
});

describe('switches', () => {
  it('close the section for members, in the panels and in the app', async () => {
    await settings({ enabled: false });
    for (const s of [asha, app]) {
      expect((await setup(s)).enabled).toBe(false);
      expect((await as(s, 'GET', `/v1/${P}`)).status).toBe(403);
    }
    await settings({ enabled: true });
    await admin('PATCH', 'settings', { sectionsOff: [P] });
    expect((await as(asha, 'GET', `/v1/${P}`)).status).toBe(403);
    expect((await as(app, 'GET', `/v1/${P}`)).status).toBe(200);
    await admin('PATCH', 'settings', { sectionsOff: [] });
    expect((await as(asha, 'GET', `/v1/${P}`)).status).toBe(200);
  });
  it('an account that is erased takes its reactions and comments with it', async () => {
    const p = await make({ title: 'Goodbye' });
    ok(await as(chen, 'PUT', `/v1/${P}/${p.postId}/reaction`, { reaction: 'clap' }));
    ok(await as(chen, 'POST', `/v1/${P}/${p.postId}/comments`, { text: 'Bye' }));
    await h.app.get(SocialAccounts).erase(chen.user.userId);
    const now = ok(await admin<CpAdminPost>('GET', `${P}/${p.postId}`));
    expect(now).toMatchObject({ comments: 0, reactions: { clap: 0 } });
    const net = await h.app.get(NetworkService).net();
    expect(await net.cp_members.countDocuments({ userId: chen.user.userId })).toBe(0);
  });
});
