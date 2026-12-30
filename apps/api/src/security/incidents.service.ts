import { randomInt } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  SECURITY_FINDINGS,
  type LinkReportReason,
  type SecurityFindingCode,
  type SecurityIncidentStatus,
  type SecurityLevel,
} from '@sampledge/contracts';
import { filesDir } from '../attachments/disk-storage.js';
import { AuditService } from '../audit/audit.service.js';
import { KeyVault } from '../compliance/key-vault.service.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { encryptSecret } from '../integration-settings/cipher.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import type { Sender } from './security-gate.service.js';
import { securityStore, type IncidentDoc } from './store.js';

const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newRef = () =>
  `SEC-${Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('')}`;
/** Files without a workspace (appeals of locked accounts) are sealed with the platform's own key. */
const PLATFORM_KEY = 'security-platform';
const OPEN: SecurityIncidentStatus[] = ['held', 'blocked', 'escalated', 'warned'];
const HISTORY = 60;

export interface NewIncident {
  who: Sender;
  /** In words: "Group chat · Field team". */
  going: string;
  conversationId: string | null;
  attachmentId: string | null;
  key: string;
  subject: 'file' | 'link';
  level: SecurityLevel;
  findings: SecurityFindingCode[];
  file?: IncidentDoc['file'];
  link?: { address: string; endsAt: string | null };
  scanner: IncidentDoc['scanner'];
  messageRef?: string | null;
  /** What happened, in the history. */
  did?: string;
  /** What a person said about it. */
  report?: { by: string; reason: LinkReportReason; note: string };
  /** The file, for the quarantine. */
  bytes?: () => Readable;
  keepDays: number;
  reportedBy?: string;
}

/** Records of stopped files and links, and the encrypted quarantine (docs/security.md). */
@Injectable()
export class Incidents {
  private readonly log = new Logger('SecurityIncidents');
  private readonly listeners: ((i: IncidentDoc) => void)[] = [];

