import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  PLATFORM_AUDIT_AREA_PATTERNS,
  PlatformAuditQuerySchema,
  platformAuditArea,
  platformAuditLabel,
  type AuditVerification,
  type PlatformAuditEntry,
  type PlatformAuditPage,
  type PlatformAuditQuery,
} from '@sampledge/contracts';
import { canonicalJson } from '../common/canonical-json.js';
import { csv } from '../common/csv.js';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { PlatformAuditDoc } from '../database/documents.js';
import { newId, TenantDb } from '../database/tenant-db.js';
import { AuditService } from '../audit/audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const GENESIS = '0'.repeat(64);
const EXPORT_MAX = 50_000;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function entryHash(e: PlatformAuditDoc, seq: number, prevHash: string) {
  return createHash('sha256')
    .update(
      canonicalJson([
        prevHash,
        seq,
        e._id,
        e.action,
        e.at,
        e.tenantId,
        e.actor,
        e.target,
        e.metadata,
        e.ip,
      ]),
    )
    .digest('hex');
}

/** What changed, however the action recorded it: a list of fields, or one before and after. */
function changesOf(m: Record<string, unknown>): PlatformAuditEntry['changes'] {
  const text = (v: unknown) =>
    v === null || v === undefined || v === ''
      ? null
      : typeof v === 'object'
        ? JSON.stringify(v)
        : String(v);
  if (Array.isArray(m.fields))
    return (m.fields as { field?: string; label?: string; before?: unknown; after?: unknown }[])
      .filter((f) => f && f.field !== 'reason')
      .map((f) => ({
        label: f.label ?? f.field ?? '',
        before: text(f.before),
        after: text(f.after),
      }));
  if ('from' in m || 'to' in m)
    return [{ label: 'Value', before: text(m.from), after: text(m.to) }];
  if ('before' in m || 'after' in m)
    return [{ label: 'Value', before: text(m.before), after: text(m.after) }];
  return [];
}

function reasonOf(m: Record<string, unknown>): string | null {
  const inFields = Array.isArray(m.fields)
    ? (m.fields as { field?: string; after?: unknown }[]).find((f) => f?.field === 'reason')?.after
    : null;
  const r = m.reason ?? inFields ?? m.note;
  return typeof r === 'string' && r ? r : null;
}

export interface PlatformAuditInput {
  /** The Console Admin, or null for the system (the deletion worker). */
  ctx: TenantContext | null;
  action: string;
  /** The organization it affected. */
  tenantId?: string | null;
  target?: { type: string; id: string; label: string } | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  /**
   * Also write this action to the organization's own audit log, so its owners see what
   * SampConnect did to their organization.
   */
  orgAction?: string;
}

