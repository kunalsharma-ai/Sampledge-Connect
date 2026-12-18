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
  CALL_NOTE_MAX_VERSIONS,
  CreateCallNoteSchema,
  ListCallNotesQuerySchema,
  UpdateCallNoteSchema,
  type CallNote,
  type CallNoteHistory,
  type CallNoteList,
  type CallNoteVersion,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CallNoteDoc, CallNoteVersionDoc, CallRecordDoc } from '../database/documents.js';
import { CallTextVault, textMatches } from './call-text-vault.js';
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
 * Call notes (docs/call-records.md → Notes and the call notepad): written during or after a
 * call, kept against its record, private to the author unless shared with everyone who can open
 * the record. Key points, client requirements, commitments, decisions and follow-up actions,
 * with a follow-up date, a reminder (in-app, live and push) and a linked contact.
 *
 * Shared notes can be edited by the others who were in the call (unless the workspace allows
 * only authors); every change keeps the earlier version (who and when) and carries a revision,
 * so two people saving at once never overwrite each other silently. Text is encrypted at rest
 * (CallTextVault); search uses its blind index. Private notes never leave their author: they are
 * filtered on the server and their live events go only to the author's devices.
 */
/** Saves by the same person within this time are one version of a note. */
const NOTE_EDIT_BURST_MS = 120_000;

