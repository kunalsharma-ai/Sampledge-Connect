import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PANEL_STATUS_MAX_BYTES,
  SAM_TERMS_VERSION,
  randomAvatar,
  uuidv7,
  type ConnectionRequest,
  type NetworkStatus,
  type PanelActivity,
  type PanelAnalytics,
  type PanelLaunchTicket,
  type PanelReportQueue,
  type ProfileCompletion,
  type ProvisionResult,
  type Session,
  type StatusDiscovery,
  type StatusFeed,
  type StatusViewerEntry,
  type UploadTicket,
} from '@sampledge/contracts';
import { api, device, startHarness, type Harness } from './harness.js';
import { NetworkTenant } from '../src/network/network-tenant.js';
import { MediaScreener } from '../src/safety/media/media-screener.service.js';

/**
 * The 24-hour status of the panels' members (docs/panel-network.md → Status), how it is checked and
 * taken down, and how many accounts are in use. People are made up.
 */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
// A 1x1 picture.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
let h: Harness;
let key: string;
let ann: Session, bob: Session, cat: Session, dan: Session;

const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const as = <T = { error?: { message: string } }>(
  s: Session,
  method: string,
  path: string,
  body?: unknown,
) => api<T>(h, method, path, { token: s.accessToken, body });
const open = async (id: string): Promise<Session> => {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: {
      externalUserId: `demo-${id}`,
      terms: { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' },
    },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  return (
    await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
      body: { code: t.body.code, device: device('Browser') },
    })
  ).body;
};
const connect = async (a: Session, b: Session) => {
  const r = await as<ConnectionRequest>(a, 'POST', '/v1/network/requests', {
    toUserId: b.user.userId,
    circle: 'friends',
    message: '',
    clientActionId: randomUUID(),
  });
  await as(b, 'POST', `/v1/network/requests/${r.body.requestId}/respond`, {
    accept: true,
    circle: 'friends',
    clientActionId: randomUUID(),
  });
};
const post = (s: Session, over: object = {}) =>
  as<NetworkStatus & { error?: { message: string } }>(s, 'POST', '/v1/network/statuses', {
    clientStatusId: uuidv7(),
    kind: 'text',
    text: 'Good morning',
    ...over,
  });
const seenBy = async (s: Session) =>
  (await as<StatusFeed>(s, 'GET', '/v1/network/statuses')).body.people.flatMap((p) =>
    p.statuses.map((x) => x.text),
  );
const ticket = (s: Session, sizeBytes: number, mimeType = 'image/png') =>
  as<UploadTicket>(s, 'POST', '/v1/network/status-media', {
    fileName: 'demo.png',
    mimeType,
    sizeBytes,
  });
const put = (s: Session, id: string, body: Buffer) =>
  fetch(`${h.url}/v1/uploads/${id}/content`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: new Uint8Array(body),
  });
const upload = async (s: Session, body = PNG) => {
  const t = await ticket(s, body.length);
  expect(t.status, JSON.stringify(t.body)).toBeLessThan(300);
  expect((await put(s, t.body.uploadId, body)).status).toBeLessThan(300);
  const done = await as(s, 'POST', `/v1/uploads/${t.body.uploadId}/complete`, {});
  expect(done.status, JSON.stringify(done.body)).toBeLessThan(300);
  return t.body.uploadId;
};
const report = (by: Session, statusId: string, reason: string) =>
  as(by, 'POST', '/v1/network/reports', {
    targetType: 'status',
    targetId: statusId,
    reason,
    clientActionId: randomUUID(),
  });
const queue = async () => (await admin<PanelReportQueue>('GET', 'reports')).body.reports;
const decide = (reportId: string, action: string) =>
  admin('POST', `reports/${reportId}/action`, { action, note: 'Demo decision' });

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  const person = (id: string, over: object = {}) => ({
    personId: `demo-${id}`,
    displayName: `Demo ${id}`,
    audience: 'adult',
    accounts: [{ panel: 't2o', externalUserId: `demo-${id}` }],
    noticeAt: new Date(Date.now() - 20 * 86_400_000).toISOString(),
    ...over,
  });
  const r = await admin<ProvisionResult>('POST', 'people', {
    people: [...['ann', 'bob', 'cat', 'dan', 'eve'].map((x) => person(x)), person('tia')],
  });
  // An account from before teens were shut out.
  await admin('POST', 'people', { people: [person('tia', { audience: 'teen' })] });
  expect(r.body.outcomes.map((o) => o.error)).toEqual([null, null, null, null, null, null]);
  [ann, bob, cat, dan] = [
    await open('ann'),
    await open('bob'),
    await open('cat'),
    await open('dan'),
  ];
  await connect(ann, bob);
  await connect(ann, cat);
}, 90_000);
afterAll(() => h?.close());

