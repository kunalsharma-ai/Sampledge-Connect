import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { SignJWT, decodeJwt, jwtVerify } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_LIVE_SETTINGS,
  uuidv7,
  type CreateLiveRequest,
  type LiveComment,
  type LiveCommentPage,
  type LiveConsoleView,
  type LiveJoin,
  type LiveMinePage,
  type LivePage,
  type LiveSettings,
  type LiveSetup,
  type LiveSummary,
  type LiveView,
  type LiveViewer,
  type NotificationPage,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { LiveService } from '../src/live/live.service.js';
import {
  api,
  connect,
  device,
  grantPlatformRole,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

/** VibeLive (docs/vibelive.md), against a stand-in for the media server. */
const KEY = 'sampledge';
const SECRET = 'test-secret-test-secret-test-secret-1234';
const enc = new TextEncoder();

interface Someone {
  identity: string;
  sid: string;
  tracks: { sid: string; source: string }[];
}
/** LiveKit's room service: signed requests only, and the test decides who is connected. */
function fakeSfu() {
  const rooms = new Map<string, Someone[]>();
  const state = { down: false };
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const method = req.url!.split('/').pop()!;
      if (state.down) return void res.writeHead(500).end('{}');
      try {
        await jwtVerify((req.headers.authorization ?? '').slice(7), enc.encode(SECRET));
      } catch {
        return void res.writeHead(401).end('{}');
      }
      const b = JSON.parse(raw || '{}');
      res.setHeader('content-type', 'application/json');
      const room = rooms.get(b.room);
      if (method === 'CreateRoom') rooms.set(b.name, rooms.get(b.name) ?? []);
      if (method === 'DeleteRoom') rooms.delete(b.room);
      if (method === 'ListParticipants' || method === 'GetParticipant') {
        const p = room?.find((x) => x.identity === b.identity);
        if (!room || (method === 'GetParticipant' && !p))
          return void res.writeHead(404).end('{"code":"not_found"}');
        return void res.end(
          JSON.stringify(method === 'GetParticipant' ? p : { participants: room }),
        );
      }
      if (method === 'RemoveParticipant' && room)
        rooms.set(
          b.room,
          room.filter((x) => x.identity !== b.identity),
        );
      res.end('{}');
    });
  });
  return { server, rooms, state };
}

let h: Harness;
let sfu: ReturnType<typeof fakeSfu>;
let host: Session;
let fan: Session; // connected with the host
let mate: Session; // same organization, not connected
let stranger: Session; // another organization
let other: Session; // another organization, hosts too
let ops: Session;
const sockets: ClientSocket[] = [];

const link = async (s: Session) =>
  (
    await api<Session>(h, 'POST', '/v1/network/link', {
      token: s.accessToken,
      body: { device: device() },
    })
  ).body;
async function connectPair(a: Session, b: Session) {
  const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
    token: a.accessToken,
    body: { clientActionId: uuidv7(), toUserId: b.user.userId, circle: 'business' },
  });
  await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
    token: b.accessToken,
    body: { clientActionId: uuidv7(), accept: true, circle: 'business' },
  });
}
type Err = { error: { code: string; message: string; details?: { liveId?: string } } };
const call = <T = Err>(s: Session, method: string, path = '', body?: unknown) =>
  api<T>(h, method, `/v1/network/live${path}`, {
    token: s.accessToken,
    ...(body === undefined ? {} : { body }),
  });
const make = (over: Partial<CreateLiveRequest> = {}): CreateLiveRequest => ({
  clientLiveId: randomUUID(),
  title: 'Morning show',
  category: 'social',
  audience: 'public',
  ...over,
});

