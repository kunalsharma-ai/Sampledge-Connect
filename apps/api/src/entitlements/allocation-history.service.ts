import { Injectable } from '@nestjs/common';
import {
  ALLOCATION_ACTIONS,
  WORKSPACE_LIMIT_LABELS,
  type AllocationChange,
  type AllocationFieldChange,
  type AllocationHistoryEntry,
  type AllocationHistoryPage,
  type OverrideSubject,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { readRule } from './resolve.js';

const SUBJECT_ROLE_NAMES: Record<string, string> = {
  admin: 'Admins',
  member: 'Members',
  guest: 'Guests',
};

/**
 * Feature allocation history (docs/feature-allocation.md): every change SampConnect's console
 * makes to a workspace's features and limits, and every change the workspace makes to how it
 * shares them, with the value before and after. Written into the workspace's own tamper-evident
 * audit log, so the console and the workspace read the same record.
 */
@Injectable()
export class AllocationHistory {
  constructor(
    private readonly db: TenantDb,
    private readonly audit: AuditService,
  ) {}

  /** Per-feature differences between two rule sets. */
  static diff(
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    label: (key: string) => string,
  ): AllocationChange[] {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    const out: AllocationChange[] = [];
    for (const k of keys) {
      const b = readRule(before[k]);
      const a = readRule(after[k]);
      if (JSON.stringify(b) === JSON.stringify(a)) continue;
      out.push({ feature: k, label: label(k), before: b, after: a });
    }
    return out;
  }

  static fieldDiff(before: object, after: object): AllocationFieldChange[] {
    const b = before as Record<string, unknown>;
    const a = after as Record<string, unknown>;
    return Object.keys({ ...b, ...a })
      .filter((k) => JSON.stringify(b[k] ?? null) !== JSON.stringify(a[k] ?? null))
      .map((k) => ({
        field: k,
        label: (WORKSPACE_LIMIT_LABELS as Record<string, string>)[k] ?? k,
        before: b[k] ?? null,
        after: a[k] ?? null,
      }));
  }

  async subjectName(tenantId: string, kind: OverrideSubject, id: string | null): Promise<string> {
    if (kind === 'workspace') return 'Whole workspace';
    if (kind === 'role') return SUBJECT_ROLE_NAMES[id ?? ''] ?? id ?? '';
    const t = this.db.for(tenantId);
    if (kind === 'group')
      return (
        (await t.member_groups.findOne({ _id: id ?? '' }, { projection: { name: 1 } }))?.name ??
        'Deleted group'
      );
    return (
      (await t.users.findOne({ _id: id ?? '' }, { projection: { displayName: 1 } }))?.displayName ??
      'Former member'
    );
  }

  async record(e: {
    ctx: TenantContext;
    tenantId: string;
    by: 'sampconnect' | 'workspace';
    subject: OverrideSubject;
    subjectId: string | null;
    changes: AllocationChange[];
    note?: string;
    ip?: string | null;
  }) {
    if (!e.changes.length) return;
    const actor =
      e.by === 'sampconnect'
        ? 'SampConnect'
        : ((
            await this.db
              .for(e.ctx.tenantId)
              .users.findOne({ _id: e.ctx.userId }, { projection: { displayName: 1 } })
          )?.displayName ?? 'Someone');
    await this.audit.record({
      tenantId: e.tenantId,
      actorId: e.by === 'workspace' ? e.ctx.userId : null,
      action:
        e.by === 'sampconnect'
          ? 'features.allocated_by_sampconnect'
          : 'features.shared_in_workspace',
      target: { type: e.subject, id: e.subjectId ?? e.tenantId },
      ip: e.ip ?? null,
      metadata: {
        by: actor,
        subject: e.subject,
        subjectId: e.subjectId,
        subjectName: await this.subjectName(e.tenantId, e.subject, e.subjectId),
        changes: e.changes,
        note: e.note ?? '',
      },
    });
  }

  async page(tenantId: string, before: string | null, limit = 50): Promise<AllocationHistoryPage> {
    const t = this.db.for(tenantId);
    const filter: Record<string, unknown> = { action: { $in: [...ALLOCATION_ACTIONS] } };
    if (before) filter.at = { $lt: new Date(before) };
    const rows = await t.audit_logs
      .find(filter as never, { sort: { at: -1 }, limit: Math.min(limit, 200) + 1 })
      .toArray();
    const more = rows.length > limit;
    const page = rows.slice(0, limit);
    const actorIds = [...new Set(page.map((r) => r.actorId).filter((x): x is string => !!x))];
    const targetIds = [...new Set(page.map((r) => r.target?.id).filter((x): x is string => !!x))];
    const users = await t.users
      .find({ _id: { $in: [...actorIds, ...targetIds] } }, { projection: { displayName: 1 } })
      .toArray();
    const nameOf = (id: string | null | undefined) =>
      users.find((u) => u._id === id)?.displayName ?? null;
    const entries: AllocationHistoryEntry[] = page.map((r) => {
      const m = (r.metadata ?? {}) as Record<string, unknown>;
      const bySc = r.action.endsWith('_by_sampconnect') || r.action.endsWith('_by_platform');
      const isLimits = r.action === 'tenant.limits_changed_by_platform';
      const isAdmin = r.action.startsWith('admin.');
      return {
        id: String(r._id),
        at: r.at.toISOString(),
        action: r.action,
        by: bySc ? 'sampconnect' : 'workspace',
        actorName: bySc ? 'SampConnect' : (nameOf(r.actorId) ?? (m.by as string) ?? 'Someone'),
        subject: isLimits
          ? { kind: 'limits', id: null, name: 'Workspace limits' }
          : isAdmin
            ? {
                kind: 'admin',
                id: r.target?.id ?? null,
                name: nameOf(r.target?.id) ?? 'Former member',
              }
            : {
                kind: (m.subject as OverrideSubject) ?? 'workspace',
                id: (m.subjectId as string | null) ?? null,
                name: (m.subjectName as string) ?? '',
              },
        changes: Array.isArray(m.changes) ? (m.changes as AllocationChange[]) : [],
        fields: Array.isArray(m.fields)
          ? (m.fields as AllocationFieldChange[])
          : isAdmin
            ? adminFields(r.action, m)
            : [],
        note: typeof m.note === 'string' ? m.note : '',
        ip: r.ip ?? null,
      };
    });
    return { entries, nextBefore: more ? (page.at(-1)?.at.toISOString() ?? null) : null };
  }
}

/** Older admin events carry their values loosely; show what they have. */
function adminFields(action: string, m: Record<string, unknown>): AllocationFieldChange[] {
  if (Array.isArray(m.fields)) return m.fields as AllocationFieldChange[];
  const level = m.level as string | undefined;
  const perms = m.permissions;
  const after =
    action === 'admin.demoted'
      ? 'Not a Super Admin'
      : level
        ? `${level === 'full' ? 'Full access' : 'Custom access'}${Array.isArray(perms) ? ` (${perms.length} powers)` : ''}`
        : null;
  return after ? [{ field: 'access', label: 'Admin access', before: null, after }] : [];
}
