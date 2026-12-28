import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type CommunitySide,
  type HubChannelPage,
  type HubHome,
  type HubListPage,
  type HubPost,
  type HubReaders,
  type Notification,
  type Session,
  type WorldEvent,
  type WorldPage,
} from '@sampledge/contracts';
import { HubPostsService } from '../src/community-hub/hub-posts.service.js';
import { TenantDb, newId } from '../src/database/tenant-db.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session; // runs the channel
let mia: Session; // in the Field team
let zoe: Session; // in no team
let guest: Session;
let channelId: string;
let fieldTeam: string;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const send = (s: Session, body: Record<string, unknown>) =>
  call<HubPost>(s, 'POST', '/v1/hub/posts', { clientId: uuidv7(), channelId, ...body });
const announce = async (announcement: Record<string, unknown> = {}, body = {}) => {
  const r = await send(ravi, { kind: 'notice', title: 'Please read', announcement, ...body });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const feed = async (s: Session, q: string) =>
  (await call<HubListPage<HubPost>>(s, 'GET', `/v1/hub/feed?${q}`)).body.items.map((p) => p.postId);
const status = async (s: Session, id: string) =>
  (await call(s, 'GET', `/v1/hub/posts/${id}`)).status;
const readers = async (s: Session, id: string, list = 'unread') =>
  (await call<HubReaders>(s, 'GET', `/v1/hub/posts/${id}/readers?list=${list}`)).body;
const bell = async (s: Session, kind: string, postId: string) => {
  for (let i = 0; i < 40; i++) {
    const r = await call<{ items: Notification[] }>(s, 'GET', '/v1/notifications?limit=50');
    const found = r.body.items.filter((x) => x.kind === kind && x.hubPostId === postId);
    if (found.length) return found;
    await new Promise((r) => setTimeout(r, 50));
  }
  return [];
};
const soon = (ms: number) => new Date(Date.now() + ms).toISOString();
const HOUR = 3_600_000;

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  zoe = await inviteAndLogin(h, owner, t.slug, 'Zoe Lang');
  guest = await inviteAndLogin(h, owner, t.slug, 'Gus Guest', 'guest');
  const c = await call<HubChannelPage>(ravi, 'POST', '/v1/hub/channels', {
    clientId: uuidv7(),
    type: 'community',
    visibility: 'open',
    name: 'News desk',
    memberIds: [mia.user.userId, zoe.user.userId],
  });
  channelId = c.body.channelId;
  fieldTeam = newId();
  await h.app
    .get(TenantDb)
    .for(owner.tenant.tenantId)
    .member_groups.insertOne({
      _id: fieldTeam,
      name: 'Field',
      memberIds: [mia.user.userId],
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);
});
afterAll(() => h.close());

