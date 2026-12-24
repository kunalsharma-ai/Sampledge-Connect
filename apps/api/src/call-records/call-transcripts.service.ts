import { archivedOrgIds } from '../platform/archived-orgs.js';
import { noteCallEvent } from '../calls/call-events.js';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { EditTranscriptSchema, speakerFor, type CallTranscript } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  CallRecordDoc,
  CallRecordFileDoc,
  CallTranscriptDoc,
  CallTranscriptSegmentDoc,
} from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { LegalHoldsService } from '../compliance/holds.service.js';
import { REDIS } from '../redis/redis.module.js';
import { TranscriptsService } from '../ai/transcripts.service.js';
import { SttClient, SttUnavailableError } from '../ai/transcription.js';
import { cleanCaption } from '../calls/captions.service.js';
import { CallRecordsService } from './call-records.service.js';
import { CallTextVault } from './call-text-vault.js';
import { runJob } from '../health/jobs.js';

const SWEEP_EVERY_MS = 15_000;
/** How long a server recording's transcript waits for the last speaker turns. */
const SERVER_TURNS_WAIT_MS = 8_000;
const MAX_ATTEMPTS = 4;
/** One file at a time per sweep: the speech-to-text server does the heavy work, not the API. */
const JOBS_PER_SWEEP = 1;
const STALE_MS = 60 * 60_000;
const MAX_BYTES = 200 * 1024 * 1024;
const RETENTION_EVERY_MS = 60 * 60_000;

/**
 * Speaker-labelled transcripts of call recordings (docs/call-records.md → Transcripts).
 *
 * Each stored recording part joins the queue (its audio file; a server video when there is no
 * audio). The worker sends one file at a time to the workspace's own speech-to-text server
 * (Whisper-compatible, Settings → Integrations), shifts the timings onto the record's timeline
 * and names each segment's speaker from the recorder's speaker turns. Failures retry with
 * backoff; without a server the transcript waits as "not_configured" and starts by itself once
 * one is added. Audio kept only for the transcript is deleted when it is done.
 */
