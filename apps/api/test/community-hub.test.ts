import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Attachment,
  type CommunitySide,
  type HubBrand,
  type HubChannelPage,
  type HubChannelPerson,
  type HubComment,
  type HubHome,
  type HubListPage,
  type HubPost,
  type HubReportItem,
  type HubSettings,
  type HubUrgent,
  type Notification,
  type Session,
  type UploadTicket,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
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
let owner: Session; // runs the workspace
let ravi: Session; // makes channels
let mia: Session;
let guest: Session;
let other: Session; // another workspace
let slug: string;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });

let n = 0;
const channel = async (s: Session, body: Record<string, unknown> = {}) => {
  const r = await call<HubChannelPage>(s, 'POST', '/v1/hub/channels', {
    clientId: uuidv7(),
    type: 'community',
    visibility: 'open',
    name: `Channel ${++n}`,
    ...body,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const send = (s: Session, channelId: string, body: Record<string, unknown> = {}) =>
  call<HubPost>(s, 'POST', '/v1/hub/posts', {
    clientId: uuidv7(),
    channelId,
    text: 'Hello everyone',
    ...body,
  });
const post = async (s: Session, channelId: string, body: Record<string, unknown> = {}) => {
  const r = await send(s, channelId, body);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const feed = async (s: Session, q = '') =>
  (await call<HubListPage<HubPost>>(s, 'GET', `/v1/hub/feed${q}`)).body;
const ids = (p: HubListPage<HubPost>) => p.items.map((x) => x.postId);
const read = async (s: Session, id: string) =>
  (await call<HubPost>(s, 'GET', `/v1/hub/posts/${id}`)).body;
const bell = async (s: Session, kind: string, about: Partial<Notification>) => {
  for (let i = 0; i < 40; i++) {
    const r = await call<{ items: Notification[] }>(s, 'GET', '/v1/notifications?limit=50');
    const found = r.body.items.filter(
      (x) => x.kind === kind && Object.entries(about).every(([k, v]) => x[k as never] === v),
    );
    if (found.length) return found;
    await new Promise((r) => setTimeout(r, 50));
  }
  return [];
};

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  slug = t.slug;
  ravi = await inviteAndLogin(h, owner, slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, slug, 'Mia Chen');
  guest = await inviteAndLogin(h, owner, slug, 'Gus Guest', 'guest');
  other = (await registerTenant(h, 'Other Company')).session;
});
afterAll(() => h.close());

describe('channels', () => {
  it('makes one channel for a request sent twice, with its page', async () => {
    const clientId = uuidv7();
    const body = { clientId, name: 'Book club', about: 'We read', tags: ['#Books', 'books'] };
    const a = await channel(ravi, body);
    const b = await channel(ravi, body);
    expect(b.channelId).toBe(a.channelId);
    expect(a).toMatchObject({
      name: 'Book club',
      about: 'We read',
      tags: ['books'],
      type: 'community',
      members: 1,
      followers: 1,
      me: { role: 'owner', following: true },
      can: { manage: true, post: true },
    });
    expect(a.owner?.name).toBe('Ravi Kumar');
  });

  it('keeps company channels to people who run the hub; everyone follows them', async () => {
    const refused = await call(ravi, 'POST', '/v1/hub/channels', {
      clientId: uuidv7(),
      type: 'company',
      visibility: 'open',
      name: 'Fake news',
    });
    expect(refused.status).toBe(403);
    const c = await channel(owner, { type: 'company', name: 'Company News' });
    const mine = (await call<HubHome>(mia, 'GET', '/v1/hub')).body.channels.find(
      (x) => x.channelId === c.channelId,
    )!;
    expect(mine.me).toMatchObject({ role: null, following: true });
    expect(mine.followers).toBe(3); // the guest isn't one
    expect(mine.can).toMatchObject({ post: false, comment: true, manage: false, join: true });
    expect((await send(mia, c.channelId)).status).toBe(403);
  });

  it('hides private channels and everything in them from people who are not in them', async () => {
    const c = await channel(ravi, { type: 'private', visibility: 'invite', name: 'Hiring' });
    const p = await post(ravi, c.channelId, { text: 'Secret #hiringplan' });
    const path = `/v1/hub/channels/${c.channelId}`;
    // Not even the person who runs the workspace, as in the chat.
    for (const s of [mia, owner, guest, other]) {
      expect((await call(s, 'GET', path)).status).toBe(404);
      expect((await call(s, 'GET', `${path}/people`)).status).toBe(404);
      expect((await call(s, 'PUT', `${path}/follow`, { follow: true })).status).toBe(404);
      expect((await call(s, 'PUT', `${path}/member`, { member: true })).status).toBe(404);
      expect((await call(s, 'PATCH', path, { about: 'x' })).status).toBe(404);
      expect((await call(s, 'GET', `/v1/hub/feed?channelId=${c.channelId}`)).status).toBe(404);
      const one = `/v1/hub/posts/${p.postId}`;
      expect((await call(s, 'GET', one)).status).toBe(404);
      expect((await call(s, 'GET', `${one}/comments`)).status).toBe(404);
      expect((await call(s, 'PUT', `${one}/me`, { reaction: 'like' })).status).toBe(404);
      expect((await call(s, 'PATCH', one, { text: 'x' })).status).toBe(404);
      expect((await call(s, 'DELETE', one)).status).toBe(404);
      const r = { postId: p.postId, reason: 'spam' };
      expect((await call(s, 'POST', '/v1/hub/reports', r)).status).toBe(404);
      expect(ids(await feed(s, '?view=latest'))).not.toContain(p.postId);
      const home = (await call<HubHome>(s, 'GET', '/v1/hub')).body;
      expect(home.channels.some((x) => x.channelId === c.channelId)).toBe(false);
      const side = (await call<CommunitySide>(s, 'GET', '/v1/hub/side')).body;
      expect(JSON.stringify(side)).not.toMatch(/Hiring|hiringplan/);
    }
    expect(ids(await feed(ravi, '?view=latest'))).toContain(p.postId);
  });

  it('follow, unfollow, join and leave count each person once', async () => {
    const c = await channel(ravi);
    const path = `/v1/hub/channels/${c.channelId}`;
    const put = (what: string, body: unknown) =>
      call<HubChannelPage>(mia, 'PUT', `${path}/${what}`, body);
    await put('follow', { follow: true });
    expect((await put('follow', { follow: true })).body).toMatchObject({
      followers: 2,
      members: 1,
      me: { role: null, following: true },
    });
    expect(await bell(ravi, 'hub_follow', { hubChannelId: c.channelId })).toHaveLength(1);
    await put('member', { member: true });
    const joined = (await call<HubChannelPage>(mia, 'GET', path)).body;
    expect(joined).toMatchObject({ followers: 2, members: 2, me: { role: 'member' } });
    await put('member', { member: false });
    expect((await put('follow', { follow: false })).body).toMatchObject({
      followers: 1,
      members: 1,
      me: { following: false },
    });
    const list = await call<HubListPage<HubChannelPerson>>(
      ravi,
      'GET',
      `${path}/people?list=followers`,
    );
    expect(list.body.items.map((p) => [p.name, p.role])).toEqual([['Ravi Kumar', 'owner']]);
  });

  it('only its admins change a channel, and the description is the chat’s own', async () => {
    const c = await channel(ravi);
    const path = `/v1/hub/channels/${c.channelId}`;
    expect((await call(mia, 'PATCH', path, { about: 'Mine' })).status).toBe(403);
    expect((await call(ravi, 'PATCH', path, { featured: true })).status).toBe(403);
    expect((await call(ravi, 'PATCH', path, { type: 'company' })).status).toBe(403);
    expect((await call(ravi, 'PATCH', path, { type: 'private' })).status).toBe(400);
    const r = await call<HubChannelPage>(ravi, 'PATCH', path, {
      about: 'All about it',
      category: 'learning',
      rules: { post: 'admins', comment: 'off' },
    });
    expect(r.body).toMatchObject({ about: 'All about it', category: 'learning' });
    const chat = await call<{ topic: string }>(ravi, 'GET', `/v1/conversations/${c.channelId}`);
    if (chat.status === 200) expect(chat.body.topic).toBe('All about it');
    // The workspace's admins look after open channels too.
    expect((await call(owner, 'PATCH', path, { featured: true })).status).toBe(200);
  });

  it('shows channels made in the chat, and lets settings stop new ones everywhere', async () => {
    const made = await call<{ conversationId: string }>(mia, 'POST', '/v1/conversations', {
      kind: 'channel_public',
      name: 'From the chat',
    });
    const page = await call<HubChannelPage>(
      ravi,
      'GET',
      `/v1/hub/channels/${made.body.conversationId}`,
    );
    expect(page.body).toMatchObject({ type: 'community', name: 'From the chat' });
    const set = (s: Session, body: unknown) =>
      call<HubSettings>(s, 'PUT', '/v1/hub/settings', body);
    expect((await set(ravi, { createChannels: 'admins' })).status).toBe(403);
    expect((await set(owner, { createChannels: 'admins' })).status).toBe(200);
    const direct = { kind: 'channel_public', name: 'Sneaky' };
    expect((await call(mia, 'POST', '/v1/conversations', direct)).status).toBe(403);
    expect((await call<HubHome>(mia, 'GET', '/v1/hub')).body.create.types).toEqual([]);
    await set(owner, {
      sections: [
        { id: 'discover', label: 'Explore' },
        { id: 'project', hidden: true },
      ],
    });
    const menu = (await call<HubHome>(mia, 'GET', '/v1/hub')).body.menu;
    expect(menu[0]).toMatchObject({ id: 'discover', label: 'Explore' });
    expect(menu.some((m) => m.id === 'project' || m.id === 'settings')).toBe(false);
    await set(owner, {});
  });

  it('keeps guests to the channels they were added to, and other workspaces out', async () => {
    const c = await channel(ravi);
    expect((await call(guest, 'GET', `/v1/hub/channels/${c.channelId}`)).status).toBe(404);
    expect((await call(other, 'GET', `/v1/hub/channels/${c.channelId}`)).status).toBe(404);
    await call(ravi, 'POST', `/v1/conversations/${c.channelId}/members`, {
      userIds: [guest.user.userId],
    });
    expect((await send(guest, c.channelId)).status).toBe(201);
    expect((await call<HubHome>(guest, 'GET', '/v1/hub')).body.channels).toHaveLength(1);
  });

  it('suggests a channel only when it is open', async () => {
    const c = await channel(ravi);
    const secret = await channel(ravi, { type: 'private', visibility: 'invite' });
    const to = { userIds: [mia.user.userId, guest.user.userId], note: 'You will like it' };
    const r = await call(ravi, 'POST', `/v1/hub/channels/${c.channelId}/recommend`, to);
    expect(r.body).toEqual({ sent: 1 });
    expect(await bell(mia, 'hub_recommend', { hubChannelId: c.channelId })).toHaveLength(1);
    const no = await call(ravi, 'POST', `/v1/hub/channels/${secret.channelId}/recommend`, to);
    expect(no.status).toBe(400);
  });
});

describe('posts', () => {
  let c: HubChannelPage;
  beforeAll(async () => {
    c = await channel(ravi, { name: 'Research', rules: { post: 'members', comment: 'everyone' } });
    await call(mia, 'PUT', `/v1/hub/channels/${c.channelId}/follow`, { follow: true });
  });

  it('goes out once, live, and tells followers', async () => {
    const sock = await connect(h, mia.accessToken);
    const live = nextEvent(sock, 'hub:changed', (e) => e.area === 'post');
    const clientId = uuidv7();
    const a = await post(ravi, c.channelId, { clientId, text: 'New survey is out #Survey' });
    const b = await post(ravi, c.channelId, { clientId, text: 'New survey is out #Survey' });
    expect(b.postId).toBe(a.postId);
    expect(await live).toMatchObject({ postId: a.postId, channelId: c.channelId, list: true });
    sock.close();
    expect(a.hashtags).toEqual(['survey']);
    expect(ids(await feed(mia, '?view=following'))).toContain(a.postId);
    expect(ids(await feed(owner, '?view=following'))).not.toContain(a.postId);
    expect(ids(await feed(owner, '?view=latest&tag=survey'))).toEqual([a.postId]);
    expect(await bell(mia, 'hub_post', { hubPostId: a.postId })).toHaveLength(1);
  });

  it('refuses what a person may not post', async () => {
    expect((await send(mia, c.channelId)).status).toBe(403); // follows, isn't a member
    expect((await send(ravi, c.channelId, { text: ' ' })).status).toBe(400);
    expect((await send(ravi, c.channelId, { kind: 'poll', text: 'Which?' })).status).toBe(400);
    await call(mia, 'PUT', `/v1/hub/channels/${c.channelId}/member`, { member: true });
    expect((await send(mia, c.channelId, { kind: 'notice' })).status).toBe(403);
    const mine = await call<UploadTicket>(ravi, 'POST', '/v1/hub/uploads', {
      fileName: 'a.png',
      mimeType: 'image/png',
      sizeBytes: 10,
    });
    expect(mine.status).toBe(201);
    // Somebody else's file, and one that never arrived.
    const media = [{ attachmentId: mine.body.uploadId }];
    expect((await send(mia, c.channelId, { media })).status).toBe(400);
    expect((await send(ravi, c.channelId, { media })).status).toBe(400);
  });

  it('counts one reaction, one save and one view per person', async () => {
    const p = await post(ravi, c.channelId);
    const me = (s: Session, body: unknown) =>
      call<HubPost>(s, 'PUT', `/v1/hub/posts/${p.postId}/me`, body);
    await Promise.all([1, 2, 3].map(() => me(mia, { reaction: 'like' })));
    const r = await me(mia, { reaction: 'celebrate', saved: true });
    expect(r.body.counts).toMatchObject({ reactions: 1, byReaction: { celebrate: 1 } });
    expect(ids(await feed(mia, '?view=saved'))).toEqual([p.postId]);
    expect(ids(await feed(ravi, '?view=saved'))).toEqual([]);
    expect(await bell(ravi, 'hub_reaction', { hubPostId: p.postId })).toHaveLength(1);
    for (const s of [ravi, mia, mia, owner, other])
      await call(s, 'POST', '/v1/hub/posts/seen', { postIds: [p.postId] });
    expect((await read(ravi, p.postId)).counts.views).toBe(2);
    expect((await me(mia, { reaction: null, saved: false })).body).toMatchObject({
      counts: { reactions: 0 },
      me: { reaction: null, saved: false },
    });
  });

  it('polls: one vote each, numbers after voting, closing by the author', async () => {
    const p = await post(ravi, c.channelId, {
      kind: 'poll',
      text: 'Lunch?',
      poll: { options: ['Pizza', 'Dosa'] },
    });
    const path = `/v1/hub/posts/${p.postId}`;
    expect((await read(mia, p.postId)).poll!.options[0]!.votes).toBeNull();
    const vote = (s: Session, v: number[]) => call<HubPost>(s, 'PUT', `${path}/me`, { vote: v });
    expect((await vote(mia, [0, 1])).status).toBe(400);
    expect((await vote(mia, [5])).status).toBe(400);
    await vote(mia, [0]);
    const r = await vote(mia, [1]);
    expect(r.body.poll).toMatchObject({
      voters: 1,
      mine: [1],
      options: [{ votes: 0 }, { votes: 1 }],
    });
    expect((await call(mia, 'PATCH', path, { closePoll: true })).status).toBe(403);
    expect((await call(ravi, 'PATCH', path, { closePoll: true })).status).toBe(200);
    expect((await vote(owner, [0])).status).toBe(409);
    expect((await read(owner, p.postId)).poll).toMatchObject({
      closed: true,
      options: [{ votes: 0 }, { votes: 1 }],
    });
  });

  it('drafts are private until published', async () => {
    const d = await post(ravi, c.channelId, { draft: true, text: '' });
    expect(d.status).toBe('draft');
    expect((await call(mia, 'GET', `/v1/hub/posts/${d.postId}`)).status).toBe(404);
    expect(ids(await feed(mia, '?view=latest'))).not.toContain(d.postId);
    expect(ids(await feed(ravi, '?view=drafts'))).toContain(d.postId);
    const path = `/v1/hub/posts/${d.postId}`;
    expect((await call(ravi, 'PATCH', path, { publish: true })).status).toBe(400);
    const out = await call<HubPost>(ravi, 'PATCH', path, { text: 'Ready', publish: true });
    expect(out.body).toMatchObject({ status: 'published', text: 'Ready' });
    expect(ids(await feed(mia, '?view=latest'))).toContain(d.postId);
    expect(ids(await feed(ravi, '?view=drafts'))).not.toContain(d.postId);
  });

  it('shares a post, but never one from a private channel', async () => {
    const p = await post(ravi, c.channelId, { text: 'Original' });
    const club = await channel(mia);
    const s = await post(mia, club.channelId, { text: '', repostOf: p.postId });
    expect(s.repost).toMatchObject({ postId: p.postId, text: 'Original' });
    expect((await read(ravi, p.postId)).counts.reposts).toBe(1);
    expect(await bell(ravi, 'hub_repost', { hubPostId: s.postId })).toHaveLength(1);
    const secret = await channel(ravi, { type: 'private', visibility: 'invite' });
    const hidden = await post(ravi, secret.channelId);
    expect((await send(ravi, c.channelId, { repostOf: hidden.postId })).status).toBe(403);
    expect((await send(mia, club.channelId, { repostOf: hidden.postId })).status).toBe(404);
    await call(ravi, 'DELETE', `/v1/hub/posts/${p.postId}`);
    expect(await read(mia, s.postId)).toMatchObject({ repost: null, repostGone: true });
  });

  it('edits, pins and pages through without gaps', async () => {
    const x = await channel(ravi);
    const all: string[] = [];
    for (let i = 0; i < 18; i++)
      all.unshift((await post(ravi, x.channelId, { text: `P${i}` })).postId);
    const pin = all.at(-1)!;
    const path = `/v1/hub/posts/${pin}`;
    expect((await call(mia, 'PATCH', path, { pinned: true })).status).toBe(403);
    expect((await call(mia, 'PATCH', path, { text: 'Hacked' })).status).toBe(403);
    const r = await call<HubPost>(ravi, 'PATCH', path, { pinned: true, text: 'Edited' });
    expect(r.body).toMatchObject({ pinned: true, text: 'Edited' });
    expect(r.body.editedAt).not.toBeNull();
    const q = `?view=latest&channelId=${x.channelId}`;
    const a = await feed(mia, q);
    const b = await feed(mia, `${q}&cursor=${a.next}`);
    expect([...ids(a), ...ids(b)]).toEqual([pin, ...all.slice(0, -1)]);
    expect(b.next).toBeNull();
    const [f1, f2] = [await feed(mia, '?view=popular'), await feed(mia, '?view=foryou')];
    expect(
      f1.items.every((p) => p.counts.reactions + p.counts.comments + p.counts.reposts > 0),
    ).toBe(true);
    expect(f2.items.length).toBeGreaterThan(0);
  });
});

describe('comments', () => {
  it('threads, likes, mentions and leaves a place when removed', async () => {
    const c = await channel(ravi);
    const p = await post(ravi, c.channelId);
    const path = `/v1/hub/posts/${p.postId}/comments`;
    const say = (s: Session, text: string, more = {}) =>
      call<HubComment>(s, 'POST', path, { clientId: uuidv7(), text, ...more });
    const a = (await say(mia, 'Great')).body;
    expect(await bell(ravi, 'hub_comment', { hubCommentId: a.commentId })).toHaveLength(1);
    const b = (await say(ravi, 'Thanks', { parentId: a.commentId })).body;
    expect(await bell(mia, 'hub_reply', { hubCommentId: b.commentId })).toHaveLength(1);
    const d = (
      await say(owner, 'Look', {
        parentId: b.commentId,
        mentionIds: [mia.user.userId, guest.user.userId],
      })
    ).body;
    expect(d.parentId).toBe(a.commentId);
    expect(d.mentions.map((m) => m.name)).toEqual(['Mia Chen']); // the guest can't read it
    expect(await bell(mia, 'hub_mention', { hubCommentId: d.commentId })).toHaveLength(1);
    const like = await call<HubComment>(ravi, 'PUT', `/v1/hub/comments/${a.commentId}/me`, {
      liked: true,
    });
    expect(like.body).toMatchObject({ likes: 1, replies: 2, me: { liked: true } });
    expect((await read(mia, p.postId)).counts.comments).toBe(3);
    const one = `/v1/hub/comments/${a.commentId}`;
    expect((await call(owner, 'PATCH', one, { text: 'x' })).status).toBe(403);
    expect((await call(mia, 'DELETE', one)).status).toBe(204);
    const top = (await call<HubListPage<HubComment>>(mia, 'GET', path)).body.items;
    expect(top).toMatchObject([{ gone: true, text: '', replies: 2 }]);
    await call(ravi, 'PATCH', `/v1/hub/posts/${p.postId}`, { comments: false });
    expect((await say(mia, 'Too late')).status).toBe(403);
  });
});

describe('richer comments', () => {
  const file = async (s: Session, name: string) => {
    const bytes = Buffer.from(`${name} words`);
    const t = await call<UploadTicket>(s, 'POST', '/v1/hub/uploads', {
      fileName: name,
      mimeType: 'text/plain',
      sizeBytes: bytes.length,
    });
    await fetch(h.url + t.body.uploadUrl, {
      method: 'PUT',
      headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'text/plain' },
      body: bytes,
    });
    return (await call<Attachment>(s, 'POST', `/v1/uploads/${t.body.uploadId}/complete`)).body
      .attachmentId;
  };
  const kept = (s: Session, attachmentId: string) =>
    h.app
      .get(TenantDb)
      .for(s.tenant.tenantId)
      .attachments.findOne({ _id: attachmentId })
      .then((a) => !!a && !a.deletedAt);

  it('carry files of their own, which go with the comment or the post', async () => {
    const c = await channel(ravi);
    const p = await post(ravi, c.channelId);
    const path = `/v1/hub/posts/${p.postId}/comments`;
    const say = (s: Session, body: object) =>
      call<HubComment>(s, 'POST', path, { clientId: uuidv7(), text: '', ...body });
    expect((await say(mia, {})).status).toBe(400);
    const [one, two] = [await file(mia, 'plan.txt'), await file(mia, 'notes.txt')];
    // Somebody else's upload is refused.
    expect((await say(ravi, { media: [{ attachmentId: one }] })).status).toBe(400);
    const a = await say(mia, { media: [{ attachmentId: one }] });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(a.body.media).toMatchObject([{ fileName: 'plan.txt', url: expect.any(String) }]);
    expect((await say(mia, { text: 'More', media: [{ attachmentId: two }] })).status).toBe(201);

    // Hidden and brought back, the file is still there; removed, it is gone.
    const mod = (action: string) =>
      call<HubComment>(ravi, 'POST', `/v1/hub/moderation/comments/${a.body.commentId}`, {
        action,
        reason: 'x',
      });
    expect((await mod('hide')).body.media).toHaveLength(1);
    expect(await kept(mia, one)).toBe(true);
    expect((await mod('restore')).body.media).toHaveLength(1);
    expect((await call(mia, 'DELETE', `/v1/hub/comments/${a.body.commentId}`)).status).toBe(204);
    expect(await kept(mia, one)).toBe(false);
    expect(await kept(mia, two)).toBe(true);
    await call(ravi, 'DELETE', `/v1/hub/posts/${p.postId}`);
    expect(await kept(mia, two)).toBe(false);
  });

  it('take one emoji reaction per person, and old apps’ likes still count', async () => {
    const c = await channel(ravi);
    const p = await post(ravi, c.channelId);
    const a = (
      await call<HubComment>(mia, 'POST', `/v1/hub/posts/${p.postId}/comments`, {
        clientId: uuidv7(),
        text: 'Nice',
      })
    ).body;
    const me = (s: Session, body: object) =>
      call<HubComment>(s, 'PUT', `/v1/hub/comments/${a.commentId}/me`, body);
    await me(ravi, { reaction: 'love' });
    await me(owner, { liked: true });
    const r = (await me(ravi, { reaction: 'laugh' })).body;
    expect(r).toMatchObject({ likes: 2, byReaction: { laugh: 1, like: 1 } });
    expect(r.me).toMatchObject({ liked: true, reaction: 'laugh' });
    expect((await me(ravi, { liked: false })).body).toMatchObject({
      likes: 1,
      byReaction: { like: 1 },
      me: { liked: false, reaction: null },
    });
  });
});

describe('urgent notices and who may do what', () => {
  const notice = (category: string, more = {}) => ({
    kind: 'notice',
    title: 'Office closed today',
    announcement: { category, mustAck: false, expiresAt: null, target: null, ...more },
  });
  const urgent = async (s: Session) =>
    (await call<HubUrgent>(s, 'GET', '/v1/hub/urgent')).body.items.map((p) => p.postId);

  it('stay with everyone they are for until read, also with the channel muted', async () => {
    const c = await channel(ravi);
    for (const s of [mia, owner])
      await call(s, 'PUT', `/v1/hub/channels/${c.channelId}/follow`, { follow: true });
    await call(mia, 'PUT', `/v1/hub/channels/${c.channelId}/follow`, { level: 'muted' });
    const calm = await post(ravi, c.channelId, notice('general'));
    const p = await post(ravi, c.channelId, notice('emergency'));
    const ack = await post(ravi, c.channelId, notice('emergency', { mustAck: true }));
    expect(await bell(mia, 'hub_notice', { hubPostId: p.postId })).toHaveLength(1);
    expect(await urgent(mia)).toEqual([ack.postId, p.postId]);
    expect(await urgent(ravi)).toEqual([]);
    expect(await urgent(guest)).toEqual([]);
    await call(mia, 'POST', '/v1/hub/posts/seen', {
      postIds: [p.postId, ack.postId, calm.postId],
    });
    expect(await urgent(mia)).toEqual([ack.postId]);
    await call(mia, 'PUT', `/v1/hub/posts/${ack.postId}/me`, { ack: true });
    expect(await urgent(mia)).toEqual([]);
  });

  it('can be kept to the people who manage the hub', async () => {
    const c = await channel(ravi);
    const settings = (await call<HubHome>(owner, 'GET', '/v1/hub')).body.settings;
    const set = (powers: object | undefined) =>
      call<HubSettings>(owner, 'PUT', '/v1/hub/settings', { ...settings, powers });
    await set({ announce: 'admins', urgent: 'managers', pin: 'managers', links: 'managers' });
    const mine = (await call<HubChannelPage>(ravi, 'GET', `/v1/hub/channels/${c.channelId}`)).body;
    expect(mine.can).toMatchObject({ manage: true, announce: true, urgent: false, pin: false });
    expect((await send(ravi, c.channelId, notice('emergency'))).status).toBe(403);
    const p = await post(ravi, c.channelId, notice('general'));
    expect(p.can.pin).toBe(false);
    const pin = (s: Session) =>
      call<HubPost>(s, 'PATCH', `/v1/hub/posts/${p.postId}`, { pinned: true });
    expect((await pin(ravi)).status).toBe(403);
    expect((await pin(owner)).body.pinned).toBe(true);
    // An app from before the powers saves the rest without losing them.
    expect((await set(undefined)).body.powers.urgent).toBe('managers');
    await set({ announce: 'managers' });
    expect((await send(ravi, c.channelId, notice('general'))).status).toBe(403);
    await set({});
    expect((await send(ravi, c.channelId, notice('emergency'))).status).toBe(201);
  });

  it('lets who runs a company channel edit the social links where that is allowed', async () => {
    const news = await channel(owner, { type: 'company' });
    await call(owner, 'POST', `/v1/conversations/${news.channelId}/members`, {
      userIds: [ravi.user.userId],
    });
    await h.app
      .get(TenantDb)
      .for(owner.tenant.tenantId)
      .conversation_members.updateOne(
        { conversationId: news.channelId, userId: ravi.user.userId },
        { $set: { role: 'moderator' } },
      );
    const settings = (await call<HubHome>(owner, 'GET', '/v1/hub')).body.settings;
    const handles = [{ platform: 'instagram', handle: 'acme' }];
    const save = (body: object) => call<HubBrand>(ravi, 'PUT', '/v1/hub/brand', body);
    expect((await save({ handles })).status).toBe(403);
    await call(owner, 'PUT', '/v1/hub/settings', { ...settings, powers: { links: 'admins' } });
    const r = await save({ handles });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      can: { edit: false, links: true },
      links: [{ handle: '@acme' }],
    });
    expect((await save({ handles, tagline: 'Mine now' })).status).toBe(403);
    expect((await call(mia, 'PUT', '/v1/hub/brand', { handles })).status).toBe(403);
  });
});

