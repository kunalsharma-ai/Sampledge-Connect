import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import { uuidv7, type FeedPage, type MySpaceSummary, type Session } from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
const act = () => ({ clientActionId: uuidv7() });

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}
async function connectPair(a: Session, b: Session) {
  const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
    token: a.accessToken,
    body: { ...act(), toUserId: b.user.userId, circle: 'friends', message: 'Hi' },
  });
  expect(req.status).toBe(201);
  const ok = await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: b.accessToken,
    body: { ...act(), accept: true, circle: 'friends' },
  });
  expect(ok.status).toBe(200);
}
const myspace = async (s: Session) => {
  const r = await api<MySpaceSummary>(h, 'GET', '/v1/network/myspace', { token: s.accessToken });
  expect(r.status).toBe(200);
  return r.body;
};
const feed = async (s: Session, path: string) => {
  const r = await api<FeedPage>(h, 'GET', `/v1/network/posts/${path}`, { token: s.accessToken });
  expect(r.status).toBe(200);
  return r.body.items.map((i) => i.post.text);
};
const post = async (s: Session, body: Record<string, unknown>) => {
  const r = await api<{ postId: string }>(h, 'POST', '/v1/network/posts', {
    token: s.accessToken,
    body: { clientPostId: uuidv7(), audience: 'public', ...body },
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};

let work: Session;
let ana: Session;
let ben: Session; // friend (connected)
let cara: Session; // ana follows her
let dev: Session; // never joined
let fay: Session; // colleague on the Network, quiet
let eve: Session; // other company, follows ana

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'MySpace Labs');
  work = t.session;
  const b = await inviteAndLogin(h, t.session, t.slug, 'Ben Space');
  const c = await inviteAndLogin(h, t.session, t.slug, 'Cara Space');
  dev = await inviteAndLogin(h, t.session, t.slug, 'Dev Space');
  const f = await inviteAndLogin(h, t.session, t.slug, 'Fay Space');
  const other = await registerTenant(h, 'Other Labs');
  ana = await link(t.session);
  fay = await link(f);
  eve = await link(other.session);
  ben = await link(b);
  cara = await link(c);
  await connectPair(ana, ben);
  await api(h, 'PUT', `/v1/network/follows/user/${cara.user.userId}`, { token: ana.accessToken });
  await api(h, 'PUT', `/v1/network/follows/user/${ana.user.userId}`, { token: eve.accessToken });
  await post(ben, { format: 'text', text: 'Friend talk #weekend' });
  await post(cara, { format: 'text', text: 'Creator update #weekend' });
  await post(ben, {
    format: 'event',
    title: 'Game night',
    text: 'Bring snacks',
    event: { startsAt: new Date(Date.now() + 3 * 86_400_000).toISOString(), where: 'Online' },
  });
  await api(h, 'POST', '/v1/network/statuses', {
    token: cara.accessToken,
    body: { clientStatusId: uuidv7(), kind: 'text', text: 'Hi', audience: 'public' },
  });
}, 90_000);

afterAll(async () => {
  await h?.close();
});

describe('MySpace feed tabs', () => {
  it('splits friends and people you follow', async () => {
    expect(await feed(ana, 'feed?who=friends')).toEqual(['Bring snacks', 'Friend talk #weekend']);
    expect(await feed(ana, 'feed?who=following')).toEqual(['Creator update #weekend']);
    expect((await feed(ana, 'feed')).length).toBe(3);
  });

  it('shows discussions and trending', async () => {
    expect(await feed(ana, 'feed?mix=discussions')).not.toContain('Bring snacks');
    const trending = await api<FeedPage>(h, 'GET', '/v1/network/posts/discover?sort=trending', {
      token: ana.accessToken,
    });
    expect(trending.body.items.length).toBe(3);
    expect(trending.body.nextBefore).toBeNull();
  });
});

