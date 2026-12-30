import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type CommentPage,
  type ContentPage,
  type CreatePost,
  type FeedPage,
  type NotificationPage,
  type Post,
  type PostComment,
  type ProfilePostsPage,
  type Session,
  type UploadTicket,
  AVATAR_STARTERS,
  avatarStickerText,
} from '@sampledge/contracts';
import { PostsService } from '../src/posts/posts.service.js';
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

/** Posts and the Content Studio (docs/posts.md). */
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
    body: { ...act(), toUserId: b.user.userId, circle: 'business' },
  });
  expect(req.status).toBe(201);
  const ok = await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: b.accessToken,
    body: { ...act(), accept: true, circle: 'business' },
  });
  expect(ok.status).toBe(200);
}

const post = (s: Session, body: Omit<CreatePost, 'clientPostId'>) =>
  api<Post>(h, 'POST', '/v1/network/posts', {
    token: s.accessToken,
    body: { clientPostId: uuidv7(), ...body },
  });
const get = <T>(s: Session, path: string) =>
  api<T>(h, 'GET', `/v1/network/posts${path}`, { token: s.accessToken });
const inbox = async (s: Session) =>
  (await api<NotificationPage>(h, 'GET', '/v1/notifications', { token: s.accessToken })).body;

// A 1x1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function upload(s: Session, name = 'shot.png', type = 'image/png', bytes = PNG) {
  const t = await api<UploadTicket>(h, 'POST', '/v1/network/posts/uploads', {
    token: s.accessToken,
    body: { fileName: name, mimeType: type, sizeBytes: bytes.length },
  });
  expect(t.status).toBe(201);
  expect(t.body.uploadUrl).toBe(`/v1/network/posts/uploads/${t.body.uploadId}/content`);
  const put = await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': type },
    body: bytes,
  });
  expect(put.status).toBe(200);
  const done = await api(h, 'POST', `/v1/network/posts/uploads/${t.body.uploadId}/complete`, {
    token: s.accessToken,
  });
  expect(done.status).toBe(200);
  return t.body.uploadId;
}

let acme: Awaited<ReturnType<typeof registerTenant>>;
let mia: Session; // Acme member, work session
let ownerNet: Session;
let miaNet: Session;
let zoeNet: Session; // another org, not connected
let globex: Awaited<ReturnType<typeof registerTenant>>;

beforeAll(async () => {
  h = await startHarness();
  acme = await registerTenant(h, 'Acme Research');
  globex = await registerTenant(h, 'Globex Panels');
  mia = await inviteAndLogin(h, acme.session, acme.slug, 'Mia Chen');
  ownerNet = await link(acme.session);
  miaNet = await link(mia);
  zoeNet = await link(globex.session);
  await connectPair(ownerNet, miaNet);
}, 60_000);

afterAll(async () => {
  await h?.close();
});

