import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SignJWT, jwtVerify } from 'jose';
import {
  callLogLabel,
  uuidv7,
  type Call,
  type CallLogEntry,
  type CallLogPage,
  type CallRingingEvent,
  type CallJoinResponse,
  type CallsConfig,
  type CallSystemMetadata,
  type Conversation,
  type Message,
  type Session,
} from '@sampledge/contracts';
import { CallsService } from '../src/calls/calls.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { CallReachService } from '../src/calls/call-reach.service.js';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

const KEY = 'sampledge';
const SECRET = 'test-secret-test-secret-test-secret-1234';

/**
 * A stand-in for LiveKit's RoomService (Twirp over HTTP). It checks every request carries a
 * token signed with the API secret, and lets the test decide who is "in" each room.
 */
function fakeSfu() {
  const rooms = new Map<string, Set<string>>();
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      const method = req.url!.split('/').pop()!;
      try {
        const auth = (req.headers.authorization ?? '').replace('Bearer ', '');
        await jwtVerify(auth, new TextEncoder().encode(SECRET), { issuer: KEY });
      } catch {
        res.writeHead(401).end('{"code":"unauthenticated"}');
        return;
      }
      const body = JSON.parse(raw || '{}');
      calls.push({ method, body });
      res.setHeader('content-type', 'application/json');
      if (method === 'CreateRoom') {
        rooms.set(body.name, rooms.get(body.name) ?? new Set());
        return res.end(JSON.stringify({ name: body.name }));
      }
      if (method === 'ListParticipants') {
        const r = rooms.get(body.room);
        if (!r) return res.writeHead(404).end('{"code":"not_found"}');
        return res.end(JSON.stringify({ participants: [...r].map((identity) => ({ identity })) }));
      }
      if (method === 'DeleteRoom') {
        rooms.delete(body.room);
        return res.end('{}');
      }
      res.end('{}');
    });
  });
  return { server, rooms, calls };
}

let h: Harness;
let off: Harness;
let sfu: ReturnType<typeof fakeSfu>;
let owner: Session;
let ravi: Session;
let mia: Session;
let outsider: Session;
let group: Conversation;
let dm: Conversation;
let raviSocket: ClientSocket;
let ownerSocket: ClientSocket;

const callOf = async (s: Session, conversationId: string, media: 'audio' | 'video' = 'video') =>
  api<CallJoinResponse>(h, 'POST', `/v1/conversations/${conversationId}/calls`, {
    token: s.accessToken,
    body: { media },
  });
const post = (s: Session, path: string) => api<Call>(h, 'POST', path, { token: s.accessToken });
const cardOf = async (s: Session, conversationId: string) => {
  const msgs = (
    await api<Message[]>(h, 'GET', `/v1/conversations/${conversationId}/messages`, {
      token: s.accessToken,
    })
  ).body;
  return msgs.filter((m) => m.messageType === 'system').at(-1)!;
};
const sweep = (now: Date) => h.app.get(CallsService).sweep(now);
const roomOf = (callId: string) => [...sfu.rooms.keys()].find((r) => r.endsWith(callId))!;

beforeAll(async () => {
  sfu = fakeSfu();
  await new Promise<void>((r) => sfu.server.listen(0, '127.0.0.1', r));
  const port = (sfu.server.address() as { port: number }).port;
  h = await startHarness({
    LIVEKIT_PUBLIC_URL: 'ws://rtc.example.test',
    LIVEKIT_API_URL: `http://127.0.0.1:${port}`,
    LIVEKIT_API_KEY: KEY,
    LIVEKIT_API_SECRET: SECRET,
  });
  off = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  outsider = await inviteAndLogin(h, owner, t.slug, 'Outside Person');
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Bid team', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
  raviSocket = await connect(h, ravi.accessToken);
  ownerSocket = await connect(h, owner.accessToken);
});
afterAll(async () => {
  raviSocket?.disconnect();
  ownerSocket?.disconnect();
  await h.close();
  await off.close();
  sfu.server.close();
});

