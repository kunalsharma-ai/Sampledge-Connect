import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type {
  CallJoinResponse,
  CallNote,
  CallNoteList,
  CallRecord,
  CallRecordExportLink,
  CallRecordList,
  CallRecordState,
  CallTimeline,
  CallRecordingRulesView,
  CallTranscript,
  CallLogPage,
  Conversation,
  Notification,
  Session,
} from '@sampledge/contracts';
import {
  CallRecordsService,
  egressLayout,
  serverRecorderError,
} from '../src/call-records/call-records.service.js';
import { CallTranscriptsService } from '../src/call-records/call-transcripts.service.js';
import { CallNotesService } from '../src/call-records/call-notes.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

const KEY = 'sampledge';
const SECRET = 'test-secret-test-secret-test-secret-1234';

/** LiveKit RoomService stand-in: accepts every call. */
function fakeSfu() {
  const server: Server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      const method = req.url!.split('/').pop()!;
      if (method === 'ListParticipants') return res.end('{"participants":[]}');
      res.end('{}');
    });
  });
  return server;
}

let h: Harness;
let sfu: Server;
let stt: Server;
let sttUrl: string;
let sttHits = 0;
let owner: Session;
let ravi: Session;
let mia: Session;
let outsider: Session;
let team: Conversation;
let tenantId: string;

const req = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const records = () => h.app.get(CallRecordsService);
const transcripts = () => h.app.get(CallTranscriptsService);

async function liveCall(media: 'audio' | 'video' = 'video', conv = team) {
  const start = await req<CallJoinResponse>(
    owner,
    'POST',
    `/v1/conversations/${conv.conversationId}/calls`,
    {
      media,
    },
  );
  expect(start.status).toBe(200);
  const callId = start.body.call.callId;
  expect((await req(ravi, 'POST', `/v1/calls/${callId}/join`)).status).toBe(200);
  return callId;
}

async function putChunk(s: Session, recordId: string, fileId: string, seq: number, bytes: Buffer) {
  const res = await fetch(`${h.url}/v1/call-records/${recordId}/files/${fileId}/chunks/${seq}`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${s.accessToken}`,
      'content-type': 'application/octet-stream',
    },
    body: bytes,
  });
  return {
    status: res.status,
    body: (await res.json()) as { nextSeq?: number; error?: { details?: { nextSeq: number } } },
  };
}

beforeAll(async () => {
  sfu = fakeSfu();
  await new Promise<void>((r) => sfu.listen(0, '127.0.0.1', r));
  stt = createServer((rq, res) => {
    const chunks: Buffer[] = [];
    rq.on('data', (c: Buffer) => chunks.push(c));
    rq.on('end', () => {
      sttHits++;
      const body = Buffer.concat(chunks).toString('latin1');
      const two = body.includes('PART2');
      const clip = body.match(/CLIP:([A-Za-z ]+)/);
      if (clip)
        return res
          .writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify({ text: clip[1], language: 'english', segments: [] }));
      res.writeHead(200, { 'content-type': 'application/json' }).end(
        JSON.stringify({
          text: 'x',
          language: 'english',
          segments: two
            ? [{ start: 0, end: 2, text: 'Second part words.' }]
            : [
                { start: 0, end: 3, text: 'Thanks for joining, let us start.' },
                { start: 3.2, end: 6, text: 'We need the sample plan by Monday.' },
                { start: 6.5, end: 9, text: 'Agreed, I will send it.' },
              ],
        }),
      );
    });
  });
  await new Promise<void>((r) => stt.listen(0, '127.0.0.1', r));
  sttUrl = `http://127.0.0.1:${(stt.address() as AddressInfo).port}`;
  h = await startHarness({
    LIVEKIT_PUBLIC_URL: 'ws://rtc.example.test',
    LIVEKIT_API_URL: `http://127.0.0.1:${(sfu.address() as AddressInfo).port}`,
    LIVEKIT_API_KEY: KEY,
    LIVEKIT_API_SECRET: SECRET,
  });
  const t = await registerTenant(h, 'Northwind Calls');
  owner = t.session;
  tenantId = owner.tenant.tenantId;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  outsider = await inviteAndLogin(h, owner, t.slug, 'Omar Outside');
  team = (
    await req<Conversation>(owner, 'POST', '/v1/conversations', {
      kind: 'group',
      name: 'Germany bid',
      memberIds: [ravi.user.userId, mia.user.userId],
    })
  ).body;
});
afterAll(async () => {
  await h?.close();
  sfu?.close();
  stt?.close();
});

