import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  recordingOutcomeText,
  type CallJoinResponse,
  type CallRecord,
  type CallRecordState,
  type Conversation,
  type Session,
} from '@sampledge/contracts';
import { CallRecordsService } from '../src/call-records/call-records.service.js';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Requests to record a call (docs/call-records.md → Recording requests): answers, statuses,
 * people who join, leave or change their mind, and a server recorder that doesn't answer.
 */
let egress: 'ok' | 'down' = 'ok';
let egressStarts = 0;
let h: Harness;
let sfu: Server;
let owner: Session;
let ravi: Session;
let mia: Session;
let team: Conversation;

const req = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const state = async (s: Session, callId: string) =>
  (await req<CallRecordState>(s, 'GET', `/v1/calls/${callId}/record`)).body;
const latest = (r: CallRecord | null) => r!.requests.at(-1)!;
async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean, ms = 8000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await read();
    if (ok(v)) return v;
    if (Date.now() > end) throw new Error(`timed out: ${JSON.stringify(v)?.slice(0, 600)}`);
    await new Promise((r) => setTimeout(r, 60));
  }
}

async function liveCall(people: Session[], media: 'audio' | 'video' = 'video') {
  const start = await req<CallJoinResponse>(
    owner,
    'POST',
    `/v1/conversations/${team.conversationId}/calls`,
    { media },
  );
  const callId = start.body.call.callId;
  for (const p of people)
    expect((await req(p, 'POST', `/v1/calls/${callId}/join`)).status).toBe(200);
  return callId;
}
const end = (callId: string) => req(owner, 'POST', `/v1/calls/${callId}/end`);
const ask = (callId: string, body: object = {}) =>
  req<CallRecord>(owner, 'POST', `/v1/calls/${callId}/record`, {
    mode: 'full',
    audio: false,
    transcript: false,
    source: 'app',
    canRecordHere: true,
    ...body,
  });
const answer = (s: Session, r: CallRecord, accept: boolean, requestId?: string) =>
  req<CallRecord>(s, 'POST', `/v1/call-records/${r.recordId}/consent`, {
    accept,
    requestId: requestId ?? r.session?.sessionId,
  });
/** The asker's browser starts sending: recording has really begun. */
const begin = (r: CallRecord) =>
  req(owner, 'POST', `/v1/call-records/${r.recordId}/files`, {
    sessionId: r.session!.sessionId,
    kind: 'video',
    mimeType: 'video/webm',
  });

beforeAll(async () => {
  sfu = createServer((rq, res) => {
    rq.resume();
    rq.on('end', () => {
      res.setHeader('content-type', 'application/json');
      const method = rq.url!.split('/').pop()!;
      if (method === 'ListParticipants') return res.end('{"participants":[]}');
      if (method === 'StartRoomCompositeEgress') {
        egressStarts++;
        if (egress === 'down') {
          res.statusCode = 503;
          return res.end('{"code":"unavailable","msg":"no response from servers"}');
        }
        return res.end(
          JSON.stringify({ egress_id: `EG_${egressStarts}`, status: 'EGRESS_ACTIVE' }),
        );
      }
      res.end('{}');
    });
  });
  await new Promise<void>((r) => sfu.listen(0, '127.0.0.1', r));
  h = await startHarness({
    LIVEKIT_PUBLIC_URL: 'ws://rtc.example.test',
    LIVEKIT_API_URL: `http://127.0.0.1:${(sfu.address() as AddressInfo).port}`,
    LIVEKIT_API_KEY: 'sampledge',
    LIVEKIT_API_SECRET: 'test-secret-test-secret-test-secret-1234',
    RECORDINGS_SPOOL_DIR: mkdtempSync(join(tmpdir(), 'spool-')),
  });
  const t = await registerTenant(h, 'Consent Labs');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  team = (
    await req<Conversation>(owner, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Consent team',
      memberIds: [ravi.user.userId, mia.user.userId],
    })
  ).body;
});
afterAll(async () => {
  await h?.close();
  sfu?.close();
});