describe('calls', () => {
  it('reports calls as disabled, and refuses to start one, when no media server is configured', async () => {
    const t = await registerTenant(off);
    const cfg = await api<CallsConfig>(off, 'GET', '/v1/calls/config', {
      token: t.session.accessToken,
    });
    expect(cfg.body).toMatchObject({ enabled: false, provider: null });
    const conv = (
      await api<Conversation>(off, 'POST', '/v1/conversations', {
        token: t.session.accessToken,
        body: { kind: 'channel_public', name: 'general-calls' },
      })
    ).body;
    const res = await api<{ error: { code: string } }>(
      off,
      'POST',
      `/v1/conversations/${conv.conversationId}/calls`,
      { token: t.session.accessToken, body: { media: 'audio' } },
    );
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('UNAVAILABLE');
  });

  it('starts a group call: SFU room, scoped join token, ringing for invitees, call card in chat', async () => {
    const ringing = nextEvent(raviSocket, 'call:ringing');
    const res = await callOf(owner, group.conversationId);
    expect(res.status).toBe(200);
    const { call, join } = res.body;
    expect(call).toMatchObject({
      conversationId: group.conversationId,
      media: 'video',
      status: 'live',
    });
    expect(call.participants.find((p) => p.userId === owner.user.userId)?.state).toBe('joined');
    expect(call.participants.find((p) => p.userId === ravi.user.userId)?.state).toBe('ringing');

    // The token is a LiveKit token for exactly this call's room, for this user.
    expect(join.url).toBe('ws://rtc.example.test');
    const { payload } = await jwtVerify(join.token, new TextEncoder().encode(SECRET), {
      issuer: KEY,
    });
    const room = roomOf(call.callId);
    expect(room).toContain(owner.tenant.tenantId);
    expect(payload.sub).toBe(owner.user.userId);
    expect(payload.video).toMatchObject({ room, roomJoin: true, canPublish: true });
    expect(sfu.calls.find((c) => c.method === 'CreateRoom')?.body.name).toBe(room);

    const e = await ringing;
    expect(e).toMatchObject({
      callerId: owner.user.userId,
      conversationId: group.conversationId,
      media: 'video',
    });
    expect(new Date(e.expiresAt).getTime()).toBeGreaterThan(Date.now());

    const card = await cardOf(owner, group.conversationId);
    const meta = card.metadata.call as CallSystemMetadata;
    expect(card.senderId).toBe(owner.user.userId);
    expect(meta).toMatchObject({
      callId: call.callId,
      status: 'started',
      media: 'video',
      endedAt: null,
    });

    // A system card can't be edited by its "sender".
    const edit = await api(h, 'PATCH', `/v1/messages/${card.messageId}`, {
      token: owner.accessToken,
      body: { content: { text: 'hacked' } },
    });
    expect(edit.status).toBe(403);
  });

  it('starting again returns the live call; non-members cannot see or join it', async () => {
    const live = (
      await api<{ call: Call }>(
        h,
        'GET',
        `/v1/conversations/${group.conversationId}/calls/active`,
        {
          token: ravi.accessToken,
        },
      )
    ).body.call;
    const again = await callOf(ravi, group.conversationId, 'audio');
    expect(again.body.call.callId).toBe(live.callId);
    expect(again.body.call.media).toBe('video');
    expect(again.body.call.participants.find((p) => p.userId === ravi.user.userId)?.state).toBe(
      'joined',
    );

    expect((await callOf(outsider, group.conversationId)).status).toBe(404);
    expect((await post(outsider, `/v1/calls/${live.callId}/join`)).status).toBe(404);
    expect(
      (await api(h, 'GET', `/v1/calls/${live.callId}`, { token: outsider.accessToken })).status,
    ).toBe(404);

    const active = await api<Call[]>(h, 'GET', '/v1/calls/active', { token: mia.accessToken });
    expect(active.body.map((c) => c.callId)).toContain(live.callId);
  });

  it('keeps the call open while someone is in it, then ends it and updates the card', async () => {
    const live = (await callOf(owner, group.conversationId)).body.call;
    const declined = await post(mia, `/v1/calls/${live.callId}/decline`);
    expect(declined.body.participants.find((p) => p.userId === mia.user.userId)?.state).toBe(
      'declined',
    );

    const afterRavi = await post(ravi, `/v1/calls/${live.callId}/leave`);
    expect(afterRavi.body.status).toBe('live'); // owner is still there

    const ended = nextEvent(raviSocket, 'call:ended', (c) => c.callId === live.callId);
    const final = await post(owner, `/v1/calls/${live.callId}/leave`);
    expect(final.body.status).toBe('ended');
    expect((await ended).endedAt).not.toBeNull();

    const card = await cardOf(ravi, group.conversationId);
    const meta = card.metadata.call as CallSystemMetadata;
    expect(meta.status).toBe('ended');
    expect(meta.durationSec).toBeGreaterThanOrEqual(0);
    expect(new Set(meta.participantIds)).toEqual(new Set([owner.user.userId, ravi.user.userId]));
    expect(card.content.text).toMatch(/^Video call ended · /);
    expect(
      sfu.calls.some((c) => c.method === 'DeleteRoom' && c.body.room === roomOf(live.callId)) ||
        !sfu.rooms.has(`sc_${owner.tenant.tenantId}_${live.callId}`),
    ).toBe(true);

    // Joining an ended call is refused.
    expect((await post(mia, `/v1/calls/${live.callId}/join`)).status).toBe(409);
  });

  it('a declined 1:1 call ends straight away and says so', async () => {
    const { call } = (await callOf(owner, dm.conversationId, 'audio')).body;
    const res = await post(ravi, `/v1/calls/${call.callId}/decline`);
    expect(res.body.status).toBe('ended');
    const meta = (await cardOf(owner, dm.conversationId)).metadata.call as CallSystemMetadata;
    expect(meta.status).toBe('declined');
    expect((await cardOf(owner, dm.conversationId)).content.text).toBe('Voice call declined');
  });

  it('a 1:1 call ends for both people when either one hangs up', async () => {
    // The person who answered hangs up: the caller's screen gets call:ended at once.
    const first = (await callOf(owner, dm.conversationId, 'video')).body.call;
    await post(ravi, `/v1/calls/${first.callId}/join`);
    const endedForOwner = nextEvent(ownerSocket, 'call:ended', (c) => c.callId === first.callId);
    const res = await post(ravi, `/v1/calls/${first.callId}/leave`);
    expect(res.body.status).toBe('ended');
    expect((await endedForOwner).status).toBe('ended');
    const meta = (await cardOf(owner, dm.conversationId)).metadata.call as CallSystemMetadata;
    expect(meta.status).toBe('ended');

    // The caller hangs up: the other person's call ends too.
    const second = (await callOf(owner, dm.conversationId, 'audio')).body.call;
    await post(ravi, `/v1/calls/${second.callId}/join`);
    const endedForRavi = nextEvent(raviSocket, 'call:ended', (c) => c.callId === second.callId);
    expect((await post(owner, `/v1/calls/${second.callId}/leave`)).body.status).toBe('ended');
    expect((await endedForRavi).participants.every((p) => p.state !== 'joined')).toBe(true);

    // A phone that dropped off without saying goodbye (the SFU stopped seeing it) ends it too.
    const third = (await callOf(owner, dm.conversationId, 'video')).body.call;
    await post(ravi, `/v1/calls/${third.callId}/join`);
    sfu.rooms.get(roomOf(third.callId))!.add(owner.user.userId); // only the caller is still connected
    await sweep(new Date(Date.now() + 40_000));
    expect(
      (await api<Call>(h, 'GET', `/v1/calls/${third.callId}`, { token: owner.accessToken })).body
        .status,
    ).toBe('ended');
  });

  it('a group call stays open when one person leaves and two are still in it', async () => {
    const { call } = (await callOf(owner, group.conversationId)).body;
    await post(ravi, `/v1/calls/${call.callId}/join`);
    await post(mia, `/v1/calls/${call.callId}/join`);
    expect((await post(ravi, `/v1/calls/${call.callId}/leave`)).body.status).toBe('live');
    await post(owner, `/v1/calls/${call.callId}/end`);
  });

  it('unanswered invites turn into a missed call when the ring times out', async () => {
    const { call } = (await callOf(owner, dm.conversationId, 'video')).body;
    sfu.rooms.get(roomOf(call.callId))!.add(owner.user.userId); // the caller is connected
    await sweep(new Date(Date.now() + 10_000));
    expect(
      (await api<Call>(h, 'GET', `/v1/calls/${call.callId}`, { token: owner.accessToken })).body
        .status,
    ).toBe('live');
    await sweep(new Date(Date.now() + 60_000));
    const after = (
      await api<Call>(h, 'GET', `/v1/calls/${call.callId}`, { token: owner.accessToken })
    ).body;
    expect(after.status).toBe('ended');
    expect(after.participants.find((p) => p.userId === ravi.user.userId)?.state).toBe('missed');
    const card = await cardOf(ravi, dm.conversationId);
    expect((card.metadata.call as CallSystemMetadata).status).toBe('missed');
    expect(card.content.text).toBe('Missed video call');
  });

  it('closes a call whose people vanished from the SFU (closed tab, crashed phone)', async () => {
    const { call } = (await callOf(owner, group.conversationId)).body;
    await post(ravi, `/v1/calls/${call.callId}/join`);
    const room = roomOf(call.callId);
    sfu.rooms.get(room)!.add(ravi.user.userId); // only Ravi actually connected
    await sweep(new Date(Date.now() + 5_000)); // inside the connect grace period
    let now = (await api<Call>(h, 'GET', `/v1/calls/${call.callId}`, { token: owner.accessToken }))
      .body;
    expect(now.participants.find((p) => p.userId === owner.user.userId)?.state).toBe('joined');

    await sweep(new Date(Date.now() + 40_000));
    now = (await api<Call>(h, 'GET', `/v1/calls/${call.callId}`, { token: owner.accessToken }))
      .body;
    expect(now.participants.find((p) => p.userId === owner.user.userId)?.state).toBe('left');
    expect(now.status).toBe('live');

    sfu.rooms.get(room)!.clear();
    await sweep(new Date(Date.now() + 80_000));
    now = (await api<Call>(h, 'GET', `/v1/calls/${call.callId}`, { token: owner.accessToken }))
      .body;
    expect(now.status).toBe('ended');
  });

  it('accepts signed LiveKit webhooks and rejects forged ones', async () => {
    const { call } = (await callOf(owner, group.conversationId)).body;
    await post(ravi, `/v1/calls/${call.callId}/join`);
    const body = JSON.stringify({
      event: 'participant_left',
      room: { name: roomOf(call.callId) },
      participant: { identity: ravi.user.userId },
    });
    const sign = (secret: string) =>
      new SignJWT({ sha256: createHash('sha256').update(body).digest('base64') })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer(KEY)
        .setExpirationTime('5m')
        .sign(new TextEncoder().encode(secret));
    const hook = async (auth: string) =>
      fetch(`${h.url}/v1/calls/livekit/webhook`, {
        method: 'POST',
        headers: { 'content-type': 'application/webhook+json', authorization: auth },
        body,
      });
    expect((await hook(await sign('wrong-secret-wrong-secret-wrong-secret!!'))).status).toBe(401);
    expect((await hook(await sign(SECRET))).status).toBe(200);
    const now = (
      await api<Call>(h, 'GET', `/v1/calls/${call.callId}`, { token: owner.accessToken })
    ).body;
    expect(now.participants.find((p) => p.userId === ravi.user.userId)?.state).toBe('left');
    await post(owner, `/v1/calls/${call.callId}/end`);
  });

  it('only the caller or a moderator can end a call for everyone', async () => {
    const { call } = (await callOf(owner, group.conversationId)).body;
    await post(ravi, `/v1/calls/${call.callId}/join`);
    expect((await post(ravi, `/v1/calls/${call.callId}/end`)).status).toBe(403);
    const res = await post(owner, `/v1/calls/${call.callId}/end`);
    expect(res.body.status).toBe('ended');
  });
});

