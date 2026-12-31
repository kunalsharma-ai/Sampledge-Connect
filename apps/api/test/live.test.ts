import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SignJWT, decodeJwt, jwtVerify } from 'jose';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_LIVE_SETTINGS,
  uuidv7,
  type CreateLiveRequest,
  type LiveAnalytics,
  type LiveComment,
  type LiveCommentPage,
  type LiveCommunityRoom,
  type LiveConsoleView,
  type LiveCreator,
  type LiveDoor,
  type LiveDoorQueue,
  type LiveEvent,
  type LiveEventPage,
  type LiveExplore,
  type LiveJoin,
  type LiveMinePage,
  type LivePage,
  type LivePrefs,
  type LivePulse,
  type LiveQuestion,
  type LiveReplay,
  type LiveReplayPage,
  type LiveReplayUrl,
  type LiveReport,
  type LiveRoomPostPage,
  type LiveSettings,
  type LiveSetup,
  type LiveStageQueue,
  type LiveSummary,
  type LiveView,
  type LiveViewer,
  type NotificationPage,
  type Session,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { nextRoomTime } from '../src/live/live-rooms.service.js';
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
  /** What guests may send now, as the media server was last told. */
  const allowed = new Map<string, string[]>();
  const egress = { file: '', status: 'EGRESS_STARTING', room: '', stops: 0 };
  const egressInfo = () => ({
    egress_id: 'EG_test',
    room_name: egress.room,
    status: egress.status,
    file_results: [{ filename: egress.file, duration: '90000000000', size: '10' }],
  });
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
      if (method === 'UpdateParticipant')
        allowed.set(b.identity, b.permission.can_publish ? b.permission.can_publish_sources : []);
      if (method.endsWith('Egress')) {
        if (method === 'StartRoomCompositeEgress')
          Object.assign(egress, {
            file: b.file_outputs[0].filepath.split('/').pop(),
            room: b.room_name,
            status: 'EGRESS_STARTING',
          });
        if (method === 'StopEgress') {
          egress.stops++;
          egress.status = 'EGRESS_ENDING';
        }
        return void res.end(
          JSON.stringify(method === 'ListEgress' ? { items: [egressInfo()] } : egressInfo()),
        );
      }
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
  return { server, rooms, state, allowed, egress, egressInfo };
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
const spool = mkdtempSync(join(tmpdir(), 'vibelive-'));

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
async function hook(event: string, room: string, p: { identity: string; sid: string } | null) {
  const body = JSON.stringify(
    p
      ? { event, room: { name: room }, participant: p }
      : { event, room: { name: sfu.egressInfo().room_name }, egressInfo: sfu.egressInfo() },
  );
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
    RECORDINGS_SPOOL_DIR: spool,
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
// A test that failed half way doesn't take the next ones with it.
afterEach(async () => {
  const net = h.app.get(LiveService);
  for (const l of await h.app
    .get(TenantDb)
    .raw.collection<{ _id: string; hostId: string }>('live_sessions')
    .find({ open: true })
    .toArray())
    await net.end(
      { tenantId: await net.tenantId(), userId: l.hostId } as Parameters<typeof net.end>[0],
      l._id,
    );
});
afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await h.close();
  sfu.server.close();
});

