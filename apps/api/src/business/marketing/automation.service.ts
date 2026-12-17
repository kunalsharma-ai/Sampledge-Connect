import { Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  CHANNEL_GUIDES,
  EnrolSchema,
  WorkflowInputSchema,
  WorkflowTestSchema,
  WORKFLOW_STATUSES,
  stepParentChain,
  type EnrollmentStatus,
  type Workflow,
  type WorkflowCounts,
  type WorkflowLogEntry,
  type WorkflowRun,
  type WorkflowTestResult,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import type {
  MarketingEnrollmentDoc,
  MarketingWorkflowDoc,
  MarketingWorkflowLogDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { AuditService } from '../../audit/audit.service.js';
import { BusinessAccessService } from '../business-access.service.js';
import { AutomationEngine } from './automation.engine.js';
import { MarketingService } from './marketing.service.js';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const OPEN: EnrollmentStatus[] = ['running', 'waiting', 'paused'];
const MAX_WORKFLOWS = 200;

/** Business → Automation (docs/automation.md): workflows, test runs, runs and their log. */
@Injectable()
export class AutomationService {
  constructor(
    private readonly db: TenantDb,
    private readonly mkt: MarketingService,
    private readonly engine: AutomationEngine,
    private readonly access: BusinessAccessService,
    private readonly audit: AuditService,
  ) {}

  private t(tenantId: string) {
    return this.db.for(tenantId);
  }

  private log(
    ctx: TenantContext,
    action: string,
    id: string,
    metadata: Record<string, unknown> = {},
  ) {
    return this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      target: { type: 'workflow', id },
      metadata,
    });
  }

  private async changed(ctx: TenantContext, id?: string) {
    this.engine.forget(ctx.tenantId);
    await this.engine.changed(ctx.tenantId, id);
  }

  private async names(tenantId: string, ids: string[]) {
    const want = [...new Set(ids.filter(Boolean))];
    if (!want.length) return new Map<string, string>();
    const rows = await this.t(tenantId)
      .users.find({ _id: { $in: want } }, { projection: { displayName: 1 } })
      .toArray();
    return new Map(rows.map((u) => [u._id, u.displayName]));
  }

  private async contactNames(tenantId: string, ids: string[]) {
    const want = [...new Set(ids)];
    if (!want.length) return new Map<string, string>();
    const rows = await this.t(tenantId)
      .crm_contacts.find({ _id: { $in: want } }, { projection: { name: 1 } })
      .toArray();
    return new Map(rows.map((c) => [c._id, c.name]));
  }

  // ─── builder options ────────────────────────────────────────────────────

  /** What the builder's pickers offer: templates, lists, stages, teammates, broadcasts, tags. */
  async options(ctx: TenantContext) {
    const t = this.t(ctx.tenantId);
    const [templates, audiences, stages, people, broadcasts, tags, channels] = await Promise.all([
      t.marketing_templates.find({}, { sort: { name: 1 }, limit: 500 }).toArray(),
      t.marketing_audiences.find({}, { sort: { name: 1 }, limit: 500 }).toArray(),
      t.crm_stages.find({}, { sort: { order: 1 } }).toArray(),
      this.access.holders(ctx.tenantId, 'crm'),
      t.broadcasts
        .find(
          { status: { $ne: 'draft' } },
          { sort: { updatedAt: -1 }, limit: 100, projection: { name: 1 } },
        )
        .toArray(),
      t.crm_contacts.distinct('tags', {}),
      this.mkt.channels(ctx.tenantId),
    ]);
    const names = await this.names(ctx.tenantId, people);
    return {
      templates: templates.map((x) => ({
        id: x._id,
        name: x.name,
        channel: x.channel,
        ready: x.channel !== 'whatsapp' || x.whatsapp?.status === 'approved',
      })),
      audiences: audiences.map((a) => ({ id: a._id, name: a.name, kind: a.kind })),
      stages: stages.map((s) => ({ id: s._id, name: s.name })),
      team: people
        .map((userId) => ({ userId, displayName: names.get(userId) ?? 'Someone' }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
      broadcasts: broadcasts.map((b) => ({ id: b._id, name: b.name })),
      tags: (tags as string[]).sort().slice(0, 300),
      channels,
    };
  }

  /** Contacts to test with or add by hand: name, email or phone. */
  async contacts(ctx: TenantContext, q: string) {
    const term = q.trim().slice(0, 60);
    const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const rows = await this.t(ctx.tenantId)
      .crm_contacts.find(term ? { $or: [{ name: re }, { emails: re }, { phones: re }] } : {}, {
        sort: { updatedAt: -1 },
        limit: 20,
        projection: { name: 1, emails: 1, phones: 1, lifecycle: 1 },
      })
      .toArray();
    return rows.map((c) => ({
      id: c._id,
      name: c.name,
      detail: c.emails[0] ?? c.phones[0] ?? '',
      lifecycle: c.lifecycle,
    }));
  }

  // ─── views ──────────────────────────────────────────────────────────────

  /** What stops a workflow from being turned on, in words. */
  async problems(
    w: Pick<MarketingWorkflowDoc, 'tenantId' | 'trigger' | 'filters' | 'steps' | 'start'>,
  ): Promise<string[]> {
    const out: string[] = [];
    const t = this.t(w.tenantId);
    if (!w.start || !w.steps.length) out.push('Add at least one step');
    const channels = await this.mkt.channels(w.tenantId);
    const crm = new Set(await this.access.holders(w.tenantId, 'crm'));
    const audiences = new Map(
      (await t.marketing_audiences.find({}, { projection: { kind: 1, name: 1 } }).toArray()).map(
        (a) => [a._id, a],
      ),
    );
    if (
      w.trigger.type === 'deal_stage_changed' &&
      w.trigger.stageId &&
      !(await t.crm_stages.countDocuments({ _id: w.trigger.stageId }))
    )
      out.push('Trigger: that pipeline stage was removed');
    const conds = [...w.filters, ...w.steps.flatMap((s) => (s.type === 'if' ? s.conditions : []))];
    if (conds.some((c) => c.kind === 'audience' && !audiences.has(c.value)))
      out.push('A condition uses a deleted audience');
    let n = 0;
    for (const s of w.steps) {
      n++;
      const at = `Step ${n}`;
      if (s.type === 'send')
        for (const x of s.content) {
          const label = CHANNEL_GUIDES[x.channel].label;
          const st = channels.find((c) => c.channel === x.channel);
          const tpl = await t.marketing_templates.findOne({ _id: x.templateId });
          if (st?.problem) out.push(`${at} · ${label}: ${st.problem}`);
          if (!tpl || tpl.channel !== x.channel) out.push(`${at} · ${label}: pick a template`);
          else if (tpl.channel === 'whatsapp' && tpl.whatsapp?.status !== 'approved')
            out.push(`${at} · WhatsApp: “${tpl.name}” is not approved by Meta yet`);
        }
      if (s.type === 'audience' && audiences.get(s.audienceId)?.kind !== 'list')
        out.push(`${at}: pick a list (segments fill themselves)`);
      if (s.type === 'assign_owner' && !s.userIds.some((u) => crm.has(u)))
        out.push(`${at}: none of the teammates can open the CRM`);
      if (s.type === 'notify' && !s.to.some((u) => u === 'owner' || crm.has(u)))
        out.push(`${at}: pick someone with CRM access`);
      if (s.type === 'follow_up' && s.assignee !== 'owner' && !crm.has(s.assignee))
        out.push(`${at}: the teammate can’t open the CRM`);
    }
    return [...new Set(out)];
  }

  private canEdit(ctx: TenantContext, w: MarketingWorkflowDoc) {
    return this.mkt.isManager(ctx) || w.createdBy === ctx.userId;
  }

  private async canActivate(ctx: TenantContext, w: MarketingWorkflowDoc) {
    if (this.mkt.isManager(ctx)) return true;
    // Without "Managers approve broadcasts", whoever made it may turn it on.
    return w.createdBy === ctx.userId && !(await this.mkt.settings(ctx.tenantId)).requireApproval;
  }

  private async counts(tenantId: string, ids: string[]) {
    const out = new Map<string, WorkflowCounts>();
    const stepStats = new Map<string, Workflow['stepStats']>();
    if (!ids.length) return { out, stepStats };
    const t = this.t(tenantId);
    const [byStatus, logs, sends] = await Promise.all([
      t.marketing_enrollments
        .aggregate<{ _id: { w: string; s: EnrollmentStatus }; n: number }>([
          { $match: { workflowId: { $in: ids } } },
          { $group: { _id: { w: '$workflowId', s: '$status' }, n: { $sum: 1 } } },
        ])
        .toArray(),
      t.marketing_workflow_logs
        .aggregate<{ _id: { w: string; s: string }; n: number }>([
          {
            $match: {
              workflowId: { $in: ids },
              stepId: { $ne: null },
              outcome: { $in: ['done', 'yes', 'no', 'waiting'] },
            },
          },
          { $group: { _id: { w: '$workflowId', s: '$stepId' }, n: { $sum: 1 } } },
        ])
        .toArray(),
      t.marketing_sends
        .aggregate<{
          _id: { w: string; s: string };
          sent: number;
          skipped: number;
          failed: number;
          clicked: number;
          replied: number;
        }>([
          { $match: { workflowId: { $in: ids } } },
          {
            $group: {
              _id: { w: '$workflowId', s: '$stepId' },
              sent: {
                $sum: { $cond: [{ $in: ['$status', ['sent', 'delivered', 'read']] }, 1, 0] },
              },
              skipped: { $sum: { $cond: [{ $eq: ['$status', 'skipped'] }, 1, 0] } },
              failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
              clicked: {
                $sum: { $cond: [{ $ne: [{ $ifNull: ['$clickedAt', null] }, null] }, 1, 0] },
              },
              replied: {
                $sum: { $cond: [{ $ne: [{ $ifNull: ['$repliedAt', null] }, null] }, 1, 0] },
              },
            },
          },
        ])
        .toArray(),
    ]);
    for (const id of ids) {
      out.set(id, { entered: 0, inside: 0, completed: 0, exited: 0, failed: 0 });
      stepStats.set(id, {});
    }
    for (const r of byStatus) {
      const c = out.get(r._id.w)!;
      c.entered += r.n;
      if (OPEN.includes(r._id.s)) c.inside += r.n;
      else if (r._id.s === 'completed') c.completed += r.n;
      else if (r._id.s === 'exited') c.exited += r.n;
      else if (r._id.s === 'failed') c.failed += r.n;
    }
    const blank = { done: 0, sent: 0, skipped: 0, failed: 0, clicked: 0, replied: 0 };
    for (const r of logs) {
      const m = stepStats.get(r._id.w)!;
      m[r._id.s] = { ...(m[r._id.s] ?? blank), done: r.n };
    }
    for (const r of sends) {
      const m = stepStats.get(r._id.w)!;
      const { _id, ...rest } = r;
      m[_id.s] = { ...(m[_id.s] ?? blank), ...rest };
    }
    return { out, stepStats };
  }

  private async views(
    ctx: TenantContext,
    rows: MarketingWorkflowDoc[],
    withProblems: boolean,
  ): Promise<Workflow[]> {
    const names = await this.names(
      ctx.tenantId,
      rows.map((r) => r.createdBy),
    );
    const { out, stepStats } = await this.counts(
      ctx.tenantId,
      rows.map((r) => r._id),
    );
    return Promise.all(
      rows.map(async (w) => ({
        id: w._id,
        name: w.name,
        description: w.description,
        trigger: w.trigger,
        filters: w.filters,
        start: w.start,
        steps: w.steps,
        reentry: w.reentry,
        reentryDays: w.reentryDays,
        exitOnReply: w.exitOnReply,
        fallback: w.fallback,
        utmCampaign: w.utmCampaign,
        status: w.status,
        counts: out.get(w._id)!,
        stepStats: stepStats.get(w._id)!,
        problems: withProblems || w.status !== 'active' ? await this.problems(w) : [],
        createdBy: { userId: w.createdBy, displayName: names.get(w.createdBy) ?? 'Someone' },
        activatedAt: iso(w.activatedAt),
        createdAt: w.createdAt.toISOString(),
        updatedAt: w.updatedAt.toISOString(),
        can: {
          edit: this.canEdit(ctx, w) && w.status !== 'active',
          activate: await this.canActivate(ctx, w),
        },
      })),
    );
  }

  async doc(tenantId: string, id: string) {
    const w = await this.t(tenantId).marketing_workflows.findOne({ _id: id });
    if (!w) throw notFound('Workflow');
    return w;
  }

  async list(ctx: TenantContext, q: Record<string, string>): Promise<Workflow[]> {
    const f: Filter<MarketingWorkflowDoc> = {};
    if (q.status && (WORKFLOW_STATUSES as readonly string[]).includes(q.status))
      f.status = q.status as MarketingWorkflowDoc['status'];
    const rows = await this.t(ctx.tenantId)
      .marketing_workflows.find(f, { sort: { updatedAt: -1 }, limit: MAX_WORKFLOWS })
      .toArray();
    return this.views(ctx, rows, false);
  }

  async get(ctx: TenantContext, id: string): Promise<Workflow> {
    return (await this.views(ctx, [await this.doc(ctx.tenantId, id)], true))[0]!;
  }

  // ─── changes ────────────────────────────────────────────────────────────

  async create(ctx: TenantContext, body: unknown): Promise<Workflow> {
    const input = parse(WorkflowInputSchema, body);
    const t = this.t(ctx.tenantId);
    if ((await t.marketing_workflows.countDocuments({})) >= MAX_WORKFLOWS)
      throw new AppError(
        'VALIDATION_FAILED',
        `Up to ${MAX_WORKFLOWS} workflows: delete one you no longer use`,
      );
    const now = new Date();
    const doc = await t.marketing_workflows.insertOne({
      ...input,
      status: 'draft',
      turns: {},
      scannedAt: null,
      createdBy: ctx.userId,
      activatedAt: null,
      createdAt: now,
      updatedAt: now,
    });
    await this.log(ctx, 'automation.workflow_created', doc._id, {
      name: doc.name,
      trigger: doc.trigger.type,
    });
    await this.changed(ctx, doc._id);
    return this.get(ctx, doc._id);
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<Workflow> {
    const w = await this.doc(ctx.tenantId, id);
    if (!this.canEdit(ctx, w))
      throw forbidden('Only its creator or a Business manager can change this workflow');
    if (w.status === 'active')
      throw new AppError('CONFLICT', 'Pause the workflow before changing it');
    const input = parse(WorkflowInputSchema, body);
    await this.t(ctx.tenantId).marketing_workflows.updateOne(
      { _id: id },
      { $set: { ...input, updatedAt: new Date() } },
    );
    await this.log(ctx, 'automation.workflow_updated', id);
    await this.changed(ctx, id);
    return this.get(ctx, id);
  }

  async duplicate(ctx: TenantContext, id: string): Promise<Workflow> {
    const w = await this.doc(ctx.tenantId, id);
    const {
      _id,
      tenantId,
      status,
      turns,
      scannedAt,
      createdBy,
      activatedAt,
      createdAt,
      updatedAt,
      ...rest
    } = w;
    return this.create(ctx, { ...rest, name: `${w.name} (copy)`.slice(0, 100) });
  }

  async remove(ctx: TenantContext, id: string) {
    const w = await this.doc(ctx.tenantId, id);
    if (!this.canEdit(ctx, w))
      throw forbidden('Only its creator or a Business manager can delete this workflow');
    if (w.status === 'active')
      throw new AppError('CONFLICT', 'Turn the workflow off before deleting it');
    const t = this.t(ctx.tenantId);
    const now = new Date();
    await t.marketing_enrollments.updateMany(
      { workflowId: id, status: { $in: OPEN } },
      {
        $set: {
          status: 'exited',
          note: 'The workflow was deleted',
          stepId: null,
          nextAt: null,
          endedAt: now,
          updatedAt: now,
        },
      },
    );
    await t.marketing_sends.updateMany(
      { workflowId: id, status: { $in: ['queued', 'paused'] } },
      { $set: { status: 'cancelled', updatedAt: now } },
    );
    await t.marketing_workflows.deleteMany({ _id: id });
    await this.log(ctx, 'automation.workflow_deleted', id, { name: w.name });
    await this.changed(ctx, id);
    return { deleted: true as const };
  }

  async activate(ctx: TenantContext, id: string): Promise<Workflow> {
    const w = await this.doc(ctx.tenantId, id);
    if (!(await this.canActivate(ctx, w)))
      throw forbidden(
        'A Business manager turns workflows on (Broadcasts → Channels & rules → approvals)',
      );
    const problems = await this.problems(w);
    if (problems.length) throw new AppError('VALIDATION_FAILED', problems[0]!, { problems });
    const t = this.t(ctx.tenantId);
    const now = new Date();
    await t.marketing_workflows.updateOne(
      { _id: id },
      { $set: { status: 'active', activatedAt: now, updatedAt: now } },
    );
    // People who were waiting while it was paused carry on (their wait already ran out).
    await t.marketing_enrollments.updateMany(
      { workflowId: id, status: 'paused' },
      { $set: { status: 'waiting', nextAt: now, updatedAt: now } },
    );
    await this.log(ctx, 'automation.workflow_on', id, { name: w.name });
    await this.changed(ctx, id);
    return this.get(ctx, id);
  }

  async pause(ctx: TenantContext, id: string): Promise<Workflow> {
    const w = await this.doc(ctx.tenantId, id);
    if (!(await this.canActivate(ctx, w)) && !this.canEdit(ctx, w)) throw forbidden();
    if (w.status !== 'active') return this.get(ctx, id);
    await this.t(ctx.tenantId).marketing_workflows.updateOne(
      { _id: id },
      { $set: { status: 'paused', updatedAt: new Date() } },
    );
    await this.log(ctx, 'automation.workflow_paused', id, { name: w.name });
    await this.changed(ctx, id);
    return this.get(ctx, id);
  }

  // ─── people in it ───────────────────────────────────────────────────────

  async enrol(ctx: TenantContext, id: string, body: unknown) {
    const w = await this.doc(ctx.tenantId, id);
    if (w.status !== 'active') throw new AppError('CONFLICT', 'Turn the workflow on first');
    const input = parse(EnrolSchema, body);
    let ids = input.contactIds;
    if (input.audienceId)
      ids = [
        ...new Set([...ids, ...(await this.mkt.contactIds(ctx.tenantId, [input.audienceId]))]),
      ];
    ids = ids.slice(0, 5000);
    const who = (await this.names(ctx.tenantId, [ctx.userId])).get(ctx.userId) ?? 'a teammate';
    let entered = 0;
    const notEntered: Record<string, number> = {};
    for (const contactId of ids) {
      const why = await this.engine.enrol(w, contactId, `Added by ${who}`);
      if (!why) entered++;
      else notEntered[why] = (notEntered[why] ?? 0) + 1;
    }
    await this.log(ctx, 'automation.enrolled', id, { entered, total: ids.length });
    return { entered, notEntered };
  }

  async runs(
    ctx: TenantContext,
    id: string,
    q: Record<string, string>,
  ): Promise<{ items: WorkflowRun[]; total: number }> {
    await this.doc(ctx.tenantId, id);
    const f: Filter<MarketingEnrollmentDoc> = { workflowId: id };
    if (q.status === 'inside') f.status = { $in: OPEN };
    else if (q.status === 'completed' || q.status === 'exited' || q.status === 'failed')
      f.status = q.status;
    const page = Math.max(0, Number(q.page) || 0);
    const t = this.t(ctx.tenantId);
    const [rows, total] = await Promise.all([
      t.marketing_enrollments
        .find(f, { sort: { startedAt: -1 }, skip: page * 50, limit: 50 })
        .toArray(),
      t.marketing_enrollments.countDocuments(f),
    ]);
    const names = await this.contactNames(
      ctx.tenantId,
      rows.map((r) => r.contactId),
    );
    return {
      total,
      items: rows.map((r) => ({
        id: r._id,
        contact: names.has(r.contactId) ? { id: r.contactId, name: names.get(r.contactId)! } : null,
        status: r.status,
        reason: r.reason,
        stepId: r.stepId,
        nextAt: iso(r.nextAt),
        startedAt: r.startedAt.toISOString(),
        endedAt: iso(r.endedAt),
        note: r.note,
      })),
    };
  }

  async logs(
    ctx: TenantContext,
    id: string,
    q: Record<string, string>,
  ): Promise<WorkflowLogEntry[]> {
    await this.doc(ctx.tenantId, id);
    const f: Filter<MarketingWorkflowLogDoc> = { workflowId: id };
    if (q.runId) f.enrollmentId = q.runId;
    if (q.outcome === 'problems') f.outcome = { $in: ['failed', 'skipped'] };
    const rows = await this.t(ctx.tenantId)
      .marketing_workflow_logs.find(f, { sort: q.runId ? { at: 1 } : { at: -1 }, limit: 200 })
      .toArray();
    const names = await this.contactNames(
      ctx.tenantId,
      rows.map((r) => r.contactId),
    );
    return rows.map((r) => ({
      id: r._id,
      runId: r.enrollmentId,
      contact: names.has(r.contactId) ? { id: r.contactId, name: names.get(r.contactId)! } : null,
      stepId: r.stepId,
      stepType: r.stepType,
      outcome: r.outcome,
      detail: r.detail,
      at: r.at.toISOString(),
    }));
  }

  /** Takes one contact out of a workflow now. */
  async stopRun(ctx: TenantContext, id: string, runId: string) {
    const w = await this.doc(ctx.tenantId, id);
    if (!this.canEdit(ctx, w) && !this.mkt.isManager(ctx)) throw forbidden();
    const t = this.t(ctx.tenantId);
    const now = new Date();
    const en = await t.marketing_enrollments.findOne({ _id: runId, workflowId: id });
    if (!en) throw notFound('Run');
    const who = (await this.names(ctx.tenantId, [ctx.userId])).get(ctx.userId) ?? 'a teammate';
    const r = await t.marketing_enrollments.updateOne(
      { _id: runId, status: { $in: OPEN } },
      {
        $set: {
          status: 'exited',
          note: `Taken out by ${who}`,
          stepId: null,
          nextAt: null,
          endedAt: now,
          updatedAt: now,
        },
      },
    );
    if (r.modifiedCount) {
      await t.marketing_workflow_logs.insertOne({
        workflowId: id,
        enrollmentId: runId,
        contactId: en.contactId,
        stepId: null,
        stepType: null,
        outcome: 'exited',
        detail: `Taken out by ${who}`,
        at: now,
      });
      await t.marketing_sends.updateMany(
        { enrollmentId: runId, status: { $in: ['queued', 'paused'] } },
        { $set: { status: 'cancelled', updatedAt: now } },
      );
    }
    await this.changed(ctx, id);
    return { stopped: r.modifiedCount > 0 };
  }

  // ─── test ───────────────────────────────────────────────────────────────

  /** Walks the workflow for one contact without sending or changing anything. */
  async test(ctx: TenantContext, id: string, body: unknown): Promise<WorkflowTestResult> {
    const w = await this.doc(ctx.tenantId, id);
    const input = parse(WorkflowTestSchema, body);
    const c = await this.t(ctx.tenantId).crm_contacts.findOne({ _id: input.contactId });
    if (!c) throw notFound('Contact');
    const block = await this.engine.entryBlock(w, c);
    const lines: WorkflowTestResult['lines'] = [];
    const byId = new Map(w.steps.map((s) => [s.id, s]));
    const after = stepParentChain(w.start, w.steps);
    let cur = w.start;
    for (let i = 0; cur && i < 100; i++) {
      const s = byId.get(cur);
      if (!s) break;
      const r = await this.engine.exec(w, null, c, s, {
        assumeReplied: input.assumeReplied,
        assumeClicked: input.assumeClicked,
      });
      lines.push({ stepId: s.id, stepType: s.type, outcome: r.outcome, detail: r.detail });
      cur = r.next !== undefined ? r.next : (s.next ?? after.get(s.id) ?? null);
    }
    lines.push({ stepId: null, stepType: null, outcome: 'finished', detail: 'Finished' });
    return { entered: !block, enterNote: block, lines };
  }

  /** Workflows a CRM contact is in or went through (contact page). */
  async forContact(ctx: TenantContext, contactId: string) {
    const t = this.t(ctx.tenantId);
    const rows = await t.marketing_enrollments
      .find({ contactId }, { sort: { startedAt: -1 }, limit: 30 })
      .toArray();
    const ws = await t.marketing_workflows
      .find(
        { _id: { $in: [...new Set(rows.map((r) => r.workflowId))] } },
        { projection: { name: 1 } },
      )
      .toArray();
    const names = new Map(ws.map((w) => [w._id, w.name]));
    return rows.map((r) => ({
      id: r._id,
      workflowId: r.workflowId,
      workflowName: names.get(r.workflowId) ?? 'Deleted workflow',
      status: r.status,
      reason: r.reason,
      startedAt: r.startedAt.toISOString(),
      endedAt: iso(r.endedAt),
      note: r.note,
    }));
  }
}