/** What the media server does when somebody uses their ticket, webhook included. */
async function hook(event: string, room: string, p: { identity: string; sid: string }) {
  const body = JSON.stringify({ event, room: { name: room }, participant: p });
  const auth = await new SignJWT({ sha256: createHash('sha256').update(body).digest('base64') })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(KEY)
    .setExpirationTime('5m')
    .sign(enc.encode(SECRET));
  const r = await fetch(`${h.url}/v1/calls/livekit/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/webhook+json', authorization: auth },
    body,
  });
  expect(r.status).toBe(200);
}
let n = 0;
async function use(token: string, publish = false) {
  const t = decodeJwt(token) as { sub: string; video: { room: string } };
  const p: Someone = {
    identity: t.sub,
    sid: `PA_${++n}`,
    tracks: publish ? [{ sid: `TR_${n}`, source: 'CAMERA' }] : [],
  };
  const room = t.video.room;
  sfu.rooms.set(room, [...(sfu.rooms.get(room) ?? []).filter((x) => x.identity !== p.identity), p]);
  await hook('participant_joined', room, p);
  return {
    ...p,
    room,
    async leave(tell = true) {
      sfu.rooms.set(
        room,
        (sfu.rooms.get(room) ?? []).filter((x) => x.sid !== p.sid),
      );
      if (tell) await hook('participant_left', room, p);
    },
  };
}
async function goLive(s: Session, over: Partial<CreateLiveRequest> = {}) {
  const r = await call<LiveJoin>(s, 'POST', '', make(over));
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  const id = r.body.live.liveId;
  const cam = await use(r.body.join.token, true);
  const on = await call<LiveView>(s, 'POST', `/${id}/start`);
  if (on.status !== 200) throw new Error(JSON.stringify(on.body));
  return { id, cam };
}
const watch = async (s: Session, id: string) =>
  use((await call<LiveJoin>(s, 'POST', `/${id}/join`)).body.join.token);
const end = (s: Session, id: string) =>
  call<{ summary: LiveSummary }>(s, 'POST', `/${id}/end`).then((r) => r.body.summary);
const sweep = (now?: Date) => h.app.get(LiveService).sweep(now);
const seen = async (s: Session, id: string) =>
  (await call<LivePage>(s, 'GET')).body.items.some((l) => l.liveId === id);
const socket = async (s: Session) => {
  const c = await connect(h, s.accessToken);
  sockets.push(c);
  return c;
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const say = (s: Session, id: string, text: string, replyTo: string | null = null) =>
  call<LiveComment & Err>(s, 'POST', `/${id}/comments`, {
    clientCommentId: randomUUID(),
    text,
    replyTo,
  });

beforeAll(async () => {
  sfu = fakeSfu();
  await new Promise<void>((r) => sfu.server.listen(0, '127.0.0.1', r));
  h = await startHarness({
    LIVEKIT_PUBLIC_URL: 'ws://rtc.example.test',
    LIVEKIT_API_URL: `http://127.0.0.1:${(sfu.server.address() as { port: number }).port}`,
    LIVEKIT_API_KEY: KEY,
    LIVEKIT_API_SECRET: SECRET,
  });
  const a = await registerTenant(h, 'Acme Research');
  const b = await registerTenant(h, 'Globex Panels');
  const work = await inviteAndLogin(h, a.session, a.slug, 'Fan Work');
  const mateWork = await inviteAndLogin(h, a.session, a.slug, 'Mate Work');
  const otherWork = await inviteAndLogin(h, b.session, b.slug, 'Other Host');
  host = await link(a.session);
  fan = await link(work);
  mate = await link(mateWork);
  stranger = await link(b.session);
  other = await link(otherWork);
  await connectPair(host, fan);
  const o = await registerTenant(h, 'Platform Ops');
  ops = await grantPlatformRole(h, o.session, 'admin');
});
afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await h.close();
  sfu.server.close();
});

