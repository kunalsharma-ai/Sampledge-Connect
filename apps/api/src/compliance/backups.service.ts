import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { PassThrough, Readable, Transform, type TransformCallback } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Binary, BSON, GridFSBucket, ObjectId, type Document } from 'mongodb';

const { EJSON } = BSON;
import {
  RestoreRequestSchema,
  type BackupKind,
  type ComplianceBackup,
  type RestoreResult,
} from '@sampledge/contracts';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { AuditService } from '../audit/audit.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { withLock } from '../redis/lock.js';
import { ComplianceAccess } from './access.service.js';
import { nudgeArchive } from './dirty.js';
import { KeyVault } from './key-vault.service.js';
import { complianceGlobal, complianceStore, type BackupDoc } from './store.js';
import { runJob } from '../health/jobs.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Never in a backup: backup bookkeeping itself, and short-lived sign-in state. */
const EXCLUDE = new Set([
  'compliance_backup_runs',
  'compliance_restores',
  'sessions',
  'refresh_tokens',
  'sync_checkpoints',
]);
/** Append-only collections: an incremental backup carries only what was created since. */
const APPEND_ONLY = new Set(['audit_logs', 'message_edits', 'compliance_archive']);
/** Collections a conversation-scoped restore brings back, and how they point at a conversation. */
const CONVERSATION_SCOPED: Record<string, string> = {
  conversations: '_id',
  conversation_members: 'conversationId',
  messages: 'conversationId',
  message_edits: 'conversationId',
  attachments: 'conversationId',
  message_receipts: 'conversationId',
  compliance_archive: 'conversationId',
  compliance_archive_state: 'conversationId',
  bookmarks: 'conversationId',
};

class Meter extends Transform {
  readonly hash = createHash('sha256');
  bytes = 0;
  override _transform(chunk: Buffer, _e: BufferEncoding, cb: TransformCallback) {
    this.hash.update(chunk);
    this.bytes += chunk.length;
    cb(null, chunk);
  }
}

type Line =
  | { t: 'tenant'; d: Document }
  | { t: 'doc'; c: string; d: Document }
  | { t: 'blob'; key: string; attachmentId: string; i: number; data: Binary; contentType: string }
  | { t: 'end'; counts: Record<string, number> };

/**
 * Encrypted backups and verified restore (docs/compliance.md → Backups).
 *
 * A backup is every document of the workspace (and its file bytes) as EJSON lines, gzip-ed and
 * sealed in 1 MiB AES-256-GCM chunks with the workspace's data key, stored in the
 * `compliance_backups` GridFS bucket. Incremental backups carry messages changed since the
 * previous backup (by conversation change sequence), new append-only records, new files and a
 * fresh copy of everything else. Restore brings back what is missing with its original ids,
 * timestamps and order; it never overwrites what exists now.
 */
