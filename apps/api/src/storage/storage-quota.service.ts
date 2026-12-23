import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  DEFAULT_STORAGE_DEFAULTS,
  DEFAULT_STORAGE_RETENTION,
  StorageDefaultsSchema,
  UPLOAD_TICKET_TTL_SECONDS,
  storageFullMessage,
  storageLevel,
  type MyQuota,
  type StorageDefaults,
  type StorageRetention,
} from '@sampledge/contracts';
import { AppError, parse } from '../common/errors.js';
import type { Db } from 'mongodb';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NetworkTenant } from '../network/network-tenant.js';

const TTL_S = 30;

export interface StorageWatchEvent {
  tenantId: string;
  userId: string;
  /** What refused an upload, when one was. */
  refused: 'me' | 'workspace' | null;
}

export interface ResolvedPolicy {
  /** The workspace pool. null = no limit (always null for personal accounts). */
  capacityBytes: number | null;
  capacitySource: 'workspace' | 'default';
  /** Everyone's share. For personal accounts, the console's personal size. */
  memberDefaultBytes: number | null;
  retention: StorageRetention;
  personal: boolean;
}

/**
 * Storage quotas (docs/storage-quotas.md): what a workspace and each person may store, what
 * they store now, and the check every upload goes through. Totals count the files a person
 * uploaded (forwarded copies share the original's bytes and are free).
 */