describe('going live', () => {
  it('says what the host may do, and is not there on the work side', async () => {
    const s = (await call<LiveSetup>(host, 'GET', '/setup')).body;
    expect(s).toMatchObject({ canGoLive: true, reason: null, current: null, maxViewers: 200 });
    expect(s.qualities).toEqual(['480p', '720p']);
    expect((await call(ops, 'GET', '/setup')).status).toBe(403);
    expect((await call(ops, 'GET')).status).toBe(403);
    expect((await api(h, 'GET', '/v1/network/live')).status).toBe(401);
  });

  it('is on air only once the server has the picture, and tells the right people', async () => {
    const req = make({ title: 'First show' });
    const r = await call<LiveJoin>(host, 'POST', '', req);
    expect(r.status).toBe(201);
    const id = r.body.live.liveId;
    const { payload } = await jwtVerify(r.body.join.token, enc.encode(SECRET));
    expect(payload.sub).toBe(host.user.userId);
    expect(payload.video).toMatchObject({
      canPublishSources: ['camera', 'microphone'],
      canPublishData: false,
    });
    // The same request again (a lost answer) is the same broadcast.
    expect((await call<LiveJoin>(host, 'POST', '', req)).body.live.liveId).toBe(id);
    // A second one isn't possible, and says which one is open.
    const second = await call(host, 'POST', '', make());
    expect(second.status).toBe(409);
    expect(second.body.error.details?.liveId).toBe(id);

    expect((await call(host, 'POST', `/${id}/start`)).status).toBe(409);
    expect(await seen(fan, id)).toBe(false);
    expect((await call(fan, 'GET', `/${id}`)).status).toBe(404);

    const fanSocket = await socket(fan);
    const bell = nextEvent(fanSocket, 'notification:new');
    await use(r.body.join.token, true);
    expect((await call<LiveView>(host, 'POST', `/${id}/start`)).body.state).toBe('live');
    expect(await bell).toMatchObject({ kind: 'live_started', liveId: id, preview: 'First show' });
    expect(await seen(fan, id)).toBe(true);
    expect(await seen(stranger, id)).toBe(true);
    const inbox = (
      await api<NotificationPage>(h, 'GET', '/v1/notifications', { token: stranger.accessToken })
    ).body;
    expect(inbox.items.some((x) => x.kind === 'live_started')).toBe(false);
    await end(host, id);
    expect(await seen(fan, id)).toBe(false);
  });

  it('gives a place back when it never went on air', async () => {
    const r = await call<LiveJoin>(host, 'POST', '', make());
    const id = r.body.live.liveId;
    await sweep(new Date(Date.now() + 11 * 60_000));
    expect((await call(host, 'GET', `/${id}`)).status).toBe(404);
    expect((await call<LiveSetup>(host, 'GET', '/setup')).body.current).toBeNull();
  });
});

describe('who may watch', () => {
  it('keeps every audience to its people, in lists and by link', async () => {
    const club = (
      await api<{ communityId: string }>(h, 'POST', '/v1/network/communities', {
        token: host.accessToken,
        body: { clientActionId: uuidv7(), name: 'Weekend club', visibility: 'public' },
      })
    ).body.communityId;
    await api(h, 'POST', `/v1/network/communities/${club}/join`, {
      token: fan.accessToken,
      body: { clientActionId: uuidv7() },
    });
    const groups = (await call<LiveSetup>(host, 'GET', '/setup')).body.groups;
    expect(groups[0]?.name).toMatch(/^Weekend club · /);
    const group = groups[0]!.groupId;
    const cases: [Partial<CreateLiveRequest>, Record<'fan' | 'mate' | 'stranger', boolean>][] = [
      [{ audience: 'public' }, { fan: true, mate: true, stranger: true }],
      [{ audience: 'followers' }, { fan: true, mate: false, stranger: false }],
      [{ audience: 'connections' }, { fan: true, mate: false, stranger: false }],
      [{ audience: 'colleagues' }, { fan: true, mate: true, stranger: false }],
      [
        { audience: 'group', groupId: group },
        { fan: true, mate: false, stranger: false },
      ],
      [
        { audience: 'private', invitedUserIds: [mate.user.userId] },
        { fan: false, mate: true, stranger: false },
      ],
    ];
    const who = { fan, mate, stranger };
    for (const [over, want] of cases) {
      const { id } = await goLive(host, over);
      for (const [name, yes] of Object.entries(want) as [keyof typeof who, boolean][]) {
        const label = `${over.audience} ${name}`;
        expect([label, await seen(who[name], id)]).toEqual([label, yes]);
        const status = yes ? 200 : 404;
        for (const [m, p] of [
          ['GET', ''],
          ['POST', '/join'],
          ['GET', '/comments'],
        ] as const)
          expect([label, (await call(who[name], m, `/${id}${p}`)).status]).toEqual([label, status]);
      }
      await end(host, id);
    }
  });

  it('refuses groups the host is not in and inviting strangers', async () => {
    expect(
      (await call(host, 'POST', '', make({ audience: 'group', groupId: 'nope' }))).status,
    ).toBe(404);
    const r = await call(
      host,
      'POST',
      '',
      make({ audience: 'private', invitedUserIds: [stranger.user.userId] }),
    );
    expect(r.status).toBe(400);
    expect((await call<LiveSetup>(host, 'GET', '/setup')).body.current).toBeNull();
  });

  it('gives viewers a ticket that can only watch, and only the host has host controls', async () => {
    const { id } = await goLive(host);
    const j = (await call<LiveJoin>(stranger, 'POST', `/${id}/join`)).body;
    expect((decodeJwt(j.join.token) as { video: object }).video).toMatchObject({
      hidden: true,
      canPublish: false,
      canPublishData: false,
      canSubscribe: true,
    });
    expect(j.live.blockedWords).toBeUndefined();
    for (const [m, p, b] of [
      ['PATCH', '', { paused: true }],
      ['POST', '/end', undefined],
      ['POST', '/start', undefined],
      ['GET', '/summary', undefined],
      ['POST', `/viewers/${fan.user.userId}`, { action: 'remove' }],
      ['DELETE', '', undefined],
    ] as const)
      expect([p, (await call(stranger, m, `/${id}${p}`, b)).status]).toEqual([p, 404]);
    expect((await call(stranger, 'GET', `/${id}/viewers`)).status).toBe(403);
    await end(host, id);
  });
});

