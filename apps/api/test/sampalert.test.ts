import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import {
  notificationKindsOf,
  type Conversation,
  type Meeting,
  type Notification,
  type NotificationPage,
  type Session,
} from '@sampledge/contracts';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { MeetingsService } from '../src/meetings/meetings.service.js';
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
let owner: Session;
let ravi: Session;
let mia: Session;
let tenantId: string;

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const inbox = async (s: Session, q = '') =>
  (await api<NotificationPage>(h, 'GET', `/v1/notifications${q}`, { token: s.accessToken })).body;
const post = <T = { unreadCount: number }>(s: Session, path: string, body: unknown) =>
  api<T>(h, 'POST', path, { token: s.accessToken, body });
/** Pushes and the list are written after the request answers. */
async function until(s: Session, ok: (p: NotificationPage) => boolean, q = '') {
  for (let i = 0; i < 60; i++) {
    const p = await inbox(s, q);
    if (ok(p)) return p;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the notification list never got there');
}
const about = (p: NotificationPage, m: Meeting) =>
  p.items.filter((n) => n.meetingId === m.meetingId && n.kind !== 'meeting_response');

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  tenantId = (
    await api<{ tenant: { tenantId: string } }>(h, 'GET', '/v1/me', { token: owner.accessToken })
  ).body.tenant.tenantId;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
});
afterAll(() => h.close());

