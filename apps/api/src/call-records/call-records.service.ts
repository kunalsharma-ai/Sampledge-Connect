import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, rm, truncate } from 'node:fs/promises';
import { join } from 'node:path';
import { PassThrough, Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Request } from 'express';
import type { Redis } from 'ioredis';
import {
  CONSENT_WAIT_MS,
  type CallLogRecord,
  CallRecordExportRequestSchema,
  CallRecordingRulesSchema,
  CompleteRecordFileSchema,
  ConsentAnswerSchema,
  CreateRecordFileSchema,
  DEFAULT_CALL_RECORDING_RULES,
  ListCallRecordsQuerySchema,
  RECORDER_SILENT_MS,
  RECORD_CHUNK_MAX_BYTES,
  SpeakerTurnsSchema,
  ShareCallRecordSchema,
  StartCallRecordingSchema,
  StopCallRecordingSchema,
  RECORDING_REQUESTS_KEPT,
  type RecordingEndReason,
  type RecordingRequest,
  type RecordingRequestStatus,
  CALL_NOTE_KIND_LABEL,
  formatTimestamp,
  tenantCan,
  type CallNote,
  type LiveTranscript,
  transcriptAs,
  type CallRecord,
  type CallRecordExport,
  type CallRecordExportLink,
  type CallRecordList,
  type CallRecordState,
  type CallRecordStatus,
  type CallRecordingRules,
  type CallRecordingRulesView,
  type CallTranscriptSegment,
  modeOf,
  RECORDING_MODE_INFO,
  type RecordingMode,
  type RecordingSource,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  AttachmentDoc,
  CallDoc,
  CallNoteDoc,
  CallRecordDoc,
  CallRecordFileDoc,
  CallRecordRequestDoc,
  CallRecordSessionDoc,
  CallTranscriptDoc,
} from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { noteCallEvent } from '../calls/call-events.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { WorkCardsService } from '../work/work-cards.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { filesDir } from '../attachments/disk-storage.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CallsService, reconnecting } from '../calls/calls.service.js';
import { CallLogService } from '../calls/call-log.service.js';
import { LegalHoldsService } from '../compliance/holds.service.js';
import { RecordingsService } from '../recordings/recordings.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { StorageQuotaService } from '../storage/storage-quota.service.js';
import { TranscriptsService } from '../ai/transcripts.service.js';
import { ZipWriter, safeName } from '../recordings/zip.js';
import { runJob } from '../health/jobs.js';
import { fixWebmDuration } from './webm-duration.js';
import { BrandingService } from '../branding/branding.service.js';
import { renderDocx } from '../documents/docx.js';
import { renderPdf } from '../documents/pdf.js';
import { safeTimeZone } from '../documents/build.js';
import { logoFromDataUrl } from '../documents/model.js';
import {
  callNotesModel,
  callNotesText,
  callSummaryModel,
  callSummaryText,
  callTranscriptModel,
  type CallDocInput,
} from './call-documents.js';
import { CallTextVault, textMatches } from './call-text-vault.js';

const SWEEP_EVERY_MS = 20_000;
const EXPORT_TTL_S = 10 * 60;
const FILE_URL_TTL_S = 6 * 3600;
/** After a failure, browsers that can record do it themselves for this long. */
const SERVER_RECORDER_REST_MS = 15 * 60_000;
/** How long a new server part waits for the one before it to finish its file. */
const SERVER_PART_WAIT_MS = 25_000;
const MODERATOR_ROLES = new Set(['owner', 'moderator']);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Call Recordings & Transcripts (docs/call-records.md): one record per call with its audio and
 * video files, a speaker-labelled transcript and notes. This service owns records, recording
 * sessions (consent, start, stop), the recorder's resumable uploads, access, downloads and the
 * sweeper that saves recordings whose recorder vanished. Transcription runs in
 * CallTranscriptsService; notes in CallNotesService.
 */
/**
 * A server recording that failed, in plain words (from LiveKit Egress's own error). The most
 * common one in a new setup: the recorder (a browser inside the egress container) can't reach
 * the call server's media address, so it never sees the call start.
 */
export function serverRecorderError(cause?: string | null): string {
  const c = (cause ?? '').toLowerCase();
  if (c.includes('start signal'))
    return 'The server recorder could not connect to the call’s audio and video, so nothing was recorded. An admin should check that the recorder can reach the call server’s public address (docs/calls.md → Server recorder).';
  if (c.includes('file not found') || c.includes('not found'))
    return 'The server recorder finished but its file could not be found. An admin should check that the recorder and the API share the recordings folder.';
  if (c.startsWith('start:'))
    return 'The server recorder could not be started (the recording service did not answer). Try again, or record from a computer.';
  if (c.includes('limit'))
    return 'The server recorder stopped at its time limit. What was recorded is kept.';
  return 'The server recorder failed. Nothing could be saved.';
}

/**
 * The server recorder's picture for each mode (LiveKit Egress room-composite layouts):
 * grid = every camera (a shared screen still takes the main spot while it is on: the built-in
 * layouts can't leave it out, RECORDING_MODE_INFO says so); single-speaker = a shared screen
 * full size, else whoever is talking; speaker = a shared screen (or whoever is talking) large
 * with the others beside it.
 */
export function egressLayout(mode: RecordingMode): 'grid' | 'single-speaker' | 'speaker' {
  return mode === 'video' ? 'grid' : mode === 'screen' ? 'single-speaker' : 'speaker';
}

type SessionEnd = 'done' | 'declined' | 'cancelled' | 'failed';
interface EndDetail {
  reason?: RecordingEndReason;
  by?: string | null;
  failure?: string | null;
}

/** The running request, as it would be kept if it ended now. */
export function requestOf(s: CallRecordSessionDoc): CallRecordRequestDoc {
  const status: RecordingRequestStatus =
    s.state === 'consent'
      ? 'pending'
      : s.state === 'paused'
        ? 'paused'
        : s.state === 'stopping'
          ? 'stopped'
          : s.recordingAt
            ? 'recording'
            : 'approved';
  const answers = s.consent.flatMap((c) =>
    c.at && (c.state === 'accepted' || c.state === 'declined') ? [c.at.getTime()] : [],
  );
  return {
    requestId: s.sessionId,
    status,
    requestedBy: s.startedBy,
    requestedByName: s.startedByName ?? 'Someone',
    reason: s.reason ?? null,
    mode: modeOf({ ...s.options, mode: s.mode }),
    options: s.options,
    source: s.source,
    recipients: s.consent,
    requestedAt: s.requestedAt,
    respondedAt: s.state !== 'consent' && answers.length ? new Date(Math.max(...answers)) : null,
    startedAt: s.recordingAt ?? null,
    endedAt: null,
    endReason: s.endReason ?? null,
    endedBy: s.endedBy ?? null,
    failureReason: s.failureReason ?? null,
  };
}

