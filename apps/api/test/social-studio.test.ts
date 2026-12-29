import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type Attachment,
  type ConnectedSocialAccount,
  type NotificationPage,
  type Session,
  type SocialAnalytics,
  type SocialCalendar,
  type SocialLibrary,
  type SocialLibraryItem,
  type SocialOverview,
  type SocialPostPage,
  type SocialPostView,
  type SocialReviewer,
  type UploadTicket,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { SocialPublishingService } from '../src/social-publishing/social-publishing.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** What Social Studio adds around publishing (docs/social-publishing.md). */
let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let guest: Session;
let other: Session;
let svc: SocialPublishingService;
let wa: ConnectedSocialAccount;

const S = '/v1/social-publishing';
const DAY = 86_400_000;
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = <T>(s: Session, m: Method, path: string, body?: unknown) =>
  api<T>(h, m, path, { token: s.accessToken, ...(body === undefined ? {} : { body }) });
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();
const compose = async (extra: Record<string, unknown> = {}, s = ravi) => {
  const r = await call<SocialPostView>(s, 'POST', `${S}/posts`, {
    clientId: uuidv7(),
    format: 'text',
    caption: 'Hello there',
    targets: [{ accountId: wa.id }],
    ...extra,
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};
const get = async (id: string, s = ravi) =>
  (await call<SocialPostView>(s, 'GET', `${S}/posts/${id}`)).body;
const bell = async (s: Session, postId: string) =>
  (await call<NotificationPage>(s, 'GET', '/v1/notifications?limit=50')).body.items.filter(
    (n) => n.messageId === postId,
  );
const upload = async (s: Session) => {
  const bytes = Buffer.alloc(512, 7);
  const t = await call<UploadTicket>(s, 'POST', `${S}/uploads`, {
    fileName: 'pic.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: bytes.length,
    width: 1080,
    height: 1080,
  });
  await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'image/jpeg' },
    body: bytes,
  });
  const a = await call<Attachment>(s, 'POST', `/v1/uploads/${t.body.uploadId}/complete`);
  return {
    attachmentId: a.body.attachmentId,
    mimeType: 'image/jpeg',
    sizeBytes: bytes.length,
    width: 1080,
    height: 1080,
    durationMs: null,
  };
};

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  guest = await inviteAndLogin(h, owner, t.slug, 'Gus Guest', 'guest');
  other = (await registerTenant(h)).session;
  svc = h.app.get(SocialPublishingService);
  // A platform that is finished by hand, so nothing leaves this machine.
  const r = await call<{ account: ConnectedSocialAccount }>(ravi, 'POST', `${S}/connect-direct`, {
    platform: 'whatsapp_channel',
    name: 'My channel',
    target: 'https://whatsapp.com/channel/abc',
  });
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  wa = (await call<SocialOverview>(ravi, 'GET', S)).body.accounts[0]!;
});
afterAll(() => h.close());

describe('the calendar', () => {
  const calendar = async (from: number, to: number) =>
    (await call<SocialCalendar>(ravi, 'GET', `${S}/calendar?from=${inDays(from)}&to=${inDays(to)}`))
      .body.items;

  it('shows what is planned, and moves it to another day', async () => {
    const p = await compose({ scheduledAt: inDays(2) });
    const d = await compose({ scheduledAt: inDays(3), draft: true });
    expect((await calendar(1, 5)).map((x) => x.id)).toEqual([p.id, d.id]);
    const move = (id: string, at: string, s = ravi) =>
      call<SocialPostView>(s, 'POST', `${S}/posts/${id}/schedule`, { at });
    const at = inDays(6);
    const moved = await move(p.id, at);
    expect(moved.body).toMatchObject({ status: 'scheduled', scheduledAt: at });
    expect(moved.body.deliveries[0]!.dueAt).toBe(at);
    expect((await move(d.id, at)).body.status).toBe('draft');
    expect(await calendar(1, 5)).toEqual([]);
    expect((await move(p.id, inDays(-1))).status).toBe(400);
    expect((await move(p.id, at, mia)).status).toBe(404);
    await call(ravi, 'POST', `${S}/posts/${p.id}/cancel`);
    expect((await move(p.id, at)).status).toBe(409);
    expect(
      (await call(ravi, 'GET', `${S}/calendar?from=${inDays(0)}&to=${inDays(90)}`)).status,
    ).toBe(400);
  });

  it('reminds once that a planned draft’s day has come, and publishes nothing', async () => {
    const d = await compose({ scheduledAt: inDays(1), draft: true });
    const then = new Date(Date.now() + DAY + 60_000);
    expect(await svc.remindDrafts()).toBe(0);
    expect(await svc.remindDrafts(then)).toBe(1);
    expect(await svc.remindDrafts(then)).toBe(0);
    expect(await bell(ravi, d.id)).toMatchObject([{ kind: 'social_action' }]);
    expect((await get(d.id)).status).toBe('draft');
  });
});

