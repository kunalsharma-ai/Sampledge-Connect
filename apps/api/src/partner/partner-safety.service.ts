import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import {
  PartnerSafetyNoticeSchema,
  type PartnerSafetyNotice,
  type PartnerSafetyNoticeSaved,
  type PartnerSafetyNoticeView,
  type PartnerSafetyStatus,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { MONGO_DB } from '../database/database.module.js';
import { decryptSecret, encryptSecret } from '../integration-settings/cipher.js';
import { newSecret, signPayload } from '../integrations/signing.js';
import { WEBHOOK_BACKOFF_MS } from '../integrations/webhooks.service.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { SafetyGate } from '../safety/gate.js';
import { SafetyService, type AccountAccessChange } from '../safety/safety.service.js';
import { partnerLinks } from './partner-links.js';
import { jobsPaused } from '../health/jobs.js';

/** The part of a partner this service owns. */
interface PartnerNoticeDoc {
  _id: string;
  name: string;
  /** Missing on keys made before other apps could be a partner: SampForce's. */
  product?: string;
  revokedAt: Date | null;
  safetyNotice?: {
    url: string | null;
    secretEnc: string;
    lastAt: Date | null;
    lastOk: boolean | null;
    lastError: string | null;
  } | null;
}

/** One row per person and app: only their latest state matters, so a newer change replaces an older one. */
interface OutboxDoc {
  _id: string;
  partnerId: string;
  externalOrgId: string;
  externalUserId: string;
  changedAt: Date;
  /** New on every change, so a delivery that was under way can't confirm a later one. */
  version: string;
  status: 'pending' | 'delivered' | 'dead';
  attempts: number;
  nextAttemptAt: Date | null;
  lockedUntil: Date | null;
  lastError: string | null;
}

const LINK = { externalUserId: 1, userId: 1, _id: 0 } as const;

/**
 * Keeps connected Samp apps in step with platform safety (docs/safety.md → Connected apps): when an
 * account is suspended, banned or let back in, every app the person came from is told, and can ask
 * at any time. It only says whether the person may come in. Nothing in the other app is changed or
 * removed from here, and what was written never leaves the Console.
 */
@Injectable()
export class PartnerSafetyService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(PartnerSafetyService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @Inject(MONGO_DB) private readonly raw: Db,
    private readonly gate: SafetyGate,
    private readonly safety: SafetyService,
    private readonly operators: PlatformAdmins,
    private readonly platformAudit: PlatformAudit,
  ) {}

  private get partners() {
    return this.raw.collection<PartnerNoticeDoc>('partners');
  }
  private get outbox() {
    return this.raw.collection<OutboxDoc>('partner_safety_outbox');
  }
  private get people() {
    return this.raw.collection<{
      tenantId: string;
      module: string;
      externalUserId: string;
      userId: string;
    }>('identity_links');
  }

  onModuleInit() {
    this.safety.onAccessChange((c) => this.changed(c));
    this.timer = setInterval(() => void this.tick(), 2000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── Console ──────────────────────────────────────────────────────────────

  async view(partnerId: string): Promise<PartnerSafetyNoticeView> {
    const [p, waiting, failed] = await Promise.all([
      this.partners.findOne({ _id: partnerId }, { projection: { safetyNotice: 1 } }),
      this.outbox.countDocuments({ partnerId, status: 'pending' }),
      this.outbox.countDocuments({ partnerId, status: 'dead' }),
    ]);
    const n = p?.safetyNotice;
    return {
      url: n?.url ?? null,
      lastAt: n?.lastAt?.toISOString() ?? null,
      lastOk: n?.lastOk ?? null,
      lastError: n?.lastError ?? null,
      waiting,
      failed,
    };
  }

  private async partner(ctx: TenantContext, id: string) {
    await this.operators.assert(ctx, 'integrations.manage');
    const p = await this.partners.findOne({ _id: id });
    if (!p) throw notFound('Partner');
    return p;
  }

  async save(
    ctx: TenantContext,
    id: string,
    body: unknown,
    ip: string | null,
  ): Promise<PartnerSafetyNoticeSaved> {
    const p = await this.partner(ctx, id);
    const { url } = parse(PartnerSafetyNoticeSchema, body);
    // Another address gets another secret: the old one may belong to someone else's server.
    const fresh = url && url !== p.safetyNotice?.url ? newSecret() : null;
    await this.partners.updateOne(
      { _id: id },
      {
        $set: {
          safetyNotice: url
            ? {
                url,
                secretEnc: fresh ? encryptSecret(fresh) : p.safetyNotice!.secretEnc,
                lastAt: fresh ? null : p.safetyNotice!.lastAt,
                lastOk: fresh ? null : p.safetyNotice!.lastOk,
                lastError: fresh ? null : p.safetyNotice!.lastError,
              }
            : null,
        },
      },
    );
    if (!url) await this.outbox.deleteMany({ partnerId: id });
    else if (fresh) await this.catchUp(id);
    await this.platformAudit.record({
      ctx,
      action: 'platform.partner_updated',
      target: { type: 'partner', id, label: p.name },
      metadata: { safetyNotice: url },
      ip,
    });
    return { notice: await this.view(id), secret: fresh };
  }

  async renewSecret(
    ctx: TenantContext,
    id: string,
    ip: string | null,
  ): Promise<PartnerSafetyNoticeSaved> {
    const p = await this.partner(ctx, id);
    if (!p.safetyNotice?.url)
      throw new AppError('VALIDATION_FAILED', 'Save the address first, then make its secret.');
    const secret = newSecret();
    await this.partners.updateOne(
      { _id: id },
      { $set: { 'safetyNotice.secretEnc': encryptSecret(secret) } },
    );
    await this.platformAudit.record({
      ctx,
      action: 'platform.partner_updated',
      target: { type: 'partner', id, label: p.name },
      metadata: { safetyNotice: 'new signing secret' },
      ip,
    });
    return { notice: await this.view(id), secret };
  }

  /** Sends a test, and starts again with everything the app never confirmed. */
  async test(ctx: TenantContext, id: string): Promise<PartnerSafetyNoticeView> {
    const p = await this.partner(ctx, id);
    if (!p.safetyNotice?.url)
      throw new AppError('VALIDATION_FAILED', 'Save the address first, then test it.');
    const error = await this.post(p, {
      event: 'test',
      at: new Date().toISOString(),
      externalOrgId: null,
      person: null,
    });
    if (!error)
      await this.outbox.updateMany(
        { partnerId: id, status: { $in: ['pending', 'dead'] } },
        { $set: { status: 'pending', attempts: 0, nextAttemptAt: new Date() } },
      );
    return this.view(id);
  }

  // ─── What the app can ask ─────────────────────────────────────────────────

  private async status(
    tenantId: string,
    userId: string,
    externalUserId: string,
  ): Promise<PartnerSafetyStatus> {
    const b = await this.gate.signInBlock(tenantId, userId);
    return {
      externalUserId,
      access: !b ? 'active' : b.reason === 'account_banned' ? 'banned' : 'suspended',
      until: b?.restriction.until ?? null,
      caseNo: b?.caseNo ?? null,
    };
  }

  async person(
    tenantId: string,
    module: string,
    externalUserId: string,
  ): Promise<PartnerSafetyStatus> {
    const link = await this.people.findOne({ tenantId, module, externalUserId });
    if (!link) throw notFound('Person');
    return this.status(tenantId, link.userId, externalUserId);
  }

  /** Everyone of one organization who is locked now. */
  async locked(tenantId: string, module: string): Promise<PartnerSafetyStatus[]> {
    const rows = await this.raw
      .collection('safety_accounts')
      .find(
        {
          tenantId,
          $or: [
            { banned: { $ne: null } },
            { lock: { $ne: null } },
            { suspendedUntil: { $gt: new Date() } },
          ],
        },
        { projection: { userId: 1 } },
      )
      .toArray();
    if (!rows.length) return [];
    const links = await this.people
      .find(
        { tenantId, module, userId: { $in: rows.map((r) => r.userId as string) } },
        { projection: LINK },
      )
      .toArray();
    const all = await Promise.all(
      links.map((l) => this.status(tenantId, l.userId, l.externalUserId)),
    );
    return all.filter((s) => s.access !== 'active');
  }

  // ─── Telling the app ──────────────────────────────────────────────────────

  /** Someone's access changed: one row per app and organization they belong to. */
  private async changed(c: AccountAccessChange) {
    for (const a of c.accounts)
      for (const link of await partnerLinks(this.raw, a.tenantId)) {
        const p = await this.partners.findOne({ _id: link.partnerId, revokedAt: null });
        if (!p?.safetyNotice?.url) continue;
        const { externalOrgId } = link as unknown as { externalOrgId: string };
        const people = await this.people
          .find({ tenantId: a.tenantId, module: link.product, userId: a.userId })
          .toArray();
        for (const person of people)
          await this.queue({
            partnerId: p._id,
            externalOrgId,
            externalUserId: person.externalUserId,
            changedAt: c.at,
          });
      }
    void this.tick();
  }

  private async queue(
    r: Pick<OutboxDoc, 'partnerId' | 'externalOrgId' | 'externalUserId' | 'changedAt'>,
  ) {
    await this.outbox.updateOne(
      { _id: `${r.partnerId}|${r.externalOrgId}|${r.externalUserId}` },
      {
        $set: {
          ...r,
          version: randomUUID(),
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
          lastError: null,
        },
        $setOnInsert: { lockedUntil: null },
      },
      { upsert: true },
    );
  }

  /** A new address starts with everyone who is locked now. */
  private async catchUp(partnerId: string) {
    const orgs = await this.raw
      .collection<{ tenantId: string; externalOrgId: string }>('partner_orgs')
      .find({ partnerId })
      .toArray();
    for (const o of orgs) {
      const link = (await partnerLinks(this.raw, o.tenantId)).find(
        (l) => l.partnerId === partnerId,
      );
      if (!link) continue;
      for (const s of await this.locked(o.tenantId, link.product))
        await this.queue({
          partnerId,
          externalOrgId: o.externalOrgId,
          externalUserId: s.externalUserId,
          changedAt: new Date(),
        });
    }
  }

  async tick(): Promise<void> {
    if (this.running || jobsPaused()) return;
    this.running = true;
    try {
      for (let i = 0; i < 50; i++) {
        const now = new Date();
        const row = await this.outbox.findOneAndUpdate(
          {
            status: 'pending',
            nextAttemptAt: { $lte: now },
            $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }],
          },
          { $set: { lockedUntil: new Date(now.getTime() + 30_000) } },
          { sort: { nextAttemptAt: 1 }, returnDocument: 'after' },
        );
        if (!row) break;
        await this.deliver(row);
      }
    } catch (e) {
      this.log.warn(`partner safety notices: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async deliver(row: OutboxDoc) {
    const p = await this.partners.findOne({ _id: row.partnerId, revokedAt: null });
    if (!p?.safetyNotice?.url) {
      await this.outbox.deleteOne({ _id: row._id });
      return;
    }
    // Found again each time: the organization may have been joined with another one meanwhile.
    const org = (await this.raw
      .collection('partner_orgs')
      .findOne({ partnerId: row.partnerId, externalOrgId: row.externalOrgId })) as {
      tenantId: string;
    } | null;
    const person =
      org &&
      (await this.people.findOne({
        tenantId: org.tenantId,
        module: p.product ?? 'sampforce',
        externalUserId: row.externalUserId,
      }));
    if (!person) {
      await this.outbox.deleteOne({ _id: row._id });
      return;
    }
    // Read now, not when it was queued: a late delivery must not lock someone who was let back in.
    const error = await this.post(p, {
      event: 'account.access_changed',
      at: row.changedAt.toISOString(),
      externalOrgId: row.externalOrgId,
      person: await this.status(person.tenantId, person.userId, row.externalUserId),
    });
    const attempts = row.attempts + 1;
    const delay = WEBHOOK_BACKOFF_MS[attempts - 1];
    const done = await this.outbox.updateOne(
      { _id: row._id, version: row.version },
      {
        $set: {
          status: !error ? 'delivered' : delay === undefined ? 'dead' : 'pending',
          attempts,
          lastError: error,
          lockedUntil: null,
          nextAttemptAt: error && delay !== undefined ? new Date(Date.now() + delay) : null,
        },
      },
    );
    // It changed again meanwhile: that newer change goes next.
    if (!done.matchedCount)
      await this.outbox.updateOne({ _id: row._id }, { $set: { lockedUntil: null } });
  }

  /** Returns what went wrong, or null. */
  private async post(p: PartnerNoticeDoc, notice: PartnerSafetyNotice): Promise<string | null> {
    const n = p.safetyNotice!;
    const body = JSON.stringify(notice);
    let error: string | null = null;
    try {
      const res = await fetch(n.url!, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'SampConnect-Webhooks/1',
          'sampledge-signature': signPayload(decryptSecret(n.secretEnc), body),
          'sampledge-event': notice.event,
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) error = `The app answered ${res.status}`;
      await res.body?.cancel().catch(() => {});
    } catch (e) {
      error = (e as Error).message.slice(0, 300);
    }
    await this.partners.updateOne(
      { _id: p._id, 'safetyNotice.url': n.url },
      {
        $set: {
          'safetyNotice.lastAt': new Date(),
          'safetyNotice.lastOk': !error,
          'safetyNotice.lastError': error,
        },
      },
    );
    return error;
  }
}
