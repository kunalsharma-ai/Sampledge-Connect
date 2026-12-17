import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import {
  CHANNEL_GUIDES,
  LIFECYCLE_LABELS,
  SKIP_LABELS,
  TRIGGER_LABELS,
  WAIT_UNIT_MS,
  maskAddress,
  stepParentChain,
  type Condition,
  type LifecycleStage,
  type LogOutcome,
  type WorkflowStep,
  type WorkflowStepOf,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type {
  CrmContactDoc,
  MarketingEnrollmentDoc,
  MarketingWorkflowDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { BusinessAccessService } from '../business-access.service.js';
import { AutomationBus, type AutomationEvent } from './automation.bus.js';
import { MarketingService } from './marketing.service.js';
import { runJob } from '../../health/jobs.js';

const TICK_MS = 3_000;
const LEASE_MS = 60_000;
const SCAN_EVERY_MS = 60 * 60_000;
const MAX_STEPS_PER_PASS = 50;
const CACHE_MS = 10_000;
const SCAN_BATCH = 500;
const OPEN: MarketingEnrollmentDoc['status'][] = ['running', 'waiting', 'paused'];

export interface StepResult {
  outcome: LogOutcome;
  detail: string;
  /** Overrides the next step (If / else). */
  next?: string | null;
  /** Wait until then before the next step. */
  until?: Date;
}

/** For a test run: answers instead of reading what the contact did. */
export interface DryRun {
  assumeReplied: boolean;
  assumeClicked: boolean;
}

const dupKey = (e: unknown) => (e as { code?: number }).code === 11000;

/**
 * Business → Automation runner (docs/automation.md). Events from the CRM and Broadcasts bring
 * contacts into workflows (one enrollment each); a timer runs each enrollment's steps until a
 * Wait, then sleeps it. MongoDB is the queue: an enrollment is claimed by pushing its `nextAt`
 * a minute ahead, so if a server stops mid-step another picks it up a minute later. A message
 * step writes one row per enrollment step (unique), so a step that runs twice sends once.
 */
@Injectable()
export class AutomationEngine implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Automation');
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private lastScan = 0;
  private readonly cache = new Map<string, { at: number; list: MarketingWorkflowDoc[] }>();

  constructor(
    private readonly db: TenantDb,
    private readonly mkt: MarketingService,
    private readonly bus: AutomationBus,
    private readonly notifications: NotificationsService,
    private readonly access: BusinessAccessService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.bus.listen((e) => this.onEvent(e));
    if (this.cfg.NODE_ENV === 'test') return; // tests call runDue() and scanInactive()
    this.timer = setInterval(() => void runJob('automation.tick', () => this.tick()), TICK_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Live refresh for everyone with Automation. */
  async changed(tenantId: string, id?: string) {
    const people = await this.access.holders(tenantId, 'automation');
    this.realtime.toUsers(tenantId, people, 'business:changed', {
      area: 'workflows',
      ...(id ? { id } : {}),
    });
  }

  forget(tenantId: string) {
    this.cache.delete(tenantId);
  }

  private async active(tenantId: string) {
    const hit = this.cache.get(tenantId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.list;
    const list = await this.db
      .for(tenantId)
      .marketing_workflows.find({ status: 'active' })
      .toArray();
    this.cache.set(tenantId, { at: Date.now(), list });
    return list;
  }

  // ─── events ─────────────────────────────────────────────────────────────

  private matches(w: MarketingWorkflowDoc, e: AutomationEvent) {
    const t = w.trigger;
    if (t.type !== e.type) return false;
    switch (t.type) {
      case 'contact_added':
        return !t.sources.length || t.sources.includes(e.source as never);
      case 'lifecycle_changed':
        return !t.lifecycle || t.lifecycle === e.lifecycle;
      case 'tag_added':
        return !t.tag || t.tag.toLowerCase() === e.tag?.toLowerCase();
      case 'deal_stage_changed':
        return !t.stageId || t.stageId === e.stageId;
      case 'link_clicked':
        return !t.broadcastId || t.broadcastId === e.broadcastId;
      case 'replied':
      case 'unsubscribed':
        return !t.channel || t.channel === e.channel;
      default:
        return false;
    }
  }

  private reasonFor(e: AutomationEvent): string {
    switch (e.type) {
      case 'contact_added':
        return `Added to the CRM${e.source ? ` (${e.source})` : ''}`;
      case 'lifecycle_changed':
        return `Became ${LIFECYCLE_LABELS[e.lifecycle as LifecycleStage]?.toLowerCase() ?? e.lifecycle}`;
      case 'tag_added':
        return `Tagged “${e.tag}”`;
      case 'deal_stage_changed':
        return 'A deal moved stage';
      case 'link_clicked':
        return 'Clicked a link';
      case 'replied':
        return `Replied on ${e.channel ? CHANNEL_GUIDES[e.channel].label : 'a channel'}`;
      case 'unsubscribed':
        return `Opted out of ${e.channel ? CHANNEL_GUIDES[e.channel].label : 'messages'}`;
      default:
        return TRIGGER_LABELS.manual.label;
    }
  }

  async onEvent(e: AutomationEvent): Promise<void> {
    const t = this.db.for(e.tenantId);
    if (e.type === 'contact_deleted' || e.type === 'replied') {
      const open = await t.marketing_enrollments
        .find({ contactId: e.contactId, status: { $in: OPEN } })
        .toArray();
      for (const en of open) {
        if (e.type === 'replied') {
          const w = await t.marketing_workflows.findOne(
            { _id: en.workflowId },
            { projection: { exitOnReply: 1 } },
          );
          if (!w?.exitOnReply) continue;
        }
        await this.end(
          en,
          'exited',
          e.type === 'replied' ? 'Replied, so left the workflow' : 'The contact was deleted',
        );
      }
      if (e.type === 'contact_deleted') return;
    }
    for (const w of await this.active(e.tenantId)) {
      if (!this.matches(w, e)) continue;
      await this.enrol(w, e.contactId, this.reasonFor(e)).catch((err) =>
        this.log.warn(`enrol: ${String(err)}`),
      );
    }
  }

  // ─── entering ───────────────────────────────────────────────────────────

  /** Why this contact can't enter now (filters, re-entry), or null. */
  async entryBlock(w: MarketingWorkflowDoc, c: CrmContactDoc): Promise<string | null> {
    const t = this.db.for(w.tenantId);
    for (const f of w.filters)
      if (!(await this.check(w.tenantId, f, c, null, null))) return 'Doesn’t match who may enter';
    const last = await t.marketing_enrollments.findOne(
      { workflowId: w._id, contactId: c._id },
      { sort: { startedAt: -1 } },
    );
    if (!last) return null;
    if (OPEN.includes(last.status)) return 'Already in this workflow';
    // "Goes quiet" every time would bring them back every hour: once per quiet spell instead.
    const reentry =
      w.trigger.type === 'inactive' && w.reentry === 'always' ? 'after_days' : w.reentry;
    const days =
      w.trigger.type === 'inactive' && w.reentry === 'always' ? w.trigger.days : w.reentryDays;
    if (reentry === 'once') return 'Already went through it (only once per contact)';
    // Workflows that set off each other (tag → tag) can't spin a contact round and round.
    if (Date.now() - last.startedAt.getTime() < 60_000)
      return 'Went through it less than a minute ago';
    if (reentry === 'after_days' && Date.now() - last.startedAt.getTime() < days * 86_400_000)
      return `Went through it less than ${days} days ago`;
    return null;
  }

  /** Brings a contact in. Returns null when they entered, else why not. */
  async enrol(w: MarketingWorkflowDoc, contactId: string, reason: string): Promise<string | null> {
    if (w.status !== 'active') return 'The workflow is not on';
    const t = this.db.for(w.tenantId);
    const c = await t.crm_contacts.findOne({ _id: contactId });
    if (!c) return 'Contact not found';
    const block = await this.entryBlock(w, c);
    if (block) return block;
    const now = new Date();
    let en: MarketingEnrollmentDoc;
    try {
      en = await t.marketing_enrollments.insertOne({
        workflowId: w._id,
        contactId,
        status: 'running',
        stepId: w.start,
        nextAt: now,
        leaseUntil: null,
        reason,
        note: null,
        startedAt: now,
        endedAt: null,
        updatedAt: now,
      });
    } catch (e) {
      if (dupKey(e)) return 'Already in this workflow';
      throw e;
    }
    await this.write(en, null, null, 'entered', reason);
    await this.changed(w.tenantId, w._id);
    return null;
  }

  // ─── running ────────────────────────────────────────────────────────────

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.runDue(200);
      if (Date.now() - this.lastScan > SCAN_EVERY_MS) {
        this.lastScan = Date.now();
        await this.scanInactive();
      }
    } finally {
      this.busy = false;
    }
  }

  async runDue(max = 500): Promise<number> {
    let n = 0;
    while (n < max) {
      const now = new Date();
      const en = await this.db.marketingDue.enrollments.findOneAndUpdate(
        { status: { $in: ['running', 'waiting'] }, nextAt: { $lte: now } },
        { $set: { status: 'running', nextAt: new Date(now.getTime() + LEASE_MS), updatedAt: now } },
        { sort: { nextAt: 1 }, returnDocument: 'after' },
      );
      if (!en) break;
      n++;
      await this.run(en).catch(async (e) => {
        this.log.warn(`run ${en._id}: ${String(e)}`);
        await this.end(
          en,
          'failed',
          `Stopped by an error: ${String((e as Error).message ?? e).slice(0, 200)}`,
        );
      });
    }
    return n;
  }

  private async end(
    en: MarketingEnrollmentDoc,
    status: 'completed' | 'exited' | 'failed',
    note: string | null,
  ) {
    const now = new Date();
    const r = await this.db
      .for(en.tenantId)
      .marketing_enrollments.updateOne(
        { _id: en._id, status: { $in: OPEN } },
        { $set: { status, note, stepId: null, nextAt: null, endedAt: now, updatedAt: now } },
      );
    if (!r.modifiedCount) return;
    await this.write(
      en,
      null,
      null,
      status === 'completed' ? 'finished' : status === 'failed' ? 'failed' : 'exited',
      note ?? 'Finished',
    );
    await this.changed(en.tenantId, en.workflowId);
  }

  private async write(
    en: Pick<MarketingEnrollmentDoc, '_id' | 'tenantId' | 'workflowId' | 'contactId'>,
    stepId: string | null,
    stepType: WorkflowStep['type'] | null,
    outcome: LogOutcome,
    detail: string,
  ) {
    await this.db.for(en.tenantId).marketing_workflow_logs.insertOne({
      workflowId: en.workflowId,
      enrollmentId: en._id,
      contactId: en.contactId,
      stepId,
      stepType,
      outcome,
      detail: detail.slice(0, 300),
      at: new Date(),
    });
  }

  private async run(en: MarketingEnrollmentDoc) {
    const t = this.db.for(en.tenantId);
    const w = await t.marketing_workflows.findOne({ _id: en.workflowId });
    if (!w) return this.end(en, 'exited', 'The workflow was deleted');
    if (w.status !== 'active') {
      // Turned off or paused: wait where they are until it is turned on again.
      await t.marketing_enrollments.updateOne(
        { _id: en._id },
        { $set: { status: 'paused', updatedAt: new Date() } },
      );
      return;
    }
    const byId = new Map(w.steps.map((s) => [s.id, s]));
    const after = stepParentChain(w.start, w.steps);
    let cur = en.stepId;
    for (let i = 0; cur && i < MAX_STEPS_PER_PASS; i++) {
      const step = byId.get(cur);
      if (!step) return this.end(en, 'exited', 'Its step was removed from the workflow');
      const c = await t.crm_contacts.findOne({ _id: en.contactId });
      if (!c) return this.end(en, 'exited', 'The contact was deleted');
      const r = await this.exec(w, en, c, step, null);
      await this.write(en, step.id, step.type, r.outcome, r.detail);
      const next = r.next !== undefined ? r.next : (step.next ?? after.get(step.id) ?? null);
      if (r.until) {
        await t.marketing_enrollments.updateOne(
          { _id: en._id, status: 'running' },
          { $set: { status: 'waiting', stepId: next, nextAt: r.until, updatedAt: new Date() } },
        );
        await this.changed(en.tenantId, w._id);
        return;
      }
      cur = next;
      await t.marketing_enrollments.updateOne(
        { _id: en._id },
        { $set: { stepId: cur, updatedAt: new Date() } },
      );
    }
    if (cur) {
      // Very long chain: carry on in the next pass.
      await t.marketing_enrollments.updateOne(
        { _id: en._id },
        { $set: { status: 'waiting', nextAt: new Date(), updatedAt: new Date() } },
      );
      return;
    }
    await this.end(en, 'completed', null);
  }

  // ─── conditions ─────────────────────────────────────────────────────────

  /** One condition for one contact. `en` null = not in the workflow yet (entry filters). */
  async check(
    tenantId: string,
    cond: Condition,
    c: CrmContactDoc,
    en: MarketingEnrollmentDoc | null,
    dry: DryRun | null,
  ): Promise<boolean> {
    const t = this.db.for(tenantId);
    const v = cond.value.toLowerCase();
    let yes: boolean;
    switch (cond.kind) {
      case 'lifecycle':
        yes = c.lifecycle === cond.value;
        break;
      case 'tag':
        yes = c.tags.some((x) => x.toLowerCase() === v);
        break;
      case 'source':
        yes = c.source === cond.value;
        break;
      case 'country':
        yes = (c.country ?? '').toLowerCase() === v;
        break;
      case 'consent':
        yes = c.consent?.[cond.value] === 'opted_in';
        break;
      case 'has_owner':
        yes = !!c.ownerId;
        break;
      case 'audience': {
        const a = await t.marketing_audiences.findOne({ _id: cond.value });
        if (!a) yes = false;
        else if (a.kind === 'list')
          yes = !!(await t.marketing_audience_members.countDocuments(
            { audienceId: a._id, contactId: c._id },
            { limit: 1 },
          ));
        else
          yes = !!(await t.crm_contacts.countDocuments(
            { ...this.mkt.segmentFilter(a.rules), _id: c._id },
            { limit: 1 },
          ));
        break;
      }
      case 'replied':
      case 'clicked': {
        if (dry) yes = cond.kind === 'replied' ? dry.assumeReplied : dry.assumeClicked;
        else {
          const since = en?.startedAt ?? new Date(0);
          yes = !!(await t.marketing_sends.countDocuments(
            {
              contactId: c._id,
              [cond.kind === 'replied' ? 'repliedAt' : 'clickedAt']: { $gte: since },
            },
            { limit: 1 },
          ));
        }
        break;
      }
    }
    return cond.negate ? !yes : yes;
  }

  // ─── steps ──────────────────────────────────────────────────────────────

  /** Runs one step, or (dry) says what it would do without changing anything. */
  async exec(
    w: MarketingWorkflowDoc,
    en: MarketingEnrollmentDoc | null,
    c: CrmContactDoc,
    step: WorkflowStep,
    dry: DryRun | null,
  ): Promise<StepResult> {
    switch (step.type) {
      case 'send':
        return this.send(w, en, c, step, dry);
      case 'wait': {
        const label = `${step.amount} ${step.amount === 1 ? step.unit.replace(/s$/, '') : step.unit}`;
        return {
          outcome: 'waiting',
          detail: `Wait ${label}`,
          until: new Date(Date.now() + step.amount * WAIT_UNIT_MS[step.unit]),
        };
      }
      case 'if': {
        const results: boolean[] = [];
        for (const cond of step.conditions)
          results.push(await this.check(w.tenantId, cond, c, en, dry));
        const ok = step.match === 'all' ? results.every(Boolean) : results.some(Boolean);
        return {
          outcome: ok ? 'yes' : 'no',
          detail: ok ? 'Yes branch' : 'No branch',
          next: ok ? step.yes : step.no,
        };
      }
      case 'update_contact':
        return this.update(w, c, step, dry);
      case 'audience':
        return this.audience(w, c, step, dry);
      case 'assign_owner':
        return this.owner(w, c, step, dry);
      case 'follow_up':
        return this.followUp(w, c, step, dry);
      case 'notify':
        return this.notify(w, c, step, dry);
    }
  }

  private async send(
    w: MarketingWorkflowDoc,
    en: MarketingEnrollmentDoc | null,
    c: CrmContactDoc,
    step: WorkflowStepOf<'send'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    const t = this.db.for(w.tenantId);
    const channels = await this.mkt.channels(w.tenantId);
    // Only channels that are set up and have a usable template take part.
    const usable: typeof step.content = [];
    const why: string[] = [];
    for (const x of step.content) {
      const label = CHANNEL_GUIDES[x.channel].label;
      const st = channels.find((s) => s.channel === x.channel);
      const tpl = await t.marketing_templates.findOne({ _id: x.templateId });
      if (st?.problem) why.push(`${label}: ${st.problem}`);
      else if (!tpl || tpl.channel !== x.channel) why.push(`${label}: the template was deleted`);
      else if (tpl.channel === 'whatsapp' && tpl.whatsapp?.status !== 'approved')
        why.push(`WhatsApp: “${tpl.name}” is not approved by Meta`);
      else usable.push(x);
    }
    if (!usable.length)
      return { outcome: 'failed', detail: why.join('; ') || 'No channel to send on' };
    const [p] = await this.mkt.plan(
      w.tenantId,
      { audienceIds: [], excludeAudienceIds: [], content: usable },
      [c._id],
    );
    if (!p) return { outcome: 'failed', detail: 'Contact not found' };
    const tpl = p.channel
      ? await t.marketing_templates.findOne({
          _id: usable.find((x) => x.channel === p.channel)!.templateId,
        })
      : null;
    const what = p.channel
      ? `${CHANNEL_GUIDES[p.channel].label} “${tpl?.name ?? ''}” to ${maskAddress(p.to!)}`
      : '';
    if (dry)
      return p.skip
        ? { outcome: 'skipped', detail: `Not sent: ${SKIP_LABELS[p.skip]}` }
        : { outcome: 'done', detail: `Would send ${what}` };
    const now = new Date();
    const ch = p.channel ?? usable[0]!.channel;
    try {
      await t.marketing_sends.insertOne({
        broadcastId: null,
        run: 0,
        workflowId: w._id,
        enrollmentId: en!._id,
        stepId: step.id,
        templateId: p.channel
          ? usable.find((x) => x.channel === p.channel)!.templateId
          : usable[0]!.templateId,
        contactId: c._id,
        contactName: c.name,
        channel: ch,
        to: p.to ?? '',
        status: p.skip ? 'skipped' : 'queued',
        skipReason: p.skip,
        error: null,
        attempts: 0,
        dueAt: now,
        leaseUntil: null,
        providerMessageId: null,
        links: [],
        clicks: 0,
        sentAt: null,
        deliveredAt: null,
        readAt: null,
        clickedAt: null,
        repliedAt: null,
        unsubscribedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (!dupKey(e)) throw e;
      return { outcome: 'done', detail: 'Already queued' };
    }
    if (p.skip) return { outcome: 'skipped', detail: `Not sent: ${SKIP_LABELS[p.skip]}` };
    return { outcome: 'done', detail: `Queued ${what}` };
  }

  private async crmNote(tenantId: string, contactId: string, kind: string, text: string) {
    await this.db.for(tenantId).crm_activities.insertOne({
      kind,
      text,
      contactId,
      dealId: null,
      dueAt: null,
      done: true,
      doneAt: null,
      assigneeId: null,
      actorId: null,
      at: new Date(),
    });
  }

  private async update(
    w: MarketingWorkflowDoc,
    c: CrmContactDoc,
    step: WorkflowStepOf<'update_contact'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    const parts: string[] = [];
    const lifecycle = step.lifecycle && step.lifecycle !== c.lifecycle ? step.lifecycle : null;
    if (lifecycle) parts.push(`lifecycle → ${LIFECYCLE_LABELS[lifecycle]}`);
    const lower = new Set(c.tags.map((x) => x.toLowerCase()));
    const add = step.addTags.filter((x) => !lower.has(x.toLowerCase()));
    const remove = c.tags.filter((x) =>
      step.removeTags.some((r) => r.toLowerCase() === x.toLowerCase()),
    );
    if (add.length) parts.push(`tag ${add.map((x) => `“${x}”`).join(', ')}`);
    if (remove.length) parts.push(`untag ${remove.map((x) => `“${x}”`).join(', ')}`);
    if (!parts.length) return { outcome: 'skipped', detail: 'Nothing to change' };
    if (dry) return { outcome: 'done', detail: `Would ${parts.join('; ')}` };
    const t = this.db.for(w.tenantId);
    const now = new Date();
    const tags = [...c.tags.filter((x) => !remove.includes(x)), ...add].slice(0, 30);
    await t.crm_contacts.updateOne(
      { _id: c._id },
      { $set: { tags, ...(lifecycle ? { lifecycle } : {}), updatedAt: now } },
    );
    if (lifecycle) {
      await this.crmNote(
        w.tenantId,
        c._id,
        'lifecycle',
        `Marked as ${LIFECYCLE_LABELS[lifecycle].toLowerCase()} by workflow “${w.name}”`,
      );
      this.bus.emit({
        tenantId: w.tenantId,
        type: 'lifecycle_changed',
        contactId: c._id,
        lifecycle,
      });
    }
    for (const tag of add)
      this.bus.emit({ tenantId: w.tenantId, type: 'tag_added', contactId: c._id, tag });
    await this.mkt.changed(w.tenantId, { area: 'contacts', id: c._id });
    return { outcome: 'done', detail: parts.join('; ') };
  }

  private async audience(
    w: MarketingWorkflowDoc,
    c: CrmContactDoc,
    step: WorkflowStepOf<'audience'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    const t = this.db.for(w.tenantId);
    const a = await t.marketing_audiences.findOne({ _id: step.audienceId });
    if (!a || a.kind !== 'list') return { outcome: 'failed', detail: 'The list was deleted' };
    const verb = step.action === 'add' ? `Add to “${a.name}”` : `Remove from “${a.name}”`;
    if (dry) return { outcome: 'done', detail: `Would ${verb.toLowerCase()}` };
    if (step.action === 'add') await this.mkt.addToList(w.tenantId, a._id, [c._id]);
    else await t.marketing_audience_members.deleteMany({ audienceId: a._id, contactId: c._id });
    await this.mkt.changed(w.tenantId, { area: 'audiences', id: a._id });
    return { outcome: 'done', detail: verb };
  }

  /** People who may own CRM contacts or be told about them now. */
  private async crmPeople(tenantId: string) {
    return new Set(await this.access.holders(tenantId, 'crm'));
  }

  private async owner(
    w: MarketingWorkflowDoc,
    c: CrmContactDoc,
    step: WorkflowStepOf<'assign_owner'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    if (step.keepExisting && c.ownerId)
      return { outcome: 'skipped', detail: 'Already has an owner' };
    const t = this.db.for(w.tenantId);
    const people = await this.crmPeople(w.tenantId);
    const pool = step.userIds.filter((u) => people.has(u));
    if (!pool.length)
      return { outcome: 'failed', detail: 'None of the picked teammates can open the CRM now' };
    const turn = w.turns?.[step.id] ?? 0;
    const pick = pool[turn % pool.length]!;
    const user = await t.users.findOne({ _id: pick }, { projection: { displayName: 1 } });
    const name = user?.displayName ?? 'a teammate';
    if (dry) return { outcome: 'done', detail: `Would assign to ${name}` };
    await t.marketing_workflows.updateOne({ _id: w._id }, { $inc: { [`turns.${step.id}`]: 1 } });
    await t.crm_contacts.updateOne(
      { _id: c._id },
      { $set: { ownerId: pick, updatedAt: new Date() } },
    );
    await this.crmNote(
      w.tenantId,
      c._id,
      'assigned',
      `Owner set to ${name} by workflow “${w.name}”`,
    );
    this.realtime.toUser(w.tenantId, pick, 'business:changed', { area: 'contacts', id: c._id });
    await this.mkt.changed(w.tenantId, { area: 'contacts', id: c._id });
    return { outcome: 'done', detail: `Assigned to ${name}` };
  }

  private async followUp(
    w: MarketingWorkflowDoc,
    c: CrmContactDoc,
    step: WorkflowStepOf<'follow_up'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    const t = this.db.for(w.tenantId);
    const people = await this.crmPeople(w.tenantId);
    const wanted = step.assignee === 'owner' ? (c.ownerId ?? w.createdBy) : step.assignee;
    const assignee = people.has(wanted) ? wanted : people.has(w.createdBy) ? w.createdBy : null;
    if (!assignee)
      return { outcome: 'failed', detail: 'Nobody to give the follow-up to (no CRM access)' };
    const user = await t.users.findOne({ _id: assignee }, { projection: { displayName: 1 } });
    const due = new Date(Date.now() + step.dueInDays * 86_400_000);
    const when =
      step.dueInDays === 0 ? 'today' : `in ${step.dueInDays} day${step.dueInDays === 1 ? '' : 's'}`;
    const detail = `Follow-up “${step.text}” for ${user?.displayName ?? 'a teammate'}, due ${when}`;
    if (dry)
      return {
        outcome: 'done',
        detail: `Would create ${detail.charAt(0).toLowerCase()}${detail.slice(1)}`,
      };
    const a = await t.crm_activities.insertOne({
      kind: 'follow_up',
      text: step.text,
      contactId: c._id,
      dealId: null,
      dueAt: due,
      done: false,
      doneAt: null,
      assigneeId: assignee,
      actorId: null,
      at: new Date(),
    });
    if (!c.nextFollowUpAt || c.nextFollowUpAt > due)
      await t.crm_contacts.updateOne({ _id: c._id }, { $set: { nextFollowUpAt: due } });
    this.realtime.toUser(w.tenantId, assignee, 'business:changed', {
      area: 'activities',
      id: a._id,
    });
    await this.mkt.changed(w.tenantId, { area: 'activities', id: a._id });
    return { outcome: 'done', detail };
  }

  private async notify(
    w: MarketingWorkflowDoc,
    c: CrmContactDoc,
    step: WorkflowStepOf<'notify'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    const t = this.db.for(w.tenantId);
    const people = await this.crmPeople(w.tenantId);
    const ids = [
      ...new Set(
        step.to
          .map((x) => (x === 'owner' ? c.ownerId : x))
          .filter((x): x is string => !!x && people.has(x)),
      ),
    ];
    if (!ids.length)
      return {
        outcome: 'skipped',
        detail:
          step.to.includes('owner') && !c.ownerId
            ? 'Nobody to notify (no owner)'
            : 'Nobody to notify (no CRM access)',
      };
    const users = await t.users
      .find({ _id: { $in: ids } }, { projection: { displayName: 1 } })
      .toArray();
    const names = users.map((u) => u.displayName).join(', ');
    if (dry) return { outcome: 'done', detail: `Would notify ${names}` };
    await this.notifications.notifyBusiness(w.tenantId, {
      userIds: ids,
      actorId: w.createdBy,
      contactId: c._id,
      title: `${c.name} · ${w.name}`,
      preview: `${c.name}: ${step.text}`,
    });
    return { outcome: 'done', detail: `Notified ${names}` };
  }

  // ─── "goes quiet" ───────────────────────────────────────────────────────

  /** Hourly: brings quiet contacts into "goes quiet" workflows. */
  async scanInactive(): Promise<number> {
    const due = new Date(Date.now() - SCAN_EVERY_MS + 60_000);
    const list = await this.db.marketingDue.workflows
      .find({
        status: 'active',
        'trigger.type': 'inactive',
        $or: [{ scannedAt: null }, { scannedAt: { $exists: false } }, { scannedAt: { $lte: due } }],
      })
      .limit(200)
      .toArray();
    let entered = 0;
    for (const w of list) {
      const t = this.db.for(w.tenantId);
      await t.marketing_workflows.updateOne({ _id: w._id }, { $set: { scannedAt: new Date() } });
      const cutoff = new Date(Date.now() - w.trigger.days * 86_400_000);
      // Skip anyone who entered since they went quiet (or ever, for "once").
      const skip = await t.marketing_enrollments.distinct('contactId', {
        workflowId: w._id,
        ...(w.reentry === 'once'
          ? {}
          : { $or: [{ status: { $in: OPEN } }, { startedAt: { $gte: cutoff } }] }),
      });
      const candidates = await t.crm_contacts
        .find(
          { lastActivityAt: { $lt: cutoff }, _id: { $nin: skip } },
          { projection: { _id: 1 }, limit: SCAN_BATCH },
        )
        .toArray();
      for (const c of candidates)
        if (!(await this.enrol(w, c._id, `No activity for ${w.trigger.days} days`))) entered++;
    }
    return entered;
  }
}
