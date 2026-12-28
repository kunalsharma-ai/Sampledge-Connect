import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addDays,
  todayIn,
  uuidv7,
  type HubChannelPage,
  type HubComment,
  type HubHistoryItem,
  type HubHome,
  type HubInsights,
  type HubLimitedPerson,
  type HubListPage,
  type HubPost,
  type HubReportItem,
  type HubSearchResult,
  type Notification,
  type Session,
} from '@sampledge/contracts';
import { HubInsightsService } from '../src/community-hub/hub-insights.service.js';
import { TenantDb, newId } from '../src/database/tenant-db.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Moderation, analytics and search of Teams & Channels (docs/community-hub.md). */
let h: Harness;
let owner: Session;
let ravi: Session; // runs the channel
let mia: Session; // member
let zoe: Session; // colleague, in nothing
let guest: Session;
let other: Session; // another workspace
let channelId: string;
let secretId: string;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const post = async (s: Session, body: Record<string, unknown>) => {
  const r = await call<HubPost>(s, 'POST', '/v1/hub/posts', {
    clientId: uuidv7(),
    channelId,
    ...body,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const say = (s: Session, postId: string, text: string) =>
  call<HubComment>(s, 'POST', `/v1/hub/posts/${postId}/comments`, { clientId: uuidv7(), text });
const see = async (s: Session, id: string) => (await call(s, 'GET', `/v1/hub/posts/${id}`)).status;
const queue = async (s: Session) =>
  (await call<HubListPage<HubReportItem>>(s, 'GET', '/v1/hub/reports')).body.items;
const history = async (s: Session) =>
  (await call<HubListPage<HubHistoryItem>>(s, 'GET', '/v1/hub/moderation/history')).body.items;
const limit = (s: Session, who: Session, body: Record<string, unknown>) =>
  call(s, 'PUT', `/v1/hub/moderation/people/${who.user.userId}`, { channelId, ...body });
const settings = async (patch: Record<string, unknown>) => {
  const now = (await call<HubHome>(owner, 'GET', '/v1/hub')).body.settings;
  const r = await call(owner, 'PUT', '/v1/hub/settings', { ...now, ...patch });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
};
const db = () => h.app.get(TenantDb).for(owner.tenant.tenantId);

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  zoe = await inviteAndLogin(h, owner, t.slug, 'Zoe Lang');
  guest = await inviteAndLogin(h, owner, t.slug, 'Gus Guest', 'guest');
  other = (await registerTenant(h)).session;
  const make = async (body: Record<string, unknown>) =>
    (
      await call<HubChannelPage>(ravi, 'POST', '/v1/hub/channels', {
        clientId: uuidv7(),
        memberIds: [mia.user.userId],
        ...body,
      })
    ).body.channelId;
  channelId = await make({
    type: 'community',
    visibility: 'open',
    name: 'Field desk',
    category: 'research',
    rules: { post: 'members', comment: 'everyone' },
  });
  secretId = await make({ type: 'private', visibility: 'invite', name: 'Zebra plans' });
});
afterAll(() => h.close());

describe('moderation', () => {
  it('hides, brings back and removes, only for who runs the channel', async () => {
    const p = await post(mia, { text: 'Look at this offer' });
    const act = (s: Session, action: string, reason = '') =>
      call<HubPost>(s, 'POST', `/v1/hub/moderation/posts/${p.postId}`, { action, reason });
    for (const s of [mia, zoe]) expect((await act(s, 'hide')).status).toBe(403);
    for (const s of [guest, other]) expect((await act(s, 'hide')).status).toBe(404);
    const hidden = await act(ravi, 'hide', 'Checking first');
    expect(hidden.body).toMatchObject({ status: 'removed', removed: { hidden: true } });
    expect(await see(zoe, p.postId)).toBe(404);
    expect(await see(mia, p.postId)).toBe(200);
    // What was hidden by hand waits in the queue, so somebody decides about it.
    const waits = async () =>
      (await call<HubListPage<HubReportItem>>(ravi, 'GET', '/v1/hub/reports')).body.items.find(
        (r) => r.targetId === p.postId,
      );
    expect(await waits()).toMatchObject({
      hidden: true,
      reports: [{ details: 'Checking first', byName: 'Ravi Kumar' }],
    });
    expect((await act(ravi, 'restore')).body.status).toBe('published');
    expect(await waits()).toBeUndefined();
    expect(await see(zoe, p.postId)).toBe(200);
    expect((await act(ravi, 'remove', 'An advert')).body.removed).toMatchObject({
      hidden: false,
      reason: 'An advert',
    });
    const mine = (await history(ravi)).filter((x) => x.postId === p.postId);
    expect(mine.map((x) => x.action)).toEqual(['remove', 'restore', 'hide']);
    expect(mine[0]).toMatchObject({ byName: 'Ravi Kumar', excerpt: 'Look at this offer' });
    expect((await call(mia, 'GET', '/v1/hub/moderation/history')).status).toBe(403);
  });

  it('hides a comment with its words kept, and brings it back', async () => {
    const p = await post(ravi, { text: 'Questions?' });
    const c = (await say(zoe, p.postId, 'A rude word')).body;
    const act = (s: Session, action: string) =>
      call<HubComment>(s, 'POST', `/v1/hub/moderation/comments/${c.commentId}`, { action });
    const list = async (s: Session) =>
      (await call<HubListPage<HubComment>>(s, 'GET', `/v1/hub/posts/${p.postId}/comments`)).body
        .items;
    expect((await act(zoe, 'hide')).status).toBe(403);
    expect((await act(ravi, 'hide')).body).toMatchObject({ hidden: true, text: 'A rude word' });
    expect(await list(mia)).toEqual([]);
    expect(await list(zoe)).toMatchObject([{ hidden: true, can: { edit: false } }]);
    // Hidden words don't come back through a search or an edit.
    const found = await call<HubSearchResult>(mia, 'GET', '/v1/hub/search?q=rude');
    expect(found.body.comments?.items).toEqual([]);
    expect(
      (await call(zoe, 'PATCH', `/v1/hub/comments/${c.commentId}`, { text: 'x' })).status,
    ).toBe(404);
    expect((await act(ravi, 'restore')).body).toMatchObject({ hidden: false, gone: false });
    expect(await list(mia)).toMatchObject([{ text: 'A rude word' }]);
  });

  it('keeps comments off when a moderator turned them off', async () => {
    const p = await post(mia, { text: 'Lively one' });
    const off = await call<HubPost>(ravi, 'POST', `/v1/hub/moderation/posts/${p.postId}`, {
      action: 'comments_off',
    });
    expect(off.body.commentsOn).toBe(false);
    expect((await say(zoe, p.postId, 'hello')).status).toBe(403);
    const again = await call(mia, 'PATCH', `/v1/hub/posts/${p.postId}`, { comments: true });
    expect(again.status).toBe(403);
    await call(ravi, 'POST', `/v1/hub/moderation/posts/${p.postId}`, { action: 'comments_on' });
    expect((await say(zoe, p.postId, 'hello')).status).toBe(201);
  });

  it('limits a person on the server: posts, then everything, chat included', async () => {
    const p = await post(ravi, { kind: 'poll', title: 'Tea?', poll: { options: ['Yes', 'No'] } });
    const me = (body: object) => call(mia, 'PUT', `/v1/hub/posts/${p.postId}/me`, body);
    const write = () =>
      call(mia, 'POST', '/v1/hub/posts', { clientId: uuidv7(), channelId, text: 'Hi' });
    const chat = () =>
      call(mia, 'POST', `/v1/conversations/${channelId}/messages`, {
        clientMessageId: uuidv7(),
        type: 'text',
        content: { text: 'Hello' },
      });
    const usual = (await chat()).status;
    expect(usual).toBeLessThan(300);
    expect((await limit(mia, zoe, { limit: 'all' })).status).toBe(403);
    expect((await limit(ravi, owner, { limit: 'all' })).status).toBe(403);
    expect((await limit(ravi, mia, { limit: 'posting', channelId: null })).status).toBe(403);
    expect((await limit(ravi, mia, { limit: 'posting', days: 7, reason: 'Adverts' })).status).toBe(
      204,
    );
    expect((await write()).status).toBe(403);
    expect((await say(mia, p.postId, 'Still here')).status).toBe(201);
    const page = (await call<HubChannelPage>(mia, 'GET', `/v1/hub/channels/${channelId}`)).body;
    expect(page.me.limited).toMatchObject({ limit: 'posting', reason: 'Adverts' });
    expect(page.can).toMatchObject({ post: false, comment: true });

    await limit(ravi, mia, { limit: 'all' });
    expect((await say(mia, p.postId, 'Me again')).status).toBe(403);
    expect((await me({ reaction: 'like' })).status).toBe(403);
    expect((await me({ vote: [0] })).status).toBe(403);
    expect((await chat()).status).toBe(403);
    expect(await see(mia, p.postId)).toBe(200);
    const listed = await call<{ items: HubLimitedPerson[] }>(
      ravi,
      'GET',
      '/v1/hub/moderation/people',
    );
    expect(listed.body.items).toMatchObject([{ limit: 'all', person: { name: 'Mia Chen' } }]);
    // It ends by itself.
    await db().hub_limits.updateOne(
      { userId: mia.user.userId },
      { $set: { until: new Date(Date.now() - 1000) } },
    );
    expect((await write()).status).toBe(201);
    await limit(ravi, mia, { limit: 'all' });
    expect((await limit(ravi, mia, { limit: null })).status).toBe(204);
    expect((await chat()).status).toBe(usual);
  });

  it('community rules block or queue, and enough reports hide something', async () => {
    await settings({
      rules: [
        { id: 'a', title: 'No selling', words: ['for sale'], action: 'block' },
        { id: 'b', title: 'Client names', words: ['Contoso'], action: 'flag' },
      ],
      autoHide: 2,
    });
    const refused = await call<{ error: { message: string } }>(mia, 'POST', '/v1/hub/posts', {
      clientId: uuidv7(),
      channelId,
      text: 'My bike is FOR  sale!',
    });
    expect(refused.status).toBe(400);
    expect(refused.body.error.message).toContain('No selling');
    const flagged = await post(mia, { text: 'Great call with contoso today' });
    expect(await see(zoe, flagged.postId)).toBe(200);
    const item = (await queue(ravi)).find((r) => r.targetId === flagged.postId);
    expect(item).toMatchObject({
      hidden: false,
      reports: [{ rule: 'Client names', byName: null }],
    });

    const p = await post(mia, { text: 'Hmm' });
    const report = (s: Session) =>
      call(s, 'POST', '/v1/hub/reports', { postId: p.postId, reason: 'spam', ruleId: 'a' });
    expect((await report(zoe)).status).toBe(204);
    expect(await see(owner, p.postId)).toBe(200);
    expect((await report(owner)).status).toBe(204);
    expect(await see(zoe, p.postId)).toBe(404);
    // Its author hears of it without a name.
    const bell = (
      await call<{ items: Notification[] }>(mia, 'GET', '/v1/notifications?limit=50')
    ).body.items.find((n) => n.kind === 'hub_removed' && n.hubPostId === p.postId);
    expect(JSON.stringify(bell)).not.toContain('Zoe');
    expect((await queue(ravi)).find((r) => r.targetId === p.postId)?.hidden).toBe(true);
    await call(ravi, 'POST', `/v1/hub/reports/${p.postId}`, { decision: 'keep' });
    expect(await see(zoe, p.postId)).toBe(200);
    expect((await queue(ravi)).some((r) => r.targetId === p.postId)).toBe(false);
    await settings({ rules: [], autoHide: 0 });
  });
});

describe('search', () => {
  const find = async (s: Session, q: string) => {
    const r = await call<HubSearchResult>(s, 'GET', `/v1/hub/search?${q}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body;
  };
  it('finds every kind, and nothing somebody can’t open', async () => {
    const open = await post(mia, {
      text: 'Quokka counting starts #quokkas',
      channelIds: [secretId],
    });
    const secret = await post(mia, { channelId: secretId, text: 'Secret quokka budget' });
    await say(mia, open.postId, 'Quokka number one');
    await say(mia, secret.postId, 'Quokka number two');
    const targeted = await post(ravi, {
      kind: 'notice',
      title: 'Quokka bonus',
      announcement: { target: { groupIds: [], userIds: [mia.user.userId] } },
    });
    const ids = (l?: { items: HubPost[] }) => l?.items.map((p) => p.postId).sort();
    const mias = await find(mia, 'q=quokka');
    expect(ids(mias.posts)).toEqual([open.postId, secret.postId].sort());
    expect(ids(mias.announcements)).toEqual([targeted.postId]);
    expect(mias.comments?.items).toHaveLength(2);
    expect(mias.topics?.items).toEqual([{ tag: 'quokkas', posts: 1 }]);
    const zoes = await find(zoe, 'q=quokka');
    expect(ids(zoes.posts)).toEqual([open.postId]);
    expect(zoes.announcements?.items).toEqual([]);
    expect(zoes.comments?.items).toHaveLength(1);
    // A channel named in a post shows only to people who can open it.
    expect(mias.posts!.items.find((p) => p.postId === open.postId)!.channels).toHaveLength(1);
    expect(zoes.posts!.items[0]!.channels).toEqual([]);
    expect((await find(zoe, 'q=zebra')).channels?.items).toEqual([]);
    expect((await find(mia, 'q=zebra')).channels?.items).toHaveLength(1);
    for (const s of [guest, other]) {
      const r = await find(s, 'q=quokka');
      expect([r.posts?.items, r.comments?.items, r.topics?.items]).toEqual([[], [], []]);
    }
    expect((await call(zoe, 'GET', `/v1/hub/search?q=a&channelId=${secretId}`)).status).toBe(404);
  });

  it('narrows by channel, category, author, date and kind', async () => {
    expect(
      (await find(mia, `q=quokka&channelId=${secretId}&type=posts`)).posts?.items,
    ).toHaveLength(1);
    expect((await find(mia, 'q=quokka&category=research&type=posts')).posts?.items).toHaveLength(1);
    expect((await find(mia, 'q=quokka&category=finance&type=posts')).posts?.items).toEqual([]);
    const by = await find(mia, `authorId=${ravi.user.userId}`);
    expect(by.posts!.items.every((p) => p.author.userId === ravi.user.userId)).toBe(true);
    expect(by.people).toBeUndefined();
    const later = encodeURIComponent(new Date(Date.now() + 60_000).toISOString());
    expect((await find(mia, `q=quokka&after=${later}`)).posts?.items).toEqual([]);
    expect((await find(mia, 'q=ravi')).people?.items).toMatchObject([{ name: 'Ravi Kumar' }]);
    expect((await call(mia, 'GET', '/v1/hub/search')).status).toBe(400);
    // Search words are words, not a pattern.
    expect((await find(mia, `q=${encodeURIComponent('.*')}`)).posts?.items).toEqual([]);
  });
});

describe('analytics', () => {
  const read = (s: Session, q = `channelId=${channelId}`) =>
    call<HubInsights>(s, 'GET', `/v1/hub/insights?tz=Asia/Kolkata&${q}`);
  const follow = (s: Session, on: boolean) =>
    call(s, 'PUT', `/v1/hub/channels/${channelId}/follow`, { follow: on });

  it('only for who runs a channel, and only about those channels', async () => {
    for (const s of [mia, zoe]) expect((await read(s)).status).toBe(403);
    for (const s of [guest, other]) expect((await read(s)).status).toBe(404);
    expect((await read(zoe, '')).status).toBe(403);
    expect((await call(zoe, 'GET', '/v1/hub/insights/file')).status).toBe(403);
    // The owner manages the hub, but isn't in the private channel.
    const all = (await read(owner, '')).body;
    expect(all.channels.map((c) => c.channel.name)).not.toContain('Zebra plans');
    expect((await read(owner, `channelId=${secretId}`)).status).toBe(404);
  });

  it('counts followers from when they were first recorded, each person once', async () => {
    const before = (await read(ravi)).body;
    expect(before.followersSince).not.toBeNull();
    expect(before.figures.followers).toEqual({ value: 2, previous: null });
    expect(before.figures.gained.previous).toBeNull();
    await follow(zoe, true);
    await follow(zoe, true);
    const up = (await read(ravi)).body;
    expect(up.figures.followers.value).toBe(3);
    expect(up.figures.gained.value).toBe(1);
    expect(up.figures.growth.value).toBe(50);
    expect(up.followersDaily.at(-1)).toBe(3);
    expect(up.followersDaily[0]).toBeNull();
    await follow(zoe, false);
    await h.app.get(HubInsightsService).syncFollowers(owner.tenant.tenantId);
    const down = (await read(ravi)).body;
    expect(down.figures.followers.value).toBe(2);
    // Came and went inside the period: neither gained nor lost.
    expect([down.figures.gained.value, down.figures.lost.value]).toEqual([0, 0]);
    expect([down.daily.gained.at(-1), down.daily.lost.at(-1)]).toEqual([1, 1]);
    // The history can be read back: a day on which she still followed.
    const yesterday = new Date(Date.now() - 86_400_000);
    await db().hub_follower_sets.updateMany(
      { channelId },
      { $set: { since: new Date(Date.now() - 3 * 86_400_000) } },
    );
    await db().hub_follow_log.updateMany({ channelId, on: true }, { $set: { at: yesterday } });
    const later = (await read(ravi, `channelId=${channelId}&period=yesterday`)).body;
    expect(later.figures.followers.value).toBe(3);
    const today = (await read(ravi, `channelId=${channelId}&period=today`)).body;
    expect(today.figures).toMatchObject({
      followers: { value: 2, previous: 3 },
      lost: { value: 1 },
      retention: { value: 66.7 },
    });
  });

  it('adds up what people really did, by day, channel and department', async () => {
    const team = newId();
    await db().member_groups.insertOne({
      _id: team,
      name: 'Field',
      memberIds: [mia.user.userId, zoe.user.userId],
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);
    const base = (await read(ravi)).body;
    const p = await post(ravi, { text: 'Numbers please' });
    await call(mia, 'POST', '/v1/hub/posts/seen', { postIds: [p.postId] });
    await call(mia, 'POST', '/v1/hub/posts/seen', { postIds: [p.postId] });
    await call(mia, 'PUT', `/v1/hub/posts/${p.postId}/me`, { reaction: 'like' });
    await say(mia, p.postId, 'Here they are');
    await call(zoe, 'POST', '/v1/hub/posts/seen', { postIds: [p.postId] });
    const now = (await read(ravi)).body;
    const more = (id: 'posts' | 'views' | 'reactions' | 'comments') =>
      now.figures[id].value! - base.figures[id].value!;
    expect([more('posts'), more('views'), more('reactions'), more('comments')]).toEqual([
      1, 2, 1, 1,
    ]);
    expect(now.daily.views.reduce((a, b) => a + b, 0)).toBe(now.figures.views.value);
    expect(now.range.to).toBe(todayIn('Asia/Kolkata'));
    expect(now.daily.views).toHaveLength(30);
    expect(now.range.compareTo).toBe(addDays(now.range.from, -1));
    expect(now.departments).toMatchObject([{ name: 'Field', people: 2, active: 2 }]);
    expect(now.topPosts.some((x) => x.postId === p.postId)).toBe(true);
    // Zoe took part without following.
    expect(now.figures.active.value).toBe(2);
    // A removed post leaves the numbers of posts.
    await call(ravi, 'POST', `/v1/hub/moderation/posts/${p.postId}`, { action: 'remove' });
    expect((await read(ravi)).body.figures.posts.value).toBe(base.figures.posts.value);
  });

  it('gives the same as Excel and PDF', async () => {
    for (const [format, magic] of [
      ['xlsx', 'PK'],
      ['pdf', '%PDF'],
    ] as const) {
      const r = await fetch(`${h.url}/v1/hub/insights/file?format=${format}&tz=UTC`, {
        headers: { authorization: `Bearer ${ravi.accessToken}` },
      });
      expect(r.status).toBe(200);
      expect(r.headers.get('content-disposition')).toContain(`.${format}`);
      const body = Buffer.from(await r.arrayBuffer());
      expect(body.subarray(0, magic.length).toString()).toBe(magic);
      expect(body.length).toBeGreaterThan(2000);
    }
  });
});
