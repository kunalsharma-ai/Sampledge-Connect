import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type NetworkStatus,
  type Notification,
  type Session,
  type StatusComment,
  type StatusFeed,
  type StatusList,
  type StatusViewerEntry,
  type UploadTicket,
  AVATAR_STARTERS,
} from '@sampledge/contracts';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/**
 * Status overhaul: voice statuses, ring kinds, private audiences enforced on every read
 * (feed, single status, media link, notifications), likes, reactions, comments, sharing.
 */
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
    body: { ...act(), toUserId: b.user.userId, circle: 'friends', message: 'Hi' },
  });
  expect(req.status).toBe(201);
  const ok = await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: b.accessToken,
    body: { ...act(), accept: true, circle: 'friends' },
  });
  expect(ok.status).toBe(200);
}

const feed = async (s: Session) =>
  (await api<StatusFeed>(h, 'GET', '/v1/network/statuses', { token: s.accessToken })).body;

const post = (s: Session, body: Record<string, unknown>) =>
  api<NetworkStatus>(h, 'POST', '/v1/network/statuses', {
    token: s.accessToken,
    body: { clientStatusId: uuidv7(), ...body },
  });

async function upload(s: Session, fileName: string, mimeType: string, bytes: Buffer) {
  const t = await api<UploadTicket>(h, 'POST', '/v1/network/status-media', {
    token: s.accessToken,
    body: { fileName, mimeType, sizeBytes: bytes.length },
  });
  expect(t.status).toBe(201);
  await fetch(h.url + t.body.uploadUrl, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: bytes,
  });
  const done = await api(h, 'POST', `/v1/uploads/${t.body.uploadId}/complete`, {
    token: s.accessToken,
  });
  expect(done.status).toBe(200);
  return t.body.uploadId;
}

const notes = async (s: Session) =>
  (
    await api<{ items: Notification[] }>(h, 'GET', '/v1/notifications', {
      token: s.accessToken,
    })
  ).body.items;

let ana: Session; // author
let ben: Session; // connected
let cleo: Session; // connected
let dev: Session; // follows Ana only
let eve: Session; // stranger

beforeAll(async () => {
  h = await startHarness();
  const people: Session[] = [];
  for (const name of ['Ana Labs', 'Ben Panels', 'Cleo Insight', 'Dev Fieldwork', 'Eve Market'])
    people.push(await link((await registerTenant(h, name)).session));
  [ana, ben, cleo, dev, eve] = people as [Session, Session, Session, Session, Session];
  await connectPair(ana, ben);
  await connectPair(ana, cleo);
  expect(
    (
      await api(h, 'PUT', `/v1/network/follows/user/${ana.user.userId}`, {
        token: dev.accessToken,
      })
    ).status,
  ).toBe(204);
}, 90_000);

afterAll(async () => {
  await h?.close();
});

describe('status kinds and rings', () => {
  it('posts a voice status that others can play, with the right ring', async () => {
    // A tiny "recording" as a recorder would label it, codec parameters and all.
    const id = await upload(ana, 'voice.webm', 'audio/webm;codecs=opus', Buffer.alloc(2048, 7));
    const s = await post(ana, {
      kind: 'audio',
      attachmentId: id,
      durationMs: 4200,
      text: 'Quick update',
      background: 'aurora',
    });
    expect(s.status).toBe(201);
    expect(s.body).toMatchObject({ kind: 'audio', private: false, background: 'aurora' });
    expect(s.body.media).toMatchObject({ mimeType: 'audio/webm', durationMs: 4200 });

    const benFeed = await feed(ben);
    const p = benFeed.people.find((x) => x.person.userId === ana.user.userId)!;
    expect(p.ring).toBe('audio');
    expect(p.unseen).toBe(1);
    // The media link works for Ben and is served inline so it plays.
    const media = p.statuses[0]!.media!;
    const res = await fetch(media.url.startsWith('http') ? media.url : h.url + media.url);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/webm');

    // A photo uploaded as a voice status is refused.
    const img = await upload(ana, 'p.png', 'image/png', Buffer.alloc(512, 1));
    const wrong = await post(ana, { kind: 'audio', attachmentId: img });
    expect(wrong.status).toBe(400);

    // Adding a text status makes the ring "mixed" for Ben.
    await post(ana, { kind: 'text', text: 'Two kinds now', font: 'serif' });
    const again = (await feed(ben)).people.find((x) => x.person.userId === ana.user.userId)!;
    expect(again.ring).toBe('mixed');
    expect(again.statuses.at(-1)).toMatchObject({ font: 'serif' });
  });

  it('moves people you have fully seen behind people with something new', async () => {
    // Cleo posts too; Ben is connected to Cleo? No — connect them so Ben sees both.
    await connectPair(ben, cleo);
    await post(cleo, { kind: 'text', text: 'Cleo here' });
    let order = (await feed(ben)).people.map((p) => p.person.userId);
    // Newest first among unseen: Cleo just posted.
    expect(order[0]).toBe(cleo.user.userId);
    // Ben watches everything Cleo posted: Cleo moves back behind Ana.
    for (const s of (await feed(ben)).people.find((p) => p.person.userId === cleo.user.userId)!
      .statuses)
      await api(h, 'PUT', `/v1/network/statuses/${s.statusId}/view`, { token: ben.accessToken });
    order = (await feed(ben)).people.map((p) => p.person.userId);
    expect(order).toEqual([ana.user.userId, cleo.user.userId]);
  });
});

