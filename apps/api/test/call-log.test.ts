import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  CallJoinResponse,
  CallLogPage,
  CallLogSummary,
  Conversation,
  NotificationPage,
  Session,
} from '@sampledge/contracts';
import { CallsService } from '../src/calls/calls.service.js';
import { uuidv7 } from '@sampledge/contracts';
import {
  api,
  device,
  connect,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

const SECRET = 'call-log-test-secret-call-log-test-0123';

/** Answers LiveKit RoomService calls with empty success (enough to start and end calls). */
function fakeSfu() {
  const server: Server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      res.end(req.url?.endsWith('ListParticipants') ? '{"participants":[]}' : '{}');
    });
  });
  return server;
}

let h: Harness;
let sfu: Server;
let owner: Session;
let ravi: Session;
let mia: Session;
let dm: Conversation;
let group: Conversation;
let raviSocket: ClientSocket;
// A second organization on Jitsi.
let jOwner: Session;
let jRavi: Session;
let jDm: Conversation;

const start = (s: Session, conversationId: string, media: 'audio' | 'video') =>
  api<CallJoinResponse>(h, 'POST', `/v1/conversations/${conversationId}/calls`, {
    token: s.accessToken,
    body: { media },
  });
const post = (s: Session, path: string, body?: unknown) =>
  api(h, 'POST', path, { token: s.accessToken, body });
const history = (s: Session, query = '') =>
  api<CallLogPage>(h, 'GET', `/v1/calls/history${query}`, { token: s.accessToken });
const summary = (s: Session) =>
  api<CallLogSummary>(h, 'GET', '/v1/calls/history/summary', { token: s.accessToken });

beforeAll(async () => {
  sfu = fakeSfu();
  await new Promise<void>((r) => sfu.listen(0, '127.0.0.1', r));
  const port = (sfu.address() as { port: number }).port;
  h = await startHarness({
    LIVEKIT_PUBLIC_URL: 'ws://rtc.example.test',
    LIVEKIT_API_URL: `http://127.0.0.1:${port}`,
    LIVEKIT_API_KEY: 'sampledge',
    LIVEKIT_API_SECRET: 'test-secret-test-secret-test-secret-1234',
  });
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  dm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'dm', memberIds: [ravi.user.userId] },
    })
  ).body;
  group = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: owner.accessToken,
      body: { kind: 'group', name: 'Bid team', memberIds: [ravi.user.userId, mia.user.userId] },
    })
  ).body;
  raviSocket = await connect(h, ravi.accessToken);

  const j = await registerTenant(h, 'Jitsi Org');
  jOwner = j.session;
  jRavi = await inviteAndLogin(h, jOwner, j.slug, 'Ravi Jitsi');
  await api(h, 'PUT', '/v1/admin/integrations/jitsi', {
    token: jOwner.accessToken,
    body: {
      enabled: true,
      values: { serverUrl: 'https://meet.example.test', appId: 'sampconnect', appSecret: SECRET },
    },
  });
  jDm = (
    await api<Conversation>(h, 'POST', '/v1/conversations', {
      token: jOwner.accessToken,
      body: { kind: 'dm', memberIds: [jRavi.user.userId] },
    })
  ).body;
});
afterAll(async () => {
  raviSocket?.disconnect();
  await h.close();
  sfu.close();
});