describe('the library', () => {
  const keep = (s: Session, body: object) =>
    call<SocialLibraryItem>(s, 'POST', `${S}/library`, { clientId: uuidv7(), ...body });
  const list = async (s: Session, q = '') =>
    (await call<SocialLibrary>(s, 'GET', `${S}/library${q}`)).body.items;

  it('keeps captions, hashtags and files for one person', async () => {
    expect((await keep(ravi, { kind: 'hashtags', name: 'Empty' })).status).toBe(400);
    const tags = await keep(ravi, {
      kind: 'hashtags',
      name: 'Travel',
      hashtags: ['#sea', 'sea', 'sun set'],
    });
    expect(tags.body.hashtags).toEqual(['sea', 'sunset']);
    await keep(ravi, { kind: 'caption', name: 'Launch', text: 'It is here!' });
    expect(await list(ravi)).toHaveLength(2);
    expect(await list(ravi, '?kind=caption')).toHaveLength(1);
    expect(await list(mia)).toEqual([]);
    const one = `${S}/library/${tags.body.id}`;
    expect((await call(mia, 'DELETE', one)).status).toBe(404);
    expect((await call<SocialLibraryItem>(ravi, 'PATCH', one, { used: true })).body.uses).toBe(1);
    expect((await call(ravi, 'PATCH', one, { hashtags: [] })).status).toBe(400);
  });

  it('a file stays while a post shows it', async () => {
    const media = await upload(ravi);
    expect((await keep(mia, { kind: 'media', name: 'Not mine', media })).status).toBe(400);
    const m = (await keep(ravi, { kind: 'media', name: 'Harbour', media })).body;
    expect(m.media!.url).toBeTruthy();
    const p = await compose({ format: 'image', media: [media], draft: true });
    await call(ravi, 'DELETE', `${S}/library/${m.id}`);
    expect((await get(p.id)).media[0]!.url).toBeTruthy();
    const again = (await keep(ravi, { kind: 'media', name: 'Harbour', media })).body;
    await call(ravi, 'DELETE', `${S}/posts/${p.id}`);
    await call(ravi, 'DELETE', `${S}/library/${again.id}`);
    const a = await h.app
      .get(TenantDb)
      .for(ravi.tenant.tenantId)
      .attachments.findOne({ _id: media.attachmentId });
    expect(!a || !!a.deletedAt).toBe(true);
  });

  it('is shared by everyone who publishes for the company', async () => {
    const H = '/v1/hub/social';
    expect((await call(ravi, 'GET', `${H}/library`)).status).toBe(403);
    await call(owner, 'PUT', `${H}/settings`, { publisherIds: [ravi.user.userId], approval: true });
    const c = await call<SocialLibraryItem>(owner, 'POST', `${H}/library`, {
      clientId: uuidv7(),
      kind: 'caption',
      name: 'House style',
      text: 'We are Acme',
    });
    const seen = (await call<SocialLibrary>(ravi, 'GET', `${H}/library`)).body.items;
    expect(seen).toMatchObject([{ byName: owner.user.displayName, can: { edit: false } }]);
    expect((await call(ravi, 'DELETE', `${H}/library/${c.body.id}`)).status).toBe(403);
    expect(await list(ravi)).toHaveLength(2);
  });
});