describe('private audiences', () => {
  it('custom groups and "except" are enforced on feed, single reads, media and notifications', async () => {
    const list = await api<StatusList>(h, 'POST', '/v1/network/status-lists', {
      token: ana.accessToken,
      // Eve is not a connection or follower: silently left out.
      body: {
        clientListId: uuidv7(),
        name: 'Close friends',
        userIds: [ben.user.userId, eve.user.userId],
      },
    });
    expect(list.status).toBe(201);
    expect(list.body.members.map((m) => m.userId)).toEqual([ben.user.userId]);

    const photo = await upload(ana, 'secret.png', 'image/png', Buffer.alloc(1024, 3));
    const secret = await post(ana, {
      kind: 'image',
      attachmentId: photo,
      text: 'Only close friends',
      audience: 'lists',
      listIds: [list.body.listId],
    });
    expect(secret.status).toBe(201);
    expect(secret.body.private).toBe(true);
    expect(secret.body.audienceDetail).toEqual({
      listNames: ['Close friends'],
      userCount: 1,
      exceptCount: 0,
    });

    // Ben sees it with the private ring; Cleo, Dev and Eve don't see it anywhere.
    const benP = (await feed(ben)).people.find((x) => x.person.userId === ana.user.userId)!;
    expect(benP.ring).toBe('private');
    for (const s of [cleo, dev, eve]) {
      const f = await feed(s);
      expect(
        f.people.flatMap((p) => p.statuses).some((x) => x.statusId === secret.body.statusId),
      ).toBe(false);
      for (const path of ['', '/comments'])
        expect(
          (
            await api(h, 'GET', `/v1/network/statuses/${secret.body.statusId}${path}`, {
              token: s.accessToken,
            })
          ).status,
        ).toBe(404);
      expect(
        (
          await api(h, 'PUT', `/v1/network/statuses/${secret.body.statusId}/like`, {
            token: s.accessToken,
          })
        ).status,
      ).toBe(404);
    }
    // Notifications: Ben was told; Cleo and Dev were not.
    expect((await notes(ben)).some((n) => n.statusId === secret.body.statusId)).toBe(true);
    expect((await notes(cleo)).some((n) => n.statusId === secret.body.statusId)).toBe(false);
    expect((await notes(dev)).some((n) => n.statusId === secret.body.statusId)).toBe(false);
    // Never on the public page.
    const handle = (
      await api<{ handle: string }>(h, 'GET', '/v1/network/me', { token: ana.accessToken })
    ).body.handle;
    const pub = await api<{ statuses: NetworkStatus[] }>(
      h,
      'GET',
      `/v1/network/public/profiles/${handle}`,
    );
    expect((pub.body.statuses ?? []).some((x) => x.statusId === secret.body.statusId)).toBe(false);

    // "Everyone except Cleo": Ben yes, Cleo no, Dev (follower only) no.
    const exc = await post(ana, {
      kind: 'text',
      text: 'Surprise party planning',
      audience: 'except',
      exceptUserIds: [cleo.user.userId],
    });
    expect(exc.status).toBe(201);
    expect(exc.body.private).toBe(false);
    const sees = async (s: Session) =>
      (await api(h, 'GET', `/v1/network/statuses/${exc.body.statusId}`, { token: s.accessToken }))
        .status;
    expect(await sees(ben)).toBe(200);
    expect(await sees(cleo)).toBe(404);
    expect(await sees(dev)).toBe(404);

    // Once deleted, the media link stops working even before it expires.
    const benSecret = benP.statuses.find((x) => x.statusId === secret.body.statusId)!;
    const url = benSecret.media!.url.startsWith('http')
      ? benSecret.media!.url
      : h.url + benSecret.media!.url;
    expect((await fetch(url)).status).toBe(200);
    await api(h, 'DELETE', `/v1/network/statuses/${secret.body.statusId}`, {
      token: ana.accessToken,
    });
    expect((await fetch(url)).status).not.toBe(200);
    expect((await notes(ben)).some((n) => n.statusId === secret.body.statusId)).toBe(false);
  });

  it('blocking hides statuses both ways', async () => {
    const s = await post(ana, { kind: 'text', text: 'Before the block' });
    await api(h, 'PUT', `/v1/network/blocks/${ana.user.userId}`, { token: cleo.accessToken });
    const r = await api(h, 'GET', `/v1/network/statuses/${s.body.statusId}`, {
      token: cleo.accessToken,
    });
    expect(r.status).toBe(404);
    expect((await feed(cleo)).people.some((p) => p.person.userId === ana.user.userId)).toBe(false);
  });
});