@Injectable()
export class CallRecordsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('CallRecords');
  private timer: NodeJS.Timeout | null = null;
  private offCall: (() => void) | null = null;
  /** Set by CallTranscriptsService: a stored file may be transcribed now. */
  onFileStored:
    ((tenantId: string, record: CallRecordDoc, file: CallRecordFileDoc) => Promise<void>) | null =
    null;
  /** Set by CallTranscriptsService: a session ended; keep its live transcript lines. */
  onSessionEnded: ((tenantId: string, record: CallRecordDoc) => Promise<void>) | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly attachments: AttachmentsService,
    private readonly audit: AuditService,
    private readonly calls: CallsService,
    private readonly recordings: RecordingsService,
    private readonly holds: LegalHoldsService,
    private readonly realtime: RealtimePublisher,
    private readonly quota: StorageQuotaService,
    private readonly transcripts: TranscriptsService,
    private readonly callLog: CallLogService,
    private readonly text: CallTextVault,
    private readonly workCards: WorkCardsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly entitlements: EntitlementsService,
    private readonly network: NetworkTenant,
  ) {}

  onModuleInit() {
    this.callLog.recordSummaries = (ctx, callIds) => this.summariesForCalls(ctx, callIds);
    this.recordings.recordHandler = {
      claim: (call) => this.claimServerRecording(call),
      done: (call, a, ms, error) => this.serverRecordingDone(call, a, ms, error),
    };
    this.offCall = this.realtime.onCallChange((tenantId, call) => {
      void this.callChanged(tenantId, call.callId).catch((e) =>
        this.log.warn(`call change for ${call.callId}: ${String(e)}`),
      );
    });
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    const run = async () => {
      const ok = await this.redis.set('lock:call-records:sweep', '1', 'PX', SWEEP_EVERY_MS, 'NX');
      if (ok === 'OK') await this.sweep();
    };
    this.timer = setInterval(() => void runJob('call-records.run', () => run()), SWEEP_EVERY_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.offCall?.();
  }

  // ---------- rules ----------

  async rules(tenantId: string): Promise<CallRecordingRules> {
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { callRecordingRules: 1 } });
    return { ...DEFAULT_CALL_RECORDING_RULES, ...(s?.callRecordingRules ?? {}) };
  }

  private canManage(ctx: TenantContext) {
    return tenantCan(ctx, 'tenant.manage') || tenantCan(ctx, 'recordings.manage');
  }

  /** Workspace owner or a recording admin (notes service uses it for deletes). */
  isManager(ctx: TenantContext) {
    return this.canManage(ctx);
  }

  /** Under a legal hold (no deletes, no retention). */
  isHeld(tenantId: string, r: CallRecordDoc) {
    return this.holds.isHeld(tenantId, r.conversationId, r.callStartedAt);
  }

  async rulesView(ctx: TenantContext): Promise<CallRecordingRulesView> {
    if (!this.canManage(ctx)) throw forbidden();
    const [rules, files] = await Promise.all([
      this.rules(ctx.tenantId),
      this.recordings.settings(ctx.tenantId),
    ]);
    return {
      rules,
      fileRetentionDays: files.retentionDays,
      transcriptionConfigured: !!(await this.transcripts.settings(ctx.tenantId)),
      serverRecorder: await this.calls.serverRecorderReady(ctx.tenantId),
      serverRecorderLast: await this.serverRecorderLast(ctx.tenantId),
    };
  }

  /** The last server recording's outcome, shown in Settings → Call recording. */
  private async noteServerRecorder(tenantId: string, error: string | null) {
    await this.redis
      .set(
        `callrec:server-last:${tenantId}`,
        JSON.stringify({ ok: !error, at: new Date().toISOString(), error }),
        'EX',
        90 * 86_400,
      )
      .catch(() => undefined);
  }

  /** The server recorder failed moments ago (serverRecorderFailing in the call's state). */
  private async serverRecorderFailing(tenantId: string) {
    const last = await this.serverRecorderLast(tenantId);
    return !!last && !last.ok && Date.now() - Date.parse(last.at) < SERVER_RECORDER_REST_MS;
  }

  private async serverRecorderLast(tenantId: string) {
    const raw = await this.redis.get(`callrec:server-last:${tenantId}`).catch(() => null);
    if (!raw) return null;
    try {
      const v = JSON.parse(raw) as { ok: boolean; at: string; error: string | null };
      return { ok: v.ok, at: v.at, error: v.error ? serverRecorderError(v.error) : null };
    } catch {
      return null;
    }
  }

  async setRules(ctx: TenantContext, body: unknown): Promise<CallRecordingRulesView> {
    if (!this.canManage(ctx)) throw forbidden();
    const input = (body ?? {}) as { rules?: unknown; fileRetentionDays?: unknown };
    const rules = parse(CallRecordingRulesSchema, input.rules ?? body);
    const t = this.db.for(ctx.tenantId);
    await t.tenant_settings.updateOne(
      {},
      { $set: { callRecordingRules: rules, updatedAt: new Date(), updatedBy: ctx.userId } },
      { upsert: true },
    );
    if (input.fileRetentionDays !== undefined) {
      const cur = await this.recordings.settings(ctx.tenantId);
      await this.recordings.setSettings(ctx, {
        ...cur,
        retentionDays:
          input.fileRetentionDays === null ? null : Number(input.fileRetentionDays) || null,
      });
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_records.rules.update',
      metadata: { ...rules },
    });
    this.realtime.toTenant(ctx.tenantId, 'tenant:updated', { area: 'recordings' });
    return this.rulesView(ctx);
  }

  // ---------- access ----------

  private async loadCall(tenantId: string, callId: string): Promise<CallDoc> {
    const call = await this.db.for(tenantId).calls.findOne({ _id: callId });
    if (!call) throw notFound('Call');
    return call;
  }

  /** In the call (invited or joined), or a member of its conversation. */
  private async callAccess(ctx: TenantContext, call: CallDoc): Promise<void> {
    if (call.participants.some((p) => p.userId === ctx.userId)) return;
    const m = await this.db
      .for(ctx.tenantId)
      .conversation_members.findOne({ conversationId: call.conversationId, userId: ctx.userId });
    if (!m) throw notFound('Call');
  }

  private async memberRole(tenantId: string, conversationId: string, userId: string) {
    const m = await this.db
      .for(tenantId)
      .conversation_members.findOne({ conversationId, userId }, { projection: { role: 1 } });
    return (m?.role as string | undefined) ?? null;
  }

  /** May open the record: someone who was in the call, the recorder, a manager, or (when the
   * workspace allows it) anyone in the conversation. */
  private async canView(ctx: TenantContext, r: CallRecordDoc, rules?: CallRecordingRules) {
    if (r.viewerIds.includes(ctx.userId)) return true;
    if (r.shares?.some((x) => x.userId === ctx.userId)) return true;
    if (this.canManage(ctx)) return true;
    const rr = rules ?? (await this.rules(ctx.tenantId));
    if (rr.visibility === 'conversation')
      return !!(await this.memberRole(ctx.tenantId, r.conversationId, ctx.userId));
    return false;
  }

  async loadRecord(ctx: TenantContext, recordId: string): Promise<CallRecordDoc> {
    const r = await this.db.for(ctx.tenantId).call_records.findOne({ _id: recordId });
    if (!r || r.deletedAt || !(await this.canView(ctx, r))) throw notFound('Recording');
    return r;
  }

  private async canDelete(ctx: TenantContext, r: CallRecordDoc) {
    if (r.recordedBy === ctx.userId || this.canManage(ctx)) return true;
    const role = await this.memberRole(ctx.tenantId, r.conversationId, ctx.userId);
    return !!role && MODERATOR_ROLES.has(role);
  }

  /** "recorder" level: who recorded it, chat owners/moderators, recording admins. */
  private async isRecorderLevel(ctx: TenantContext, r: CallRecordDoc) {
    return this.canDelete(ctx, r);
  }

  /** Download files and exports, by the workspace rule (playing in the app is always allowed). */
  async canDownload(ctx: TenantContext, r: CallRecordDoc, rules?: CallRecordingRules) {
    const who = (rules ?? (await this.rules(ctx.tenantId))).whoCanDownload ?? 'viewers';
    if (this.canManage(ctx)) return true;
    if (who === 'admins') return false;
    if (who === 'recorder') return this.isRecorderLevel(ctx, r);
    return true;
  }

  /** Share with someone who wasn't in the call, by the workspace rule. */
  async canShare(ctx: TenantContext, r: CallRecordDoc, rules?: CallRecordingRules) {
    // Personal accounts share one space with everyone on SampConnect: a recording stays with
    // the people who were in the call.
    if (await this.network.isNetwork(ctx.tenantId)) return false;
    const who = (rules ?? (await this.rules(ctx.tenantId))).whoCanShare ?? 'recorder';
    if (who === 'nobody') return false;
    if (this.canManage(ctx)) return true;
    if (who === 'admins') return false;
    if (who === 'recorder') return this.isRecorderLevel(ctx, r);
    // viewers: people who were in the call (not people it was shared with)
    return r.viewerIds.includes(ctx.userId);
  }

  /** People in the call (participants, recorder) may correct the transcript; managers too. */
  canEditTranscript(ctx: TenantContext, r: CallRecordDoc) {
    return r.viewerIds.includes(ctx.userId) || this.canManage(ctx);
  }

  // ---------- records ----------

  /** The record of a call, created the first time someone records or writes a note. */
  async ensureRecord(tenantId: string, call: CallDoc): Promise<CallRecordDoc> {
    const t = this.db.for(tenantId);
    const existing = await t.call_records.findOne({ callId: call._id });
    if (existing) return existing;
    const conv = await t.conversations.findOne(
      { _id: call.conversationId },
      { projection: { name: 1 } },
    );
    const now = new Date();
    const participants = await this.participantsOf(tenantId, call);
    try {
      return await t.call_records.insertOne({
        callId: call._id,
        conversationId: call.conversationId,
        title: conv?.name ?? '',
        media: call.media,
        engine: call.engine ?? 'livekit',
        callStartedAt: call.startedAt,
        callEndedAt: call.endedAt,
        participants,
        viewerIds: [
          ...new Set([
            call.startedBy,
            ...call.participants
              .filter((p) => p.joinedAt || p.state === 'joined')
              .map((p) => p.userId),
          ]),
        ],
        session: null,
        files: [],
        speakerTurns: [],
        wantsTranscript: false,
        recordedBy: null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
    } catch (e) {
      const again = await t.call_records.findOne({ callId: call._id });
      if (again) return again;
      throw e;
    }
  }

  private async participantsOf(tenantId: string, call: CallDoc) {
    const joined = call.participants.filter((p) => p.joinedAt || p.state === 'joined');
    const users = joined.length
      ? await this.db
          .for(tenantId)
          .users.find(
            { _id: { $in: joined.map((p) => p.userId) } },
            { projection: { displayName: 1 } },
          )
          .toArray()
      : [];
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    return [
      ...joined.map((p) => ({ userId: p.userId, name: name.get(p.userId) ?? 'Someone' })),
      ...(call.guests ?? [])
        .filter((g) => g.joinedAt)
        .map((g) => ({ userId: null, guestId: g.guestId, name: `${g.name} (guest)` })),
    ];
  }

  /** Keeps participants, viewers and the call's end time up to date, and handles a recorder
   * who left or a call that ended while recording. */
  async callChanged(tenantId: string, callId: string): Promise<void> {
    const t = this.db.for(tenantId);
    const r = await t.call_records.findOne({ callId }, { projection: { _id: 1 } });
    if (!r) return;
    const call = await t.calls.findOne({ _id: callId });
    if (!call) return;
    const participants = await this.participantsOf(tenantId, call);
    const joinedIds = participants.map((p) => p.userId).filter((x): x is string => !!x);
    const rec = await t.call_records.findOneAndUpdate(
      { _id: r._id },
      {
        $set: { participants, callEndedAt: call.endedAt, updatedAt: new Date() },
        $addToSet: { viewerIds: { $each: joinedIds } },
      },
      { returnDocument: 'after' },
    );
    if (!rec?.session) return;
    const s = rec.session;
    const now = new Date();
    const here = (userId: string) => {
      const p = call.participants.find((x) => x.userId === userId);
      return !!p && (p.state === 'joined' || reconnecting(call, p));
    };
    // A recorder who reloads keeps the recording: their page comes back within the reconnect
    // wait and goes on in a new part. Only leaving for good stops it. A request whose asker
    // left is over.
    const askerGone =
      s.state === 'consent'
        ? !here(s.startedBy)
        : s.source === 'app' && !!s.recorderId && !here(s.recorderId);
    if (call.status === 'ended' || askerGone) {
      const reason = call.status === 'ended' ? ('call_ended' as const) : ('left' as const);
      if (s.state === 'consent') await this.endSession(tenantId, rec, 'cancelled', { reason });
      else if (s.state === 'live' || s.state === 'paused')
        await this.requestStop(tenantId, rec, { reason });
      this.changed(tenantId, (await t.call_records.findOne({ _id: rec._id })) ?? rec);
      return;
    }
    // The server recorder is really recording now (its start takes some seconds).
    if (
      s.source === 'server' &&
      s.state === 'live' &&
      !s.recordingAt &&
      call.recording?.status === 'active'
    )
      await t.call_records.updateOne(
        { _id: rec._id, 'session.sessionId': s.sessionId, 'session.source': 'server' },
        { $set: { 'session.recordingAt': now } },
      );
    if (s.state !== 'stopping') {
      const ask = (await this.rules(tenantId)).consent === 'ask';
      const waitUntil = new Date(now.getTime() + CONSENT_WAIT_MS);
      // Someone joined after the request: with "Ask everyone first" they are asked too, and
      // nothing more is recorded until they answer. Otherwise (and guests, who can't answer)
      // they get the notice.
      for (const p of participants) {
        const guestId = (p as { guestId?: string | null }).guestId ?? null;
        if (p.userId === s.startedBy) continue;
        if (p.userId && call.participants.find((x) => x.userId === p.userId)?.state !== 'joined')
          continue;
        const known = s.consent.find((c) =>
          p.userId ? c.userId === p.userId : c.guestId === guestId,
        );
        const asked = !!p.userId && (ask || s.state === 'consent');
        const state = asked ? ('pending' as const) : ('notified' as const);
        const until = asked ? { $set: { 'session.consentUntil': waitUntil } } : {};
        if (!known)
          await t.call_records.updateOne(
            {
              _id: rec._id,
              'session.sessionId': s.sessionId,
              'session.consent': { $not: { $elemMatch: { userId: p.userId, guestId } } },
            } as never,
            {
              $push: {
                'session.consent': { userId: p.userId, guestId, name: p.name, state, at: null },
              },
              ...until,
            } as never,
          );
        else if (known.state === 'left')
          await t.call_records.updateOne(
            {
              _id: rec._id,
              'session.sessionId': s.sessionId,
              'session.consent': { $elemMatch: { userId: p.userId, state: 'left' } },
            } as never,
            {
              $set: {
                'session.consent.$.state': state,
                ...(asked ? { 'session.consentUntil': waitUntil } : {}),
              },
            } as never,
          );
      }
      // Someone who was asked left before answering: nobody waits for them.
      for (const c of s.consent)
        if (c.state === 'pending' && c.userId && !here(c.userId))
          await t.call_records.updateOne(
            {
              _id: rec._id,
              'session.sessionId': s.sessionId,
              'session.consent': { $elemMatch: { userId: c.userId, state: 'pending' } },
            } as never,
            { $set: { 'session.consent.$.state': 'left', 'session.consent.$.at': now } } as never,
          );
    }
    const fresh = (await t.call_records.findOne({ _id: rec._id })) ?? rec;
    this.changed(tenantId, await this.settle(tenantId, fresh, call));
  }

  /**
   * Moves a request on once its answers changed: start when nobody is left to answer, pause
   * while someone who joined hasn't answered, go on when they have.
   */
  private async settle(tenantId: string, r: CallRecordDoc, call?: CallDoc): Promise<CallRecordDoc> {
    const s = r.session;
    if (!s) return r;
    const waiting = s.consent.find((c) => c.state === 'pending');
    if (s.state === 'consent') {
      if (waiting || !s.consent.length) return r;
      return s.consent.some((c) => c.state === 'accepted' || c.state === 'notified')
        ? this.goLive(tenantId, r)
        : this.endSession(tenantId, r, 'cancelled', { reason: 'left' });
    }
    if (s.state === 'live' && waiting)
      return (await this.doPause(tenantId, r, null, waiting.name)) ?? r;
    if (s.state === 'paused' && s.waitingForConsent && !waiting) {
      const c = call ?? (await this.loadCall(tenantId, r.callId));
      return c.status === 'live' ? ((await this.doResume(tenantId, r, c, null)) ?? r) : r;
    }
    return r;
  }

  /** Nobody answered in time: the request lapses, or a recording waiting for them stops. */
  private async lapse(tenantId: string, r: CallRecordDoc, now = new Date()) {
    const s = r.session;
    if (!s?.consentUntil || s.consentUntil > now || !s.consent.some((c) => c.state === 'pending'))
      return null;
    if (s.state === 'consent')
      return this.endSession(tenantId, r, 'cancelled', { reason: 'no_answer' });
    if (s.state === 'live' || s.state === 'paused')
      return this.requestStop(tenantId, r, { reason: 'no_answer' });
    return null;
  }

  private changed(tenantId: string, r: CallRecordDoc, extra: { noteId?: string } = {}) {
    const to = [...new Set([...r.viewerIds, ...(r.shares ?? []).map((x) => x.userId)])];
    this.realtime.toUsers(tenantId, to, 'callrecord:changed', {
      recordId: r._id,
      callId: r.callId,
      ...extra,
    });
  }

  /** Tell everyone who can see the record (notes use it too). */
  notifyChanged(tenantId: string, r: CallRecordDoc, extra: { noteId?: string } = {}) {
    this.changed(tenantId, r, extra);
  }

  // ---------- recording sessions ----------

  /** What this person may do in the call right now, and the recording in progress. */
  async state(ctx: TenantContext, callId: string): Promise<CallRecordState> {
    const call = await this.loadCall(ctx.tenantId, callId);
    await this.callAccess(ctx, call);
    const rules = await this.rules(ctx.tenantId);
    let record = await this.db.for(ctx.tenantId).call_records.findOne({ callId });
    // An overdue request ends the moment anyone looks, not at the next sweep.
    const lapsed = record && (await this.lapse(ctx.tenantId, record));
    if (lapsed) {
      record = lapsed;
      this.changed(ctx.tenantId, lapsed);
    }
    const why = await this.whyNot(ctx, call, rules);
    return {
      record: record ? await this.view(ctx, record, rules) : null,
      canRecord: !why,
      reason: why,
      consentMode: rules.consent,
      transcriptionConfigured: !!(await this.transcripts.settings(ctx.tenantId)),
      serverRecorder: await this.calls.serverRecorderReady(ctx.tenantId),
      serverRecorderFailing: await this.serverRecorderFailing(ctx.tenantId),
    };
  }

  private async whyNot(
    ctx: TenantContext,
    call: CallDoc,
    rules: CallRecordingRules,
  ): Promise<string | null> {
    if (!rules.enabled) return 'Recording is turned off for your workspace.';
    if ((call.engine ?? 'livekit') === 'jitsi')
      return 'Recording and transcripts work in SampConnect calls. This call runs in Jitsi Meet; notes still work.';
    if (call.status !== 'live') return 'This call has ended.';
    if (call.participants.find((p) => p.userId === ctx.userId)?.state !== 'joined')
      return 'Join the call to record it.';
    if (rules.whoCanRecord === 'admins' && !this.canManage(ctx))
      return 'Only workspace admins can record calls.';
    if (rules.whoCanRecord === 'hosts' && call.startedBy !== ctx.userId && !this.canManage(ctx)) {
      const role = await this.memberRole(ctx.tenantId, call.conversationId, ctx.userId);
      if (!role || !MODERATOR_ROLES.has(role))
        return 'Only the person who started the call or the chat’s owners can record.';
    }
    return null;
  }

  async start(ctx: TenantContext, callId: string, body: unknown): Promise<CallRecord> {
    const input = parse(StartCallRecordingSchema, body ?? {});
    const call = await this.loadCall(ctx.tenantId, callId);
    await this.callAccess(ctx, call);
    const rules = await this.rules(ctx.tenantId);
    const why = await this.whyNot(ctx, call, rules);
    if (why) throw new AppError('FORBIDDEN', why);
    // The mode decides whether there is a picture; a voice call has none.
    const wanted = input.mode ?? (input.video ? 'full' : 'audio');
    const mode: RecordingMode = call.media === 'video' ? wanted : 'audio';
    // audio: false with a transcript is "transcript only": the audio is kept hidden and
    // deleted once the transcript is made.
    const options = {
      audio: input.audio,
      video: mode !== 'audio',
      transcript:
        input.transcript &&
        rules.transcription &&
        (await this.entitlements.can(ctx, 'calls.transcription')),
    };
    const serverReady = await this.calls.serverRecorderReady(ctx.tenantId);
    // The server recorder keeps going when anyone reloads, drops off or leaves, so it is used
    // whenever the workspace has one (docs/call-records.md → Who records).
    const source: RecordingSource =
      input.source !== 'auto'
        ? input.source
        : serverReady && !(input.canRecordHere && (await this.serverRecorderFailing(ctx.tenantId)))
          ? 'server'
          : 'app';
    if (!options.audio && !options.video && !options.transcript)
      throw new AppError(
        'VALIDATION_FAILED',
        input.transcript
          ? 'Transcripts are turned off for your workspace. Choose audio or video.'
          : 'Choose audio, video or a transcript.',
      );
    if (source === 'server' && !serverReady)
      throw new AppError(
        'FORBIDDEN',
        'This device can’t record calls by itself and your workspace has no server recorder. Start the recording from a computer, or ask your admin to set up the call recorder (docs/calls.md).',
      );
    const t = this.db.for(ctx.tenantId);
    let r = await this.ensureRecord(ctx.tenantId, call);
    if (r.session) return this.view(ctx, r, rules);
    const now = new Date();
    const users = await t.users
      .find(
        { _id: { $in: call.participants.map((p) => p.userId) } },
        { projection: { displayName: 1 } },
      )
      .toArray();
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    const notify = rules.consent === 'notify';
    const others = call.participants.filter((p) => p.state === 'joined' && p.userId !== ctx.userId);
    const consent: CallRecordSessionDoc['consent'] = [
      ...others.map((p) => ({
        userId: p.userId,
        guestId: null,
        name: name.get(p.userId) ?? 'Someone',
        state: notify ? ('notified' as const) : ('pending' as const),
        at: null,
      })),
      // Guests can't answer from the guest page; they see the recording notice.
      ...(call.guests ?? [])
        .filter((g) => g.state === 'joined')
        .map((g) => ({
          userId: null,
          guestId: g.guestId,
          name: `${g.name} (guest)`,
          state: 'notified' as const,
          at: null,
        })),
    ];
    const part = Math.max(0, ...r.files.map((f) => f.part)) + 1;
    const session: CallRecordSessionDoc = {
      sessionId: newId(),
      state: 'consent',
      source,
      startedBy: ctx.userId,
      startedByName: name.get(ctx.userId) ?? 'Someone',
      reason: input.reason || null,
      canApp: input.canRecordHere || source === 'app',
      recordingAt: null,
      recorderId: source === 'app' ? ctx.userId : null,
      options,
      mode,
      requestedAt: now,
      liveAt: null,
      consentUntil: new Date(now.getTime() + CONSENT_WAIT_MS),
      consent,
      part,
      lastSeenAt: now,
    };
    const claimed = await t.call_records.findOneAndUpdate(
      { _id: r._id, session: null },
      {
        $set: {
          session,
          declined: false,
          wantsTranscript: r.wantsTranscript || options.transcript,
          updatedAt: now,
        },
        $addToSet: { viewerIds: ctx.userId },
      },
      { returnDocument: 'after' },
    );
    if (!claimed) return this.view(ctx, (await t.call_records.findOne({ _id: r._id }))!, rules);
    r = claimed;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.request',
      target: { type: 'call_record', id: r._id },
      metadata: {
        callId,
        sessionId: session.sessionId,
        ...options,
        mode,
        source,
        consent: rules.consent,
        asked: consent.map((c) => c.userId ?? `guest:${c.guestId}`),
      },
    });
    void noteCallEvent(this.db, ctx.tenantId, callId, 'recording.requested', ctx.userId, {
      what: RECORDING_MODE_INFO[mode].short + (options.transcript ? ' + transcript' : ''),
      mode,
    });
    if (!consent.some((c) => c.state === 'pending')) r = await this.goLive(ctx.tenantId, r);
    this.changed(ctx.tenantId, r);
    return this.view(ctx, r, rules);
  }

  async answerConsent(ctx: TenantContext, recordId: string, body: unknown): Promise<CallRecord> {
    const { accept, requestId } = parse(ConsentAnswerSchema, body ?? {});
    const t = this.db.for(ctx.tenantId);
    const r = await t.call_records.findOne({ _id: recordId });
    if (!r?.session || (requestId && r.session.sessionId !== requestId))
      throw new AppError('CONFLICT', 'That recording request has ended.');
    if (await this.lapse(ctx.tenantId, r).then((x) => x && (this.changed(ctx.tenantId, x), true)))
      throw new AppError('CONFLICT', 'That recording request has ended: nobody answered in time.');
    const s = r.session;
    const mine = s.consent.find((c) => c.userId === ctx.userId);
    if (!mine) throw forbidden('You are not in this call');
    // A second click (or a retry after a lost answer) changes nothing.
    if (mine.at && mine.state === (accept ? 'accepted' : 'declined')) return this.view(ctx, r);
    const now = new Date();
    const updated = await t.call_records.findOneAndUpdate(
      { _id: r._id, 'session.sessionId': s.sessionId, 'session.consent.userId': ctx.userId },
      {
        $set: {
          'session.consent.$.state':
            mine.state === 'notified' ? 'notified' : accept ? 'accepted' : 'declined',
          'session.consent.$.at': now,
          updatedAt: now,
        },
      } as never,
      { returnDocument: 'after' },
    );
    if (!updated?.session) throw new AppError('CONFLICT', 'That recording request has ended.');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: accept ? 'call_record.consent.accept' : 'call_record.consent.decline',
      target: { type: 'call_record', id: r._id },
      metadata: { sessionId: s.sessionId, during: s.state },
    });
    void noteCallEvent(
      this.db,
      ctx.tenantId,
      r.callId,
      accept ? 'recording.allowed' : 'recording.refused',
      ctx.userId,
    );
    let out = updated;
    const state = updated.session.state;
    if (accept) out = await this.settle(ctx.tenantId, updated);
    else if (state === 'consent')
      out = await this.endSession(ctx.tenantId, updated, 'declined', {
        reason: 'declined',
        by: ctx.userId,
      });
    else if (mine.state !== 'notified' && (state === 'live' || state === 'paused'))
      // They joined later and don't allow it, or took their yes back: recording stops.
      out = await this.requestStop(ctx.tenantId, updated, {
        reason: 'consent_withdrawn',
        by: ctx.userId,
      });
    this.changed(ctx.tenantId, out);
    return this.view(ctx, out);
  }

  private async goLive(tenantId: string, r: CallRecordDoc): Promise<CallRecordDoc> {
    const t = this.db.for(tenantId);
    const s = r.session!;
    const now = new Date();
    let live = await t.call_records.findOneAndUpdate(
      { _id: r._id, 'session.sessionId': s.sessionId, 'session.state': 'consent' },
      {
        $set: {
          'session.state': 'live',
          'session.liveAt': now,
          'session.lastSeenAt': now,
          'session.consentUntil': null,
          recordedBy: s.startedBy,
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    );
    if (!live) return (await t.call_records.findOne({ _id: r._id })) ?? r;
    await this.audit.record({
      tenantId,
      actorId: s.startedBy,
      action: 'call_record.start',
      target: { type: 'call_record', id: r._id },
      metadata: {
        callId: r.callId,
        ...s.options,
        mode: modeOf({ ...s.options, mode: s.mode }),
        source: s.source,
        part: s.part,
      },
    });
    void noteCallEvent(this.db, tenantId, r.callId, 'recording.started', s.startedBy, {
      where: s.source === 'server' ? 'on the server' : 'in a browser',
      part: s.part,
      mode: modeOf({ ...s.options, mode: s.mode }),
    });
    if (s.source === 'server') live = await this.startServerPart(tenantId, live);
    return live;
  }

  /**
   * A file for the server recorder's next part, then its start in the background: starting can
   * take seconds (or time out), and whoever pressed Allow must not wait for it. If it fails,
   * the asker's browser takes over (takeOver) under the same request, so nobody is asked twice.
   */
  private async startServerPart(tenantId: string, r: CallRecordDoc): Promise<CallRecordDoc> {
    const s = r.session!;
    const now = new Date();
    const kind = r.media === 'video' && s.options.video ? 'video' : 'audio';
    const mode = modeOf({ ...s.options, mode: s.mode });
    const file: CallRecordFileDoc = {
      fileId: newId(),
      sessionId: s.sessionId,
      kind,
      part: s.part,
      source: 'server',
      status: 'recording',
      mimeType: kind === 'video' ? 'video/mp4' : 'audio/mp4',
      sizeBytes: 0,
      durationMs: null,
      offsetMs: this.offsetFor(r, now),
      startedAt: now,
      attachmentId: null,
      error: null,
      hidden: kind === 'audio' && !s.options.audio,
      recordedBy: s.startedBy,
      mode: kind === 'video' ? mode : 'audio',
    };
    const out =
      (await this.db
        .for(tenantId)
        .call_records.findOneAndUpdate(
          { _id: r._id },
          { $push: { files: file } },
          { returnDocument: 'after' },
        )) ?? r;
    void this.runServerPart(tenantId, out, file, mode).catch((e: unknown) =>
      this.log.warn(`server recording for ${r.callId}: ${String(e)}`),
    );
    return out;
  }

  private async runServerPart(
    tenantId: string,
    r: CallRecordDoc,
    file: CallRecordFileDoc,
    mode: RecordingMode,
  ) {
    const t = this.db.for(tenantId);
    const sessionId = r.session!.sessionId;
    const still = async () => {
      const x = await t.call_records.findOne({ _id: r._id });
      return x?.session?.sessionId === sessionId &&
        x.session.state === 'live' &&
        x.session.part === file.part
        ? x
        : null;
    };
    try {
      // The part before it (pause, then resume) may still be writing its file.
      const giveUp = Date.now() + SERVER_PART_WAIT_MS;
      let call = await t.calls.findOne({ _id: r.callId });
      while (call?.status === 'live' && call.recording && Date.now() < giveUp) {
        await new Promise((ok) => setTimeout(ok, 500));
        call = await t.calls.findOne({ _id: r.callId });
      }
      if (!(await still())) {
        await this.dropServerPart(tenantId, r._id, file.fileId);
        return;
      }
      if (call?.status !== 'live') throw new Error('call ended');
      if (call.recording) throw new Error('the part before it did not finish');
      await this.calls.beginEgress(tenantId, call, r.session!.startedBy, {
        audioOnly: file.kind === 'audio',
        layout: egressLayout(mode),
      });
      // Stopped or paused while it was starting: end it again.
      if (!(await still())) await this.calls.endEgress(tenantId, r.callId);
    } catch (e) {
      this.log.warn(`server recording for ${r.callId} did not start: ${String(e)}`);
      await this.noteServerRecorder(tenantId, `start: ${String(e)}`);
      await this.serverPartFailed(
        tenantId,
        r._id,
        file.fileId,
        'The server recorder could not start. Try again, or record from a computer.',
      );
    }
  }

  /** A part that was never started (paused or stopped first): it leaves no trace. */
  private async dropServerPart(tenantId: string, recordId: string, fileId: string) {
    const out = await this.db
      .for(tenantId)
      .call_records.findOneAndUpdate({ _id: recordId }, { $pull: { files: { fileId } } } as never, {
        returnDocument: 'after',
      });
    if (out) this.changed(tenantId, await this.maybeFinishSession(tenantId, out));
  }

  /** The server recorder failed: the asker's browser takes over, or the request ends as failed. */
  private async serverPartFailed(
    tenantId: string,
    recordId: string,
    fileId: string,
    error: string,
  ) {
    const t = this.db.for(tenantId);
    await this.setFile(tenantId, recordId, fileId, { status: 'failed', error });
    const r = await t.call_records.findOne({ _id: recordId });
    if (!r) return;
    const s = r.session;
    let out = r;
    if (s?.source === 'server') {
      if (s.state === 'stopping') out = await this.maybeFinishSession(tenantId, r);
      else if (s.state === 'live' || s.state === 'paused')
        out =
          (await this.takeOver(tenantId, r)) ??
          (await this.endSession(tenantId, r, 'failed', { reason: 'error', failure: error }));
    }
    this.changed(tenantId, out);
  }

  /** Everyone already allowed this recording: only who makes the file changes. */
  private async takeOver(tenantId: string, r: CallRecordDoc): Promise<CallRecordDoc | null> {
    const s = r.session!;
    const t = this.db.for(tenantId);
    if (!s.canApp) return null;
    const call = await t.calls.findOne({ _id: r.callId });
    const asker = call?.participants.find((p) => p.userId === s.startedBy);
    if (call?.status !== 'live' || !asker) return null;
    if (asker.state !== 'joined' && !reconnecting(call, asker)) return null;
    const now = new Date();
    const out = await t.call_records.findOneAndUpdate(
      {
        _id: r._id,
        'session.sessionId': s.sessionId,
        'session.source': 'server',
        'session.state': s.state,
      },
      {
        $set: {
          'session.source': 'app',
          'session.recorderId': s.startedBy,
          'session.tookOver': true,
          'session.recordingAt': null,
          'session.lastSeenAt': now,
          'session.part': Math.max(s.part, ...r.files.map((f) => f.part)) + 1,
          ...(s.state === 'live' ? { 'session.liveAt': now, 'session.pausedMs': 0 } : {}),
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    );
    if (!out) return null;
    await this.audit.record({
      tenantId,
      actorId: null,
      action: 'call_record.recorder.browser',
      target: { type: 'call_record', id: r._id },
      metadata: { sessionId: s.sessionId, callId: r.callId },
    });
    return out;
  }

  /** Where a new part starts on the record's timeline: after the parts before it. */
  private offsetFor(r: CallRecordDoc, at: Date): number {
    const kept = r.files.filter((f) => f.status !== 'failed');
    const first = [...kept].sort((a, b) => a.offsetMs - b.offsetMs)[0];
    if (!first) return 0;
    const wall = first.offsetMs + (at.getTime() - first.startedAt.getTime());
    const after = Math.max(...kept.map((f) => f.offsetMs + (f.durationMs ?? 0)));
    return Math.max(0, wall, after);
  }

  async stop(ctx: TenantContext, recordId: string, body?: unknown): Promise<CallRecord> {
    const { failure } = parse(StopCallRecordingSchema, body ?? {});
    const t = this.db.for(ctx.tenantId);
    const r = await t.call_records.findOne({ _id: recordId });
    if (!r) throw notFound('Recording');
    if (!r.session) return this.view(ctx, r);
    const call = await this.loadCall(ctx.tenantId, r.callId);
    const inCall = call.participants.find((p) => p.userId === ctx.userId)?.state === 'joined';
    if (!inCall && r.session.startedBy !== ctx.userId && !this.canManage(ctx))
      throw forbidden('Join the call to stop the recording');
    let out: CallRecordDoc;
    if (r.session.state === 'consent')
      out = await this.endSession(ctx.tenantId, r, 'cancelled', {
        reason: 'withdrawn',
        by: ctx.userId,
      });
    else if (failure && r.session.recorderId === ctx.userId)
      out = await this.requestStop(ctx.tenantId, r, { reason: 'error', failure });
    else out = await this.requestStop(ctx.tenantId, r, { reason: 'stopped', by: ctx.userId });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.stop',
      target: { type: 'call_record', id: r._id },
    });
    void noteCallEvent(this.db, ctx.tenantId, r.callId, 'recording.stopped', ctx.userId);
    this.changed(ctx.tenantId, out);
    return this.view(ctx, out);
  }

  private async requestStop(
    tenantId: string,
    r: CallRecordDoc,
    why: EndDetail = {},
  ): Promise<CallRecordDoc> {
    const t = this.db.for(tenantId);
    const s = r.session!;
    const now = new Date();
    const stopping =
      (await t.call_records.findOneAndUpdate(
        {
          _id: r._id,
          'session.sessionId': s.sessionId,
          'session.state': { $in: ['live', 'paused'] },
        },
        {
          $set: {
            'session.state': 'stopping',
            'session.lastSeenAt': now,
            'session.endReason': why.reason ?? 'stopped',
            'session.endedBy': why.by ?? null,
            'session.failureReason': why.failure ?? null,
            updatedAt: now,
          },
          ...(s.state === 'paused' && s.pausedAt
            ? { $inc: { 'session.pausedMs': now.getTime() - s.pausedAt.getTime() } }
            : {}),
        },
        { returnDocument: 'after' },
      )) ?? r;
    if (s.source === 'server' && s.state !== 'paused')
      await this.calls.endEgress(tenantId, r.callId).catch(() => undefined);
    return this.maybeFinishSession(tenantId, stopping);
  }

  /** Who may pause, resume or stop: anyone in the call who may record, the person who started
   * it, or a recording admin. */
  private async controlAccess(ctx: TenantContext, r: CallRecordDoc) {
    const call = await this.loadCall(ctx.tenantId, r.callId);
    const inCall = call.participants.find((p) => p.userId === ctx.userId)?.state === 'joined';
    if (!inCall && r.session?.startedBy !== ctx.userId && !this.canManage(ctx))
      throw forbidden('Join the call to pause or resume the recording');
    return call;
  }

  /**
   * Pause: nothing is recorded or transcribed until someone resumes, and everyone in the call
   * sees it. The recorder's app pauses its recorders; a server recording ends its current part
   * and starts a new one on resume.
   */
  async pause(ctx: TenantContext, recordId: string): Promise<CallRecord> {
    const t = this.db.for(ctx.tenantId);
    const r = await t.call_records.findOne({ _id: recordId });
    if (!r) throw notFound('Recording');
    await this.controlAccess(ctx, r);
    const s = r.session;
    if (!s || s.state !== 'live')
      throw new AppError(
        'CONFLICT',
        s?.state === 'paused' ? 'Already paused' : 'Nothing is recording',
      );
    const out = await this.doPause(ctx.tenantId, r, ctx.userId);
    if (!out) throw new AppError('CONFLICT', 'The recording changed. Try again.');
    this.changed(ctx.tenantId, out);
    return this.view(ctx, out);
  }

  /** Pauses for `by`, or by itself (null) until someone who joined answers. */
  private async doPause(
    tenantId: string,
    r: CallRecordDoc,
    by: string | null,
    waitingFor?: string,
  ): Promise<CallRecordDoc | null> {
    const s = r.session!;
    const now = new Date();
    const out = await this.db.for(tenantId).call_records.findOneAndUpdate(
      { _id: r._id, 'session.sessionId': s.sessionId, 'session.state': 'live' },
      {
        $set: {
          'session.state': 'paused',
          'session.pausedAt': now,
          'session.pausedBy': by,
          'session.waitingForConsent': !by,
          'session.lastSeenAt': now,
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    );
    if (!out) return null;
    if (s.source === 'server')
      await this.calls.endEgress(tenantId, r.callId).catch(() => undefined);
    await this.audit.record({
      tenantId,
      actorId: by,
      action: 'call_record.pause',
      target: { type: 'call_record', id: r._id },
      metadata: { sessionId: s.sessionId, ...(by ? {} : { why: 'consent' }) },
    });
    void noteCallEvent(
      this.db,
      tenantId,
      r.callId,
      'recording.paused',
      by,
      by ? undefined : { why: 'consent', name: waitingFor },
    );
    return out;
  }

  async resume(ctx: TenantContext, recordId: string): Promise<CallRecord> {
    const t = this.db.for(ctx.tenantId);
    const r = await t.call_records.findOne({ _id: recordId });
    if (!r) throw notFound('Recording');
    const call = await this.controlAccess(ctx, r);
    const s = r.session;
    if (!s || s.state !== 'paused') throw new AppError('CONFLICT', 'The recording is not paused');
    if (call.status !== 'live') throw new AppError('CONFLICT', 'This call has ended.');
    const waiting = s.consent.find((c) => c.state === 'pending');
    if (waiting)
      throw new AppError('CONFLICT', `${waiting.name} hasn’t allowed the recording yet.`);
    const out = await this.doResume(ctx.tenantId, r, call, ctx.userId);
    if (!out) throw new AppError('CONFLICT', 'The recording changed. Try again.');
    this.changed(ctx.tenantId, out);
    return this.view(ctx, out);
  }

  private async doResume(
    tenantId: string,
    r: CallRecordDoc,
    call: CallDoc,
    by: string | null,
  ): Promise<CallRecordDoc | null> {
    const s = r.session!;
    const now = new Date();
    const pausedFor = s.pausedAt ? now.getTime() - s.pausedAt.getTime() : 0;
    const nextPart =
      s.source === 'server' ? Math.max(s.part, ...r.files.map((f) => f.part)) + 1 : s.part;
    let out = await this.db.for(tenantId).call_records.findOneAndUpdate(
      { _id: r._id, 'session.sessionId': s.sessionId, 'session.state': 'paused' },
      {
        $set: {
          'session.state': 'live',
          'session.pausedAt': null,
          'session.pausedBy': null,
          'session.waitingForConsent': false,
          'session.consentUntil': null,
          'session.lastSeenAt': now,
          'session.part': nextPart,
          updatedAt: now,
        },
        $inc: { 'session.pausedMs': pausedFor },
      },
      { returnDocument: 'after' },
    );
    if (!out) return null;
    // A new part from the server recorder.
    if (s.source === 'server') out = await this.startServerPart(tenantId, out);
    await this.audit.record({
      tenantId,
      actorId: by,
      action: 'call_record.resume',
      target: { type: 'call_record', id: r._id },
      metadata: { sessionId: s.sessionId, pausedMs: pausedFor },
    });
    void noteCallEvent(
      this.db,
      tenantId,
      call._id,
      'recording.resumed',
      by,
      by ? undefined : { why: 'consent' },
    );
    return out;
  }

  // ---------- live transcript ----------

  /**
   * One line of the live transcript, from the captions path (CaptionsService): kept, sealed,
   * against the call's record while a session with a transcript is live (not paused).
   */
  async addLiveLine(
    tenantId: string,
    callId: string,
    line: { speakerId: string | null; speakerName: string; viaId: string | null; text: string },
  ): Promise<boolean> {
    if (!line.text) return false;
    const t = this.db.for(tenantId);
    const r = await t.call_records.findOne(
      { callId, 'session.state': 'live', 'session.options.transcript': true },
      { projection: { _id: 1, callStartedAt: 1, session: 1 } },
    );
    if (!r?.session) return false;
    const now = new Date();
    const id = newId();
    await t.call_live_lines.insertOne({
      _id: id,
      recordId: r._id,
      callId,
      sessionId: r.session.sessionId,
      speakerId: line.speakerId,
      speakerName: line.speakerName.slice(0, 120) || 'Someone',
      viaId: line.viaId,
      sealed: await this.text.seal(tenantId, line.text, `live|${r._id}|${id}`),
      atMs: Math.max(0, now.getTime() - r.callStartedAt.getTime()),
      at: now,
    });
    return true;
  }

  /** The live transcript lines of a record (oldest first), opened. */
  async liveLines(tenantId: string, recordId: string, limit = 5000) {
    const rows = await this.db
      .for(tenantId)
      .call_live_lines.find({ recordId }, { sort: { atMs: 1 }, limit })
      .toArray();
    return Promise.all(
      rows.map(async (x) => ({
        id: x._id,
        speakerId: x.speakerId,
        speakerName: x.speakerName,
        text: await this.text.read(tenantId, { sealed: x.sealed }, `live|${recordId}|${x._id}`),
        atMs: x.atMs,
        at: x.at.toISOString(),
      })),
    );
  }

  /** GET /v1/calls/:callId/live-transcript: the lines so far, for the panel in the call. */
  async liveTranscript(ctx: TenantContext, callId: string): Promise<LiveTranscript> {
    const call = await this.loadCall(ctx.tenantId, callId);
    await this.callAccess(ctx, call);
    const r = await this.db.for(ctx.tenantId).call_records.findOne({ callId });
    if (!r) return { recordId: null, state: 'off', lines: [] };
    if (!(await this.canView(ctx, r)) && !call.participants.some((p) => p.userId === ctx.userId))
      throw notFound('Call');
    const s = r.session;
    return {
      recordId: r._id,
      state:
        s?.options.transcript && s.state === 'live'
          ? 'on'
          : s?.options.transcript && s.state === 'paused'
            ? 'paused'
            : 'off',
      lines: await this.liveLines(ctx.tenantId, r._id),
    };
  }

  /** A stopping session ends once none of its files is still arriving. */
  private async maybeFinishSession(tenantId: string, r: CallRecordDoc): Promise<CallRecordDoc> {
    const s = r.session;
    if (!s || s.state !== 'stopping') return r;
    const open = r.files.some((f) => f.sessionId === s.sessionId && f.status === 'recording');
    if (open) return r;
    return this.endSession(tenantId, r, 'done');
  }

  private async endSession(
    tenantId: string,
    r: CallRecordDoc,
    end: SessionEnd,
    detail: EndDetail = {},
  ): Promise<CallRecordDoc> {
    const t = this.db.for(tenantId);
    const s = r.session;
    if (!s) return r;
    // Stopped, but nothing could be kept: that is a failure, and the request says why.
    const files = r.files.filter((f) => f.sessionId === s.sessionId);
    const lost = files.length > 0 && files.every((f) => f.status === 'failed');
    const failure =
      detail.failure ?? s.failureReason ?? (lost ? (files.at(-1)?.error ?? null) : null);
    const why: SessionEnd = end === 'done' && failure ? 'failed' : end;
    const entry: CallRecordRequestDoc = {
      ...requestOf(s),
      status:
        why === 'done'
          ? 'stopped'
          : why === 'declined'
            ? 'rejected'
            : why === 'failed'
              ? 'failed'
              : 'cancelled',
      endedAt: new Date(),
      endReason:
        why === 'failed'
          ? 'error'
          : (detail.reason ?? s.endReason ?? (why === 'done' ? 'stopped' : null)),
      endedBy: detail.by ?? s.endedBy ?? null,
      failureReason: failure,
    };
    if (why === 'declined')
      entry.respondedAt = s.consent.find((c) => c.state === 'declined')?.at ?? entry.endedAt;
    const out =
      (await t.call_records.findOneAndUpdate(
        { _id: r._id, 'session.sessionId': s.sessionId },
        {
          $set: {
            session: null,
            ...(why === 'declined' ? { declined: true } : {}),
            updatedAt: new Date(),
          },
          $push: { requests: { $each: [entry], $slice: -RECORDING_REQUESTS_KEPT } },
        },
        { returnDocument: 'after' },
      )) ?? r;
    if (why !== 'done')
      await this.audit.record({
        tenantId,
        actorId: null,
        action: `call_record.session.${why}`,
        target: { type: 'call_record', id: r._id },
        metadata: { sessionId: s.sessionId, reason: entry.endReason, by: entry.endedBy, failure },
      });
    const said = entry.endReason === 'no_answer' ? 'lapsed' : entry.endReason;
    if (why !== 'done' || said === 'consent_withdrawn' || said === 'limit')
      void noteCallEvent(this.db, tenantId, r.callId, 'recording.ended', null, {
        why: said === 'lapsed' || said === 'consent_withdrawn' || said === 'limit' ? said : why,
      });
    if (s.options.transcript && s.state !== 'consent' && this.onSessionEnded)
      await this.onSessionEnded(tenantId, out).catch((e: unknown) =>
        this.log.warn(`live transcript of ${r._id}: ${String(e)}`),
      );
    return out;
  }

  // ---------- the recorder's uploads ----------

  private spoolDir(tenantId: string) {
    return join(filesDir(this.cfg), '.recording-spool', tenantId);
  }

  private async recorderRecord(ctx: TenantContext, recordId: string) {
    const r = await this.db.for(ctx.tenantId).call_records.findOne({ _id: recordId });
    if (!r) throw notFound('Recording');
    return r;
  }

  async createFile(ctx: TenantContext, recordId: string, body: unknown) {
    const input = parse(CreateRecordFileSchema, body ?? {});
    const t = this.db.for(ctx.tenantId);
    const r = await this.recorderRecord(ctx, recordId);
    const s = r.session;
    if (!s || s.sessionId !== input.sessionId || s.state !== 'live')
      throw new AppError('CONFLICT', 'The recording is not running');
    if (s.source !== 'app' || s.recorderId !== ctx.userId)
      throw forbidden('Only the recorder’s app uploads this recording');
    if (input.kind === 'video' && !s.options.video)
      throw new AppError('VALIDATION_FAILED', 'Video was not chosen for this recording');
    const existing = r.files.find(
      (f) => f.sessionId === s.sessionId && f.kind === input.kind && f.status === 'recording',
    );
    let part = s.part;
    if (existing) {
      const up = await t.call_record_uploads.findOne({ fileId: existing.fileId });
      const sameRun = !input.instanceId || !up?.instanceId || up.instanceId === input.instanceId;
      if (sameRun) return { fileId: existing.fileId, nextSeq: up?.nextSeq ?? 0 };
      // The recorder's page reloaded (or crashed and came back): keep what the first run sent
      // as its own file and start the next part, instead of appending a second stream to it.
      if (up)
        await this.storeUpload(
          ctx.tenantId,
          up,
          Math.max(0, up.lastChunkAt.getTime() - existing.startedAt.getTime()),
          true,
          'The recorder’s page reloaded here. The recording goes on in the next part.',
        );
      // Both files of the new run (audio and video) share one part number.
      const sibling = await t.call_record_uploads.findOne({
        recordId: r._id,
        instanceId: input.instanceId,
      });
      part =
        r.files.find((f) => f.fileId === sibling?.fileId)?.part ??
        Math.max(s.part, ...r.files.map((f) => f.part)) + 1;
    }
    const now = new Date();
    const file: CallRecordFileDoc = {
      fileId: newId(),
      sessionId: s.sessionId,
      kind: input.kind,
      part,
      source: 'app',
      status: 'recording',
      mimeType: input.mimeType.toLowerCase(),
      sizeBytes: 0,
      durationMs: null,
      offsetMs: this.offsetFor(r, existing ? now : (s.liveAt ?? now)),
      startedAt: existing ? now : (s.liveAt ?? now),
      attachmentId: null,
      error: null,
      // Audio wasn't chosen: this audio only feeds the transcript.
      hidden: input.kind === 'audio' && !s.options.audio,
      recordedBy: ctx.userId,
      mode: input.kind === 'video' ? modeOf({ ...s.options, mode: s.mode }) : 'audio',
    };
    const dir = this.spoolDir(ctx.tenantId);
    await mkdir(dir, { recursive: true });
    const spoolPath = join(dir, `${file.fileId}.part`);
    await (await open(spoolPath, 'w')).close();
    await t.call_record_uploads.insertOne({
      recordId: r._id,
      fileId: file.fileId,
      userId: ctx.userId,
      spoolPath,
      nextSeq: 0,
      bytes: 0,
      lastChunkAt: now,
      createdAt: now,
      instanceId: input.instanceId ?? null,
    });
    const upd = await t.call_records.findOneAndUpdate(
      { _id: r._id, 'session.sessionId': s.sessionId },
      {
        $push: { files: file },
        $set: {
          'session.lastSeenAt': now,
          'session.part': part,
          'session.recordingAt': s.recordingAt ?? now,
          updatedAt: now,
        },
      },
      { returnDocument: 'after' },
    );
    if (upd) this.changed(ctx.tenantId, upd);
    return { fileId: file.fileId, nextSeq: 0 };
  }

  private async nextSeq(tenantId: string, fileId: string) {
    return (await this.db.for(tenantId).call_record_uploads.findOne({ fileId }))?.nextSeq ?? 0;
  }

  /**
   * One piece of a recording. Pieces are numbered from 0; a piece already stored answers OK
   * again (the app retries after a dropped connection), a piece from the future answers 409
   * with the number the server expects, so the app resends from there.
   */
  async putChunk(
    ctx: TenantContext,
    recordId: string,
    fileId: string,
    seqRaw: string,
    req: Request,
  ): Promise<{ nextSeq: number; bytes: number }> {
    const seq = Number(seqRaw);
    if (!Number.isInteger(seq) || seq < 0)
      throw new AppError('VALIDATION_FAILED', 'Bad piece number');
    const t = this.db.for(ctx.tenantId);
    const up = await t.call_record_uploads.findOne({ fileId, recordId });
    if (!up || up.userId !== ctx.userId) {
      req.resume();
      throw notFound('Upload');
    }
    if (seq < up.nextSeq) {
      req.resume();
      return { nextSeq: up.nextSeq, bytes: up.bytes };
    }
    if (seq > up.nextSeq) {
      req.resume();
      throw new AppError('CONFLICT', 'Missing earlier pieces', { nextSeq: up.nextSeq });
    }
    const declared = Number(req.headers['content-length']);
    if (!Number.isFinite(declared) || declared <= 0 || declared > RECORD_CHUNK_MAX_BYTES) {
      req.resume();
      throw new AppError('VALIDATION_FAILED', 'Each piece must be between 1 byte and 8 MB');
    }
    const lock = `lock:callrec-chunk:${ctx.tenantId}:${fileId}`;
    if ((await this.redis.set(lock, '1', 'PX', 60_000, 'NX')) !== 'OK') {
      req.resume();
      throw new AppError('RATE_LIMITED', 'A piece is still being stored', undefined, 1000);
    }
    try {
      try {
        await this.quota.assertCanStore(ctx.tenantId, ctx.userId, up.bytes + declared);
      } catch (e) {
        req.resume();
        throw e;
      }
      // Anything after the last stored piece is a half-written retry: cut it off first.
      let written = 0;
      await truncate(up.spoolPath, up.bytes);
      const limit = new Transform({
        transform(chunk: Buffer, _e, cb) {
          written += chunk.length;
          if (written > RECORD_CHUNK_MAX_BYTES) cb(new Error('piece too large'));
          else cb(null, chunk);
        },
      });
      await pipeline(req, limit, createWriteStream(up.spoolPath, { flags: 'r+', start: up.bytes }));
      if (!written) throw new AppError('VALIDATION_FAILED', 'Empty piece');
      const now = new Date();
      const done = await t.call_record_uploads.findOneAndUpdate(
        { _id: up._id, nextSeq: seq },
        { $set: { nextSeq: seq + 1, bytes: up.bytes + written, lastChunkAt: now } },
        { returnDocument: 'after' },
      );
      await t.call_records.updateOne({ _id: recordId, 'files.fileId': fileId }, {
        $set: {
          'files.$.sizeBytes': up.bytes + written,
          'session.lastSeenAt': now,
        },
      } as never);
      return { nextSeq: done?.nextSeq ?? seq + 1, bytes: done?.bytes ?? up.bytes + written };
    } finally {
      await this.redis.del(lock).catch(() => undefined);
    }
  }

  async completeFile(ctx: TenantContext, recordId: string, fileId: string, body: unknown) {
    const input = parse(CompleteRecordFileSchema, body ?? {});
    const t = this.db.for(ctx.tenantId);
    const up = await t.call_record_uploads.findOne({ fileId, recordId });
    if (!up || up.userId !== ctx.userId) {
      const r = await t.call_records.findOne({ _id: recordId });
      const f = r?.files.find((x) => x.fileId === fileId);
      if (f && f.status !== 'recording') return this.view(ctx, r!); // already stored (retry)
      throw notFound('Upload');
    }
    if (input.chunks !== up.nextSeq)
      throw new AppError('CONFLICT', 'Some pieces are missing', { nextSeq: up.nextSeq });
    const r = await this.storeUpload(ctx.tenantId, up, input.durationMs, false);
    return this.view(ctx, r);
  }

  /** Moves a finished (or abandoned) upload from the spool into the file store. */
  private async storeUpload(
    tenantId: string,
    up: {
      _id: string;
      recordId: string;
      fileId: string;
      spoolPath: string;
      bytes: number;
      userId: string;
    },
    durationMs: number | null,
    partial: boolean,
    partialNote = 'The recorder stopped sending (closed or lost connection). Everything that arrived is saved.',
  ): Promise<CallRecordDoc> {
    const t = this.db.for(tenantId);
    const claimed = await t.call_records.findOneAndUpdate(
      { _id: up.recordId, files: { $elemMatch: { fileId: up.fileId, status: 'recording' } } },
      { $set: { 'files.$.status': 'processing', updatedAt: new Date() } } as never,
      { returnDocument: 'after' },
    );
    const record = claimed ?? (await t.call_records.findOne({ _id: up.recordId }));
    if (!claimed || !record) return record!;
    this.changed(tenantId, record);
    const file = record.files.find((f) => f.fileId === up.fileId)!;
    let attachment: AttachmentDoc | null = null;
    let error: string | null = null;
    if (up.bytes > 0) {
      try {
        // Browser WebM has no length in it: write it in, so players show the length and the
        // timeline can be dragged (webm-duration.ts).
        if (file.mimeType.includes('webm') && durationMs)
          await fixWebmDuration(up.spoolPath, durationMs).catch((e: unknown) =>
            this.log.warn(`duration of ${up.fileId}: ${String(e)}`),
          );
        const when = file.startedAt.toISOString().slice(0, 16).replace('T', ' ').replace(':', '-');
        const ext = file.mimeType.includes('mp4')
          ? file.kind === 'audio'
            ? 'm4a'
            : 'mp4'
          : file.mimeType.includes('ogg')
            ? 'ogg'
            : 'webm';
        const label = file.kind === 'audio' ? 'Call audio' : 'Call video';
        attachment = await this.attachments.ingest(
          tenantId,
          {
            conversationId: record.conversationId,
            uploaderId: up.userId,
            fileName: `${label} ${when}${file.part > 1 ? ` part ${file.part}` : ''}.${ext}`,
            mimeType: file.mimeType.split(';')[0]!,
            recording: 'call',
            durationMs,
            callId: record.callId,
          },
          createReadStream(up.spoolPath),
        );
        await t.attachments.updateOne(
          { _id: attachment._id },
          { $set: { callRecordId: record._id } },
        );
      } catch (e) {
        this.log.warn(`storing ${up.fileId} failed: ${String(e)}`);
        error =
          e instanceof AppError && e.code === 'PAYLOAD_TOO_LARGE'
            ? 'There was not enough storage left to keep this recording.'
            : 'The recording could not be stored.';
      }
    } else error = 'Nothing was recorded (no sound or picture arrived).';
    await rm(up.spoolPath, { force: true }).catch(() => undefined);
    await t.call_record_uploads.deleteMany({ _id: up._id });
    const updated =
      (await this.setFile(tenantId, record._id, up.fileId, {
        status: attachment ? (partial ? 'partial' : 'ready') : 'failed',
        attachmentId: attachment?._id ?? null,
        sizeBytes: attachment?.sizeBytes ?? up.bytes,
        durationMs,
        error: attachment ? (partial ? partialNote : null) : error,
      })) ?? record;
    await this.audit.record({
      tenantId,
      actorId: up.userId,
      action: attachment ? 'call_record.file.stored' : 'call_record.file.failed',
      target: { type: 'call_record', id: record._id },
      metadata: { fileId: up.fileId, kind: file.kind, bytes: up.bytes, partial },
    });
    if (!file.hidden)
      void noteCallEvent(
        this.db,
        tenantId,
        record.callId,
        attachment ? 'recording.saved' : 'recording.failed',
        null,
        {
          kind: file.kind,
          partial: !!attachment && partial,
          fileId: up.fileId,
          part: file.part,
          error: attachment ? null : error,
        },
      );
    const fresh = updated.files.find((f) => f.fileId === up.fileId)!;
    if (attachment && this.onFileStored)
      await this.onFileStored(tenantId, updated, fresh).catch((e) =>
        this.log.warn(`transcript queue for ${record._id}: ${String(e)}`),
      );
    const out = await this.maybeFinishSession(
      tenantId,
      (await t.call_records.findOne({ _id: record._id })) ?? updated,
    );
    this.changed(tenantId, out);
    return out;
  }

  async setFile(
    tenantId: string,
    recordId: string,
    fileId: string,
    patch: Partial<CallRecordFileDoc>,
  ): Promise<CallRecordDoc | null> {
    const $set: Record<string, unknown> = { updatedAt: new Date() };
    for (const [k, v] of Object.entries(patch)) $set[`files.$.${k}`] = v;
    return this.db
      .for(tenantId)
      .call_records.findOneAndUpdate({ _id: recordId, 'files.fileId': fileId }, { $set } as never, {
        returnDocument: 'after',
      });
  }

  /** The recorder's app reports who talked when (for speaker names in the transcript). */
  async addSpeakers(ctx: TenantContext, recordId: string, body: unknown) {
    const input = parse(SpeakerTurnsSchema, body ?? {});
    const t = this.db.for(ctx.tenantId);
    const r = await this.recorderRecord(ctx, recordId);
    const f = r.files.find((x) => x.fileId === input.fileId);
    if (!f || f.recordedBy !== ctx.userId) throw forbidden();
    const turns = input.turns
      .filter((x) => x.endMs > x.startMs)
      .map((x) => ({
        identity: x.identity,
        name: x.name.slice(0, 120) || 'Someone',
        startMs: x.startMs + f.offsetMs,
        endMs: x.endMs + f.offsetMs,
      }));
    if (!turns.length) return { ok: true };
    await t.call_records.updateOne({ _id: r._id }, {
      $push: { speakerTurns: { $each: turns, $slice: -20_000 } },
    } as never);
    // The last turns arrive after the session ended (stop sends what is left).
    await t.call_records.updateOne(
      { _id: r._id, session: { $ne: null } } as never,
      {
        $set: { 'session.lastSeenAt': new Date() },
      } as never,
    );
    return { ok: true };
  }

  // ---------- server recorder ----------

  private async claimServerRecording(call: CallDoc): Promise<string | null> {
    const r = await this.db.for(call.tenantId).call_records.findOne({
      callId: call._id,
      files: { $elemMatch: { source: 'server', status: 'recording' } },
    });
    return r?._id ?? null;
  }

  private async serverRecordingDone(
    call: CallDoc,
    a: AttachmentDoc | null,
    durationMs: number,
    cause?: string | null,
  ) {
    const t = this.db.for(call.tenantId);
    await this.noteServerRecorder(call.tenantId, a ? null : (cause ?? 'failed'));
    const r = await t.call_records.findOne({ callId: call._id });
    const f = r?.files.find((x) => x.source === 'server' && x.status === 'recording');
    if (!r || !f) return;
    if (!a) {
      const error = serverRecorderError(cause);
      void noteCallEvent(this.db, call.tenantId, call._id, 'recording.failed', null, {
        kind: f.kind,
        fileId: f.fileId,
        part: f.part,
        error,
      });
      await this.serverPartFailed(call.tenantId, r._id, f.fileId, error);
      return;
    }
    const updated = await this.setFile(call.tenantId, r._id, f.fileId, {
      status: 'ready',
      attachmentId: a._id,
      sizeBytes: a.sizeBytes,
      durationMs,
      error: null,
    });
    if (!updated) return;
    void noteCallEvent(this.db, call.tenantId, call._id, 'recording.saved', null, {
      kind: f.kind,
      fileId: f.fileId,
      part: f.part,
      error: null,
    });
    if (this.onFileStored)
      await this.onFileStored(
        call.tenantId,
        updated,
        updated.files.find((x) => x.fileId === f.fileId)!,
      );
    let out = (await t.call_records.findOne({ _id: r._id })) ?? updated;
    if (out.session?.source === 'server') {
      // Unless it was resumed meanwhile: then the next part is already on its way.
      if (out.session.state === 'live' && out.session.part === f.part)
        out = await this.endSession(call.tenantId, out, 'done');
      else out = await this.maybeFinishSession(call.tenantId, out);
    }
    this.changed(call.tenantId, out);
  }

  // ---------- sweeper ----------

  /**
   * Lapsed consent requests, recorders that went silent (their pieces are saved as a partial
   * recording), over-long recordings, and transcript retention. Light: indexed queries only.
   */
  async sweep(now = new Date()): Promise<void> {
    const raw = this.db.unscopedCallRecords;
    const sessions = await raw
      .find({ session: { $type: 'object' } } as never, { limit: 200, hint: 'sessions' })
      .toArray();
    for (const r of sessions) {
      try {
        const s = r.session!;
        const rules = await this.rules(r.tenantId);
        const lapsed = await this.lapse(r.tenantId, r, now);
        if (lapsed) {
          this.changed(r.tenantId, lapsed);
          continue;
        }
        if (
          (s.state === 'live' || s.state === 'paused') &&
          s.liveAt &&
          now.getTime() - s.liveAt.getTime() > rules.maxMinutes * 60_000
        ) {
          this.changed(r.tenantId, await this.requestStop(r.tenantId, r, { reason: 'limit' }));
          continue;
        }
        if (
          s.source === 'app' &&
          s.state !== 'consent' &&
          s.state !== 'paused' &&
          now.getTime() - s.lastSeenAt.getTime() > RECORDER_SILENT_MS
        ) {
          // The recorder's app is gone: keep what arrived.
          const ups = await this.db
            .for(r.tenantId)
            .call_record_uploads.find({ recordId: r._id })
            .toArray();
          for (const up of ups) {
            const f = r.files.find((x) => x.fileId === up.fileId);
            const est =
              f && s.liveAt ? Math.max(0, up.lastChunkAt.getTime() - s.liveAt.getTime()) : null;
            await this.storeUpload(r.tenantId, up, est, true);
          }
          const fresh = await this.db.for(r.tenantId).call_records.findOne({ _id: r._id });
          if (fresh?.session) {
            for (const f of fresh.files.filter(
              (x) => x.sessionId === s.sessionId && x.status === 'recording',
            ))
              await this.setFile(r.tenantId, r._id, f.fileId, {
                status: 'failed',
                error: 'Nothing arrived from the recorder.',
              });
            const saved = fresh.files.some(
              (x) =>
                x.sessionId === s.sessionId && (x.status === 'partial' || x.status === 'ready'),
            );
            this.changed(
              r.tenantId,
              await this.endSession(
                r.tenantId,
                fresh,
                saved ? 'done' : 'failed',
                saved
                  ? {}
                  : { reason: 'error', failure: 'Nothing arrived from the browser that recorded.' },
              ),
            );
          }
        }
      } catch (e) {
        this.log.warn(`sweep of record ${r._id}: ${String(e)}`);
      }
    }
  }

  // ---------- reading ----------

  private titleFor(ctx: TenantContext, r: CallRecordDoc, names?: Map<string, string>) {
    if (r.title) return r.title;
    const others = r.participants.filter((p) => p.userId !== ctx.userId).map((p) => p.name);
    if (others.length)
      return others.slice(0, 3).join(', ') + (others.length > 3 ? ` +${others.length - 3}` : '');
    return names?.get(r.conversationId) ?? 'Call';
  }

  private overallStatus(
    r: CallRecordDoc,
    tr: CallTranscriptDoc | null,
    notes: number,
  ): CallRecordStatus {
    if (r.session?.state === 'consent') return 'consent';
    if (r.session) return 'recording';
    const files = r.files.filter((f) => f.status !== 'deleted');
    if (files.some((f) => f.status === 'processing' || f.status === 'recording'))
      return 'processing';
    if (tr && (tr.status === 'queued' || tr.status === 'processing' || tr.status === 'waiting'))
      return files.length ? 'processing' : 'processing';
    if (files.some((f) => f.status === 'partial')) return 'partial';
    if (files.some((f) => f.status === 'ready') || tr?.status === 'ready') return 'ready';
    if (files.length && files.every((f) => f.status === 'failed')) return 'failed';
    if (r.declined && !files.length) return 'declined';
    return notes ? 'notes' : files.length ? 'failed' : r.declined ? 'declined' : 'notes';
  }

  async view(
    ctx: TenantContext,
    r: CallRecordDoc,
    rules?: CallRecordingRules,
    pre?: {
      transcript?: CallTranscriptDoc | null;
      notes?: { count: number; next: Date | null };
      deleted?: Set<string>;
      match?: string | null;
      matchAtMs?: number | null;
    },
  ): Promise<CallRecord> {
    const t = this.db.for(ctx.tenantId);
    const rr = rules ?? (await this.rules(ctx.tenantId));
    const tr =
      pre?.transcript !== undefined
        ? pre.transcript
        : await t.call_transcripts.findOne({ recordId: r._id }, { projection: LIGHT_TRANSCRIPT });
    const notes = pre?.notes ??
      (await this.noteSummary(ctx, [r._id])).get(r._id) ?? { count: 0, next: null };
    const deleted =
      pre?.deleted ??
      (await this.deletedAttachments(
        ctx.tenantId,
        r.files.map((f) => f.attachmentId),
      ));
    const files = r.files.map((f) =>
      f.attachmentId && deleted.has(f.attachmentId) ? { ...f, status: 'deleted' as const } : f,
    );
    const fileRetention = (await this.recordings.settings(ctx.tenantId)).retentionDays;
    const firstReady = files.find((f) => f.status === 'ready' || f.status === 'partial');
    const lastEnd = r.callEndedAt ?? (r.session ? new Date() : r.updatedAt);
    const sessionUsers = r.session
      ? await t.users.findOne({ _id: r.session.startedBy }, { projection: { displayName: 1 } })
      : null;
    const pausedBy = r.session?.pausedBy
      ? await t.users.findOne({ _id: r.session.pausedBy }, { projection: { displayName: 1 } })
      : null;
    const kept = [...(r.requests ?? []), ...(r.session ? [requestOf(r.session)] : [])];
    const enderIds = [...new Set(kept.map((q) => q.endedBy).filter((x): x is string => !!x))];
    const enders = enderIds.length
      ? await t.users.find({ _id: { $in: enderIds } }, { projection: { displayName: 1 } }).toArray()
      : [];
    const requests: RecordingRequest[] = kept.map((q) => ({
      ...q,
      callId: r.callId,
      recipients: q.recipients.map((c) => ({ ...c, at: c.at?.toISOString() ?? null })),
      requestedAt: q.requestedAt.toISOString(),
      respondedAt: q.respondedAt?.toISOString() ?? null,
      startedAt: q.startedAt?.toISOString() ?? null,
      endedAt: q.endedAt?.toISOString() ?? null,
      endedByName: q.endedBy
        ? (enders.find((u) => u._id === q.endedBy)?.displayName ?? 'Someone')
        : null,
    }));
    return {
      recordId: r._id,
      callId: r.callId,
      conversationId: r.conversationId,
      title: this.titleFor(ctx, r),
      media: r.media,
      engine: r.engine,
      callStartedAt: r.callStartedAt.toISOString(),
      callEndedAt: r.callEndedAt?.toISOString() ?? null,
      durationMs: Math.max(0, lastEnd.getTime() - r.callStartedAt.getTime()),
      participants: r.participants.map((p) => ({
        userId: p.userId,
        name: p.name,
        guest: !p.userId,
      })),
      status: this.overallStatus({ ...r, files }, tr, notes.count),
      session: r.session
        ? {
            sessionId: r.session.sessionId,
            state: r.session.state,
            source: r.session.source,
            startedBy: r.session.startedBy,
            startedByName: sessionUsers?.displayName ?? 'Someone',
            recorderId: r.session.recorderId,
            options: r.session.options,
            mode: modeOf({ ...r.session.options, mode: r.session.mode }),
            requestedAt: r.session.requestedAt.toISOString(),
            liveAt: r.session.liveAt?.toISOString() ?? null,
            consentUntil: r.session.consentUntil?.toISOString() ?? null,
            consent: r.session.consent.map((c) => ({
              userId: c.userId,
              guestId: c.guestId,
              name: c.name,
              state: c.state,
              at: c.at?.toISOString() ?? null,
            })),
            part: r.session.part,
            pausedAt: r.session.pausedAt?.toISOString() ?? null,
            pausedByName: r.session.pausedBy ? (pausedBy?.displayName ?? 'Someone') : null,
            pausedMs: r.session.pausedMs ?? 0,
            reason: r.session.reason ?? null,
            recordingAt: r.session.recordingAt?.toISOString() ?? null,
            waitingForConsent: !!r.session.waitingForConsent,
            tookOver: !!r.session.tookOver,
          }
        : null,
      requests,
      files: files
        .filter((f) => !(f.hidden && f.status === 'deleted'))
        // The server recorder never started and the asker's browser recorded this part instead:
        // an empty "failed" row next to the good files would only confuse.
        .filter((f) => !replaced(f, r.files))
        .map((f) => ({
          fileId: f.fileId,
          kind: f.kind,
          part: f.part,
          source: f.source,
          status: f.status,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          durationMs: f.durationMs,
          offsetMs: f.offsetMs,
          startedAt: f.startedAt.toISOString(),
          attachmentId: f.status === 'deleted' ? null : f.attachmentId,
          error: f.error,
          hidden: f.hidden,
          mode: f.kind === 'video' ? (f.mode ?? 'full') : 'audio',
        })),
      transcript: {
        status: !tr ? (r.wantsTranscript ? 'waiting' : 'off') : tr.status,
        language: tr?.language ?? null,
        segmentCount: tr?.segmentCount ?? 0,
        preview: tr ? await this.text.preview(ctx.tenantId, tr) : null,
        error: tr?.error ?? null,
      },
      notesCount: notes.count,
      nextFollowUpAt: notes.next?.toISOString() ?? null,
      recordedBy: r.recordedBy,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      expiresAt:
        fileRetention && firstReady
          ? new Date(firstReady.startedAt.getTime() + fileRetention * 86_400_000).toISOString()
          : null,
      canDelete: await this.canDelete(ctx, r),
      canEditTranscript: this.canEditTranscript(ctx, r) && rr.transcription !== undefined,
      match: pre?.match ?? null,
      matchAtMs: pre?.matchAtMs ?? null,
      canDownload: await this.canDownload(ctx, r, rr),
      canShare: await this.canShare(ctx, r, rr),
      sharedWith: (r.shares ?? []).map((x) => ({
        userId: x.userId,
        by: x.by,
        at: x.at.toISOString(),
      })),
    };
  }

  private async deletedAttachments(tenantId: string, ids: (string | null)[]) {
    const want = ids.filter((x): x is string => !!x);
    if (!want.length) return new Set<string>();
    const gone = await this.db
      .for(tenantId)
      .attachments.find(
        { _id: { $in: want }, deletedAt: { $ne: null } },
        { projection: { _id: 1 } },
      )
      .toArray();
    return new Set(gone.map((a) => a._id));
  }

  /** Notes I can see per record: mine, and shared ones. */
  /**
   * The call log's view of each call's record (docs/call-records.md → Call history): what was
   * kept, for the calls you were in. Calls without a record you can open are left out.
   */
  async summariesForCalls(
    ctx: TenantContext,
    callIds: string[],
  ): Promise<Map<string, CallLogRecord>> {
    const out = new Map<string, CallLogRecord>();
    if (!callIds.length) return out;
    const t = this.db.for(ctx.tenantId);
    const recs = await t.call_records
      .find({ callId: { $in: callIds }, deletedAt: null, viewerIds: ctx.userId })
      .toArray();
    if (!recs.length) return out;
    const ids = recs.map((r) => r._id);
    const [trs, notes, deleted] = await Promise.all([
      t.call_transcripts
        .find({ recordId: { $in: ids } }, { projection: { ...LIGHT_TRANSCRIPT, text: 0 } })
        .toArray(),
      this.noteSummary(ctx, ids),
      this.deletedAttachments(
        ctx.tenantId,
        recs.flatMap((r) => r.files.map((f) => f.attachmentId)),
      ),
    ]);
    const trOf = new Map(trs.map((x) => [x.recordId, x as CallTranscriptDoc]));
    for (const r of recs) {
      const files = r.files.map((f) =>
        f.attachmentId && deleted.has(f.attachmentId) ? { ...f, status: 'deleted' as const } : f,
      );
      const kept = files.filter(
        (f) => !f.hidden && f.status !== 'deleted' && f.status !== 'failed',
      );
      const tr = trOf.get(r._id) ?? null;
      const n = notes.get(r._id)?.count ?? 0;
      out.set(r.callId, {
        recordId: r._id,
        status: this.overallStatus({ ...r, files }, tr, n),
        audio: kept.some((f) => f.kind === 'audio'),
        video: kept.some((f) => f.kind === 'video'),
        transcript: !tr ? (r.wantsTranscript ? 'waiting' : 'off') : tr.status,
        segmentCount: tr?.segmentCount ?? 0,
        notesCount: n,
        recordedBy: r.recordedBy,
      });
    }
    return out;
  }

  async noteSummary(ctx: TenantContext, recordIds: string[]) {
    const out = new Map<string, { count: number; next: Date | null }>();
    if (!recordIds.length) return out;
    const rows = await this.db
      .for(ctx.tenantId)
      .call_notes.find(
        {
          recordId: { $in: recordIds },
          deletedAt: null,
          $or: [{ authorId: ctx.userId }, { shared: true }],
        },
        { projection: { recordId: 1, followUpAt: 1, done: 1 } },
      )
      .toArray();
    for (const n of rows) {
      const cur = out.get(n.recordId) ?? { count: 0, next: null };
      cur.count++;
      if (n.followUpAt && !n.done && (!cur.next || n.followUpAt < cur.next))
        cur.next = n.followUpAt;
      out.set(n.recordId, cur);
    }
    return out;
  }

  async get(ctx: TenantContext, recordId: string): Promise<CallRecord> {
    const r = await this.loadRecord(ctx, recordId);
    // Opening a record is recorded once an hour per person (access trail).
    const key = `callrec:seen:${ctx.tenantId}:${r._id}:${ctx.userId}`;
    if ((await this.redis.set(key, '1', 'EX', 3600, 'NX')) === 'OK')
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'call_record.open',
        target: { type: 'call_record', id: r._id },
      });
    return this.view(ctx, r);
  }

  async list(ctx: TenantContext, query: unknown): Promise<CallRecordList> {
    const q = parse(ListCallRecordsQuerySchema, query ?? {});
    const t = this.db.for(ctx.tenantId);
    const rules = await this.rules(ctx.tenantId);
    const access: Record<string, unknown>[] = [
      { viewerIds: ctx.userId },
      { 'shares.userId': ctx.userId },
    ];
    if (rules.visibility === 'conversation') {
      const mine = await t.conversation_members
        .find({ userId: ctx.userId }, { projection: { conversationId: 1 } })
        .toArray();
      if (mine.length) access.push({ conversationId: { $in: mine.map((m) => m.conversationId) } });
    }
    const filter: Record<string, unknown> = { deletedAt: null, $or: access };
    if (q.media) filter.media = q.media;
    if (q.participant) filter['participants.userId'] = q.participant;
    if (q.has === 'recording')
      filter.files = {
        $elemMatch: {
          hidden: false,
          status: { $in: ['ready', 'partial', 'recording', 'processing'] },
        },
      };
    if (q.from || q.to || q.before)
      filter.createdAt = {
        ...(q.from ? { $gte: new Date(q.from) } : {}),
        ...(q.to ? { $lt: new Date(q.to) } : {}),
        ...(q.before ? { $lt: new Date(q.before) } : {}),
      };
    if (q.tab === 'audio')
      filter.files = {
        $elemMatch: {
          kind: 'audio',
          hidden: false,
          status: { $in: ['ready', 'partial', 'recording', 'processing'] },
        },
      };
    if (q.tab === 'video')
      filter.files = {
        $elemMatch: {
          kind: 'video',
          status: { $in: ['ready', 'partial', 'recording', 'processing'] },
        },
      };
    const matches = new Map<string, string>();
    const matchAt = new Map<string, number>();
    let ids: string[] | null = null;
    const narrow = (set: string[]) => {
      ids = ids ? ids.filter((x) => set.includes(x)) : set;
    };
    if (q.tab === 'transcripts' || q.has === 'transcript') {
      const rows = await t.call_transcripts
        .find(
          { status: { $in: ['ready', 'processing', 'queued'] } },
          { projection: { recordId: 1 }, limit: 5000 },
        )
        .toArray();
      narrow(rows.map((x) => x.recordId));
    }
    if (q.tab === 'notes' || q.has === 'notes') {
      const rows = await t.call_notes
        .find(
          { deletedAt: null, $or: [{ authorId: ctx.userId }, { shared: true }] },
          { projection: { recordId: 1 }, limit: 5000 },
        )
        .toArray();
      narrow([...new Set(rows.map((x) => x.recordId))]);
    }
    if (q.q) {
      const re = new RegExp(escapeRe(q.q), 'i');
      const hits = new Set<string>();
      const byMeta = await t.call_records
        .find(
          {
            ...filter,
            $and: [
              {
                $or: [
                  { title: re },
                  { 'participants.name': re },
                  // A call or record ID pasted in finds that call.
                  ...(/^[a-f0-9]{24}$/i.test(q.q.trim())
                    ? [{ callId: q.q.trim() }, { _id: q.q.trim() }]
                    : []),
                ],
              },
            ],
          } as never,
          {
            projection: { _id: 1 },
            limit: 500,
          },
        )
        .toArray();
      byMeta.forEach((x) => hits.add(x._id));
      // Transcripts and notes are encrypted: find candidates by their blind index, then check
      // the opened text (older plain ones match the text itself).
      const tokens = await this.text.queryTokens(ctx.tenantId, q.q);
      const byText = await t.call_transcripts
        .find(
          { $or: [...(tokens.length ? [{ words: { $all: tokens } }] : []), { text: re }] },
          { projection: { recordId: 1, text: 1, sealed: 1, segments: 1 }, limit: 200 },
        )
        .toArray();
      for (const x of byText) {
        const segs = await this.text.segments(ctx.tenantId, x);
        const plain = segs.map((s) => s.text).join(' ');
        if (!textMatches(plain, q.q) && !re.test(plain)) continue;
        hits.add(x.recordId);
        // The first line that says it, so the player can jump there.
        const word = q.q;
        const seg = segs.find((s) => re.test(s.text) || textMatches(s.text, word));
        const text = seg?.text ?? plain;
        matches.set(x.recordId, snippet(text, Math.max(0, text.search(re)), q.q.length));
        if (seg) matchAt.set(x.recordId, seg.startMs);
      }
      const byNotes = await t.call_notes
        .find(
          {
            deletedAt: null,
            $and: [
              { $or: [{ authorId: ctx.userId }, { shared: true }] },
              { $or: [...(tokens.length ? [{ words: { $all: tokens } }] : []), { text: re }] },
            ],
          },
          { projection: { recordId: 1, text: 1, sealed: 1 }, limit: 300 },
        )
        .toArray();
      for (const x of byNotes) {
        const plain = await this.text.read(ctx.tenantId, x, `note|${x._id}`);
        if (!textMatches(plain, q.q) && !re.test(plain)) continue;
        hits.add(x.recordId);
        if (!matches.has(x.recordId))
          matches.set(
            x.recordId,
            `Note: ${snippet(plain, Math.max(0, plain.search(re)), q.q.length)}`,
          );
      }
      narrow([...hits]);
    }
    if (ids) filter._id = { $in: ids };
    const docs = await t.call_records
      .find(filter as never, { sort: { createdAt: -1 }, limit: q.limit + 20 })
      .toArray();
    const recIds = docs.map((d) => d._id);
    const [transcripts, notes, deleted] = await Promise.all([
      t.call_transcripts
        .find({ recordId: { $in: recIds } }, { projection: LIGHT_TRANSCRIPT })
        .toArray(),
      this.noteSummary(ctx, recIds),
      this.deletedAttachments(
        ctx.tenantId,
        docs.flatMap((d) => d.files.map((f) => f.attachmentId)),
      ),
    ]);
    const trBy = new Map(transcripts.map((x) => [x.recordId, x]));
    const items: CallRecord[] = [];
    for (const d of docs) {
      // A call with nothing for me (someone else's private notes only) stays out of my list.
      const n = notes.get(d._id);
      const hasFiles = d.files.some((f) => !f.hidden);
      const tr = trBy.get(d._id) ?? null;
      if (!hasFiles && !n?.count && !d.session && !tr && !d.declined) continue;
      items.push(
        await this.view(ctx, d, rules, {
          transcript: tr,
          notes: n ?? { count: 0, next: null },
          deleted,
          match: matches.get(d._id) ?? null,
          matchAtMs: matchAt.get(d._id) ?? null,
        }),
      );
      if (items.length >= q.limit) break;
    }
    return {
      items,
      nextBefore: docs.length >= q.limit && items.length ? items.at(-1)!.createdAt : null,
      transcriptionConfigured: !!(await this.transcripts.settings(ctx.tenantId)),
    };
  }

  /** A playable / downloadable link to one file of a record. */
  /** Shares the record with people in the workspace who weren't in the call. */
  async share(ctx: TenantContext, recordId: string, body: unknown): Promise<CallRecord> {
    const { userIds } = parse(ShareCallRecordSchema, body ?? {});
    const r = await this.loadRecord(ctx, recordId);
    if (!(await this.canShare(ctx, r)))
      throw forbidden('Your workspace doesn’t allow you to share this recording');
    const t = this.db.for(ctx.tenantId);
    const have = new Set([...r.viewerIds, ...(r.shares ?? []).map((x) => x.userId)]);
    const wanted = [...new Set(userIds)].filter((id) => !have.has(id));
    const people = wanted.length
      ? await t.users
          .find({ _id: { $in: wanted }, status: 'active' } as never, { projection: { _id: 1 } })
          .toArray()
      : [];
    if (people.length !== wanted.length)
      throw new AppError('VALIDATION_FAILED', 'Some of these people aren’t in your workspace');
    if (!people.length) return this.view(ctx, r);
    const now = new Date();
    const updated =
      (await t.call_records.findOneAndUpdate(
        { _id: r._id },
        {
          $push: {
            shares: { $each: people.map((p) => ({ userId: p._id, by: ctx.userId, at: now })) },
          },
          $set: { updatedAt: now },
        },
        { returnDocument: 'after' },
      )) ?? r;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.share',
      target: { type: 'call_record', id: r._id },
      metadata: { userIds: people.map((p) => p._id) },
    });
    void noteCallEvent(this.db, ctx.tenantId, r.callId, 'recording.shared', ctx.userId, {
      count: people.length,
    });
    const title = this.titleFor(ctx, r);
    await this.workCards.give(ctx, {
      userIds: people.map((p) => p._id),
      kind: 'work_shared',
      headline: 'shared a call recording with you',
      preview: title,
      card: {
        kind: 'recording',
        id: r._id,
        title,
        status: 'shared',
        summary: 'Call recording',
        action: 'shared a call recording',
      },
      text: `Call recording: ${title}`,
      refs: { callRecordId: r._id },
    });
    this.changed(ctx.tenantId, updated);
    return this.view(ctx, updated);
  }

  /** Takes a share back (whoever may share, or the person themselves). */
  async unshare(ctx: TenantContext, recordId: string, userId: string): Promise<CallRecord> {
    const r = await this.loadRecord(ctx, recordId);
    if (userId !== ctx.userId && !(await this.canShare(ctx, r)))
      throw forbidden('Your workspace doesn’t allow you to change who this is shared with');
    const t = this.db.for(ctx.tenantId);
    const updated =
      (await t.call_records.findOneAndUpdate(
        { _id: r._id },
        { $pull: { shares: { userId } }, $set: { updatedAt: new Date() } } as never,
        { returnDocument: 'after' },
      )) ?? r;
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.unshare',
      target: { type: 'call_record', id: r._id },
      metadata: { userId },
    });
    this.changed(ctx.tenantId, r);
    return this.view(ctx, updated);
  }

  async fileUrl(ctx: TenantContext, recordId: string, fileId: string, download: boolean) {
    const r = await this.loadRecord(ctx, recordId);
    const f = r.files.find((x) => x.fileId === fileId);
    if (!f?.attachmentId) throw notFound('Recording file');
    const a = await this.db.for(ctx.tenantId).attachments.findOne({ _id: f.attachmentId });
    if (!a || a.deletedAt) throw new AppError('NOT_FOUND', 'This file was deleted');
    let url = this.attachments.signedUrlFor(ctx.tenantId, a._id, FILE_URL_TTL_S);
    if (download) {
      if (!(await this.canDownload(ctx, r)))
        throw forbidden('Your workspace doesn’t allow you to download this recording');
      url += '&download=1';
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'call_record.download',
        target: { type: 'call_record', id: r._id },
        metadata: { fileId, kind: f.kind },
      });
    }
    return {
      url,
      expiresAt: new Date(Date.now() + FILE_URL_TTL_S * 1000).toISOString(),
      fileName: a.fileName,
      mimeType: a.mimeType,
    };
  }

  // ---------- delete ----------

  /** Deletes the recording files and the transcript (notes stay with their authors). */
  async remove(ctx: TenantContext, recordId: string, fileId?: string) {
    const r = await this.loadRecord(ctx, recordId);
    if (!(await this.canDelete(ctx, r)))
      throw forbidden('Only the person who recorded this, a chat owner or an admin can delete it');
    if (r.session) throw new AppError('CONFLICT', 'Stop the recording first');
    if (await this.holds.isHeld(ctx.tenantId, r.conversationId, r.callStartedAt))
      throw new AppError(
        'FORBIDDEN',
        'This conversation is under a legal hold, so its recordings can’t be deleted now.',
      );
    const t = this.db.for(ctx.tenantId);
    const targets = r.files.filter((f) => (!fileId || f.fileId === fileId) && f.attachmentId);
    for (const f of targets) {
      const a = await t.attachments.findOne({ _id: f.attachmentId! });
      if (a && !a.deletedAt) await this.attachments.erase(ctx.tenantId, a, ctx.userId);
      await this.setFile(ctx.tenantId, r._id, f.fileId, { status: 'deleted' });
    }
    if (!fileId) {
      await t.call_transcripts.deleteMany({ recordId: r._id });
      await t.call_live_lines.deleteMany({ recordId: r._id });
      await t.call_records.updateOne(
        { _id: r._id },
        { $set: { speakerTurns: [], wantsTranscript: false, updatedAt: new Date() } },
      );
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: fileId ? 'call_record.file.delete' : 'call_record.delete',
      target: { type: 'call_record', id: r._id },
      metadata: { files: targets.map((f) => f.kind), callId: r.callId },
    });
    const fresh = (await t.call_records.findOne({ _id: r._id })) ?? r;
    this.changed(ctx.tenantId, fresh);
    return { deleted: true };
  }

  /** Access trail of a record (who opened, downloaded, deleted, edited): managers and the recorder. */
  async activity(ctx: TenantContext, recordId: string) {
    const r = await this.loadRecord(ctx, recordId);
    if (!this.canManage(ctx) && r.recordedBy !== ctx.userId) throw forbidden();
    const t = this.db.for(ctx.tenantId);
    const rows = await t.audit_logs
      .find({ 'target.type': 'call_record', 'target.id': r._id } as never, {
        sort: { at: -1 },
        limit: 200,
      })
      .toArray();
    const users = await t.users
      .find(
        { _id: { $in: [...new Set(rows.map((x) => x.actorId).filter((x): x is string => !!x))] } },
        { projection: { displayName: 1 } },
      )
      .toArray();
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    return {
      items: rows.map((x) => ({
        action: x.action,
        actorId: x.actorId,
        actorName: x.actorId ? (name.get(x.actorId) ?? 'Someone') : 'SampConnect',
        at: x.at.toISOString(),
      })),
    };
  }

  // ---------- downloads (transcript, notes, everything) ----------

  async exportLink(
    ctx: TenantContext,
    recordId: string,
    body: unknown,
  ): Promise<CallRecordExportLink> {
    const { what, tz } = parse(CallRecordExportRequestSchema, body ?? {});
    const r = await this.loadRecord(ctx, recordId);
    if (!(await this.canDownload(ctx, r)))
      throw forbidden('Your workspace doesn’t allow you to download this recording');
    const exp = Math.floor(Date.now() / 1000) + EXPORT_TTL_S;
    const sig = this.attachments.signPayload(
      this.exportPayload(ctx.tenantId, r._id, what, ctx.userId, exp),
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.export',
      target: { type: 'call_record', id: r._id },
      metadata: { what },
    });
    const qs = new URLSearchParams({ what, u: ctx.userId, exp: String(exp), sig });
    if (tz) qs.set('tz', safeTimeZone(tz));
    return {
      url: `${this.cfg.PUBLIC_API_URL ?? ''}/v1/call-records/download/${ctx.tenantId}/${r._id}?${qs}`,
      fileName: this.exportName(this.titleFor(ctx, r), r, what),
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  private exportPayload(
    tenantId: string,
    recordId: string,
    what: string,
    userId: string,
    exp: number,
  ) {
    return `callrec.${tenantId}.${recordId}.${what}.${userId}.${exp}`;
  }

  private exportName(title: string, r: CallRecordDoc, what: CallRecordExport) {
    const day = r.callStartedAt.toISOString().slice(0, 16).replace('T', ' ').replace(':', '-');
    const base = safeName(`${title} ${day}`);
    if (what === 'everything.zip') return `${base}.zip`;
    const [kind, ext] = what.split('.') as [string, string];
    return `${base} ${kind === 'summary' ? 'call summary' : kind}.${ext}`;
  }

  async openExport(
    tenantId: string,
    recordId: string,
    q: Record<string, string | undefined>,
  ): Promise<{ fileName: string; contentType: string; body: Buffer | Readable }> {
    const exp = Number(q.exp);
    const what = q.what as CallRecordExport;
    const userId = String(q.u ?? '');
    if (!Number.isInteger(exp) || exp < Date.now() / 1000)
      throw new AppError('FORBIDDEN', 'Link expired');
    if (!CallRecordExportRequestSchema.safeParse({ what }).success) throw notFound('Download');
    if (
      !this.attachments.verifyPayload(
        this.exportPayload(tenantId, recordId, what, userId, exp),
        String(q.sig ?? ''),
      )
    )
      throw new AppError('FORBIDDEN', 'Invalid link');
    const t = this.db.for(tenantId);
    const r = await t.call_records.findOne({ _id: recordId });
    if (!r || r.deletedAt) throw notFound('Recording');
    const ctx = { tenantId, userId } as TenantContext;
    const tz = safeTimeZone(q.tz);
    const title = this.titleFor(ctx, r);
    const tr = await t.call_transcripts.findOne({ recordId });
    let segments = (
      tr && (tr.status === 'ready' || tr.fromLive) ? await this.text.segments(tenantId, tr) : []
    ) as CallTranscriptSegment[];
    const fromLive = !!tr?.fromLive || (!segments.length && !!r.session);
    if (!segments.length) {
      // No transcript from a recording (yet): use the live transcript lines.
      const live = await this.liveLines(tenantId, r._id);
      segments = live.map((l, i) => ({
        i,
        startMs: l.atMs,
        endMs: l.atMs,
        part: 1,
        speakerId: l.speakerId,
        speakerName: l.speakerName,
        text: l.text,
        edited: false,
      }));
    }
    const heading = `${title}\n${r.media === 'video' ? 'Video call' : 'Voice call'} · ${r.callStartedAt.toISOString().replace('T', ' ').slice(0, 16)} UTC\nParticipants: ${r.participants.map((p) => p.name).join(', ')}`;
    const noteDocs = await t.call_notes
      .find(
        { recordId, deletedAt: null, $or: [{ authorId: userId }, { shared: true }] },
        { sort: { createdAt: 1 } },
      )
      .toArray();
    const notes = await this.openNotes(tenantId, noteDocs);
    const doc = await this.docInput(tenantId, r, title, tz, userId, notes, segments, fromLive);
    const fileName = this.exportName(title, r, what);
    const rendered = async (
      model: () => import('../documents/model.js').DocModel,
      fmt: 'docx' | 'pdf',
    ) => ({
      fileName,
      contentType:
        fmt === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      body:
        fmt === 'pdf' ? await renderPdf(model(), 'modern') : await renderDocx(model(), 'modern'),
    });
    const text = (body: string) => ({
      fileName,
      contentType: 'text/plain; charset=utf-8',
      body: Buffer.from(body),
    });
    switch (what) {
      case 'notes.md':
        return {
          fileName,
          contentType: 'text/markdown; charset=utf-8',
          body: Buffer.from(await this.notesMarkdown(tenantId, title, noteDocs, notes)),
        };
      case 'notes.txt':
        return text(callNotesText(doc));
      case 'notes.docx':
      case 'notes.pdf':
        return rendered(() => callNotesModel(doc), what === 'notes.pdf' ? 'pdf' : 'docx');
      case 'summary.txt':
        return text(callSummaryText(doc));
      case 'summary.docx':
      case 'summary.pdf':
        return rendered(() => callSummaryModel(doc), what === 'summary.pdf' ? 'pdf' : 'docx');
      case 'transcript.docx':
      case 'transcript.pdf':
        return rendered(() => callTranscriptModel(doc), what === 'transcript.pdf' ? 'pdf' : 'docx');
      case 'transcript.json':
        return {
          fileName,
          contentType: 'application/json',
          body: Buffer.from(
            JSON.stringify({ title, language: tr?.language ?? null, fromLive, segments }, null, 2),
          ),
        };
      case 'transcript.txt':
      case 'transcript.srt':
      case 'transcript.vtt': {
        const fmt = what.split('.')[1] as 'txt' | 'srt' | 'vtt';
        return {
          fileName,
          contentType: fmt === 'vtt' ? 'text/vtt; charset=utf-8' : 'text/plain; charset=utf-8',
          body: Buffer.from(transcriptAs(segments, fmt, fmt === 'txt' ? heading : undefined)),
        };
      }
      default:
        break;
    }
    const notesMd = await this.notesMarkdown(tenantId, title, noteDocs, notes);
    const summaryPdf = await renderPdf(callSummaryModel(doc), 'modern');
    const out = new PassThrough();
    const zip = new ZipWriter(out);
    void (async () => {
      for (const f of r.files) {
        if (!f.attachmentId || f.hidden) continue;
        const a = await t.attachments.findOne({ _id: f.attachmentId, deletedAt: null });
        if (!a?.storageKey) continue;
        await zip.add(safeName(a.fileName), this.attachments.openStored(a), a.createdAt);
      }
      await zip.add('call summary.pdf', summaryPdf);
      if (segments.length) {
        await zip.add('transcript.txt', Buffer.from(transcriptAs(segments, 'txt', heading)));
        await zip.add('transcript.srt', Buffer.from(transcriptAs(segments, 'srt')));
        await zip.add('transcript.vtt', Buffer.from(transcriptAs(segments, 'vtt')));
      }
      if (noteDocs.length) await zip.add('notes.md', Buffer.from(notesMd));
      await zip.add('about.txt', Buffer.from(`${heading}\n`));
      await zip.finish();
    })().catch((e) => {
      this.log.warn(`export of ${recordId} failed: ${String(e)}`);
      out.destroy(e as Error);
    });
    return { fileName, contentType: 'application/zip', body: out };
  }

  /** Notes for documents: opened, as the contract's CallNote shape (enough for the summary). */
  private async openNotes(tenantId: string, docs: CallNoteDoc[]): Promise<CallNote[]> {
    const users = await this.db
      .for(tenantId)
      .users.find(
        { _id: { $in: [...new Set(docs.flatMap((n) => [n.authorId, n.editedBy ?? n.authorId]))] } },
        { projection: { displayName: 1 } },
      )
      .toArray();
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    return Promise.all(
      docs.map(async (n) => ({
        noteId: n._id,
        recordId: n.recordId,
        callId: n.callId,
        conversationId: n.conversationId,
        callTitle: '',
        authorId: n.authorId,
        authorName: name.get(n.authorId) ?? 'Someone',
        kind: n.kind,
        text: await this.text.read(tenantId, n, `note|${n._id}`),
        atMs: n.atMs,
        followUpAt: n.followUpAt?.toISOString() ?? null,
        remindAt: n.remindAt?.toISOString() ?? null,
        remindedAt: n.remindedAt?.toISOString() ?? null,
        contact: n.contact,
        shared: n.shared,
        done: n.done,
        duringCall: n.duringCall,
        callAtMs: n.callAtMs ?? null,
        editedBy: n.editedBy ?? null,
        editedByName: n.editedBy ? (name.get(n.editedBy) ?? 'Someone') : null,
        editedAt: n.editedAt?.toISOString() ?? null,
        revision: n.revision ?? 0,
        versions: n.history?.length ?? 0,
        createdAt: n.createdAt.toISOString(),
        updatedAt: n.updatedAt.toISOString(),
        canEdit: false,
        canDelete: false,
      })),
    );
  }

  private async docInput(
    tenantId: string,
    r: CallRecordDoc,
    title: string,
    tz: string,
    userId: string,
    notes: CallNote[],
    segments: CallTranscriptSegment[],
    fromLive: boolean,
  ): Promise<CallDocInput> {
    const tenant = await this.db.tenants.findOne({ _id: tenantId });
    const b = BrandingService.resolve(tenant);
    const me = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { displayName: 1 } });
    const end = r.callEndedAt ?? r.updatedAt;
    return {
      brand: {
        orgName: tenant?.name ?? 'Organization',
        appName: BrandingService.displayName(tenant),
        logo: logoFromDataUrl(b.logo),
        brand: b.primary,
      },
      tz,
      title,
      media: r.media,
      startedAt: r.callStartedAt,
      endedAt: r.callEndedAt,
      durationMs: Math.max(0, end.getTime() - r.callStartedAt.getTime()),
      participants: r.participants.map((p) => ({ name: p.name, guest: !p.userId })),
      notes,
      segments,
      fromLive,
      me: userId,
      exportedBy: me?.displayName ?? 'Someone',
      files: r.files
        .filter((f) => !f.hidden && (f.status === 'ready' || f.status === 'partial'))
        .map((f) => ({
          kind: f.kind,
          part: f.part,
          durationMs: f.durationMs,
          partial: f.status === 'partial',
        })),
    };
  }

  private async notesMarkdown(
    tenantId: string,
    title: string,
    docs: CallNoteDoc[],
    opened: CallNote[],
  ) {
    const name = new Map(opened.map((n) => [n.authorId, n.authorName]));
    const textOf = new Map(opened.map((n) => [n.noteId, n.text]));
    const notes = docs;
    const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '');
    void tenantId;
    return (
      `# Notes · ${title}\n\n` +
      notes
        .map(
          (n) =>
            `## ${CALL_NOTE_KIND_LABEL[n.kind]}${n.shared ? ' (shared)' : ' (private)'}${n.atMs !== null ? ` · at ${formatTimestamp(n.atMs)}` : n.callAtMs != null ? ` · ${formatTimestamp(n.callAtMs)} into the call` : ''}\n\n${textOf.get(n._id) ?? ''}\n\n` +
            [
              `- By ${name.get(n.authorId) ?? 'Someone'} on ${day(n.createdAt)}${n.duringCall ? ' (during the call)' : ''}`,
              n.contact ? `- Contact: ${n.contact.name}` : '',
              n.followUpAt ? `- Follow up by ${day(n.followUpAt)}${n.done ? ' (done)' : ''}` : '',
            ]
              .filter(Boolean)
              .join('\n') +
            '\n',
        )
        .join('\n')
    );
  }
}

/** Transcript fields lists need (not the segments or the search index). */
const LIGHT_TRANSCRIPT = { segments: 0, sealed: 0, words: 0 } as const;

/** A server file that never started, where the asker's browser recorded the same part instead. */
function replaced(f: CallRecordFileDoc, all: CallRecordFileDoc[]) {
  return (
    f.source === 'server' &&
    f.status === 'failed' &&
    !f.attachmentId &&
    all.some((x) => x.source === 'app' && x.sessionId === f.sessionId && x.part === f.part + 1)
  );
}

function snippet(text: string, i: number, len: number) {
  const start = Math.max(0, i - 50);
  return (
    (start ? '…' : '') +
    text.slice(start, i + len + 70).trim() +
    (i + len + 70 < text.length ? '…' : '')
  );
}
