import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { PlatformAudit } from './platform-audit.service.js';
import { KeyVault } from '../compliance/key-vault.service.js';
import { Incidents } from '../security/incidents.service.js';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { runJob } from '../health/jobs.js';

const HOUR = 3_600_000;
/** Collections without a tenantId (or that outlive organizations). Everything else is erased. */
const GLOBAL = new Set([
  'tenants',
  'billing_plans',
  'platform_admins',
  'platform_audit',
  'platform_settings',
  'email_settings',
  'platform_health_hours',
  'platform_health_days',
  'platform_health_recent',
  'platform_health_alerts',
  'platform_announcements',
  'platform_config_drafts',
  'platform_config_versions',
  'occasion_themes',
  '_migrations',
  'attachment_files.files',
  'attachment_files.chunks',
  // Security & Compliance (docs/compliance.md): backups outlive the workspace for disaster
  // recovery until they expire; then the workspace's keys are destroyed (crypto-shredding).
  'compliance_backup_runs',
  'compliance_backups.files',
  'compliance_backups.chunks',
  'compliance_blobs.files',
  'compliance_blobs.chunks',
  'evidence_packages.files',
  'evidence_packages.chunks',
  'legal_requests',
  'platform_legal_grants',
]);

/**
 * Erases organizations whose scheduled deletion is due (docs/console-admin.md): every
 * document that carries the organization's tenantId, its stored files, then the
 * organization itself. One replica claims each organization, so two never erase the same one.
 */
@Injectable()
export class OrgPurgeWorker implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('OrgPurge');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    private readonly vault: KeyVault,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly security: Incidents,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('platform.run', () => this.run()), HOUR);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Erases every organization due by `now`. Returns their ids. */
  async run(now = new Date()): Promise<string[]> {
    const done: string[] = [];
    for (;;) {
      const t = await this.db.tenants.findOneAndUpdate(
        {
          'deletion.scheduledFor': { $lte: now },
          kind: { $nin: ['network', 'console'] },
          mergedInto: null,
          $or: [
            { 'deletion.purgingAt': null },
            { 'deletion.purgingAt': { $lt: new Date(Date.now() - 6 * HOUR) } },
          ],
        },
        { $set: { 'deletion.purgingAt': new Date() } },
        { returnDocument: 'after' },
      );
      if (!t) return done;
      // A legal hold stops the erase: the data must be preserved until the hold is released.
      if (
        await this.db.raw
          .collection('legal_holds')
          .countDocuments({ tenantId: t._id, status: 'active' }, { limit: 1 })
      ) {
        await this.db.tenants.updateOne(
          { _id: t._id },
          {
            $set: {
              'deletion.scheduledFor': new Date(now.getTime() + 24 * HOUR),
              'deletion.purgingAt': null,
            },
          },
        );
        await this.audit.record({
          ctx: null,
          action: 'platform.org_purge_held',
          tenantId: t._id,
          target: { type: 'tenant', id: t._id, label: t.name },
          metadata: { orgName: t.name, reason: 'Active legal hold' },
        });
        continue;
      }
      await this.erase(t._id);
      await this.scheduleKeyDestruction(t._id);
      await this.audit.record({
        ctx: null,
        action: 'platform.org_purged',
        tenantId: t._id,
        target: { type: 'tenant', id: t._id, label: t.name },
        metadata: { orgName: t.name, slug: t.slug },
      });
      this.realtime.toPlatform('platform:changed', { area: 'orgs', tenantId: t._id });
      this.log.log(`Erased organization ${t.slug}`);
      done.push(t._id);
    }
  }

  /** Keys are destroyed once the workspace's last backup has expired (compliance/retention). */
  private async scheduleKeyDestruction(tenantId: string) {
    const last = await this.db.raw
      .collection<{ expiresAt: Date }>('compliance_backup_runs')
      .findOne({ tenantId }, { sort: { expiresAt: -1 }, projection: { expiresAt: 1 } });
    await this.vault
      .scheduleDestroy(tenantId, last?.expiresAt ?? new Date())
      .catch((e) => this.log.warn(`key destruction for ${tenantId}: ${(e as Error).message}`));
  }

  /** Everything of one organization. Also undoes one whose setup failed halfway (master/). */
  async erase(tenantId: string) {
    const raw = this.db.raw;
    const files = raw.collection<{ _id: unknown }>('attachment_files.files');
    const ids = (
      await files.find({ 'metadata.tenantId': tenantId }, { projection: { _id: 1 } }).toArray()
    ).map((f) => f._id);
    for (let i = 0; i < ids.length; i += 500) {
      const batch = ids.slice(i, i + 500);
      await raw.collection('attachment_files.chunks').deleteMany({ files_id: { $in: batch } });
      await files.deleteMany({ _id: { $in: batch } });
    }
    // The workspace's folder in the folder store (docs/storage-quotas.md).
    await this.storage.purgeTenant?.(tenantId);
    await this.security.purgeTenant(tenantId);
    const names = (await raw.listCollections({}, { nameOnly: true }).toArray())
      .map((c) => c.name)
      .filter((n) => !GLOBAL.has(n) && !n.startsWith('system.'));
    for (const n of names) await raw.collection(n).deleteMany({ tenantId });
    await this.db.platformAdmins.deleteMany({ tenantId });
    // Organizations that became part of this one: its older files are in their folders.
    for (const t of await this.db.tenants.find({ mergedInto: tenantId }).toArray())
      await this.erase(t._id);
    await this.db.tenants.deleteOne({ _id: tenantId });
  }
}