describe('announcements', () => {
  it('only come from people who run the channel', async () => {
    expect((await send(mia, { kind: 'notice', title: 'Hi' })).status).toBe(403);
    const p = await announce({ category: 'policy' });
    expect(p.announcement).toMatchObject({ category: 'policy', mustAck: false, target: null });
    expect((await bell(mia, 'hub_notice', p.postId)).length).toBe(1);
    expect(await feed(mia, 'view=announcements&category=policy')).toEqual([p.postId]);
    expect(await feed(mia, 'view=announcements&category=hr')).toEqual([]);
  });

  it('for one team exist for nobody else, by any route', async () => {
    const p = await announce({ target: { groupIds: [fieldTeam], userIds: [] } });
    expect(p.announcement?.target?.names).toEqual(['Field']);
    expect(await status(mia, p.postId)).toBe(200);
    expect(await feed(mia, 'view=latest')).toContain(p.postId);
    for (const s of [zoe, guest]) {
      expect(await status(s, p.postId)).toBe(404);
      expect((await call(s, 'GET', `/v1/hub/posts/${p.postId}/comments`)).status).toBe(404);
      expect(
        (await call(s, 'PUT', `/v1/hub/posts/${p.postId}/me`, { reaction: 'like' })).status,
      ).toBe(404);
    }
    for (const view of ['latest', 'foryou', 'important', 'announcements'])
      expect(await feed(zoe, `view=${view}`)).not.toContain(p.postId);
    expect(await feed(zoe, `view=latest&channelId=${channelId}`)).not.toContain(p.postId);
    // A saved row or a view can't bring it back either.
    await call(zoe, 'POST', '/v1/hub/posts/seen', { postIds: [p.postId] });
    expect((await readers(ravi, p.postId)).counts).toEqual({ asked: 1, read: 0, confirmed: 0 });
    // The ids of who it is for stay with the people who run the channel.
    const seen = (await call<HubPost>(mia, 'GET', `/v1/hub/posts/${p.postId}`)).body;
    expect(seen.announcement?.target).toEqual({ names: ['Field'], people: 0 });
    expect(seen.can.repost).toBe(false);
    expect((await send(mia, { repostOf: p.postId })).status).toBe(403);
    expect((await bell(mia, 'hub_notice', p.postId)).length).toBe(1);
    const zoes = await call<{ items: Notification[] }>(zoe, 'GET', '/v1/notifications?limit=50');
    expect(zoes.body.items.some((n) => n.hubPostId === p.postId)).toBe(false);
    // The count on the channel doesn't give it away.
    const count = async (s: Session) =>
      (await call<HubHome>(s, 'GET', '/v1/hub')).body.channels.find(
        (c) => c.channelId === channelId,
      )!.posts;
    expect(await count(mia)).toBe((await count(zoe)) + 1);
  });

  it('asks to confirm, lists who has and hasn’t, and reminds the rest once an hour', async () => {
    await call(zoe, 'PUT', `/v1/hub/channels/${channelId}/follow`, { level: 'muted' });
    const p = await announce({ mustAck: true });
    // Muted, but it must be confirmed.
    expect((await bell(zoe, 'hub_notice', p.postId)).length).toBe(1);
    const waiting = async (s: Session) => (await call<HubHome>(s, 'GET', '/v1/hub')).body.waiting;
    expect(await waiting(mia)).toBe(1);
    expect(await waiting(ravi)).toBe(0);
    expect(await feed(mia, 'view=announcements&state=waiting')).toEqual([p.postId]);
    const done = await call<HubPost>(mia, 'PUT', `/v1/hub/posts/${p.postId}/me`, { ack: true });
    expect(done.body.announcement?.ack).toBe('done');
    await call(mia, 'PUT', `/v1/hub/posts/${p.postId}/me`, { ack: true });
    expect(await waiting(mia)).toBe(0);

    const r = await readers(ravi, p.postId, 'waiting');
    expect(r.counts).toEqual({ asked: 2, read: 1, confirmed: 1 });
    expect(r.items.map((x) => x.name)).toEqual(['Zoe Lang']);
    expect((await readers(ravi, p.postId, 'confirmed')).items[0]).toMatchObject({
      name: 'Mia Chen',
      at: expect.any(String) as string,
    });
    expect((await call(mia, 'GET', `/v1/hub/posts/${p.postId}/readers`)).status).toBe(403);
    expect((await call(mia, 'POST', `/v1/hub/posts/${p.postId}/remind`)).status).toBe(403);
    const sent = await call<{ sent: number }>(ravi, 'POST', `/v1/hub/posts/${p.postId}/remind`);
    expect(sent.body.sent).toBe(1);
    expect((await bell(zoe, 'hub_remind', p.postId)).length).toBe(1);
    expect((await call(ravi, 'POST', `/v1/hub/posts/${p.postId}/remind`)).status).toBe(409);
  });

  it('ends: out of the feeds, under Past, and no longer waiting', async () => {
    const p = await announce({ mustAck: true, expiresAt: soon(HOUR) });
    expect(await feed(mia, 'view=announcements')).toContain(p.postId);
    const end = { expiresAt: soon(-1000) };
    expect((await call(mia, 'PATCH', `/v1/hub/posts/${p.postId}`, end)).status).toBe(403);
    expect((await call(ravi, 'PATCH', `/v1/hub/posts/${p.postId}`, end)).status).toBe(200);
    expect(await feed(mia, 'view=latest')).not.toContain(p.postId);
    expect(await feed(mia, 'view=announcements')).not.toContain(p.postId);
    expect(await feed(mia, 'view=announcements&state=past')).toEqual([p.postId]);
    expect(await feed(mia, 'view=announcements&state=waiting')).toEqual([]);
    expect((await send(ravi, { kind: 'notice', title: 'x', announcement: end })).status).toBe(400);
  });
});

