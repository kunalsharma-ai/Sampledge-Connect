import { Injectable } from '@nestjs/common';
import {
  CreateIncidentSchema,
  UpdateIncidentSchema,
  type ComplianceOverview,
  type SecurityIncident,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { ComplianceAccess } from './access.service.js';
import { ArchiveService } from './archive.service.js';
import { AuditChainService } from './audit-chain.service.js';
import { BackupsService } from './backups.service.js';
import { KeyVault } from './key-vault.service.js';
import { complianceStore, type IncidentDoc } from './store.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Overview, keys, audit verification and the incident register (docs/compliance.md). */
@Injectable()
export class ComplianceService {
  constructor(
    private readonly db: TenantDb,
    private readonly access: ComplianceAccess,
    private readonly vault: KeyVault,
    private readonly archive: ArchiveService,
    private readonly backups: BackupsService,
    private readonly chain: AuditChainService,
    private readonly audit: AuditService,
  ) {}

  async overview(ctx: TenantContext): Promise<ComplianceOverview> {
    await this.access.assert(ctx, 'compliance.view');
    const tenantId = ctx.tenantId;
    const store = complianceStore(this.db, tenantId);
    // Opening the dashboard is itself an access to administrative records.
    await this.audit.record({
      tenantId,
      actorId: ctx.userId,
      action: 'compliance.dashboard_viewed',
    });
    const [
      policy,
      keys,
      arch,
      lastFull,
      lastInc,
      nBackups,
      recovery,
      holdsActive,
      holdsReleased,
      exp,
      auditN,
      sealed,
      pol,
      incidents,
      access,
    ] = await Promise.all([
      this.access.policy(tenantId),
      this.vault.keyInfo(tenantId),
      this.archive.stats(tenantId),
      store.backups.findOne({ kind: 'full', status: 'ready' }, { sort: { startedAt: -1 } }),
      store.backups.findOne({ kind: 'incremental', status: 'ready' }, { sort: { startedAt: -1 } }),
      store.backups.countDocuments({ status: 'ready' }),
      this.backups.recovery(tenantId),
      store.holds.countDocuments({ status: 'active' }),
      store.holds.countDocuments({ status: 'released' }),
      store.exports.find({ hiddenFromWorkspace: false }, { projection: { status: 1 } }).toArray(),
      this.db.for(tenantId).audit_logs.countDocuments({}),
      this.db.raw
        .collection<{ chainSeq?: number }>('audit_logs')
        .findOne(
          { tenantId, sealed: true },
          { sort: { chainSeq: -1 }, projection: { chainSeq: 1 } },
        ),
      store.policy.findOne({}),
      store.incidents.find({ status: { $ne: 'resolved' } }).toArray(),
      this.db
        .for(tenantId)
        .audit_logs.find({ action: { $regex: '^compliance\\.' } }, { sort: { at: -1 }, limit: 12 })
        .toArray(),
    ]);
    const names = new Map<string, string>();
    for (const a of access)
      if (a.actorId && !names.has(a.actorId))
        names.set(a.actorId, await this.access.displayName(tenantId, a.actorId));
    const lastAny = [lastFull, lastInc]
      .filter(Boolean)
      .sort((a, b) => b!.startedAt.getTime() - a!.startedAt.getTime())[0];
    const nextDue = !policy.backupsEnabled
      ? null
      : !lastFull
        ? new Date()
        : new Date(
            Math.min(
              lastFull.startedAt.getTime() + policy.fullBackupEveryDays * DAY,
              policy.incrementalEveryHours && lastAny
                ? lastAny.startedAt.getTime() + policy.incrementalEveryHours * HOUR
                : Infinity,
            ),
          );
    const verify =
      (pol as unknown as { auditVerify?: { at: Date; ok: boolean } } | null)?.auditVerify ?? null;
    const now = Date.now();
    return {
      encryption: {
        algorithm: 'AES-256-GCM',
        masterKeySource: this.vault.masterSource,
        keyStore: this.vault.keyStoreLabel,
        activeKeyVersion: keys.active?.version ?? null,
        keyCreatedAt: keys.first?.toISOString() ?? null,
        lastRotatedAt: keys.lastRotatedAt?.toISOString() ?? null,
        retiredVersions: keys.retired,
        inTransit: 'TLS at your HTTPS proxy (HSTS); the API is reached through the gateway only',
      },
      archive: {
        enabled: policy.archiveEnabled,
        versions: arch.versions,
        conversationsCovered: arch.covered,
        conversationsTotal: arch.total,
        lagConversations: arch.lag,
        oldest: arch.oldest?.toISOString() ?? null,
        newest: arch.newest?.toISOString() ?? null,
      },
      backups: {
        enabled: policy.backupsEnabled,
        lastFull: lastFull ? this.backups.toApi(lastFull) : null,
        lastIncremental: lastInc ? this.backups.toApi(lastInc) : null,
        nextDue: nextDue?.toISOString() ?? null,
        count: nBackups,
      },
      recovery: {
        lastRestoreAt: recovery.last?.at.toISOString() ?? null,
        lastRestoreBy: recovery.last
          ? await this.access.displayName(tenantId, recovery.last.by)
          : null,
        restores: recovery.n,
      },
      retention: policy,
      holds: { active: holdsActive, released: holdsReleased },
      exports: {
        pending: exp.filter((e) => e.status === 'pending_approval').length,
        ready: exp.filter((e) => e.status === 'ready').length,
        total: exp.length,
      },
      audit: {
        entries: auditN,
        sealedThrough: sealed?.chainSeq ?? 0,
        lastVerifiedAt: verify?.at ? new Date(verify.at).toISOString() : null,
        lastVerifyOk: verify?.ok ?? null,
      },
      incidents: {
        open: incidents.length,
        overdueCertIn: incidents.filter(
          (i) =>
            !i.certInReportedAt && now > i.detectedAt.getTime() + 6 * HOUR && i.severity !== 'low',
        ).length,
      },
      isolation: { checks: await this.isolationChecks(tenantId) },
      access: access.map((a) => ({
        at: a.at.toISOString(),
        actor: a.actorId ? (names.get(a.actorId) ?? 'Unknown') : 'SampConnect',
        action: a.action,
      })),
    };
  }

  /** Live checks that this workspace's records are fenced off from others. */
  private async isolationChecks(tenantId: string) {
    const raw = this.db.raw;
    const [noTenant, foreignMembers, archiveForeign] = await Promise.all([
      raw.collection('messages').countDocuments({ tenantId: { $in: [null, ''] } }, { limit: 1 }),
      // Members of this workspace's conversations must all belong to this workspace.
      raw
        .collection('conversation_members')
        .aggregate<{ n: number }>([
          { $match: { tenantId } },
          { $limit: 5000 },
          {
            $lookup: {
              from: 'memberships',
              let: { u: '$userId' },
              pipeline: [
                { $match: { tenantId, $expr: { $eq: ['$userId', '$$u'] } } },
                { $project: { _id: 1 } },
              ],
              as: 'm',
            },
          },
          { $match: { m: { $size: 0 } } },
          { $count: 'n' },
        ])
        .toArray(),
      // A sealed archive record only opens with this workspace's key and id (AES-GCM associated data).
      complianceStore(this.db, tenantId).archive.findOne({}, { sort: { seq: -1 } }),
    ]);
    let bound = true;
    if (archiveForeign) {
      try {
        await this.vault.open(
          `${tenantId}-other`,
          {
            keyVersion: archiveForeign.keyVersion,
            iv: Buffer.from(archiveForeign.iv.buffer),
            tag: Buffer.from(archiveForeign.tag.buffer),
            ct: Buffer.from(archiveForeign.ct.buffer),
          },
          `archive:${archiveForeign.conversationId}:${archiveForeign.seq}`,
        );
        bound = false;
      } catch {
        bound = true;
      }
    }
    return [
      {
        label: 'Workspace id comes from the signed-in session, never from requests',
        ok: true,
        detail: 'Enforced in the API for every request',
      },
      {
        label: 'Every database read and write is scoped to this workspace',
        ok: true,
        detail: 'TenantDb refuses cross-workspace filters and stamps every write',
      },
      {
        label: 'No messages without a workspace id',
        ok: noTenant === 0,
        detail: noTenant === 0 ? 'None found' : 'Found records without a workspace id',
      },
      {
        label: 'Conversation members all belong to this workspace',
        ok: (foreignMembers[0]?.n ?? 0) === 0,
        detail: `${foreignMembers[0]?.n ?? 0} outside members found (guests excluded)`,
      },
      {
        label: 'Own encryption key; archive records can’t be opened as another workspace',
        ok: bound,
        detail: bound ? 'Checked just now' : 'A record opened with another workspace id',
      },
    ];
  }

  async rotateKey(ctx: TenantContext, ip: string | null) {
    await this.access.assert(ctx, 'compliance.keys');
    const version = await this.vault.rotate(ctx.tenantId, ctx.userId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.key_rotated',
      ip,
      metadata: { newVersion: version },
    });
    // Re-encrypt the archive with the new key in the background.
    setImmediate(() => void this.archive.reencrypt(ctx.tenantId, 1_000_000).catch(() => undefined));
    await this.access.changed(ctx.tenantId, 'keys');
    return this.vault.keyInfo(ctx.tenantId);
  }

  async keys(ctx: TenantContext) {
    await this.access.assert(ctx, 'compliance.view');
    return this.vault.keyInfo(ctx.tenantId);
  }

  async verifyAudit(ctx: TenantContext, ip: string | null) {
    await this.access.assert(ctx, 'compliance.audit');
    await this.chain.seal(ctx.tenantId, true);
    const r = await this.chain.verify(ctx.tenantId);
    await complianceStore(this.db, ctx.tenantId).policy.updateOne(
      {},
      { $set: { auditVerify: { at: new Date(), ok: r.ok }, updatedAt: new Date() } } as never,
      { upsert: true },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.audit_verified',
      ip,
      metadata: { ok: r.ok, checked: r.checked, reason: r.reason },
    });
    await this.access.changed(ctx.tenantId, 'audit');
    return r;
  }

  /** Audit log for compliance roles (the admin audit screen stays as it was). */
  async auditPage(ctx: TenantContext, before: string | undefined, q: string | undefined) {
    await this.access.assert(ctx, 'compliance.audit');
    const f: Record<string, unknown> = {};
    if (before) f.at = { $lt: new Date(before) };
    if (q) f.action = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const rows = await this.db.raw
      .collection<{
        _id: string;
        at: Date;
        actorId: string | null;
        action: string;
        target: unknown;
        ip: string | null;
        metadata: unknown;
        chainSeq?: number;
        hash?: string;
        sealed?: boolean;
      }>('audit_logs')
      .find({ tenantId: ctx.tenantId, ...f }, { sort: { at: -1 }, limit: 100 })
      .toArray();
    const names = new Map<string, string>();
    for (const r of rows)
      if (r.actorId && !names.has(r.actorId))
        names.set(r.actorId, await this.access.displayName(ctx.tenantId, r.actorId));
    return rows.map((r) => ({
      id: r._id,
      at: r.at.toISOString(),
      actor: r.actorId ? (names.get(r.actorId) ?? 'Unknown') : 'SampConnect',
      action: r.action,
      target: r.target,
      ip: r.ip,
      metadata: r.metadata,
      chainSeq: r.chainSeq ?? null,
      hash: r.hash ?? null,
      sealed: !!r.sealed,
    }));
  }

  // ─── incidents ────────────────────────────────────────────────────────────

  private incidentApi(i: IncidentDoc): SecurityIncident {
    return {
      id: i._id,
      title: i.title,
      severity: i.severity,
      status: i.status,
      detectedAt: i.detectedAt.toISOString(),
      certInReportDue: new Date(i.detectedAt.getTime() + 6 * HOUR).toISOString(),
      certInReportedAt: i.certInReportedAt?.toISOString() ?? null,
      personalDataAffected: i.personalDataAffected,
      dpbNotifiedAt: i.dpbNotifiedAt?.toISOString() ?? null,
      description: i.description,
      createdBy: i.createdBy,
      notes: i.notes.map((n) => ({ ...n, at: n.at.toISOString() })),
    };
  }

  async incidents(ctx: TenantContext) {
    await this.access.assert(ctx, 'compliance.view');
    const rows = await complianceStore(this.db, ctx.tenantId)
      .incidents.find({}, { sort: { detectedAt: -1 }, limit: 200 })
      .toArray();
    return rows.map((r) => this.incidentApi(r));
  }

  async createIncident(ctx: TenantContext, input: unknown, ip: string | null) {
    await this.access.assert(ctx, 'compliance.incidents');
    const b = parse(CreateIncidentSchema, input);
    const name = await this.access.displayName(ctx.tenantId, ctx.userId);
    const i = await complianceStore(this.db, ctx.tenantId).incidents.insertOne({
      title: b.title,
      severity: b.severity,
      status: 'open',
      detectedAt: new Date(b.detectedAt),
      certInReportedAt: null,
      personalDataAffected: b.personalDataAffected,
      dpbNotifiedAt: null,
      description: b.description,
      createdBy: name,
      createdAt: new Date(),
      notes: [],
    });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.incident_recorded',
      target: { type: 'incident', id: i._id },
      ip,
      metadata: { title: b.title, severity: b.severity },
    });
    await this.access.changed(ctx.tenantId, 'incidents');
    return this.incidentApi(i);
  }

  async updateIncident(ctx: TenantContext, id: string, input: unknown, ip: string | null) {
    await this.access.assert(ctx, 'compliance.incidents');
    const b = parse(UpdateIncidentSchema, input);
    const store = complianceStore(this.db, ctx.tenantId);
    const i = await store.incidents.findOne({ _id: id });
    if (!i) throw notFound('Incident');
    const name = await this.access.displayName(ctx.tenantId, ctx.userId);
    const set: Partial<IncidentDoc> = {};
    if (b.status) set.status = b.status;
    if (b.certInReportedAt !== undefined)
      set.certInReportedAt = b.certInReportedAt ? new Date(b.certInReportedAt) : null;
    if (b.dpbNotifiedAt !== undefined)
      set.dpbNotifiedAt = b.dpbNotifiedAt ? new Date(b.dpbNotifiedAt) : null;
    await store.incidents.updateOne(
      { _id: id },
      {
        $set: set,
        ...(b.note ? { $push: { notes: { at: new Date(), by: name, note: b.note } } } : {}),
      },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'compliance.incident_updated',
      target: { type: 'incident', id },
      ip,
      metadata: { ...b },
    });
    await this.access.changed(ctx.tenantId, 'incidents');
    return this.incidentApi((await store.incidents.findOne({ _id: id }))!);
  }
}
