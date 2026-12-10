import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeJwt, jwtVerify } from 'jose';
import type { Call, CallJoinResponse, Conversation, Session } from '@sampledge/contracts';
import {
  api,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

const KEY = 'sampledge';
const SECRET = 'test-secret-test-secret-test-secret-1234';

/** LiveKit RoomService stand-in: rooms, who is in them, and their published tracks. */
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
      if (method === 'GetParticipant')
        return res.end(
          JSON.stringify({
            identity: body.identity,
            tracks: [
              { sid: `TR_mic_${body.identity}`, source: 'MICROPHONE', muted: false },
              { sid: `TR_cam_${body.identity}`, source: 1, muted: false },
            ],
          }),
        );
      res.end('{}');
    });
  });
  return { server, rooms, calls };
}

let h: Harness;
let sfu: ReturnType<typeof fakeSfu>;
let owner: Session;
let ravi: Session;
let mia: Session;
let outsider: Session;
let group: Conversation;
let dm: Conversation;
let outsiderSocket: ClientSocket;

const startCall = (s: Session, conversationId: string, media: 'audio' | 'video') =>
  api<CallJoinResponse>(h, 'POST', `/v1/conversations/${conversationId}/calls`, {
    token: s.accessToken,
    body: { media },
  });
const post = <T = Call>(s: Session, path: string, body?: unknown) =>
  api<T>(h, 'POST', path, { token: s.accessToken, body });
const roomOf = (callId: string) => [...sfu.rooms.keys()].find((r) => r.endsWith(callId))!;
const sourcesOf = (token: string) =>
  (decodeJwt(token).video as { canPublishSources?: string[] }).canPublishSources;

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
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  outsider = await inviteAndLogin(h, owner, t.slug, 'Olu Added');
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Desk', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
  outsiderSocket = await connect(h, outsider.accessToken);
});
afterAll(async () => {
  outsiderSocket?.disconnect();
  await h.close();
  sfu.server.close();
});

