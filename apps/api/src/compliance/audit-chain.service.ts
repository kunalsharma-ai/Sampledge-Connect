import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AuditVerifyResult } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { AuditLogDoc } from '../database/documents.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { withLock } from '../redis/lock.js';
import { canonicalJson, sha256 } from './archive.service.js';
import { KeyVault } from './key-vault.service.js';
import { runJob } from '../health/jobs.js';

const GENESIS = '0'.repeat(64);
const ANCHOR_EVERY_MS = 60 * 60_000;

type Chained = AuditLogDoc & {
  sealed?: boolean;
  chainSeq?: number;
  prevHash?: string;
  hash?: string;
};

export function auditHash(e: Chained, seq: number, prevHash: string) {
  return sha256(
    [
      prevHash,
      seq,
      e._id,
      e.tenantId,
      e.actorId ?? '',
      e.action,
      canonicalJson(e.target ?? null),
      e.at.toISOString(),
      e.ip ?? '',
      canonicalJson(e.metadata ?? {}),
    ].join('|'),
  );
}

/**
 * Tamper-evident audit log (docs/compliance.md → Audit). Audit writes stay as fast as before;
 * a sealer links new entries into a per-workspace SHA-256 hash chain a few seconds later, in
 * the order they were written. Every hour the head of each chain is anchored, with an HMAC from
 * the master key, in the separate key store, so rewriting the whole chain is detectable too.
 */
@Injectable()
export class AuditChainService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('AuditChain');
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private lastAnchor = new Map<string, number>();

  constructor(
    private readonly db: TenantDb,
    private readonly vault: KeyVault,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('compliance.sealAll', () => this.sealAll()), 10_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private get col() {
    return this.db.raw.collection<Chained>('audit_logs');
  }

  async sealAll(): Promise<number> {
    if (this.busy) return 0;
    this.busy = true;
    try {
      // tenantId: $type lets the planner use the audit_unsealed index instead of reading the log.
      const tenants = await this.col.distinct('tenantId', {
        sealed: false,
        tenantId: { $type: 'string' },
      });
      let n = 0;
      for (const t of tenants) n += await this.seal(t);
      return n;
    } finally {
      this.busy = false;
    }
  }

  /** Links this workspace's unsealed entries onto its chain. */
  async seal(tenantId: string, force = false): Promise<number> {
    return withLock(
      this.redis,
      `lock:auditchain:${tenantId}`,
      async () => {
        const head = await this.col.findOne(
          { tenantId, sealed: true },
          { sort: { chainSeq: -1 }, projection: { chainSeq: 1, hash: 1 } },
        );
        let seq = head?.chainSeq ?? 0;
        let prev = head?.hash ?? GENESIS;
        let n = 0;
        for (;;) {
          const batch = await this.col
            .find({ tenantId, sealed: false }, { sort: { at: 1, _id: 1 }, limit: 1000 })
            .toArray();
          if (!batch.length) break;
          for (const e of batch) {
            seq += 1;
            const hash = auditHash(e, seq, prev);
            await this.col.updateOne(
              { _id: e._id, tenantId, sealed: false },
              { $set: { sealed: true, chainSeq: seq, prevHash: prev, hash } },
            );
            prev = hash;
            n++;
          }
        }
        const last = this.lastAnchor.get(tenantId) ?? 0;
        if (seq > 0 && (force || n > 0) && (force || Date.now() - last > ANCHOR_EVERY_MS)) {
          await this.vault.anchors.insertOne({
            _id: newId(),
            tenantId,
            seq,
            hash: prev,
            at: new Date(),
            mac: this.vault.anchorMac(tenantId, seq, prev),
          });
          this.lastAnchor.set(tenantId, Date.now());
        }
        return n;
      },
      { ttlMs: 60_000, waitMs: 30_000 },
    );
  }

  /** Recomputes the whole chain, and checks it against the newest anchor. */
  async verify(tenantId: string): Promise<AuditVerifyResult> {
    let checked = 0;
    let prev: string | null = null;
    let expect: number | null = null;
    let sealedThrough = 0;
    const byseq = new Map<number, string>();
    const cur = this.col.find({ tenantId, sealed: true }, { sort: { chainSeq: 1 } });
    const fail = (seq: number | null, reason: string): AuditVerifyResult => ({
      ok: false,
      checked,
      sealedThrough,
      unsealed: 0,
      firstBrokenSeq: seq,
      reason,
      anchorOk: null,
      verifiedAt: new Date().toISOString(),
    });
    for await (const e of cur) {
      const s = e.chainSeq!;
      // Entries older than the activity retention period may have been removed: the chain
      // then starts at the oldest entry left, which links to the removed one's hash.
      if (expect === null) {
        expect = s;
        prev = e.prevHash!;
      }
      if (s !== expect) return fail(expect, `Entry ${expect} is missing`);
      if (e.prevHash !== prev) return fail(s, 'Link to the previous entry is broken');
      if (auditHash(e, s, prev!) !== e.hash)
        return fail(s, 'Entry was altered after it was sealed');
      prev = e.hash!;
      byseq.set(s, e.hash!);
      expect = s + 1;
      sealedThrough = s;
      checked++;
    }
    const unsealed = await this.col.countDocuments({ tenantId, sealed: false });
    // Anchors: the newest one we still have the entry for must match, and its MAC must be ours.
    let anchorOk: boolean | null = null;
    const anchors = await this.vault.anchors
      .find({ tenantId }, { sort: { seq: -1 }, limit: 5 })
      .toArray();
    for (const a of anchors) {
      const h = byseq.get(a.seq);
      if (h === undefined) continue;
      anchorOk = h === a.hash && a.mac === this.vault.anchorMac(tenantId, a.seq, a.hash);
      break;
    }
    if (anchors[0] && anchors[0].seq > sealedThrough) anchorOk = false;
    if (anchorOk === false)
      return {
        ...fail(
          null,
          'The chain does not match its signed anchor (entries were rewritten or removed)',
        ),
        anchorOk,
      };
    return {
      ok: true,
      checked,
      sealedThrough,
      unsealed,
      firstBrokenSeq: null,
      reason: null,
      anchorOk,
      verifiedAt: new Date().toISOString(),
    };
  }
}