describe('SampAlert', () => {
  it('lists being added to a group, once, for the people added only', async () => {
    const sock = await connect(h, ravi.accessToken);
    const live = nextEvent(sock, 'notification:new');
    const g = (
      await post<Conversation>(owner, '/v1/conversations', {
        kind: 'group',
        name: 'Bid team',
        memberIds: [ravi.user.userId],
      })
    ).body;
    expect(await live).toMatchObject({
      kind: 'group_added',
      conversationId: g.conversationId,
      actorId: owner.user.userId,
    });
    sock.disconnect();
    expect((await inbox(ravi)).items.map((n) => n.kind)).toEqual(['group_added']);
    expect((await inbox(owner)).items).toHaveLength(0);
    expect((await inbox(mia)).items).toHaveLength(0);
  });

  it('keeps one row per meeting as it changes, done when answered, and tells the organizer', async () => {
    const m = (
      await post<Meeting>(owner, '/v1/meetings', {
        title: 'Quota review',
        startsAt: inMinutes(60),
        endsAt: inMinutes(90),
        timeZone: 'Asia/Kolkata',
        attendeeIds: [ravi.user.userId, mia.user.userId],
      })
    ).body;
    const first = await until(ravi, (p) => about(p, m).length > 0);
    expect(about(first, m)).toMatchObject([{ kind: 'meeting_invite', readAt: null }]);
    expect(about(first, m)[0]!.preview).toContain('Quota review');
    // The new meeting chat does not add a second "added you to a group" row.
    expect(first.items.filter((n) => n.kind === 'group_added')).toHaveLength(1);

    await post(ravi, `/v1/meetings/${m.meetingId}/rsvp`, { response: 'accepted' });
    expect(about(await inbox(ravi), m)[0]!.doneAt).toBeTruthy();
    const reply = await until(owner, (p) => p.items.some((n) => n.kind === 'meeting_response'));
    expect(reply.items[0]).toMatchObject({ meetingId: m.meetingId, actorId: ravi.user.userId });
    expect(reply.items[0]!.preview).toContain('Accepted');

    // The reminder takes the invitation's place.
    await h.app.get(MeetingsService).sendDueReminders(new Date(Date.now() + 51 * 60_000));
    const due = await until(ravi, (p) => about(p, m)[0]?.kind === 'meeting_reminder');
    expect(about(due, m)).toHaveLength(1);
    await post(owner, `/v1/meetings/${m.meetingId}/cancel`, {});
    const off = await until(mia, (p) => about(p, m)[0]?.kind === 'meeting_cancelled');
    expect(about(off, m)).toHaveLength(1);
  });

  it('filters by topic and by read', async () => {
    const meetings = await inbox(ravi, '?topic=meetings');
    expect(meetings.items.length).toBeGreaterThan(0);
    expect(meetings.items.every((n) => notificationKindsOf('meetings').includes(n.kind))).toBe(
      true,
    );
    expect((await inbox(ravi, '?topic=groups')).items.map((n) => n.kind)).toEqual(['group_added']);
    const read = await inbox(ravi, '?view=read');
    expect(read.items.every((n) => n.readAt)).toBe(true);
    const bad = await api(h, 'GET', '/v1/notifications?topic=nope', { token: ravi.accessToken });
    expect(bad.status).toBe(400);
  });

  it('marks as unread again and archives, only your own, live on your devices', async () => {
    await post(ravi, '/v1/notifications/read', { all: true });
    const n = (await inbox(ravi, '?topic=groups')).items[0] as Notification;
    const ids = { notificationIds: [n.notificationId] };

    // Someone else's ids change nothing.
    await post(mia, '/v1/notifications/unread', ids);
    await post(mia, '/v1/notifications/archive', ids);
    expect((await inbox(ravi, '?topic=groups')).items[0]).toMatchObject({ readAt: n.readAt });

    const sock = await connect(h, ravi.accessToken);
    const synced = nextEvent(sock, 'notification:read');
    expect((await post(ravi, '/v1/notifications/unread', ids)).body.unreadCount).toBe(1);
    expect((await synced).unreadCount).toBe(1);
    sock.disconnect();

    expect((await post(ravi, '/v1/notifications/archive', ids)).body.unreadCount).toBe(0);
    expect((await inbox(ravi, '?topic=groups')).items).toHaveLength(0);
    const kept = (await inbox(ravi, '?view=archived')).items;
    expect(kept.map((x) => x.notificationId)).toEqual([n.notificationId]);
    expect(kept[0]!.archivedAt).toBeTruthy();
    // An archived one can't become unread behind your back.
    expect((await post(ravi, '/v1/notifications/unread', ids)).body.unreadCount).toBe(0);

    await post(ravi, '/v1/notifications/archive', { ...ids, archived: false });
    expect((await inbox(ravi, '?topic=groups')).items).toHaveLength(1);
    expect((await inbox(ravi, '?view=archived')).items).toHaveLength(0);
  });

  it('a push failure never loses the row, and a saved row never blocks the push', async () => {
    const svc = h.app.get(NotificationsService);
    const seen: Record<string, unknown>[] = [];
    const real = svc.pushToUsers.bind(svc);
    svc.pushToUsers = async (_t, ids, _title, _body, data, opts) => {
      for (const id of ids) seen.push({ ...data, ...opts?.dataFor?.(id) });
    };
    try {
      const e = {
        kind: 'call_missed' as const,
        key: 'call:c1',
        actorId: owner.user.userId,
        callId: 'c1',
        preview: 'Missed voice call',
        push: {
          title: 'Missed voice call',
          body: 'Owner called you',
          data: { type: 'call.missed' },
        },
      };
      await svc.notifyEvent(tenantId, [ravi.user.userId, mia.user.userId], e);
      await svc.notifyEvent(tenantId, [mia.user.userId], e);
    } finally {
      svc.pushToUsers = real;
    }
    const mias = (await inbox(mia, '?topic=calls')).items;
    expect(mias).toHaveLength(1);
    // Each person's push names their own row.
    expect(seen).toHaveLength(3);
    expect(seen[2]!.notificationId).toBe(mias[0]!.notificationId);
    expect(new Set(seen.map((x) => x.notificationId)).size).toBe(3);
  });

  it('cleans up 90 days after reading; unread and archived ones are left out', async () => {
    const c = await MongoClient.connect(h.mongoUrl);
    try {
      const indexes = await c.db(h.dbName).collection('notifications').indexes();
      expect(indexes).toContainEqual(
        expect.objectContaining({
          name: 'read_cleanup',
          key: { readAt: 1 },
          expireAfterSeconds: 90 * 86_400,
          partialFilterExpression: { archivedAt: null },
        }),
      );
    } finally {
      await c.close();
    }
  });
});