describe('counting', () => {
  it('counts people, not devices, from the media server only', async () => {
    const { id } = await goLive(host);
    const fanSocket = await socket(fan);
    const ack = await fanSocket.emitWithAck('live:enter', { liveId: id });
    expect(ack.ok).toBe(true);
    const viewersNow = async () => (await call<LiveView>(host, 'GET', `/${id}`)).body.viewers;
    // Opening the page isn't watching.
    expect(await viewersNow()).toBe(0);
    const told = nextEvent(fanSocket, 'live:viewers');
    const a = await watch(fan, id);
    const b = await watch(fan, id);
    const c = await watch(stranger, id);
    expect(await told).toEqual({ liveId: id, viewers: 2 });
    await a.leave();
    await wait(1100);
    expect(await viewersNow()).toBe(2);
    await b.leave();
    await wait(1100);
    expect(await viewersNow()).toBe(1);
    // A lost webhook is put right by the sweep; so is one that never came.
    await c.leave(false);
    await sweep();
    expect(await viewersNow()).toBe(0);
    sfu.rooms
      .get(c.room)!
      .push({ identity: `${mate.user.userId}~aaaa`, sid: 'PA_silent', tracks: [] });
    await sweep();
    expect(await viewersNow()).toBe(1);
    // The media server not answering changes nothing.
    sfu.state.down = true;
    await sweep();
    sfu.state.down = false;
    expect(await viewersNow()).toBe(1);

    const list = (await call<{ viewers: LiveViewer[] }>(host, 'GET', `/${id}/viewers`)).body;
    expect(list.viewers).toHaveLength(3);
    const s = await end(host, id);
    expect(s).toMatchObject({ uniqueViewers: 3, peakViewers: 2, endReason: 'host' });
    expect(s.watchSeconds).toBeGreaterThanOrEqual(1);
  });

  it('is full at the limit', async () => {
    const { id } = await goLive(host);
    await h.app
      .get(TenantDb)
      .raw.collection('live_sessions')
      .updateOne({ _id: id as never }, { $set: { maxViewers: 1 } });
    await watch(fan, id);
    expect((await call(stranger, 'POST', `/${id}/join`)).status).toBe(409);
    // Their own second device still gets in.
    expect((await call(fan, 'POST', `/${id}/join`)).status).toBe(200);
    await end(host, id);
  });
});