describe('going live', () => {
  it('says what the host may do, and is not there on the work side', async () => {
    const s = (await call<LiveSetup>(host, 'GET', '/setup')).body;
    expect(s).toMatchObject({ canGoLive: true, reason: null, current: null, maxViewers: 100 });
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
      canPublishSources: ['camera', 'microphone', 'screen_share', 'screen_share_audio'],
      canPublishData: false,
      canSubscribe: true,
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
      ['DELETE', '', undefined],
    ] as const)
      expect([p, (await call(stranger, m, `/${id}${p}`, b)).status]).toEqual([p, 404]);
    expect((await call(stranger, 'GET', `/${id}/viewers`)).status).toBe(403);
    // Moderators may do some of this, so a viewer hears that the host didn't choose them.
    for (const [m, p, b] of [
      ['POST', `/viewers/${fan.user.userId}`, { action: 'remove' }],
      ['PUT', '/layout', { layout: 'auto' }],
      ['POST', '/polls', {}],
      ['GET', '/stage', undefined],
    ] as const)
      expect([p, (await call(stranger, m, `/${id}${p}`, b)).status]).toEqual([p, 403]);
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

const view = async (s: Session, id: string) => (await call<LiveView>(s, 'GET', `/${id}`)).body;
/** Invited, accepted, connected with camera and microphone. */
async function bring(id: string, s: Session, consent = false) {
  await call(host, 'POST', `/${id}/stage/invite`, { userId: s.user.userId });
  const r = await call<LiveJoin>(s, 'POST', `/${id}/stage/join`, { consent });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  return { cam: await use(r.body.join.token, true), token: r.body.join.token };
}
const kinds = async (s: Session) =>
  (
    await api<NotificationPage>(h, 'GET', '/v1/notifications', { token: s.accessToken })
  ).body.items.map((x) => `${x.kind}:${x.preview}`);

describe('on screen together', () => {
  it('lets a viewer ask, the host accept, and only then gives a ticket to send', async () => {
    const { id } = await goLive(host);
    const w = await watch(fan, id);
    expect((await call(fan, 'POST', `/${id}/stage/join`, {})).status).toBe(403);
    expect((await call(fan, 'GET', `/${id}/stage`)).status).toBe(403);
    expect((await call<LiveView>(fan, 'PUT', `/${id}/stage/request`)).body.me.guest).toBe('asked');
    const q = (await call<LiveStageQueue>(host, 'GET', `/${id}/stage`)).body;
    expect(q.asked.map((x) => x.person.userId)).toEqual([fan.user.userId]);
    expect(await kinds(host)).toContain('live_guest_request:Morning show');
    // A stranger to the queue can't accept themselves.
    expect(
      (await call(fan, 'POST', `/${id}/stage/${fan.user.userId}`, { action: 'accept' })).status,
    ).toBe(403);
    await call(host, 'POST', `/${id}/stage/${fan.user.userId}`, { action: 'accept' });
    expect((await view(fan, id)).me.guest).toBe('invited');
    const r = await call<LiveJoin>(fan, 'POST', `/${id}/stage/join`, {});
    expect(r.status).toBe(200);
    expect(decodeJwt(r.body.join.token)).toMatchObject({
      sub: fan.user.userId,
      video: {
        canPublish: true,
        canPublishData: false,
        canPublishSources: ['microphone', 'camera'],
      },
    });
    await w.leave();
    const cam = await use(r.body.join.token, true);
    const v = await view(stranger, id);
    expect(v.stage).toMatchObject([{ person: { userId: fan.user.userId }, mic: true, cam: true }]);

    // Mute, camera off, sharing the screen: kept by the media server.
    await call(host, 'POST', `/${id}/stage/${fan.user.userId}`, { action: 'set', mic: false });
    expect(sfu.allowed.get(fan.user.userId)).toEqual(['CAMERA']);
    await call(host, 'POST', `/${id}/stage/${fan.user.userId}`, {
      action: 'set',
      cam: false,
      screen: true,
    });
    expect(sfu.allowed.get(fan.user.userId)).toEqual(['SCREEN_SHARE', 'SCREEN_SHARE_AUDIO']);
    await call(host, 'POST', `/${id}/stage/${fan.user.userId}`, { action: 'set', screen: false });
    expect(sfu.allowed.get(fan.user.userId)).toEqual([]);

    // A co-host manages guests and the layout, and can't end the broadcast.
    expect((await call(fan, 'PUT', `/${id}/layout`, { layout: 'focus' })).status).toBe(403);
    await call(host, 'POST', `/${id}/stage/${fan.user.userId}`, { action: 'set', cohost: true });
    expect(
      (
        await call<LiveView>(fan, 'PUT', `/${id}/layout`, {
          layout: 'focus',
          focusUserId: fan.user.userId,
        })
      ).body.focusUserId,
    ).toBe(fan.user.userId);
    expect((await call(fan, 'POST', `/${id}/end`)).status).toBe(404);
    expect((await call(fan, 'POST', `/${id}/recording`)).status).toBe(404);

    // Off the screen: out of the room, and the old ticket brings nobody back.
    await call(host, 'POST', `/${id}/stage/${fan.user.userId}`, { action: 'remove' });
    expect((await view(host, id)).stage).toEqual([]);
    expect(sfu.rooms.get(cam.room)?.some((p) => p.identity === fan.user.userId)).toBe(false);
    await use(r.body.join.token, true);
    expect(sfu.rooms.get(cam.room)?.some((p) => p.identity === fan.user.userId)).toBe(false);
    await end(host, id);
  });

  it('has as many places as the Console allows and invites only people the host knows', async () => {
    const { id } = await goLive(host);
    expect(
      (await call(host, 'POST', `/${id}/stage/invite`, { userId: stranger.user.userId })).status,
    ).toBe(400);
    await watch(stranger, id);
    await watch(other, id);
    for (const s of [fan, mate, stranger, other])
      expect(
        (await call(host, 'POST', `/${id}/stage/invite`, { userId: s.user.userId })).status,
      ).toBe(200);
    // Four want in at the same time, three fit.
    const all = await Promise.all(
      [fan, mate, stranger, other].map((s) => call(s, 'POST', `/${id}/stage/join`, {})),
    );
    expect(all.map((r) => r.status).sort()).toEqual([200, 200, 200, 409]);
    expect((await view(host, id)).stage).toHaveLength(3);
    // Whoever never connected loses the place.
    await sweep(new Date(Date.now() + 31_000));
    expect((await view(host, id)).stage).toHaveLength(0);
    await call(host, 'POST', `/${id}/stage/invite`, { userId: fan.user.userId });
    expect((await call<LiveView>(fan, 'POST', `/${id}/stage/decline`)).body.me.guest).toBe('none');
    await end(host, id);
  });

  it('puts a viewer in the spotlight for a while', async () => {
    const { id } = await goLive(host);
    await call(host, 'POST', `/${id}/stage/invite`, { userId: fan.user.userId, seconds: 60 });
    expect((await view(fan, id)).me.spotlightSeconds).toBe(60);
    const r = await call<LiveJoin>(fan, 'POST', `/${id}/stage/join`, {});
    await use(r.body.join.token, true);
    const v = await view(host, id);
    expect(v).toMatchObject({ layout: 'focus', focusUserId: fan.user.userId });
    expect(v.stage[0]!.until).toBeTruthy();
    await sweep(new Date(Date.now() + 61_000));
    expect(await view(host, id)).toMatchObject({ layout: 'auto', focusUserId: null, stage: [] });
    await end(host, id);
  });

  it('gives moderators exactly what the host chose', async () => {
    const { id } = await goLive(host);
    for (const s of [fan, stranger]) await watch(s, id);
    const c = (await say(stranger, id, 'Buy my things')).body.commentId;
    expect((await call(fan, 'DELETE', `/${id}/comments/${c}`)).status).toBe(403);
    await call(host, 'PUT', `/${id}/moderators/${fan.user.userId}`, { rights: ['comments'] });
    expect((await view(fan, id)).me.rights).toEqual(['comments']);
    expect(await kinds(fan)).toContain('live_moderator:Morning show');
    expect((await call(fan, 'DELETE', `/${id}/comments/${c}`)).status).toBe(204);
    const mod = (who: Session, action: string) =>
      call(fan, 'POST', `/${id}/viewers/${who.user.userId}`, { action, minutes: 5 });
    expect((await mod(stranger, 'mute')).status).toBe(200);
    expect((await mod(stranger, 'remove')).status).toBe(403);
    expect((await mod(host, 'mute')).status).toBe(403);
    expect((await call(fan, 'PATCH', `/${id}`, { title: 'Mine now' })).status).toBe(404);
    expect((await call(fan, 'GET', `/${id}/stage`)).status).toBe(403);
    await call(host, 'PUT', `/${id}/moderators/${fan.user.userId}`, { rights: [] });
    expect((await mod(stranger, 'unmute')).status).toBe(403);
    await end(host, id);
  });
});

describe('questions, polls and battles', () => {
  it('collects questions, counts each vote once and hides who asked anonymously', async () => {
    const { id } = await goLive(host);
    for (const s of [fan, stranger]) await watch(s, id);
    const ask = (s: Session, text: string, anonymous = false) =>
      call<LiveQuestion>(s, 'POST', `/${id}/questions`, {
        clientQuestionId: randomUUID(),
        text,
        anonymous,
      }).then((r) => r.body);
    const a = await ask(fan, 'How did you start?', true);
    const b = await ask(stranger, 'What camera is this?');
    const vote = (s: Session, q: string, m = 'PUT') =>
      call<LiveQuestion>(s, m, `/${id}/questions/${q}/vote`);
    expect((await vote(stranger, a.questionId)).body.votes).toBe(1);
    expect((await vote(stranger, a.questionId)).body.votes).toBe(1);
    expect((await vote(stranger, b.questionId)).status).toBe(400);
    expect((await vote(mate, b.questionId)).status).toBe(403); // not watching
    const list = async (s: Session) =>
      (await call<{ questions: LiveQuestion[] }>(s, 'GET', `/${id}/questions`)).body.questions;
    expect((await list(host)).map((q) => [q.text, q.author?.userId ?? null])).toEqual([
      ['How did you start?', null],
      ['What camera is this?', stranger.user.userId],
    ]);
    const act = (s: Session, q: string, body: object) =>
      call(s, 'PATCH', `/${id}/questions/${q}`, body);
    expect((await act(fan, a.questionId, { state: 'answered' })).status).toBe(403);
    await act(host, a.questionId, { state: 'answering' });
    expect((await view(fan, id)).question).toMatchObject({ state: 'answering', author: null });
    await act(host, b.questionId, { state: 'hidden' });
    expect(await list(fan)).toHaveLength(1);
    await act(host, a.questionId, { state: 'answered' });
    expect((await view(fan, id)).question).toBeNull();
    await call(host, 'PATCH', `/${id}`, { allow: { questions: false } });
    expect(
      (
        await call(fan, 'POST', `/${id}/questions`, {
          clientQuestionId: randomUUID(),
          text: 'One more?',
        })
      ).status,
    ).toBe(403);
    await end(host, id);
  });

  it('runs a poll and a quiz, and keeps the right answer until it closes', async () => {
    const { id } = await goLive(host);
    for (const s of [fan, stranger]) await watch(s, id);
    const start = (body: object) =>
      call<LiveView>(host, 'POST', `/${id}/polls`, { clientPollId: randomUUID(), ...body }).then(
        (r) => r.body.poll!,
      );
    const vote = (s: Session, p: string, choices: number[]) =>
      call<LiveView>(s, 'POST', `/${id}/polls/${p}/vote`, { choices });
    const poll = await start({
      question: 'Tea or coffee?',
      options: ['Tea', 'Coffee'],
      seconds: 0,
    });
    expect((await vote(fan, poll.pollId, [0, 1])).status).toBe(400);
    expect((await vote(host, poll.pollId, [0])).status).toBe(403);
    expect((await vote(mate, poll.pollId, [0])).status).toBe(403);
    expect((await vote(fan, poll.pollId, [1])).body).toMatchObject({
      poll: { voters: 1, options: [{ votes: 0 }, { votes: 1 }] },
      me: { poll: { choices: [1] } },
    });
    expect((await vote(fan, poll.pollId, [0])).status).toBe(409);
    expect((await call(fan, 'DELETE', `/${id}/polls`)).status).toBe(403);
    expect((await call<LiveView>(host, 'DELETE', `/${id}/polls`)).body.poll?.open).toBe(false);
    expect((await vote(stranger, poll.pollId, [0])).status).toBe(409);

    const quiz = await start({
      kind: 'quiz',
      question: 'Two plus two?',
      options: ['Three', 'Four'],
      correct: 1,
      seconds: 30,
    });
    expect(quiz.correct).toBeNull();
    await vote(fan, quiz.pollId, [1]);
    await vote(stranger, quiz.pollId, [0]);
    expect((await view(fan, id)).poll?.correct).toBeNull();
    await sweep(new Date(Date.now() + 31_000));
    expect((await view(fan, id)).poll).toMatchObject({
      open: false,
      correct: 1,
      leaders: [{ person: { userId: fan.user.userId }, right: 1 }],
    });
    const s = await end(host, id);
    expect(s.pollVoters).toBe(2);
  });

  it('decides a battle by votes, and a quiz battle by answers', async () => {
    const { id } = await goLive(host);
    for (const s of [stranger, other]) await watch(s, id);
    const start = (body: object) => call<LiveView>(host, 'POST', `/${id}/battle`, body);
    const fight = { userId: fan.user.userId, mode: 'vote', topic: 'Best joke', seconds: 60 };
    expect((await start(fight)).status).toBe(409);
    await bring(id, fan);
    const b = (await start(fight)).body.battle!;
    const vote = (s: Session, who: Session) =>
      call<LiveView>(s, 'POST', `/${id}/battle/${b.battleId}/vote/${who.user.userId}`);
    expect((await vote(fan, fan)).status).toBe(403);
    expect((await vote(stranger, fan)).status).toBe(200);
    expect((await vote(stranger, host)).status).toBe(409);
    await vote(other, fan);
    await sweep(new Date(Date.now() + 61_000));
    expect((await view(fan, id)).battle).toMatchObject({
      open: false,
      winnerId: fan.user.userId,
      sides: [{ votes: 0 }, { votes: 2 }],
    });

    const q = (await start({ ...fight, mode: 'quiz' })).body.battle!;
    expect(JSON.stringify(q)).not.toContain('"right"');
    for (let i = 1; i <= q.round!.of; i++) {
      const l = (await h.app
        .get(TenantDb)
        .raw.collection('live_sessions')
        .findOne({
          _id: id as never,
        }))!;
      const right = l.battle.rounds[i - 1].right as number;
      const answer = (s: Session, choice: number) =>
        call<LiveView>(s, 'POST', `/${id}/battle/${q.battleId}/answer`, { round: i, choice });
      expect((await answer(stranger, right)).status).toBe(403);
      expect((await answer(host, right)).body.battle?.round?.answered).toEqual([host.user.userId]);
      expect((await answer(host, right)).status).toBe(409);
      await answer(fan, (right + 1) % 2);
    }
    const done = (await view(stranger, id)).battle!;
    expect(done).toMatchObject({
      open: false,
      winnerId: host.user.userId,
      sides: [{ points: 5 }, {}],
    });
    const r = await end(host, id).then(() => call<LiveReport>(host, 'GET', `/${id}/report`));
    expect(r.body.battles).toHaveLength(2);
    expect(r.body.summary.guests).toBe(1);
  });
});

describe('planned broadcasts and rooms', () => {
  const plan = (over: object = {}) =>
    call<LiveEvent>(host, 'POST', '/events', {
      clientEventId: randomUUID(),
      title: 'Product talk',
      category: 'webinar',
      audience: 'public',
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      timeZone: 'Asia/Kolkata',
      ...over,
    });

  it('takes registrations, reminds, and lets only registered people watch', async () => {
    expect((await plan({ startsAt: new Date(Date.now() - 1000).toISOString() })).status).toBe(400);
    const e = (await plan({ registration: true, guestIds: [fan.user.userId], calendar: true }))
      .body;
    expect(e).toMatchObject({ state: 'scheduled', isHost: true, me: { calendar: true } });
    const mine = await api<{ items: { title: string }[] }>(
      h,
      'GET',
      `/v1/calendy?from=${e.startsAt.slice(0, 10)}&to=${new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)}`,
      { token: host.accessToken },
    );
    expect(JSON.stringify(mine.body)).toContain('Live: Product talk');
    const going = await call<LiveEvent>(stranger, 'POST', `/events/${e.eventId}/me`, {
      going: true,
      remindMinutes: 30,
    });
    expect(going.body).toMatchObject({ goingCount: 1, me: { going: true, remindMinutes: 30 } });
    expect(
      (await call<LiveEventPage>(stranger, 'GET', '/events?tab=going')).body.items,
    ).toHaveLength(1);
    await sweep(new Date(Date.now() + 31 * 60_000));
    expect(await kinds(stranger)).toContain('live_reminder:Product talk');
    // Only the host changes it, and moving it tells who registered.
    expect((await call(stranger, 'PATCH', `/events/${e.eventId}`, { title: 'x' })).status).toBe(
      404,
    );
    await call(host, 'PATCH', `/events/${e.eventId}`, {
      startsAt: new Date(Date.now() + 7_200_000).toISOString(),
    });
    expect(await kinds(stranger)).toContain('live_event:New time: Product talk');

    const { id } = await goLive(host, { eventId: e.eventId });
    expect(
      (await call<{ what: string; id: string }>(fan, 'GET', `/open/${e.eventId}`)).body,
    ).toEqual({
      what: 'live',
      id,
    });
    expect((await view(fan, id)).me.guest).toBe('invited');
    expect(await kinds(stranger)).toContain('live_started:Morning show');
    expect((await call(other, 'POST', `/${id}/join`)).status).toBe(403);
    expect((await view(other, id)).me.registerFor).toBe(e.eventId);
    expect((await call(stranger, 'POST', `/${id}/join`)).status).toBe(200);
    await call(other, 'POST', `/events/${e.eventId}/me`, { going: true, remindMinutes: null });
    expect((await call(other, 'POST', `/${id}/join`)).status).toBe(200);
    await end(host, id);
    expect((await call<LiveEvent>(host, 'GET', `/events/${e.eventId}`)).body.state).toBe('done');
  });

  it('keeps private plans private, and marks missed and cancelled ones', async () => {
    const e = (await plan({ audience: 'private', invitedUserIds: [fan.user.userId] })).body;
    expect((await call(fan, 'GET', `/events/${e.eventId}`)).status).toBe(200);
    expect((await call(mate, 'GET', `/events/${e.eventId}`)).status).toBe(404);
    expect((await call(mate, 'POST', `/events/${e.eventId}/me`, { going: true })).status).toBe(404);
    expect((await call(mate, 'POST', '', make({ eventId: e.eventId }))).status).toBe(404);
    await sweep(new Date(Date.now() + 4 * 3_600_000));
    expect((await call<LiveEvent>(host, 'GET', `/events/${e.eventId}`)).body.state).toBe('missed');
    const two = (await plan()).body;
    await call(stranger, 'POST', `/events/${two.eventId}/me`, { going: true });
    expect((await call(host, 'DELETE', `/events/${two.eventId}`)).status).toBe(204);
    expect(await kinds(stranger)).toContain('live_event:Cancelled: Product talk');
  });

  it('plans the weekly sessions of a room in its own time zone', () => {
    const t = { weekdays: [5], time: '20:30', timeZone: 'Asia/Kolkata', minutes: 60 };
    const at = nextRoomTime(t, new Date('2026-12-27T10:00:00Z'));
    expect(at.toISOString()).toBe('2027-01-01T15:00:00.000Z');
    expect(nextRoomTime(t, at).toISOString()).toBe('2027-01-08T15:00:00.000Z');
    const ny = { weekdays: [0], time: '09:00', timeZone: 'America/New_York', minutes: 60 };
    expect(nextRoomTime(ny, new Date('2026-03-07T20:00:00Z')).toISOString()).toBe(
      '2026-03-08T13:00:00.000Z',
    );
  });

  it('has rooms with followers, moderators who may host, and a discussion', async () => {
    const room = (
      await call<LiveCommunityRoom>(host, 'POST', '/rooms', {
        clientRoomId: randomUUID(),
        name: 'Technology Talk',
        category: 'educational',
        audience: 'public',
        times: { weekdays: [1, 3], time: '19:00', timeZone: 'Asia/Kolkata', minutes: 60 },
      })
    ).body;
    const path = `/rooms/${room.roomId}`;
    expect(room.next).toMatchObject({ title: 'Technology Talk', room: { roomId: room.roomId } });
    expect((await call<LiveCommunityRoom>(stranger, 'PUT', `${path}/follow`)).body.followers).toBe(
      1,
    );
    expect((await call<LiveCommunityRoom>(stranger, 'PUT', `${path}/follow`)).body.followers).toBe(
      1,
    );
    const post = await call<LiveRoomPostPage>(stranger, 'POST', `${path}/posts`, {
      clientPostId: randomUUID(),
      text: 'What is next week about?',
    });
    expect(post.body.posts).toHaveLength(1);
    const postId = post.body.posts[0]!.postId;
    expect((await call(other, 'DELETE', `${path}/posts/${postId}`)).status).toBe(403);
    expect((await call(fan, 'POST', '', make({ roomId: room.roomId }))).status).toBe(404);
    await call(host, 'PUT', `${path}/moderators/${fan.user.userId}`, { rights: ['comments'] });
    const { id } = await goLive(fan, { roomId: room.roomId, title: 'Week one' });
    expect(await kinds(stranger)).toContain('live_started:Week one');
    expect((await call<LiveCommunityRoom>(stranger, 'GET', path)).body.liveId).toBe(id);
    expect((await view(host, id)).me.rights).toHaveLength(4);
    await end(fan, id);
    const past = await call<{ items: { title: string }[] }>(stranger, 'GET', `${path}/past`);
    expect(past.body.items.map((x) => x.title)).toEqual(['Week one']);
    // Other times: the old session goes, a new one is planned.
    const moved = await call<LiveCommunityRoom>(host, 'PATCH', path, {
      times: { weekdays: [6], time: '08:00', timeZone: 'Asia/Kolkata', minutes: 30 },
    });
    expect(moved.body.next).toMatchObject({ minutes: 30 });
    expect((await call(stranger, 'DELETE', path)).status).toBe(204);
    expect((await call(host, 'GET', path)).status).toBe(200);
    await call(host, 'DELETE', path);
    expect((await call(host, 'GET', path)).status).toBe(404);
  });
});

describe('recordings', () => {
  const setRecording = (recording: boolean) =>
    api(h, 'PUT', '/v1/platform/live/settings', {
      token: ops.accessToken,
      body: { ...DEFAULT_LIVE_SETTINGS, recording },
    });
  const ready = async (id: string) => {
    for (let i = 0; i < 50; i++) {
      const r = (await call<LiveReplayPage>(host, 'GET', '/replays')).body.items.find(
        (x) => x.liveId === id,
      );
      if (r?.state === 'ready') return r;
      await wait(100);
    }
    throw new Error('never ready');
  };

  it('is off until the Console turns it on', async () => {
    const { id } = await goLive(host);
    expect((await call<LiveSetup>(host, 'GET', '/setup')).body.recording).toBe(false);
    expect((await call(host, 'POST', `/${id}/recording`)).status).toBe(403);
    await end(host, id);
  });

  it('records only after every guest said yes, and shows it to everyone', async () => {
    await setRecording(true);
    const { id } = await goLive(host, { title: 'On tape' });
    const g = await bring(id, fan);
    sfu.egress.file = '';
    const asked = (await call<LiveView>(host, 'POST', `/${id}/recording`)).body;
    expect(asked.recording).toMatchObject({ state: 'asking' });
    expect(asked.recording!.waitingFor).toHaveLength(1);
    expect((await view(fan, id)).me.consentAsked).toBe(true);
    await call(fan, 'POST', `/${id}/stage/consent`, { yes: false });
    expect(sfu.egress.file).toBe('');
    expect((await view(host, id)).recording!.refused).toHaveLength(1);
    // The next guest has to agree before coming on screen.
    await call(host, 'POST', `/${id}/stage/invite`, { userId: mate.user.userId });
    expect((await call(mate, 'POST', `/${id}/stage/join`, {})).status).toBe(409);
    // They change their mind.
    await call(fan, 'POST', `/${id}/stage/consent`, { yes: true });
    expect(sfu.egress.file).toMatch(/^live-/);
    expect((await view(host, id)).recording!.state).toBe('starting');
    sfu.egress.status = 'EGRESS_ACTIVE';
    await hook('egress_updated', '', null);
    expect((await view(stranger, id)).recording).toMatchObject({ state: 'on' });
    // Taking the yes back stops it.
    const stops = sfu.egress.stops;
    await call(fan, 'POST', `/${id}/stage/consent`, { yes: false });
    expect(sfu.egress.stops).toBe(stops + 1);
    writeFileSync(join(spool, sfu.egress.file), Buffer.from('0123456789'));
    sfu.egress.status = 'EGRESS_COMPLETE';
    await hook('egress_ended', '', null);
    const r = await ready(id);
    expect(r).toMatchObject({ audience: 'private', durationSeconds: 90, sizeBytes: 10, views: 0 });
    await g.cam.leave();
    await watch(stranger, id);
    await end(host, id);

    // Private until the host shares it.
    expect((await call(fan, 'GET', `/replays/${r.replayId}`)).status).toBe(404);
    expect((await call(fan, 'POST', `/replays/${r.replayId}/url`, {})).status).toBe(404);
    await call(host, 'PATCH', `/replays/${r.replayId}`, { audience: 'connections' });
    expect((await call(stranger, 'GET', `/replays/${r.replayId}`)).status).toBe(404);
    const link = (await call<LiveReplayUrl>(fan, 'POST', `/replays/${r.replayId}/url`, {})).body
      .url;
    await call(fan, 'POST', `/replays/${r.replayId}/url`, {});
    expect((await call<LiveReplay>(host, 'GET', `/replays/${r.replayId}`)).body.views).toBe(1);
    const url = h.url + link.replace(/^https?:\/\/[^/]+/, '');
    const part = await fetch(url, { headers: { range: 'bytes=2-4' } });
    expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([
      206,
      'bytes 2-4/10',
      '234',
    ]);
    expect((await fetch(`${url}&download=1`)).status).toBe(403);
    expect((await call(fan, 'POST', `/replays/${r.replayId}/url`, { download: true })).status).toBe(
      403,
    );
    // Taking it back ends the links given before.
    await call(host, 'PATCH', `/replays/${r.replayId}`, { audience: 'private' });
    expect((await fetch(url)).status).toBe(403);
    await call(host, 'PATCH', `/replays/${r.replayId}`, { audience: 'same' });
    expect((await call(stranger, 'GET', `/replays/${r.replayId}`)).status).toBe(200);
    // Kept as long as the Console allows, then gone.
    await sweep(new Date(Date.now() + 31 * 86_400_000));
    expect((await call(host, 'GET', `/replays/${r.replayId}`)).status).toBe(404);
  });

  it('stops with the broadcast', async () => {
    const { id } = await goLive(host);
    await call(host, 'POST', `/${id}/recording`);
    sfu.egress.status = 'EGRESS_ACTIVE';
    await hook('egress_updated', '', null);
    const stops = sfu.egress.stops;
    await end(host, id);
    expect(sfu.egress.stops).toBe(stops + 1);
    writeFileSync(join(spool, sfu.egress.file), Buffer.from('0123456789'));
    sfu.egress.status = 'EGRESS_COMPLETE';
    // The webhook never comes; the sweep asks.
    await sweep(new Date(Date.now() + 61_000));
    await ready(id);
    expect((await call(host, 'DELETE', `/${id}`)).status).toBe(204);
    expect((await call<LiveReplayPage>(host, 'GET', '/replays')).body.items).toHaveLength(0);
    await setRecording(false);
  });
});

describe('Explore, creators and numbers', () => {
  it('shows only what this person may see, and nothing personal when they say no', async () => {
    const { id } = await goLive(host, { audience: 'connections', title: 'Friends only' });
    const pub = await goLive(other, { category: 'gaming', title: 'Open game' });
    const mineToo = (await call<LiveExplore>(fan, 'GET', '/explore')).body;
    expect(mineToo.trending.map((l) => l.liveId).sort()).toEqual([id, pub.id].sort());
    expect(mineToo.forYou.map((l) => l.liveId)).toEqual([id]);
    expect(mineToo.watched.length).toBeGreaterThan(0);
    await call(fan, 'PUT', '/prefs', { categories: ['gaming'], personal: false, history: false });
    const no = (await call<LiveExplore>(fan, 'GET', '/explore')).body;
    expect(no.forYou.map((l) => l.liveId)).toEqual([pub.id]);
    expect(no.watched).toEqual([]);
    const s = (await call<LiveExplore>(stranger, 'GET', '/explore')).body;
    expect(JSON.stringify(s)).not.toContain('Friends only');
    expect(s.creators.some((c) => c.person.userId === other.user.userId)).toBe(true);
    const c = (await call<LiveCreator>(stranger, 'GET', `/creators/${host.user.userId}`)).body;
    expect(c.live).toBeNull();
    expect(JSON.stringify(c)).not.toContain('Friends only');
    await end(host, id);
    await end(other, pub.id);
  });

  it('gives the host true numbers, and badges by the rules', async () => {
    const { id } = await goLive(host, { category: 'gaming', title: 'Counted' });
    await watch(stranger, id);
    const db = h.app.get(TenantDb).raw.collection('live_sessions');
    await db.updateOne(
      { _id: id as never },
      { $set: { startedAt: new Date(Date.now() - 6 * 60_000) } },
    );
    await sweep();
    await end(host, id);
    const report = (await call<LiveReport>(host, 'GET', `/${id}/report`)).body;
    expect(report.timeline.length).toBe(7);
    expect(report.retention[0]).toBe(100);
    expect(report.retention[10]).toBe(0);
    expect((await call(stranger, 'GET', `/${id}/report`)).status).toBe(404);
    const a = (await call<LiveAnalytics>(host, 'GET', '/analytics?days=7')).body;
    expect(a.now.broadcasts).toBeGreaterThan(3);
    expect(a.before.broadcasts).toBe(0);
    expect(a.categories.some((x) => x.id === 'gaming')).toBe(true);
    await api(h, 'PUT', '/v1/platform/live/settings', {
      token: ops.accessToken,
      body: {
        ...DEFAULT_LIVE_SETTINGS,
        badges: { ...DEFAULT_LIVE_SETTINGS.badges, topicBroadcasts: 1 },
      },
    });
    const badge = async () =>
      (await call<LiveCreator>(stranger, 'GET', `/creators/${host.user.userId}`)).body.badges.map(
        (b) => b.id,
      );
    await wait(5100); // the settings are kept for five seconds
    expect(await badge()).toEqual(['gaming']);
    const handle = (await call<LiveCreator>(host, 'GET', '/creators/me')).body.person.handle;
    const f = await api<LiveConsoleView>(h, 'PUT', '/v1/platform/live/featured', {
      token: ops.accessToken,
      body: { handle: `@${handle}`, featured: true },
    });
    expect(f.body.featured).toHaveLength(1);
    expect(await badge()).toContain('featured');
    const csv = await fetch(`${h.url}/v1/platform/live/report?days=7`, {
      headers: { authorization: `Bearer ${ops.accessToken}` },
    });
    expect(await csv.text()).toContain('"Counted"');
    expect(
      (await api(h, 'GET', '/v1/platform/live/report', { token: host.accessToken })).status,
    ).toBe(403);
  });
});

describe('comments with more in them', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  const upload = (s: Session, id: string, data: Buffer) =>
    fetch(`${h.url}/v1/network/live/${id}/pictures`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'image/png' },
      body: new Uint8Array(data),
    });
  const picture = (s: Session, id: string, pictureId: string) =>
    fetch(`${h.url}/v1/network/live/${id}/pictures/${pictureId}`, {
      headers: { authorization: `Bearer ${s.accessToken}` },
    }).then((r) => r.status);
  const sendPicture = (s: Session, id: string, pictureId: string) =>
    call<LiveComment>(s, 'POST', `/${id}/comments`, {
      clientCommentId: randomUUID(),
      text: '',
      media: { kind: 'picture', pictureId, width: 1, height: 1 },
    });

  it('takes pictures only while the host allows them, and deletes them with the comment', async () => {
    const { id } = await goLive(host);
    expect((await upload(fan, id, Buffer.from('not a picture'))).status).toBe(400);
    const { pictureId } = (await (await upload(fan, id, png)).json()) as { pictureId: string };
    // Not sent yet: only theirs, and nobody else can send it.
    expect(await picture(stranger, id, pictureId)).toBe(404);
    expect((await sendPicture(stranger, id, pictureId)).status).toBe(404);
    const c = await sendPicture(fan, id, pictureId);
    expect(c.status).toBe(201);
    expect(c.body.media).toMatchObject({ kind: 'picture', pictureId });
    expect(await picture(stranger, id, pictureId)).toBe(200);
    const reply = (await say(host, id, 'Nice one', c.body.commentId)).body;
    expect(reply.replyTo?.text).not.toBe('');
    await call(host, 'DELETE', `/${id}/comments/${c.body.commentId}`);
    expect(await picture(fan, id, pictureId)).toBe(404);
    await call(host, 'PATCH', `/${id}`, { allow: { media: false } });
    expect((await upload(fan, id, png)).status).toBe(403);
    // Empty comments are still refused.
    expect((await say(fan, id, ' ')).status).toBe(400);
  });

  it('lets each person react to a comment with one emoji', async () => {
    const { id } = await goLive(host);
    const { commentId } = (await say(fan, id, 'Who is here?')).body;
    const fs = await socket(fan);
    await fs.emitWithAck('live:enter', { liveId: id });
    const react = (s: Session, kind: string | null) =>
      call(s, 'PUT', `/${id}/comments/${commentId}/react`, { kind });
    const got = nextEvent(fs, 'live:comment_reacts');
    expect((await react(stranger, 'heart')).status).toBe(204);
    await react(stranger, '🦄');
    await react(host, '🦄');
    expect((await got).reacts).toEqual([{ commentId, counts: { '🦄': 2 } }]);
    const mine = async (s: Session) =>
      (await call<LiveCommentPage>(s, 'GET', `/${id}/comments`)).body.comments[0];
    expect(await mine(host)).toMatchObject({ reacts: { '🦄': 2 }, myReact: '🦄' });
    expect(await mine(fan)).toMatchObject({ myReact: null });
    await react(host, null);
    expect((await mine(host))?.reacts).toEqual({ '🦄': 1 });
    expect((await react(host, 'words')).status).toBe(400);
  });

  it('counts any emoji, and shows the host who cheers most', async () => {
    const { id } = await goLive(host);
    await watch(fan, id);
    const fs = await socket(fan);
    await fs.emitWithAck('live:enter', { liveId: id });
    const got = nextEvent(fs, 'live:reactions');
    fs.emit('live:react', { liveId: id, kind: '🦄', n: 3 });
    expect((await got).counts).toEqual({ '🦄': 3 });
    await say(fan, id, 'Lovely');
    await wait(300);
    const p = (await call<LivePulse>(host, 'GET', `/${id}/pulse`)).body;
    expect(p).toMatchObject({ viewers: 1, comments: 1, reactionTotal: 3, uniqueViewers: 1 });
    expect(p.fans).toMatchObject([{ person: { userId: fan.user.userId }, comments: 1, taps: 3 }]);
    expect((await call(fan, 'GET', `/${id}/pulse`)).status).not.toBe(200);
  });
});

