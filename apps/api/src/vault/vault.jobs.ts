import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { VAULT_EXPIRY_NOTICE_DAYS, formatBytes } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { VaultMarkDoc, VaultPrefsDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { REDIS } from '../redis/redis.module.js';
import { StorageQuotaService, type StorageWatchEvent } from '../storage/storage-quota.service.js';

const DAY = 86_400_000;
const BATCH = 500;
/** Warn once at each of these, and again only after usage dropped below it. */
const STEPS = [80, 95, 100];
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Storage warnings as usage grows, and hourly reminders: a backup is due, a document runs out
 * (docs/vault.md). These only ever tell people something. Nothing here deletes a file.
 */
@Injectable()
export class VaultJobs implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly quota: StorageQuotaService,
    private readonly notifications: NotificationsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.quota.watch((e) => void runJob('vault.storageWarning', () => this.onStorage(e)));
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), 60 * 60_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    const ok = await this.redis.set('vault:jobs:lock', '1', 'EX', 50 * 60, 'NX').catch(() => null);
    if (!ok) return;
    await runJob('vault.reminders', () => this.remind());
  }

  // ─── storage warnings ────────────────────────────────────────────────────

  private step(used: number, limit: number | null): number {
    if (limit === null) return 0;
    const pct = limit ? (used / limit) * 100 : 100;
    return STEPS.filter((s) => pct >= s).pop() ?? 0;
  }

  /** Full means full: one file that is too big for what is left is not a full Vault. */
  private reached(refused: boolean, step: number) {
    return refused && step >= 95 ? 100 : step;
  }

  async onStorage(e: StorageWatchEvent): Promise<void> {
    const policy = await this.quota.policy(e.tenantId);
    const q = await this.quota.quota(e.tenantId, e.userId, policy);
    const mine = this.reached(e.refused === 'me', this.step(q.usedBytes, q.limitBytes));
    if (await this.raised(e.tenantId, e.userId, 'me', mine))
      await this.notifications.notifyVault(e.tenantId, {
        userId: e.userId,
        kind: 'storage_alert',
        title: mine === 100 ? 'Your storage is full' : 'Your storage is nearly full',
        preview:
          mine === 100
            ? 'New files can’t be added until you free space. Nothing you have was deleted. Download a backup, then clear what you no longer need.'
            : `${formatBytes(q.usedBytes)} of ${formatBytes(q.limitBytes)} used. Download a backup or free some space so uploads keep working.`,
      });
    if (policy.capacityBytes === null) return;
    const used = (await this.quota.workspaceUsage(e.tenantId)).bytes;
    const all = this.reached(e.refused === 'workspace', this.step(used, policy.capacityBytes));
    const owners = await this.db
      .for(e.tenantId)
      .users.find({ role: 'owner', status: 'active' }, { projection: { _id: 1 } })
      .toArray();
    for (const o of owners)
      if (await this.raised(e.tenantId, o._id, 'workspace', all))
        await this.notifications.notifyVault(e.tenantId, {
          userId: o._id,
          kind: 'storage_alert',
          title: all === 100 ? 'Workspace storage is full' : 'Workspace storage is nearly full',
          preview:
            all === 100
              ? 'Nobody can add new files until space is freed or added. Nothing was deleted.'
              : `Your workspace uses ${formatBytes(used)} of ${formatBytes(policy.capacityBytes)}. Free space, or ask SampConnect for more.`,
        });
  }

  /** Records the step and says whether it went up (one winner when two uploads race). */
  private async raised(
    tenantId: string,
    userId: string,
    which: 'me' | 'workspace',
    step: number,
  ): Promise<boolean> {
    const col = this.db.for(tenantId).vault_prefs;
    const field = `storageNotice.${which}`;
    if (step === 0) {
      await col.updateOne(
        { userId, [field]: { $gt: 0 } } as never,
        { $set: { [field]: 0 } } as never,
      );
      return false;
    }
    await col.updateOne({ userId }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
    const up = await col.updateOne(
      { userId, $or: [{ [field]: { $exists: false } }, { [field]: { $lt: step } }] } as never,
      { $set: { [field]: step } } as never,
    );
    if (up.modifiedCount) return true;
    // Dropped to a lower step (space was freed): warn again if it climbs back. Between
    // 95% and 100% small uploads still fit after a refused one: that doesn't undo "full".
    if (step < 95)
      await col.updateOne(
        { userId, [field]: { $gt: step } } as never,
        { $set: { [field]: step } } as never,
      );
    return false;
  }

  // ─── reminders ───────────────────────────────────────────────────────────

  async remind(now = Date.now()): Promise<{ expiry: number; backup: number }> {
    return { expiry: await this.remindExpiry(now), backup: await this.remindBackup(now) };
  }

  private async remindExpiry(now: number): Promise<number> {
    const today = isoDay(now);
    const soon = isoDay(now + VAULT_EXPIRY_NOTICE_DAYS * DAY);
    const rows = await this.db.raw
      .collection<VaultMarkDoc>('vault_marks')
      .find({
        trashedAt: null,
        expiresOn: { $type: 'string', $lte: soon },
        $or: [{ expiryNotice: null }, { expiryNotice: 'soon', expiresOn: { $lte: today } }],
      } as never)
      .limit(BATCH)
      .toArray();
    let n = 0;
    for (const m of rows) {
      const t = this.db.for(m.tenantId);
      const due = m.expiresOn! <= today;
      const won = await t.vault_marks.updateOne(
        { _id: m._id, expiryNotice: m.expiryNotice ?? null } as never,
        { $set: { expiryNotice: due ? 'due' : 'soon' } },
      );
      if (!won.modifiedCount) continue;
      const a = await t.attachments.findOne({ _id: m.attachmentId, deletedAt: null });
      if (!a) continue;
      await this.notifications.notifyVault(m.tenantId, {
        userId: m.userId,
        kind: 'vault_expiry',
        attachmentId: m.attachmentId,
        title: due ? 'A document has run out' : 'A document runs out soon',
        preview:
          m.expiresOn === today
            ? `${a.fileName} runs out today`
            : `${a.fileName} ${due ? 'ran' : 'runs'} out on ${m.expiresOn}`,
      });
      n++;
    }
    return n;
  }

  private async remindBackup(now: number): Promise<number> {
    let n = 0;
    for (const every of [7, 30, 90]) {
      const before = new Date(now - every * DAY);
      const rows = await this.db.raw
        .collection<VaultPrefsDoc>('vault_prefs')
        .find({
          everyDays: every,
          createdAt: { $lte: before },
          $and: [
            { $or: [{ lastBackupAt: null }, { lastBackupAt: { $lte: before } }] },
            { $or: [{ remindedAt: null }, { remindedAt: { $lte: before } }] },
          ],
        } as never)
        .limit(BATCH)
        .toArray();
      for (const p of rows) {
        const won = await this.db
          .for(p.tenantId)
          .vault_prefs.updateOne({ _id: p._id, remindedAt: p.remindedAt ?? null } as never, {
            $set: { remindedAt: new Date(now) },
          });
        if (!won.modifiedCount) continue;
        await this.notifications.notifyVault(p.tenantId, {
          userId: p.userId,
          kind: 'vault_backup',
          title: 'Time to back up your Vault',
          preview: p.lastBackupAt
            ? `Your last backup was on ${isoDay(p.lastBackupAt.getTime())}. Download a fresh copy of your files.`
            : 'You haven’t downloaded a backup yet. Keep a copy of your files somewhere safe.',
        });
        n++;
      }
    }
    return n;
  }
}