describe('scheduled posts', () => {
  const due = (ms: number) => h.app.get(HubPostsService).publishDue(new Date(Date.now() + ms));

  it('stay with their author until their moment, then go out once', async () => {
    const r = await send(mia, { text: 'Tomorrow’s news', publishAt: soon(HOUR) });
    expect(r.body).toMatchObject({ status: 'scheduled', publishedAt: null });
    const id = r.body.postId;
    expect(await feed(mia, 'view=scheduled')).toEqual([id]);
    // Not even the channel's admin sees it before.
    expect(await status(ravi, id)).toBe(404);
    expect(await feed(ravi, 'view=latest')).not.toContain(id);
    expect(await due(0)).toBe(0);
    const done = await Promise.all([due(2 * HOUR), due(2 * HOUR)]);
    expect(done[0] + done[1]).toBe(1);
    expect(await feed(ravi, 'view=latest')).toContain(id);
    expect((await bell(mia, 'hub_published', id)).length).toBe(1);
    expect((await bell(ravi, 'hub_post', id)).length).toBe(1);
  });

  it('can be moved, held back, or sent now; never into the past', async () => {
    expect((await send(mia, { text: 'x', publishAt: soon(-HOUR) })).status).toBe(400);
    const p = (await send(mia, { text: 'Later', publishAt: soon(HOUR) })).body;
    const patch = (b: object) => call<HubPost>(mia, 'PATCH', `/v1/hub/posts/${p.postId}`, b);
    expect((await patch({ text: 'Later still', publishAt: soon(3 * HOUR) })).body.text).toBe(
      'Later still',
    );
    expect(await due(2 * HOUR)).toBe(0);
    expect((await patch({ publishAt: null })).body.status).toBe('draft');
    expect(await due(5 * HOUR)).toBe(0);
    expect((await patch({ publish: true })).body.status).toBe('published');
    expect((await patch({ publishAt: soon(HOUR) })).status).toBe(400);
  });

  it('come back as a draft with the reason when they can no longer go out', async () => {
    const p = (await send(mia, { text: 'Not allowed later', publishAt: soon(HOUR) })).body;
    const rules = (post: string) =>
      call(ravi, 'PATCH', `/v1/hub/channels/${channelId}`, {
        rules: { post, comment: 'everyone' },
      });
    await rules('admins');
    expect(await due(2 * HOUR)).toBe(0);
    const back = (await call<HubPost>(mia, 'GET', `/v1/hub/posts/${p.postId}`)).body;
    expect(back.status).toBe('draft');
    expect(back.failed).toMatch(/can’t post/);
    expect((await bell(mia, 'hub_failed', p.postId)).length).toBe(1);
    await rules('members');
  });
});

describe('events', () => {
  const event = async (s: Session, audience: object, date: string) => {
    const r = await call<WorldEvent>(s, 'POST', '/v1/calendy/world/events', {
      eventId: uuidv7(),
      title: 'Methods workshop',
      category: 'training',
      date,
      time: '10:00',
      timeZone: 'UTC',
      allDay: false,
      audience,
      announce: false,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body;
  };
  const day = (n: number) => soon(n * 24 * HOUR).slice(0, 10);

  it('are the calendar’s own, shown in a post to people who may see them', async () => {
    const e = await event(owner, { kind: 'people', userIds: [mia.user.userId] }, day(5));
    expect((await send(zoe, { kind: 'event', eventId: e.eventId })).status).toBe(404);
    expect((await send(owner, { kind: 'event' })).status).toBe(400);
    await call(owner, 'PUT', `/v1/hub/channels/${channelId}/member`, { member: true });
    const p = (await send(owner, { kind: 'event', eventId: e.eventId, text: 'Join us' })).body;
    expect(p.event?.title).toBe('Methods workshop');
    const as = async (s: Session) =>
      (await call<HubPost>(s, 'GET', `/v1/hub/posts/${p.postId}`)).body;
    expect((await as(mia)).event?.eventId).toBe(e.eventId);
    expect(await as(zoe)).toMatchObject({ event: null, eventGone: true });

    const list = await call<WorldPage<WorldEvent>>(
      mia,
      'GET',
      '/v1/calendy/world/discover?list=work',
    );
    expect(list.body.items.map((x) => x.eventId)).toContain(e.eventId);
    const zoes = await call<WorldPage<WorldEvent>>(
      zoe,
      'GET',
      '/v1/calendy/world/discover?list=work',
    );
    expect(zoes.body.items.map((x) => x.eventId)).not.toContain(e.eventId);
    expect((await call<CommunitySide>(mia, 'GET', '/v1/hub/side')).body.events[0]?.eventId).toBe(
      e.eventId,
    );
  });

  it('are rated by people who said they would go, once they have started', async () => {
    const e = await event(owner, { kind: 'organization' }, day(2));
    const me = (s: Session, b: object) =>
      call<WorldEvent>(s, 'PUT', `/v1/calendy/world/events/${e.eventId}/me`, b);
    await me(mia, { answer: 'going' });
    expect((await me(mia, { rating: 5 })).status).toBe(403);
    await h.app
      .get(TenantDb)
      .world.events.updateOne(
        { _id: e.eventId },
        { $set: { firstAt: new Date(Date.now() - HOUR) } },
      );
    expect((await me(zoe, { rating: 1 })).status).toBe(403);
    expect((await me(mia, { rating: 5 })).body.counts.rating).toEqual({ average: 5, people: 1 });
    expect((await me(mia, { rating: 4 })).body.counts.rating).toEqual({ average: 4, people: 1 });
    expect((await me(mia, { rating: null })).body.counts.rating).toBeNull();
  });
});