  constructor(
    private readonly db: TenantDb,
    private readonly vault: KeyVault,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private get col() {
    return securityStore(this.db).incidents;
  }
  /** Told about every new incident that needs a person (held, or malware). */
  onNew(fn: (i: IncidentDoc) => void) {
    this.listeners.push(fn);
  }

  async record(n: NewIncident): Promise<IncidentDoc> {
    const at = new Date();
    // The same thing tried again joins its record instead of filling the queue.
    const again = await this.col.findOneAndUpdate(
      {
        key: n.key,
        tenantId: n.who.tenantId,
        userId: n.who.userId,
        level: n.level,
        status: { $in: OPEN },
      },
      {
        $push: {
          history: {
            $each: [
              {
                at,
                by: 'System',
                action: n.report ? 'Reported again' : 'Tried again',
                note: n.going,
              },
            ],
            $slice: -HISTORY,
          },
          ...(n.report ? { reports: { $each: [{ at, ...n.report }], $slice: -HISTORY } } : {}),
        },
      },
      { returnDocument: 'after' },
    );
    if (again) return again;

    const _id = newId();
    let quarantine: IncidentDoc['quarantine'] = null;
    if (n.bytes)
      quarantine = await this.lock(_id, n.who.tenantId, n.bytes(), n.keepDays).catch((e: Error) => {
        // Still blocked; only the copy for the reviewer is missing.
        this.log.error(`Quarantine of ${_id} failed: ${e.message}`);
        return null;
      });
    const worst = SECURITY_FINDINGS[n.findings[0] ?? 'reported'];
    const host = (address: string) => {
      try {
        return new URL(address).hostname || new URL(address).protocol;
      } catch {
        return '';
      }
    };
    const doc: IncidentDoc = {
      _id,
      ref: newRef(),
      at,
      subject: n.subject,
      level: n.level,
      status:
        n.level === 'low'
          ? 'warned'
          : n.level === 'high' || n.level === 'critical'
            ? 'blocked'
            : 'held',
      category: worst.category,
      findings: n.findings,
      tenantId: n.who.tenantId,
      userId: n.who.userId,
      key: n.key,
      destination: n.going,
      conversationId: n.conversationId,
      messageRef: n.messageRef ?? null,
      reports: n.report ? [{ at, ...n.report }] : [],
      file: n.file ?? null,
      link: n.link
        ? {
            sealed: encryptSecret(n.link.address),
            host: host(n.link.address),
            endsAt: n.link.endsAt ? host(n.link.endsAt) : null,
          }
        : null,
      scanner: n.scanner,
      quarantine,
      reportedBy: n.reportedBy ?? null,
      attachmentId: n.attachmentId,
      history: [
        {
          at,
          by: 'System',
          action: n.reportedBy
            ? 'Reported'
            : n.level === 'low'
              ? 'Warned the sender'
              : (n.did ?? 'Stopped before sending'),
          note: quarantine ? 'Locked in quarantine' : '',
        },
      ],
    };
    await this.col.insertOne(doc);
    if (doc.tenantId && doc.level !== 'low')
      await this.audit.record({
        tenantId: doc.tenantId,
        actorId: doc.userId,
        action: 'security.blocked',
        target: { type: 'security_incident', id: doc._id },
        metadata: {
          ref: doc.ref,
          level: doc.level,
          category: doc.category,
          ...(doc.file ? { fileName: doc.file.name } : { website: doc.link?.host }),
        },
      });
    if (doc.level !== 'low') {
      this.realtime.toPlatform('security:changed', { kind: 'queue' });
      for (const fn of this.listeners) fn(doc);
    }
    return doc;
  }

  // ─── quarantine: a folder of its own, encrypted, never served to anyone ────

  private path(id: string) {
    return join(filesDir(this.cfg), '.quarantine', id);
  }

  private async lock(id: string, tenantId: string | null, body: Readable, days: number) {
    const key = tenantId ?? PLATFORM_KEY;
    await mkdir(join(this.path(id), '..'), { recursive: true, mode: 0o700 });
    const { stream } = await this.vault.sealStream(key, `quarantine:${id}`);
    try {
      await pipeline(body, stream, createWriteStream(this.path(id), { mode: 0o600 }));
    } catch (e) {
      await rm(this.path(id), { force: true });
      throw e;
    }
    return { file: id, tenantId: key, until: new Date(Date.now() + days * 86_400_000) };
  }

  /** The bytes, only to scan them again. */
  open(q: NonNullable<IncidentDoc['quarantine']>): Readable {
    const out = this.vault.openStream(q.tenantId, `quarantine:${q.file}`);
    createReadStream(this.path(q.file))
      .on('error', (e) => out.destroy(e))
      .pipe(out);
    return out;
  }

  async drop(id: string) {
    await rm(this.path(id), { force: true });
    await this.col.updateOne({ _id: id }, { $set: { quarantine: null } });
  }

  /** Quarantined files past their time, and those of erased workspaces. */
  async sweep(now = new Date()): Promise<number> {
    const rows = await this.col
      .find({ 'quarantine.until': { $lt: now } }, { projection: { _id: 1 } })
      .limit(500)
      .toArray();
    for (const r of rows) await this.drop(r._id);
    return rows.length;
  }

  /** Records of links past their time. What still waits for a decision stays. */
  async forgetLinks(days: number, now = new Date()): Promise<number> {
    const r = await this.col.deleteMany({
      subject: 'link',
      at: { $lt: new Date(now.getTime() - days * 86_400_000) },
      status: { $nin: ['held', 'escalated'] },
    });
    return r.deletedCount;
  }

  async purgeTenant(tenantId: string) {
    for await (const r of this.col.find(
      { tenantId, quarantine: { $ne: null } },
      { projection: { _id: 1 } },
    ))
      await rm(this.path(r._id), { force: true });
    await this.col.deleteMany({ tenantId });
  }
}