@Injectable()
export class StorageQuotaService {
  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly realtime: RealtimePublisher,
    private readonly network: NetworkTenant,
    @Inject(MONGO_DB) mongo: Db,
  ) {
    // Cached in Redis under this database's name: deployments (and test runs) that share one
    // Redis must not see each other's storage limits.
    this.prefix = `storage:${mongo.databaseName}:`;
  }

  private readonly prefix: string;
  private readonly watchers: ((e: StorageWatchEvent) => void)[] = [];

  /** Storage warnings (docs/vault.md → Storage) hear about new files and refused uploads. */
  watch(fn: (e: StorageWatchEvent) => void) {
    this.watchers.push(fn);
  }
  private tell(e: StorageWatchEvent) {
    for (const w of this.watchers) w(e);
  }

  private get defaultsKey() {
    return `${this.prefix}defaults`;
  }
  private policyKey(tenantId: string) {
    return `${this.prefix}policy:${tenantId}`;
  }

  // ─── console defaults ────────────────────────────────────────────────────

  async defaults(): Promise<StorageDefaults> {
    const hit = await this.redis.get(this.defaultsKey).catch(() => null);
    if (hit) return JSON.parse(hit) as StorageDefaults;
    const doc = await this.db.platformSettings.findOne({ _id: 'storage' });
    const d: StorageDefaults = { ...DEFAULT_STORAGE_DEFAULTS, ...(doc?.storage ?? {}) };
    await this.redis.set(this.defaultsKey, JSON.stringify(d), 'EX', TTL_S).catch(() => undefined);
    return d;
  }

  async setDefaults(input: unknown, by: string | null): Promise<StorageDefaults> {
    const d = parse(StorageDefaultsSchema, input);
    await this.db.platformSettings.updateOne(
      { _id: 'storage' },
      { $set: { storage: d, updatedAt: new Date(), updatedBy: by } as never },
      { upsert: true },
    );
    await this.redis.del(this.defaultsKey);
    return d;
  }

  // ─── workspace policy ────────────────────────────────────────────────────

  personalTenantId(): Promise<string> {
    return this.network.id();
  }

  isPersonal(tenantId: string): Promise<boolean> {
    return this.network.isNetwork(tenantId).catch(() => false);
  }

  async policy(tenantId: string): Promise<ResolvedPolicy> {
    const hit = await this.redis.get(this.policyKey(tenantId)).catch(() => null);
    if (hit) return JSON.parse(hit) as ResolvedPolicy;
    const [defaults, doc, personal] = await Promise.all([
      this.defaults(),
      this.db.for(tenantId).storage_policies.findOne({}),
      this.isPersonal(tenantId),
    ]);
    const own = doc && doc.capacityBytes !== undefined;
    const p: ResolvedPolicy = personal
      ? {
          capacityBytes: null,
          capacitySource: 'default',
          memberDefaultBytes: defaults.personalBytes,
          retention: { ...DEFAULT_STORAGE_RETENTION, ...(doc?.retention ?? {}) },
          personal: true,
        }
      : {
          capacityBytes: own ? (doc.capacityBytes ?? null) : defaults.workspaceBytes,
          capacitySource: own ? 'workspace' : 'default',
          memberDefaultBytes: doc?.memberDefaultBytes ?? null,
          retention: { ...DEFAULT_STORAGE_RETENTION, ...(doc?.retention ?? {}) },
          personal: false,
        };
    await this.redis
      .set(this.policyKey(tenantId), JSON.stringify(p), 'EX', TTL_S)
      .catch(() => undefined);
    return p;
  }

  async invalidate(tenantId: string | null) {
    if (tenantId) await this.redis.del(this.policyKey(tenantId));
    else {
      // Console defaults changed: every cached policy may follow them.
      const keys = await this.redis.keys(`${this.prefix}policy:*`).catch(() => [] as string[]);
      if (keys.length) await this.redis.del(...keys);
    }
  }

  // ─── usage ───────────────────────────────────────────────────────────────

  async usageOf(tenantId: string, userId: string): Promise<{ bytes: number; files: number }> {
    const u = await this.db.for(tenantId).storage_usage.findOne({ userId });
    return { bytes: Math.max(0, u?.bytes ?? 0), files: Math.max(0, u?.files ?? 0) };
  }

  async workspaceUsage(tenantId: string): Promise<{ bytes: number; files: number }> {
    const [r] = await this.db
      .for(tenantId)
      .storage_usage.aggregate<{
        bytes: number;
        files: number;
      }>([{ $group: { _id: null, bytes: { $sum: '$bytes' }, files: { $sum: '$files' } } }])
      .toArray();
    return { bytes: Math.max(0, r?.bytes ?? 0), files: Math.max(0, r?.files ?? 0) };
  }

  async allocation(tenantId: string, userId: string): Promise<number | null> {
    const a = await this.db.for(tenantId).storage_allocations.findOne({ userId });
    return a?.bytes ?? null;
  }

  /** What applies to one person: their own share, else everyone's share, else no limit. */
  async limitFor(
    tenantId: string,
    userId: string,
    policy?: ResolvedPolicy,
  ): Promise<{ limitBytes: number | null; source: MyQuota['source'] }> {
    const p = policy ?? (await this.policy(tenantId));
    const own = await this.allocation(tenantId, userId);
    if (own !== null) return { limitBytes: own, source: 'member' };
    if (p.memberDefaultBytes !== null)
      return { limitBytes: p.memberDefaultBytes, source: p.personal ? 'personal' : 'default' };
    return { limitBytes: null, source: 'none' };
  }

  /** Uploads that were started and not finished yet (they hold their size until they expire). */
  async pendingBytes(tenantId: string, userId?: string): Promise<number> {
    const since = new Date(Date.now() - UPLOAD_TICKET_TTL_SECONDS * 1000);
    const [r] = await this.db
      .for(tenantId)
      .attachments.aggregate<{ bytes: number }>([
        {
          $match: {
            status: 'pending',
            createdAt: { $gte: since },
            ...(userId ? { uploaderId: userId } : {}),
          },
        },
        { $group: { _id: null, bytes: { $sum: '$sizeBytes' } } },
      ])
      .toArray();
    return r?.bytes ?? 0;
  }

  async quota(tenantId: string, userId: string, policy?: ResolvedPolicy): Promise<MyQuota> {
    const [{ limitBytes, source }, used, pending] = await Promise.all([
      this.limitFor(tenantId, userId, policy),
      this.usageOf(tenantId, userId),
      this.pendingBytes(tenantId, userId),
    ]);
    return {
      limitBytes,
      usedBytes: used.bytes,
      pendingBytes: pending,
      files: used.files,
      source,
      level: storageLevel(used.bytes, limitBytes),
    };
  }

  /**
   * The check every upload goes through, on the server: the person's share and what is left in
   * the workspace, counting uploads already in progress. Throws a clear message when full.
   */
  async assertCanStore(tenantId: string, userId: string, size: number): Promise<void> {
    const policy = await this.policy(tenantId);
    const q = await this.quota(tenantId, userId, policy);
    if (q.limitBytes !== null && q.usedBytes + q.pendingBytes + size > q.limitBytes) {
      this.tell({ tenantId, userId, refused: 'me' });
      throw new AppError(
        'PAYLOAD_TOO_LARGE',
        storageFullMessage(
          policy.personal ? 'personal' : 'me',
          q.limitBytes,
          q.usedBytes + q.pendingBytes,
          size,
        ),
        {
          reason: 'storage',
          scope: policy.personal ? 'personal' : 'me',
          limitBytes: q.limitBytes,
          usedBytes: q.usedBytes,
          neededBytes: size,
        },
      );
    }
    if (policy.capacityBytes !== null) {
      const [ws, pending] = await Promise.all([
        this.workspaceUsage(tenantId),
        this.pendingBytes(tenantId),
      ]);
      if (ws.bytes + pending + size > policy.capacityBytes) {
        this.tell({ tenantId, userId, refused: 'workspace' });
        throw new AppError(
          'PAYLOAD_TOO_LARGE',
          storageFullMessage('workspace', policy.capacityBytes, ws.bytes + pending, size),
          {
            reason: 'storage',
            scope: 'workspace',
            limitBytes: policy.capacityBytes,
            usedBytes: ws.bytes,
            neededBytes: size,
          },
        );
      }
    }
  }

  /** A file was stored (counts once, for the person who uploaded it). */
  async added(tenantId: string, userId: string, bytes: number) {
    await this.bump(tenantId, userId, bytes, 1);
    this.tell({ tenantId, userId, refused: null });
  }

  /** A file was deleted. */
  async removed(tenantId: string, userId: string, bytes: number) {
    await this.bump(tenantId, userId, -bytes, -1);
    this.tell({ tenantId, userId, refused: null });
  }

  private async bump(tenantId: string, userId: string, bytes: number, files: number) {
    if (!bytes && !files) return;
    const r = await this.db
      .for(tenantId)
      .storage_usage.findOneAndUpdate(
        { userId },
        { $inc: { bytes, files }, $set: { updatedAt: new Date() } },
        { upsert: true, returnDocument: 'after' },
      );
    await this.announce(tenantId, userId, Math.max(0, r?.bytes ?? 0));
  }

  /** Tells every device of the person (Manage storage, the meter in Settings). */
  async announce(tenantId: string, userId: string, usedBytes?: number) {
    const used = usedBytes ?? (await this.usageOf(tenantId, userId)).bytes;
    const { limitBytes } = await this.limitFor(tenantId, userId);
    this.realtime.toUser(tenantId, userId, 'storage:changed', { usedBytes: used, limitBytes });
  }

  /** Recounts from the files themselves (fixes any drift; run nightly and after big deletes). */
  async recount(tenantId: string): Promise<void> {
    const t = this.db.for(tenantId);
    const rows = await t.attachments
      .aggregate<{ _id: string; bytes: number; files: number }>([
        {
          $match: {
            status: 'ready',
            deletedAt: null,
            $or: [{ copyOf: null }, { copyOf: { $exists: false } }],
          },
        },
        { $group: { _id: '$uploaderId', bytes: { $sum: '$sizeBytes' }, files: { $sum: 1 } } },
      ])
      .toArray();
    const now = new Date();
    const seen = new Set<string>();
    for (const r of rows) {
      seen.add(r._id);
      await t.storage_usage.updateOne(
        { userId: r._id },
        { $set: { bytes: r.bytes, files: r.files, updatedAt: now } },
        { upsert: true },
      );
    }
    const stale = await t.storage_usage.find({}, { projection: { userId: 1 } }).toArray();
    for (const s of stale)
      if (!seen.has(s.userId))
        await t.storage_usage.updateOne(
          { userId: s.userId },
          { $set: { bytes: 0, files: 0, updatedAt: now } },
        );
  }
}
