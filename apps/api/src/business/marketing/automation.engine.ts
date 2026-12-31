import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import {
  CHANNEL_GUIDES,
  CONNECTOR_CATALOG,
  LIFECYCLE_LABELS,
  SKIP_LABELS,
  BOOKING_STEP_LABELS,
  ORDER_STATUS_LABELS,
  TRIGGER_LABELS,
  WAIT_FOR_LABELS,
  WAIT_UNIT_MS,
  WEBHOOK_BACKOFF_MS,
  YEARLY_DATE_LABELS,
  comesRound,
  fillVariables,
  isOpenNow,
  maskAddress,
  networkContactId,
  stepParentChain,
  type BroadcastChannel,
  type Condition,
  type LifecycleStage,
  type LogOutcome,
  type BookingStep,
  type OrderStatus,
  type SkipReason,
  type WaitFor,
  type WorkflowStep,
  type WorkflowStepOf,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type {
  CrmContactDoc,
  ExternalConversationDoc,
  MarketingEnrollmentDoc,
  MarketingWorkflowDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { InboxService } from '../../client-inbox/inbox.service.js';
import { NetworkTenant } from '../../network/network-tenant.js';
import { BusinessAccessService } from '../business-access.service.js';
import { BusinessReachService } from '../reach/business-reach.service.js';
import { AutomationBus, type AutomationEvent } from './automation.bus.js';
import { AutomationSubjects, type Subject } from './automation.subjects.js';
import { MarketingSender } from './marketing.sender.js';
import { MarketingService, type PlannedSend } from './marketing.service.js';
import { dateFrom, nextFire } from './automation.dates.js';
import { postWebhook, webhookSecret } from './automation.webhook.js';
import { runJob } from '../../health/jobs.js';

const TICK_MS = 3_000;
const LEASE_MS = 60_000;
const SCAN_EVERY_MS = 60 * 60_000;
const MAX_STEPS_PER_PASS = 50;
const CACHE_MS = 10_000;
const SCAN_BATCH = 500;
/** New people and connections are looked up this often. */
const POLL_EVERY_MS = 20_000;
/** A dated start that a stopped server left half done is taken up again after this. */
const FIRE_LEASE_MS = 10 * 60_000;
const OPEN: MarketingEnrollmentDoc['status'][] = ['running', 'waiting', 'paused'];

export interface StepResult {
  outcome: LogOutcome;
  detail: string;
  /** Overrides the next step (If / else). */
  next?: string | null;
  /** Wait until then before the next step. */
  until?: Date;
  /** `until` is the latest: this ends the wait at once. */
  waitFor?: WaitFor;
  /** Run this same step again then. */
  again?: Date;
}

/** For a test run: answers instead of reading what the contact did. */
export interface DryRun {
  assumeReplied: boolean;
  assumeClicked: boolean;
  assumeFinished: boolean;
  assumeAnswer: string;
}

/** What somebody did, for "Wait for them". */
const DID: Partial<Record<AutomationEvent['type'], Exclude<WaitFor, 'any'>>> = {
  replied: 'reply',
  wrote: 'reply',
  enquiry: 'reply',
  answered: 'reply',
  bot_option: 'reply',
  link_clicked: 'click',
  finished: 'finish',
};
const REPLIES: AutomationEvent['type'][] = ['replied', 'answered', 'wrote'];

/** Need a stored contact. */
const CRM_STEPS: WorkflowStep['type'][] = [
  'update_contact',
  'audience',
  'assign_owner',
  'follow_up',
];
const NO_CHAT = 'They have no conversation with you yet';
/** Which reason is told when no channel works. */
const SKIP_RANK: SkipReason[] = ['suppressed', 'frequency_cap', 'no_consent', 'no_address'];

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
  private lastPoll = 0;
  private readonly told = new Map<string, NodeJS.Timeout | null>();
  private readonly cache = new Map<string, { at: number; list: MarketingWorkflowDoc[] }>();

  constructor(
    private readonly db: TenantDb,
    private readonly mkt: MarketingService,
    private readonly bus: AutomationBus,
    private readonly notifications: NotificationsService,
    private readonly access: BusinessAccessService,
    private readonly realtime: RealtimePublisher,
    private readonly subjects: AutomationSubjects,
    private readonly inbox: InboxService,
    private readonly reach: BusinessReachService,
    private readonly network: NetworkTenant,
    private readonly sender: MarketingSender,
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
    for (const x of this.told.values()) if (x) clearTimeout(x);
  }

  /** Live refresh for everyone with Automation: at once, then at most every second. */
  async changed(tenantId: string, id?: string) {
    const key = `${tenantId}:${id ?? ''}`;
    if (this.told.has(key)) {
      this.told.set(
        key,
        this.told.get(key) ??
          setTimeout(() => {
            this.told.delete(key);
            void this.changed(tenantId, id).catch(() => undefined);
          }, 1000).unref(),
      );
      return;
    }
    this.told.set(key, null);
    setTimeout(() => {
      if (this.told.get(key) === null) this.told.delete(key);
    }, 1000).unref();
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
    const same = (want: string, got = '') =>
      !want || want.trim().toLowerCase() === got.trim().toLowerCase();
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
      case 'message_sent':
      case 'finished':
        return !t.broadcastId || t.broadcastId === e.broadcastId;
      case 'answered':
        return (!t.broadcastId || t.broadcastId === e.broadcastId) && same(t.answer, e.answer);
      case 'bot_option':
        return (!t.botId || t.botId === e.botId) && same(t.answer, e.answer);
      case 'enquiry':
      case 'asked_human':
      case 'chat_resolved':
        return (
          t.enquiryFrom === 'any' ||
          t.enquiryFrom ===
            (e.provider === 'website' || e.provider === 'sampconnect' ? e.provider : 'other')
        );
      case 'order_placed':
      case 'order_paid':
      case 'booking_made':
      case 'level_reached':
      case 'form_sent':
        return true;
      case 'feedback_given':
        return !t.feedback || t.feedback === 'any' || t.feedback === e.mood;
      case 'booking_status':
        return !t.bookingStatus || t.bookingStatus === e.bookingStatus;
      case 'order_status':
        return !t.orderStatus || t.orderStatus === e.orderStatus;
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
      case 'order_placed':
        return `${e.order} was placed`;
      case 'order_paid':
        return `${e.order} was paid`;
      case 'level_reached':
        return `Reached the level “${e.level}”`;
      case 'form_sent':
        return `Sent the form “${e.form}”`;
      case 'feedback_given':
        return `Gave feedback: ${e.score}`;
      case 'booking_made':
        return `${e.booking} was made`;
      case 'booking_status':
        return `${e.booking}: ${BOOKING_STEP_LABELS[e.bookingStatus as BookingStep].toLowerCase()}`;
      case 'order_status':
        return `${e.order}: ${ORDER_STATUS_LABELS[e.orderStatus as OrderStatus].toLowerCase()}`;
      case 'wrote':
        return 'Replied in their conversation';
      case 'enquiry':
        return `Wrote to you${e.provider ? ` (${CONNECTOR_CATALOG[e.provider].name})` : ''}`;
      case 'bot_option':
        return `Pressed “${e.answer}”`;
      case 'asked_human':
        return 'Asked for an executive';
      case 'chat_resolved':
        return 'Their conversation was resolved';
      case 'message_sent':
        return 'A broadcast was sent to them';
      case 'answered':
        return `Answered “${e.answer}”`;
      case 'finished':
        return 'Finished the survey or task';
      default:
        return TRIGGER_LABELS.manual.label;
    }
  }

  async onEvent(e: AutomationEvent): Promise<void> {
    const t = this.db.for(e.tenantId);
    const did = DID[e.type];
    if (did || e.type === 'contact_deleted') {
      const s = e.type === 'contact_deleted' ? null : await this.subjects.load(e.tenantId, e.contactId); // prettier-ignore
      const open = await t.marketing_enrollments
        .find({ contactId: { $in: s?.ids ?? [e.contactId] }, status: { $in: OPEN } })
        .toArray();
      for (const en of open) {
        if (e.type === 'contact_deleted') {
          await this.end(en, 'exited', 'The contact was deleted');
          continue;
        }
        // The workflow is waiting for exactly this: it goes on instead of ending.
        const kind = en.waitFor?.kind;
        if (kind && (kind === 'any' || kind === did)) {
          await this.wake(en, this.reasonFor(e));
          continue;
        }
        if (!REPLIES.includes(e.type)) continue;
        const w = await t.marketing_workflows.findOne(
          { _id: en.workflowId },
          { projection: { exitOnReply: 1 } },
        );
        if (!w?.exitOnReply) continue;
        // Writing on in a chat is only a reply once the workflow has said something.
        if (e.type === 'wrote' && !(await this.spoke(en))) continue;
        await this.end(en, 'exited', 'Replied, so left the workflow');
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

  private async spoke(en: MarketingEnrollmentDoc) {
    return !!(await this.db.for(en.tenantId).marketing_workflow_logs.countDocuments(
      {
        enrollmentId: en._id,
        stepType: { $in: ['send', 'reply_chat'] },
        outcome: 'done',
      },
      { limit: 1 },
    ));
  }

  /** What "Wait for them" waited for has happened. */
  private async wake(en: MarketingEnrollmentDoc, what: string) {
    const now = new Date();
    const r = await this.db
      .for(en.tenantId)
      .marketing_enrollments.updateOne(
        { _id: en._id, 'waitFor.stepId': en.waitFor!.stepId },
        { $set: { waitFor: null, waitSince: now, nextAt: now, updatedAt: now } },
      );
    if (r.modifiedCount) await this.write(en, en.waitFor!.stepId, 'wait_reply', 'yes', what);
  }

  // ─── entering ───────────────────────────────────────────────────────────

  /** Why this contact can't enter now (filters, re-entry), or null. */
  async entryBlock(w: MarketingWorkflowDoc, s: Subject): Promise<string | null> {
    const t = this.db.for(w.tenantId);
    for (const f of w.filters)
      if (!(await this.check(w.tenantId, f, s, null, null))) return 'Doesn’t match who may enter';
    const last = await t.marketing_enrollments.findOne(
      { workflowId: w._id, contactId: { $in: s.ids } },
      { sort: { startedAt: -1 } },
    );
    if (!last) return null;
    if (OPEN.includes(last.status)) return 'Already in this workflow';
    // "Goes quiet" every time would bring them back every hour: once per quiet spell instead.
    const reentry = comesRound(w.trigger)
      ? 'always'
      : w.trigger.type === 'inactive' && w.reentry === 'always'
        ? 'after_days'
        : w.reentry;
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
    const s = await this.subjects.load(w.tenantId, contactId);
    if (!s) return 'Contact not found';
    const block = await this.entryBlock(w, s);
    if (block) return block;
    const now = new Date();
    let en: MarketingEnrollmentDoc;
    try {
      en = await t.marketing_enrollments.insertOne({
        workflowId: w._id,
        contactId: s.id,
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
      if (Date.now() - this.lastPoll > POLL_EVERY_MS) {
        this.lastPoll = Date.now();
        await this.pollNew();
        await this.fireDue();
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
    const r = await this.db.for(en.tenantId).marketing_enrollments.updateOne(
      { _id: en._id, status: { $in: OPEN } },
      {
        $set: {
          status,
          note,
          stepId: null,
          nextAt: null,
          waitFor: null,
          endedAt: now,
          updatedAt: now,
        },
      },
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
    if (en.waitFor) {
      await t.marketing_enrollments.updateOne(
        { _id: en._id },
        { $set: { waitFor: null, waitSince: new Date() } },
      );
      await this.write(en, en.waitFor.stepId, 'wait_reply', 'no', 'The time was over');
      en.waitSince = new Date();
    }
    for (let i = 0; cur && i < MAX_STEPS_PER_PASS; i++) {
      const step = byId.get(cur);
      if (!step) return this.end(en, 'exited', 'Its step was removed from the workflow');
      const who = await this.subjects.load(en.tenantId, en.contactId);
      if (!who) return this.end(en, 'exited', 'The contact was deleted');
      const r = await this.exec(w, en, who, step, null);
      await this.write(en, step.id, step.type, r.outcome, r.detail);
      if (r.again) {
        await t.marketing_enrollments.updateOne(
          { _id: en._id, status: 'running' },
          {
            $set: { status: 'waiting', stepId: cur, nextAt: r.again, updatedAt: new Date() },
            $inc: { tries: 1 },
          },
        );
        return;
      }
      en.tries = 0;
      const next = r.next !== undefined ? r.next : (step.next ?? after.get(step.id) ?? null);
      if (r.until) {
        await t.marketing_enrollments.updateOne(
          { _id: en._id, status: 'running' },
          {
            $set: {
              status: 'waiting',
              stepId: next,
              nextAt: r.until,
              waitFor: r.waitFor ? { kind: r.waitFor, stepId: step.id } : null,
              updatedAt: new Date(),
            },
          },
        );
        // They were faster than we were with writing down that we wait.
        if (r.waitFor) {
          const now = await this.did(en.tenantId, r.waitFor, who, en.waitSince ?? en.startedAt);
          if (now) await this.wake({ ...en, waitFor: { kind: r.waitFor, stepId: step.id } }, now);
        }
        await this.changed(en.tenantId, w._id);
        return;
      }
      cur = next;
      await t.marketing_enrollments.updateOne(
        { _id: en._id },
        { $set: { stepId: cur, tries: 0, updatedAt: new Date() } },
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

  /** Did they do it since then? In words, or null. */
  private async did(
    tenantId: string,
    what: WaitFor,
    s: Subject,
    since: Date,
    answer?: string,
  ): Promise<string | null> {
    const t = this.db.for(tenantId);
    const sent = async (f: Record<string, unknown>) =>
      !!(await t.marketing_sends.countDocuments({ contactId: { $in: s.ids }, ...f }, { limit: 1 }));
    const exact = answer
      ? new RegExp(`^${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
      : null;
    if (what === 'reply' || what === 'any') {
      if (await sent({ repliedAt: { $gte: since }, ...(exact ? { answer: exact } : {}) }))
        return 'Replied';
      const chats = s.client
        ? await t.external_conversations.distinct('_id', { clientId: s.client._id })
        : [];
      if (
        chats.length &&
        (await t.external_messages.countDocuments(
          {
            conversationId: { $in: chats },
            direction: 'inbound',
            createdAt: { $gte: since },
            ...(exact ? { text: exact } : {}),
          },
          { limit: 1 },
        ))
      )
        return 'Wrote to you';
    }
    if ((what === 'click' || what === 'any') && (await sent({ clickedAt: { $gte: since } })))
      return 'Clicked a link';
    if ((what === 'finish' || what === 'any') && (await sent({ doneAt: { $gte: since } })))
      return 'Finished the survey or task';
    return null;
  }

  /** One condition for one contact. `en` null = not in the workflow yet (entry filters). */
  async check(
    tenantId: string,
    cond: Condition,
    s: Subject,
    en: MarketingEnrollmentDoc | null,
    dry: DryRun | null,
  ): Promise<boolean> {
    const c = s.contact;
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
      case 'in_crm':
        yes = s.inCrm;
        break;
      case 'open_now': {
        const p = await t.business_profiles.findOne({}, { projection: { hours: 1, timezone: 1 } });
        // Without opening hours a business is always open.
        yes = isOpenNow(p) !== false;
        break;
      }
      case 'replied':
      case 'clicked':
      case 'finished':
      case 'answer': {
        const since = en?.startedAt ?? new Date(0);
        if (dry)
          yes =
            cond.kind === 'replied'
              ? dry.assumeReplied || !!dry.assumeAnswer
              : cond.kind === 'clicked'
                ? dry.assumeClicked
                : cond.kind === 'finished'
                  ? dry.assumeFinished
                  : dry.assumeAnswer.toLowerCase() === v;
        else
          yes = !!(await this.did(
            tenantId,
            cond.kind === 'clicked' ? 'click' : cond.kind === 'finished' ? 'finish' : 'reply',
            s,
            since,
            cond.kind === 'answer' ? cond.value : undefined,
          ));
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
    s: Subject,
    step: WorkflowStep,
    dry: DryRun | null,
  ): Promise<StepResult> {
    const c = s.contact;
    if (!s.inCrm && CRM_STEPS.includes(step.type))
      return {
        outcome: 'skipped',
        detail: 'Not in the CRM. Put “Add to the CRM” before this step',
      };
    switch (step.type) {
      case 'send':
        return this.send(w, en, s, step, dry);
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
          results.push(await this.check(w.tenantId, cond, s, en, dry));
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
        return this.notify(w, s, step, dry);
      case 'wait_reply': {
        const what = WAIT_FOR_LABELS[step.for];
        const label = `${step.amount} ${step.amount === 1 ? step.unit.replace(/s$/, '') : step.unit}`;
        return {
          outcome: 'waiting',
          detail: `Wait until: ${what.charAt(0).toLowerCase()}${what.slice(1)}, at most ${label}`,
          until: new Date(Date.now() + step.amount * WAIT_UNIT_MS[step.unit]),
          waitFor: step.for,
        };
      }
      case 'reply_chat':
        return this.replyChat(w, en, s, step, dry);
      case 'assign_chat':
        return this.assignChat(w, en, s, step, dry);
      case 'close_chat': {
        const chat = await this.subjects.conversation(w.tenantId, s);
        if (!chat) return { outcome: 'skipped', detail: NO_CHAT };
        if (chat.status === 'resolved' || chat.status === 'closed')
          return { outcome: 'skipped', detail: 'The conversation is already closed' };
        if (dry) return { outcome: 'done', detail: 'Would resolve their conversation' };
        await this.inbox.resolveBy(w.tenantId, chat._id, `Resolved by workflow “${w.name}”`);
        return { outcome: 'done', detail: 'Resolved their conversation' };
      }
      case 'add_to_crm':
        return this.addToCrm(w, s, step, dry);
      case 'start_workflow': {
        const other = await this.db
          .for(w.tenantId)
          .marketing_workflows.findOne({ _id: step.workflowId });
        if (!other) return { outcome: 'failed', detail: 'That workflow was deleted' };
        if (dry) return { outcome: 'done', detail: `Would start “${other.name}”` };
        const why = await this.enrol(other, s.id, `From workflow “${w.name}”`);
        return why
          ? { outcome: 'skipped', detail: `“${other.name}”: ${why}` }
          : { outcome: 'done', detail: `Started “${other.name}”` };
      }
      case 'webhook':
        return this.webhook(w, en, s, step, dry);
    }
  }

  private async send(
    w: MarketingWorkflowDoc,
    en: MarketingEnrollmentDoc | null,
    s: Subject,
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
    // In order: the first channel they can get it on. SampConnect goes by their account there.
    const owners = await this.mkt.workflowOwners(w);
    let p: PlannedSend | null = null;
    for (const x of usable) {
      const id =
        x.channel === 'sampconnect'
          ? s.networkId && networkContactId(s.networkId)
          : s.inCrm && s.contact._id;
      if (!id) continue;
      const [one] = await this.mkt.plan(
        w.tenantId,
        { audienceIds: [], excludeAudienceIds: [], content: [x] },
        [id],
        owners,
      );
      if (one && (!p || !one.skip || SKIP_RANK.indexOf(one.skip) < SKIP_RANK.indexOf(p.skip!)))
        p = one;
      if (p && !p.skip) break;
    }
    if (!p) p = { contact: s.contact, channel: null, to: null, skip: 'no_address' };
    const tpl = p.channel
      ? await t.marketing_templates.findOne({
          _id: usable.find((x) => x.channel === p.channel)!.templateId,
        })
      : null;
    const what = p.channel
      ? `${CHANNEL_GUIDES[p.channel].label} “${tpl?.name ?? ''}”${p.channel === 'sampconnect' ? '' : ` to ${maskAddress(p.to!)}`}`
      : '';
    if (dry)
      return p.skip
        ? { outcome: 'skipped', detail: `Not sent: ${SKIP_LABELS[p.skip]}` }
        : { outcome: 'done', detail: `Would send ${what}` };
    const now = new Date();
    const ch: BroadcastChannel = p.channel ?? usable[0]!.channel;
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
        contactId: p.contact._id,
        contactName: p.contact.name,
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
    s: Subject,
    step: WorkflowStepOf<'notify'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    const c = s.contact;
    const t = this.db.for(w.tenantId);
    // Somebody outside the CRM is opened in the inbox.
    const chat = s.inCrm ? null : await this.subjects.conversation(w.tenantId, s);
    const people = await this.crmPeople(w.tenantId);
    if (chat) for (const id of await this.access.holders(w.tenantId, 'inbox')) people.add(id);
    const ids = [
      ...new Set(
        step.to
          .map((x) => (x === 'owner' ? (c.ownerId ?? chat?.assigneeId) : x))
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
      ...(chat
        ? { actorId: s.client!._id, client: { name: c.name, does: step.text } }
        : { actorId: w.createdBy }),
      ...(s.inCrm ? { contactId: c._id } : {}),
      ...(chat ? { inboxConversationId: chat._id } : {}),
      title: `${c.name} · ${w.name}`,
      preview: `${c.name}: ${step.text}`,
    });
    return { outcome: 'done', detail: `Notified ${names}` };
  }

  // ─── conversations ──────────────────────────────────────────────────────

  private async replyChat(
    w: MarketingWorkflowDoc,
    en: MarketingEnrollmentDoc | null,
    s: Subject,
    step: WorkflowStepOf<'reply_chat'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    const chat = await this.subjects.conversation(w.tenantId, s);
    if (!chat) return { outcome: 'skipped', detail: NO_CHAT };
    const channel = CONNECTOR_CATALOG[chat.provider].name;
    if (CONNECTOR_CATALOG[chat.provider].mode === 'handoff')
      return { outcome: 'skipped', detail: `${channel} can only be answered by hand` };
    const values = await this.sender.values(w.tenantId, s.contact, '', w.name);
    const text = fillVariables(step.text, values, w.fallback);
    if (dry) return { outcome: 'done', detail: `Would write on ${channel}: “${text}”` };
    await this.inbox.autoSaid(w.tenantId, chat._id, {
      key: `wf:${en!._id}:${step.id}`,
      text,
      links: step.links,
    });
    return { outcome: 'done', detail: `Wrote on ${channel}` };
  }

  private async assignChat(
    w: MarketingWorkflowDoc,
    en: MarketingEnrollmentDoc | null,
    s: Subject,
    step: WorkflowStepOf<'assign_chat'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    const t = this.db.for(w.tenantId);
    let chat: ExternalConversationDoc | null = await this.subjects.conversation(w.tenantId, s);
    if (step.userId) {
      const holders = await this.access.holders(w.tenantId, 'inbox');
      if (!holders.includes(step.userId))
        return { outcome: 'failed', detail: 'That teammate can’t open the Business Inbox now' };
    }
    const user = step.userId
      ? await t.users.findOne({ _id: step.userId }, { projection: { displayName: 1 } })
      : null;
    const to = user?.displayName ?? 'the team';
    // An answer button of a broadcast is all they pressed so far: it becomes the first message.
    const last =
      !chat && s.networkId
        ? await t.marketing_sends
            .find(
              { contactId: { $in: s.ids }, answer: { $type: 'string' } },
              { sort: { repliedAt: -1 }, limit: 1 },
            )
            .next()
        : null;
    if (!chat && !last) return { outcome: 'skipped', detail: NO_CHAT };
    if (dry) return { outcome: 'done', detail: `Would give their conversation to ${to}` };
    if (!chat) {
      const id = await this.inbox.ingest(
        await this.reach.connector(w.tenantId),
        {
          externalMessageId: `wf:${en!._id}:${step.id}`,
          externalThreadId: s.networkId!,
          replyContext: {},
          from: { externalUserId: s.networkId!, ...(await this.personName(s.networkId!)) },
          text: last!.answer!,
          attachments: [],
          sentAt: last!.repliedAt ?? new Date(),
        },
        { quiet: true },
      );
      chat = id ? await t.external_conversations.findOne({ _id: id }) : null;
      if (!chat) return { outcome: 'failed', detail: 'Their conversation could not be opened' };
    }
    await this.inbox.giveToTeam(w.tenantId, chat._id, {
      teamId: step.teamId,
      userId: step.userId,
      priority: step.priority,
      why: `By workflow “${w.name}”`,
    });
    return { outcome: 'done', detail: `Gave their conversation to ${to}` };
  }

  private async personName(networkId: string) {
    const { name, handle } = await this.reach.person(networkId);
    return { displayName: name, handle };
  }

  private async addToCrm(
    w: MarketingWorkflowDoc,
    s: Subject,
    step: WorkflowStepOf<'add_to_crm'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    if (s.inCrm) return { outcome: 'skipped', detail: 'Already in the CRM' };
    const c = s.client;
    // Members of SampConnect stay private until they write to the business themselves.
    if (!c) return { outcome: 'skipped', detail: 'They have not written to you yet' };
    const t = this.db.for(w.tenantId);
    const known = [
      ...(c.email ? [{ emails: c.email }] : []),
      ...(c.phone ? [{ phones: c.phone }] : []),
    ];
    const twin = known.length ? await t.crm_contacts.findOne({ $or: known }) : null;
    // What a guest types is not proof: nobody is joined to an existing contact by it.
    if (twin)
      return {
        outcome: 'skipped',
        detail: 'A contact with the same email or phone is already in the CRM',
      };
    if (dry) return { outcome: 'done', detail: 'Would add them to the CRM as a lead' };
    const chat = await this.subjects.conversation(w.tenantId, s);
    const now = new Date();
    const tags = [...new Set([...c.tags, ...step.addTags])].slice(0, 20);
    const doc = await t.crm_contacts.insertOne({
      kind: 'person',
      name: c.name,
      nameLower: c.name.toLowerCase(),
      title: c.title,
      companyId: null,
      emails: c.email ? [c.email] : [],
      phones: c.phone ? [c.phone] : [],
      website: null,
      city: null,
      country: null,
      timezone: null,
      source: chat?.provider === 'website' ? 'website' : 'inbox',
      sourceDetail: chat?.visitor?.site ?? null,
      lifecycle: 'lead',
      ownerId: chat?.assigneeId && (await this.crmPeople(w.tenantId)).has(chat.assigneeId) ? chat.assigneeId : null, // prettier-ignore
      tags,
      customFields: {},
      consent: {},
      consentAt: null,
      notes: c.company ? `Company: ${c.company}` : null,
      inboxClientId: c._id,
      lastActivityAt: now,
      nextFollowUpAt: null,
      createdBy: w.createdBy,
      createdAt: now,
      updatedAt: now,
    });
    await this.crmNote(
      w.tenantId,
      doc._id,
      'conversation',
      `Added from a conversation by workflow “${w.name}”`,
    );
    await this.mkt.changed(w.tenantId, { area: 'contacts', id: doc._id });
    this.bus.emit({
      tenantId: w.tenantId,
      type: 'contact_added',
      contactId: doc._id,
      source: doc.source,
    });
    for (const tag of tags)
      this.bus.emit({ tenantId: w.tenantId, type: 'tag_added', contactId: doc._id, tag });
    return { outcome: 'done', detail: 'Added to the CRM as a lead' };
  }

  // ─── other systems ──────────────────────────────────────────────────────

  private async webhook(
    w: MarketingWorkflowDoc,
    en: MarketingEnrollmentDoc | null,
    s: Subject,
    step: WorkflowStepOf<'webhook'>,
    dry: DryRun | null,
  ): Promise<StepResult> {
    if (!s.inCrm && !s.client)
      return { outcome: 'skipped', detail: 'They have not written to you yet, so nothing is told' };
    if (!(await this.access.supportLimits(w.tenantId)).webhooks)
      return { outcome: 'failed', detail: 'SampConnect switched webhooks off for your workspace' };
    const host = URL.canParse(step.url) ? new URL(step.url).host : step.url;
    if (dry) return { outcome: 'done', detail: `Would tell ${host}` };
    const secret = webhookSecret(this.cfg, w.tenantId);
    if (!secret) return { outcome: 'failed', detail: 'The server has no key to sign with' };
    const c = s.contact;
    const tries = en!.tries ?? 0;
    const problem = await this.post(step.url, secret, {
      id: `${en!._id}:${step.id}`,
      type: 'workflow.step',
      at: new Date().toISOString(),
      workflow: { id: w._id, name: w.name },
      reason: en!.reason,
      person: {
        id: s.id,
        inCrm: s.inCrm,
        name: c.name,
        emails: c.emails,
        phones: c.phones,
        lifecycle: c.lifecycle || null,
        tags: c.tags,
      },
    });
    if (!problem) return { outcome: 'done', detail: `Told ${host}` };
    if (tries < step.retries)
      return {
        outcome: 'waiting',
        detail: `${host}: ${problem}. Tried again later (${tries + 1} of ${step.retries})`,
        again: new Date(Date.now() + WEBHOOK_BACKOFF_MS[tries]!),
      };
    return { outcome: 'failed', detail: `${host}: ${problem}` };
  }
  /** Swapped in tests. */
  post = postWebhook;

  // ─── starting by themselves ─────────────────────────────────────────────

  /** New registrations and new connections since the last look. */
  async pollNew(): Promise<number> {
    const list = await this.db.marketingDue.workflows
      .find({ status: 'active', 'trigger.type': { $in: ['joined', 'connected'] } })
      .limit(500)
      .toArray();
    if (!list.length) return 0;
    const net = await this.network.scoped();
    let entered = 0;
    for (const w of list) {
      const from = w.polledTo ?? w.activatedAt ?? new Date();
      const joined = w.trigger.type === 'joined';
      let rows: { id: string; at: Date }[] = [];
      if (joined) {
        if (!(await this.reach.policy(w.tenantId)).everyone) continue;
        rows = (
          await net.network_profiles
            .find(
              { createdAt: { $gt: from } },
              {
                sort: { createdAt: 1 },
                limit: SCAN_BATCH,
                projection: { userId: 1, createdAt: 1 },
              },
            )
            .toArray()
        ).map((p) => ({ id: p.userId, at: p.createdAt }));
      } else {
        const me = await this.reach.networkId(w.tenantId, w.createdBy);
        if (!me) continue;
        rows = (
          await net.network_connections
            .find(
              { userId: me, connectedAt: { $gt: from } },
              { sort: { connectedAt: 1 }, limit: SCAN_BATCH },
            )
            .toArray()
        ).map((c) => ({ id: c.otherUserId, at: c.connectedAt }));
      }
      if (!rows.length) continue;
      for (const r of rows)
        if (
          !(await this.enrol(
            w,
            networkContactId(r.id),
            joined ? 'Joined SampConnect' : 'Became a connection',
          ))
        )
          entered++;
      await this.db
        .for(w.tenantId)
        .marketing_workflows.updateOne({ _id: w._id }, { $set: { polledTo: rows.at(-1)!.at } });
    }
    return entered;
  }

  /** Dates, birthdays and anniversaries whose time has come. */
  async fireDue(now = new Date()): Promise<number> {
    let entered = 0;
    for (let i = 0; i < 50; i++) {
      const w = await this.db.marketingDue.workflows.findOneAndUpdate(
        { status: 'active', nextFireAt: { $type: 'date', $lte: now } },
        [
          {
            $set: {
              firingFor: { $ifNull: ['$firingFor', '$nextFireAt'] },
              nextFireAt: new Date(now.getTime() + FIRE_LEASE_MS),
            },
          },
        ],
        { returnDocument: 'after' },
      );
      if (!w) break;
      const t = this.db.for(w.tenantId);
      const tz = (await t.business_profiles.findOne({}, { projection: { timezone: 1 } }))?.timezone;
      const day = w.firingFor!;
      let ids: string[];
      let reason: string;
      if (w.trigger.type === 'yearly_date') {
        const field = w.trigger.date;
        const suffixes = dateFrom(day, tz, w.trigger.daysBefore);
        ids = (
          await t.crm_contacts
            .find({ [field]: { $gt: '', $regex: `(${suffixes.join('|')})$` } } as never, {
              projection: { _id: 1 },
            })
            .toArray()
        ).map((c) => c._id);
        reason = YEARLY_DATE_LABELS[field];
      } else {
        ids = w.trigger.audienceId
          ? await this.mkt.contactIds(w.tenantId, [w.trigger.audienceId])
          : [];
        reason = 'The date came';
      }
      // A stopped server can leave this half done: who entered already does not enter twice.
      const done = new Set<string>(
        await t.marketing_enrollments.distinct('contactId', {
          workflowId: w._id,
          startedAt: { $gte: day },
        }),
      );
      for (const id of ids) if (!done.has(id) && !(await this.enrol(w, id, reason))) entered++;
      await t.marketing_workflows.updateOne(
        { _id: w._id },
        { $set: { nextFireAt: nextFire(w.trigger, tz, now), firingFor: null } },
      );
      await this.changed(w.tenantId, w._id);
    }
    return entered;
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
