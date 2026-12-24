import { archivedOrgIds } from '../platform/archived-orgs.js';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { ComplianceAccess } from './access.service.js';
import { ArchiveService } from './archive.service.js';
import { BackupsService } from './backups.service.js';
import { EvidenceService } from './evidence.service.js';
import { LegalHoldsService } from './holds.service.js';
import { KeyVault } from './key-vault.service.js';
import { complianceStore } from './store.js';
import { runJob } from '../health/jobs.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;

/**
 * Retention (docs/compliance.md → Retention). Hourly: archived message versions older than
 * the workspace's archive period are deleted unless a legal hold covers them; expired backups
 * and evidence packs are deleted; preserved files follow the holds; keys of erased workspaces
 * are destroyed once their backups are gone (crypto-shredding).
 *
 * The archive is pruned from the oldest end of each conversation's chain only, and stops at the
 * first entry it must keep, so what remains is still one verifiable chain.
 */
@Injectable()
export class RetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('ComplianceRetention');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly access: ComplianceAccess,
    private readonly archive: ArchiveService,
    private readonly holds: LegalHoldsService,
    private readonly backups: BackupsService,
    private readonly evidence: EvidenceService,
    private readonly vault: KeyVault,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('compliance.run', () => this.run()), HOUR);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async run(now = new Date()) {
    const out = { archive: 0, backups: 0, exports: 0, keys: 0, preserved: 0, blobsReleased: 0 };
    const closed = await archivedOrgIds(this.db.raw);
    for (const t of await this.archive.tenantsWithArchive()) {
      if (closed.has(t)) continue;
      try {
        out.archive += await this.pruneArchive(t, now);
      } catch (e) {
        this.log.warn(`prune ${t}: ${(e as Error).message}`);
      }
    }
    out.backups = await this.backups.expire(now);
    out.exports = await this.evidence.expire(now);
    const onHold = new Set(await this.holds.tenantsOnHold());
    for (const t of onHold) out.preserved += await this.holds.preserveAttachments(t).catch(() => 0);
    const withBlobs: string[] = await this.db.raw
      .collection('compliance_blobs.files')
      .distinct('metadata.tenantId');
    for (const t of withBlobs)
      out.blobsReleased += await this.holds.releaseUnneededBlobs(t).catch(() => 0);
    out.keys = (await this.vault.destroyDue(now)).length;
    return out;
  }

  /** Deletes archived versions past retention from the start of each chain, skipping held ones. */
  async pruneArchive(tenantId: string, now = new Date()): Promise<number> {
    const policy = await this.access.policy(tenantId);
    const cutoff = new Date(now.getTime() - policy.archiveDays * DAY);
    const scopes = await this.holds.activeScopes(tenantId);
    const store = complianceStore(this.db, tenantId);
    let removed = 0;
    for await (const st of store.archiveState.find({})) {
      const doomed: string[] = [];
      let last: { seq: number; hash: string } | null = null;
      const cur = store.archive.find(
        { conversationId: st.conversationId },
        {
          sort: { seq: 1 },
          projection: {
            _id: 1,
            seq: 1,
            hash: 1,
            occurredAt: 1,
            capturedAt: 1,
            kind: 1,
            conversationId: 1,
          },
        },
      );
      for await (const e of cur) {
        const at = e.kind === 'message' ? e.occurredAt : e.capturedAt;
        // Keep the newest entry so the chain always has a head to link from.
        if (at >= cutoff || e.seq >= st.seq || LegalHoldsService.covers(scopes, e)) break;
        doomed.push(e._id);
        last = { seq: e.seq, hash: e.hash };
        if (doomed.length >= 5000) break;
      }
      if (!last) continue;
      await store.archiveState.updateOne(
        { conversationId: st.conversationId },
        {
          $set: { prunedThroughSeq: last.seq, prunedThroughHash: last.hash, updatedAt: new Date() },
        },
      );
      const r = await store.archive.deleteMany({ _id: { $in: doomed } });
      removed += r.deletedCount;
    }
    if (removed)
      await this.audit.record({
        tenantId,
        actorId: null,
        action: 'compliance.retention_pruned',
        metadata: {
          archiveVersions: removed,
          olderThan: cutoff.toISOString(),
          archiveDays: policy.archiveDays,
        },
      });
    return removed;
  }
}
