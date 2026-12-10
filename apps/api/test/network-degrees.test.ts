import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type PersonWithRelationship,
  type RichProfile,
  type Session,
} from '@sampledge/contracts';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/** LinkedIn-style degrees, People you may know, and "following never allows chat". */
let h: Harness;
let a: Session;
let b: Session;
let c: Session;
let d: Session;
let e: Session;
const act = () => ({ clientActionId: uuidv7() });

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status}`);
  return r.body;
}
async function connectPair(x: Session, y: Session) {
  const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
    token: x.accessToken,
    body: { ...act(), toUserId: y.user.userId, circle: 'business', message: '' },
  });
  await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: y.accessToken,
    body: { ...act(), accept: true, circle: 'business' },
  });
}
const rel = async (viewer: Session, of: Session) =>
  (
    await api<{ relationship: PersonWithRelationship['relationship'] }>(
      h,
      'GET',
      `/v1/network/people/${of.user.userId}`,
      { token: viewer.accessToken },
    )
  ).body.relationship;

beforeAll(async () => {
  h = await startHarness();
  a = await link((await registerTenant(h, 'Alpha Co')).session);
  b = await link((await registerTenant(h, 'Beta Co')).session);
  c = await link((await registerTenant(h, 'Gamma Co')).session);
  d = await link((await registerTenant(h, 'Delta Co')).session);
  e = await link((await registerTenant(h, 'Echo Co')).session);
  // a - b - c - d, and e follows a without connecting.
  await connectPair(a, b);
  await connectPair(b, c);
  await connectPair(c, d);
}, 60_000);
afterAll(async () => {
  await h?.close();
});

describe('connection degrees', () => {
  it('labels 1st, 2nd (with mutual connections) and 3rd', async () => {
    expect(await rel(a, b)).toMatchObject({ connection: 'connected', degree: 1 });
    expect(await rel(a, c)).toMatchObject({ degree: 2, mutualConnections: 1 });
    expect(await rel(a, d)).toMatchObject({ degree: 3 });
    expect((await rel(a, e)).degree ?? null).toBeNull();
    const profile = await api<RichProfile>(h, 'GET', `/v1/profiles/${c.user.userId}`, {
      token: a.accessToken,
    });
    expect(profile.body).toMatchObject({ degree: 2, mutualConnections: 1 });
  });

  it('suggests 2nd-degree people you are not connected to', async () => {
    const s = await api<PersonWithRelationship[]>(h, 'GET', '/v1/network/suggestions', {
      token: a.accessToken,
    });
    expect(s.status).toBe(200);
    const ids = s.body.map((p) => p.person.userId);
    expect(ids).toContain(c.user.userId);
    expect(ids).not.toContain(b.user.userId);
    expect(ids).not.toContain(d.user.userId);
  });

  it('lets anyone follow, but only connections can chat', async () => {
    const f = await api(h, 'PUT', `/v1/network/follows/user/${a.user.userId}`, {
      token: e.accessToken,
      body: act(),
    });
    expect(f.status).toBeLessThan(300);
    expect(await rel(e, a)).toMatchObject({ following: true, connection: 'none' });
    const dm = await api(h, 'POST', '/v1/conversations', {
      token: e.accessToken,
      body: { kind: 'dm', memberIds: [a.user.userId] },
    });
    expect(dm.status).toBe(403);
    const ok = await api(h, 'POST', '/v1/conversations', {
      token: a.accessToken,
      body: { kind: 'dm', memberIds: [b.user.userId] },
    });
    expect(ok.status).toBeLessThan(300);
  });
});
