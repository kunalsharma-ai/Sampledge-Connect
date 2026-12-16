import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Highlight,
  type MyRichProfile,
  type RichProfile,
  type Session,
  type SocialActivityPage,
  type SocialSphere,
  type UploadTicket,
} from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** SocialSphere: the social side of a profile, kept apart from CareerSpace (docs/identity.md). */
let h: Harness;
let ownerNet: Session;
let miaNet: Session; // connected to owner
let zoeNet: Session; // another org, not connected

const act = () => ({ clientActionId: uuidv7() });
async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status}`);
  return r.body;
}
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
async function upload(s: Session) {
  const t = await api<UploadTicket>(h, 'POST', '/v1/network/posts/uploads', {
    token: s.accessToken,
    body: { fileName: 'pic.png', mimeType: 'image/png', sizeBytes: PNG.length },
  });
  expect(t.status).toBe(201);
  await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'image/png' },
    body: PNG,
  });
  const done = await api(h, 'POST', `/v1/network/posts/uploads/${t.body.uploadId}/complete`, {
    token: s.accessToken,
  });
  expect(done.status).toBe(200);
  return t.body.uploadId;
}
const sphere = (s: Session, id: string) =>
  api<SocialSphere>(h, 'GET', `/v1/profiles/${id}/social`, { token: s.accessToken });
const activity = (s: Session, id: string, q = '') =>
  api<SocialActivityPage>(h, 'GET', `/v1/profiles/${id}/social/activity${q}`, {
    token: s.accessToken,
  });

beforeAll(async () => {
  h = await startHarness();
  const acme = await registerTenant(h, 'Sphere Co');
  const globex = await registerTenant(h, 'Other Co');
  const mia = await inviteAndLogin(h, acme.session, acme.slug, 'Mia Chen');
  ownerNet = await link(acme.session);
  miaNet = await link(mia);
  zoeNet = await link(globex.session);
  const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
    token: ownerNet.accessToken,
    body: { ...act(), toUserId: miaNet.user.userId, circle: 'friends' },
  });
  expect(req.status).toBe(201);
  await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: miaNet.accessToken,
    body: { ...act(), accept: true, circle: 'friends' },
  });
}, 60_000);
afterAll(async () => {
  await h?.close();
});

describe('SocialSphere', () => {
  it('starts with activity and stats private, and counts real friends', async () => {
    const me = await sphere(ownerNet, 'me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ linked: true, isSelf: true, hidden: [] });
    expect(me.body.privacy).toMatchObject({ activity: 'only_me', stats: 'only_me' });
    expect(me.body.friends.count).toBe(1);
    expect(me.body.friends.people[0]?.userId).toBe(miaNet.user.userId);

    const seen = await sphere(zoeNet, ownerNet.user.userId);
    expect(seen.body.privacy).toBeNull();
    expect(seen.body.hidden).toEqual(expect.arrayContaining(['activity', 'stats']));
    expect(seen.body.stats).toBeNull();
    expect((await activity(zoeNet, ownerNet.user.userId)).status).toBe(403);
  });

  it('saves interests and per-section audiences; only the owner may write', async () => {
    const r = await api<SocialSphere>(h, 'PATCH', '/v1/me/social', {
      token: ownerNet.accessToken,
      body: {
        interests: ['Hiking', 'Jazz'],
        hobbies: ['Chess'],
        privacy: { activity: 'connections', interests: 'connections' },
      },
    });
    expect(r.status).toBe(200);
    expect(r.body.interests).toEqual(['Hiking', 'Jazz']);
    expect(r.body.privacy?.activity).toBe('connections');

    const mia = await sphere(miaNet, ownerNet.user.userId);
    expect(mia.body.interests).toEqual(['Hiking', 'Jazz']);
    const zoe = await sphere(zoeNet, ownerNet.user.userId);
    expect(zoe.body.interests).toEqual([]);
    expect(zoe.body.hidden).toContain('interests');
    expect((await activity(miaNet, ownerNet.user.userId)).status).toBe(200);
    expect((await activity(zoeNet, ownerNet.user.userId)).status).toBe(403);
  });

  it('shows public posts to visitors and every post to the owner', async () => {
    for (const audience of ['public', 'only_me'] as const) {
      const p = await api(h, 'POST', '/v1/network/posts', {
        token: ownerNet.accessToken,
        body: { clientPostId: uuidv7(), format: 'text', text: `A ${audience} post`, audience },
      });
      expect(p.status).toBe(201);
    }
    const mine = await activity(ownerNet, 'me');
    expect(mine.body.items.filter((i) => i.kind === 'post')).toHaveLength(2);
    const mia = await activity(miaNet, ownerNet.user.userId);
    const posts = mia.body.items.filter((i) => i.kind === 'post');
    expect(posts).toHaveLength(1);
    expect(posts[0]?.detail).toContain('public');
    const onlyComments = await activity(ownerNet, 'me', '?kind=comment');
    expect(onlyComments.body.items).toEqual([]);
  });

  it('creates, orders, limits and deletes highlights', async () => {
    const file = await upload(ownerNet);
    const make = (title: string, audience: string) =>
      api<Highlight>(h, 'POST', '/v1/me/social/highlights', {
        token: ownerNet.accessToken,
        body: {
          title,
          kind: 'travel',
          emoji: '✈️',
          color: '#f43f5e',
          coverIndex: 0,
          items: [{ attachmentId: file, kind: 'image', caption: 'Goa' }],
          audience,
        },
      });
    const a = await make('Goa trip', 'everyone');
    expect(a.status).toBe(201);
    expect(a.body.items[0]?.url).toBeTruthy();
    const b = await make('Family', 'connections');
    expect(b.status).toBe(201);

    // Someone else's file is refused.
    const zoeFile = await upload(zoeNet);
    const bad = await api(h, 'POST', '/v1/me/social/highlights', {
      token: ownerNet.accessToken,
      body: {
        title: 'Not mine',
        kind: 'travel',
        emoji: '✈️',
        color: '#f43f5e',
        coverIndex: 0,
        items: [{ attachmentId: zoeFile, kind: 'image', caption: null }],
        audience: 'everyone',
      },
    });
    expect(bad.status).toBeGreaterThanOrEqual(400);

    const ordered = await api<SocialSphere>(h, 'PUT', '/v1/me/social/highlights/order', {
      token: ownerNet.accessToken,
      body: { ids: [b.body.id, a.body.id] },
    });
    expect(ordered.body.highlights.map((x) => x.id)).toEqual([b.body.id, a.body.id]);

    expect((await sphere(zoeNet, ownerNet.user.userId)).body.highlights.map((x) => x.id)).toEqual([
      a.body.id,
    ]);
    expect((await sphere(miaNet, ownerNet.user.userId)).body.highlights).toHaveLength(2);

    const ren = await api<Highlight>(h, 'PATCH', `/v1/me/social/highlights/${a.body.id}`, {
      token: ownerNet.accessToken,
      body: { title: 'Goa 2026' },
    });
    expect(ren.body.title).toBe('Goa 2026');
    const del = await api(h, 'DELETE', `/v1/me/social/highlights/${b.body.id}`, {
      token: ownerNet.accessToken,
    });
    expect(del.status).toBe(200);
    expect((await sphere(ownerNet, 'me')).body.highlights).toHaveLength(1);
  });

  it('keeps each social handle to its own side and audience', async () => {
    const r = await api<MyRichProfile>(h, 'PATCH', '/v1/me/profile/full', {
      token: ownerNet.accessToken,
      body: {
        socials: [
          { network: 'linkedin', value: 'aarav' },
          { network: 'instagram', value: 'aarav.travels', audience: 'everyone' },
          { network: 'snapchat', value: 'aarav.snap', audience: 'connections' },
          { network: 'x', value: 'aarav_dev', side: 'career' },
          { network: 'x', value: 'aarav_fun', side: 'social', audience: 'only_me' },
        ],
      },
    });
    expect(r.status).toBe(200);
    const values = async (s: Session) =>
      (
        await api<RichProfile>(h, 'GET', `/v1/profiles/${ownerNet.user.userId}`, {
          token: s.accessToken,
        })
      ).body.socials.map((x) => x.value);
    expect(await values(zoeNet)).toEqual(['aarav', 'aarav.travels', 'aarav_dev']);
    expect(await values(miaNet)).toEqual(['aarav', 'aarav.travels', 'aarav.snap', 'aarav_dev']);

    const dup = await api(h, 'PATCH', '/v1/me/profile/full', {
      token: ownerNet.accessToken,
      body: {
        socials: [
          { network: 'instagram', value: 'a', side: 'social' },
          { network: 'instagram', value: 'b', side: 'social' },
        ],
      },
    });
    expect(dup.status).toBe(400);
  });
  it('previews your SocialSphere as a visitor sees it', async () => {
    const pv = await api<SocialSphere>(h, 'GET', '/v1/profiles/me/social?preview=1', {
      token: ownerNet.accessToken,
    });
    expect(pv.body.isSelf).toBe(false);
    expect(pv.body.privacy).toBeNull();
    expect(pv.body.hidden).toEqual(expect.arrayContaining(['activity', 'interests', 'stats']));
    expect(pv.body.mutual.count).toBe(0);
    expect(pv.body.highlights.every((x) => x.audience === 'everyone')).toBe(true);
    expect((await activity(ownerNet, 'me', '?preview=1')).status).toBe(403);
  });
});
