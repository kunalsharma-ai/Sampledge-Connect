import { archivedOrgIds } from '../platform/archived-orgs.js';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { storageKindOf, type StorageKind } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { AttachmentDoc, StoragePolicyDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { diskKeyFor, filesDir, onContainerLayer } from '../attachments/disk-storage.js';
import { AuditService } from '../audit/audit.service.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { LegalHoldsService } from '../compliance/holds.service.js';
import { StorageQuotaService } from './storage-quota.service.js';
import { StorageService } from './storage.service.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const BATCH = 500;

/**
 * Background storage work (docs/storage-quotas.md), one replica at a time (Redis lock):
 * - retention: deletes files older than a workspace's retention (off by default), never held files;
 * - sweep: removes bytes of files other features marked deleted without freeing them;
 * - move: relocates files still in MongoDB (GridFS) into the folder store;
 * - recount: nightly, rebuilds every person's total from the files themselves.
 */
@Injectable()
export class StorageJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Storage');
  private timer: NodeJS.Timeout | null = null;
  private lastRecount = 0;
  /** Production files folder outside any volume: files there vanish with the container. */
  private unsafeFolder = false;

  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly quota: StorageQuotaService,
    private readonly files: StorageService,
    private readonly holds: LegalHoldsService,
    private readonly audit: AuditService,
    private readonly attachments: AttachmentsService,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    void this.checkFolder();
    this.timer = setInterval(() => void this.tick(), 10 * MIN);
    this.timer.unref();
    setTimeout(() => void this.tick(), 30_000).unref();
  }

  /**
   * Uploaded files live in FILES_DIR (docs/storage-quotas.md). In production it must be a
   * mounted volume (`files-data:/data/files` in the compose files). If it isn't, every file
   * uploaded since the last container update is lost on the next one, which shows up as black
   * photos and videos in the Feed and chats. Say so loudly, and never move files out of
   * MongoDB (their only safe copy) into a folder that won't survive.
   */
  private async checkFolder() {
    if (this.storage.primary !== 'disk' || this.cfg.NODE_ENV !== 'production') return;
    const dir = filesDir(this.cfg);
    if (!(await onContainerLayer(dir))) return;
    this.unsafeFolder = true;
    this.log.error(
      `Uploaded files are kept in ${dir}, which is NOT a mounted volume: they are lost whenever ` +
        `this container is recreated. Mount a volume there (files-data:/data/files in ` +
        `docker-compose.prod.yml). Moving old files out of MongoDB is paused until then.`,
    );
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    const ok = await this.redis.set('storage:jobs:lock', '1', 'EX', 9 * 60, 'NX').catch(() => null);
    if (!ok) return;
    try {
      await this.sweepDeleted();
      await this.attachments.sweepSpool();
      await this.moveFromGridFs();
      if (Date.now() - this.lastRecount > HOUR) await this.runRetention();
      if (Date.now() - this.lastRecount > DAY) {
        await this.recountAll();
        this.lastRecount = Date.now();
      }
    } catch (e) {
      this.log.warn(`storage jobs: ${(e as Error).message}`);
    } finally {
      await this.redis.del('storage:jobs:lock').catch(() => undefined);
    }
  }

  /** Deletes files past each workspace's retention. Returns how many. */
  async runRetention(now = new Date()): Promise<number> {
    const policies = await this.db.raw
      .collection<StoragePolicyDoc>('storage_policies')
      .find({ 'retention.enabled': true })
      .toArray();
    let total = 0;
    const archived = await archivedOrgIds(this.db.raw);
    for (const p of policies) {
      if (archived.has(p.tenantId)) continue;
      if (await this.quota.isPersonal(p.tenantId)) continue;
      const kinds = new Set<StorageKind>(p.retention.kinds ?? []);
      const before = new Date(now.getTime() - p.retention.days * DAY);
      const rows = await this.db
        .for(p.tenantId)
        .attachments.find(
          {
            status: 'ready',
            deletedAt: null,
            storageKey: { $ne: null },
            createdAt: { $lt: before },
            // Kept on purpose: files people put in their Vault and their notes never age out.
            conversationId: { $not: /^(vault|kh):/ },
          },
          { sort: { createdAt: 1 }, limit: BATCH },
        )
        .toArray();
      const scopes = await this.holds.activeScopes(p.tenantId).catch(() => []);
      let n = 0;
      let bytes = 0;
      for (const a of rows) {
        if (kinds.size && !kinds.has(storageKindOf(a))) continue;
        if (
          LegalHoldsService.covers(scopes, {
            conversationId: a.conversationId,
            occurredAt: a.createdAt,
            kind: 'message',
          })
        )
          continue;
        await this.files.eraseFile(p.tenantId, a, null);
        n++;
        bytes += a.copyOf ? 0 : a.sizeBytes;
      }
      if (n)
        await this.audit.record({
          tenantId: p.tenantId,
          actorId: null,
          action: 'storage.retention_deleted',
          metadata: { files: n, bytes, days: p.retention.days },
        });
      total += n;
    }
    return total;
  }

  /** Files other features marked deleted (status media, post media) whose bytes are still kept. */
  async sweepDeleted(limit = BATCH): Promise<number> {
    const rows = await this.db.raw
      .collection<AttachmentDoc>('attachments')
      .find({ deletedAt: { $ne: null }, storageKey: { $ne: null } }, { limit })
      .toArray();
    for (const a of rows) {
      const t = this.db.for(a.tenantId);
      const r = await t.attachments.updateOne(
        { _id: a._id, storageKey: a.storageKey },
        { $set: { storageKey: null } },
      );
      if (!r.modifiedCount) continue;
      if (a.status === 'ready' && !a.copyOf)
        await this.quota.removed(a.tenantId, a.uploaderId, a.sizeBytes);
      const shared = await t.attachments.countDocuments({
        storageKey: a.storageKey,
        deletedAt: null,
      });
      if (!shared) await this.storage.delete(a.storageKey!).catch(() => undefined);
    }
    return rows.length;
  }

  /** Moves files still in MongoDB into the folder store, a batch at a time. */
  async moveFromGridFs(limit = 200): Promise<number> {
    if (this.storage.primary !== 'disk' || !this.storage.relocate || this.unsafeFolder) return 0;
    const col = this.db.raw.collection<AttachmentDoc>('attachments');
    const rows = await col
      .find(
        {
          status: 'ready',
          deletedAt: null,
          storageKey: { $type: 'string', $not: /^(fs|nc):/ },
          $or: [{ copyOf: null }, { copyOf: { $exists: false } }],
        },
        { limit, sort: { createdAt: 1 } },
      )
      .toArray();
    let moved = 0;
    for (const a of rows) {
      const old = a.storageKey!;
      const next = diskKeyFor({
        tenantId: a.tenantId,
        userId: a.uploaderId,
        attachmentId: a._id,
        mimeType: a.mimeType,
        recording: a.recording ?? null,
        conversationId: a.conversationId,
        at: a.createdAt,
      });
      try {
        const bytes = await this.storage.relocate(old, next);
        if (bytes !== (a.storedBytes ?? a.sizeBytes)) throw new Error('size changed while moving');
        // The original and every forwarded copy point at the same bytes.
        await col.updateMany(
          { tenantId: a.tenantId, storageKey: old },
          { $set: { storageKey: next, 'storage.backend': 'disk' } },
        );
        await this.storage.dropLegacy?.(old);
        moved++;
      } catch (e) {
        await this.storage.delete(next).catch(() => undefined);
        this.log.warn(`could not move ${a._id} to the folder store: ${(e as Error).message}`);
      }
    }
    if (moved) this.log.log(`Moved ${moved} files from MongoDB to the folder store`);
    return moved;
  }

  async recountAll(): Promise<void> {
    const tenants = await this.db.raw.collection('attachments').distinct('tenantId');
    for (const t of tenants as string[]) await this.quota.recount(t);
  }
}
