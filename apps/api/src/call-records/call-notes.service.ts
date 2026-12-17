import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  CALL_NOTE_KIND_LABEL,
  CreateCallNoteSchema,
  ListCallNotesQuerySchema,
  UpdateCallNoteSchema,
  type CallNote,
  type CallNoteList,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CallNoteDoc, CallRecordDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { REDIS } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { CallRecordsService } from './call-records.service.js';
import { runJob } from '../health/jobs.js';

const REMIND_EVERY_MS = 30_000;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Call notes (docs/call-records.md → Notes): written during or after a call, kept against its
 * record, private to the author unless shared with everyone who can open the record. Key
 * points, client requirements, commitments, decisions and follow-up actions, with a follow-up
 * date, a reminder (in-app, live and push) and a linked contact.
 */
@Injectable()
export class CallNotesService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('CallNotes');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly records: CallRecordsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const run = async () => {
      const ok = await this.redis.set('lock:call-notes:remind', '1', 'PX', REMIND_EVERY_MS, 'NX');
      if (ok === 'OK') await this.sendDueReminders();
    };
    this.timer = setInterval(() => void runJob('call-records.run', () => run()), REMIND_EVERY_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private visible(ctx: TenantContext, n: CallNoteDoc) {
    return n.authorId === ctx.userId || n.shared;
  }

  private toNote(ctx: TenantContext, n: CallNoteDoc, title: string): CallNote {
    return {
      noteId: n._id,
      recordId: n.recordId,
      callId: n.callId,
      conversationId: n.conversationId,
      callTitle: title,
      authorId: n.authorId,
      kind: n.kind,
      text: n.text,
      atMs: n.atMs,
      followUpAt: n.followUpAt?.toISOString() ?? null,
      remindAt: n.remindAt?.toISOString() ?? null,
      remindedAt: n.remindedAt?.toISOString() ?? null,
      contact: n.contact,
      shared: n.shared,
      done: n.done,
      duringCall: n.duringCall,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
      canEdit: n.authorId === ctx.userId,
    };
  }

  private async titles(ctx: TenantContext, recordIds: string[]) {
    const recs = recordIds.length
      ? await this.db
          .for(ctx.tenantId)
          .call_records.find({ _id: { $in: [...new Set(recordIds)] } })
          .toArray()
      : [];
    const out = new Map<string, string>();
    for (const r of recs)
      out.set(
        r._id,
        (
          await this.records.view(ctx, r, undefined, {
            transcript: null,
            notes: { count: 0, next: null },
            deleted: new Set(),
          })
        ).title,
      );
    return out;
  }

  async list(ctx: TenantContext, query: unknown): Promise<CallNoteList> {
    const q = parse(ListCallNotesQuerySchema, query ?? {});
    const t = this.db.for(ctx.tenantId);
    const filter: Record<string, unknown> = {
      deletedAt: null,
      $or: [{ authorId: ctx.userId }, { shared: true }],
    };
    if (q.recordId) {
      await this.records.loadRecord(ctx, q.recordId);
      filter.recordId = q.recordId;
    } else if (q.callId) {
      const r = await t.call_records.findOne({ callId: q.callId });
      if (!r) return { items: [], nextBefore: null };
      await this.records.loadRecord(ctx, r._id);
      filter.recordId = r._id;
    } else {
      // Across calls: only records I may open.
      const mine = await t.call_records
        .find({ viewerIds: ctx.userId, deletedAt: null }, { projection: { _id: 1 }, limit: 5000 })
        .toArray();
      filter.$and = [
        {
          $or: [{ authorId: ctx.userId }, { recordId: { $in: mine.map((m) => m._id) } }],
        },
      ];
    }
    if (q.q) filter.text = new RegExp(escapeRe(q.q), 'i');
    if (q.followUps) {
      filter.followUpAt = { $type: 'date' };
      filter.done = false;
    }
    if (q.contactId) filter['contact.id'] = q.contactId;
    if (q.before) filter.createdAt = { $lt: new Date(q.before) };
    const docs = await t.call_notes
      .find(filter as never, {
        sort: q.followUps
          ? { followUpAt: 1 }
          : q.recordId || q.callId
            ? { createdAt: 1 }
            : { createdAt: -1 },
        limit: q.limit,
      })
      .toArray();
    const titles = await this.titles(
      ctx,
      docs.map((d) => d.recordId),
    );
    return {
      items: docs.map((d) => this.toNote(ctx, d, titles.get(d.recordId) ?? 'Call')),
      nextBefore: docs.length === q.limit ? docs.at(-1)!.createdAt.toISOString() : null,
    };
  }

  async create(ctx: TenantContext, body: unknown): Promise<CallNote> {
    const input = parse(CreateCallNoteSchema, body ?? {});
    const t = this.db.for(ctx.tenantId);
    const call = await t.calls.findOne({ _id: input.callId });
    if (!call) throw notFound('Call');
    const inCall = call.participants.some((p) => p.userId === ctx.userId);
    if (!inCall) {
      const m = await t.conversation_members.findOne({
        conversationId: call.conversationId,
        userId: ctx.userId,
      });
      if (!m) throw notFound('Call');
    }
    if (input.clientId) {
      const dup = await t.call_notes.findOne({ authorId: ctx.userId, clientId: input.clientId });
      if (dup)
        return this.toNote(
          ctx,
          dup,
          (await this.titles(ctx, [dup.recordId])).get(dup.recordId) ?? 'Call',
        );
    }
    let record: CallRecordDoc = await this.records.ensureRecord(ctx.tenantId, call);
    if (!record.viewerIds.includes(ctx.userId)) {
      // A chat member writing about a call they weren't in can open its record from now on.
      record =
        (await t.call_records.findOneAndUpdate(
          { _id: record._id },
          { $addToSet: { viewerIds: ctx.userId } },
          { returnDocument: 'after' },
        )) ?? record;
    }
    const now = new Date();
    let doc: CallNoteDoc;
    try {
      doc = await t.call_notes.insertOne({
        _id: newId(),
        recordId: record._id,
        callId: call._id,
        conversationId: call.conversationId,
        authorId: ctx.userId,
        kind: input.kind,
        text: input.text,
        atMs: input.atMs ?? null,
        followUpAt: input.followUpAt ? new Date(input.followUpAt) : null,
        remindAt: input.remindAt ? new Date(input.remindAt) : null,
        remindedAt: null,
        contact: input.contact ?? null,
        shared: input.shared,
        done: false,
        duringCall: call.status === 'live',
        clientId: input.clientId ?? null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000 && input.clientId) {
        const dup = await t.call_notes.findOne({ authorId: ctx.userId, clientId: input.clientId });
        if (dup) doc = dup;
        else throw e;
      } else throw e;
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.note.create',
      target: { type: 'call_record', id: record._id },
      metadata: { noteId: doc._id, kind: doc.kind, shared: doc.shared },
    });
    this.emit(ctx, record, doc);
    return this.toNote(ctx, doc, (await this.titles(ctx, [record._id])).get(record._id) ?? 'Call');
  }

  /** Only the author's devices hear about a private note; a shared one goes to every viewer. */
  private emit(ctx: TenantContext, record: CallRecordDoc, n: CallNoteDoc, was?: CallNoteDoc) {
    if (n.shared || was?.shared)
      this.records.notifyChanged(ctx.tenantId, record, { noteId: n._id });
    else
      this.realtime.toUser(ctx.tenantId, n.authorId, 'callrecord:changed', {
        recordId: record._id,
        callId: record.callId,
        noteId: n._id,
      });
  }

  private async own(ctx: TenantContext, noteId: string) {
    const n = await this.db.for(ctx.tenantId).call_notes.findOne({ _id: noteId, deletedAt: null });
    if (!n || !this.visible(ctx, n)) throw notFound('Note');
    if (n.authorId !== ctx.userId)
      throw forbidden('Only the person who wrote a note can change it');
    return n;
  }

  async update(ctx: TenantContext, noteId: string, body: unknown): Promise<CallNote> {
    const input = parse(UpdateCallNoteSchema, body ?? {});
    const n = await this.own(ctx, noteId);
    const $set: Partial<CallNoteDoc> = { updatedAt: new Date() };
    if (input.kind !== undefined) $set.kind = input.kind;
    if (input.text !== undefined) $set.text = input.text;
    if (input.atMs !== undefined) $set.atMs = input.atMs;
    if (input.followUpAt !== undefined)
      $set.followUpAt = input.followUpAt ? new Date(input.followUpAt) : null;
    if (input.remindAt !== undefined) {
      $set.remindAt = input.remindAt ? new Date(input.remindAt) : null;
      $set.remindedAt = null; // a new time reminds again
    }
    if (input.contact !== undefined) $set.contact = input.contact;
    if (input.shared !== undefined) $set.shared = input.shared;
    if (input.done !== undefined) $set.done = input.done;
    const t = this.db.for(ctx.tenantId);
    const updated = await t.call_notes.findOneAndUpdate(
      { _id: n._id },
      { $set },
      { returnDocument: 'after' },
    );
    if (!updated) throw notFound('Note');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.note.update',
      target: { type: 'call_record', id: n.recordId },
      metadata: { noteId: n._id, fields: Object.keys(input) },
    });
    const record = await t.call_records.findOne({ _id: n.recordId });
    if (record) this.emit(ctx, record, updated, n);
    return this.toNote(
      ctx,
      updated,
      (await this.titles(ctx, [n.recordId])).get(n.recordId) ?? 'Call',
    );
  }

  async remove(ctx: TenantContext, noteId: string) {
    const n = await this.own(ctx, noteId);
    const t = this.db.for(ctx.tenantId);
    await t.call_notes.updateOne(
      { _id: n._id },
      { $set: { deletedAt: new Date(), text: '', updatedAt: new Date() } },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.note.delete',
      target: { type: 'call_record', id: n.recordId },
      metadata: { noteId: n._id },
    });
    const record = await t.call_records.findOne({ _id: n.recordId });
    if (record) this.emit(ctx, record, n);
    return { deleted: true };
  }

  /** Follow-up reminders that came due: in-app notification, live event and push. */
  async sendDueReminders(now = new Date()): Promise<number> {
    const raw = this.db.unscopedCallNotes;
    const due = await raw
      // $type matches the partial index on remindAt, so only due notes are read.
      .find(
        { remindedAt: null, remindAt: { $type: 'date', $lte: now }, deletedAt: null },
        { limit: 200 },
      )
      .toArray();
    let sent = 0;
    for (const n of due) {
      const claimed = await raw.findOneAndUpdate(
        { _id: n._id, remindedAt: null },
        { $set: { remindedAt: now } },
      );
      if (!claimed) continue;
      try {
        const r = await this.db.for(n.tenantId).call_records.findOne({ _id: n.recordId });
        const title =
          r?.title ||
          r?.participants
            .filter((p) => p.userId !== n.authorId)
            .map((p) => p.name)
            .join(', ') ||
          'a call';
        await this.notifications.notifyCallNote(n.tenantId, {
          userId: n.authorId,
          recordId: n.recordId,
          conversationId: n.conversationId,
          title: `Follow-up: ${title}`,
          preview: `${CALL_NOTE_KIND_LABEL[n.kind]}${n.contact ? ` · ${n.contact.name}` : ''}: ${n.text}`,
        });
        sent++;
        this.realtime.toUser(n.tenantId, n.authorId, 'callrecord:changed', {
          recordId: n.recordId,
          callId: n.callId,
          noteId: n._id,
        });
      } catch (e) {
        this.log.warn(`note reminder ${n._id}: ${String(e)}`);
      }
    }
    return sent;
  }
}