describe('MySpace summary', () => {
  it('puts friends and followed people on the radar, closest ring first', async () => {
    const s = await myspace(ana);
    const ben1 = s.radar.blips.find((b) => b.person.userId === ben.user.userId);
    const cara1 = s.radar.blips.find((b) => b.person.userId === cara.user.userId);
    expect(ben1).toMatchObject({ ring: 1 });
    expect(cara1).toMatchObject({ ring: 2, what: 'status' });
  });

  it('shows everyone around you, active or quiet, with their relations', async () => {
    const s = await myspace(ana);
    const byId = new Map(s.radar.people.map((p) => [p.person.userId, p]));
    expect(byId.get(ben.user.userId)).toMatchObject({ ring: 1, active: { what: 'post' } });
    expect(byId.get(ben.user.userId)?.rels).toEqual(['friend', 'colleague']);
    expect(byId.get(cara.user.userId)?.rels).toEqual(['colleague', 'following']);
    expect(byId.get(fay.user.userId)).toMatchObject({ ring: 2, rels: ['colleague'], active: null });
    expect(byId.get(eve.user.userId)).toMatchObject({
      ring: 3,
      rels: ['follower'],
      active: { what: 'follow' },
    });
    expect(byId.has(ana.user.userId)).toBe(false);
    // Active people come first; quiet Fay is last.
    expect(s.radar.people.at(-1)?.person.userId).toBe(fay.user.userId);
    expect(s.radar.totals).toMatchObject({
      all: 4,
      active: 3,
      friend: 1,
      colleague: 3,
      following: 1,
      follower: 1,
    });
  });

  it('counts nobody whose account is closed or suspended', async () => {
    const c = await MongoClient.connect(h.mongoUrl);
    const profiles = c.db(h.dbName).collection('network_profiles');
    const set = (at: Date | null) =>
      profiles.updateOne({ userId: eve.user.userId }, { $set: { suspendedAt: at } });
    try {
      await set(new Date());
      const s = await myspace(ana);
      expect(s.radar.people.some((p) => p.person.userId === eve.user.userId)).toBe(false);
      expect(s.radar.totals).toMatchObject({ all: 3, active: 2, follower: 0 });
      await set(null);
      expect((await myspace(ana)).radar.totals.all).toBe(4);
    } finally {
      await set(null);
      await c.close();
    }
  });

  it('lists upcoming events and trending tags', async () => {
    const s = await myspace(ana);
    expect(s.events.map((e) => e.title)).toEqual(['Game night']);
    expect(s.events[0]?.host.userId).toBe(ben.user.userId);
    expect(s.trending[0]).toEqual({ tag: 'weekend', posts: 2 });
  });

  it('brings back posts and friendships from this day', async () => {
    const c = await MongoClient.connect(h.mongoUrl);
    try {
      const db = c.db(h.dbName);
      const yearAgo = new Date();
      yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
      await post(ana, { format: 'text', text: 'Old memory' });
      await db
        .collection('posts')
        .updateOne({ text: 'Old memory' }, { $set: { publishAt: yearAgo } });
      await db
        .collection('network_connections')
        .updateMany({ userId: ana.user.userId }, { $set: { connectedAt: yearAgo } });
    } finally {
      await c.close();
    }
    const s = await myspace(ana);
    expect(s.memories.map((m) => [m.kind, m.when])).toEqual(
      expect.arrayContaining([
        ['post', '1 year ago today'],
        ['connection', '1 year ago today'],
      ]),
    );
    expect(s.memories.find((m) => m.kind === 'connection')?.person?.userId).toBe(ben.user.userId);
  });

  it('works from the linked work account and refuses an unlinked one', async () => {
    expect((await myspace(work)).events).toHaveLength(1);
    const r = await api(h, 'GET', '/v1/network/myspace', { token: dev.accessToken });
    expect(r.status).toBe(403);
  });

  it('leaves blocked people out', async () => {
    await api(h, 'PUT', `/v1/network/blocks/${cara.user.userId}`, {
      token: ana.accessToken,
      body: act(),
    });
    const s = await myspace(ana);
    expect(s.radar.blips.some((b) => b.person.userId === cara.user.userId)).toBe(false);
    expect(s.radar.people.some((p) => p.person.userId === cara.user.userId)).toBe(false);
    expect(s.radar.totals.all).toBe(3);
  });
});
