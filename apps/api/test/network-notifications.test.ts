import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type NetworkProfile,
  type NotificationPage,
  type Session,
  type StatusFeed,
} from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Issues #141 and #143: network events in the notification inbox, organization profile photos
 * on network profiles, and your own status ring turning from green (unseen) to grey (seen).
 */
let h: Harness;
const act = () => ({ clientActionId: uuidv7() });
let org: Awaited<ReturnType<typeof registerTenant>>;
let mia: Session;
let ownerNet: Session;
let miaNet: Session;

async function link(s: Session) {
  const r = await api<Session>(h, 'POST', '/v1/network/link', {
    token: s.accessToken,
    body: { device: device() },
  });
  if (r.status !== 200) throw new Error(`link ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}
const inbox = async (s: Session) =>
  (await api<NotificationPage>(h, 'GET', '/v1/notifications', { token: s.accessToken })).body;

// A 1x1 PNG.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

beforeAll(async () => {
  h = await startHarness();
  org = await registerTenant(h, 'Northwind Research');
  mia = await inviteAndLogin(h, org.session, org.slug, 'Mia Chen');
  ownerNet = await link(org.session);
  miaNet = await link(mia);
}, 60_000);

afterAll(async () => {
  await h?.close();
});

describe('network notifications (#143)', () => {
  it('notifies a connection request with the sender name, and the accept back', async () => {
    const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
      token: miaNet.accessToken,
      body: { ...act(), toUserId: ownerNet.user.userId, message: 'Met at the panel' },
    });
    expect(req.status).toBe(201);
    let page = await inbox(ownerNet);
    const n = page.items.find((x) => x.kind === 'request')!;
    expect(n).toMatchObject({
      conversationId: null,
      messageId: req.body.requestId,
      actorId: miaNet.user.userId,
      actorName: 'Mia Chen',
      preview: 'Met at the panel',
      readAt: null,
    });
    expect(page.unreadCount).toBe(1);

    const ok = await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      token: ownerNet.accessToken,
      body: { ...act(), accept: true, circle: 'business' },
    });
    expect(ok.status).toBe(200);
    // Answering the request clears it from your count.
    page = await inbox(ownerNet);
    expect(page.unreadCount).toBe(0);
    const back = (await inbox(miaNet)).items.find((x) => x.kind === 'connected')!;
    expect(back).toMatchObject({ conversationId: null, actorId: ownerNet.user.userId });
  });

  it('notifies a new follower once', async () => {
    for (let i = 0; i < 2; i++)
      await api(h, 'PUT', `/v1/network/follows/user/${miaNet.user.userId}`, {
        token: ownerNet.accessToken,
      });
    const follows = (await inbox(miaNet)).items.filter((x) => x.kind === 'follow');
    expect(follows).toHaveLength(1);
    const read = await api<{ unreadCount: number }>(h, 'POST', '/v1/notifications/read', {
      token: miaNet.accessToken,
      body: { all: true },
    });
    expect(read.body.unreadCount).toBe(0);
  });

  it('lists direct messages in the network inbox', async () => {
    // Someone outside the organization (colleagues chat in their work chat,
    // docs/unified-app.md) who follows the owner, so the owner may message them.
    const outsiderNet = await link((await registerTenant(h, 'Globex Panels')).session);
    await api(h, 'PUT', `/v1/network/follows/user/${ownerNet.user.userId}`, {
      token: outsiderNet.accessToken,
    });
    const dm = await api<{ conversationId: string }>(h, 'POST', '/v1/conversations', {
      token: ownerNet.accessToken,
      body: { kind: 'dm', memberIds: [outsiderNet.user.userId] },
    });
    expect([200, 201]).toContain(dm.status);
    await api(h, 'POST', `/v1/conversations/${dm.body.conversationId}/messages`, {
      token: ownerNet.accessToken,
      body: { clientMessageId: uuidv7(), content: { text: 'Hello Mia', mentions: [] } },
    });
    const n = (await inbox(outsiderNet)).items.find((x) => x.kind === 'message')!;
    expect(n).toMatchObject({ conversationId: dm.body.conversationId, preview: 'Hello Mia' });
  });

  it('does not list organization direct messages', async () => {
    const dm = await api<{ conversationId: string }>(h, 'POST', '/v1/conversations', {
      token: org.session.accessToken,
      body: { kind: 'dm', memberIds: [mia.user.userId] },
    });
    await api(h, 'POST', `/v1/conversations/${dm.body.conversationId}/messages`, {
      token: org.session.accessToken,
      body: { clientMessageId: uuidv7(), content: { text: 'Work hello', mentions: [] } },
    });
    expect((await inbox(mia)).items.some((x) => x.kind === 'message')).toBe(false);
  });
});

describe('network profile photo (#143)', () => {
  it('shows the organization photo on the network profile and session', async () => {
    const set = await api<{ avatarUrl: string }>(h, 'PUT', '/v1/me/avatar', {
      token: mia.accessToken,
      body: { image: PNG },
    });
    expect(set.status).toBe(200);
    await new Promise((r) => setTimeout(r, 300));
    const me = await api<NetworkProfile>(h, 'GET', '/v1/network/me', {
      token: miaNet.accessToken,
    });
    expect(me.body.avatarUrl).toBe(set.body.avatarUrl);
    const again = await link(mia);
    expect(again.user.avatarUrl).toBe(set.body.avatarUrl);
    const photo = await fetch(`${h.url}${me.body.avatarUrl}`);
    expect(photo.status).toBe(200);
    await api(h, 'DELETE', '/v1/me/avatar', { token: mia.accessToken });
    await new Promise((r) => setTimeout(r, 300));
    const gone = await api<NetworkProfile>(h, 'GET', '/v1/network/me', {
      token: miaNet.accessToken,
    });
    expect(gone.body.avatarUrl).toBeNull();
  });
});

describe('own status ring (#141)', () => {
  it('is unseen until you open your own status, and that is not a view', async () => {
    const s = await api<{ statusId: string; viewedByMe: boolean }>(
      h,
      'POST',
      '/v1/network/statuses',
      {
        token: miaNet.accessToken,
        body: {
          clientStatusId: uuidv7(),
          kind: 'text',
          text: 'Wave 4 closed',
          background: 'ocean',
        },
      },
    );
    expect(s.status).toBe(201);
    let feed = (
      await api<StatusFeed>(h, 'GET', '/v1/network/statuses', { token: miaNet.accessToken })
    ).body;
    expect(feed.mine[0]!.viewedByMe).toBe(false);
    await api(h, 'PUT', `/v1/network/statuses/${s.body.statusId}/view`, {
      token: miaNet.accessToken,
    });
    feed = (await api<StatusFeed>(h, 'GET', '/v1/network/statuses', { token: miaNet.accessToken }))
      .body;
    expect(feed.mine[0]!.viewedByMe).toBe(true);
    expect(feed.mine[0]!.viewCount).toBe(0);
    // A connection still sees it as new.
    const theirs = (
      await api<StatusFeed>(h, 'GET', '/v1/network/statuses', { token: ownerNet.accessToken })
    ).body.people.find((p) => p.person.userId === miaNet.user.userId)!;
    expect(theirs.unseen).toBe(1);
  });
});