describe('creating and seeing posts', () => {
  let first: Post;

  it('publishes a text post with hashtags and mentions; connections see it', async () => {
    const me = await api<{ handle: string }>(h, 'GET', '/v1/network/me', {
      token: miaNet.accessToken,
    });
    const r = await post(ownerNet, {
      format: 'text',
      text: `Wave 4 results are in! #MarketResearch #Insights thanks @${me.body.handle}`,
      audience: 'followers',
    });
    expect(r.status).toBe(201);
    first = r.body;
    expect(first).toMatchObject({
      status: 'published',
      format: 'text',
      hashtags: ['marketresearch', 'insights'],
      mine: true,
      can: { comment: true, react: true, repost: true, share: true },
    });
    expect(first.mentions.map((m) => m.userId)).toEqual([miaNet.user.userId]);

    const feed = await get<FeedPage>(miaNet, '/feed');
    expect(feed.body.items.map((i) => i.post.postId)).toContain(first.postId);
    // Mia was mentioned, so she gets a mention (not also a "new post").
    const n = (await inbox(miaNet)).items.filter((x) => x.postId === first.postId);
    expect(n.map((x) => x.kind)).toEqual(['post_mention']);

    // Someone not connected and not following can't see a followers post.
    expect((await get(zoeNet, `/${first.postId}`)).status).toBe(404);
    expect((await get<FeedPage>(zoeNet, '/feed')).body.items).toHaveLength(0);
  });

  it('works the same from a work session (the linked network profile)', async () => {
    const feed = await get<FeedPage>(mia, '/feed');
    expect(feed.status).toBe(200);
    expect(feed.body.items.map((i) => i.post.postId)).toContain(first.postId);
    // The mention also reaches the work account's bell.
    const work = await inbox(mia);
    expect(work.items.some((x) => x.kind === 'post_mention' && x.postId === first.postId)).toBe(
      true,
    );
  });

  it('notifies reactions and comments, live, and counts them', async () => {
    const sock = await import('./harness.js').then((m) => m.connect(h, ownerNet.accessToken));
    const live = nextEvent(sock, 'network:changed', (e) => e.scope === 'posts');
    const r = await api<Post>(h, 'PUT', `/v1/network/posts/${first.postId}/reaction`, {
      token: miaNet.accessToken,
      body: { reaction: 'celebrate' },
    });
    expect(r.status).toBe(200);
    expect(r.body.counts.reactions).toBe(1);
    expect(r.body.myReaction).toBe('celebrate');
    await live;
    sock.disconnect();

    const c = await api<PostComment>(h, 'POST', `/v1/network/posts/${first.postId}/comments`, {
      token: miaNet.accessToken,
      body: { clientCommentId: uuidv7(), text: 'Great numbers!' },
    });
    expect(c.status).toBe(201);
    const reply = await api<PostComment>(h, 'POST', `/v1/network/posts/${first.postId}/comments`, {
      token: ownerNet.accessToken,
      body: { clientCommentId: uuidv7(), text: 'Thank you', parentId: c.body.commentId },
    });
    expect(reply.body.parentId).toBe(c.body.commentId);

    const kinds = (await inbox(ownerNet)).items
      .filter((x) => x.postId === first.postId)
      .map((x) => x.kind);
    expect(kinds).toEqual(expect.arrayContaining(['post_reaction', 'post_comment']));
    expect((await inbox(miaNet)).items.some((x) => x.kind === 'comment_reply')).toBe(true);

    const page = await get<CommentPage>(ownerNet, `/${first.postId}/comments`);
    expect(page.body.items[0]).toMatchObject({ text: 'Great numbers!', replyCount: 1 });

    // Pin it, then it comes first and apart.
    await api(h, 'PUT', `/v1/network/posts/${first.postId}/pinned-comment`, {
      token: ownerNet.accessToken,
      body: { commentId: c.body.commentId },
    });
    const pinned = await get<CommentPage>(miaNet, `/${first.postId}/comments`);
    expect(pinned.body.pinned?.commentId).toBe(c.body.commentId);
    expect(pinned.body.items.find((x) => x.commentId === c.body.commentId)).toBeUndefined();

    // Undo the reaction: the count and the notification go.
    await api(h, 'DELETE', `/v1/network/posts/${first.postId}/reaction`, {
      token: miaNet.accessToken,
    });
    const after = await get<Post>(ownerNet, `/${first.postId}`);
    expect(after.body.counts.reactions).toBe(0);
    expect((await inbox(ownerNet)).items.some((x) => x.kind === 'post_reaction')).toBe(false);
  });

  it('reposts and quotes notify the author and show in the reposter’s followers’ feed', async () => {
    const rp = await api<Post>(h, 'PUT', `/v1/network/posts/${first.postId}/repost`, {
      token: miaNet.accessToken,
    });
    expect(rp.status).toBe(200);
    expect(rp.body.repostedByMe).toBe(true);
    const q = await post(miaNet, { format: 'text', text: 'Must read', quoteOf: first.postId });
    expect(q.status).toBe(201);
    expect(q.body.quote?.postId).toBe(first.postId);
    const kinds = (await inbox(ownerNet)).items.map((x) => x.kind);
    expect(kinds).toEqual(expect.arrayContaining(['post_repost', 'post_quote']));
    const orig = await get<Post>(ownerNet, `/${first.postId}`);
    expect(orig.body.counts).toMatchObject({ reposts: 1, quotes: 1 });
  });
});