describe('levels and reports', () => {
  it('stays quiet for muted channels', async () => {
    const c = await channel(ravi);
    const path = `/v1/hub/channels/${c.channelId}/follow`;
    await call(mia, 'PUT', path, { follow: true, level: 'important' });
    const a = await post(ravi, c.channelId, { text: 'Small talk' });
    const b = await post(ravi, c.channelId, { kind: 'notice', text: 'Office closed' });
    expect(await bell(mia, 'hub_notice', { hubPostId: b.postId })).toHaveLength(1);
    await call(mia, 'PUT', path, { level: 'muted' });
    const m = await post(ravi, c.channelId, { mentionIds: [mia.user.userId, owner.user.userId] });
    expect(await bell(owner, 'hub_mention', { hubPostId: m.postId })).toHaveLength(1);
    const all = (await call<{ items: Notification[] }>(mia, 'GET', '/v1/notifications?limit=50'))
      .body.items;
    expect(all.some((x) => [a.postId, m.postId].includes(x.hubPostId ?? ''))).toBe(false);
  });

  it('sends reports to who runs the channel, who can keep or remove', async () => {
    const c = await channel(ravi);
    await call(mia, 'PUT', `/v1/hub/channels/${c.channelId}/member`, { member: true });
    const p = await post(mia, c.channelId, { text: 'Buy my things' });
    const report = { postId: p.postId, reason: 'spam' };
    expect((await call(mia, 'POST', '/v1/hub/reports', report)).status).toBe(400);
    expect((await call(owner, 'POST', '/v1/hub/reports', report)).status).toBe(204);
    expect((await call(owner, 'POST', '/v1/hub/reports', report)).status).toBe(204);
    const [note] = await bell(ravi, 'hub_report', { hubPostId: p.postId });
    expect(JSON.stringify(note)).not.toContain(owner.user.userId);
    expect((await call(guest, 'GET', '/v1/hub/reports')).status).toBe(403);
    const q = (await call<HubListPage<HubReportItem>>(ravi, 'GET', '/v1/hub/reports')).body.items;
    const item = q.find((x) => x.targetId === p.postId)!;
    expect(item.reports).toHaveLength(1);
    const path = `/v1/hub/reports/${p.postId}`;
    expect((await call(mia, 'POST', path, { decision: 'keep' })).status).toBe(403);
    const done = await call(ravi, 'POST', path, { decision: 'remove', reason: 'No adverts' });
    expect(done.status).toBe(204);
    expect((await call(owner, 'GET', `/v1/hub/feed?channelId=${c.channelId}`)).body).toMatchObject({
      items: [],
    });
    expect(await read(mia, p.postId)).toMatchObject({
      status: 'removed',
      removed: { reason: 'No adverts', byName: 'Ravi Kumar' },
    });
    expect(await bell(mia, 'hub_removed', { hubPostId: p.postId })).toHaveLength(1);
  });
});
