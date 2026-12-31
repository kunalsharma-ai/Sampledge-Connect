import { Inject, Injectable } from '@nestjs/common';
import type { Filter } from 'mongodb';
import {
  CHANNEL_GUIDES,
  BROADCAST_TRIGGERS,
  EnrolSchema,
  WorkflowInputSchema,
  WorkflowTestSchema,
  WORKFLOW_STATUSES,
  networkUserIdOf,
  stepParentChain,
  type EnrollmentStatus,
  type Workflow,
  type WorkflowCounts,
  type WorkflowLogEntry,
  type WorkflowRun,
  type WorkflowSnapshot,
  type WorkflowTestResult,
  type WorkflowVersion,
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
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import { BusinessReachService } from '../reach/business-reach.service.js';
import { nextFire } from './automation.dates.js';
import { AutomationEngine } from './automation.engine.js';
import { AutomationSubjects } from './automation.subjects.js';
import { clientSubjectId } from './subject-id.js';
import { webhookSecret } from './automation.webhook.js';
import { MarketingService } from './marketing.service.js';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const OPEN: EnrollmentStatus[] = ['running', 'waiting', 'paused'];
const MAX_WORKFLOWS = 200;
/** Kept per workflow. */
const MAX_VERSIONS = 50;
/** What a version holds: the workflow as somebody wrote it. */
const snapshot = (w: WorkflowSnapshot): WorkflowSnapshot => WorkflowInputSchema.parse(w);
const usesWebhook = (w: Pick<WorkflowSnapshot, 'steps'>) =>
  w.steps.some((s) => s.type === 'webhook');

/** Business → Automation (docs/automation.md): workflows, test runs, runs and their log. */
@Injectable()
export class AutomationService {
  constructor(
    private readonly db: TenantDb,
    private readonly mkt: MarketingService,
    private readonly engine: AutomationEngine,
    private readonly access: BusinessAccessService,
    private readonly audit: AuditService,
    private readonly subjects: AutomationSubjects,
    private readonly reach: BusinessReachService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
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

  // ─── builder options ────────────────────────────────────────────────────

  /** What the builder's pickers offer: templates, lists, stages, teammates, broadcasts, tags. */
  async options(ctx: TenantContext) {
    const t = this.t(ctx.tenantId);
    const [
      templates,
      audiences,
      stages,
      people,
      broadcasts,
      tags,
      channels,
      bots,
      inbox,
      agents,
      workflows,
      limits,
      policy,
    ] = await Promise.all([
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
      t.chatbots.find({}, { sort: { name: 1 }, projection: { name: 1, flow: 1 } }).toArray(),
      t.inbox_settings.findOne({}, { projection: { teams: 1 } }),
      this.access.holders(ctx.tenantId, 'inbox'),
      t.marketing_workflows
        .find({}, { sort: { name: 1 }, projection: { name: 1, status: 1 } })
        .toArray(),
      this.access.supportLimits(ctx.tenantId),
      this.reach.policy(ctx.tenantId),
    ]);
    const names = await this.names(ctx.tenantId, [...people, ...agents]);
    const team = (ids: string[]) =>
      ids
        .map((userId) => ({ userId, displayName: names.get(userId) ?? 'Someone' }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
    return {
      chatbots: bots.map((b) => ({
        id: b._id,
        name: b.name,
        options: [
          ...new Set(
            b.flow.steps.flatMap((s) => (s.kind === 'say' ? s.options.map((o) => o.label) : [])),
          ),
        ],
      })),
      teams: (inbox?.teams ?? []).map((x) => ({ id: x.teamId, name: x.name })),
      agents: team(agents),
      workflows: workflows.map((w) => ({ id: w._id, name: w.name, status: w.status })),
      maxActive: limits.maxWorkflows,
      active: workflows.filter((w) => w.status === 'active').length,
      webhooks: limits.webhooks,
      /** Only managers turn webhooks on, so only they see the key. */
      webhookSecret:
        limits.webhooks && this.mkt.isManager(ctx) ? webhookSecret(this.cfg, ctx.tenantId) : null,
      everyoneAllowed: policy.everyone,
      templates: templates.map((x) => ({
        id: x._id,
        name: x.name,
        channel: x.channel,
        ready: x.channel !== 'whatsapp' || x.whatsapp?.status === 'approved',
      })),
      audiences: audiences.map((a) => ({ id: a._id, name: a.name, kind: a.kind })),
      stages: stages.map((s) => ({ id: s._id, name: s.name })),
      team: team(people),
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
    const out = rows.map((c) => ({
      id: c._id,
      name: c.name,
      detail: c.emails[0] ?? c.phones[0] ?? '',
      lifecycle: c.lifecycle,
    }));
    // People of the Business Inbox who are not in the CRM, for those who can open it.
    if (!(await this.access.holders(ctx.tenantId, 'inbox')).includes(ctx.userId)) return out;
    const t = this.t(ctx.tenantId);
    const clients = await t.client_profiles
      .find(
        {
          mergedInto: null,
          ...(term ? { $or: [{ name: re }, { email: re }, { phone: re }] } : {}),
        },
        {
          sort: { updatedAt: -1 },
          limit: 10,
          projection: { name: 1, email: 1, phone: 1 },
        },
      )
      .toArray();
    const linked = new Set(
      await t.crm_contacts.distinct('inboxClientId', {
        inboxClientId: { $in: clients.map((c) => c._id) },
      }),
    );
    return [
      ...out,
      ...clients
        .filter((c) => !linked.has(c._id))
        .map((c) => ({
          id: clientSubjectId(c._id),
          name: c.name,
          detail: c.email ?? c.phone ?? 'Business Inbox',
          lifecycle: '',
        })),
    ];
  }

  // ─── views ──────────────────────────────────────────────────────────────

  /** What stops a workflow from being turned on, in words. */
  async problems(
    w: Pick<
      MarketingWorkflowDoc,
      '_id' | 'tenantId' | 'trigger' | 'filters' | 'steps' | 'start' | 'createdBy' | 'status'
    >,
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
    const tr = w.trigger;
    const limits = await this.access.supportLimits(w.tenantId);
    if (tr.type === 'joined' && !(await this.reach.policy(w.tenantId)).everyone)
      out.push('Trigger: SampConnect has not allowed your business to write to everyone');
    if (tr.type === 'connected' && !(await this.reach.networkId(w.tenantId, w.createdBy)))
      out.push('Trigger: whoever made this workflow has no SampConnect connections');
    if (tr.type === 'bot_option' && tr.botId) {
      const bot = await t.chatbots.findOne({ _id: tr.botId }, { projection: { version: 1 } });
      if (!bot) out.push('Trigger: that chatbot was deleted');
      else if (!bot.version) out.push('Trigger: that chatbot is not published yet');
    }
    if (tr.type === 'date') {
      if (!audiences.has(tr.audienceId ?? '')) out.push('Trigger: that audience was deleted');
      if (w.status !== 'active' && !nextFire(tr, null, new Date()))
        out.push('Trigger: that date is over, pick a new one');
    }
    if (
      BROADCAST_TRIGGERS.includes(tr.type) &&
      tr.broadcastId &&
      !(await t.broadcasts.countDocuments({ _id: tr.broadcastId }))
    )
      out.push('Trigger: that broadcast was deleted');
    const needInbox = w.steps.some((s) => s.type === 'assign_chat');
    const agents = needInbox ? await this.access.holders(w.tenantId, 'inbox') : [];
    const teams = needInbox
      ? ((await t.inbox_settings.findOne({}, { projection: { teams: 1 } }))?.teams ?? [])
      : [];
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
      if (s.type === 'assign_chat') {
        if (s.userId && !agents.includes(s.userId))
          out.push(`${at}: the teammate can’t open the Business Inbox`);
        if (s.teamId && !teams.some((x) => x.teamId === s.teamId))
          out.push(`${at}: that team was removed`);
      }
      if (s.type === 'start_workflow') {
        if (s.workflowId === w._id) out.push(`${at}: a workflow can’t start itself`);
        else if (!(await t.marketing_workflows.countDocuments({ _id: s.workflowId })))
          out.push(`${at}: that workflow was deleted`);
      }
      if (s.type === 'webhook') {
        if (!limits.webhooks) out.push(`${at}: SampConnect switched webhooks off for you`);
        else if (!webhookSecret(this.cfg, w.tenantId))
          out.push(`${at}: the server has no key to sign with yet`);
      }
    }
    return [...new Set(out)];
  }

  private canEdit(ctx: TenantContext, w: MarketingWorkflowDoc) {
    return this.mkt.isManager(ctx) || w.createdBy === ctx.userId;
  }

  private async canActivate(ctx: TenantContext, w: MarketingWorkflowDoc) {
    if (this.mkt.isManager(ctx)) return true;
    // Webhooks tell another system about people.
    if (usesWebhook(w)) return false;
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
        // While it is starting, this is the time it started for.
        nextFireAt: w.status === 'active' ? iso(w.firingFor ?? w.nextFireAt) : null,
        version: w.version ?? 0,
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
    await t.marketing_workflow_versions.deleteMany({ workflowId: id });
    await t.marketing_workflows.deleteMany({ _id: id });
    await this.log(ctx, 'automation.workflow_deleted', id, { name: w.name });
    await this.changed(ctx, id);
    return { deleted: true as const };
  }

  async activate(ctx: TenantContext, id: string): Promise<Workflow> {
    const w = await this.doc(ctx.tenantId, id);
    if (!(await this.canActivate(ctx, w)))
      throw forbidden(
        usesWebhook(w)
          ? 'A Business manager turns on workflows that tell another system'
          : 'A Business manager turns workflows on (Broadcasts → Channels & rules → approvals)',
      );
    if (w.status === 'active') return this.get(ctx, id);
    const problems = await this.problems(w);
    if (problems.length) throw new AppError('VALIDATION_FAILED', problems[0]!, { problems });
    const t = this.t(ctx.tenantId);
    const { maxWorkflows } = await this.access.supportLimits(ctx.tenantId);
    if (
      maxWorkflows !== null &&
      (await t.marketing_workflows.countDocuments({ status: 'active' })) >= maxWorkflows
    )
      throw new AppError(
        'VALIDATION_FAILED',
        `Your workspace can have ${maxWorkflows} workflows on at the same time. Pause one first`,
      );
    const now = new Date();
    const tz = (await t.business_profiles.findOne({}, { projection: { timezone: 1 } }))?.timezone;
    const version = await this.keepVersion(ctx, w, now);
    await t.marketing_workflows.updateOne(
      { _id: id },
      {
        $set: {
          status: 'active',
          activatedAt: now,
          updatedAt: now,
          version,
          // What happened while it was off does not count.
          polledTo: now,
          firingFor: null,
          nextFireAt: nextFire(w.trigger, tz, now),
        },
      },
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
      { $set: { status: 'paused', nextFireAt: null, firingFor: null, updatedAt: new Date() } },
    );
    await this.log(ctx, 'automation.workflow_paused', id, { name: w.name });
    await this.changed(ctx, id);
    return this.get(ctx, id);
  }

  /** Keeps what is turned on, when it is not what was turned on last. */
  private async keepVersion(ctx: TenantContext, w: MarketingWorkflowDoc, at: Date) {
    const t = this.t(ctx.tenantId);
    const input = snapshot(w);
    const [last] = await t.marketing_workflow_versions
      .find({ workflowId: w._id }, { sort: { version: -1 }, limit: 1 })
      .toArray();
    if (last && JSON.stringify(snapshot(last.input)) === JSON.stringify(input)) return last.version;
    const version = (last?.version ?? 0) + 1;
    await t.marketing_workflow_versions.insertOne({
      workflowId: w._id,
      version,
      input,
      by: ctx.userId,
      at,
    });
    await t.marketing_workflow_versions.deleteMany({
      workflowId: w._id,
      version: { $lte: version - MAX_VERSIONS },
    });
    return version;
  }

  async versions(ctx: TenantContext, id: string): Promise<WorkflowVersion[]> {
    await this.doc(ctx.tenantId, id);
    const rows = await this.t(ctx.tenantId)
      .marketing_workflow_versions.find({ workflowId: id }, { sort: { version: -1 } })
      .toArray();
    const names = await this.names(
      ctx.tenantId,
      rows.map((r) => r.by),
    );
    return rows.map((r) => ({
      version: r.version,
      name: r.input.name,
      steps: r.input.steps.length,
      trigger: r.input.trigger,
      byName: names.get(r.by) ?? 'Someone',
      at: r.at.toISOString(),
    }));
  }

  /** Makes an earlier version the one being edited. It runs when somebody turns it on. */
  async restore(ctx: TenantContext, id: string, version: number): Promise<Workflow> {
    await this.doc(ctx.tenantId, id);
    const v = await this.t(ctx.tenantId).marketing_workflow_versions.findOne({
      workflowId: id,
      version,
    });
    if (!v) throw notFound('Version');
    const w = await this.update(ctx, id, v.input);
    await this.log(ctx, 'automation.workflow_restored', id, { version });
    return w;
  }

  // ─── people in it ───────────────────────────────────────────────────────

  async enrol(ctx: TenantContext, id: string, body: unknown) {
    const w = await this.doc(ctx.tenantId, id);
    if (w.status !== 'active') throw new AppError('CONFLICT', 'Turn the workflow on first');
    const input = parse(EnrolSchema, body);
    // Members of SampConnect only come in through an audience.
    if (input.contactIds.some(networkUserIdOf)) throw notFound('Contact');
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
    const names = await this.subjects.names(
      ctx.tenantId,
      rows.map((r) => r.contactId),
    );
    return {
      total,
      items: rows.map((r) => ({
        id: r._id,
        contact: names.get(r.contactId) ?? null,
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
    const names = await this.subjects.names(
      ctx.tenantId,
      rows.map((r) => r.contactId),
    );
    return rows.map((r) => ({
      id: r._id,
      runId: r.enrollmentId,
      contact: names.get(r.contactId) ?? null,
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
    const c = networkUserIdOf(input.contactId)
      ? null
      : await this.subjects.load(ctx.tenantId, input.contactId);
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
        assumeFinished: input.assumeFinished,
        assumeAnswer: input.assumeAnswer,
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
    const s = await this.subjects.load(ctx.tenantId, contactId);
    const rows = await t.marketing_enrollments
      .find({ contactId: { $in: s?.ids ?? [contactId] } }, { sort: { startedAt: -1 }, limit: 30 })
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
