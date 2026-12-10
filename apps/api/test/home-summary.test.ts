import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uuidv7, type HomeSummary, type Session } from '@sampledge/contracts';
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
const home = async (s: Session) => {
  const r = await api<HomeSummary>(h, 'GET', '/v1/network/home', { token: s.accessToken });
  expect(r.status).toBe(200);
  return r.body;
};

let work: Session;
let ana: Session;
let ben: Session;
let cara: Session;
let dev: Session; // never joined the network

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Home Labs');
  work = t.session;
  const b = await inviteAndLogin(h, t.session, t.slug, 'Ben Home');
  const c = await inviteAndLogin(h, t.session, t.slug, 'Cara Home');
  dev = await inviteAndLogin(h, t.session, t.slug, 'Dev Home');
  ana = await link(t.session);
  ben = await link(b);
  cara = await link(c);
}, 60_000);

afterAll(async () => {
  await h?.close();
});

describe('Home summary', () => {
  it('says an unlinked work account is not linked yet', async () => {
    const s = await home(dev);
    expect(s).toMatchObject({ linked: false, allowed: true, counts: null, profile: null });
  });

  it('counts followers, following, connections, requests and the week', async () => {
    await api(h, 'PUT', `/v1/network/follows/user/${ana.user.userId}`, { token: ben.accessToken });
    await api(h, 'PUT', `/v1/network/follows/user/${ana.user.userId}`, { token: cara.accessToken });
    await api(h, 'PUT', `/v1/network/follows/user/${ben.user.userId}`, { token: ana.accessToken });
    const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
      token: cara.accessToken,
      body: { ...act(), toUserId: ana.user.userId, circle: 'friends', message: 'Hi' },
    });
    expect(req.status).toBe(201);

    const s = await home(ana);
    expect(s.linked).toBe(true);
    expect(s.profile?.userId).toBe(ana.user.userId);
    expect(s.counts).toMatchObject({
      followers: 2,
      following: 1,
      connections: 0,
      pendingConnections: 1,
      pendingFollows: 0,
      newFollowers: 2,
    });
    expect(s.growth?.followersGained).toBe(2);
    expect(s.growth?.daily).toHaveLength(7);
    expect(s.growth?.daily.at(-1)).toBe(2);
    expect(s.updates?.newFollowers.count).toBe(2);
    expect(s.updates?.newFollowers.people.map((p) => p.displayName).sort()).toEqual([
      'Ben Home',
      'Cara Home',
    ]);
    expect(s.updates?.requests.people.map((p) => p.userId)).toEqual([cara.user.userId]);
    expect(s.updates?.newConnections.count).toBe(0);
  });

  it('shows statuses and new posts from people you follow', async () => {
    const st = await api(h, 'POST', '/v1/network/statuses', {
      token: ben.accessToken,
      body: { clientStatusId: uuidv7(), kind: 'text', text: 'Hello from Ben', audience: 'public' },
    });
    expect(st.status).toBe(201);
    const p = await api(h, 'POST', '/v1/network/posts', {
      token: ben.accessToken,
      body: { clientPostId: uuidv7(), format: 'text', text: 'Ben posted', audience: 'public' },
    });
    expect(p.status).toBe(201);
    await api(h, 'POST', '/v1/network/statuses', {
      token: ana.accessToken,
      body: { clientStatusId: uuidv7(), kind: 'text', text: 'Mine' },
    });
    const s = await home(ana);
    expect(s.updates?.statuses).toMatchObject({ count: 1, unseen: 1, mine: 1 });
    expect(s.updates?.statuses.people[0]?.userId).toBe(ben.user.userId);
    expect(s.updates?.posts.count).toBe(1);
    expect(s.updates?.posts.people[0]?.displayName).toBe('Ben Home');
    // Same in the linked work account.
    expect((await home(work)).updates?.statuses.count).toBe(1);
  });

  it('shows the same numbers in the linked work account', async () => {
    const a = await home(ana);
    const w = await home(work);
    expect(w.profile?.userId).toBe(ana.user.userId);
    expect(w.counts).toEqual(a.counts);
  });

  it('leaves blocked people out', async () => {
    await api(h, 'PUT', `/v1/network/blocks/${cara.user.userId}`, {
      token: ana.accessToken,
      body: act(),
    });
    const s = await home(ana);
    expect(s.counts?.pendingConnections).toBe(0);
    expect(s.updates?.requests.count).toBe(0);
    expect(s.updates?.newFollowers.people.map((p) => p.displayName)).toEqual(['Ben Home']);
  });
});