describe('voice and video calls', () => {
  it('lets a voice call send sound only, and a video call camera, sound and screen', async () => {
    const voice = await startCall(owner, dm.conversationId, 'audio');
    expect(voice.status).toBe(200);
    expect(sourcesOf(voice.body.join.token)).toEqual(['microphone']);
    // The person answering a voice call gets the same sound-only permission.
    const answer = await post<CallJoinResponse>(ravi, `/v1/calls/${voice.body.call.callId}/join`);
    expect(sourcesOf(answer.body.join.token)).toEqual(['microphone']);
    await post(owner, `/v1/calls/${voice.body.call.callId}/end`);

    const video = await startCall(owner, group.conversationId, 'video');
    expect(sourcesOf(video.body.join.token)).toEqual(
      expect.arrayContaining(['camera', 'microphone', 'screen_share']),
    );
    await post(owner, `/v1/calls/${video.body.call.callId}/end`);
  });

  it('switches a voice call to video for everyone in it, and back', async () => {
    const { call } = (await startCall(owner, dm.conversationId, 'audio')).body;
    const room = roomOf(call.callId);
    sfu.rooms.get(room)!.add(owner.user.userId).add(ravi.user.userId);

    // Only someone in the call can switch it.
    const early = await post(ravi, `/v1/calls/${call.callId}/media`, { media: 'video' });
    expect(early.status).toBe(403);
    await post(ravi, `/v1/calls/${call.callId}/join`);

    const before = sfu.calls.length;
    const res = await post(ravi, `/v1/calls/${call.callId}/media`, { media: 'video' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ media: 'video', mediaChangedBy: ravi.user.userId });
    const updates = sfu.calls.slice(before).filter((c) => c.method === 'UpdateParticipant');
    expect(updates.map((u) => u.body.identity).sort()).toEqual(
      [owner.user.userId, ravi.user.userId].sort(),
    );
    expect(
      (updates[0]!.body.permission as { can_publish_sources: string[] }).can_publish_sources,
    ).toContain('CAMERA');
    // Someone joining now gets a video token.
    const rejoin = await post<CallJoinResponse>(owner, `/v1/calls/${call.callId}/join`);
    expect(sourcesOf(rejoin.body.join.token)).toContain('camera');

    const back = await post(owner, `/v1/calls/${call.callId}/media`, { media: 'audio' });
    expect(back.body.media).toBe('audio');
    const last = sfu.calls.filter((c) => c.method === 'UpdateParticipant').at(-1)!;
    expect((last.body.permission as { can_publish_sources: string[] }).can_publish_sources).toEqual(
      ['MICROPHONE'],
    );
    const bad = await post(owner, `/v1/calls/${call.callId}/media`, { media: 'hologram' });
    expect(bad.status).toBe(400);
    await post(owner, `/v1/calls/${call.callId}/end`);
  });

  it('adds someone from outside the conversation to this call only', async () => {
    const { call } = (await startCall(owner, dm.conversationId, 'audio')).body;
    // Not added yet: the call is invisible to them.
    expect(
      (await api(h, 'GET', `/v1/calls/${call.callId}`, { token: outsider.accessToken })).status,
    ).toBe(404);

    const ringing = nextEvent(outsiderSocket, 'call:ringing');
    const res = await post(owner, `/v1/calls/${call.callId}/invite`, {
      userIds: [outsider.user.userId],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const added = res.body.participants.find((p) => p.userId === outsider.user.userId);
    expect(added).toMatchObject({ state: 'ringing', addedBy: owner.user.userId });
    const e = await ringing;
    expect(e).toMatchObject({ callerId: owner.user.userId, media: 'audio', group: true });

    // They can answer and get a sound-only token, but still can't read the conversation.
    const join = await post<CallJoinResponse>(outsider, `/v1/calls/${call.callId}/join`);
    expect(join.status).toBe(200);
    expect(sourcesOf(join.body.join.token)).toEqual(['microphone']);
    const chat = await api(h, 'GET', `/v1/conversations/${dm.conversationId}/messages`, {
      token: outsider.accessToken,
    });
    expect(chat.status).not.toBe(200);

    // Ringing someone already in the call does nothing; an empty list is refused.
    const again = await post(owner, `/v1/calls/${call.callId}/invite`, {
      userIds: [outsider.user.userId],
    });
    expect(again.body.participants.filter((p) => p.userId === outsider.user.userId)).toHaveLength(
      1,
    );
    expect((await post(owner, `/v1/calls/${call.callId}/invite`, { userIds: [] })).status).toBe(
      400,
    );
    // Only people in the call can add others.
    expect(
      (await post(mia, `/v1/calls/${call.callId}/invite`, { userIds: [mia.user.userId] })).status,
    ).toBe(404);
    await post(owner, `/v1/calls/${call.callId}/end`);
  });

  it('rings a conversation member again after they missed or declined', async () => {
    const { call } = (await startCall(owner, group.conversationId, 'video')).body;
    await post(mia, `/v1/calls/${call.callId}/decline`);
    await post(ravi, `/v1/calls/${call.callId}/join`);
    const res = await post(ravi, `/v1/calls/${call.callId}/invite`, {
      userIds: [mia.user.userId],
    });
    const m = res.body.participants.find((p) => p.userId === mia.user.userId);
    expect(m?.state).toBe('ringing');
    expect(m?.addedBy ?? null).toBeNull();
    await post(owner, `/v1/calls/${call.callId}/end`);
  });

  it('lets the caller mute or remove people, and nobody else', async () => {
    const { call } = (await startCall(owner, group.conversationId, 'video')).body;
    const room = roomOf(call.callId);
    sfu.rooms.get(room)!.add(owner.user.userId).add(ravi.user.userId).add(mia.user.userId);
    await post(ravi, `/v1/calls/${call.callId}/join`);
    await post(mia, `/v1/calls/${call.callId}/join`);

    const denied = await post(
      mia,
      `/v1/calls/${call.callId}/participants/${ravi.user.userId}/mute`,
    );
    expect(denied.status).toBe(403);

    const mute = await post(
      owner,
      `/v1/calls/${call.callId}/participants/${ravi.user.userId}/mute`,
    );
    expect(mute.status).toBe(200);
    const muted = sfu.calls.filter((c) => c.method === 'MutePublishedTrack').at(-1)!;
    expect(muted.body).toMatchObject({
      room,
      identity: ravi.user.userId,
      track_sid: `TR_mic_${ravi.user.userId}`,
      muted: true,
    });
    // Only the microphone, never the camera.
    expect(sfu.calls.filter((c) => c.method === 'MutePublishedTrack')).toHaveLength(1);

    const removed = await post(
      owner,
      `/v1/calls/${call.callId}/participants/${mia.user.userId}/remove`,
    );
    expect(removed.status).toBe(200);
    expect(removed.body.participants.find((p) => p.userId === mia.user.userId)?.state).toBe('left');
    expect(
      sfu.calls.some(
        (c) => c.method === 'RemoveParticipant' && c.body.identity === mia.user.userId,
      ),
    ).toBe(true);
    const unknown = await post(
      owner,
      `/v1/calls/${call.callId}/participants/${ravi.user.userId}/kick`,
    );
    expect(unknown.status).toBe(404);
    await post(owner, `/v1/calls/${call.callId}/end`);
  });
});