describe('call recordings, transcripts and notes', () => {
  let callId: string;
  let recordId: string;
  let audioId: string;
  let videoId: string;

  it('asks everyone before recording, and starts when they allow it', async () => {
    callId = await liveCall('video');
    const st = await req<CallRecordState>(owner, 'GET', `/v1/calls/${callId}/record`);
    expect(st.body).toMatchObject({
      canRecord: true,
      consentMode: 'ask',
      transcriptionConfigured: false,
    });

    // Not in the call: can't record.
    const notIn = await req<CallRecordState>(mia, 'GET', `/v1/calls/${callId}/record`);
    expect(notIn.body.canRecord).toBe(false);
    expect((await req(outsider, 'GET', `/v1/calls/${callId}/record`)).status).toBe(404);

    const asked = await req<CallRecord>(owner, 'POST', `/v1/calls/${callId}/record`, {
      audio: true,
      video: true,
      transcript: true,
    });
    expect(asked.status).toBe(200);
    expect(asked.body.status).toBe('consent');
    expect(asked.body.session?.consent).toEqual([
      expect.objectContaining({ userId: ravi.user.userId, state: 'pending' }),
    ]);
    recordId = asked.body.recordId;
    // The recorder can't upload before consent.
    const early = await req(owner, 'POST', `/v1/call-records/${recordId}/files`, {
      sessionId: asked.body.session!.sessionId,
      kind: 'audio',
      mimeType: 'audio/webm;codecs=opus',
    });
    expect(early.status).toBe(409);

    const ok = await req<CallRecord>(ravi, 'POST', `/v1/call-records/${recordId}/consent`, {
      accept: true,
    });
    expect(ok.body.status).toBe('recording');
    expect(ok.body.session?.state).toBe('live');
  });

  it('uploads pieces resumably: retries are idempotent, gaps are refused with the expected piece', async () => {
    const rec = (await req<CallRecord>(owner, 'GET', `/v1/call-records/${recordId}`)).body;
    const sessionId = rec.session!.sessionId;
    // Only the recorder's app uploads.
    expect(
      (
        await req(ravi, 'POST', `/v1/call-records/${recordId}/files`, {
          sessionId,
          kind: 'audio',
          mimeType: 'audio/webm',
        })
      ).status,
    ).toBe(403);
    audioId = (
      await req<{ fileId: string }>(owner, 'POST', `/v1/call-records/${recordId}/files`, {
        sessionId,
        kind: 'audio',
        mimeType: 'audio/webm;codecs=opus',
      })
    ).body.fileId;
    videoId = (
      await req<{ fileId: string }>(owner, 'POST', `/v1/call-records/${recordId}/files`, {
        sessionId,
        kind: 'video',
        mimeType: 'video/webm;codecs=vp8,opus',
      })
    ).body.fileId;

    expect(
      (await putChunk(owner, recordId, audioId, 0, Buffer.from('AUDIO-0;'))).body.nextSeq,
    ).toBe(1);
    // The same piece again (a retry after a dropped connection) is fine and not stored twice.
    expect(
      (await putChunk(owner, recordId, audioId, 0, Buffer.from('AUDIO-0;'))).body.nextSeq,
    ).toBe(1);
    const gap = await putChunk(owner, recordId, audioId, 3, Buffer.from('later'));
    expect(gap.status).toBe(409);
    expect(gap.body.error?.details?.nextSeq).toBe(1);
    expect(
      (await putChunk(owner, recordId, audioId, 1, Buffer.from('AUDIO-1;'))).body.nextSeq,
    ).toBe(2);
    // Someone else can't push pieces into my upload.
    expect((await putChunk(ravi, recordId, audioId, 2, Buffer.from('x'))).status).toBe(404);
    await putChunk(owner, recordId, videoId, 0, Buffer.from('VIDEO-0;'));

    // Who talked when (recorder's clock).
    await req(owner, 'POST', `/v1/call-records/${recordId}/speakers`, {
      fileId: audioId,
      turns: [
        { identity: owner.user.userId, name: 'Owner', startMs: 0, endMs: 3100 },
        { identity: ravi.user.userId, name: 'Ravi Kumar', startMs: 3100, endMs: 6300 },
        { identity: owner.user.userId, name: 'Owner', startMs: 6300, endMs: 9500 },
      ],
    });

    // A completion that claims pieces the server doesn't have is refused.
    expect(
      (
        await req(owner, 'POST', `/v1/call-records/${recordId}/files/${audioId}/complete`, {
          durationMs: 9000,
          chunks: 5,
        })
      ).status,
    ).toBe(409);
  });

  it('stores the files when the recording stops; the transcript waits for a speech-to-text server', async () => {
    const stopped = await req<CallRecord>(ravi, 'POST', `/v1/call-records/${recordId}/stop`);
    expect(stopped.body.session?.state).toBe('stopping');
    await req(owner, 'POST', `/v1/call-records/${recordId}/files/${audioId}/complete`, {
      durationMs: 9000,
      chunks: 2,
    });
    const done = await req<CallRecord>(
      owner,
      'POST',
      `/v1/call-records/${recordId}/files/${videoId}/complete`,
      {
        durationMs: 9000,
        chunks: 1,
      },
    );
    expect(done.body.session).toBeNull();
    // The last speaker turns can arrive after the recording ended.
    expect(
      (
        await req(owner, 'POST', `/v1/call-records/${recordId}/speakers`, {
          fileId: audioId,
          turns: [{ identity: ravi.user.userId, name: 'Ravi Kumar', startMs: 9500, endMs: 9900 }],
        })
      ).status,
    ).toBe(200);
    const files = done.body.files;
    expect(files.map((f) => [f.kind, f.status])).toEqual([
      ['audio', 'ready'],
      ['video', 'ready'],
    ]);
    expect(files[0]!.sizeBytes).toBe('AUDIO-0;AUDIO-1;'.length);
    // Not configured yet: said plainly, recording kept.
    expect(done.body.transcript.status).toBe('not_configured');

    // The bytes are in the folder store and playable through a signed link.
    const link = await req<{ url: string }>(
      ravi,
      'GET',
      `/v1/call-records/${recordId}/files/${audioId}/url`,
    );
    const bytes = await (
      await fetch(link.body.url.startsWith('http') ? link.body.url : h.url + link.body.url)
    ).text();
    expect(bytes).toBe('AUDIO-0;AUDIO-1;');
    // Files live outside the chat's old recordings library (their own access rules).
    const lib = await req<{ items: unknown[] }>(mia, 'GET', '/v1/recordings');
    expect(lib.body.items).toHaveLength(0);
  });

  it('transcribes once a server is added, with speaker names and timestamps', async () => {
    await req(owner, 'PUT', '/v1/admin/integrations/ai.transcription', {
      enabled: true,
      values: { baseUrl: sttUrl, model: 'whisper-test' },
    });
    expect(await transcripts().sweep()).toBe(1);
    expect(sttHits).toBe(1);
    const tr = await req<CallTranscript>(ravi, 'GET', `/v1/call-records/${recordId}/transcript`);
    expect(tr.body.status).toBe('ready');
    expect(tr.body.segments.map((s) => [s.speakerName, s.startMs, s.text])).toEqual([
      ['Owner', 0, 'Thanks for joining, let us start.'],
      ['Ravi Kumar', 3200, 'We need the sample plan by Monday.'],
      ['Owner', 6500, 'Agreed, I will send it.'],
    ]);
    expect(tr.body.canEdit).toBe(true);

    // Corrections, with a revision check.
    const fixed = await req<CallTranscript>(
      ravi,
      'PATCH',
      `/v1/call-records/${recordId}/transcript`,
      {
        revision: tr.body.revision,
        segments: [{ i: 1, text: 'We need the revised sample plan by Monday.' }],
        renameSpeaker: { from: 'Owner', to: 'Kunal' },
      },
    );
    expect(fixed.body.segments[1]!.text).toBe('We need the revised sample plan by Monday.');
    expect(fixed.body.segments[0]!.speakerName).toBe('Kunal');
    const stale = await req(owner, 'PATCH', `/v1/call-records/${recordId}/transcript`, {
      revision: tr.body.revision,
      segments: [{ i: 0, text: 'x' }],
    });
    expect(stale.status).toBe(409);
  });

  it('lists by tab and finds words said in the call', async () => {
    const all = await req<CallRecordList>(ravi, 'GET', '/v1/call-records');
    expect(all.body.items.map((r) => r.recordId)).toContain(recordId);
    expect(all.body.items[0]).toMatchObject({ media: 'video', status: 'ready' });
    for (const tab of ['audio', 'video', 'transcripts'])
      expect(
        (await req<CallRecordList>(ravi, 'GET', `/v1/call-records?tab=${tab}`)).body.items,
      ).toHaveLength(1);
    const hit = await req<CallRecordList>(ravi, 'GET', '/v1/call-records?q=revised%20sample');
    expect(hit.body.items).toHaveLength(1);
    expect(hit.body.items[0]!.match).toContain('revised sample plan');
    // Mia is in the chat but wasn't in the call: participants only (default rule).
    expect((await req<CallRecordList>(mia, 'GET', '/v1/call-records')).body.items).toHaveLength(0);
    expect((await req(mia, 'GET', `/v1/call-records/${recordId}`)).status).toBe(404);
  });

  it('shows what was kept in the call history, like a phone dialer', async () => {
    const log = await req<CallLogPage>(ravi, 'GET', '/v1/calls/history');
    const entry = log.body.items.find((e) => e.record?.recordId === recordId)!;
    expect(entry).toBeTruthy();
    expect(entry).toMatchObject({ direction: 'incoming', media: 'video' });
    expect(entry.record).toMatchObject({
      status: 'ready',
      audio: true,
      video: true,
      transcript: 'ready',
      segmentCount: 3,
    });
    // The record's own files don't show as loose Recordings-library items.
    expect(entry.recordings).toEqual([]);
  });

  it('keeps notes with follow-ups and reminders; private unless shared', async () => {
    const n = await req<CallNote>(owner, 'POST', '/v1/call-notes', {
      callId,
      kind: 'commitment',
      text: 'Ravi sends the revised sample plan',
      atMs: 3200,
      followUpAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      remindAt: new Date(Date.now() - 1000).toISOString(),
      contact: { type: 'user', id: ravi.user.userId, name: 'Ravi Kumar' },
      clientId: 'client-note-0001',
    });
    expect(n.status).toBe(200);
    // Retried with the same client id: saved once.
    const again = await req<CallNote>(owner, 'POST', '/v1/call-notes', {
      callId,
      text: 'Ravi sends the revised sample plan',
      clientId: 'client-note-0001',
    });
    expect(again.body.noteId).toBe(n.body.noteId);
    expect(
      (await req<CallNoteList>(ravi, 'GET', `/v1/call-notes?recordId=${recordId}`)).body.items,
    ).toHaveLength(0);
    // Private notes are never readable by others, not even by id.
    expect((await req(ravi, 'GET', `/v1/call-notes/${n.body.noteId}/history`)).status).toBe(404);
    expect(
      (await req(ravi, 'PATCH', `/v1/call-notes/${n.body.noteId}`, { text: 'peek' })).status,
    ).toBe(404);
    await req(owner, 'PATCH', `/v1/call-notes/${n.body.noteId}`, { shared: true });
    const shared = await req<CallNoteList>(ravi, 'GET', `/v1/call-notes?recordId=${recordId}`);
    expect(shared.body.items).toHaveLength(1);
    const sn = shared.body.items[0]!;
    // Shared notes: others who were in the call can edit the text (not who sees it).
    expect(sn).toMatchObject({ canEdit: true, canDelete: false, authorName: expect.any(String) });
    expect(
      (await req(ravi, 'PATCH', `/v1/call-notes/${n.body.noteId}`, { shared: false })).status,
    ).toBe(403);
    const edited = await req<CallNote>(ravi, 'PATCH', `/v1/call-notes/${n.body.noteId}`, {
      text: 'Ravi sends the revised sample plan by Friday',
      revision: sn.revision,
    });
    expect(edited.status).toBe(200);
    // The owner's own quick saves (text, then sharing it) are one version; Ravi's edit keeps it.
    expect(edited.body).toMatchObject({ editedByName: 'Ravi Kumar', versions: 1 });
    // A stale edit is refused with the current note, never silently overwritten.
    const stale = await req<{ error: { details: { note: CallNote } } }>(
      owner,
      'PATCH',
      `/v1/call-notes/${n.body.noteId}`,
      { text: 'Old base', revision: sn.revision },
    );
    expect(stale.status).toBe(409);
    expect(stale.body.error.details.note.text).toContain('by Friday');
    const hist = await req<{ versions: { text: string; byName: string }[] }>(
      owner,
      'GET',
      `/v1/call-notes/${n.body.noteId}/history`,
    );
    expect(hist.body.versions.map((v) => v.text)).toContain('Ravi sends the revised sample plan');
    // Ravi can't delete someone else's note.
    expect((await req(ravi, 'DELETE', `/v1/call-notes/${n.body.noteId}`)).status).toBe(403);
    // Workspace rule: only authors edit shared notes.
    const rv = await req<CallRecordingRulesView>(owner, 'GET', '/v1/admin/call-recording-rules');
    await req(owner, 'PUT', '/v1/admin/call-recording-rules', {
      rules: { ...rv.body.rules, sharedNotesEdit: 'author' },
    });
    expect(
      (await req(ravi, 'PATCH', `/v1/call-notes/${n.body.noteId}`, { text: 'mine now' })).status,
    ).toBe(403);
    await req(owner, 'PUT', '/v1/admin/call-recording-rules', { rules: rv.body.rules });
    // Encrypted at rest, still searchable.
    const raw = await h.app.get(TenantDb).for(tenantId).call_notes.findOne({ _id: n.body.noteId });
    expect(raw!.text).toBe('');
    expect(JSON.stringify(raw)).not.toContain('Friday');
    const found = await req<CallNoteList>(owner, 'GET', '/v1/call-notes?q=frid');
    expect(found.body.items.map((x) => x.noteId)).toEqual([n.body.noteId]);
    expect(
      (await req<CallNoteList>(owner, 'GET', '/v1/call-notes?q=fridge')).body.items,
    ).toHaveLength(0);
    // Follow-ups list and the Notes tab.
    const fu = await req<CallNoteList>(owner, 'GET', '/v1/call-notes?followUps=1');
    expect(fu.body.items.map((x) => x.noteId)).toEqual([n.body.noteId]);
    expect(
      (await req<CallRecordList>(owner, 'GET', '/v1/call-records?tab=notes')).body.items,
    ).toHaveLength(1);
    // The reminder came due: a notification that opens the record.
    expect(await h.app.get(CallNotesService).sendDueReminders()).toBe(1);
    expect(await h.app.get(CallNotesService).sendDueReminders()).toBe(0);
    const notes = await req<{ items: Notification[] }>(owner, 'GET', '/v1/notifications');
    expect(notes.body.items[0]).toMatchObject({ kind: 'reminder', callRecordId: recordId });
  });

  it('pauses and resumes; keeps the live transcript (sealed) and makes it the transcript', async () => {
    const side = (
      await req<Conversation>(owner, 'POST', '/v1/conversations', {
        kind: 'group',
        name: 'Quote review',
        memberIds: [ravi.user.userId, mia.user.userId],
      })
    ).body;
    const live = await liveCall('audio', side);
    const start = await req<CallRecord>(owner, 'POST', `/v1/calls/${live}/record`, {
      audio: false,
      video: false,
      transcript: true,
    });
    expect(start.body.session?.state).toBe('consent');
    const rid = start.body.recordId;
    await req(ravi, 'POST', `/v1/call-records/${rid}/consent`, { accept: true });
    const clip = (s: Session, words: string, forId?: string) =>
      fetch(`${h.url}/v1/calls/${live}/captions${forId ? `?for=${forId}` : ''}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${s.accessToken}`, 'content-type': 'audio/webm' },
        body: Buffer.from(`webm CLIP:${words}`),
      });
    expect((await clip(owner, 'Budget is approved')).status).toBe(200);
    // Ravi's app sends for someone in the call whose phone can't (kept as theirs).
    expect((await clip(ravi, 'Send the quote today', owner.user.userId)).status).toBe(200);
    expect((await clip(ravi, 'Hello', mia.user.userId)).status).toBe(403);
    let lt = await req<{ state: string; lines: { speakerName: string; text: string }[] }>(
      ravi,
      'GET',
      `/v1/calls/${live}/live-transcript`,
    );
    expect(lt.body.state).toBe('on');
    expect(lt.body.lines.map((l) => l.text)).toEqual([
      'Budget is approved',
      'Send the quote today',
    ]);
    expect(lt.body.lines[1]!.speakerName).toBe(lt.body.lines[0]!.speakerName);
    // Pause: everyone sees it; nothing is kept until it resumes.
    const paused = await req<CallRecord>(ravi, 'POST', `/v1/call-records/${rid}/pause`);
    expect(paused.body.session).toMatchObject({ state: 'paused', pausedByName: 'Ravi Kumar' });
    expect((await req(outsider, 'POST', `/v1/call-records/${rid}/resume`)).status).toBe(403);
    await clip(owner, 'Off the record');
    lt = await req(owner, 'GET', `/v1/calls/${live}/live-transcript`);
    expect(lt.body).toMatchObject({ state: 'paused' });
    expect(lt.body.lines).toHaveLength(2);
    const resumed = await req<CallRecord>(owner, 'POST', `/v1/call-records/${rid}/resume`);
    expect(resumed.body.session?.state).toBe('live');
    await clip(owner, 'Back on');
    // Lines are sealed in the database.
    const rawLines = await h.app
      .get(TenantDb)
      .for(tenantId)
      .call_live_lines.find({ recordId: rid })
      .toArray();
    expect(rawLines).toHaveLength(3);
    expect(JSON.stringify(rawLines)).not.toContain('Budget');
    // Notes in this call: one shared decision, one private action.
    await req(owner, 'POST', '/v1/call-notes', {
      callId: live,
      kind: 'decision',
      text: 'Go with plan B',
      shared: true,
    });
    await req(ravi, 'POST', '/v1/call-notes', {
      callId: live,
      kind: 'action',
      text: 'Ravi private reminder',
      callAtMs: 65_000,
    });
    // Stop: with no recording to transcribe, the live lines become the transcript.
    await req(owner, 'POST', `/v1/call-records/${rid}/stop`);
    const tr = await req<CallTranscript>(owner, 'GET', `/v1/call-records/${rid}/transcript`);
    expect(tr.body).toMatchObject({ status: 'ready', fromLive: true });
    expect(tr.body.segments.map((x) => x.text)).toEqual([
      'Budget is approved',
      'Send the quote today',
      'Back on',
    ]);
    const rawTr = await h.app
      .get(TenantDb)
      .for(tenantId)
      .call_transcripts.findOne({ recordId: rid });
    expect(rawTr!.segments).toEqual([]);
    expect(JSON.stringify(rawTr)).not.toContain('quote');
    // Found by words said, through the blind index.
    const hit = await req<CallRecordList>(owner, 'GET', '/v1/call-records?q=quote');
    expect(hit.body.items.map((x) => x.recordId)).toContain(rid);
    // Filters: has a transcript, by participant.
    const has = await req<CallRecordList>(owner, 'GET', '/v1/call-records?has=transcript');
    expect(has.body.items.map((x) => x.recordId)).toContain(rid);
    const byMia = await req<CallRecordList>(
      owner,
      'GET',
      `/v1/call-records?participant=${mia.user.userId}`,
    );
    expect(byMia.body.items.map((x) => x.recordId)).not.toContain(rid);
    // Documents: summary with decisions; private notes only in their author's copy.
    const fetchExport = async (s: Session, what: string) => {
      const l = await req<CallRecordExportLink>(s, 'POST', `/v1/call-records/${rid}/export`, {
        what,
        tz: 'Asia/Kolkata',
      });
      expect(l.status).toBe(200);
      return fetch(l.body.url.startsWith('http') ? l.body.url : h.url + l.body.url);
    };
    const ownerSummary = await (await fetchExport(owner, 'summary.txt')).text();
    expect(ownerSummary).toContain('Go with plan B');
    expect(ownerSummary).toContain('Budget is approved');
    expect(ownerSummary).not.toContain('Ravi private reminder');
    const raviSummary = await (await fetchExport(ravi, 'summary.txt')).text();
    expect(raviSummary).toContain('Ravi private reminder');
    expect(raviSummary).toContain('[01:05]');
    const pdf = Buffer.from(await (await fetchExport(owner, 'summary.pdf')).arrayBuffer());
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    const docx = Buffer.from(await (await fetchExport(ravi, 'notes.docx')).arrayBuffer());
    expect(docx.subarray(0, 2).toString()).toBe('PK');
    const tpdf = await fetchExport(owner, 'transcript.pdf');
    expect(tpdf.headers.get('content-type')).toContain('application/pdf');
  });

  it('downloads transcript and notes, and a ZIP of everything', async () => {
    const link = await req<CallRecordExportLink>(
      ravi,
      'POST',
      `/v1/call-records/${recordId}/export`,
      {
        what: 'transcript.srt',
      },
    );
    const url = link.body.url.startsWith('http') ? link.body.url : h.url + link.body.url;
    const srt = await (await fetch(url)).text();
    expect(srt).toContain('00:00:03,200 --> 00:00:06,000');
    expect(srt).toContain('Ravi Kumar: We need the revised sample plan by Monday.');
    const tampered = await fetch(url.replace('transcript.srt', 'everything.zip'));
    expect(tampered.status).toBe(403);
    const zipLink = await req<CallRecordExportLink>(
      owner,
      'POST',
      `/v1/call-records/${recordId}/export`,
      {
        what: 'everything.zip',
      },
    );
    const zip = Buffer.from(
      await (
        await fetch(
          zipLink.body.url.startsWith('http') ? zipLink.body.url : h.url + zipLink.body.url,
        )
      ).arrayBuffer(),
    );
    expect(zip.subarray(0, 2).toString()).toBe('PK');
    expect(zip.toString('latin1')).toContain('notes.md');
    // Access trail for the recorder.
    const act = await req<{ items: { action: string }[] }>(
      owner,
      'GET',
      `/v1/call-records/${recordId}/activity`,
    );
    expect(act.body.items.map((x) => x.action)).toEqual(
      expect.arrayContaining([
        'call_record.export',
        'call_record.consent.accept',
        'call_record.start',
      ]),
    );
  });

  it('cancels when someone declines, and saves what arrived if the recorder vanishes', async () => {
    const asked = await req<CallRecord>(owner, 'POST', `/v1/calls/${callId}/record`, {
      audio: true,
      video: false,
      transcript: true,
    });
    expect(asked.body.session?.part).toBe(2);
    const no = await req<CallRecord>(ravi, 'POST', `/v1/call-records/${recordId}/consent`, {
      accept: false,
    });
    expect(no.body.session).toBeNull();

    // Again, Ravi allows; then the recorder's tab dies after one piece.
    const again = await req<CallRecord>(owner, 'POST', `/v1/calls/${callId}/record`, {
      audio: true,
      video: false,
      transcript: true,
    });
    await req(ravi, 'POST', `/v1/call-records/${recordId}/consent`, { accept: true });
    const fileId = (
      await req<{ fileId: string }>(owner, 'POST', `/v1/call-records/${recordId}/files`, {
        sessionId: again.body.session!.sessionId,
        kind: 'audio',
        mimeType: 'audio/webm',
      })
    ).body.fileId;
    await putChunk(owner, recordId, fileId, 0, Buffer.from('PART2-audio'));
    await records().sweep(new Date(Date.now() + 10 * 60_000));
    const r = (await req<CallRecord>(owner, 'GET', `/v1/call-records/${recordId}`)).body;
    expect(r.session).toBeNull();
    const part2 = r.files.find((f) => f.fileId === fileId)!;
    expect(part2).toMatchObject({ status: 'partial', part: 2 });
    expect(part2.error).toMatch(/Everything that arrived is saved/);
    // Part 2 joins the transcript after part 1.
    await transcripts().sweep();
    const tr = await req<CallTranscript>(owner, 'GET', `/v1/call-records/${recordId}/transcript`);
    expect(tr.body.segments.at(-1)).toMatchObject({ part: 2, text: 'Second part words.' });
    expect(tr.body.segments.at(-1)!.startMs).toBeGreaterThanOrEqual(part2.offsetMs);
  });

  it('follows the workspace rules: off, admins only, notify mode', async () => {
    const view = await req<CallRecordingRulesView>(owner, 'GET', '/v1/admin/call-recording-rules');
    expect(view.body).toMatchObject({ transcriptionConfigured: true, serverRecorder: false });
    expect((await req(ravi, 'GET', '/v1/admin/call-recording-rules')).status).toBe(403);
    await req(owner, 'PUT', '/v1/admin/call-recording-rules', {
      rules: { ...view.body.rules, whoCanRecord: 'admins', consent: 'notify' },
    });
    const dm = (
      await req<Conversation>(owner, 'POST', '/v1/conversations', {
        kind: 'dm',
        memberIds: [ravi.user.userId],
      })
    ).body;
    const c2 = await liveCall('audio', dm);
    const st = await req<CallRecordState>(ravi, 'GET', `/v1/calls/${c2}/record`);
    expect(st.body).toMatchObject({
      canRecord: false,
      reason: 'Only workspace admins can record calls.',
    });
    const r = await req<CallRecord>(owner, 'POST', `/v1/calls/${c2}/record`, {
      audio: true,
      video: true,
      transcript: false,
    });
    // Notify mode: live at once, everyone sees the banner; voice calls never record video.
    expect(r.body.session).toMatchObject({ state: 'live', options: { audio: true, video: false } });
    expect(r.body.session?.consent[0]?.state).toBe('notified');
    // A phone without a server recorder gets a clear answer.
    await req(owner, 'POST', `/v1/call-records/${r.body.recordId}/stop`);
    const phone = await req<{ error: { message: string } }>(
      owner,
      'POST',
      `/v1/calls/${c2}/record`,
      {
        audio: true,
        source: 'server',
      },
    );
    expect(phone.status).toBe(403);
    expect(phone.body.error.message).toMatch(/Start the recording from a computer/);
  });

  it('deletes files and transcript (not under legal hold); the record keeps the notes', async () => {
    expect((await req(ravi, 'DELETE', `/v1/call-records/${recordId}`)).status).toBe(403);
    expect((await req(owner, 'DELETE', `/v1/call-records/${recordId}`)).status).toBe(200);
    const r = (await req<CallRecord>(owner, 'GET', `/v1/call-records/${recordId}`)).body;
    expect(r.files.every((f) => f.status === 'deleted')).toBe(true);
    expect(r.transcript.status).toBe('off');
    expect(r.notesCount).toBe(1);
    const db = h.app.get(TenantDb).for(tenantId);
    expect(await db.attachments.countDocuments({ callRecordId: recordId, deletedAt: null })).toBe(
      0,
    );
  });
});