@Injectable()
export class CallNotesService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('CallNotes');
  private timer: NodeJS.Timeout | null = null;
  private lastRetention = 0;

  constructor(
    private readonly db: TenantDb,
    private readonly records: CallRecordsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly text: CallTextVault,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const run = async () => {
      const ok = await this.redis.set('lock:call-notes:remind', '1', 'PX', REMIND_EVERY_MS, 'NX');
      if (ok === 'OK') {
        await this.sendDueReminders();
        await this.sealOld().catch((e: unknown) => this.log.warn(`sealing notes: ${String(e)}`));
        if (Date.now() - this.lastRetention > 3_600_000) {
          this.lastRetention = Date.now();
          await this.applyRetention().catch((e: unknown) =>
            this.log.warn(`note retention: ${String(e)}`),
          );
        }
      }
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

  /** Plain text of a note (sealed or, for notes written before encryption, plain). */
  noteText(tenantId: string, n: CallNoteDoc): Promise<string> {
    return this.text.read(tenantId, n, `note|${n._id}`);
  }

  /** May this person change the note's text and kind? Private: only the author. Shared: the
   * author, and (workspace rule) everyone who was in the call. */
  private canEdit(ctx: TenantContext, n: CallNoteDoc, record: CallRecordDoc | null, rule: string) {
    if (n.authorId === ctx.userId) return true;
    if (!n.shared) return false;
    if (rule === 'author') return false;
    return !!record?.viewerIds.includes(ctx.userId);
  }

  private async views(ctx: TenantContext, docs: CallNoteDoc[]): Promise<CallNote[]> {
    if (!docs.length) return [];
    const t = this.db.for(ctx.tenantId);
    const recIds = [...new Set(docs.map((d) => d.recordId))];
    const [titles, recs, rules, users] = await Promise.all([
      this.titles(ctx, recIds),
      t.call_records.find({ _id: { $in: recIds } }, { projection: { viewerIds: 1 } }).toArray(),
      this.records.rules(ctx.tenantId),
      t.users
        .find(
          {
            _id: {
              $in: [
                ...new Set(
                  docs.flatMap((d) => [d.authorId, d.editedBy].filter((x): x is string => !!x)),
                ),
              ],
            },
          },
          { projection: { displayName: 1 } },
        )
        .toArray(),
    ]);
    const recOf = new Map(recs.map((r) => [r._id, r as CallRecordDoc]));
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    const manager = this.records.isManager(ctx);
    return Promise.all(
      docs.map(async (n) => ({
        noteId: n._id,
        recordId: n.recordId,
        callId: n.callId,
        conversationId: n.conversationId,
        callTitle: titles.get(n.recordId) ?? 'Call',
        authorId: n.authorId,
        authorName: name.get(n.authorId) ?? 'Someone',
        kind: n.kind,
        text: await this.noteText(ctx.tenantId, n),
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
        canEdit: this.canEdit(ctx, n, recOf.get(n.recordId) ?? null, rules.sharedNotesEdit),
        canDelete: n.authorId === ctx.userId || manager,
      })),
    );
  }

  private async one(ctx: TenantContext, n: CallNoteDoc): Promise<CallNote> {
    return (await this.views(ctx, [n]))[0]!;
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
    if (q.q) {
      const tokens = await this.text.queryTokens(ctx.tenantId, q.q);
      filter.$and = [
        ...((filter.$and as unknown[]) ?? []),
        {
          $or: [
            ...(tokens.length ? [{ words: { $all: tokens } }] : []),
            { text: new RegExp(escapeRe(q.q), 'i') },
          ],
        },
      ];
    }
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
    let items = await this.views(ctx, docs);
    // Tokens match word starts; check the opened text really has every word.
    if (q.q) items = items.filter((n) => textMatches(n.text, q.q!));
    return {
      items,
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
      if (dup) return this.one(ctx, dup);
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
    const noteId = newId();
    const live = call.status === 'live';
    let doc: CallNoteDoc;
    try {
      doc = await t.call_notes.insertOne({
        _id: noteId,
        recordId: record._id,
        callId: call._id,
        conversationId: call.conversationId,
        authorId: ctx.userId,
        kind: input.kind,
        text: '',
        sealed: await this.text.seal(ctx.tenantId, input.text, `note|${noteId}`),
        words: await this.text.tokens(ctx.tenantId, input.text),
        callAtMs:
          input.callAtMs ?? (live ? Math.max(0, now.getTime() - call.startedAt.getTime()) : null),
        revision: 0,
        editedBy: null,
        editedAt: null,
        history: [],
        atMs: input.atMs ?? null,
        followUpAt: input.followUpAt ? new Date(input.followUpAt) : null,
        remindAt: input.remindAt ? new Date(input.remindAt) : null,
        remindedAt: null,
        contact: input.contact ?? null,
        shared: input.shared,
        done: false,
        duringCall: live,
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
    return this.one(ctx, doc);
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

  private async load(ctx: TenantContext, noteId: string) {
    const n = await this.db.for(ctx.tenantId).call_notes.findOne({ _id: noteId, deletedAt: null });
    if (!n || !this.visible(ctx, n)) throw notFound('Note');
    if (n.shared && n.authorId !== ctx.userId) await this.records.loadRecord(ctx, n.recordId);
    return n;
  }

  async update(ctx: TenantContext, noteId: string, body: unknown): Promise<CallNote> {
    const input = parse(UpdateCallNoteSchema, body ?? {});
    const n = await this.load(ctx, noteId);
    const t = this.db.for(ctx.tenantId);
    const record = await t.call_records.findOne({ _id: n.recordId });
    const rules = await this.records.rules(ctx.tenantId);
    const author = n.authorId === ctx.userId;
    if (!this.canEdit(ctx, n, record, rules.sharedNotesEdit))
      throw forbidden(
        n.shared
          ? 'Only the person who wrote this note can change it'
          : 'Only the person who wrote a note can change it',
      );
    // Sharing, follow-ups, reminders and the contact stay the author's.
    if (
      !author &&
      (input.shared !== undefined ||
        input.followUpAt !== undefined ||
        input.remindAt !== undefined ||
        input.contact !== undefined)
    )
      throw forbidden('Only the person who wrote this note can change who sees it or its reminder');
    const rev = n.revision ?? 0;
    if (input.revision !== undefined && input.revision !== rev)
      throw new AppError(
        'CONFLICT',
        'Someone else changed this note a moment ago. Their version is shown; your text is kept in the box.',
        { note: await this.one(ctx, n) },
      );
    const now = new Date();
    const $set: Partial<CallNoteDoc> = { updatedAt: now };
    const before = await this.noteText(ctx.tenantId, n);
    const textChanged = input.text !== undefined && input.text !== before;
    const kindChanged = input.kind !== undefined && input.kind !== n.kind;
    const shareChanged = input.shared !== undefined && input.shared !== n.shared;
    if (input.kind !== undefined) $set.kind = input.kind;
    if (textChanged) {
      $set.text = '';
      $set.sealed = await this.text.seal(ctx.tenantId, input.text!, `note|${n._id}`);
      $set.words = await this.text.tokens(ctx.tenantId, input.text!);
    }
    if (input.atMs !== undefined) $set.atMs = input.atMs;
    if (input.callAtMs !== undefined) $set.callAtMs = input.callAtMs;
    if (input.followUpAt !== undefined)
      $set.followUpAt = input.followUpAt ? new Date(input.followUpAt) : null;
    if (input.remindAt !== undefined) {
      $set.remindAt = input.remindAt ? new Date(input.remindAt) : null;
      $set.remindedAt = null; // a new time reminds again
    }
    if (input.contact !== undefined) $set.contact = input.contact;
    if (input.shared !== undefined) $set.shared = input.shared;
    if (input.done !== undefined) $set.done = input.done;
    // Autosave sends many small saves while someone types: their burst is one version. A new
    // version starts when someone else edits, or the same person comes back after 2 minutes.
    const lastBy = n.editedBy ?? n.authorId;
    const lastAt = (n.editedAt ?? n.createdAt).getTime();
    const sameBurst = lastBy === ctx.userId && now.getTime() - lastAt < NOTE_EDIT_BURST_MS;
    const versioned = (textChanged || kindChanged || shareChanged) && !sameBurst;
    const update: Record<string, unknown> = {
      $set: { ...$set, editedBy: ctx.userId, editedAt: now },
    };
    if (versioned) {
      const version: CallNoteVersionDoc = {
        revision: rev,
        kind: n.kind,
        sealed: await this.text.seal(ctx.tenantId, before, `note|${n._id}|${rev}`),
        shared: n.shared,
        by: n.editedBy ?? n.authorId,
        at: n.editedAt ?? n.createdAt,
      };
      update.$push = { history: { $each: [version], $slice: -CALL_NOTE_MAX_VERSIONS } };
    }
    update.$inc = { revision: 1 };
    const updated = await t.call_notes.findOneAndUpdate(
      { _id: n._id, deletedAt: null, ...(n.revision === undefined ? {} : { revision: rev }) },
      update as never,
      { returnDocument: 'after' },
    );
    if (!updated) {
      const cur = await t.call_notes.findOne({ _id: n._id, deletedAt: null });
      if (!cur) throw notFound('Note');
      throw new AppError(
        'CONFLICT',
        'Someone else changed this note a moment ago. Their version is shown; your text is kept in the box.',
        { note: await this.one(ctx, cur) },
      );
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.note.update',
      target: { type: 'call_record', id: n.recordId },
      metadata: {
        noteId: n._id,
        fields: Object.keys(input).filter((k) => k !== 'revision'),
        byAuthor: author,
      },
    });
    if (record) this.emit(ctx, record, updated, n);
    return this.one(ctx, updated);
  }

  /** The note's earlier versions (who changed it, when, and what it said). */
  async history(ctx: TenantContext, noteId: string): Promise<CallNoteHistory> {
    const n = await this.load(ctx, noteId);
    const ids = [
      ...new Set([n.authorId, n.editedBy, ...(n.history ?? []).map((h) => h.by)]),
    ].filter((x): x is string => !!x);
    const users = await this.db
      .for(ctx.tenantId)
      .users.find({ _id: { $in: ids } }, { projection: { displayName: 1 } })
      .toArray();
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    const versions: CallNoteVersion[] = await Promise.all(
      (n.history ?? []).map(async (h) => ({
        revision: h.revision,
        kind: h.kind,
        text: await this.text.read(
          ctx.tenantId,
          { sealed: h.sealed, text: h.text },
          `note|${n._id}|${h.revision}`,
        ),
        shared: h.shared,
        byId: h.by,
        byName: name.get(h.by) ?? 'Someone',
        at: h.at.toISOString(),
      })),
    );
    const by = n.editedBy ?? n.authorId;
    return {
      noteId: n._id,
      current: {
        revision: n.revision ?? 0,
        kind: n.kind,
        text: await this.noteText(ctx.tenantId, n),
        shared: n.shared,
        byId: by,
        byName: name.get(by) ?? 'Someone',
        at: (n.editedAt ?? n.createdAt).toISOString(),
      },
      versions: versions.reverse(),
    };
  }

  async remove(ctx: TenantContext, noteId: string) {
    const n = await this.load(ctx, noteId);
    if (n.authorId !== ctx.userId && !this.records.isManager(ctx))
      throw forbidden('Only the person who wrote a note can delete it');
    if (n.authorId !== ctx.userId) {
      const r = await this.db.for(ctx.tenantId).call_records.findOne({ _id: n.recordId });
      if (r && (await this.records.isHeld(ctx.tenantId, r)))
        throw new AppError(
          'FORBIDDEN',
          'This conversation is under a legal hold, so its notes can’t be deleted now.',
        );
    }
    const t = this.db.for(ctx.tenantId);
    await t.call_notes.updateOne(
      { _id: n._id },
      {
        $set: {
          deletedAt: new Date(),
          text: '',
          sealed: null,
          words: [],
          history: [],
          updatedAt: new Date(),
        },
      },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'call_record.note.delete',
      target: { type: 'call_record', id: n.recordId },
      metadata: { noteId: n._id, shared: n.shared, byAuthor: n.authorId === ctx.userId },
    });
    const record = await t.call_records.findOne({ _id: n.recordId });
    if (record) this.emit(ctx, record, n);
    return { deleted: true };
  }

  /** Note retention (Settings → Call recording). Legal holds keep them. */
  async applyRetention(now = new Date()): Promise<number> {
    const raw = this.db.unscopedCallNotes;
    const tenants = await raw.distinct('tenantId', { deletedAt: null });
    let removed = 0;
    for (const tenantId of tenants) {
      const rules = await this.records.rules(tenantId);
      if (!rules.noteRetentionDays) continue;
      const cutoff = new Date(now.getTime() - rules.noteRetentionDays * 86_400_000);
      const old = await raw
        .find(
          { tenantId, deletedAt: null, createdAt: { $lt: cutoff } },
          { projection: { recordId: 1 }, limit: 500 },
        )
        .toArray();
      const t = this.db.for(tenantId);
      let n = 0;
      for (const d of old) {
        const r = await t.call_records.findOne({ _id: d.recordId });
        if (r && (await this.records.isHeld(tenantId, r))) continue;
        await raw.updateOne(
          { _id: d._id },
          {
            $set: {
              deletedAt: now,
              text: '',
              sealed: null,
              words: [],
              history: [],
              updatedAt: now,
            },
          },
        );
        n++;
        if (r) this.records.notifyChanged(tenantId, r);
      }
      removed += n;
      if (n)
        await this.audit.record({
          tenantId,
          actorId: null,
          action: 'call_record.note.retention',
          metadata: { count: n, days: rules.noteRetentionDays },
        });
    }
    return removed;
  }

  /** Notes written before encryption: seal them, a batch at a time (runs with reminders). */
  async sealOld(limit = 100): Promise<number> {
    const raw = this.db.unscopedCallNotes;
    const old = await raw
      .find({ deletedAt: null, sealed: { $exists: false }, text: { $ne: '' } }, { limit })
      .toArray();
    for (const n of old) {
      await raw.updateOne({ _id: n._id, sealed: { $exists: false } }, {
        $set: {
          text: '',
          sealed: await this.text.seal(n.tenantId, n.text, `note|${n._id}`),
          words: await this.text.tokens(n.tenantId, n.text),
        },
      } as never);
    }
    return old.length;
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
          preview: `${CALL_NOTE_KIND_LABEL[n.kind]}${n.contact ? ` · ${n.contact.name}` : ''}: ${await this.noteText(n.tenantId, n)}`,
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