describe('comments and reactions', () => {
  it('reach everyone watching, once, and can be replied to, pinned and deleted', async () => {
    const { id } = await goLive(host);
    const fs = await socket(fan);
    await fs.emitWithAck('live:enter', { liveId: id });
    const got = nextEvent(fs, 'live:comments');
    const body = { clientCommentId: randomUUID(), text: 'Hello from far away' };
    const one = (await call<LiveComment>(stranger, 'POST', `/${id}/comments`, body)).body;
    const twice = (await call<LiveComment>(stranger, 'POST', `/${id}/comments`, body)).body;
    expect(twice.commentId).toBe(one.commentId);
    expect((await got).comments).toHaveLength(1);
    const reply = (await say(host, id, 'Welcome!', one.commentId)).body;
    expect(reply).toMatchObject({ isHost: true, replyTo: { commentId: one.commentId } });

    expect(
      (await call<LiveView>(host, 'PATCH', `/${id}`, { pinnedCommentId: one.commentId })).body
        .pinned?.text,
    ).toBe('Hello from far away');
    expect((await call(fan, 'DELETE', `/${id}/comments/${one.commentId}`)).status).toBe(403);
    const gone = nextEvent(fs, 'live:comment_removed');
    expect((await call(host, 'DELETE', `/${id}/comments/${one.commentId}`)).status).toBe(204);
    expect((await gone).commentIds).toEqual([one.commentId]);
    expect((await call<LiveView>(fan, 'GET', `/${id}`)).body.pinned).toBeNull();
    const page = (await call<LiveCommentPage>(fan, 'GET', `/${id}/comments`)).body;
    expect(page.comments.map((c) => c.text)).toEqual(['Welcome!']);
    expect(await end(host, id)).toMatchObject({ comments: 1, commenters: 1 });
  });

  it('obey the switch, slow mode, blocked words and muting', async () => {
    const { id } = await goLive(host, { slowModeSeconds: 30, blockedWords: ['spoiler'] });
    expect((await say(fan, id, 'Big SPOILER ahead')).status).toBe(422);
    expect((await say(fan, id, 'one')).status).toBe(201);
    const slow = await say(fan, id, 'two');
    expect(slow.status).toBe(429);
    expect((await say(host, id, 'host one')).status).toBe(201);
    expect((await say(host, id, 'host two')).status).toBe(201);

    await call(host, 'PATCH', `/${id}`, { slowModeSeconds: 0 });
    const act = (u: Session, action: string) =>
      call<{ viewers: LiveViewer[] }>(host, 'POST', `/${id}/viewers/${u.user.userId}`, { action });
    expect((await act(fan, 'mute')).body.viewers[0]?.mutedUntil).toBe('forever');
    expect((await say(fan, id, 'three')).status).toBe(403);
    await act(fan, 'unmute');
    expect((await say(fan, id, 'four')).status).toBe(201);
    // Somebody who was never here can't be acted on.
    expect((await act(other, 'remove')).status).toBe(404);
    await call(host, 'PATCH', `/${id}`, { allow: { comments: false } });
    expect((await say(fan, id, 'five')).status).toBe(403);
    // Muted only is not a viewer.
    expect((await end(host, id)).uniqueViewers).toBe(0);
    expect((await say(host, id, 'late')).status).toBe(409);
  });

  it('adds up reactions with a limit for each person', async () => {
    const { id } = await goLive(host);
    const fs = await socket(fan);
    const ss = await socket(stranger);
    await fs.emitWithAck('live:enter', { liveId: id });
    const got = nextEvent(fs, 'live:reactions');
    for (let i = 0; i < 10; i++) fs.emit('live:react', { liveId: id, kind: 'heart', n: 10 });
    fs.emit('live:react', { liveId: id, kind: 'poop', n: 1 });
    // Not in the broadcast, so not counted.
    ss.emit('live:react', { liveId: id, kind: 'wow', n: 1 });
    expect((await got).counts).toEqual({ heart: 10 });
    await call(host, 'PATCH', `/${id}`, { allow: { reactions: false } });
    const s = await end(host, id);
    expect(s.reactions).toEqual({ heart: 10 });
    expect(s.reactionTotal).toBe(10);
  });
});