@Injectable()
export class CallTranscriptsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('CallTranscripts');
  private timer: NodeJS.Timeout | null = null;
  private retentionTimer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly db: TenantDb,
    private readonly records: CallRecordsService,
    private readonly stt: TranscriptsService,
    private readonly attachments: AttachmentsService,
    private readonly audit: AuditService,
    private readonly holds: LegalHoldsService,
    private readonly text: CallTextVault,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit() {
    this.records.onFileStored = (tenantId, record, file) => this.fileStored(tenantId, record, file);
    this.records.onSessionEnded = (tenantId, record) => this.fromLive(tenantId, record);
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(
      () => void runJob('call-records.sweep', () => this.sweep()),
      SWEEP_EVERY_MS,
    );
    this.timer.unref();
    const retention = async () => {
      const ok = await this.redis.set(
        'lock:call-transcripts:retention',
        '1',
        'PX',
        10 * 60_000,
        'NX',
      );
      if (ok === 'OK') {
        await this.applyRetention();
        await this.sealOld().catch((e: unknown) =>
          this.log.warn(`sealing transcripts: ${String(e)}`),
        );
      }
    };
    this.retentionTimer = setInterval(
      () => void runJob('call-records.transcriptRetention', retention),
      RETENTION_EVERY_MS,
    );
    this.retentionTimer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    if (this.retentionTimer) clearInterval(this.retentionTimer);
  }

  /** Which file of a part feeds the transcript: its audio, else its video. */
  private shouldTranscribe(record: CallRecordDoc, file: CallRecordFileDoc) {
    if (!record.wantsTranscript) return false;
    if (file.kind === 'audio') return true;
    return !record.files.some(
      (f) => f.part === file.part && f.kind === 'audio' && f.status !== 'failed',
    );
  }

  async fileStored(tenantId: string, record: CallRecordDoc, file: CallRecordFileDoc) {
    if (!this.shouldTranscribe(record, file)) return;
    const rules = await this.records.rules(tenantId);
    if (!rules.transcription) return;
    await this.queue(tenantId, record, file.fileId);
  }

  private async queue(tenantId: string, record: CallRecordDoc, fileId: string) {
    const t = this.db.for(tenantId);
    const configured = !!(await this.stt.settings(tenantId));
    const now = new Date();
    // A server file ends a moment before the app of whoever started it sends the last
    // speaker turns: wait for them, so every line gets its speaker's name.
    const server = record.files.some((f) => f.fileId === fileId && f.source === 'server');
    const runAfter = new Date(now.getTime() + (server ? SERVER_TURNS_WAIT_MS : 0));
    await t.call_transcripts.updateOne(
      { recordId: record._id },
      {
        $setOnInsert: {
          callId: record.callId,
          language: null,
          segments: [],
          segmentCount: 0,
          text: '',
          attempts: 0,
          revision: 0,
          editedBy: null,
          editedAt: null,
          model: null,
          callEndedAt: record.callEndedAt,
          createdAt: now,
        },
        $addToSet: { pending: fileId },
        $set: {
          status: configured ? 'queued' : 'not_configured',
          error: configured
            ? null
            : 'No speech-to-text server is set up yet. An admin can add one in Settings → Integrations → Speech-to-text; this transcript then starts by itself.',
          runAfter,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    this.records.notifyChanged(tenantId, record);
    if (configured && this.cfg.NODE_ENV !== 'test')
      setTimeout(
        () => void this.sweep().catch(() => undefined),
        runAfter.getTime() - now.getTime() + 50,
      ).unref?.();
  }

  /** "Transcribe now" / "Try again": queue every stored part again (keeps edits of done parts). */
  async request(ctx: TenantContext, recordId: string): Promise<CallTranscript> {
    const r = await this.records.loadRecord(ctx, recordId);
    if (!this.records.canEditTranscript(ctx, r)) throw forbidden();
    const rules = await this.records.rules(ctx.tenantId);
    if (!rules.transcription)
      throw new AppError('FORBIDDEN', 'Transcripts are turned off for your workspace.');
    const t = this.db.for(ctx.tenantId);
    if (!r.wantsTranscript)
      await t.call_records.updateOne({ _id: r._id }, { $set: { wantsTranscript: true } });
    const rec = { ...r, wantsTranscript: true };
    const existing = await t.call_transcripts.findOne({ recordId: r._id });
    const doneParts = new Set(
      existing?.status === 'ready' && !existing.fromLive
        ? (await this.text.segments(ctx.tenantId, existing)).map((s) => s.part)
        : [],
    );
    const files = rec.files.filter(
      (f) =>
        f.attachmentId &&
        (f.status === 'ready' || f.status === 'partial') &&
        this.shouldTranscribe(rec, f) &&
        (existing?.status !== 'ready' || !doneParts.has(f.part)),
    );
    const all = files.length
      ? files
      : rec.files.filter(
          (f) =>
            f.attachmentId &&
            (f.status === 'ready' || f.status === 'partial') &&
            this.shouldTranscribe(rec, f),
        );
    if (!all.length)
      throw new AppError('CONFLICT', 'There is no stored recording to transcribe yet.');
    if (existing)
      await t.call_transcripts.updateOne({ _id: existing._id }, { $set: { attempts: 0 } });
    for (const f of all) await this.queue(ctx.tenantId, rec, f.fileId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.transcript.request',
      target: { type: 'call_record', id: r._id },
    });
    return this.get(ctx, recordId);
  }

  async get(ctx: TenantContext, recordId: string): Promise<CallTranscript> {
    const r = await this.records.loadRecord(ctx, recordId);
    const d = await this.db.for(ctx.tenantId).call_transcripts.findOne({ recordId: r._id });
    return this.toView(ctx, r, d);
  }

  private async toView(
    ctx: TenantContext,
    r: CallRecordDoc,
    d: CallTranscriptDoc | null,
  ): Promise<CallTranscript> {
    return {
      recordId: r._id,
      status: d ? d.status : r.wantsTranscript ? 'waiting' : 'off',
      language: d?.language ?? null,
      segments: d ? await this.text.segments(ctx.tenantId, d) : [],
      fromLive: !!d?.fromLive,
      error: d?.error ?? null,
      revision: d?.revision ?? 0,
      editedBy: d?.editedBy ?? null,
      editedAt: d?.editedAt?.toISOString() ?? null,
      model: d?.model ?? null,
      updatedAt: (d?.updatedAt ?? r.updatedAt).toISOString(),
      canEdit: this.records.canEditTranscript(ctx, r),
    };
  }

  /** Corrections: segment text, a segment's speaker, or renaming a speaker everywhere. */
  async edit(ctx: TenantContext, recordId: string, body: unknown): Promise<CallTranscript> {
    const input = parse(EditTranscriptSchema, body ?? {});
    const r = await this.records.loadRecord(ctx, recordId);
    if (!this.records.canEditTranscript(ctx, r))
      throw forbidden('Only people who were in the call can correct the transcript');
    const t = this.db.for(ctx.tenantId);
    const d = await t.call_transcripts.findOne({ recordId: r._id });
    if (!d || d.status !== 'ready') throw new AppError('CONFLICT', 'The transcript is not ready');
    if (d.revision !== input.revision)
      throw new AppError('CONFLICT', 'Someone else changed the transcript. Reload to see it.', {
        revision: d.revision,
      });
    const segs = (await this.text.segments(ctx.tenantId, d)).map((s) => ({ ...s }));
    const byI = new Map(segs.map((s) => [s.i, s]));
    let changed = 0;
    for (const e of input.segments) {
      const s = byI.get(e.i);
      if (!s) continue;
      if (e.text !== undefined && e.text.trim() !== s.text) {
        s.text = e.text.trim();
        s.edited = true;
        changed++;
      }
      if (e.speakerName && e.speakerName !== s.speakerName) {
        s.speakerName = e.speakerName;
        s.edited = true;
        changed++;
      }
    }
    if (input.renameSpeaker)
      for (const s of segs)
        if (s.speakerName === input.renameSpeaker.from) {
          s.speakerName = input.renameSpeaker.to;
          s.edited = true;
          changed++;
        }
    const kept = segs.filter((s) => s.text);
    const now = new Date();
    const updated = await t.call_transcripts.findOneAndUpdate(
      { _id: d._id, revision: d.revision },
      {
        $set: {
          ...(await this.text.segmentFields(ctx.tenantId, r._id, kept)),
          editedBy: ctx.userId,
          editedAt: now,
          updatedAt: now,
        },
        $inc: { revision: 1 },
      },
      { returnDocument: 'after' },
    );
    if (!updated)
      throw new AppError('CONFLICT', 'Someone else changed the transcript. Reload to see it.');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.transcript.edit',
      target: { type: 'call_record', id: r._id },
      metadata: { changes: changed, renamed: !!input.renameSpeaker },
    });
    this.records.notifyChanged(ctx.tenantId, r);
    return this.toView(ctx, r, updated);
  }

  // ---------- worker ----------

  /** Runs due transcript jobs (all workspaces). Returns how many files were transcribed. */
  async sweep(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let done = 0;
    try {
      const raw = this.db.unscopedCallTranscripts;
      // Waiting for a server: start once one is configured.
      const waiting = await raw
        .find({ status: 'not_configured' }, { projection: { tenantId: 1 }, limit: 200 })
        .toArray();
      for (const tenantId of new Set(waiting.map((w) => w.tenantId)))
        if (await this.stt.settings(tenantId))
          await raw.updateMany(
            { tenantId, status: 'not_configured' },
            { $set: { status: 'queued', error: null, runAfter: new Date() } },
          );
      await raw.updateMany(
        { status: 'processing', updatedAt: { $lt: new Date(Date.now() - STALE_MS) } },
        { $set: { status: 'queued' } },
      );
      for (let i = 0; i < JOBS_PER_SWEEP; i++) {
        const job = await raw.findOneAndUpdate(
          { status: 'queued', runAfter: { $lte: new Date() }, 'pending.0': { $exists: true } },
          { $set: { status: 'processing', updatedAt: new Date() }, $inc: { attempts: 1 } },
          { sort: { runAfter: 1 }, returnDocument: 'after' },
        );
        if (!job) break;
        if (await this.run(job)) done++;
      }
    } finally {
      this.running = false;
    }
    return done;
  }

  private async run(job: CallTranscriptDoc): Promise<boolean> {
    const tenantId = job.tenantId;
    const t = this.db.for(tenantId);
    const fileId = job.pending[0]!;
    const lock = `lock:call-transcript:${tenantId}:${job.recordId}`;
    if ((await this.redis.set(lock, '1', 'PX', STALE_MS, 'NX')) !== 'OK') return false;
    const record = await t.call_records.findOne({ _id: job.recordId });
    const fail = async (error: string, retry: boolean) => {
      const again = retry && job.attempts < MAX_ATTEMPTS;
      await t.call_transcripts.updateOne(
        { _id: job._id },
        {
          $set: {
            status: again ? 'queued' : 'failed',
            error: again ? `${error} Trying again shortly.` : error,
            // 1, 4, 9 minutes…
            runAfter: new Date(Date.now() + job.attempts * job.attempts * 60_000),
            updatedAt: new Date(),
          },
        },
      );
      if (record) this.records.notifyChanged(tenantId, record);
      if (record && !again)
        void noteCallEvent(this.db, tenantId, record.callId, 'transcript.failed', null, { error });
    };
    try {
      const settings = await this.stt.settings(tenantId);
      if (!settings) {
        await t.call_transcripts.updateOne(
          { _id: job._id },
          {
            $set: {
              status: 'not_configured',
              error:
                'No speech-to-text server is set up yet. An admin can add one in Settings → Integrations → Speech-to-text.',
              updatedAt: new Date(),
            },
            $inc: { attempts: -1 },
          },
        );
        return false;
      }
      const file = record?.files.find((f) => f.fileId === fileId);
      const a = file?.attachmentId
        ? await t.attachments.findOne({ _id: file.attachmentId, deletedAt: null })
        : null;
      if (!record || !file || !a?.storageKey) {
        // The file went (deleted): drop it from the queue.
        await this.finishFile(tenantId, job, fileId, null, null);
        return false;
      }
      if ((a.storedBytes ?? a.sizeBytes) > MAX_BYTES) {
        await this.finishFile(
          tenantId,
          job,
          fileId,
          null,
          'This recording part is over 200 MB, too large to transcribe.',
        );
        return false;
      }
      const audio = await readAll(this.attachments.openStored(a), MAX_BYTES);
      const started = Date.now();
      const client = new SttClient(settings, this.stt.fetchImpl);
      const res = await client.transcribe(audio, a.fileName, a.mimeType);
      const segments = (
        res.segments.length
          ? res.segments
          : res.text
            ? [{ startMs: 0, endMs: file.durationMs ?? 0, text: res.text }]
            : []
      )
        .map((s) => ({ ...s, text: cleanCaption(s.text) }))
        .filter((s) => s.text);
      const turns = record.speakerTurns;
      const fallback = record.participants.length === 1 ? record.participants[0]!.name : 'Speaker';
      const labelled: CallTranscriptSegmentDoc[] = segments.map((s) => {
        const startMs = s.startMs + file.offsetMs;
        const endMs = Math.max(s.endMs, s.startMs) + file.offsetMs;
        const who = speakerFor({ startMs, endMs }, turns);
        return {
          i: 0,
          startMs,
          endMs,
          part: file.part,
          speakerId: who?.identity ?? null,
          speakerName: who?.name ?? fallback,
          text: s.text,
          edited: false,
        };
      });
      await this.finishFile(
        tenantId,
        job,
        fileId,
        { segments: labelled, language: res.language, model: client.model },
        null,
      );
      void this.audit.record({
        tenantId,
        actorId: null,
        action: 'call_record.transcript.done',
        target: { type: 'call_record', id: record._id },
        metadata: { part: file.part, segments: labelled.length, ms: Date.now() - started },
      });
      return true;
    } catch (e) {
      if (e instanceof SttUnavailableError) {
        this.log.warn(`transcript ${job.recordId}: ${e.message}`);
        await fail(e.message, true);
        return false;
      }
      this.log.warn(`transcript ${job.recordId}: ${String(e)}`);
      await fail('The recording could not be read for transcription.', false);
      return false;
    } finally {
      await this.redis.del(lock).catch(() => undefined);
    }
  }

  /** Merges one part's segments in (replacing that part's old ones) and moves the queue on. */
  private async finishFile(
    tenantId: string,
    job: CallTranscriptDoc,
    fileId: string,
    result: { segments: CallTranscriptSegmentDoc[]; language: string | null; model: string } | null,
    error: string | null,
  ) {
    const t = this.db.for(tenantId);
    const cur = (await t.call_transcripts.findOne({ _id: job._id })) ?? job;
    const record = await t.call_records.findOne({ _id: job.recordId });
    const part = record?.files.find((f) => f.fileId === fileId)?.part;
    // Live lines stand in until the recording's transcript is ready; then they make way.
    const replaceLive = !!cur.fromLive && !!result;
    const curSegs = replaceLive ? [] : await this.text.segments(tenantId, cur);
    let segments = curSegs;
    if (result && part !== undefined)
      segments = [...curSegs.filter((s) => s.part !== part), ...result.segments]
        .sort((a, b) => a.startMs - b.startMs)
        .map((s, i) => ({ ...s, i }));
    const pending = cur.pending.filter((x) => x !== fileId);
    const status: CallTranscriptDoc['status'] = pending.length
      ? 'queued'
      : error && !segments.length
        ? 'failed'
        : 'ready';
    await t.call_transcripts.updateOne(
      { _id: job._id },
      {
        $set: {
          ...(await this.text.segmentFields(tenantId, job.recordId, segments)),
          ...(replaceLive ? { fromLive: false } : {}),
          pending,
          status,
          error,
          attempts: 0,
          runAfter: new Date(),
          ...(result ? { language: result.language ?? cur.language, model: result.model } : {}),
          updatedAt: new Date(),
        },
        $inc: { revision: 1 },
      },
    );
    if (record && status !== 'queued')
      void noteCallEvent(
        this.db,
        tenantId,
        record.callId,
        status === 'ready' ? 'transcript.ready' : 'transcript.failed',
        null,
        status === 'ready' ? { lines: segments.length } : { error },
      );
    if (!record) return;
    // Audio kept only to transcribe it goes once its part is done.
    const hidden = record.files.find((f) => f.fileId === fileId && f.hidden && f.attachmentId);
    if (hidden && result) {
      const a = await t.attachments.findOne({ _id: hidden.attachmentId!, deletedAt: null });
      if (a) await this.attachments.erase(tenantId, a, null);
      await this.records.setFile(tenantId, record._id, fileId, { status: 'deleted' });
    }
    this.records.notifyChanged(tenantId, record);
  }

  /**
   * A session with a transcript ended: when no transcript from a recording exists yet, its live
   * transcript lines become the record's transcript (marked as live). A transcript made from the
   * recording later replaces it.
   */
  async fromLive(tenantId: string, record: CallRecordDoc): Promise<void> {
    const t = this.db.for(tenantId);
    const cur = await t.call_transcripts.findOne({ recordId: record._id });
    if (cur && !cur.fromLive && (cur.segmentCount > 0 || cur.status === 'ready')) return;
    const lines = await this.records.liveLines(tenantId, record._id);
    if (!lines.length) return;
    const segments: CallTranscriptSegmentDoc[] = lines.map((l, i) => ({
      i,
      startMs: l.atMs,
      endMs: lines[i + 1] ? Math.max(l.atMs, lines[i + 1]!.atMs) : l.atMs + 4000,
      part: 1,
      speakerId: l.speakerId,
      speakerName: l.speakerName,
      text: l.text,
      edited: false,
    }));
    const now = new Date();
    const fields = await this.text.segmentFields(tenantId, record._id, segments);
    await t.call_transcripts.updateOne(
      { recordId: record._id },
      {
        $setOnInsert: {
          callId: record.callId,
          pending: [],
          attempts: 0,
          editedBy: null,
          editedAt: null,
          error: null,
          runAfter: now,
          callEndedAt: record.callEndedAt,
          createdAt: now,
        },
        $set: {
          ...fields,
          fromLive: true,
          language: cur?.language ?? null,
          model: 'live transcript',
          // A queued recording keeps its place in the queue; otherwise the live one is ready.
          status: cur && cur.pending.length ? cur.status : 'ready',
          updatedAt: now,
        },
        $inc: { revision: 1 },
      },
      { upsert: true },
    );
    this.records.notifyChanged(tenantId, record);
  }

  /** Transcripts made before encryption: seal them, a batch at a time. */
  async sealOld(limit = 20): Promise<number> {
    const raw = this.db.unscopedCallTranscripts;
    const old = await raw
      .find({ sealed: { $exists: false }, segmentCount: { $gt: 0 } }, { limit })
      .toArray();
    for (const d of old)
      await raw.updateOne({ _id: d._id, sealed: { $exists: false } }, {
        $set: await this.text.segmentFields(d.tenantId, d.recordId, d.segments ?? []),
      } as never);
    return old.length;
  }

  /** Transcript retention (Settings → Recording & transcripts). Legal holds keep them. */
  async applyRetention(now = new Date()): Promise<number> {
    const raw = this.db.unscopedCallTranscripts;
    const tenants = await raw.distinct('tenantId');
    let removed = 0;
    const archived = await archivedOrgIds(this.db.raw);
    for (const tenantId of tenants) {
      if (archived.has(tenantId)) continue;
      const rules = await this.records.rules(tenantId);
      if (!rules.transcriptRetentionDays) continue;
      const cutoff = new Date(now.getTime() - rules.transcriptRetentionDays * 86_400_000);
      const old = await raw
        .find({ tenantId, createdAt: { $lt: cutoff } }, { projection: { recordId: 1 }, limit: 500 })
        .toArray();
      for (const d of old) {
        const r = await this.db.for(tenantId).call_records.findOne({ _id: d.recordId });
        if (r && (await this.holds.isHeld(tenantId, r.conversationId, r.callStartedAt))) continue;
        await raw.deleteOne({ _id: d._id });
        await this.db.for(tenantId).call_live_lines.deleteMany({ recordId: d.recordId });
        removed++;
        if (r) this.records.notifyChanged(tenantId, r);
      }
      if (old.length)
        await this.audit.record({
          tenantId,
          actorId: null,
          action: 'call_record.transcript.retention',
          metadata: { count: old.length, days: rules.transcriptRetentionDays },
        });
    }
    return removed;
  }
}

async function readAll(stream: NodeJS.ReadableStream, max: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of stream as AsyncIterable<Buffer>) {
    n += c.length;
    if (n > max) throw new Error('recording exceeds the transcription size limit');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