describe('call history', () => {
  it('logs an answered one-to-one voice call for both people, with direction and duration', async () => {
    const changed = nextEvent(raviSocket, 'calllog:changed', (e) => e.reason === 'call');
    const { call } = (await start(owner, dm.conversationId, 'audio')).body;
    await changed; // Ravi's log updates live when the call rings
    await post(ravi, `/v1/calls/${call.callId}/join`);
    await post(ravi, `/v1/calls/${call.callId}/leave`);
    await post(owner, `/v1/calls/${call.callId}/leave`);

    const mine = (await history(owner)).body.items[0]!;
    expect(mine).toMatchObject({
      callId: call.callId,
      media: 'audio',
      engine: 'livekit',
      direction: 'outgoing',
      outcome: 'answered',
      group: false,
      conversationKind: 'dm',
      peopleCount: 1,
    });
    expect(mine.people[0]).toMatchObject({ userId: ravi.user.userId, displayName: 'Ravi Kumar' });
    expect(mine.durationSec).toBeGreaterThanOrEqual(0);
    expect((await history(ravi)).body.items[0]).toMatchObject({
      callId: call.callId,
      direction: 'incoming',
      outcome: 'answered',
    });
  });

  it('counts a missed group video call toward the badge until Calls is opened', async () => {
    const { call } = (await start(owner, group.conversationId, 'video')).body;
    // Nobody answers before the ring times out.
    await h.app.get(CallsService).sweep(new Date(Date.now() + 10 * 60_000));
    await post(owner, `/v1/calls/${call.callId}/leave`);

    const ravisLog = (await history(ravi)).body;
    expect(ravisLog.items[0]).toMatchObject({
      callId: call.callId,
      outcome: 'missed',
      group: true,
      conversationName: 'Bid team',
      media: 'video',
    });
    expect(ravisLog.items[0]!.people[0]!.userId).toBe(owner.user.userId); // caller first
    expect(ravisLog.missedUnseen).toBe(1);
    expect((await history(owner)).body.items[0]).toMatchObject({ outcome: 'unanswered' });
    expect((await history(ravi, '?filter=missed')).body.items.map((i) => i.callId)).toEqual([
      call.callId,
    ]);
    expect(
      (await history(ravi, '?filter=voice')).body.items.every((i) => i.media === 'audio'),
    ).toBe(true);

    // Also in SampAlert, unread, until Calls is opened.
    const alerts = async () =>
      (
        await api<NotificationPage>(h, 'GET', '/v1/notifications?topic=calls', {
          token: ravi.accessToken,
        })
      ).body.items;
    expect(await alerts()).toMatchObject([
      { kind: 'call_missed', callId: call.callId, actorId: owner.user.userId, readAt: null },
    ]);

    const seen = nextEvent(raviSocket, 'calllog:changed', (e) => e.reason === 'seen');
    await post(ravi, '/v1/calls/history/seen');
    expect((await seen).missedUnseen).toBe(0);
    expect((await summary(ravi)).body.missedUnseen).toBe(0);
    expect((await alerts())[0]!.readAt).toBeTruthy();
    // Still in the missed list; only the badge was cleared.
    expect((await history(ravi, '?filter=missed')).body.items).toHaveLength(1);
  });

  it('logs a declined call as declined for the person who said no', async () => {
    const { call } = (await start(owner, dm.conversationId, 'video')).body;
    await post(ravi, `/v1/calls/${call.callId}/decline`);
    expect((await history(ravi)).body.items[0]).toMatchObject({
      callId: call.callId,
      outcome: 'declined',
    });
    expect((await history(owner)).body.items[0]).toMatchObject({ outcome: 'unanswered' });
    expect((await summary(ravi)).body.missedUnseen).toBe(0);
  });

  it('lets each person remove entries or clear their own log without touching anyone else', async () => {
    const before = (await history(ravi)).body.items;
    const removed = nextEvent(raviSocket, 'calllog:changed', (e) => e.reason === 'removed');
    await post(ravi, '/v1/calls/history/remove', { callIds: [before[0]!.callId] });
    await removed;
    const after = (await history(ravi)).body.items;
    expect(after.map((i) => i.callId)).not.toContain(before[0]!.callId);
    expect((await history(owner)).body.items.map((i) => i.callId)).toContain(before[0]!.callId);

    await post(ravi, '/v1/calls/history/clear');
    expect((await history(ravi)).body.items).toHaveLength(0);
    expect((await history(owner)).body.items.length).toBeGreaterThan(0);
    // Mia was never in the one-to-one calls.
    expect(
      (await history(mia)).body.items.every((i) => i.conversationId === group.conversationId),
    ).toBe(true);
  });

  it('pages with nextBefore and filters by conversation', async () => {
    const page = (await history(owner, '?limit=2')).body;
    expect(page.items).toHaveLength(2);
    expect(page.nextBefore).toBeTruthy();
    const next = (await history(owner, `?limit=2&before=${encodeURIComponent(page.nextBefore!)}`))
      .body;
    expect(next.items.length).toBeGreaterThan(0);
    expect(next.items[0]!.startedAt < page.items[1]!.startedAt).toBe(true);
    const inDm = (await history(owner, `?conversationId=${dm.conversationId}`)).body.items;
    expect(inDm.every((i) => i.conversationId === dm.conversationId)).toBe(true);
  });

  it('logs calls on the Jitsi engine too', async () => {
    const { call, join } = (await start(jOwner, jDm.conversationId, 'video')).body;
    expect(join.engine).toBe('jitsi');
    await post(jRavi, `/v1/calls/${call.callId}/join`);
    await post(jRavi, `/v1/calls/${call.callId}/leave`);
    await post(jOwner, `/v1/calls/${call.callId}/leave`);
    expect((await history(jRavi)).body.items[0]).toMatchObject({
      callId: call.callId,
      engine: 'jitsi',
      direction: 'incoming',
      outcome: 'answered',
    });
    // Organizations never see each other's calls.
    expect((await history(jOwner)).body.items).toHaveLength(1);
  });

  it('works the same in the personal (SampConnect Network) account', async () => {
    const link = async (s: Session) =>
      (
        await api<Session>(h, 'POST', '/v1/network/link', {
          token: s.accessToken,
          body: { device: device() },
        })
      ).body;
    const priyaNet = await link(owner);
    // Someone outside the organization: colleagues chat in their work chat (docs/unified-app.md).
    const miaNet = await link((await registerTenant(h, 'Outside Panels')).session);
    const req = await api<{ requestId: string }>(h, 'POST', '/v1/network/requests', {
      token: priyaNet.accessToken,
      body: { clientActionId: uuidv7(), toUserId: miaNet.user.userId, circle: 'friends' },
    });
    await api(h, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      token: miaNet.accessToken,
      body: { clientActionId: uuidv7(), accept: true, circle: 'friends' },
    });
    const netDm = (
      await api<Conversation>(h, 'POST', '/v1/conversations', {
        token: priyaNet.accessToken,
        body: { kind: 'dm', memberIds: [miaNet.user.userId] },
      })
    ).body;
    const { call } = (await start(priyaNet, netDm.conversationId, 'audio')).body;
    await post(priyaNet, `/v1/calls/${call.callId}/leave`); // Mia never picks up

    const miasLog = await history(miaNet);
    expect(miasLog.status).toBe(200);
    expect(miasLog.body.items.map((i) => i.callId)).toEqual([call.callId]);
    expect(miasLog.body.items[0]).toMatchObject({ outcome: 'missed', direction: 'incoming' });
    expect(miasLog.body.missedUnseen).toBe(1);
    expect((await post(miaNet, '/v1/calls/history/seen')).status).toBe(200);
    expect((await summary(miaNet)).body.missedUnseen).toBe(0);
    // Work and personal logs stay apart.
    expect((await history(mia)).body.items.map((i) => i.callId)).not.toContain(call.callId);
  });

  it('needs a signed-in person', async () => {
    expect((await api(h, 'GET', '/v1/calls/history')).status).toBe(401);
  });
});