describe('keeping order', () => {
  it('puts a removed viewer out everywhere until they are let back', async () => {
    const { id } = await goLive(host);
    const fs = await socket(fan);
    await fs.emitWithAck('live:enter', { liveId: id });
    const v = await watch(fan, id);
    const you = nextEvent(fs, 'live:you');
    await call(host, 'POST', `/${id}/viewers/${fan.user.userId}`, { action: 'remove' });
    expect(await you).toMatchObject({ what: 'removed' });
    expect(sfu.rooms.get(v.room)!.some((p) => p.sid === v.sid)).toBe(false);
    expect((await call(fan, 'POST', `/${id}/join`)).status).toBe(403);
    expect((await fs.emitWithAck('live:enter', { liveId: id })).ok).toBe(false);
    expect(await seen(fan, id)).toBe(false);
    // The old ticket opens the door for a moment; they are put out again.
    sfu.rooms.get(v.room)!.push({ identity: v.identity, sid: 'PA_again', tracks: [] });
    await hook('participant_joined', v.room, { identity: v.identity, sid: 'PA_again' });
    expect(sfu.rooms.get(v.room)!.some((p) => p.sid === 'PA_again')).toBe(false);
    await call(host, 'POST', `/${id}/viewers/${fan.user.userId}`, { action: 'let_back' });
    expect((await call(fan, 'POST', `/${id}/join`)).status).toBe(200);

    const s = await watch(stranger, id);
    await call(host, 'POST', `/${id}/viewers/${stranger.user.userId}`, { action: 'block' });
    expect(sfu.rooms.get(s.room)!.some((p) => p.sid === s.sid)).toBe(false);
    expect((await call(stranger, 'GET', `/${id}`)).status).toBe(404);
    await end(host, id);
    await api(h, 'DELETE', `/v1/network/blocks/${stranger.user.userId}`, {
      token: host.accessToken,
    });
  });

  it('waits for a host whose connection dropped, then ends', async () => {
    const { id, cam } = await goLive(host);
    await cam.leave();
    expect((await call<LiveView>(fan, 'GET', `/${id}`)).body.hostAwayUntil).toBeTruthy();
    const back = (await call<LiveJoin>(host, 'POST', `/${id}/join`)).body;
    const again = await use(back.join.token, true);
    expect((await call<LiveView>(fan, 'GET', `/${id}`)).body.hostAwayUntil).toBeNull();
    await again.leave();
    await sweep(new Date(Date.now() + 60_000));
    expect((await call<LiveView>(fan, 'GET', `/${id}`)).body.state).toBe('live');
    await sweep(new Date(Date.now() + 100_000));
    const s = (await call<LiveSummary>(host, 'GET', `/${id}/summary`)).body;
    expect(s.endReason).toBe('host_lost');
  });

  it('ends at the time limit, erases old comments and lets the host delete it', async () => {
    const { id } = await goLive(host);
    await say(fan, id, 'hi');
    await sweep(new Date(Date.now() + 121 * 60_000));
    const mine = (await call<LiveMinePage>(host, 'GET', '/mine')).body.items;
    expect(mine[0]).toMatchObject({ liveId: id, endReason: 'time_limit', comments: 1 });
    await sweep(new Date(Date.now() + 40 * 86_400_000));
    expect((await call<LiveCommentPage>(host, 'GET', `/${id}/comments`)).body.comments).toEqual([]);
    expect((await call(fan, 'DELETE', `/${id}`)).status).toBe(404);
    expect((await call(host, 'DELETE', `/${id}`)).status).toBe(204);
    expect((await call(host, 'GET', `/${id}`)).status).toBe(404);
  });

  it('shows pictures of a broadcast only to people who may watch it', async () => {
    const { id } = await goLive(host, { audience: 'connections' });
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const send = (s: Session, what: string, data: Buffer) =>
      fetch(`${h.url}/v1/network/live/${id}/${what}`, {
        method: 'PUT',
        headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'image/png' },
        body: new Uint8Array(data),
      }).then((r) => r.status);
    const load = (s: Session, what: string) =>
      fetch(`${h.url}/v1/network/live/${id}/${what}`, {
        headers: { authorization: `Bearer ${s.accessToken}` },
      });
    expect(await send(host, 'thumb', Buffer.from('<svg/>'))).toBe(400);
    expect(await send(fan, 'thumb', png)).toBe(404);
    expect(await send(host, 'thumb', png)).toBe(204);
    expect(await send(host, 'cover', png)).toBe(200);
    for (const what of ['thumb', 'cover']) {
      const ok = await load(fan, what);
      expect(ok.headers.get('content-type')).toBe('image/png');
      expect(Buffer.from(await ok.arrayBuffer()).equals(png)).toBe(true);
      expect((await load(stranger, what)).status).toBe(404);
    }
    await end(host, id);
  });
});