describe('engagement', () => {
  it('likes, reactions, comments and the viewer list', async () => {
    const s = (await post(ana, { kind: 'text', text: 'Launch day 🚀', background: 'candy' })).body;

    const liked = await api<NetworkStatus>(h, 'PUT', `/v1/network/statuses/${s.statusId}/like`, {
      token: ben.accessToken,
    });
    expect(liked.status).toBe(200);
    expect(liked.body).toMatchObject({ likedByMe: true, viewedByMe: true, likeCount: null });

    const reacted = await api<NetworkStatus>(
      h,
      'PUT',
      `/v1/network/statuses/${s.statusId}/reaction`,
      { token: ben.accessToken, body: { emoji: '🔥' } },
    );
    expect(reacted.body.myReaction).toBe('🔥');
    const bad = await api(h, 'PUT', `/v1/network/statuses/${s.statusId}/reaction`, {
      token: ben.accessToken,
      body: { emoji: 'lol' },
    });
    expect(bad.status).toBe(400);
    // The author can't like their own.
    expect(
      (await api(h, 'PUT', `/v1/network/statuses/${s.statusId}/like`, { token: ana.accessToken }))
        .status,
    ).toBe(400);

    const c = await api<StatusComment>(h, 'POST', `/v1/network/statuses/${s.statusId}/comments`, {
      token: ben.accessToken,
      body: { clientCommentId: uuidv7(), text: 'Congrats!' },
    });
    expect(c.status).toBe(201);

    // Ana's view of it: counts, reactions, comment count, viewers with like + reaction.
    const mine = (await feed(ana)).mine.find((x) => x.statusId === s.statusId)!;
    expect(mine).toMatchObject({
      viewCount: 1,
      likeCount: 1,
      reactions: [{ emoji: '🔥', count: 1 }],
      commentCount: 1,
    });
    const viewers = await api<StatusViewerEntry[]>(
      h,
      'GET',
      `/v1/network/statuses/${s.statusId}/viewers`,
      { token: ana.accessToken },
    );
    expect(viewers.body).toEqual([expect.objectContaining({ liked: true, reaction: '🔥' })]);
    // Only the author sees the viewer list.
    expect(
      (
        await api(h, 'GET', `/v1/network/statuses/${s.statusId}/viewers`, {
          token: ben.accessToken,
        })
      ).status,
    ).toBe(404);

    // Ana was notified once for like+reaction (the reaction replaced the like) and once for the comment.
    const n = (await notes(ana)).filter((x) => x.statusId === s.statusId);
    expect(n.map((x) => x.kind).sort()).toEqual(['status_comment', 'status_like']);
    expect(n.find((x) => x.kind === 'status_like')!.preview).toContain('🔥');

    // Ana answers: Ben hears about it. Ana deletes Ben's comment (it's on her status).
    await api(h, 'POST', `/v1/network/statuses/${s.statusId}/comments`, {
      token: ana.accessToken,
      body: { clientCommentId: uuidv7(), text: 'Thank you!' },
    });
    expect((await notes(ben)).some((x) => x.kind === 'status_comment')).toBe(true);
    const del = await api(
      h,
      'DELETE',
      `/v1/network/statuses/${s.statusId}/comments/${c.body.commentId}`,
      { token: ana.accessToken },
    );
    expect(del.status).toBe(204);
    const left = await api<StatusComment[]>(
      h,
      'GET',
      `/v1/network/statuses/${s.statusId}/comments`,
      {
        token: ben.accessToken,
      },
    );
    expect(left.body.map((x) => x.text)).toEqual(['Thank you!']);

    // Turning comments off stops new ones.
    await api(h, 'PATCH', `/v1/network/statuses/${s.statusId}`, {
      token: ana.accessToken,
      body: { allowComments: false },
    });
    expect(
      (
        await api(h, 'POST', `/v1/network/statuses/${s.statusId}/comments`, {
          token: ben.accessToken,
          body: { clientCommentId: uuidv7(), text: 'More!' },
        })
      ).status,
    ).toBe(403);

    // Unlike and un-react: the notification goes away.
    await api(h, 'DELETE', `/v1/network/statuses/${s.statusId}/like`, { token: ben.accessToken });
    await api(h, 'DELETE', `/v1/network/statuses/${s.statusId}/reaction`, {
      token: ben.accessToken,
    });
    expect(
      (await notes(ana)).some((x) => x.kind === 'status_like' && x.statusId === s.statusId),
    ).toBe(false);
  });

  it('shares only with people who can see the status', async () => {
    const s = (await post(ana, { kind: 'text', text: 'Hiring two moderators' })).body;
    // Ben shares with Ana's... Ben can only DM his connections: Ana and (earlier) Cleo.
    const r = await api<{ sent: string[]; skipped: string[] }>(
      h,
      'POST',
      `/v1/network/statuses/${s.statusId}/share`,
      {
        token: ben.accessToken,
        body: { ...act(), userIds: [ana.user.userId, eve.user.userId] },
      },
    );
    expect(r.status).toBe(200);
    expect(r.body.sent).toEqual([ana.user.userId]);
    expect(r.body.skipped).toEqual([eve.user.userId]);
    await api(h, 'PATCH', `/v1/network/statuses/${s.statusId}`, {
      token: ana.accessToken,
      body: { allowSharing: false },
    });
    const off = await api(h, 'POST', `/v1/network/statuses/${s.statusId}/share`, {
      token: ben.accessToken,
      body: { ...act(), userIds: [ana.user.userId] },
    });
    expect(off.status).toBe(403);
  });
});

describe('avatar sticker replies', () => {
  it('replies to a status with an avatar sticker', async () => {
    const s = (await post(ana, { kind: 'text', text: 'Sticker reply test' })).body;
    const c = await api<StatusComment>(h, 'POST', `/v1/network/statuses/${s.statusId}/comments`, {
      token: ben.accessToken,
      body: {
        clientCommentId: uuidv7(),
        text: 'x',
        avatarSticker: { sticker: 'love', look: AVATAR_STARTERS[0]!.spec },
      },
    });
    expect(c.status).toBe(201);
    expect(c.body.avatarSticker?.sticker).toBe('love');
    expect(c.body.text).toContain('Love it');
    const list = await api<StatusComment[]>(
      h,
      'GET',
      `/v1/network/statuses/${s.statusId}/comments`,
      {
        token: ana.accessToken,
      },
    );
    expect(list.body.find((x) => x.commentId === c.body.commentId)?.avatarSticker?.sticker).toBe(
      'love',
    );
  });
});
