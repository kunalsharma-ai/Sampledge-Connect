import { createHash } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { Binary, type Filter } from 'mongodb';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { withLock } from '../redis/lock.js';
import { ComplianceAccess } from './access.service.js';
import { ARCHIVE_DIRTY_KEY, registerArchiveFlusher } from './dirty.js';
import { LegalHoldsService } from './holds.service.js';
import { KeyVault } from './key-vault.service.js';
import { complianceGlobal, complianceStore, type ArchiveEntryDoc } from './store.js';
import { runJob } from '../health/jobs.js';

const DIRTY = ARCHIVE_DIRTY_KEY;
const GENESIS = '0'.repeat(64);
const BATCH = 500;

/** JSON with stable key order, so the same record always hashes the same. */
export function canonicalJson(v: unknown): string {
  const norm = (x: unknown): unknown => {
    if (x instanceof Date) return x.toISOString();
    if (Array.isArray(x)) return x.map(norm);
    if (x && typeof x === 'object' && !(x instanceof Binary)) {
      const o = x as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(o)
          .sort()
          .filter((k) => o[k] !== undefined)
          .map((k) => [k, norm(o[k])]),
      );
    }
    return x;
  };
  return JSON.stringify(norm(v));
}

export const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

export function entryHash(e: {
  prevHash: string;
  seq: number;
  kind: string;
  conversationId: string;
  messageId: string | null;
  changeSequence: number | null;
  occurredAt: Date;
  capturedAt: Date;
  contentHash: string;
}) {
  return sha256(
    [
      e.prevHash,
      e.seq,
      e.kind,
      e.conversationId,
      e.messageId ?? '',
      e.changeSequence ?? '',
      e.occurredAt.toISOString(),
      e.capturedAt.toISOString(),
      e.contentHash,
    ].join('|'),
  );
}

export interface ArchivedRecord {
  entry: Omit<ArchiveEntryDoc, 'iv' | 'tag' | 'ct'>;
  record: Record<string, unknown>;
}

/**
 * The encrypted chat archive (docs/compliance.md → Archive).
 *
 * Every change to a message bumps its conversation's changeSequence (that is how sync works),
 * so the archive follows the same cursor: each new version of a message, and each change of a
 * conversation's members, is sealed with the workspace's data key and appended to a per-conversation
 * hash chain. Nothing in the messaging path waits for it; deleting a message in the app only
 * adds a new (deleted) version here. The original stays until retention removes it, and a
 * legal hold stops that.
 */