describe('a 24-hour status', () => {
  it('reaches connections only unless it is made public, for 24 hours', async () => {
    const s = (await post(ann)).body;
    expect(s).toMatchObject({ audience: 'connections', durationMinutes: 1440 });
    expect(s).toMatchObject({ allowComments: false, allowSharing: false });
    expect(await seenBy(bob)).toEqual(['Good morning']);
    expect(await seenBy(dan)).toEqual([]);
    expect((await as(dan, 'GET', `/v1/network/statuses/${s.statusId}`)).status).toBe(404);
    for (const over of [
      { audience: 'followers' },
      { expiresInHours: 48 },
      { expiresAt: new Date(Date.now() + 3 * 86_400_000).toISOString() },
    ])
      expect((await post(ann, over)).status, JSON.stringify(over)).toBe(400);
    // Nor afterwards.
    const edit = await as<NetworkStatus>(ann, 'PATCH', `/v1/network/statuses/${s.statusId}`, {
      text: 'Good evening',
      allowComments: true,
      allowSharing: true,
    });
    expect(edit.body).toMatchObject({ text: 'Good evening', allowComments: false });
    expect(
      (await as(ann, 'PUT', `/v1/network/statuses/${s.statusId}/expiry`, { expiresAt: '' })).status,
    ).toBe(404);
    for (const p of ['comments', 'share'])
      expect((await as(bob, 'POST', `/v1/network/statuses/${s.statusId}/${p}`, {})).status).toBe(
        404,
      );
    // A reaction reaches the author; an answer goes into their chat.
    expect(
      (await as(bob, 'PUT', `/v1/network/statuses/${s.statusId}/reaction`, { emoji: '❤️' })).status,
    ).toBe(200);
    expect(
      (
        await as(bob, 'POST', `/v1/network/statuses/${s.statusId}/reply`, {
          clientMessageId: uuidv7(),
          text: 'Morning!',
        })
      ).status,
    ).toBeLessThan(300);
    const viewers = await as<unknown[]>(ann, 'GET', `/v1/network/statuses/${s.statusId}/viewers`);
    expect(viewers.body).toHaveLength(1);
    expect((await as(ann, 'DELETE', `/v1/network/statuses/${s.statusId}`)).status).toBeLessThan(
      300,
    );
    expect(await seenBy(bob)).toEqual([]);
  });
  it('made public is found by everybody signed in, and by nobody else', async () => {
    const found = async (s: Session) =>
      (await as<StatusDiscovery>(s, 'GET', '/v1/network/statuses/discover')).body.people.flatMap(
        (p) => p.statuses.map((x) => x.text),
      );
    const own = (await post(ann, { text: 'Only for my people' })).body;
    const photo = await post(ann, {
      kind: 'image',
      attachmentId: await upload(ann),
      text: 'For everyone',
      audience: 'public',
    });
    const s = photo.body;
    expect(photo.status, JSON.stringify(s)).toBeLessThan(300);
    // Dan has nothing to do with Ann: the public one, and not a trace of the other.
    expect(await found(dan)).toEqual(['For everyone']);
    expect(await seenBy(dan)).toEqual([]);
    expect((await as(dan, 'GET', `/v1/network/statuses/${own.statusId}`)).status).toBe(404);
    const seen = await as<NetworkStatus>(dan, 'GET', `/v1/network/statuses/${s.statusId}`);
    expect(seen.body).toMatchObject({ text: 'For everyone', allowReplies: false });
    expect((await fetch(h.url + seen.body.media!.url)).status).toBe(200);
    // Bob is connected: it is in his feed, so it is not offered as something new.
    expect(await seenBy(bob)).toEqual(['Only for my people', 'For everyone']);
    expect(await found(bob)).toEqual([]);
    expect(await found(ann)).toEqual([]);
    // He may like it. A message still needs a connection.
    expect((await as(dan, 'PUT', `/v1/network/statuses/${s.statusId}/like`)).status).toBe(200);
    const reply = { clientMessageId: uuidv7(), text: 'Hello' };
    expect((await as(dan, 'POST', `/v1/network/statuses/${s.statusId}/reply`, reply)).status).toBe(
      403,
    );
    // Views without a name: counted, and named only for the like.
    const viewers = () =>
      as<StatusViewerEntry[]>(ann, 'GET', `/v1/network/statuses/${s.statusId}/viewers`);
    await as(dan, 'PUT', '/v1/network/status-settings', { showViews: false });
    expect((await viewers()).body).toHaveLength(1);
    await as(dan, 'DELETE', `/v1/network/statuses/${s.statusId}/like`);
    expect((await viewers()).body).toEqual([]);
    const feed = await as<StatusFeed>(ann, 'GET', '/v1/network/statuses');
    expect(feed.body.mine.find((x) => x.statusId === s.statusId)?.viewCount).toBe(1);
    // Neither without an account, nor for somebody she blocked, nor once it has ended.
    expect((await api(h, 'GET', '/v1/network/statuses/discover', {})).status).toBe(401);
    await as(ann, 'PUT', `/v1/network/blocks/${dan.user.userId}`);
    expect(await found(dan)).toEqual([]);
    expect((await as(dan, 'GET', `/v1/network/statuses/${s.statusId}`)).status).toBe(404);
    await as(ann, 'DELETE', `/v1/network/blocks/${dan.user.userId}`);
    expect(await found(dan)).toEqual(['For everyone']);
    const net = await h.app.get(NetworkTenant).scoped();
    await net.network_statuses.updateOne(
      { _id: s.statusId },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    expect(await found(dan)).toEqual([]);
    for (const x of [own, s]) await as(ann, 'DELETE', `/v1/network/statuses/${x.statusId}`);
  });
  it('takes a photo or a short video up to 10 MB, and nothing else', async () => {
    expect((await ticket(ann, PANEL_STATUS_MAX_BYTES + 1)).status).toBe(400);
    expect((await ticket(ann, 1000, 'audio/mpeg')).status).toBe(400);
    // Over 1 MB, which every other route refuses.
    const big = Buffer.alloc(2 * 1024 * 1024, 1);
    const t = await ticket(ann, big.length);
    expect((await put(ann, t.body.uploadId, big)).status).toBeLessThan(300);
    const id = await upload(ann);
    const video = { kind: 'video', attachmentId: id };
    expect((await post(ann, { ...video, durationMs: 31_000 })).body.error?.message).toContain('30');
    expect((await post(ann, video)).status).toBe(400);
    const s = await post(ann, { kind: 'image', attachmentId: id, text: 'Sunrise' });
    expect(s.status, JSON.stringify(s.body)).toBeLessThan(300);
    expect(await seenBy(bob)).toEqual(['Sunrise']);
    // A file for a status can't end up in a chat.
    expect((await as(bob, 'POST', '/v1/uploads', {})).status).toBe(404);
    await as(ann, 'DELETE', `/v1/network/statuses/${s.body.statusId}`);
  });
  it('is not there for teens', async () => {
    const r = await api(h, 'POST', '/v1/panel-network/launch', {
      token: key,
      body: { externalUserId: 'demo-tia' },
    });
    expect(r.status).toBe(403);
  });
});

describe('the blue tick', () => {
  it('comes with the last of the three parts and goes when something is missing', async () => {
    const mine = async () =>
      (await as<ProfileCompletion>(cat, 'GET', '/v1/me/profile/completion')).body;
    const ticked = async () =>
      (
        await as<{ userIds: string[] }>(
          dan,
          'GET',
          `/v1/profiles/complete?ids=${cat.user.userId},${ann.user.userId}`,
        )
      ).body.userIds;
    const save = (body: object) => as(cat, 'PATCH', '/v1/me/profile/full', body);
    const before = await mine();
    expect(before.complete).toBe(false);
    expect(before.parts.map((p) => p.id)).toEqual(['work', 'social', 'spare']);
    expect(before.parts.flatMap((p) => p.missing.map((m) => m.tab))).toContain('avatar');
    const r = await save({
      headline: 'Demo teacher',
      bio: 'I like demo books.',
      location: 'Demo City',
      skills: ['Teaching', 'Writing', 'Singing'],
      interests: ['Books', 'Hiking', 'Chess'],
      languages: [{ name: 'Hindi', proficiency: 'native' }],
      education: [
        {
          id: randomUUID(),
          school: 'Demo School',
          degree: '',
          field: '',
          startYear: 2010,
          endYear: 2014,
          grade: '',
          activities: '',
          description: '',
        },
      ],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const photo = await as(cat, 'PUT', '/v1/me/avatar', {
      image: `data:image/png;base64,${PNG.toString('base64')}`,
    });
    expect(photo.status).toBeLessThan(300);
    // Everything but the avatar, which is not asked for where MADP has the Avatar Studio off.
    const almost = await mine();
    expect(almost.parts.map((p) => p.missing.length)).toEqual([0, 0, 1]);
    expect(await ticked()).toEqual([]);
    await admin('PATCH', 'settings', { sectionsOff: ['avatar-studio'] });
    await expect.poll(async () => (await mine()).complete, { timeout: 15_000 }).toBe(true);
    await admin('PATCH', 'settings', { sectionsOff: [] });
    await expect.poll(async () => (await mine()).complete, { timeout: 15_000 }).toBe(false);
    const saved = await as(cat, 'PUT', '/v1/avatar-studio/me', {
      spec: randomAvatar(() => 0.3),
    });
    expect(saved.status, JSON.stringify(saved.body)).toBeLessThan(300);
    expect(await mine()).toMatchObject({ complete: true, celebrate: true });
    expect(await ticked()).toEqual([cat.user.userId]);
    // The congratulations come once.
    await as(cat, 'POST', '/v1/me/profile/completion/celebrated');
    expect(await mine()).toMatchObject({ complete: true, celebrate: false });
    await save({ bio: '' });
    expect(await ticked()).toEqual([]);
    await save({ bio: 'Back again' });
    expect(await mine()).toMatchObject({ complete: true, celebrate: false });
  });
});

describe('checking a status', () => {
  const screen = async (attachmentId: string, status: 'held' | 'blocked' | null) => {
    const net = await h.app.get(NetworkTenant).scoped();
    const row = await net.attachments.findOneAndUpdate(
      { _id: attachmentId },
      { $set: { screen: status ? { status, at: new Date(), caseNo: null } : null } },
      { returnDocument: 'after' },
    );
    await h.app.get(MediaScreener).announce(row!, status);
  };
  const told = async (s: Session) =>
    JSON.stringify((await as(s, 'GET', '/v1/notifications')).body).includes('status_removed');

  it('refuses bad words before anybody sees them', async () => {
    const r = await post(ann, { text: 'you are a fucking bitch, I will kill you' });
    expect(r.status, JSON.stringify(r.body)).toBeGreaterThanOrEqual(400);
    expect(await seenBy(bob)).toEqual([]);
    // The short line next to the name is read by the same people.
    const line = (text: string) =>
      as(ann, 'PUT', '/v1/me/status', {
        availability: 'busy',
        emoji: '🎯',
        text,
        expiresAt: null,
      });
    expect((await line('fucking bitch')).status).toBeGreaterThanOrEqual(400);
    expect((await line('Reading')).status).toBe(200);
  });
  it('shows a photo the check is not sure about to nobody until MADP decides', async () => {
    const id = await upload(ann);
    const s = (await post(ann, { kind: 'image', attachmentId: id, text: 'Beach' })).body;
    await screen(id, 'held');
    expect(await seenBy(bob)).toEqual([]);
    const mine = (await as<StatusFeed>(ann, 'GET', '/v1/network/statuses')).body.mine;
    expect(mine.map((x) => x.held)).toEqual(['check']);
    const [r] = await queue();
    expect(r).toMatchObject({ automatic: true, subjectPersonId: 'demo-ann', reporter: null });
    expect(r!.media).toMatchObject({ mimeType: 'image/png' });
    expect((await decide(r!.reportId, 'dismiss')).status).toBe(200);
    expect(await seenBy(bob)).toEqual(['Beach']);
    // Blocked after all: gone at once, and the author is told.
    await screen(id, 'blocked');
    expect(await seenBy(bob)).toEqual([]);
    expect((await as(ann, 'GET', `/v1/network/statuses/${s.statusId}`)).status).toBe(404);
    expect(await told(ann)).toBe(true);
  });
  it('hides a reported one: at once for who reported it, then for everybody', async () => {
    const s = (await post(ann, { text: 'Buy this' })).body;
    expect((await report(bob, s.statusId, 'spam')).status).toBeLessThan(300);
    expect(await seenBy(bob)).toEqual([]);
    expect(await seenBy(cat)).toEqual(['Buy this']);
    expect((await report(cat, s.statusId, 'spam')).status).toBeLessThan(300);
    expect(await seenBy(cat)).toEqual([]);
    const other = (await post(ann, { text: 'Indecent' })).body;
    await report(bob, other.statusId, 'inappropriate');
    expect(await seenBy(cat)).toEqual([]);

    const q = await queue();
    const one = q.find((r) => r.targetId === s.statusId)!;
    const two = q.find((r) => r.targetId === other.statusId)!;
    expect(one).toMatchObject({ automatic: false, alsoReported: 1, removedBefore: 0 });
    // Fine after all: back for everybody, except those who reported it.
    await decide(two.reportId, 'dismiss');
    expect(await seenBy(cat)).toEqual(['Indecent']);
    expect(await seenBy(bob)).toEqual([]);
    expect((await decide(one.reportId, 'remove_content')).status).toBe(200);
    expect((await as(ann, 'GET', `/v1/network/statuses/${s.statusId}`)).status).toBe(404);
    // The next report shows that something was taken down before.
    await report(cat, other.statusId, 'spam');
    expect((await queue()).find((r) => r.targetId === other.statusId)).toMatchObject({
      removedBefore: 1,
    });
    const log = (await admin<object>('GET', 'audit')).body;
    expect(JSON.stringify(log)).toContain('network.moderation.remove_content');
  });
});

describe('accounts in use', () => {
  it('counts each account once and by panel, without teens, and never names anybody', async () => {
    const net = await h.app.get(NetworkTenant).scoped();
    const age = (s: Session, days: number) =>
      net.devices.updateMany(
        { userId: s.user.userId },
        { $set: { lastSeenAt: new Date(Date.now() - days * 86_400_000) } },
      );
    await age(cat, 3);
    await age(dan, 20);
    const { activity } = (await admin<PanelAnalytics>('GET', 'analytics')).body;
    const a: PanelActivity = activity;
    // ann and bob today; cat this week; dan this month; eve never.
    expect(a.all).toEqual({ accounts: 5, day: 2, week: 3, month: 4 });
    expect(a.panels).toEqual([
      { panel: 't2o', name: 'T2O', accounts: 5, day: 2, week: 3, month: 4 },
    ]);
    expect(a).toMatchObject({ never: 1, deleted: 0 });
    expect(JSON.stringify(a)).not.toMatch(/Demo |userId/);
  });
});

describe('a profile that is still being filled in', () => {
  const secret = 'Demo line nobody saw yet';
  const draft = { step: 'photos', data: { headline: secret } };

  it('is kept as a draft that only its owner gets back', async () => {
    expect((await as(ann, 'PUT', '/v1/me/profile/draft', draft)).status).toBe(204);
    expect(
      (await as<{ draft: unknown }>(ann, 'GET', '/v1/me/profile/draft')).body.draft,
    ).toMatchObject(draft);
    expect(
      (await as<{ draft: unknown }>(bob, 'GET', '/v1/me/profile/draft')).body.draft,
    ).toBeNull();
    // A connection reads the published profile, and the owner's own profile is unchanged too.
    for (const [who, path] of [
      [bob, `/v1/profiles/${ann.user.userId}`],
      [bob, `/v1/network/people/${ann.user.userId}`],
      [ann, `/v1/profiles/${ann.user.userId}`],
    ] as const)
      expect(JSON.stringify((await as(who, 'GET', path)).body)).not.toContain(secret);
  });

  it('is refused when it is no draft, and gone when it is thrown away', async () => {
    expect(
      (await as(ann, 'PUT', '/v1/me/profile/draft', { step: 'elsewhere', data: {} })).status,
    ).toBe(400);
    const long = { step: 'intro', data: { bio: 'x'.repeat(2_000_000) } };
    expect((await as(ann, 'PUT', '/v1/me/profile/draft', long)).status).toBeGreaterThanOrEqual(400);
    expect((await as(ann, 'DELETE', '/v1/me/profile/draft')).status).toBe(204);
    expect(
      (await as<{ draft: unknown }>(ann, 'GET', '/v1/me/profile/draft')).body.draft,
    ).toBeNull();
  });

  it('takes what somebody does for a living and projects in words, but no links to the outside', async () => {
    const project = (links: object[]) => ({
      projects: [
        {
          id: 'p1',
          title: 'Demo project',
          kind: 'personal',
          status: 'ongoing',
          description: '',
          role: '',
          outcomes: '',
          start: null,
          end: null,
          skills: [],
          links,
          media: [],
          featured: false,
          experienceId: null,
        },
      ],
    });
    const link = { type: 'link', label: 'Demo', url: 'https://demo.example.invalid' };
    const save = async (body: object) =>
      (await as(ann, 'PATCH', '/v1/me/profile/full', body)).status;
    expect(await save({ skills: ['Baking'] })).toBe(200);
    expect(await save(project([]))).toBe(200);
    expect(await save(project([link]))).toBe(403);
    expect(await save({ websites: [{ label: 'Demo', url: link.url }] })).toBe(403);
  });

  it('opens Iconverse Studio, without uploads and without rules for others', async () => {
    const { body } = await as<{ can: unknown }>(ann, 'GET', '/v1/me/icons');
    expect(body.can).toMatchObject({ customize: true, manage: false });
  });
});