@Injectable()
export class BackupsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('ComplianceBackups');
  private readonly bucket: GridFSBucket;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly vault: KeyVault,
    private readonly access: ComplianceAccess,
    private readonly audit: AuditService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.bucket = new GridFSBucket(db.raw, { bucketName: 'compliance_backups' });
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(
      () => void runJob('compliance.scheduled', () => this.scheduled()),
      HOUR,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  toApi(b: BackupDoc): ComplianceBackup {
    return {
      id: b._id,
      kind: b.kind,
      baseId: b.baseId,
      status: b.status,
      startedAt: b.startedAt.toISOString(),
      finishedAt: b.finishedAt?.toISOString() ?? null,
      trigger: b.trigger,
      startedBy: b.startedBy,
      keyVersion: b.keyVersion,
      sizeBytes: b.sizeBytes,
      sha256: b.sha256,
      counts: b.counts,
      verifiedAt: b.verifiedAt?.toISOString() ?? null,
      verifyResult: b.verifyResult,
      verifyError: b.verifyError,
      expiresAt: b.expiresAt.toISOString(),
      error: b.error,
    };
  }

  async list(ctx: TenantContext) {
    await this.access.assert(ctx, 'compliance.view');
    const rows = await complianceStore(this.db, ctx.tenantId)
      .backups.find({}, { sort: { startedAt: -1 }, limit: 200 })
      .toArray();
    return rows.map((b) => this.toApi(b));
  }

  async runNow(ctx: TenantContext, kind: BackupKind, ip: string | null) {
    await this.access.assert(ctx, 'compliance.backups');
    const b = await this.run(ctx.tenantId, kind, 'manual', ctx.userId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.backup_run',
      target: { type: 'backup', id: b._id },
      ip,
      metadata: { kind: b.kind, status: b.status, sizeBytes: b.sizeBytes },
    });
    return this.toApi(b);
  }

  /** Every hour: each workspace gets the backup its policy says is due. */
  async scheduled(now = new Date()) {
    const tenants = await this.db.tenants
      .find({ 'deletion.purgingAt': null }, { projection: { _id: 1 } })
      .toArray();
    for (const t of tenants) {
      try {
        const p = await this.access.policy(t._id);
        if (!p.backupsEnabled) continue;
        const store = complianceStore(this.db, t._id);
        const lastFull = await store.backups.findOne(
          { kind: 'full', status: 'ready' },
          { sort: { startedAt: -1 } },
        );
        const last = await store.backups.findOne({ status: 'ready' }, { sort: { startedAt: -1 } });
        if (
          !lastFull ||
          now.getTime() - lastFull.startedAt.getTime() >= p.fullBackupEveryDays * DAY - HOUR
        )
          await this.run(t._id, 'full', 'schedule', null);
        else if (
          p.incrementalEveryHours > 0 &&
          last &&
          now.getTime() - last.startedAt.getTime() >= p.incrementalEveryHours * HOUR - 5 * 60_000
        )
          await this.run(t._id, 'incremental', 'schedule', null);
      } catch (e) {
        this.log.warn(`backup ${t._id}: ${(e as Error).message}`);
      }
    }
  }

  private async tenantCollections(): Promise<string[]> {
    const names = (await this.db.raw.listCollections({}, { nameOnly: true }).toArray()).map(
      (c) => c.name,
    );
    return names
      .filter(
        (n) =>
          !n.startsWith('system.') && !n.includes('.') && !n.startsWith('_') && !EXCLUDE.has(n),
      )
      .sort();
  }

  /** Makes one backup. Returns its record (status ready or failed). */
  async run(
    tenantId: string,
    kind: BackupKind,
    trigger: 'schedule' | 'manual',
    by: string | null,
  ): Promise<BackupDoc> {
    return withLock(
      this.redis,
      `lock:backup:${tenantId}`,
      async () => {
        const store = complianceStore(this.db, tenantId);
        const policy = await this.access.policy(tenantId);
        let base: BackupDoc | null = null;
        if (kind === 'incremental') {
          base = await store.backups.findOne({ status: 'ready' }, { sort: { startedAt: -1 } });
          if (!base) kind = 'full';
        }
        const started = new Date();
        const id = newId();
        const fileKey = `${tenantId}/${id}.sce`;
        const doc = await store.backups.insertOne({
          _id: id,
          kind,
          baseId: base?._id ?? null,
          status: 'running',
          trigger,
          startedBy: by,
          startedAt: started,
          finishedAt: null,
          keyVersion: await this.vault.activeVersion(tenantId),
          fileKey,
          sizeBytes: 0,
          sha256: null,
          plainSha256: null,
          counts: {},
          cursors: {},
          since: started,
          verifiedAt: null,
          verifyResult: null,
          verifyError: null,
          expiresAt: new Date(started.getTime() + policy.backupDays * DAY),
          error: null,
        });
        try {
          const counts: Record<string, number> = {};
          const cursors: Record<string, number> = {};
          const since = base?.since ?? null;
          const sinceId = since
            ? ObjectId.createFromTime(Math.floor(since.getTime() / 1000) - 1).toHexString()
            : null;
          const self = this;
          async function* lines(): AsyncGenerator<Line> {
            const tenant = await self.db.tenants.findOne({ _id: tenantId });
            if (tenant) yield { t: 'tenant', d: tenant };
            for (const c of await self.tenantCollections()) {
              const col = self.db.raw.collection(c);
              if (c === 'messages') {
                for await (const conv of self.db.raw
                  .collection('conversations')
                  .find({ tenantId }, { projection: { _id: 1, lastChangeSequence: 1 } })) {
                  const from = base?.cursors?.[String(conv._id)] ?? 0;
                  cursors[String(conv._id)] =
                    (conv as { lastChangeSequence?: number }).lastChangeSequence ?? 0;
                  if (from >= cursors[String(conv._id)]!) continue;
                  for await (const d of col.find(
                    { tenantId, conversationId: conv._id, changeSequence: { $gt: from } },
                    { sort: { changeSequence: 1 } },
                  )) {
                    counts[c] = (counts[c] ?? 0) + 1;
                    yield { t: 'doc', c, d };
                  }
                }
                continue;
              }
              const f: Document = { tenantId };
              if (sinceId && APPEND_ONLY.has(c)) f._id = { $gt: sinceId };
              for await (const d of col.find(f)) {
                counts[c] = (counts[c] ?? 0) + 1;
                yield { t: 'doc', c, d };
              }
            }
            // File bytes of attachments (new ones only in an incremental backup).
            const af: Document = { tenantId, status: 'ready', storageKey: { $ne: null } };
            if (since) af.completedAt = { $gte: since };
            for await (const a of self.db.raw.collection('attachments').find(af)) {
              let i = 0;
              try {
                for await (const chunk of self.storage.get(
                  String(a.storageKey),
                ) as AsyncIterable<Buffer>) {
                  yield {
                    t: 'blob',
                    key: String(a.storageKey),
                    attachmentId: String(a._id),
                    i: i++,
                    data: new Binary(chunk),
                    contentType: String(a.mimeType ?? 'application/octet-stream'),
                  };
                }
                counts['files'] = (counts['files'] ?? 0) + 1;
              } catch {
                counts['files_missing'] = (counts['files_missing'] ?? 0) + 1;
              }
            }
            yield { t: 'end', counts: { ...counts } };
          }
          const plainMeter = new Meter();
          const encMeter = new Meter();
          const { keyVersion, stream: seal } = await this.vault.sealStream(
            tenantId,
            `backup:${id}`,
          );
          const up = this.bucket.openUploadStream(fileKey, {
            metadata: {
              tenantId,
              backupId: id,
              kind,
              keyVersion,
              baseId: base?._id ?? null,
              startedAt: started,
            },
          });
          const src = Readable.from(
            (async function* () {
              for await (const l of lines())
                yield EJSON.stringify(l as Document, { relaxed: false }) + '\n';
            })(),
          );
          await pipeline(src, plainMeter, createGzip(), seal, encMeter, up);
          const ready = {
            status: 'ready' as const,
            finishedAt: new Date(),
            keyVersion,
            sizeBytes: encMeter.bytes,
            sha256: encMeter.hash.digest('hex'),
            plainSha256: plainMeter.hash.digest('hex'),
            counts,
            cursors,
          };
          await store.backups.updateOne({ _id: id }, { $set: ready });
          await this.access.changed(tenantId, 'backups');
          const out = { ...doc, ...ready };
          // Prove it can be read back.
          await this.verify(tenantId, id).catch(() => undefined);
          return (await store.backups.findOne({ _id: id })) ?? out;
        } catch (e) {
          const error = (e as Error).message;
          this.log.warn(`backup ${tenantId} failed: ${error}`);
          await store.backups.updateOne(
            { _id: id },
            { $set: { status: 'failed', finishedAt: new Date(), error } },
          );
          await this.deleteFile(fileKey);
          await this.access.changed(tenantId, 'backups');
          return { ...doc, status: 'failed', error };
        }
      },
      { ttlMs: 30 * 60_000, waitMs: 5_000 },
    );
  }

  private async deleteFile(fileKey: string) {
    for await (const f of this.bucket.find({ filename: fileKey }))
      await this.bucket.delete(f._id).catch(() => undefined);
  }

  /** Reads a backup back: decrypts, unzips, parses and re-hashes every line. */
  private async *readLines(tenantId: string, b: BackupDoc): AsyncGenerator<Line> {
    if (!b.fileKey) throw new Error('Backup has no file');
    const plain = new PassThrough();
    const p = pipeline(
      this.bucket.openDownloadStreamByName(b.fileKey),
      this.vault.openStream(tenantId, `backup:${b._id}`),
      createGunzip(),
      plain,
    );
    let err: unknown = null;
    p.catch((e) => {
      err = e;
      plain.destroy(e as Error);
    });
    const rl = createInterface({ input: plain, crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line) continue;
      yield EJSON.parse(line, { relaxed: false }) as Line;
    }
    await p.catch(() => undefined);
    if (err) throw err;
  }

  async verify(tenantId: string, backupId: string) {
    const store = complianceStore(this.db, tenantId);
    const b = await store.backups.findOne({ _id: backupId });
    if (!b) throw notFound('Backup');
    try {
      const hash = createHash('sha256');
      const counts: Record<string, number> = {};
      let end: Record<string, number> | null = null;
      for await (const l of this.readLines(tenantId, b)) {
        hash.update(EJSON.stringify(l as Document, { relaxed: false }) + '\n');
        if (l.t === 'doc') counts[l.c] = (counts[l.c] ?? 0) + 1;
        if (l.t === 'blob' && l.i === 0) counts['files'] = (counts['files'] ?? 0) + 1;
        if (l.t === 'end') end = l.counts;
      }
      if (!end) throw new Error('The backup is incomplete (no end marker)');
      if (b.plainSha256 && hash.digest('hex') !== b.plainSha256)
        throw new Error('Contents do not match the recorded hash');
      for (const [k, v] of Object.entries(b.counts)) {
        if (k === 'files_missing') continue;
        if ((counts[k] ?? 0) !== v)
          throw new Error(`${k}: expected ${v} records, found ${counts[k] ?? 0}`);
      }
      await store.backups.updateOne(
        { _id: backupId },
        { $set: { verifiedAt: new Date(), verifyResult: 'ok', verifyError: null } },
      );
    } catch (e) {
      await store.backups.updateOne(
        { _id: backupId },
        {
          $set: {
            verifiedAt: new Date(),
            verifyResult: 'failed',
            verifyError: (e as Error).message,
          },
        },
      );
    }
    await this.access.changed(tenantId, 'backups');
    return this.toApi((await store.backups.findOne({ _id: backupId }))!);
  }

  async verifyAs(ctx: TenantContext, backupId: string, ip: string | null) {
    await this.access.assert(ctx, 'compliance.backups');
    const r = await this.verify(ctx.tenantId, backupId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.backup_verified',
      target: { type: 'backup', id: backupId },
      ip,
      metadata: { result: r.verifyResult, error: r.verifyError },
    });
    return r;
  }

  /** The chain a restore replays: the newest full backup at or before `target`, then its incrementals. */
  private async chainFor(tenantId: string, target: BackupDoc): Promise<BackupDoc[]> {
    const store = complianceStore(this.db, tenantId);
    const chain: BackupDoc[] = [target];
    let cur = target;
    while (cur.kind === 'incremental' && cur.baseId) {
      const b = await store.backups.findOne({ _id: cur.baseId, status: 'ready' });
      if (!b) throw new AppError('CONFLICT', 'A backup this one builds on has expired or failed');
      chain.unshift(b);
      cur = b;
    }
    return chain;
  }

  /**
   * Restores from a backup chain. Only missing records come back, with their original ids,
   * timestamps, senders and order; anything that exists now is left alone. Restored messages
   * get new change numbers so every device syncs them, and keep their place in the conversation.
   */
  async restore(ctx: TenantContext, input: unknown, ip: string | null): Promise<RestoreResult> {
    await this.access.assert(ctx, 'compliance.backups');
    const body = parse(RestoreRequestSchema, input);
    const tenantId = ctx.tenantId;
    const store = complianceStore(this.db, tenantId);
    const target = await store.backups.findOne({ _id: body.backupId, status: 'ready' });
    if (!target) throw notFound('Backup');
    const chain = await this.chainFor(tenantId, target);
    const scope = body.conversationIds.length ? new Set(body.conversationIds) : null;
    const restored: Record<string, number> = {};
    const skipped: Record<string, number> = {};
    const seen = new Set<string>();
    const touched = new Map<string, string[]>(); // conversationId → restored message ids
    const blobsNeeded = new Set<string>();
    const blobsDone = new Set<string>();

    // Newest backup first: the newest copy of a record wins.
    for (const b of [...chain].reverse()) {
      // A file's chunks are contiguous in a backup: collect one file, write it, move on.
      let blob: { id: string; key: string; contentType: string; parts: Buffer[] } | null = null;
      const flush = async () => {
        if (!blob) return;
        const cur = blob;
        blob = null;
        await this.storage.put(cur.key, Readable.from(cur.parts), {
          tenantId,
          contentType: cur.contentType,
        });
        blobsDone.add(cur.id);
        restored['files'] = (restored['files'] ?? 0) + 1;
      };
      for await (const l of this.readLines(tenantId, b)) {
        if (l.t !== 'blob' || (blob && blob.id !== l.attachmentId)) await flush();
        if (l.t === 'doc') {
          const field = CONVERSATION_SCOPED[l.c];
          if (scope) {
            if (!field) continue;
            if (!scope.has(String(l.d[field]))) continue;
          }
          if (l.d.tenantId !== tenantId) continue; // never cross workspaces
          const k = `${l.c}:${String(l.d._id)}`;
          if (seen.has(k)) continue;
          seen.add(k);
          const col = this.db.raw.collection(l.c);
          if (await col.findOne({ _id: l.d._id, tenantId } as never, { projection: { _id: 1 } })) {
            skipped[l.c] = (skipped[l.c] ?? 0) + 1;
            continue;
          }
          try {
            await col.insertOne(l.d);
          } catch (e) {
            if ((e as { code?: number }).code === 11000) {
              skipped[l.c] = (skipped[l.c] ?? 0) + 1;
              continue;
            }
            throw e;
          }
          restored[l.c] = (restored[l.c] ?? 0) + 1;
          if (l.c === 'messages') {
            const cid = String(l.d.conversationId);
            touched.set(cid, [...(touched.get(cid) ?? []), String(l.d._id)]);
          }
          if (l.c === 'attachments' && l.d.storageKey) blobsNeeded.add(String(l.d._id));
          if (l.c === 'conversations')
            touched.set(String(l.d._id), touched.get(String(l.d._id)) ?? []);
        } else if (l.t === 'blob') {
          if (!blobsNeeded.has(l.attachmentId) || blobsDone.has(l.attachmentId)) continue;
          blob ??= { id: l.attachmentId, key: l.key, contentType: l.contentType, parts: [] };
          blob.parts.push(Buffer.from(l.data.buffer));
        }
      }
      await flush();
    }

    // Give restored messages fresh change numbers so every device's sync picks them up.
    for (const [cid, ids] of touched) {
      if (!ids.length) continue;
      await withLock(this.redis, `lock:seq:${tenantId}:${cid}`, async () => {
        const msgs = await this.db
          .for(tenantId)
          .messages.find(
            { _id: { $in: ids } },
            { sort: { serverSequence: 1 }, projection: { _id: 1, changeSequence: 1 } },
          )
          .toArray();
        const conv = await this.db
          .for(tenantId)
          .conversations.findOneAndUpdate(
            { _id: cid },
            { $inc: { lastChangeSequence: msgs.length } },
            { returnDocument: 'after', projection: { lastChangeSequence: 1 } },
          );
        if (!conv) return;
        let next = conv.lastChangeSequence - msgs.length;
        for (const m of msgs) {
          next++;
          await this.db
            .for(tenantId)
            .messages.updateOne({ _id: m._id }, { $set: { changeSequence: next } });
        }
      });
      nudgeArchive(this.redis, tenantId, cid);
    }

    const r = await store.restores.insertOne({
      backupId: target._id,
      chain: chain.map((b) => b._id),
      conversationIds: body.conversationIds,
      reason: body.reason,
      by: ctx.userId,
      at: new Date(),
      restored,
      skippedExisting: skipped,
    });
    await this.audit.record({
      tenantId,
      actorId: ctx.userId,
      action: 'compliance.restore',
      target: { type: 'backup', id: target._id },
      ip,
      metadata: {
        reason: body.reason,
        conversationIds: body.conversationIds,
        restored,
        skippedExisting: skipped,
      },
    });
    await this.access.changed(tenantId, 'backups');
    return {
      id: r._id,
      backupId: target._id,
      chain: r.chain,
      restored,
      skippedExisting: skipped,
      conversationIds: body.conversationIds,
      at: r.at.toISOString(),
    };
  }

  async recovery(tenantId: string) {
    const store = complianceStore(this.db, tenantId);
    const [last, n] = await Promise.all([
      store.restores.findOne({}, { sort: { at: -1 } }),
      store.restores.countDocuments({}),
    ]);
    return { last, n };
  }

  /** Retention: deletes expired backups (never the base of a backup that is still kept). */
  async expire(now = new Date()): Promise<number> {
    const g = complianceGlobal(this.db);
    let n = 0;
    for await (const b of g.backupsAll.find({ expiresAt: { $lte: now } })) {
      const dependent = await g.backupsAll.countDocuments(
        { tenantId: b.tenantId, baseId: b._id, expiresAt: { $gt: now } },
        { limit: 1 },
      );
      if (dependent) continue;
      if (b.fileKey) await this.deleteFile(b.fileKey);
      await g.backupsAll.deleteOne({ _id: b._id });
      n++;
    }
    return n;
  }
}