describe('per-post controls are enforced by the API', () => {
  it('comments off, reactions off, reposts off, hidden counts, sharing and downloads off', async () => {
    const img = await upload(ownerNet);
    const r = await post(ownerNet, {
      format: 'photo',
      text: 'Behind the scenes',
      media: [{ attachmentId: img, alt: 'Our team', caption: 'Day one' }],
      audience: 'public',
      controls: {
        comments: 'off',
        reactions: 'off',
        reposts: false,
        sharing: false,
        downloads: false,
        hideCounts: true,
      },
    });
    expect(r.status).toBe(201);
    expect(r.body.media[0]).toMatchObject({ alt: 'Our team', caption: 'Day one' });
    const id = r.body.postId;
    const seen = await get<Post>(zoeNet, `/${id}`);
    expect(seen.status).toBe(200); // public
    expect(seen.body.can).toEqual({
      comment: false,
      react: false,
      repost: false,
      share: false,
      download: false,
      embed: false,
    });
    expect(seen.body.counts.reactions).toBeNull();

    const tries = await Promise.all([
      api(h, 'POST', `/v1/network/posts/${id}/comments`, {
        token: zoeNet.accessToken,
        body: { clientCommentId: uuidv7(), text: 'hi' },
      }),
      api(h, 'PUT', `/v1/network/posts/${id}/reaction`, {
        token: zoeNet.accessToken,
        body: { reaction: 'like' },
      }),
      api(h, 'PUT', `/v1/network/posts/${id}/repost`, { token: zoeNet.accessToken }),
      api(h, 'POST', `/v1/network/posts/${id}/share`, { token: zoeNet.accessToken, body: {} }),
      api(h, 'GET', `/v1/network/posts/${id}/media/${img}/download`, {
        token: zoeNet.accessToken,
      }),
      post(zoeNet, { format: 'text', text: 'quoting', quoteOf: id }),
    ]);
    expect(tries.map((t) => t.status)).toEqual([403, 403, 403, 403, 403, 403]);
    // The author can still download their own files.
    expect(
      (
        await api(h, 'GET', `/v1/network/posts/${id}/media/${img}/download`, {
          token: ownerNet.accessToken,
        })
      ).status,
    ).toBe(200);
  });

  it('comments limited to connections', async () => {
    const r = await post(ownerNet, {
      format: 'text',
      text: 'Connections only can comment',
      audience: 'public',
      controls: { comments: 'connections' },
    });
    const id = r.body.postId;
    const zoe = await api(h, 'POST', `/v1/network/posts/${id}/comments`, {
      token: zoeNet.accessToken,
      body: { clientCommentId: uuidv7(), text: 'hi' },
    });
    expect(zoe.status).toBe(403);
    const ok = await api(h, 'POST', `/v1/network/posts/${id}/comments`, {
      token: miaNet.accessToken,
      body: { clientCommentId: uuidv7(), text: 'hi' },
    });
    expect(ok.status).toBe(201);
  });

  it('only-me and selected audiences', async () => {
    const priv = await post(ownerNet, {
      format: 'text',
      text: 'note to self',
      audience: 'only_me',
    });
    expect((await get(miaNet, `/${priv.body.postId}`)).status).toBe(404);
    const sel = await post(ownerNet, {
      format: 'text',
      text: 'for Zoe',
      audience: 'selected',
      userIds: [zoeNet.user.userId],
    });
    expect((await get(zoeNet, `/${sel.body.postId}`)).status).toBe(200);
    expect((await get(miaNet, `/${sel.body.postId}`)).status).toBe(404);
  });

  it('validates formats and files', async () => {
    const bad = await Promise.all([
      post(ownerNet, { format: 'carousel', text: 'one slide', media: [] }),
      post(ownerNet, { format: 'poll', text: 'Q?', poll: { options: ['Yes'] } }),
      post(ownerNet, { format: 'article', text: 'body' }),
      post(ownerNet, { format: 'photo', media: [{ attachmentId: 'nope' }] }),
      post(ownerNet, { format: 'text', text: 'x'.repeat(3001) }),
    ]);
    expect(bad.map((b) => b.status)).toEqual([400, 400, 400, 400, 400]);
    // Someone else's upload can't be used.
    const theirs = await upload(miaNet);
    const stolen = await post(ownerNet, { format: 'photo', media: [{ attachmentId: theirs }] });
    expect(stolen.status).toBe(400);
  });
});