describe('call status for the caller (docs/call-status.md)', () => {
  let zoe: Session;
  let uma: Session;
  let umaSocket: ClientSocket;
  const dms = new Map<string, string>();
  const dmWith = async (a: Session, b: Session) => {
    const key = [a.user.userId, b.user.userId].sort().join(':');
    if (!dms.has(key))
      dms.set(
        key,
        (
          await api<Conversation>(h, 'POST', '/v1/conversations', {
            token: a.accessToken,
            body: { kind: 'dm', memberIds: [b.user.userId] },
          })
        ).body.conversationId,
      );
    return dms.get(key)!;
  };
  const getCall = async (callId: string) =>
    (await api<Call>(h, 'GET', `/v1/calls/${callId}`, { token: owner.accessToken })).body;
  const soon = (ms: number) => new Date(Date.now() + ms);
  const setPrefs = (s: Session, patch: Record<string, unknown>) =>
    api(h, 'PUT', '/v1/me/call-sounds', { token: s.accessToken, body: patch });
  const connected = (callId: string) => sfu.rooms.get(roomOf(callId))!.add(owner.user.userId); // the caller's app is in the room

  beforeAll(async () => {
    const slug = owner.tenant.slug;
    zoe = await inviteAndLogin(h, owner, slug, 'Zoe Offline');
    uma = await inviteAndLogin(h, owner, slug, 'Uma Unreachable');
    umaSocket = await connect(h, uma.accessToken);
  });
  afterAll(() => umaSocket?.disconnect());

  it('says "Ringing" once their device confirms, and "not answering" when the ring runs out', async () => {
    const conv = await dmWith(owner, ravi);
    const { call } = (await callOf(owner, conv, 'audio')).body;
    connected(call.callId);
    expect(call.participants.find((p) => p.userId === ravi.user.userId)?.rang).toBeUndefined();
    const rang = nextEvent(
      ownerSocket,
      'call:updated',
      (c) => c.callId === call.callId && !!c.participants.find((p) => p.rang),
    );
    await post(ravi, `/v1/calls/${call.callId}/ringing`);
    expect((await rang).participants.find((p) => p.userId === ravi.user.userId)?.rang).toBe(true);
    await sweep(soon(20_000)); // a confirmed ring is never called offline or unreachable
    expect((await getCall(call.callId)).status).toBe('live');
    await sweep(soon(60_000));
    const after = await getCall(call.callId);
    expect(after).toMatchObject({ status: 'ended', unanswered: 'no_answer' });
  });

  it('says offline when none of their devices is connected or can be notified', async () => {
    const { call } = (await callOf(owner, await dmWith(owner, zoe), 'audio')).body;
    connected(call.callId);
    await sweep(soon(3_000));
    expect((await getCall(call.callId)).status).toBe('live');
    await sweep(soon(7_000));
    expect(await getCall(call.callId)).toMatchObject({ status: 'ended', unanswered: 'offline' });
  });

  it('says unreachable when their app looked connected but never confirmed the ring', async () => {
    const { call } = (await callOf(owner, await dmWith(owner, uma), 'video')).body;
    connected(call.callId);
    await sweep(soon(8_000));
    expect((await getCall(call.callId)).status).toBe('live');
    await sweep(soon(13_000));
    expect(await getCall(call.callId)).toMatchObject({
      status: 'ended',
      unanswered: 'unreachable',
    });
  });

  it('accepts a ring confirmation from a browser notification only with a valid token', async () => {
    const { call } = (await callOf(owner, await dmWith(owner, zoe), 'audio')).body;
    connected(call.callId);
    const bad = await api(h, 'POST', '/v1/calls/ring-ack', { body: { ack: 'forged.token' } });
    expect(bad.status).toBe(400);
    const ack = h.app
      .get(CallReachService)
      .ackToken(owner.tenant.tenantId, call.callId, zoe.user.userId);
    expect((await api(h, 'POST', '/v1/calls/ring-ack', { body: { ack } })).status).toBe(200);
    await sweep(soon(20_000));
    const now = await getCall(call.callId);
    expect(now.status).toBe('live');
    expect(now.participants.find((p) => p.userId === zoe.user.userId)?.rang).toBe(true);
    await post(owner, `/v1/calls/${call.callId}/leave`);
  });

  it('tells the caller nothing when they hang up while it is still ringing', async () => {
    const { call } = (await callOf(owner, await dmWith(owner, ravi), 'audio')).body;
    const ended = await post(owner, `/v1/calls/${call.callId}/leave`);
    expect(ended.body.status).toBe('ended');
    expect(ended.body.unanswered ?? null).toBeNull();
  });

  it('answered calls have no unanswered reason', async () => {
    const { call } = (await callOf(owner, await dmWith(owner, ravi), 'audio')).body;
    await post(ravi, `/v1/calls/${call.callId}/join`);
    const ended = await post(owner, `/v1/calls/${call.callId}/end`);
    expect(ended.body.unanswered ?? null).toBeNull();
  });

  it('shows "Call declined", or "not answering" when they hide declines', async () => {
    const conv = await dmWith(owner, ravi);
    const first = (await callOf(owner, conv, 'audio')).body.call;
    const declined = await post(ravi, `/v1/calls/${first.callId}/decline`);
    expect(declined.body).toMatchObject({ status: 'ended', unanswered: 'declined' });

    await setPrefs(ravi, { showDeclined: false });
    const second = (await callOf(owner, conv, 'audio')).body.call;
    connected(second.callId);
    const stop = nextEvent(raviSocket, 'call:ring-stop', (e) => e.callId === second.callId);
    await post(ravi, `/v1/calls/${second.callId}/decline`);
    await stop; // Ravi's other devices stop ringing
    const forCaller = await getCall(second.callId);
    expect(forCaller.status).toBe('live');
    expect(forCaller.participants.find((p) => p.userId === ravi.user.userId)?.state).toBe(
      'ringing',
    );
    await sweep(soon(60_000));
    expect(await getCall(second.callId)).toMatchObject({
      status: 'ended',
      unanswered: 'no_answer',
    });
    await setPrefs(ravi, { showDeclined: true });
  });

  it('says busy when they are on another call, unless they hide it', async () => {
    // Ravi is in a call with Mia.
    const other = (await callOf(ravi, await dmWith(ravi, mia), 'audio')).body.call;
    const conv = await dmWith(owner, ravi);

    // Call waiting (default): it rings softly over Ravi's call, then the caller hears busy.
    const ring = nextEvent(raviSocket, 'call:ringing');
    const first = (await callOf(owner, conv, 'audio')).body.call;
    expect((await ring).waiting).toBe(true);
    await post(ravi, `/v1/calls/${first.callId}/ringing`);
    await sweep(soon(60_000));
    expect(await getCall(first.callId)).toMatchObject({ status: 'ended', unanswered: 'busy' });

    const again = (await callOf(ravi, await dmWith(ravi, mia), 'audio')).body.call;
    // Call waiting off: the caller hears busy at once, and Ravi isn't rung.
    await setPrefs(ravi, { callWaiting: false });
    const res = (await callOf(owner, conv, 'audio')).body.call;
    expect(res).toMatchObject({ status: 'ended', unanswered: 'busy' });

    // Busy hidden: it sounds like ringing, then "not answering".
    await setPrefs(ravi, { callWaiting: false, showBusyTo: 'nobody' });
    const hidden = (await callOf(owner, conv, 'audio')).body.call;
    connected(hidden.callId);
    expect(hidden.status).toBe('live');
    expect(hidden.participants.find((p) => p.userId === ravi.user.userId)?.state).toBe('ringing');
    await sweep(soon(60_000));
    expect(await getCall(hidden.callId)).toMatchObject({
      status: 'ended',
      unanswered: 'no_answer',
    });
    await setPrefs(ravi, {});
    for (const c of [other, again])
      await post(ravi, `/v1/calls/${c.callId}/leave`).catch(() => undefined);
  });

  it('lets the caller leave a voice message that shows in the chat and in Voicemail', async () => {
    const conv = await dmWith(owner, zoe);
    const voiceClip = async (s: Session, durationMs = 4200) => {
      const bytes = Buffer.from('OggS-fake-opus-audio-bytes-0123456789');
      const t = await api<{ uploadId: string; uploadUrl: string }>(h, 'POST', '/v1/uploads', {
        token: s.accessToken,
        body: {
          conversationId: conv,
          fileName: 'voice.ogg',
          mimeType: 'audio/ogg',
          sizeBytes: bytes.length,
          recording: 'voice',
          durationMs,
        },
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
      const done = await api<{ attachmentId: string }>(
        h,
        'POST',
        `/v1/uploads/${t.body.uploadId}/complete`,
        { token: s.accessToken },
      );
      return done.body.attachmentId;
    };
    const leave = (s: Session, callId: string, attachmentId: string) =>
      api<Call>(h, 'POST', `/v1/calls/${callId}/voicemail`, {
        token: s.accessToken,
        body: { attachmentId, clientMessageId: uuidv7() },
      });

    const { call } = (await callOf(owner, conv, 'audio')).body;
    connected(call.callId);
    // Not while it is still ringing.
    expect((await leave(owner, call.callId, await voiceClip(owner))).status).toBe(409);
    await sweep(soon(7_000));
    const ended = await getCall(call.callId);
    expect(ended).toMatchObject({ status: 'ended', unanswered: 'offline', voicemailOpen: true });

    // Only the caller, only a voice clip.
    expect((await leave(zoe, call.callId, await voiceClip(zoe))).status).toBe(403);
    const ok = await leave(owner, call.callId, await voiceClip(owner));
    expect(ok.status).toBe(200);
    expect(ok.body.voicemail).toMatchObject({ durationMs: 4200, listenedAt: null });
    const msgs = await api<Message[]>(h, 'GET', `/v1/conversations/${conv}/messages`, {
      token: zoe.accessToken,
    });
    const sent = msgs.body.find((m) => m.messageId === ok.body.voicemail!.messageId);
    expect(sent?.attachments?.[0]?.recording).toBe('voice');

    // Zoe sees it under Calls → Voicemail, plays it, and it is no longer new.
    const box = await api<{
      items: { callId: string; voicemail: { listenedAt: string | null } }[];
    }>(h, 'GET', '/v1/calls/history?filter=voicemail', { token: zoe.accessToken });
    expect(box.body.items.map((i) => i.callId)).toEqual([call.callId]);
    expect(box.body.items[0]!.voicemail.listenedAt).toBeNull();
    expect((await post(owner, `/v1/calls/${call.callId}/voicemail/listened`)).status).toBe(403);
    const heard = await api<Call>(h, 'POST', `/v1/calls/${call.callId}/voicemail/listened`, {
      token: zoe.accessToken,
    });
    expect(heard.body.voicemail?.listenedAt).toBeTruthy();

    // Voice messages turned off: the caller isn't offered one and can't send one.
    await setPrefs(zoe, { voicemail: 'nobody' });
    const closed = (await callOf(owner, conv, 'audio')).body.call;
    connected(closed.callId);
    // The push attempt is recorded just after the call starts: until then it counts as ringing.
    for (let i = 0; i < 20 && (await getCall(closed.callId)).status === 'live'; i++) {
      await new Promise((r) => setTimeout(r, 50));
      await sweep(soon(7_000));
    }
    expect(await getCall(closed.callId)).toMatchObject({ status: 'ended', unanswered: 'offline' });
    expect((await getCall(closed.callId)).voicemailOpen).toBeUndefined();
    expect((await leave(owner, closed.callId, await voiceClip(owner))).status).toBe(403);
    await setPrefs(zoe, {});
  });
});

describe('call lifecycle (docs/calls.md → Call lifecycle)', () => {
  let ann: Session;
  let bob: Session;
  let annSocket: ClientSocket;
  let bobSocket: ClientSocket;
  let chat: string;
  const start = async (s: Session, conv = chat, dev?: string) =>
    (
      await api<CallJoinResponse>(h, 'POST', `/v1/conversations/${conv}/calls`, {
        token: s.accessToken,
        body: { media: 'audio', ...(dev ? { device: dev } : {}) },
      })
    ).body;
  const join = (s: Session, id: string, body: Record<string, unknown> = {}) =>
    api<CallJoinResponse>(h, 'POST', `/v1/calls/${id}/join`, { token: s.accessToken, body });
  const get = async (s: Session, id: string) =>
    (await api<Call>(h, 'GET', `/v1/calls/${id}`, { token: s.accessToken })).body;
  const ringingFor = async (s: Session) =>
    (await api<CallRingingEvent[]>(h, 'GET', '/v1/calls/ringing', { token: s.accessToken })).body;
  const stateOf = (c: Call, s: Session) =>
    c.participants.find((p) => p.userId === s.user.userId)?.state;
  const enterRoom = (id: string, ...who: Session[]) =>
    who.forEach((s) => sfu.rooms.get(roomOf(id))!.add(s.user.userId));
  const dmOf = async (a: Session, b: Session) =>
    (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: a.accessToken,
        body: { kind: 'dm', memberIds: [b.user.userId] },
      })
    ).body.conversationId;

  // Two people from different organisations: their calls run on the personal accounts.
  beforeAll(async () => {
    const link = async (s: Session) =>
      (
        await api<Session>(h, 'POST', '/v1/network/link', {
          token: s.accessToken,
          body: { device: device() },
        })
      ).body;
    ann = await link((await registerTenant(h, 'Ann Calls Co')).session);
    bob = await link((await registerTenant(h, 'Bob Calls Co')).session);
    const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
      token: ann.accessToken,
      body: { clientActionId: uuidv7(), toUserId: bob.user.userId, circle: 'friends', message: '' },
    });
    await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      token: bob.accessToken,
      body: { clientActionId: uuidv7(), accept: true, circle: 'friends' },
    });
    chat = await dmOf(ann, bob);
    annSocket = await connect(h, ann.accessToken);
    bobSocket = await connect(h, bob.accessToken);
  });
  afterAll(() => {
    annSocket?.disconnect();
    bobSocket?.disconnect();
  });

  it('a call that started while the app was reloading still rings, until it is answered', async () => {
    const { call } = await start(ann);
    const [ring] = await ringingFor(bob);
    expect(ring).toMatchObject({
      callerId: ann.user.userId,
      conversationId: chat,
      media: 'audio',
      call: { callId: call.callId },
    });
    expect(ring!.ringForMs).toBeGreaterThan(5000);
    expect(await ringingFor(ann)).toEqual([]);
    await join(bob, call.callId, { answer: true, device: 'tab-1' });
    expect(await ringingFor(bob)).toEqual([]);
    await post(bob, `/v1/calls/${call.callId}/leave`);
  });

  it('only the first device to accept gets in; the same one may repeat it', async () => {
    const { call } = await start(ann);
    const both = await Promise.all([
      join(bob, call.callId, { answer: true, device: 'phone' }),
      join(bob, call.callId, { answer: true, device: 'laptop' }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const won = both[0].status === 200 ? 'phone' : 'laptop';
    const lost = both.find((r) => r.status === 409)!;
    expect(JSON.stringify(lost.body)).toContain('answered_elsewhere');
    expect((await join(bob, call.callId, { answer: true, device: won })).status).toBe(200);
    // Moving the call to another device on purpose is still allowed.
    expect((await join(bob, call.callId, { device: 'tablet' })).status).toBe(200);
    await post(bob, `/v1/calls/${call.callId}/leave`);
    expect((await get(ann, call.callId)).status).toBe('ended');
  });

  it('starting another call hangs up the one I am in, for the other person too', async () => {
    const first = (await start(owner, await dmOf(owner, ravi))).call;
    await join(ravi, first.callId, { answer: true, device: 'r' });
    enterRoom(first.callId, owner, ravi);
    const second = (await start(owner, await dmOf(owner, mia))).call;
    expect((await get(owner, first.callId)).status).toBe('ended');
    expect((await get(owner, second.callId)).status).toBe('live');
    await post(owner, `/v1/calls/${second.callId}/leave`);
  });

  it('leaving a group for another call removes only me from its media room', async () => {
    const g = (await start(owner, group.conversationId)).call;
    await join(ravi, g.callId);
    await join(mia, g.callId);
    enterRoom(g.callId, owner, ravi, mia);
    const other = (await start(owner, await dmOf(owner, ravi))).call;
    const now = await get(ravi, g.callId);
    expect(now.status).toBe('live');
    expect(stateOf(now, owner)).toBe('left');
    expect(
      sfu.calls.some(
        (c) => c.method === 'RemoveParticipant' && c.body.identity === owner.user.userId,
      ),
    ).toBe(true);
    await post(owner, `/v1/calls/${other.callId}/leave`);
    await post(ravi, `/v1/calls/${g.callId}/leave`);
    await post(mia, `/v1/calls/${g.callId}/leave`);
  });

  it('dialling again after a call died silently rings again instead of opening the dead call', async () => {
    const dead = (await start(ann)).call;
    await join(bob, dead.callId, { answer: true, device: 'b' });
    // Both apps were killed: nobody is in the room and nothing told the server.
    await h.app
      .get(TenantDb)
      .for(ann.tenant.tenantId)
      .calls.updateOne(
        { _id: dead.callId },
        {
          $set: {
            'participants.$[].state': 'left',
            'participants.$[].leftAt': new Date(),
            'participants.$[].reconnectUntil': null,
          },
        },
      );
    const ring = nextEvent(bobSocket, 'call:ringing');
    const { call } = await start(ann);
    expect(call.callId).not.toBe(dead.callId);
    expect((await ring).call.callId).toBe(call.callId);
    await post(ann, `/v1/calls/${call.callId}/leave`);
    expect(await ringingFor(bob)).toEqual([]);
  });

  it('a notification can decline, and stops ringing once the call is over (no sign-in)', async () => {
    const reach = h.app.get(CallReachService);
    const { call } = await start(ann);
    const ack = reach.ackToken(ann.tenant.tenantId, call.callId, bob.user.userId);
    const ask = async (path: string, token: unknown = ack) =>
      api<{ ringing?: boolean }>(h, 'POST', `/v1/calls/${path}`, { body: { ack: token } });
    expect((await ask('ring-state')).body.ringing).toBe(true);
    expect((await ask('ring-state', `${ack}x`)).status).toBe(400);
    expect((await ask('ring-decline', 'forged')).status).toBe(400);
    const ended = nextEvent(annSocket, 'call:ended');
    expect((await ask('ring-decline')).status).toBe(200);
    expect(await ended).toMatchObject({ callId: call.callId, unanswered: 'declined' });
    expect((await ask('ring-state')).body.ringing).toBe(false);
    // Pressed again, or late: nothing changes.
    expect((await ask('ring-decline')).status).toBe(200);
  });

  it('counts talking time from the moment they pick up, and names a cancelled call', async () => {
    const calls = h.app.get(TenantDb).for(ann.tenant.tenantId).calls;
    const { call } = await start(ann);
    // It rang for 30 seconds before the answer.
    await calls.updateOne(
      { _id: call.callId },
      { $set: { startedAt: new Date(Date.now() - 30_000) } },
    );
    await join(bob, call.callId, { answer: true, device: 'b' });
    await post(ann, `/v1/calls/${call.callId}/leave`);
    const cancelled = (await start(ann)).call;
    await post(ann, `/v1/calls/${cancelled.callId}/leave`);

    const log = async (s: Session) =>
      (await api<CallLogPage>(h, 'GET', '/v1/calls/history', { token: s.accessToken })).body.items;
    const mine = await log(ann);
    const theirs = await log(bob);
    const of = (l: CallLogEntry[], id: string) => l.filter((e) => e.callId === id);
    expect(of(mine, call.callId)).toHaveLength(1);
    expect(of(mine, call.callId)[0]!.durationSec).toBeLessThan(5);
    expect(callLogLabel(of(mine, cancelled.callId)[0]!)).toBe('Cancelled');
    expect(of(theirs, cancelled.callId)[0]).toMatchObject({
      direction: 'incoming',
      outcome: 'missed',
    });
  });

  it('a closed tab ends the call after the short wait, though the media server still lists it', async () => {
    const { call } = await start(ann);
    await join(bob, call.callId, { answer: true, device: 'b' });
    enterRoom(call.callId, ann, bob);
    await api(h, 'POST', `/v1/calls/${call.callId}/leave`, {
      token: bob.accessToken,
      body: { reason: 'unload' },
    });
    await sweep(new Date(Date.now() + 5000));
    const waiting = await get(ann, call.callId);
    expect(waiting.status).toBe('live');
    expect(waiting.participants.find((p) => p.userId === bob.user.userId)).toMatchObject({
      state: 'left',
      reconnecting: true,
    });
    await sweep(new Date(Date.now() + 31_000));
    expect((await get(ann, call.callId)).status).toBe('ended');
  });

  it('opens the media room again when someone rejoins after the media server restarted', async () => {
    const { call } = await start(ann);
    await join(bob, call.callId, { answer: true, device: 'b' });
    const room = roomOf(call.callId);
    sfu.rooms.delete(room);
    expect((await join(bob, call.callId, { device: 'b' })).status).toBe(200);
    expect(sfu.rooms.has(room)).toBe(true);
    await post(ann, `/v1/calls/${call.callId}/leave`);
    // Not for a call that is over.
    expect((await join(bob, call.callId)).status).toBe(409);
    expect(sfu.rooms.has(room)).toBe(false);
  });

  it('a late message from the media server never undoes a hang-up', async () => {
    const hook = async (event: string, room: string, s: Session) => {
      const body = JSON.stringify({
        event,
        room: { name: room },
        participant: { identity: s.user.userId },
      });
      const auth = await new SignJWT({
        sha256: createHash('sha256').update(body).digest('base64'),
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer(KEY)
        .setExpirationTime('5m')
        .sign(new TextEncoder().encode(SECRET));
      return fetch(`${h.url}/v1/calls/livekit/webhook`, {
        method: 'POST',
        headers: { 'content-type': 'application/webhook+json', authorization: auth },
        body,
      });
    };
    // Dialled and cancelled at once: "left" from the media server overlaps the hang-up.
    for (let i = 0; i < 12; i++) {
      const { call } = await start(ann);
      const room = roomOf(call.callId);
      await Promise.all([
        hook('participant_left', room, ann),
        post(ann, `/v1/calls/${call.callId}/leave`),
      ]);
      expect((await get(ann, call.callId)).status).toBe('ended');
      expect(await ringingFor(bob)).toEqual([]);
    }
    // "Joined" after they hung up a group call: still out.
    const g = (await start(owner, group.conversationId)).call;
    const room = roomOf(g.callId);
    await join(ravi, g.callId);
    await join(mia, g.callId);
    await post(ravi, `/v1/calls/${g.callId}/leave`);
    await hook('participant_joined', room, ravi);
    expect(stateOf(await get(owner, g.callId), ravi)).toBe('left');
    await post(owner, `/v1/calls/${g.callId}/end`);
  });

  it('inviting someone back rings them afresh', async () => {
    const g = (await start(owner, group.conversationId)).call;
    await join(ravi, g.callId);
    await post(mia, `/v1/calls/${g.callId}/ringing`);
    await post(mia, `/v1/calls/${g.callId}/decline`);
    enterRoom(g.callId, owner, ravi);
    await api(h, 'POST', `/v1/calls/${g.callId}/invite`, {
      token: owner.accessToken,
      body: { userIds: [mia.user.userId] },
    });
    // A moment later the old answer must not end the new ring.
    await sweep(new Date(Date.now() + 1000));
    expect(stateOf(await get(owner, g.callId), mia)).toBe('ringing');
    expect((await ringingFor(mia)).map((r) => r.call.callId)).toEqual([g.callId]);
    await post(owner, `/v1/calls/${g.callId}/end`);
  });

  it('both people hanging up at once ends the call once', async () => {
    const { call } = await start(ann);
    await join(bob, call.callId, { answer: true, device: 'b' });
    let ends = 0;
    const count = (c: Call) => c.callId === call.callId && ends++;
    annSocket.on('call:ended', count);
    await Promise.all([
      post(ann, `/v1/calls/${call.callId}/leave`),
      post(bob, `/v1/calls/${call.callId}/leave`),
    ]);
    await new Promise((r) => setTimeout(r, 200));
    annSocket.off('call:ended', count);
    expect(ends).toBe(1);
    expect((await get(ann, call.callId)).status).toBe('ended');
  });
});