describe('requests to record a call', () => {
  it('goes pending → approved → recording → stopped, with who, when and why', async () => {
    const callId = await liveCall([ravi], 'audio');
    const asked = (await ask(callId, { audio: true, reason: '  For the minutes ' })).body;
    expect(latest(asked)).toMatchObject({
      requestId: asked.session!.sessionId,
      callId,
      status: 'pending',
      requestedBy: owner.user.userId,
      reason: 'For the minutes',
      respondedAt: null,
      startedAt: null,
    });
    // The person who is asked sees who asks and why.
    expect((await state(ravi, callId)).record!.session).toMatchObject({
      reason: 'For the minutes',
      startedBy: owner.user.userId,
    });
    const ok = (await answer(ravi, asked, true)).body;
    expect(latest(ok).status).toBe('approved');
    expect(latest(ok).respondedAt).not.toBeNull();
    const file = await req(owner, 'POST', `/v1/call-records/${asked.recordId}/files`, {
      sessionId: asked.session!.sessionId,
      kind: 'audio',
      mimeType: 'audio/webm',
    });
    expect(file.status).toBe(200);
    expect(latest((await state(ravi, callId)).record)).toMatchObject({ status: 'recording' });
    // A second Allow changes nothing.
    expect((await answer(ravi, asked, true)).status).toBe(200);
    await end(callId);
  });

  it('refusing blocks the recording, tells the asker, and the next request works', async () => {
    const callId = await liveCall([ravi]);
    const first = (await ask(callId)).body;
    const no = (await answer(ravi, first, false)).body;
    expect(no.session).toBeNull();
    const seen = latest((await state(owner, callId)).record);
    expect(seen).toMatchObject({
      status: 'rejected',
      endReason: 'declined',
      endedBy: ravi.user.userId,
      startedAt: null,
    });
    expect(recordingOutcomeText(seen, owner.user.userId)?.text).toMatch(
      /Ravi Kumar didn’t allow recording\. Nothing was recorded/,
    );
    expect((await begin(first)).status).toBe(409); // nothing records in the background
    const second = (await ask(callId)).body;
    expect(second.session!.sessionId).not.toBe(first.session!.sessionId);
    // A late click on the old request never answers the new one.
    expect((await answer(ravi, second, true, first.session!.sessionId)).status).toBe(409);
    expect((await state(owner, callId)).record!.session!.state).toBe('consent');
    expect((await answer(ravi, second, true)).body.session!.state).toBe('live');
    expect((await state(owner, callId)).record!.requests).toHaveLength(2);
    await end(callId);
  });

  it('two people asking at once make one request; only everyone’s yes starts it', async () => {
    const callId = await liveCall([ravi, mia]);
    const [x, y] = await Promise.all([ask(callId), ask(callId)]);
    expect(x.body.session!.sessionId).toBe(y.body.session!.sessionId);
    expect((await answer(ravi, x.body, true)).body.session!.state).toBe('consent');
    expect((await answer(mia, x.body, true)).body.session!.state).toBe('live');
    await end(callId);
  });

  it('nobody waits for someone who left before answering', async () => {
    const callId = await liveCall([ravi, mia]);
    const r = (await ask(callId)).body;
    await answer(ravi, r, true);
    await req(mia, 'POST', `/v1/calls/${callId}/leave`);
    const s = await until(
      () => state(owner, callId),
      (v) => v.record?.session?.state === 'live',
    );
    expect(s.record!.session!.consent.find((c) => c.userId === mia.user.userId)?.state).toBe(
      'left',
    );
    await end(callId);
  });

  it('the call ending, or no answer in time, ends the request', async () => {
    const callId = await liveCall([ravi]);
    await ask(callId);
    await end(callId);
    const r = await until(
      () => state(owner, callId),
      (v) => !v.record!.session,
    );
    expect(latest(r.record)).toMatchObject({ status: 'cancelled', endReason: 'call_ended' });

    const c2 = await liveCall([ravi]);
    await ask(c2);
    await h.app.get(CallRecordsService).sweep(new Date(Date.now() + 120_000));
    const late = latest((await state(owner, c2)).record);
    expect(late).toMatchObject({ status: 'cancelled', endReason: 'no_answer' });
    expect(recordingOutcomeText(late, owner.user.userId)?.text).toMatch(/Ravi Kumar didn’t answer/);
    await end(c2);
  });

  it('asks someone who joins later: paused until they answer, goes on with a yes', async () => {
    const callId = await liveCall([ravi]);
    const r = (await ask(callId)).body;
    await answer(ravi, r, true);
    await begin(r);
    await req(mia, 'POST', `/v1/calls/${callId}/join`);
    const waiting = await until(
      () => state(mia, callId),
      (v) => v.record?.session?.state === 'paused',
    );
    expect(waiting.record!.session).toMatchObject({ waitingForConsent: true });
    // Nobody can skip their answer.
    expect((await req(owner, 'POST', `/v1/call-records/${r.recordId}/resume`)).status).toBe(409);
    expect((await answer(mia, waiting.record!, true)).body.session!.state).toBe('live');
    // Ravi takes his yes back: recording stops, and the request says so.
    await answer(ravi, r, false);
    const s = (await state(owner, callId)).record!;
    expect(latest(s)).toMatchObject({
      status: 'stopped',
      endReason: 'consent_withdrawn',
      endedBy: ravi.user.userId,
    });
    await end(callId);
  });

  it('stops when someone who joined later says no', async () => {
    const callId = await liveCall([ravi]);
    const r = (await ask(callId)).body;
    await answer(ravi, r, true);
    await begin(r);
    await req(mia, 'POST', `/v1/calls/${callId}/join`);
    const w = await until(
      () => state(mia, callId),
      (v) => v.record?.session?.state === 'paused',
    );
    const no = (await answer(mia, w.record!, false)).body;
    expect(no.session?.state ?? 'ended').toMatch(/stopping|ended/);
    await end(callId);
  });

  it('a server recorder that doesn’t answer: the asker’s browser takes over, nobody is asked twice', async () => {
    egress = 'down';
    const callId = await liveCall([ravi]);
    const r = (await ask(callId, { source: 'auto' })).body;
    expect(r.session!.source).toBe('server');
    await answer(ravi, r, true);
    const s = await until(
      () => state(owner, callId),
      (v) => v.record?.session?.source === 'app',
    );
    expect(s.record!.session).toMatchObject({
      sessionId: r.session!.sessionId,
      state: 'live',
      tookOver: true,
      recorderId: owner.user.userId,
    });
    expect(s.serverRecorderFailing).toBe(true);
    expect((await begin(r)).status).toBe(200);
    await end(callId);

    // A phone can't take over: the request ends as failed, with the reason.
    const c2 = await liveCall([ravi]);
    const p = (await ask(c2, { source: 'server', canRecordHere: false })).body;
    await answer(ravi, p, true);
    const f = await until(
      () => state(owner, c2),
      (v) => !v.record!.session,
    );
    expect(latest(f.record)).toMatchObject({ status: 'failed', endReason: 'error' });
    expect(latest(f.record).failureReason).toMatch(/could not start/);
    egress = 'ok';
    await end(c2);
  });

  it('a browser that can’t record says why to everyone', async () => {
    const callId = await liveCall([ravi]);
    const r = (await ask(callId)).body;
    await answer(ravi, r, true);
    await req(owner, 'POST', `/v1/call-records/${r.recordId}/stop`, { failure: 'No sound card' });
    expect(latest((await state(ravi, callId)).record)).toMatchObject({
      status: 'failed',
      failureReason: 'No sound card',
    });
    await end(callId);
  });

  it.each(['audio', 'video'] as const)(
    'works between personal accounts in a %s call: refuse, allow, record, stop, private',
    async (media) => {
      const link = async (s: Session) =>
        (await req<Session>(s, 'POST', '/v1/network/link', { device: device() })).body;
      const me = await link(owner);
      const outside = async (name: string) =>
        link((await registerTenant(h, `${name} ${media}`)).session);
      const [friend, stranger] = [await outside('Friend'), await outside('Stranger')];
      const r1 = await req<{ requestId: string }>(me, 'POST', '/v1/network/requests', {
        clientActionId: randomUUID(),
        toUserId: friend.user.userId,
        circle: 'friends',
      });
      await req(friend, 'POST', `/v1/network/requests/${r1.body.requestId}/respond`, {
        clientActionId: randomUUID(),
        accept: true,
        circle: 'friends',
      });
      const dm = await req<Conversation>(me, 'POST', '/v1/conversations', {
        kind: 'dm',
        memberIds: [friend.user.userId],
      });
      const started = await req<CallJoinResponse>(
        me,
        'POST',
        `/v1/conversations/${dm.body.conversationId}/calls`,
        { media },
      );
      const { callId } = started.body.call;
      await req(friend, 'POST', `/v1/calls/${callId}/join`);
      const ask1 = () =>
        req<CallRecord>(me, 'POST', `/v1/calls/${callId}/record`, {
          mode: media === 'audio' ? 'audio' : 'full',
          audio: media === 'audio',
          transcript: false,
          source: 'app',
          canRecordHere: true,
        });

      const refused = await answer(friend, (await ask1()).body, false);
      expect(refused.status).toBe(200);
      expect(latest(refused.body).status).toBe('rejected');

      const allowed = await answer(friend, (await ask1()).body, true);
      expect(allowed.status).toBe(200);
      expect(allowed.body.session?.state).toBe('live');
      const id = allowed.body.recordId;

      // Only the people in the call can open it, and it can't be handed to anyone else.
      expect((await req(stranger, 'GET', `/v1/call-records/${id}`)).status).toBe(404);
      expect((await answer(stranger, allowed.body, false)).status).toBe(403);
      const share = { userIds: [stranger.user.userId] };
      expect((await req(me, 'POST', `/v1/call-records/${id}/share`, share)).status).toBe(403);
      expect((await req(me, 'GET', '/v1/admin/call-recording-rules')).status).toBe(403);

      expect((await req(me, 'POST', `/v1/call-records/${id}/stop`, {})).status).toBe(200);
      await req(me, 'POST', `/v1/calls/${callId}/end`);
    },
  );
});