describe('drafts, scheduling and the content manager', () => {
  it('saves a draft, schedules it, publishes when due and tells the author', async () => {
    const d = await post(ownerNet, {
      format: 'article',
      title: 'Why panels matter',
      text: '## Intro\nPanels are **people**.',
      publish: { mode: 'draft' },
    });
    expect(d.status).toBe(201);
    expect(d.body.status).toBe('draft');
    expect((await get(miaNet, `/${d.body.postId}`)).status).toBe(404);

    const at = new Date(Date.now() + 5 * 60_000).toISOString();
    const s = await api<Post>(h, 'PATCH', `/v1/network/posts/${d.body.postId}`, {
      token: ownerNet.accessToken,
      body: { publish: { mode: 'schedule', at, timeZone: 'Asia/Kolkata' } },
    });
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    expect(s.body).toMatchObject({ status: 'scheduled', publishTimeZone: 'Asia/Kolkata' });

    const sweeper = h.app.get(PostsService);
    expect(await sweeper.publishDue(new Date())).toBe(0);
    expect(await sweeper.publishDue(new Date(Date.now() + 6 * 60_000))).toBe(1);
    const live = await get<Post>(miaNet, `/${d.body.postId}`);
    expect(live.status).toBe(200);
    expect(live.body.status).toBe('published');
    expect((await inbox(ownerNet)).items.some((x) => x.kind === 'post_published')).toBe(true);
  });

  it('rejects a time in the past and edits of a published post’s files', async () => {
    const past = await post(ownerNet, {
      format: 'text',
      text: 'late',
      publish: { mode: 'schedule', at: new Date(Date.now() - 60_000).toISOString() },
    });
    expect(past.status).toBe(400);
    const p = await post(ownerNet, { format: 'text', text: 'v1' });
    const e = await api(h, 'PATCH', `/v1/network/posts/${p.body.postId}`, {
      token: ownerNet.accessToken,
      body: { format: 'link', link: 'https://example.com' },
    });
    expect(e.status).toBe(400);
    const ok = await api<Post>(h, 'PATCH', `/v1/network/posts/${p.body.postId}`, {
      token: ownerNet.accessToken,
      body: { text: 'v2 #updated', controls: { reposts: false } },
    });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body).toMatchObject({ text: 'v2 #updated', hashtags: ['updated'] });
    expect(ok.body.editedAt).not.toBeNull();
    expect(ok.body.controls.reposts).toBe(false);
  });

  it('duplicates, archives and counts everything by tab', async () => {
    const p = await post(ownerNet, {
      format: 'poll',
      text: 'Which method?',
      poll: { options: ['CATI', 'CAWI', 'F2F'] },
    });
    const vote = await api<Post>(h, 'PUT', `/v1/network/posts/${p.body.postId}/vote`, {
      token: miaNet.accessToken,
      body: { options: [1] },
    });
    expect(vote.body.poll?.options.map((o) => o.votes)).toEqual([0, 1, 0]);
    expect(vote.body.poll?.myVotes).toEqual([1]);

    const dup = await api<Post>(h, 'POST', `/v1/network/posts/${p.body.postId}/duplicate`, {
      token: ownerNet.accessToken,
    });
    expect(dup.body).toMatchObject({ status: 'draft', format: 'poll' });
    expect(dup.body.poll?.totalVotes).toBe(0);

    await api(h, 'POST', '/v1/network/posts/bulk', {
      token: ownerNet.accessToken,
      body: { postIds: [p.body.postId], action: 'archive' },
    });
    expect((await get(miaNet, `/${p.body.postId}`)).status).toBe(404);

    const c = await get<ContentPage>(ownerNet, '/content?tab=archived');
    expect(c.body.items.map((i) => i.post.postId)).toEqual([p.body.postId]);
    expect(c.body.counts).toMatchObject({ archived: 1, drafts: 1, private: 1, photo: 1 });
    expect(c.body.counts.all).toBeGreaterThan(5);
    const photos = await get<ContentPage>(ownerNet, '/content?tab=photo');
    expect(photos.body.items.every((i) => i.post.format === 'photo')).toBe(true);
    const search = await get<ContentPage>(ownerNet, '/content?tab=all&q=panels');
    expect(search.body.items.map((i) => i.post.title)).toContain('Why panels matter');
  });

  it('shows a person’s grid with pinned posts first', async () => {
    const p = await post(ownerNet, { format: 'text', text: 'Pin me', audience: 'public' });
    await api(h, 'PATCH', `/v1/network/posts/${p.body.postId}`, {
      token: ownerNet.accessToken,
      body: { pinned: true },
    });
    const grid = await get<ProfilePostsPage>(zoeNet, `/by/${ownerNet.user.userId}`);
    expect(grid.body.items[0]!.postId).toBe(p.body.postId);
    expect(grid.body.items.some((x) => x.audience === 'followers')).toBe(false);
  });
});

