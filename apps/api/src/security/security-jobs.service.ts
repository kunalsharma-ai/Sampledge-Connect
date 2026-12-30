import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { SECURITY_FINDINGS, extensionOf } from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { AttachmentDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { Antivirus } from './antivirus.service.js';
import { Incidents } from './incidents.service.js';
import { SecurityGate, fileKey } from './security-gate.service.js';
import { SecuritySettings } from './security-settings.service.js';
import { securityStore } from './store.js';

const DAY = 86_400_000;
/** Delivered files are scanned again with new signatures for a week. */
const AGAIN_DAYS = 7;
const PER_RUN = 100;

/** Security work that waits for nobody (docs/security.md → In the background). */
@Injectable()
export class SecurityJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('SecurityJobs');
  private readonly timers: NodeJS.Timeout[] = [];
  constructor(
    private readonly db: TenantDb,
    private readonly gate: SecurityGate,
    private readonly antivirus: Antivirus,
    private readonly incidents: Incidents,
    private readonly settings: SecuritySettings,
    private readonly attachments: AttachmentsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const every = (ms: number, name: string, fn: () => Promise<unknown>) => {
      const t = setInterval(() => void runJob(name, fn), ms);
      t.unref();
      this.timers.push(t);
    };
    every(30_000, 'security.pending', () => this.retryWaiting());
    every(5 * 60_000, 'security.rescan', () => this.scanDelivered());
    every(60 * 60_000, 'security.quarantine', async () => {
      await this.incidents.sweep();
      await this.incidents.forgetLinks((await this.settings.platform()).links.keepDays);
    });
  }
  onModuleDestroy() {
    this.timers.forEach(clearInterval);
  }

  private get col() {
    return securityStore(this.db);
  }
  private readonly facts = (a: AttachmentDoc) => ({
    fileName: a.fileName,
    mimeType: a.mimeType,
    size: a.sizeBytes,
    sha256: a.sha256!,
  });

  /** Files whose scan couldn't finish: their answer is ready when the app asks again. */
  async retryWaiting(): Promise<void> {
    const rows = await this.col.pending
      .find({ nextAt: { $lte: new Date() } })
      .sort({ nextAt: 1 })
      .limit(PER_RUN)
      .toArray();
    for (const p of rows) {
      const a = await this.db
        .for(p.tenantId)
        .attachments.findOne({ _id: p._id, status: 'pending' });
      const level =
        a?.storageKey && a.sha256
          ? await this.gate.rescan(p.tenantId, this.facts(a), {
              open: (r) => this.attachments.openStored(a, r),
            })
          : 'gone';
      if (level !== 'pending') await this.col.pending.deleteOne({ _id: p._id });
      else
        await this.col.pending.updateOne(
          { _id: p._id },
          {
            $inc: { tries: 1 },
            // 30 s, 1 min, 2 min … at most 15 minutes apart.
            $set: { nextAt: new Date(Date.now() + Math.min(900_000, 30_000 * 2 ** p.tries)) },
          },
        );
    }
  }

  /** New signatures can recognise what was unknown yesterday: such a file is taken back. */
  async scanDelivered(): Promise<number> {
    const engine = this.antivirus.engine();
    if (!engine || !(await this.antivirus.required())) return 0;
    const policy = await this.settings.platform();
    const rows = await this.col.files
      .find({ at: { $gte: new Date(Date.now() - AGAIN_DAYS * DAY) }, engine: { $ne: engine } })
      .sort({ triedAt: 1, at: 1 })
      .limit(PER_RUN)
      .toArray();
    let found = 0;
    for (const v of rows) {
      const a = await this.db.raw
        .collection<AttachmentDoc>('attachments')
        .findOne({ sha256: v.sha256, status: 'ready', deletedAt: null });
      if (!a?.storageKey || extensionOf(a.fileName).slice(0, 12) !== v._id.split(':')[1]) {
        await this.col.files.deleteOne({ _id: v._id }); // nothing left to protect
        continue;
      }
      const level = await this.gate.rescan(null, this.facts(a), {
        open: (r) => this.attachments.openStored(a, r),
      });
      if (level === 'pending') {
        if (!(await this.antivirus.check()).online) return found; // the scanner is away: next time
        // Only this file fails: it tries again after the others.
        await this.col.files.updateOne({ _id: v._id }, { $set: { triedAt: new Date() } });
        continue;
      }
      if (level !== 'critical') continue;
      found++;
      const now = await this.col.files.findOne({ _id: v._id });
      const i = await this.incidents.record({
        who: { tenantId: a.tenantId, userId: a.uploaderId },
        going: 'Already delivered',
        conversationId: null,
        attachmentId: a._id,
        key: fileKey(v.sha256),
        subject: 'file',
        level,
        findings: ['malware'],
        file: {
          name: a.fileName,
          sizeBytes: a.sizeBytes,
          format: now?.format ?? v.format,
          mimeType: a.mimeType,
          sha256: v.sha256,
        },
        scanner: { name: 'ClamAV', result: now?.signature ?? SECURITY_FINDINGS.malware.text },
        bytes: () => this.attachments.openStored(a),
        keepDays: policy.quarantineDays,
      });
      const places = await this.attachments.recall(v.sha256, i.ref, null);
      this.log.warn(
        `${i.ref}: a delivered file is malware by today's signatures; taken back from ${places} places`,
      );
    }
    return found;
  }
}
