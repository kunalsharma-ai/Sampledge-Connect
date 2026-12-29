import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PANEL_STATUS_MAX_BYTES,
  SAM_TERMS_VERSION,
  uuidv7,
  type ConnectionRequest,
  type NetworkStatus,
  type PanelActivity,
  type PanelAnalytics,
  type PanelLaunchTicket,
  type PanelReportQueue,
  type ProvisionResult,
  type Session,
  type StatusFeed,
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
  await admin('PATCH', 'settings', { enabled: true, teenSections: ['games'] });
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
    people: [
      ...['ann', 'bob', 'cat', 'dan', 'eve'].map((x) => person(x)),
      person('tia', { audience: 'teen', guardianConsentAt: new Date().toISOString() }),
    ],
  });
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
  it('reaches connections only, for 24 hours, whatever is asked for', async () => {
    const s = (await post(ann)).body;
    expect(s).toMatchObject({ audience: 'connections', durationMinutes: 1440 });
    expect(s).toMatchObject({ allowComments: false, allowSharing: false });
    expect(await seenBy(bob)).toEqual(['Good morning']);
    expect(await seenBy(dan)).toEqual([]);
    expect((await as(dan, 'GET', `/v1/network/statuses/${s.statusId}`)).status).toBe(404);
    for (const over of [
      { audience: 'public' },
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
    const tia = await open('tia');
    expect((await as(tia, 'GET', '/v1/network/statuses')).status).toBe(403);
    expect((await post(tia)).status).toBe(403);
    expect((await ticket(tia, 100)).status).toBe(403);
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
  it('counts each account once, by panel and by age, and never names anybody', async () => {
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
    // ann, bob and the teen today; cat this week; dan this month; eve never.
    expect(a.all).toEqual({ accounts: 6, day: 3, week: 4, month: 5 });
    expect(a.panels).toEqual([
      { panel: 't2o', name: 'T2O', accounts: 6, day: 3, week: 4, month: 5 },
    ]);
    expect(a.audiences.teen).toEqual({ accounts: 1, day: 1, week: 1, month: 1 });
    expect(a).toMatchObject({ never: 1, deleted: 0 });
    expect(JSON.stringify(a)).not.toMatch(/Demo |userId/);
  });
});