describe('recording reliability (reloads, parts, modes)', () => {
  let conv: Conversation;
  let dm: Conversation;
  beforeAll(async () => {
    const rv = await req<CallRecordingRulesView>(owner, 'GET', '/v1/admin/call-recording-rules');
    await req(owner, 'PUT', '/v1/admin/call-recording-rules', {
      ...rv.body.rules,
      enabled: true,
      whoCanRecord: 'everyone',
      consent: 'notify',
    });
    conv = (
      await req<Conversation>(owner, 'POST', '/v1/conversations', {
        kind: 'group',
        name: 'Reload test',
        memberIds: [ravi.user.userId, mia.user.userId],
      })
    ).body;
    dm = (
      await req<Conversation>(owner, 'POST', '/v1/conversations', {
        kind: 'dm',
        memberIds: [ravi.user.userId],
      })
    ).body;
  });

  it('keeps a one-to-one call going while someone reloads; hanging up still ends it', async () => {
    const callId = await liveCall('audio', dm);
    const left = await req<{
      status: string;
      participants: { userId: string; reconnecting?: boolean }[];
    }>(ravi, 'POST', `/v1/calls/${callId}/leave`, { reason: 'unload' });
    expect(left.body.status).toBe('live');
    expect(left.body.participants.find((p) => p.userId === ravi.user.userId)?.reconnecting).toBe(
      true,
    );
    // Back after the reload: same call.
    expect((await req(ravi, 'POST', `/v1/calls/${callId}/join`)).status).toBe(200);
    // Hanging up ends a one-to-one call for both, as before.
    const hung = await req<{ status: string }>(ravi, 'POST', `/v1/calls/${callId}/leave`, {});
    expect(hung.body.status).toBe('ended');
  });

  it('a reload of the recorder starts a new part instead of appending to the first file', async () => {
    const callId = await liveCall('video', conv);
    const started = await req<CallRecord>(owner, 'POST', `/v1/calls/${callId}/record`, {
      mode: 'screen',
      audio: true,
      transcript: false,
      source: 'app',
    });
    expect(started.status).toBe(200);
    const rec = started.body;
    expect(rec.session?.state).toBe('live');
    expect(rec.session?.mode).toBe('screen');
    expect(rec.session?.options.video).toBe(true);
    const sessionId = rec.session!.sessionId;
    const create = (kind: 'audio' | 'video', instanceId: string) =>
      req<{ fileId: string; nextSeq: number }>(
        owner,
        'POST',
        `/v1/call-records/${rec.recordId}/files`,
        {
          sessionId,
          kind,
          mimeType: kind === 'audio' ? 'audio/webm' : 'video/webm',
          instanceId,
        },
      );
    const a1 = (await create('audio', 'run-one-aaaa')).body;
    const v1 = (await create('video', 'run-one-aaaa')).body;
    await putChunk(owner, rec.recordId, a1.fileId, 0, Buffer.from('A0;'));
    await putChunk(owner, rec.recordId, a1.fileId, 1, Buffer.from('A1;'));
    await putChunk(owner, rec.recordId, v1.fileId, 0, Buffer.from('V0;'));
    // The same run asking again (a retry) gets the same file and where to go on from.
    const again = (await create('audio', 'run-one-aaaa')).body;
    expect(again).toEqual({ fileId: a1.fileId, nextSeq: 2 });
    // The recorder's page reloads (a new run): the recorder leaves with "unload" first.
    await req(owner, 'POST', `/v1/calls/${callId}/leave`, { reason: 'unload' });
    const during = await req<CallRecordState>(ravi, 'GET', `/v1/calls/${callId}/record`);
    expect(during.body.record?.session?.state).toBe('live');
    await req(owner, 'POST', `/v1/calls/${callId}/join`);
    const a2 = (await create('audio', 'run-two-bbbb')).body;
    const v2 = (await create('video', 'run-two-bbbb')).body;
    expect(a2.fileId).not.toBe(a1.fileId);
    expect(a2.nextSeq).toBe(0);
    const after = (await req<CallRecord>(owner, 'GET', `/v1/call-records/${rec.recordId}`)).body;
    const f = (id: string) => after.files.find((x) => x.fileId === id)!;
    expect(f(a1.fileId).status).toBe('partial');
    expect(f(a1.fileId).error).toMatch(/reloaded/);
    expect(f(v1.fileId).status).toBe('partial');
    expect(f(a2.fileId).part).toBe(2);
    expect(f(v2.fileId).part).toBe(2);
    expect(f(v2.fileId).mode).toBe('screen');
    await putChunk(owner, rec.recordId, a2.fileId, 0, Buffer.from('B0;'));
    await req(owner, 'POST', `/v1/call-records/${rec.recordId}/stop`);
    await req(owner, 'POST', `/v1/call-records/${rec.recordId}/files/${a2.fileId}/complete`, {
      durationMs: 5000,
      chunks: 1,
    });
    await req(owner, 'POST', `/v1/call-records/${rec.recordId}/files/${v2.fileId}/complete`, {
      durationMs: 5000,
      chunks: 0,
    });
    const done = (await req<CallRecord>(owner, 'GET', `/v1/call-records/${rec.recordId}`)).body;
    expect(done.session).toBeNull();
    expect(done.files.filter((x) => x.status === 'recording')).toHaveLength(0);
    await req(owner, 'POST', `/v1/calls/${callId}/end`);
  });

  it('picks the server recorder picture per mode and explains its failures in plain words', () => {
    expect(egressLayout('full')).toBe('speaker');
    expect(egressLayout('screen')).toBe('single-speaker');
    expect(egressLayout('video')).toBe('grid');
    expect(serverRecorderError('Start signal not received')).toMatch(/public address/);
    expect(serverRecorderError('start: connect ECONNREFUSED')).toMatch(/could not be started/);
    expect(serverRecorderError(null)).toMatch(/failed/);
  });

  it('keeps a call timeline: joins, drops, recording steps and the end, only for its people', async () => {
    const callId = await liveCall('video', dm);
    await req(ravi, 'POST', `/v1/calls/${callId}/leave`, { reason: 'unload' });
    await req(ravi, 'POST', `/v1/calls/${callId}/join`);
    const r = await req<CallRecord>(owner, 'POST', `/v1/calls/${callId}/record`, {
      mode: 'full',
      transcript: false,
      source: 'app',
    });
    await req(owner, 'POST', `/v1/call-records/${r.body.recordId}/pause`);
    await req(owner, 'POST', `/v1/call-records/${r.body.recordId}/resume`);
    await req(owner, 'POST', `/v1/call-records/${r.body.recordId}/stop`);
    await req(owner, 'POST', `/v1/calls/${callId}/end`);
    let types: string[] = [];
    for (let i = 0; i < 20 && !types.includes('call.ended'); i++) {
      await new Promise((res) => setTimeout(res, 100));
      const tl = await req<CallTimeline>(ravi, 'GET', `/v1/calls/${callId}/timeline`);
      expect(tl.status).toBe(200);
      types = tl.body.events.map((e) => e.type);
    }
    expect(types[0]).toBe('call.started');
    for (const t of [
      'person.joined',
      'person.dropped',
      'person.rejoined',
      'recording.requested',
      'recording.started',
      'recording.paused',
      'recording.resumed',
      'recording.stopped',
      'call.ended',
    ])
      expect(types).toContain(t);
    expect(types.indexOf('person.dropped')).toBeLessThan(types.indexOf('person.rejoined'));
    // Someone who wasn't in the call can't see it.
    expect((await req(mia, 'GET', `/v1/calls/${callId}/timeline`)).status).toBe(404);
  });

  it('shares a record with someone who was not in the call, and follows the download rule', async () => {
    const callId = await liveCall('audio', conv);
    const r = (
      await req<CallRecord>(owner, 'POST', `/v1/calls/${callId}/record`, {
        mode: 'audio',
        transcript: false,
        source: 'app',
      })
    ).body;
    const file = (
      await req<{ fileId: string }>(owner, 'POST', `/v1/call-records/${r.recordId}/files`, {
        sessionId: r.session!.sessionId,
        kind: 'audio',
        mimeType: 'audio/webm',
        instanceId: 'share-test-run',
      })
    ).body;
    await putChunk(owner, r.recordId, file.fileId, 0, Buffer.from('A0;'));
    await req(owner, 'POST', `/v1/call-records/${r.recordId}/stop`);
    await req(owner, 'POST', `/v1/call-records/${r.recordId}/files/${file.fileId}/complete`, {
      durationMs: 3000,
      chunks: 1,
    });
    await req(owner, 'POST', `/v1/calls/${callId}/end`);
    expect((await req(outsider, 'GET', `/v1/call-records/${r.recordId}`)).status).toBe(404);
    // Ravi was in the call but didn't record it: by default only the recorder level shares.
    const byRavi = await req(ravi, 'POST', `/v1/call-records/${r.recordId}/share`, {
      userIds: [outsider.user.userId],
    });
    expect(byRavi.status).toBe(403);
    const shared = await req<CallRecord>(owner, 'POST', `/v1/call-records/${r.recordId}/share`, {
      userIds: [outsider.user.userId],
    });
    expect(shared.status).toBe(200);
    expect(shared.body.sharedWith.map((x) => x.userId)).toEqual([outsider.user.userId]);
    const seen = await req<CallRecord>(outsider, 'GET', `/v1/call-records/${r.recordId}`);
    expect(seen.status).toBe(200);
    expect(seen.body.canEditTranscript).toBe(false);
    expect(seen.body.canShare).toBe(false);
    // Someone who isn't in this workspace can't be added.
    const bad = await req(owner, 'POST', `/v1/call-records/${r.recordId}/share`, {
      userIds: ['0123456789abcdef01234567'],
    });
    expect(bad.status).toBe(400);
    // Downloads only for recording admins: Ravi can't export, the owner (admin) can.
    const rv = await req<CallRecordingRulesView>(owner, 'GET', '/v1/admin/call-recording-rules');
    await req(owner, 'PUT', '/v1/admin/call-recording-rules', {
      ...rv.body.rules,
      whoCanDownload: 'admins',
    });
    const view = await req<CallRecord>(ravi, 'GET', `/v1/call-records/${r.recordId}`);
    expect(view.body.canDownload).toBe(false);
    expect(
      (await req(ravi, 'POST', `/v1/call-records/${r.recordId}/export`, { what: 'transcript.txt' }))
        .status,
    ).toBe(403);
    await req(owner, 'PUT', '/v1/admin/call-recording-rules', {
      ...rv.body.rules,
      whoCanDownload: 'viewers',
    });
    // A pasted call ID finds the call; the person it was shared with finds it in their list.
    const byId = await req<CallRecordList>(owner, 'GET', `/v1/call-records?q=${callId}`);
    expect(byId.body.items.map((x) => x.recordId)).toContain(r.recordId);
    const theirs = await req<CallRecordList>(outsider, 'GET', '/v1/call-records');
    expect(theirs.body.items.map((x) => x.recordId)).toContain(r.recordId);
    // Taking the share back closes it again.
    await req(owner, 'DELETE', `/v1/call-records/${r.recordId}/share/${outsider.user.userId}`);
    expect((await req(outsider, 'GET', `/v1/call-records/${r.recordId}`)).status).toBe(404);
  });

  it('records the picture only in video calls: a voice call is always audio', async () => {
    const callId = await liveCall('audio', conv);
    const r = await req<CallRecord>(owner, 'POST', `/v1/calls/${callId}/record`, {
      mode: 'full',
      transcript: true,
      source: 'app',
    });
    expect(r.body.session?.mode).toBe('audio');
    expect(r.body.session?.options.video).toBe(false);
    await req(owner, 'POST', `/v1/call-records/${r.body.recordId}/stop`);
    await req(owner, 'POST', `/v1/calls/${callId}/end`);
  });
});