describe('the Console', () => {
  const desk = <T = LiveConsoleView & Err>(s: Session, method: string, path = '', body?: unknown) =>
    api<T>(h, method, `/v1/platform/live${path}`, {
      token: s.accessToken,
      ...(body === undefined ? {} : { body }),
    });
  const save = async (over: Partial<LiveSettings>) => {
    const r = await desk(ops, 'PUT', '/settings', { ...DEFAULT_LIVE_SETTINGS, ...over });
    expect(r.status).toBe(200);
  };

  it('is for the SampConnect team only', async () => {
    expect((await desk(host, 'GET')).status).toBe(403);
    expect((await desk(host, 'PUT', '/settings', DEFAULT_LIVE_SETTINGS)).status).toBe(403);
  });

  it('sets limits that the server holds everyone to', async () => {
    await save({ maxConcurrent: 1, publicAllowed: false, maxQuality: '480p' });
    const { id } = await goLive(host, { audience: 'followers', quality: '480p' });
    const pub = await call(other, 'POST', '', make({ quality: '480p' }));
    expect(pub.status).toBe(403);
    const hd = await call(other, 'POST', '', make({ audience: 'followers', quality: '720p' }));
    expect(hd.status).toBe(400);
    const full = await call(other, 'POST', '', make({ audience: 'followers', quality: '480p' }));
    expect(full.status).toBe(409);
    expect((await call<LiveSetup>(other, 'GET', '/setup')).body.current).toBeNull();
    await end(host, id);
    await save({ enabled: false });
    expect((await call(other, 'POST', '', make())).status).toBe(403);
    await save({});
  });

  it('stops a broadcast and a broadcaster, in the audit log', async () => {
    const { id } = await goLive(host);
    const report = await api(h, 'POST', '/v1/network/reports', {
      token: fan.accessToken,
      body: { clientActionId: uuidv7(), targetType: 'live', targetId: id, reason: 'spam' },
    });
    expect(report.status).toBeLessThan(300);
    const now = (await desk(ops, 'GET')).body.now;
    expect(now[0]).toMatchObject({ liveId: id, openReports: 1 });
    expect((await desk(ops, 'POST', `/${id}/stop`, { reason: '' })).status).toBe(400);
    expect((await desk(ops, 'POST', `/${id}/stop`, { reason: 'Against the rules' })).status).toBe(
      200,
    );
    expect((await call<LiveSummary>(host, 'GET', `/${id}/summary`)).body.endReason).toBe(
      'moderator',
    );

    const { id: two } = await goLive(host);
    const v = await desk(ops, 'PUT', `/broadcasters/${host.user.userId}`, {
      suspended: true,
      reason: 'Spam',
    });
    expect(v.body.suspended).toHaveLength(1);
    expect((await call<LiveSummary>(host, 'GET', `/${two}/summary`)).status).toBe(200);
    expect((await call(host, 'POST', '', make())).status).toBe(403);
    expect((await call<LiveSetup>(host, 'GET', '/setup')).body.reason).toContain('Spam');
    await desk(ops, 'PUT', `/broadcasters/${host.user.userId}`, { suspended: false });
    expect((await call<LiveSetup>(host, 'GET', '/setup')).body.canGoLive).toBe(true);
    const log = await h.app
      .get(TenantDb)
      .raw.collection('platform_audit')
      .distinct('action', { action: /moderation_live/ });
    expect(log).toHaveLength(4);
  });
});
