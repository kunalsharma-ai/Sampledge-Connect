import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTENT_POLICY,
  DEFAULT_NETWORK_POLICY,
  uuidv7,
  type ContentPolicy,
  type ContentPolicyView,
  type CreatePost,
  type Post,
  type PostingRules,
  type Session,
  type UploadTicket,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { PostsService } from '../src/posts/posts.service.js';
import {
  api,
  device,
  grantPlatformRole,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Content Studio admin controls (docs/posts.md → Admin controls). */
let h: Harness;
let acme: Awaited<ReturnType<typeof registerTenant>>;
let mia: Session; // Acme member
let miaNet: Session;
let ownerNet: Session;
let mod: Session; // platform moderator (content.manage)

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status}`);
  return r.body;
}

const post = (s: Session, body: Omit<CreatePost, 'clientPostId'>) =>
  api<Post>(h, 'POST', '/v1/network/posts', {
    token: s.accessToken,
    body: { clientPostId: uuidv7(), ...body },
  });
const rules = async (s: Session) =>
  (await api<PostingRules>(h, 'GET', '/v1/network/posts/policy', { token: s.accessToken })).body;
const setPolicy = (s: Session, p: ContentPolicy) =>
  api<ContentPolicyView>(h, 'PUT', '/v1/platform/content-policy', {
    token: s.accessToken,
    body: p,
  });
const ticket = (s: Session, fileName: string, mimeType: string, sizeBytes: number, ms?: number) =>
  api<UploadTicket>(h, 'POST', '/v1/network/posts/uploads', {
    token: s.accessToken,
    body: { fileName, mimeType, sizeBytes, ...(ms ? { durationMs: ms } : {}) },
  });

async function upload(s: Session, name: string, type: string, ms?: number) {
  const bytes = Buffer.from('0123456789');
  const t = await ticket(s, name, type, bytes.length, ms);
  expect(t.status).toBe(201);
  await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': type },
    body: bytes,
  });
  await api(h, 'POST', `/v1/network/posts/uploads/${t.body.uploadId}/complete`, {
    token: s.accessToken,
  });
  return t.body.uploadId;
}

const soon = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

beforeAll(async () => {
  h = await startHarness();
  acme = await registerTenant(h, 'Acme Research');
  mia = await inviteAndLogin(h, acme.session, acme.slug, 'Mia Chen');
  mod = await inviteAndLogin(h, acme.session, acme.slug, 'Mo Moderator');
  await grantPlatformRole(h, mod, 'moderator');
  ownerNet = await link(acme.session);
  miaNet = await link(mia);
}, 60_000);

afterAll(async () => {
  await h?.close();
});

describe('Content Studio admin controls', () => {
  it('starts with the defaults; only content admins may read or change them', async () => {
    const r = await rules(miaNet);
    expect(r.canPost).toBe(true);
    expect(r.policy).toEqual(DEFAULT_CONTENT_POLICY);
    const denied = await api(h, 'GET', '/v1/platform/content-policy', { token: mia.accessToken });
    expect(denied.status).toBe(403);
    expect((await setPolicy(mia, DEFAULT_CONTENT_POLICY)).status).toBe(403);
    const view = await api<ContentPolicyView>(h, 'GET', '/v1/platform/content-policy', {
      token: mod.accessToken,
    });
    expect(view.status).toBe(200);
    expect(view.body.updatedAt).toBeNull();
  });

  it('refuses a policy that would leave photos with no picture types', async () => {
    const r = await setPolicy(mod, {
      ...DEFAULT_CONTENT_POLICY,
      fileTypes: { ...DEFAULT_CONTENT_POLICY.fileTypes, image: [] },
    });
    expect(r.status).toBe(400);
  });

  it('enforces formats, text, file types and sizes, durations, scheduling and stories', async () => {
    const strict: ContentPolicy = {
      ...DEFAULT_CONTENT_POLICY,
      formats: DEFAULT_CONTENT_POLICY.formats.filter((f) => f !== 'poll'),
      limits: { ...DEFAULT_CONTENT_POLICY.limits, text: 200, hashtags: 2 },
      fileTypes: { ...DEFAULT_CONTENT_POLICY.fileTypes, image: ['jpeg'] },
      fileMb: { ...DEFAULT_CONTENT_POLICY.fileMb, image: 1 },
      durations: { ...DEFAULT_CONTENT_POLICY.durations, reel: 30, video: 60 },
      scheduling: { enabled: true, maxDaysAhead: 7, maxScheduled: 1 },
      storiesFromPosts: false,
    };
    const set = await setPolicy(mod, strict);
    expect(set.status).toBe(200);
    expect(set.body.policy).toEqual(strict);
    expect((await rules(miaNet)).policy).toEqual(strict);

    const poll = await post(miaNet, {
      format: 'poll',
      text: 'Which?',
      poll: { options: ['A', 'B'], durationHours: 24, multiple: false },
    });
    expect(poll.status).toBe(400);
    expect(JSON.stringify(poll.body)).toContain('turned off');

    const long = await post(miaNet, { format: 'text', text: 'x'.repeat(201) });
    expect(long.status).toBe(400);
    expect(JSON.stringify(long.body)).toContain('200 characters');
    const tags = await post(miaNet, { format: 'text', text: '#a #b #c' });
    expect(tags.status).toBe(400);

    const png = await ticket(miaNet, 'shot.png', 'image/png', 10);
    expect(png.status).toBe(400);
    expect(JSON.stringify(png.body)).toContain('JPEG');
    const big = await ticket(miaNet, 'big.jpg', 'image/jpeg', 2 * 1024 * 1024);
    expect(big.status).toBe(400);
    expect(JSON.stringify(big.body)).toContain('1 MB');

    const reel = await upload(miaNet, 'r.mp4', 'video/mp4', 45_000);
    const r1 = await post(miaNet, { format: 'reel', media: [{ attachmentId: reel }] });
    expect(r1.status).toBe(400);
    expect(JSON.stringify(r1.body)).toContain('30 seconds');
    const trimmed = await post(miaNet, {
      format: 'reel',
      media: [{ attachmentId: reel, trim: { startMs: 0, endMs: 29_000 } }],
    });
    expect(trimmed.status).toBe(201);
    const vid = await upload(miaNet, 'v.mp4', 'video/mp4', 90_000);
    const v1 = await post(miaNet, { format: 'video', media: [{ attachmentId: vid }] });
    expect(v1.status).toBe(400);
    expect(JSON.stringify(v1.body)).toContain('Videos are up to 1 min');

    const far = await post(miaNet, {
      format: 'text',
      text: 'Later',
      publish: { mode: 'schedule', at: soon(10), timeZone: 'UTC' },
    });
    expect(far.status).toBe(400);
    expect(JSON.stringify(far.body)).toContain('7 days');
    const ok = await post(miaNet, {
      format: 'text',
      text: 'Soon',
      publish: { mode: 'schedule', at: soon(2), timeZone: 'UTC' },
    });
    expect(ok.status).toBe(201);
    const second = await post(miaNet, {
      format: 'text',
      text: 'Also soon',
      publish: { mode: 'schedule', at: soon(3), timeZone: 'UTC' },
    });
    expect(second.status).toBe(400);
    expect(JSON.stringify(second.body)).toContain('up to 1 scheduled');

    const story = await post(miaNet, { format: 'text', text: 'Story?', story: true });
    expect(story.status).toBe(400);
    expect(JSON.stringify(story.body)).toContain('story');

    // Scheduling off: a draft can't be scheduled.
    await setPolicy(mod, { ...strict, scheduling: { ...strict.scheduling, enabled: false } });
    const draft = await post(miaNet, { format: 'text', text: 'Draft', publish: { mode: 'draft' } });
    expect(draft.status).toBe(201);
    const sched = await api(h, 'PATCH', `/v1/network/posts/${draft.body.postId}`, {
      token: miaNet.accessToken,
      body: { publish: { mode: 'schedule', at: soon(1), timeZone: 'UTC' } },
    });
    expect(sched.status).toBe(400);
    expect(JSON.stringify(sched.body)).toContain('Scheduling is turned off');
  });

  it('fails a scheduled post whose format was turned off before its time', async () => {
    await setPolicy(mod, DEFAULT_CONTENT_POLICY);
    const p = await post(ownerNet, {
      format: 'poll',
      text: 'Pick one',
      poll: { options: ['A', 'B'], durationHours: 24, multiple: false },
      publish: { mode: 'schedule', at: soon(1), timeZone: 'UTC' },
    });
    expect(p.status).toBe(201);
    await setPolicy(mod, {
      ...DEFAULT_CONTENT_POLICY,
      formats: DEFAULT_CONTENT_POLICY.formats.filter((f) => f !== 'poll'),
    });
    await h.app.get(PostsService).publishDue(new Date(Date.now() + 2 * 86_400_000));
    const after = await api<Post>(h, 'GET', `/v1/network/posts/${p.body.postId}`, {
      token: ownerNet.accessToken,
    });
    expect(after.body.status).toBe('failed');
    expect(after.body.failure).toContain('turned off');
    await setPolicy(mod, DEFAULT_CONTENT_POLICY);
  });

  it('an organization can turn posting off for its members (drafts still save)', async () => {
    const set = await api(h, 'PUT', '/v1/admin/network', {
      token: acme.session.accessToken,
      body: { ...DEFAULT_NETWORK_POLICY, allowPosts: false },
    });
    expect(set.status).toBe(200);
    const r = await rules(miaNet);
    expect(r.canPost).toBe(false);
    expect(r.reason).toContain('turned off posting');
    const now = await post(miaNet, { format: 'text', text: 'Hello' });
    expect(now.status).toBe(403);
    const draft = await post(miaNet, { format: 'text', text: 'Later', publish: { mode: 'draft' } });
    expect(draft.status).toBe(201);
    await api(h, 'PUT', '/v1/admin/network', {
      token: acme.session.accessToken,
      body: DEFAULT_NETWORK_POLICY,
    });
    expect((await rules(miaNet)).canPost).toBe(true);
  });

  it('removes old drafts and archived posts past the retention window', async () => {
    const draft = await post(miaNet, {
      format: 'text',
      text: 'Old draft',
      publish: { mode: 'draft' },
    });
    const fresh = await post(miaNet, {
      format: 'text',
      text: 'New draft',
      publish: { mode: 'draft' },
    });
    const live = await post(miaNet, { format: 'text', text: 'Archived' });
    await api(h, 'POST', '/v1/network/posts/bulk', {
      token: miaNet.accessToken,
      body: { postIds: [live.body.postId], action: 'archive' },
    });
    const net = h.app.get(TenantDb).for(await h.app.get(NetworkTenant).id());
    const old = new Date(Date.now() - 40 * 86_400_000);
    await net.posts.updateOne({ _id: draft.body.postId }, { $set: { updatedAt: old } });
    await net.posts.updateOne({ _id: live.body.postId }, { $set: { archivedAt: old } });

    const svc = h.app.get(PostsService);
    expect(await svc.applyRetention()).toBe(0); // keep forever by default
    await setPolicy(mod, { ...DEFAULT_CONTENT_POLICY, retention: { drafts: 30, archived: 30 } });
    expect(await svc.applyRetention()).toBe(2);
    const gone = await api(h, 'GET', `/v1/network/posts/${draft.body.postId}`, {
      token: miaNet.accessToken,
    });
    expect(gone.status).toBe(404);
    const kept = await api(h, 'GET', `/v1/network/posts/${fresh.body.postId}`, {
      token: miaNet.accessToken,
    });
    expect(kept.status).toBe(200);
    await setPolicy(mod, DEFAULT_CONTENT_POLICY);
  });
});