describe('blocks hide posts both ways', () => {
  it('a blocked person sees nothing and can’t react', async () => {
    const p = await post(zoeNet, { format: 'text', text: 'Public hello', audience: 'public' });
    expect((await get(ownerNet, `/${p.body.postId}`)).status).toBe(200);
    const b = await api(h, 'PUT', `/v1/network/blocks/${ownerNet.user.userId}`, {
      token: zoeNet.accessToken,
    });
    expect([200, 201, 204]).toContain(b.status);
    expect((await get(ownerNet, `/${p.body.postId}`)).status).toBe(404);
    const react = await api(h, 'PUT', `/v1/network/posts/${p.body.postId}/reaction`, {
      token: ownerNet.accessToken,
      body: { reaction: 'like' },
    });
    expect(react.status).toBe(404);
    expect((await get(ownerNet, `/by/${zoeNet.user.userId}`)).status).toBe(404);
  });
});

describe('reports', () => {
  it('reports a post', async () => {
    const p = await post(miaNet, { format: 'text', text: 'spammy', audience: 'public' });
    const r = await api(h, 'POST', '/v1/network/reports', {
      token: ownerNet.accessToken,
      body: { ...act(), targetType: 'post', targetId: p.body.postId, reason: 'spam' },
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  });
});

describe('composer helpers', () => {
  it('returns the posting identity and people to pick, from a work session too', async () => {
    const me = await get<{ userId: string; handle: string }>(mia, '/me');
    expect(me.status).toBe(200);
    expect(me.body.userId).toBe(miaNet.user.userId);
    const people = await get<{ userId: string; connected: boolean }[]>(mia, '/people');
    expect(people.status).toBe(200);
    expect(people.body.find((p) => p.userId === ownerNet.user.userId)?.connected).toBe(true);
  });

  it('refuses a reel longer than 90 seconds', async () => {
    const t = await api<UploadTicket>(h, 'POST', '/v1/network/posts/uploads', {
      token: miaNet.accessToken,
      body: {
        fileName: 'long.mp4',
        mimeType: 'video/mp4',
        sizeBytes: PNG.length,
        durationMs: 120_000,
      },
    });
    expect(t.status).toBe(201);
    await fetch(h.url + t.body.uploadUrl, {
      method: 'PUT',
      headers: { authorization: `Bearer ${miaNet.accessToken}`, 'content-type': 'video/mp4' },
      body: PNG,
    });
    await api(h, 'POST', `/v1/network/posts/uploads/${t.body.uploadId}/complete`, {
      token: miaNet.accessToken,
    });
    const r = await post(miaNet, { format: 'reel', media: [{ attachmentId: t.body.uploadId }] });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).toContain('90 seconds');
    longVideo = t.body.uploadId;
  });
});

let longVideo = '';

describe('Content Studio part 2: media edits, stories, tabs, calendar', () => {
  it('keeps colour edits and a trim; a trimmed long video fits in a reel', async () => {
    const r = await post(miaNet, {
      format: 'reel',
      text: 'Trimmed #reel',
      media: [{ attachmentId: longVideo, trim: { startMs: 10_000, endMs: 70_000 } }],
    });
    expect(r.status).toBe(201);
    expect(r.body.media[0]!.trim).toEqual({ startMs: 10_000, endMs: 70_000 });
    const photo = await post(miaNet, {
      format: 'photo',
      media: [{ attachmentId: await upload(miaNet), look: { filter: 'vivid', brightness: 0.2 } }],
    });
    expect(photo.status).toBe(201);
    expect(photo.body.media[0]!.look).toMatchObject({ filter: 'vivid', brightness: 0.2 });
    // A photo can't be trimmed.
    const bad = await post(miaNet, {
      format: 'photo',
      media: [{ attachmentId: await upload(miaNet), trim: { startMs: 0, endMs: 2000 } }],
    });
    expect(bad.status).toBe(400);
  });

  it('shares a post to the story when it goes live, and removes it with the post', async () => {
    const r = await post(miaNet, {
      format: 'photo',
      text: 'Fieldwork day',
      audience: 'connections',
      story: true,
      media: [{ attachmentId: await upload(miaNet) }],
    });
    expect(r.status).toBe(201);
    expect(r.body.story).toBe(true);
    expect(r.body.storyStatusId).toBeTruthy();
    const feed = await api<{
      people: {
        person: { userId: string };
        statuses: { statusId: string; kind: string; audience: string }[];
      }[];
    }>(h, 'GET', '/v1/network/statuses', { token: ownerNet.accessToken });
    const hers = feed.body.people.find((p) => p.person.userId === miaNet.user.userId);
    const st = hers?.statuses.find((x) => x.statusId === r.body.storyStatusId);
    expect(st).toMatchObject({ kind: 'image', audience: 'connections' });
    // Not visible to someone outside the audience.
    const zoe = await api(h, 'GET', `/v1/network/statuses/${r.body.storyStatusId}`, {
      token: zoeNet.accessToken,
    });
    expect(zoe.status).toBe(404);
    const del = await api(h, 'DELETE', `/v1/network/posts/${r.body.postId}`, {
      token: miaNet.accessToken,
    });
    expect(del.status).toBeLessThan(300);
    const gone = await api(h, 'GET', `/v1/network/statuses/${r.body.storyStatusId}`, {
      token: miaNet.accessToken,
    });
    expect(gone.status).toBe(404);
  });

  it('a scheduled post goes to the story only when it publishes; only-me never does', async () => {
    const at = new Date(Date.now() + 5 * 60_000).toISOString();
    const r = await post(miaNet, {
      format: 'text',
      text: 'Coming up later',
      story: true,
      publish: { mode: 'schedule', at },
    });
    expect(r.status).toBe(201);
    expect(r.body.storyStatusId).toBeNull();
    await h.app.get(PostsService).publishDue(new Date(Date.now() + 6 * 60_000));
    const live = await get<Post>(miaNet, `/${r.body.postId}`);
    expect(live.body.status).toBe('published');
    expect(live.body.storyStatusId).toBeTruthy();
    const hidden = await post(miaNet, {
      format: 'text',
      text: 'x',
      story: true,
      audience: 'only_me',
    });
    expect(hidden.status).toBe(400);
  });

  it('filters a person’s posts and the feed by tab', async () => {
    const page = await get<ProfilePostsPage>(ownerNet, `/by/${miaNet.user.userId}?tab=videos`);
    expect(page.status).toBe(200);
    expect(page.body.items.length).toBeGreaterThan(0);
    expect(page.body.items.every((p) => p.format === 'video' || p.format === 'reel')).toBe(true);
    const feed = await get<FeedPage>(ownerNet, '/feed?tab=photos');
    expect(feed.body.items.every((i) => ['photo', 'carousel'].includes(i.post.format))).toBe(true);
  });

  it('reschedules from the calendar', async () => {
    const at = new Date(Date.now() + 3 * 86_400_000);
    const r = await post(miaNet, {
      format: 'text',
      text: 'Planned',
      publish: { mode: 'schedule', at: at.toISOString() },
    });
    const later = new Date(at.getTime() + 2 * 86_400_000);
    const moved = await api<Post>(h, 'PATCH', `/v1/network/posts/${r.body.postId}`, {
      token: miaNet.accessToken,
      body: { publish: { mode: 'schedule', at: later.toISOString(), timeZone: 'Asia/Kolkata' } },
    });
    expect(moved.status).toBe(200);
    const from = new Date(Date.now()).toISOString();
    const to = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const cal = await get<{ postId: string; at: string }[]>(
      miaNet,
      `/calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    );
    expect(cal.body.find((e) => e.postId === r.body.postId)?.at).toBe(later.toISOString());
  });
});

void connect;

describe('avatar sticker comments', () => {
  it('posts a sticker as a comment with its caption, and refuses editing it', async () => {
    const p = (
      await post(ownerNet, { format: 'text', text: 'Sticker time', audience: 'followers' })
    ).body;
    const look = AVATAR_STARTERS[2]!.spec;
    const c = await api<PostComment>(h, 'POST', `/v1/network/posts/${p.postId}/comments`, {
      token: miaNet.accessToken,
      body: {
        clientCommentId: uuidv7(),
        text: 'ignored',
        avatarSticker: { sticker: 'party', look },
      },
    });
    expect(c.status).toBe(201);
    expect(c.body.text).toBe(avatarStickerText('party'));
    expect(c.body.avatarSticker?.sticker).toBe('party');
    const page = await get<CommentPage>(ownerNet, `/${p.postId}/comments`);
    expect(page.body.items[0]!.avatarSticker?.look.hair).toBe(look.hair);
    const edit = await api(h, 'PATCH', `/v1/network/posts/comments/${c.body.commentId}`, {
      token: miaNet.accessToken,
      body: { text: 'changed' },
    });
    expect(edit.status).toBe(400);
    const junk = await api(h, 'POST', `/v1/network/posts/${p.postId}/comments`, {
      token: miaNet.accessToken,
      body: { clientCommentId: uuidv7(), text: 'x', avatarSticker: { sticker: 'nope', look } },
    });
    expect(junk.status).toBe(400);
  });
});