@Injectable()
export class ArchiveService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('ComplianceArchive');
  private timer: NodeJS.Timeout | null = null;
  private reconcileTimer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly db: TenantDb,
    private readonly vault: KeyVault,
    private readonly access: ComplianceAccess,
    private readonly holds: LegalHoldsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    registerArchiveFlusher((t, c) => this.archiveConversation(t, c));
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('compliance.drain', () => this.drain()), 2000);
    this.timer.unref();
    this.reconcileTimer = setInterval(
      () => void runJob('compliance.reconcile', () => this.reconcile()),
      5 * 60_000,
    );
    this.reconcileTimer.unref();
    setTimeout(() => void this.reconcile().catch((e) => this.log.error(e)), 10_000).unref();
  }

  onModuleDestroy() {
    registerArchiveFlusher(null);
    if (this.timer) clearInterval(this.timer);
    if (this.reconcileTimer) clearInterval(this.reconcileTimer);
  }

  /** Called after a conversation's sequence moves. Never throws, never waits. */
  markDirty(tenantId: string, conversationId: string) {
    void this.redis.sadd(DIRTY, `${tenantId}:${conversationId}`).catch(() => undefined);
  }

  /** Archives conversations marked dirty. */
  async drain(max = 200) {
    if (this.running) return 0;
    this.running = true;
    let n = 0;
    try {
      const items = await this.redis.spop(DIRTY, max);
      for (const it of items ?? []) {
        const [t, c] = it.split(':');
        if (!t || !c) continue;
        try {
          await this.archiveConversation(t, c);
          n++;
        } catch (e) {
          this.log.warn(`archive ${it}: ${(e as Error).message}`);
          await this.redis.sadd(DIRTY, it).catch(() => undefined);
        }
      }
    } finally {
      this.running = false;
    }
    return n;
  }

  /** Finds conversations the archive is behind on (missed nudges, history from before it existed). */
  async reconcile(tenantId?: string): Promise<number> {
    const pipeline = [
      ...(tenantId ? [{ $match: { tenantId } }] : []),
      { $project: { tenantId: 1, lastChangeSequence: 1 } },
      {
        $lookup: {
          from: 'compliance_archive_state',
          let: { t: '$tenantId', c: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [{ $eq: ['$tenantId', '$$t'] }, { $eq: ['$conversationId', '$$c'] }],
                },
              },
            },
            { $project: { upTo: 1 } },
          ],
          as: 's',
        },
      },
      {
        $match: {
          $expr: {
            $or: [
              { $eq: [{ $size: '$s' }, 0] },
              { $gt: ['$lastChangeSequence', { $first: '$s.upTo' }] },
            ],
          },
        },
      },
      { $project: { tenantId: 1 } },
    ];
    let n = 0;
    for await (const c of this.db.raw
      .collection('conversations')
      .aggregate<{ _id: string; tenantId: string }>(pipeline)) {
      await this.redis.sadd(DIRTY, `${c.tenantId}:${c._id}`);
      n++;
    }
    if (n) await this.drain(Math.max(200, n));
    return n;
  }

  /** Archives everything new in one conversation. Safe to call any time; one writer at a time. */
  async archiveConversation(tenantId: string, conversationId: string): Promise<number> {
    const policy = await this.access.policy(tenantId);
    if (!policy.archiveEnabled) return 0;
    return withLock(
      this.redis,
      `lock:archive:${tenantId}:${conversationId}`,
      async () => {
        const store = complianceStore(this.db, tenantId);
        const t = this.db.for(tenantId);
        let state = await store.archiveState.findOne({ conversationId });
        if (!state) {
          state = await store.archiveState.insertOne({
            conversationId,
            upTo: 0,
            seq: 0,
            lastHash: GENESIS,
            membersHash: null,
            conversationHash: null,
            prunedThroughSeq: 0,
            prunedThroughHash: null,
            updatedAt: new Date(),
          });
        }
        let { seq, lastHash, upTo } = state;
        let added = 0;
        const append = async (
          e: Pick<
            ArchiveEntryDoc,
            | 'kind'
            | 'messageId'
            | 'senderId'
            | 'serverSequence'
            | 'changeSequence'
            | 'occurredAt'
            | 'deleted'
            | 'edited'
          >,
          record: unknown,
        ) => {
          const plain = Buffer.from(canonicalJson(record));
          const contentHash = sha256(plain);
          const capturedAt = new Date();
          seq += 1;
          const base = { ...e, conversationId, seq, capturedAt, contentHash, prevHash: lastHash };
          const hash = entryHash(base);
          const s = await this.vault.seal(tenantId, plain, `archive:${conversationId}:${seq}`);
          await store.archive.insertOne({
            ...base,
            hash,
            keyVersion: s.keyVersion,
            iv: new Binary(s.iv),
            tag: new Binary(s.tag),
            ct: new Binary(s.ct),
          });
          lastHash = hash;
          added++;
        };

        // Conversation details and members (who could read it, and when they joined).
        const conv = await t.conversations.findOne({ _id: conversationId });
        if (!conv) return 0;
        const convRecord = {
          id: conv._id,
          workspaceId: conv.workspaceId,
          kind: conv.kind,
          name: conv.name,
          topic: conv.topic,
          createdBy: conv.createdBy,
          createdAt: conv.createdAt,
          archivedAt: conv.archivedAt,
          communityId: conv.communityId ?? null,
        };
        const convHash = sha256(canonicalJson(convRecord));
        if (convHash !== state.conversationHash) {
          await append(
            {
              kind: 'conversation',
              messageId: null,
              senderId: null,
              serverSequence: null,
              changeSequence: null,
              occurredAt: new Date(),
              deleted: false,
              edited: false,
            },
            convRecord,
          );
        }
        const members = await t.conversation_members
          .find({ conversationId }, { projection: { tenantId: 0 }, sort: { userId: 1 } })
          .toArray();
        const memberRecord = members.map((m) => ({
          userId: m.userId,
          role: m.role,
          joinedAt: m.joinedAt,
          readOnly: m.readOnly ?? false,
        }));
        const membersHash = sha256(canonicalJson(memberRecord));
        if (membersHash !== state.membersHash) {
          await append(
            {
              kind: 'members',
              messageId: null,
              senderId: null,
              serverSequence: null,
              changeSequence: null,
              occurredAt: new Date(),
              deleted: false,
              edited: false,
            },
            { members: memberRecord },
          );
        }

        const held: string[] = [];
        for (;;) {
          const batch = await t.messages
            .find(
              { conversationId, changeSequence: { $gt: upTo } },
              { sort: { changeSequence: 1 }, limit: BATCH },
            )
            .toArray();
          for (const m of batch) {
            const { tenantId: _t, ...record } = m;
            await append(
              {
                kind: 'message',
                messageId: m._id,
                senderId: m.senderId,
                serverSequence: m.serverSequence,
                changeSequence: m.changeSequence,
                occurredAt: m.createdAt,
                deleted: !!m.deletedAt,
                edited: !!m.editedAt,
              },
              record,
            );
            upTo = m.changeSequence;
            if (m.attachmentIds?.length) held.push(...m.attachmentIds);
          }
          await store.archiveState.updateOne(
            { conversationId },
            {
              $set: {
                upTo,
                seq,
                lastHash,
                membersHash,
                conversationHash: convHash,
                updatedAt: new Date(),
              },
            },
          );
          if (batch.length < BATCH) break;
        }
        if (held.length && (await this.holds.isHeld(tenantId, conversationId)))
          await this.holds.preserveAttachments(tenantId, held);
        return added;
      },
      { ttlMs: 60_000, waitMs: 30_000 },
    );
  }

  /** Decrypts archive entries (evidence export only; never shown in the app). */
  async read(tenantId: string, filter: Filter<ArchiveEntryDoc>): Promise<ArchivedRecord[]> {
    const out: ArchivedRecord[] = [];
    const cur = complianceStore(this.db, tenantId).archive.find(filter, {
      sort: { conversationId: 1, seq: 1 },
    });
    for await (const e of cur) {
      const plain = await this.vault.open(
        tenantId,
        {
          keyVersion: e.keyVersion,
          iv: Buffer.from(e.iv.buffer),
          tag: Buffer.from(e.tag.buffer),
          ct: Buffer.from(e.ct.buffer),
        },
        `archive:${e.conversationId}:${e.seq}`,
      );
      if (sha256(plain) !== e.contentHash)
        throw new Error(`Archive entry ${e._id} does not match its hash`);
      const { iv: _i, tag: _g, ct: _c, ...entry } = e;
      out.push({ entry, record: JSON.parse(plain.toString('utf8')) as Record<string, unknown> });
    }
    return out;
  }

  /**
   * Checks one conversation's chain: every link, every hash, and (with decrypt) that every
   * sealed record still opens and matches its content hash.
   */
  async verifyConversation(tenantId: string, conversationId: string, decrypt = false) {
    const store = complianceStore(this.db, tenantId);
    const state = await store.archiveState.findOne({ conversationId });
    let prev = state?.prunedThroughHash ?? GENESIS;
    let expectSeq = (state?.prunedThroughSeq ?? 0) + 1;
    let checked = 0;
    for await (const e of store.archive.find({ conversationId }, { sort: { seq: 1 } })) {
      if (e.seq !== expectSeq)
        return { ok: false, checked, brokenAt: e.seq, reason: `Entry ${expectSeq} is missing` };
      if (e.prevHash !== prev)
        return {
          ok: false,
          checked,
          brokenAt: e.seq,
          reason: 'Link to the previous entry is broken',
        };
      if (entryHash(e) !== e.hash)
        return { ok: false, checked, brokenAt: e.seq, reason: 'Entry was altered' };
      if (decrypt) {
        try {
          const plain = await this.vault.open(
            tenantId,
            {
              keyVersion: e.keyVersion,
              iv: Buffer.from(e.iv.buffer),
              tag: Buffer.from(e.tag.buffer),
              ct: Buffer.from(e.ct.buffer),
            },
            `archive:${conversationId}:${e.seq}`,
          );
          if (sha256(plain) !== e.contentHash)
            return {
              ok: false,
              checked,
              brokenAt: e.seq,
              reason: 'Content does not match its hash',
            };
        } catch {
          return { ok: false, checked, brokenAt: e.seq, reason: 'Encrypted content was altered' };
        }
      }
      prev = e.hash;
      expectSeq++;
      checked++;
    }
    if (state && checked > 0 && prev !== state.lastHash)
      return { ok: false, checked, brokenAt: null, reason: 'Newest entries are missing' };
    return { ok: true, checked, brokenAt: null, reason: null };
  }

  /** Re-encrypts entries sealed with older key versions after a rotation. */
  async reencrypt(tenantId: string, limit = 5000): Promise<number> {
    const active = await this.vault.activeVersion(tenantId);
    const store = complianceStore(this.db, tenantId);
    let n = 0;
    for await (const e of store.archive.find({ keyVersion: { $ne: active } }, { limit })) {
      const ctx = `archive:${e.conversationId}:${e.seq}`;
      const plain = await this.vault.open(
        tenantId,
        {
          keyVersion: e.keyVersion,
          iv: Buffer.from(e.iv.buffer),
          tag: Buffer.from(e.tag.buffer),
          ct: Buffer.from(e.ct.buffer),
        },
        ctx,
      );
      const s = await this.vault.seal(tenantId, plain, ctx);
      await store.archive.updateOne(
        { _id: e._id, keyVersion: e.keyVersion },
        {
          $set: {
            keyVersion: s.keyVersion,
            iv: new Binary(s.iv),
            tag: new Binary(s.tag),
            ct: new Binary(s.ct),
          },
        },
      );
      n++;
    }
    return n;
  }

  async stats(tenantId: string) {
    const store = complianceStore(this.db, tenantId);
    const [versions, covered, total, oldest, newest, lag] = await Promise.all([
      store.archive.countDocuments({}),
      store.archiveState.countDocuments({}),
      this.db.for(tenantId).conversations.countDocuments({}),
      store.archive.findOne({}, { sort: { capturedAt: 1 }, projection: { capturedAt: 1 } }),
      store.archive.findOne({}, { sort: { capturedAt: -1 }, projection: { capturedAt: 1 } }),
      this.lagCount(tenantId),
    ]);
    return {
      versions,
      covered,
      total,
      oldest: oldest?.capturedAt ?? null,
      newest: newest?.capturedAt ?? null,
      lag,
    };
  }

  private async lagCount(tenantId: string) {
    const rows = await this.db.raw
      .collection('conversations')
      .aggregate<{ n: number }>([
        { $match: { tenantId } },
        {
          $lookup: {
            from: 'compliance_archive_state',
            let: { c: '$_id' },
            pipeline: [
              { $match: { tenantId, $expr: { $eq: ['$conversationId', '$$c'] } } },
              { $project: { upTo: 1 } },
            ],
            as: 's',
          },
        },
        {
          $match: {
            $expr: {
              $or: [
                { $eq: [{ $size: '$s' }, 0] },
                { $gt: ['$lastChangeSequence', { $first: '$s.upTo' }] },
              ],
            },
          },
        },
        { $count: 'n' },
      ])
      .toArray();
    return rows[0]?.n ?? 0;
  }

  /** For the retention job: all workspaces that have archive entries. */
  async tenantsWithArchive(): Promise<string[]> {
    return complianceGlobal(this.db).archiveStateAll.distinct('tenantId');
  }
}