describe('asking somebody first', () => {
  const reviews = async (s: Session) =>
    (await call<{ items: SocialPostView[] }>(s, 'GET', `${S}/reviews`)).body.items;
  const answer = (s: Session, p: SocialPostView, body: object) =>
    call(s, 'POST', `${S}/posts/${p.id}/review`, { seen: p.updatedAt, ...body });

  it('only colleagues can be asked', async () => {
    const people = async (s: Session, q = '') =>
      (await call<{ items: SocialReviewer[] }>(s, 'GET', `${S}/reviewers?q=${q}`)).body.items.map(
        (x) => x.name,
      );
    expect(await people(ravi, 'mia')).toEqual(['Mia Chen']);
    expect(await people(ravi)).not.toContain('Gus Guest');
    expect(await people(guest)).toEqual([]);
    for (const s of [guest, other]) {
      const r = await call(ravi, 'POST', `${S}/posts`, {
        clientId: uuidv7(),
        format: 'text',
        caption: 'x',
        targets: [{ accountId: wa.id }],
        reviewerIds: [s.user.userId],
      });
      expect(r.status).toBe(400);
    }
  });

  it('it waits, comes back with other words, and goes out once approved', async () => {
    const p = await compose({ reviewerIds: [mia.user.userId, owner.user.userId] });
    expect(p).toMatchObject({ status: 'review', approval: { state: 'waiting', mine: false } });
    expect(await svc.runDue()).toBe(0);
    const [asked] = await reviews(mia);
    expect(asked).toMatchObject({
      id: p.id,
      approval: { author: { name: 'Ravi Kumar' }, mine: true },
    });
    expect(await bell(mia, p.id)).toMatchObject([{ kind: 'social_review' }]);
    // Being asked doesn't make it theirs.
    expect((await call(mia, 'GET', `${S}/posts/${p.id}`)).status).toBe(404);
    expect((await call(mia, 'DELETE', `${S}/posts/${p.id}`)).status).toBe(404);
    expect((await answer(ravi, asked!, { decision: 'approve' })).status).toBe(404);
    expect((await answer(mia, asked!, { decision: 'changes' })).status).toBe(400);
    const back = await answer(mia, asked!, { decision: 'changes', suggestion: 'Hello, world' });
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    const mine = await get(p.id);
    expect(mine).toMatchObject({
      status: 'draft',
      approval: { state: 'changes', suggestion: 'Hello, world', byName: 'Mia Chen' },
    });
    expect(await reviews(owner)).toEqual([]);

    const sent = await call<SocialPostView>(ravi, 'PUT', `${S}/posts/${p.id}`, {
      format: 'text',
      caption: 'Hello, world',
      targets: [{ accountId: wa.id }],
      reviewerIds: [mia.user.userId],
    });
    expect(sent.body.status).toBe('review');
    expect((await answer(mia, asked!, { decision: 'approve' })).status).toBe(409);
    expect((await answer(owner, sent.body, { decision: 'approve' })).status).toBe(404);
    expect((await answer(mia, sent.body, { decision: 'approve' })).status).toBe(200);
    await svc.runDue();
    expect((await get(p.id)).status).toBe('needs_action');
  });
});

describe('finding and counting', () => {
  it('finds posts by category and words', async () => {
    const p = await compose({ caption: 'A (rare) harbour', category: 'Travel', draft: true });
    const find = async (q: string) =>
      (await call<SocialPostPage>(ravi, 'GET', `${S}/posts?${q}`)).body.items.map((x) => x.id);
    expect(await find('category=Travel')).toEqual([p.id]);
    expect(await find(`q=${encodeURIComponent('(RARE)')}`)).toEqual([p.id]);
    expect(await find('q=nothing-like-it')).toEqual([]);
  });

  it('shows every day, and says nothing where no platform reported', async () => {
    const a = (await call<SocialAnalytics>(ravi, 'GET', `${S}/analytics?days=7`)).body;
    expect(a.trend).toHaveLength(7);
    expect(a.trend.every((d) => d.views === null && d.engagement === null)).toBe(true);
    expect(a.totals).toMatchObject({ reach: null, impressions: null, views: null });
    expect(a.followers).toEqual([]);
  });
});