/** Append-only log of what Console Admins do, across organizations. */
@Injectable()
export class PlatformAudit {
  private readonly log = new Logger('PlatformAudit');
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
  ) {}

  async record(e: PlatformAuditInput): Promise<void> {
    try {
      let actor: PlatformAuditDoc['actor'] = null;
      if (e.ctx) {
        const [u, t] = await Promise.all([
          this.db
            .for(e.ctx.tenantId)
            .users.findOne({ _id: e.ctx.userId }, { projection: { displayName: 1, email: 1 } }),
          this.db.tenants.findOne({ _id: e.ctx.tenantId }, { projection: { name: 1 } }),
        ]);
        actor = {
          tenantId: e.ctx.tenantId,
          userId: e.ctx.userId,
          name: u?.displayName ?? 'Console Admin',
          email: u?.email ?? '',
          orgName: t?.name ?? '',
        };
      }
      await this.append({
        _id: newId(),
        action: e.action,
        at: new Date(),
        tenantId: e.tenantId ?? null,
        actor,
        target: e.target ?? null,
        // As it reads back from the database, so the hash can be checked later.
        metadata: JSON.parse(JSON.stringify(e.metadata ?? {})) as Record<string, unknown>,
        ip: e.ip ?? null,
      });
      if (e.orgAction && e.tenantId)
        await this.audit.record({
          tenantId: e.tenantId,
          actorId: null,
          action: e.orgAction,
          target: { type: 'tenant', id: e.tenantId },
          metadata: { by: 'SampConnect', ...(e.metadata ?? {}) },
        });
      this.realtime.toPlatform('platform:changed', { area: 'audit' });
    } catch (err) {
      this.log.error(`Failed to write platform audit ${e.action}: ${(err as Error).message}`);
    }
  }

  /**
   * Adds an entry to the chain: each holds the hash of the one before, so changing or removing
   * any of them shows (`verify`). The unique `seq` makes two servers writing at once take turns.
   */
  private async append(doc: PlatformAuditDoc) {
    for (let attempt = 0; ; attempt++) {
      const last = await this.db.platformAudit.findOne(
        { seq: { $gt: 0 } },
        { sort: { seq: -1 }, projection: { seq: 1, hash: 1 } },
      );
      const seq = (last?.seq ?? 0) + 1;
      const prevHash = last?.hash ?? GENESIS;
      try {
        await this.db.platformAudit.insertOne({
          ...doc,
          seq,
          prevHash,
          hash: entryHash(doc, seq, prevHash),
        });
        await this.db.platformSettings.updateOne(
          { _id: 'audit_chain' },
          { $max: { auditSeq: seq }, $set: { updatedAt: new Date() } },
          { upsert: true },
        );
        return;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000 || attempt >= 50) throw err;
        await new Promise((r) => setTimeout(r, Math.random() * 20));
      }
    }
  }

  /** Reads the whole chain and says whether anything was changed or removed. */
  async verify(): Promise<AuditVerification> {
    const [head, unprotected] = await Promise.all([
      this.db.platformSettings.findOne({ _id: 'audit_chain' }),
      this.db.platformAudit.countDocuments({ seq: { $exists: false } }),
    ]);
    let seq = 0;
    let prevHash = GENESIS;
    const end = (problem: string | null): AuditVerification => ({
      ok: !problem,
      checked: seq,
      unprotected,
      problem,
    });
    const rows = this.db.platformAudit.find({ seq: { $gt: 0 } }, { sort: { seq: 1 } });
    for await (const r of rows) {
      if (r.seq !== seq + 1) return end(`Entry ${seq + 1} is missing.`);
      if (r.prevHash !== prevHash || r.hash !== entryHash(r, r.seq, prevHash))
        return end(`Entry ${r.seq} was changed (${r.at.toISOString()}).`);
      seq = r.seq;
      prevHash = r.hash;
    }
    if ((head?.auditSeq ?? 0) > seq) return end(`Entries after ${seq} are missing.`);
    return end(null);
  }

  /** CSV of the filtered log, newest first, up to 50,000 rows. The export is audited too. */
  async exportCsv(ctx: TenantContext, query: unknown, ip: string | null): Promise<string> {
    const q = parse(PlatformAuditQuerySchema, { ...(query as object), before: undefined });
    const rows = await this.db.platformAudit
      .find(this.filter(q), { sort: { at: -1, _id: -1 }, limit: EXPORT_MAX })
      .toArray();
    const items = await this.entries(rows);
    await this.record({
      ctx,
      action: 'platform.admin_audit_exported',
      tenantId: q.tenantId ?? null,
      metadata: { rows: items.length },
      ip,
    });
    return csv(
      [
        'time',
        'action',
        'description',
        'console_admin',
        'console_admin_email',
        'organization',
        'target',
        'before',
        'after',
        'reason',
        'ip',
      ],
      items.map((e) => [
        e.at,
        e.action,
        e.label,
        e.actor?.name ?? 'SampConnect (automatic)',
        e.actor?.email,
        e.org?.name,
        e.target?.label,
        e.changes.map((c) => `${c.label}: ${c.before ?? '-'}`).join('; '),
        e.changes.map((c) => `${c.label}: ${c.after ?? '-'}`).join('; '),
        e.reason,
        e.ip,
      ]),
    );
  }

  private filter(q: PlatformAuditQuery): Filter<PlatformAuditDoc> {
    const and: Filter<PlatformAuditDoc>[] = [];
    if (q.area) and.push({ action: { $regex: PLATFORM_AUDIT_AREA_PATTERNS[q.area] } });
    if (q.tenantId) and.push({ tenantId: q.tenantId });
    if (q.from) and.push({ at: { $gte: new Date(`${q.from}T00:00:00Z`) } });
    if (q.to) and.push({ at: { $lt: new Date(Date.parse(`${q.to}T00:00:00Z`) + 86_400_000) } });
    if (q.q) {
      const re = new RegExp(escapeRe(q.q), 'i');
      and.push({
        $or: [
          { action: re },
          { 'actor.name': re },
          { 'actor.email': re },
          { 'target.label': re },
          { ip: re },
          { 'metadata.reason': re },
          { 'metadata.name': re },
        ],
      } as Filter<PlatformAuditDoc>);
    }
    if (q.before) {
      const [ms, id] = q.before.split('_');
      const at = new Date(Number(ms));
      if (!id || Number.isNaN(at.getTime())) throw new AppError('VALIDATION_FAILED', 'Bad cursor');
      and.push({
        $or: [{ at: { $lt: at } }, { at, _id: { $lt: id } }],
      } as Filter<PlatformAuditDoc>);
    }
    return and.length ? { $and: and } : {};
  }

  async page(query: unknown): Promise<PlatformAuditPage> {
    const q = parse(PlatformAuditQuerySchema, query);
    const rows = await this.db.platformAudit
      .find(this.filter(q), {
        sort: { at: -1, _id: -1 },
        limit: q.limit + 1,
      })
      .toArray();
    const more = rows.length > q.limit;
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return {
      items: await this.entries(page),
      nextCursor: more && last ? `${last.at.getTime()}_${last._id}` : null,
    };
  }

  async forOrg(tenantId: string, limit = 20): Promise<PlatformAuditEntry[]> {
    const rows = await this.db.platformAudit
      .find({ tenantId }, { sort: { at: -1, _id: -1 }, limit })
      .toArray();
    return this.entries(rows);
  }

  private async entries(rows: PlatformAuditDoc[]): Promise<PlatformAuditEntry[]> {
    const ids = [...new Set(rows.map((r) => r.tenantId).filter((x): x is string => !!x))];
    const orgs = ids.length
      ? await this.db.tenants.find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray()
      : [];
    const name = new Map(orgs.map((o) => [o._id, o.name]));
    return rows.map((r) => ({
      id: r._id,
      at: r.at.toISOString(),
      action: r.action,
      label: platformAuditLabel(r.action),
      area: platformAuditArea(r.action),
      actor: r.actor
        ? { name: r.actor.name, email: r.actor.email, orgName: r.actor.orgName }
        : null,
      org: r.tenantId
        ? {
            tenantId: r.tenantId,
            name:
              name.get(r.tenantId) ??
              (typeof r.metadata?.orgName === 'string'
                ? r.metadata.orgName
                : 'Deleted organization'),
          }
        : null,
      target: r.target,
      ip: r.ip,
      reason: reasonOf(r.metadata ?? {}),
      changes: changesOf(r.metadata ?? {}),
      metadata: r.metadata ?? {},
    }));
  }
}