describe('the door', () => {
  const door = (s: Session, id: string, method = 'GET') =>
    call<LiveDoor & Err>(s, method, `/${id}/door`);
  const bells = async (s: Session, id: string) =>
    (
      await api<NotificationPage>(h, 'GET', '/v1/notifications', { token: s.accessToken })
    ).body.items.filter((x) => x.liveId === id);

  it('stays hidden unless the host lets people ask', async () => {
    const { id } = await goLive(host, { audience: 'connections' });
    expect((await door(stranger, id)).status).toBe(404);
    expect((await call<LivePage>(stranger, 'GET')).body.doors).toEqual([]);
    await end(host, id);
    const p = await goLive(host, {
      audience: 'private',
      invitedUserIds: [fan.user.userId],
      allow: { watchRequests: true },
    } as Partial<CreateLiveRequest>);
    expect((await door(stranger, p.id)).status).toBe(404);
  });

  it('lets somebody ask, and only the host decides', async () => {
    const { id } = await goLive(host, {
      audience: 'connections',
      allow: { watchRequests: true },
    } as Partial<CreateLiveRequest>);
    // They see that there is something, not the broadcast itself.
    expect(await seen(stranger, id)).toBe(false);
    expect((await call<LivePage>(stranger, 'GET')).body.doors).toMatchObject([
      { liveId: id, state: 'none' },
    ]);
    expect((await call<LivePage>(fan, 'GET')).body.doors).toEqual([]);
    expect((await call(stranger, 'POST', `/${id}/join`)).status).toBe(404);

    expect((await door(stranger, id, 'PUT')).body.state).toBe('asked');
    expect((await door(stranger, id, 'PUT')).body.state).toBe('asked');
    expect((await bells(host, id)).map((x) => x.kind)).toEqual(['live_watch_request']);
    expect(
      (await call<{ viewers: LiveViewer[] }>(host, 'GET', `/${id}/viewers`)).body.viewers,
    ).toEqual([]);
    const asked = (await call<LiveDoorQueue>(host, 'GET', `/${id}/door/asked`)).body.asked;
    expect(asked.map((a) => a.person.userId)).toEqual([stranger.user.userId]);
    expect((await call(fan, 'GET', `/${id}/door/asked`)).status).toBe(403);
    expect(
      (await call(fan, 'POST', `/${id}/door/${stranger.user.userId}`, { accept: true })).status,
    ).toBe(403);

    await door(other, id, 'PUT');
    await call(host, 'POST', `/${id}/door/${other.user.userId}`, { accept: false });
    expect((await door(other, id)).body.state).toBe('declined');
    expect((await door(other, id, 'PUT')).status).toBe(403);
    expect((await call(other, 'POST', `/${id}/join`)).status).toBe(404);

    const ss = await socket(stranger);
    const you = nextEvent(ss, 'live:you');
    const left = await call<LiveDoorQueue>(host, 'POST', `/${id}/door/${stranger.user.userId}`, {
      accept: true,
    });
    expect(left.body.asked).toEqual([]);
    expect((await you).what).toBe('let_in');
    expect((await call(stranger, 'POST', `/${id}/join`)).status).toBe(200);
    expect((await bells(stranger, id)).map((x) => x.kind)).toEqual(['live_watch_accepted']);
  });

  it('invites more people while on air', async () => {
    const { id } = await goLive(host, { audience: 'private', invitedUserIds: [fan.user.userId] });
    expect(
      (await call(host, 'POST', `/${id}/invite`, { userIds: [stranger.user.userId] })).status,
    ).toBe(400);
    expect(await seen(mate, id)).toBe(false);
    expect(
      (await call(host, 'POST', `/${id}/invite`, { userIds: [mate.user.userId] })).status,
    ).toBe(200);
    expect(await seen(mate, id)).toBe(true);
    expect((await bells(mate, id)).map((x) => x.kind)).toEqual(['live_invite']);
  });

  it('tells colleagues too, and everyone chooses what they hear', async () => {
    const heard = async (s: Session, id: string) => (await bells(s, id)).length > 0;
    // The host is on air before the alerts are out: wait for one that must come. All of a
    // broadcast go out together, so whoever has none after that gets none.
    const hears = (s: Session, id: string) =>
      expect.poll(() => heard(s, id), { timeout: 10_000 }).toBe(true);
    const choose = (s: Session, alerts: LivePrefs['alerts']) =>
      call(s, 'PUT', '/prefs', { alerts });
    const bell = (s: Session, b: string) =>
      call(s, 'PUT', `/creators/${host.user.userId}/bell`, { bell: b });
    const a = await goLive(host);
    await hears(mate, a.id);
    expect(await heard(stranger, a.id)).toBe(false);
    await end(host, a.id);
    // The alert doesn't go on saying "is live".
    expect(JSON.stringify((await bells(mate, a.id))[0])).toContain('Ended');

    await choose(mate, 'off');
    expect((await call<LivePrefs>(mate, 'GET', '/prefs')).body.alerts).toBe('off');
    await choose(stranger, 'everyone');
    const b = await goLive(host);
    await hears(stranger, b.id);
    expect(await heard(mate, b.id)).toBe(false);
    await end(host, b.id);

    await choose(stranger, 'known');
    await bell(stranger, 'on');
    await bell(fan, 'off');
    const c = await goLive(host);
    await hears(stranger, c.id);
    expect(await heard(fan, c.id)).toBe(false);
    expect((await call<LiveView>(stranger, 'GET', `/${c.id}`)).body.bell).toBe('on');
    await end(host, c.id);
    await bell(fan, 'default');
    await bell(stranger, 'default');
    await choose(mate, 'known');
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
    expect(log).toHaveLength(6);
  });
});
