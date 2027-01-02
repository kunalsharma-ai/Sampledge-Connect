import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  CHANNEL_GUIDES,
  MESSAGE_VARIABLES,
  TestSendSchema,
  emptyBroadcastStats,
  fillVariables,
  isEmail,
  maskAddress,
  normalizePhone,
  variablesIn,
  localMoment,
  networkUserIdOf,
  type BroadcastChannel,
  type BroadcastStats,
  type BusinessButton,
  type ConsentChannel,
  type ReminderWho,
  type SendStatus,
  type SkipReason,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import { AppError, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import type {
  BroadcastDoc,
  CrmContactDoc,
  MarketingSendDoc,
  MarketingTemplateDoc,
  MarketingWorkflowDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { REDIS } from '../../redis/redis.module.js';
import { AuditService } from '../../audit/audit.service.js';
import { MailerService } from '../../mail/mailer.service.js';
import { MailError } from '../../mail/smtp.js';
import { IntegrationSettingsService } from '../../integration-settings/integration-settings.service.js';
import { sendSms } from '../../integration-settings/sms.js';
import { BrandingService } from '../../branding/branding.service.js';
import { deep, mailColor } from '../../mail/layout.js';
import { campaignHtml, type CampaignLook } from './campaign-mail.js';
import { MarketingService } from './marketing.service.js';
import { AutomationBus } from './automation.bus.js';
import {
  WA_OPTED_OUT_CODES,
  WA_TEMPLATE_STATUS,
  WHATSAPP_PROVIDER,
  WhatsAppError,
  sendWaTemplate,
  testWhatsApp,
  whatsappProviderDef,
} from './whatsapp.js';
import { STOP_RE } from './stop-words.js';
import {
  BusinessReachService,
  type GateResult,
  type ReachEvent,
} from '../reach/business-reach.service.js';
import { runJob } from '../../health/jobs.js';
import { AppSwitches } from '../../system/app-switches.service.js';

const TICK_MS = 1_000;
const LEASE_MS = 60_000;
const BROADCAST_LEASE_MS = 5 * 60_000;
const MAX_ACTIVE = 4;
const MAX_ATTEMPTS = 3;
const BACKOFF_MS = [30_000, 2 * 60_000, 10 * 60_000];
const BATCH = 1000;
/** A yes to offers still brings the message it was asked for within this time. */
const ASK_VALID_MS = 14 * 86_400_000;
const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;
const STATUS_RANK: Record<string, number> = { sending: 0, sent: 1, delivered: 2, read: 3 };

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

class SendError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly optedOut = false,
  ) {
    super(message);
  }
}

/** c = tracked link, u = unsubscribe, o = open picture, d = finished (docs/broadcasts.md → Finished). */
type Link = { kind: 'c' | 'u' | 'o' | 'd'; tenantId: string; sendId: string; i: number };

/** Whether a reminder still has a reason, by what the person did since the first message. */
export function stillNeeded(
  who: ReminderWho,
  first: Pick<MarketingSendDoc, 'clickedAt' | 'repliedAt' | 'readAt' | 'doneAt'>,
) {
  if (first.doneAt) return false;
  if (who === 'not_done') return true;
  if (first.clickedAt || first.repliedAt) return false;
  return who === 'no_answer' || !first.readAt;
}

type SendPlan = Pick<BroadcastDoc, 'fallback' | 'utmCampaign' | 'trackDone'> & { medium?: string };

/**
 * Business → Broadcasts sending (docs/broadcasts.md). MongoDB is the queue: one row per
 * recipient per run, claimed with one atomic update and a lease. A row that was being sent when
 * a server stopped is marked failed rather than sent again, so nobody gets a message twice.
 * Speed per channel per workspace is capped through Redis (Settings → speed).
 */
@Injectable()
export class MarketingSender implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Broadcasts');
  private timer: NodeJS.Timeout | null = null;
  private active = 0;
  private readonly secret: Buffer;
  private readonly statsDue = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly db: TenantDb,
    private readonly svc: MarketingService,
    private readonly settings: IntegrationSettingsService,
    private readonly mailer: MailerService,
    private readonly audit: AuditService,
    private readonly bus: AutomationBus,
    private readonly reach: BusinessReachService,
    private readonly switches: AppSwitches,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('broadcast-links').digest()
      : randomBytes(32);
  }

  onModuleInit() {
    this.reach.listen((e) => this.onReach(e));
    this.settings.register(whatsappProviderDef, {
      test: async (values) => testWhatsApp(this.svc.fetch, values),
    });
    if (this.cfg.NODE_ENV === 'test') return; // tests drive the queue with runDue()
    this.timer = setInterval(() => void runJob('marketing.tick', () => this.tick()), TICK_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    for (const t of this.statsDue.values()) clearTimeout(t);
  }

  // ─── links ──────────────────────────────────────────────────────────────

  private sign(payload: string) {
    return createHmac('sha256', this.secret).update(payload).digest('base64url').slice(0, 22);
  }

  token(l: Link) {
    const p = Buffer.from(`${l.kind}.${l.tenantId}.${l.sendId}.${l.i}`).toString('base64url');
    return `${p}.${this.sign(p)}`;
  }

  readToken(token: string, kind: Link['kind']): Link | null {
    const [p, sig] = token.split('.');
    if (!p || !sig) return null;
    const want = Buffer.from(this.sign(p));
    const got = Buffer.from(sig);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    const [k, tenantId, sendId, i] = Buffer.from(p, 'base64url').toString().split('.');
    if (k !== kind || !tenantId || !sendId) return null;
    return { kind, tenantId, sendId, i: Number(i) || 0 };
  }

  private url(l: Link) {
    const base = (this.cfg.PUBLIC_API_URL ?? '').replace(/\/+$/, '');
    return `${base}/v1/m/${l.kind}/${this.token(l)}`;
  }

  // ─── the queue ──────────────────────────────────────────────────────────

  async tick(): Promise<void> {
    await this.failStale();
    for (let i = 0; i < 2; i++) {
      const b = await this.claimBroadcast();
      if (!b) break;
      await this.materialize(b).catch((e) => this.log.error(`broadcast ${b._id}: ${String(e)}`));
    }
    await this.pump();
  }

  /**
   * Keeps up to MAX_ACTIVE messages going until nothing is due. A delivery that ran into the speed
   * limit does not take another one, so a long queue waits for the next tick.
   */
  private async pump(): Promise<void> {
    while (this.active < MAX_ACTIVE) {
      this.active++;
      const row = await this.claimSend().catch(() => null);
      if (!row) {
        this.active--;
        return;
      }
      void this.deliver(row)
        .catch((e) => {
          this.log.error(`send ${row._id}: ${String(e)}`);
          return undefined;
        })
        .then((r) => {
          this.active--;
          if (r !== 'slow' && this.timer) void this.pump();
        });
    }
  }

  /** Tests: start due broadcasts and send every due message, one at a time. */
  async runDue(max = 500): Promise<number> {
    await this.failStale();
    for (;;) {
      const b = await this.claimBroadcast();
      if (!b) break;
      await this.materialize(b);
    }
    let n = 0;
    for (; n < max; n++) {
      const row = await this.claimSend();
      if (!row) break;
      await this.deliver(row);
    }
    return n;
  }

  private async failStale() {
    const now = new Date();
    const stale = await this.db.marketingDue.sends
      .find(
        { status: 'sending', leaseUntil: { $lt: now } },
        { projection: { tenantId: 1, broadcastId: 1 }, limit: 500 },
      )
      .toArray();
    if (!stale.length) return;
    // SampConnect recognizes a message it already has, so those are simply finished.
    await this.db.marketingDue.sends.updateMany(
      { _id: { $in: stale.map((s) => s._id) }, status: 'sending', channel: 'sampconnect' },
      { $set: { status: 'queued', leaseUntil: null, updatedAt: now } },
    );
    await this.db.marketingDue.sends.updateMany(
      { _id: { $in: stale.map((s) => s._id) }, status: 'sending' },
      {
        $set: {
          status: 'failed',
          error: 'The server stopped while sending; not sent again so nobody gets it twice',
          leaseUntil: null,
          updatedAt: now,
        },
      },
    );
    for (const s of new Map(stale.map((x) => [x.broadcastId, x])).values())
      await this.stats(s.tenantId, s.broadcastId);
  }

  private async claimBroadcast(): Promise<BroadcastDoc | null> {
    if (this.switches.isOff('notifications') || this.switches.isOff('application')) return null;
    const now = new Date();
    const lease = new Date(now.getTime() + BROADCAST_LEASE_MS);
    const fresh = await this.db.marketingDue.broadcasts.findOneAndUpdate(
      { status: 'scheduled', nextRunAt: { $lte: now } },
      {
        $set: { status: 'sending', materialized: false, leaseUntil: lease, updatedAt: now },
        $inc: { run: 1 },
      },
      { sort: { nextRunAt: 1 }, returnDocument: 'after' },
    );
    if (fresh) return fresh;
    return this.db.marketingDue.broadcasts.findOneAndUpdate(
      { status: 'sending', materialized: false, leaseUntil: { $lt: now } },
      { $set: { leaseUntil: lease, updatedAt: now } },
      { returnDocument: 'after' },
    );
  }

  /** Writes one row per recipient for this run (skipped ones too, with the reason). */
  private async materialize(b: BroadcastDoc) {
    const t = this.db.for(b.tenantId);
    const now = new Date();
    const blockers = await this.svc.blockers(b.tenantId, {
      ...b,
      schedule: { ...b.schedule, at: null },
    });
    if (blockers.length) {
      await t.broadcasts.updateOne(
        { _id: b._id },
        {
          $set: { status: 'paused', problem: blockers[0]!, leaseUntil: null, updatedAt: now },
          $inc: { run: -1 },
        },
      );
      await this.svc.changed(b.tenantId, { area: 'broadcasts', id: b._id });
      return;
    }
    const snapshot: BroadcastDoc['snapshot'] = {};
    for (const c of b.content) {
      const tpl = await t.marketing_templates.findOne({ _id: c.templateId });
      if (tpl) snapshot[c.channel] = tpl;
    }
    const reminderSnapshot: NonNullable<BroadcastDoc['reminderSnapshot']> = {};
    for (const [i, r] of (b.reminders ?? []).entries())
      for (const c of r.content) {
        const tpl = await t.marketing_templates.findOne({ _id: c.templateId });
        if (tpl) reminderSnapshot[`${i + 1}:${c.channel}`] = tpl;
      }
    if (b.content.some((c) => c.channel === 'sampconnect')) await this.reach.refresh(b.tenantId);
    await t.broadcasts.updateOne(
      { _id: b._id },
      {
        $set: {
          snapshot,
          reminderSnapshot,
          problem: null,
          ...(b.startedAt ? {} : { startedAt: now }),
        },
      },
    );
    const plan = await this.svc.plan(b.tenantId, b);
    const profile = await t.business_profiles.findOne({}, { projection: { timezone: 1 } });
    const s = b.schedule;
    const dueFor = (c: Pick<CrmContactDoc, 'timezone'>) => {
      if (s.kind !== 'local') return now;
      const at = localMoment(s.localDate!, s.localTime!, c.timezone || profile?.timezone || 'UTC');
      return at < now ? now : at;
    };
    // Batches count the people who get it, so a group is never half empty.
    let place = 0;
    const pace = (due: Date) => {
      if (!b.batch) return { dueAt: due, batch: 1 };
      const n = Math.floor(place++ / b.batch.size);
      return { dueAt: new Date(due.getTime() + n * b.batch.everyMinutes * 60_000), batch: n + 1 };
    };
    for (let i = 0; i < plan.length; i += BATCH) {
      const docs = plan.slice(i, i + BATCH).map((p) => ({
        broadcastId: b._id,
        run: b.run,
        contactId: p.contact._id,
        contactName: p.contact.name,
        channel: (p.channel ?? b.content[0]!.channel) as BroadcastChannel,
        to: p.to ?? '',
        status: (p.skip ? 'skipped' : 'queued') as SendStatus,
        skipReason: p.skip,
        error: null,
        attempts: 0,
        ...(p.skip ? { dueAt: now } : pace(dueFor(p.contact))),
        reminder: 0,
        ...(p.ask ? { ask: true } : {}),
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
      }));
      try {
        await t.marketing_sends.insertMany(docs, { ordered: false });
      } catch (e) {
        // A restarted run: rows already written stay as they are (unique per contact per run).
        if ((e as { code?: number }).code !== 11000) throw e;
      }
    }
    await t.broadcasts.updateOne(
      { _id: b._id },
      { $set: { materialized: true, leaseUntil: null, updatedAt: new Date() } },
    );
    await this.audit.record({
      tenantId: b.tenantId,
      actorId: null,
      action: 'broadcasts.run_started',
      target: { type: 'broadcast', id: b._id },
      metadata: {
        run: b.run,
        recipients: plan.filter((p) => !p.skip).length,
        skipped: plan.filter((p) => p.skip).length,
      },
    });
    await this.stats(b.tenantId, b._id, true);
  }

  private async claimSend(): Promise<MarketingSendDoc | null> {
    if (this.switches.isOff('notifications') || this.switches.isOff('application')) return null;
    const now = new Date();
    return this.db.marketingDue.sends.findOneAndUpdate(
      { status: 'queued', dueAt: { $lte: now } },
      {
        $set: { status: 'sending', leaseUntil: new Date(now.getTime() + LEASE_MS), updatedAt: now },
        $inc: { attempts: 1 },
      },
      { sort: { dueAt: 1 }, returnDocument: 'after' },
    );
  }

  /** Redis counter per workspace, channel and second. */
  private async underRate(tenantId: string, ch: BroadcastChannel, limit: number) {
    const key = `mkt:rate:${tenantId}:${ch}:${Math.floor(Date.now() / 1000)}`;
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, 3);
    return n <= limit;
  }

  /** Counts one SampConnect message against the Console's limit of the day; false = no more today. */
  private async underDaily(tenantId: string, limit: number | null) {
    if (limit === null) return true;
    const key = `mkt:day:${tenantId}:${new Date().toISOString().slice(0, 10)}`;
    if (!(await this.redis.exists(key)))
      await this.redis.set(key, await this.svc.sentToday(tenantId), 'EX', 2 * 86_400, 'NX');
    if ((await this.redis.incr(key)) <= limit) return true;
    await this.redis.decr(key);
    return false;
  }

  /** The rest of today's SampConnect messages go tomorrow, batches as far apart as before. */
  private async tomorrow(row: MarketingSendDoc, limit: number) {
    const t = this.db.for(row.tenantId);
    const now = new Date();
    const next = new Date(now);
    next.setUTCHours(24, 0, 5, 0);
    await t.marketing_sends.updateMany(
      { channel: 'sampconnect', status: { $in: ['queued', 'sending'] }, dueAt: { $lt: next } },
      [
        {
          $set: {
            dueAt: { $max: [next, { $add: ['$dueAt', next.getTime() - now.getTime()] }] },
          },
        },
      ] as never,
    );
    if (row.broadcastId)
      await t.broadcasts.updateOne(
        { _id: row.broadcastId },
        {
          $set: {
            problem: `Today’s limit of ${limit.toLocaleString('en')} SampConnect messages is reached. The rest goes out tomorrow.`,
          },
        },
      );
  }

  /** A follow-up for this person per planned reminder, once the first message is out. */
  private async planReminders(row: MarketingSendDoc, b: BroadcastDoc, sentAt: Date) {
    if (row.reminder || !b.reminders?.length) return;
    const docs = b.reminders.map((r, i) => ({
      broadcastId: row.broadcastId,
      run: row.run,
      contactId: row.contactId,
      contactName: row.contactName,
      channel: row.channel,
      to: row.to,
      status: 'queued' as SendStatus,
      skipReason: null,
      error: null,
      attempts: 0,
      dueAt: new Date(sentAt.getTime() + r.afterHours * 3_600_000),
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
      reminder: i + 1,
      createdAt: sentAt,
      updatedAt: sentAt,
    }));
    await this.db
      .for(row.tenantId)
      .marketing_sends.insertMany(docs, { ordered: false })
      .catch((e: { code?: number }) => {
        if (e.code !== 11000) throw e;
      });
  }

  /** The first message a reminder belongs to (the row itself when it is one). */
  private async firstOf(row: MarketingSendDoc): Promise<MarketingSendDoc> {
    if (!row.reminder) return row;
    const first = await this.db.for(row.tenantId).marketing_sends.findOne({
      broadcastId: row.broadcastId,
      run: row.run,
      contactId: row.contactId,
      reminder: 0,
    });
    return first ?? row;
  }

  /** Why this person may not get it on this channel now, or null. Checked right before sending. */
  private async refusal(
    row: MarketingSendDoc,
    contact: CrmContactDoc | null,
    category: MarketingTemplateDoc['category'] | undefined,
    audienceIds: string[],
    workflowOwners: string[],
  ): Promise<GateResult> {
    const person = networkUserIdOf(row.contactId);
    if (person) {
      const owners = [
        ...workflowOwners,
        ...(await this.svc.networkOwners(row.tenantId, audienceIds)),
      ];
      const purpose = category === 'utility' ? 'updates' : 'offers';
      return (await this.reach.gate(row.tenantId, owners, [person], purpose)).get(person)!;
    }
    const no = (why: SkipReason | null) => ({ why, askable: false, waiting: false });
    if (!contact) return no('no_address');
    const suppressed = await this.db.for(row.tenantId).marketing_suppressions.countDocuments({
      channel: row.channel as ConsentChannel,
      address: row.to,
    });
    if (suppressed) return no('suppressed');
    return no(
      contact.consent?.[row.channel as ConsentChannel] === 'opted_in' ? null : 'no_consent',
    );
  }

  /** 'slow' = held back by the speed limit. */
  private async deliver(row: MarketingSendDoc): Promise<'slow' | void> {
    const t = this.db.for(row.tenantId);
    const now = () => new Date();
    const set = async (s: Partial<MarketingSendDoc>) => {
      await t.marketing_sends.updateOne(
        { _id: row._id, status: 'sending' },
        { $set: { ...s, leaseUntil: null, updatedAt: now() } },
      );
    };
    // A broadcast row, or a workflow message (docs/automation.md) that reads its template now.
    let b: SendPlan & Pick<BroadcastDoc, 'snapshot'>;
    let bc: BroadcastDoc | null = null;
    let flow: MarketingWorkflowDoc | null = null;
    if (row.broadcastId) {
      bc = await t.broadcasts.findOne({ _id: row.broadcastId });
      if (!bc || bc.status === 'cancelled')
        return set({ status: 'cancelled', attempts: row.attempts - 1 });
      if (bc.status === 'paused') return set({ status: 'paused', attempts: row.attempts - 1 });
      b = { ...bc, medium: 'broadcast' };
      if (row.reminder) {
        const r = bc.reminders?.[row.reminder - 1];
        if (!r || !stillNeeded(r.who, await this.firstOf(row))) {
          await set({ status: 'skipped', skipReason: 'answered' });
          return this.stats(row.tenantId, row.broadcastId);
        }
        const own = bc.reminderSnapshot?.[`${row.reminder}:${row.channel}`];
        if (own) b.snapshot = { ...bc.snapshot, [row.channel]: own };
      }
    } else {
      const w = row.workflowId
        ? await t.marketing_workflows.findOne({ _id: row.workflowId })
        : null;
      if (!w) return set({ status: 'cancelled', attempts: row.attempts - 1 });
      flow = w;
      const tpl = row.templateId
        ? await t.marketing_templates.findOne({ _id: row.templateId })
        : null;
      const usable =
        tpl &&
        tpl.channel === row.channel &&
        (tpl.channel !== 'whatsapp' || tpl.whatsapp?.status === 'approved');
      b = {
        fallback: w.fallback,
        utmCampaign: w.utmCampaign,
        snapshot: usable ? { [row.channel]: tpl } : {},
        medium: 'automation',
      };
    }
    const settings = await this.svc.settings(row.tenantId);
    if (!(await this.underRate(row.tenantId, row.channel, settings.rate[row.channel]))) {
      await set({
        status: 'queued',
        attempts: row.attempts - 1,
        dueAt: new Date(Date.now() + 1000),
      });
      return 'slow';
    }
    const person = networkUserIdOf(row.contactId);
    const contact = person ? null : await t.crm_contacts.findOne({ _id: row.contactId });
    const tpl = b.snapshot[row.channel];
    // Consent and the opt-out list are checked again right before sending.
    const { why, askable, waiting } = await this.refusal(
      row,
      contact,
      tpl?.category,
      bc?.audienceIds ?? [],
      flow ? await this.svc.workflowOwners(flow) : [],
    );
    const ask = !!person && !!row.ask && !!why && (askable || waiting);
    if (why && !ask) await set({ status: 'skipped', skipReason: why, ask: false });
    else {
      if (person) {
        const limit = (await this.reach.policy(row.tenantId)).dailyMessages;
        if (!(await this.underDaily(row.tenantId, limit))) {
          await this.tomorrow(row, limit!);
          // Keeps the new time it was just given.
          await set({ status: 'queued', attempts: row.attempts - 1 });
          return 'slow';
        }
        if (bc?.problem) await t.broadcasts.updateOne({ _id: bc._id }, { $set: { problem: null } });
      }
      try {
        if (ask) {
          await set({ status: 'asked' });
          try {
            // Asked for another broadcast already: this one waits for the same answer.
            if (askable) await this.reach.ask(row.tenantId, person, row._id);
          } catch (e) {
            await t.marketing_sends.updateOne(
              { _id: row._id, status: 'asked' },
              { $set: { status: 'failed', error: (e as Error).message.slice(0, 300) } },
            );
          }
          return this.stats(row.tenantId, row.broadcastId);
        }
        if (!tpl)
          throw new SendError(
            row.broadcastId
              ? 'The template was deleted'
              : 'The template was deleted or is not approved',
            false,
          );
        const values = await this.values(row.tenantId, contact, row.to, bc?.name ?? '');
        const r = await this.sendOne(row, b, tpl, values);
        const sentAt = now();
        await set({
          status: 'sent',
          sentAt,
          providerMessageId: r.id,
          links: r.links,
          ...(r.seq !== undefined ? { seq: r.seq } : {}),
          error: null,
        });
        if (bc) await this.planReminders(row, bc, sentAt);
        if (bc && !row.reminder) this.tell(row, 'message_sent');
      } catch (e) {
        const err = e instanceof SendError ? e : new SendError((e as Error).message, false);
        if (err.optedOut) {
          await this.svc.suppress(
            row.tenantId,
            row.channel as ConsentChannel,
            row.to,
            'unsubscribed',
            null,
            'Told by WhatsApp',
          );
          await set({ status: 'skipped', skipReason: 'suppressed', error: err.message });
        } else if (err.retryable && row.attempts < MAX_ATTEMPTS)
          await set({
            status: 'queued',
            error: err.message,
            dueAt: new Date(Date.now() + BACKOFF_MS[row.attempts - 1]!),
          });
        else await set({ status: 'failed', error: err.message.slice(0, 300) });
      }
    }
    await this.stats(row.tenantId, row.broadcastId);
  }

  /** `c` null = a person of the network (`to` is their account). */
  async values(
    tenantId: string,
    c: CrmContactDoc | null,
    to: string,
    broadcast: string,
  ): Promise<Record<string, string>> {
    const t = this.db.for(tenantId);
    const fullName = c ? c.name : ((await this.reach.namesOf([to])).get(to) ?? '');
    const [company, profile, tenant] = await Promise.all([
      c?.companyId
        ? t.crm_contacts.findOne({ _id: c.companyId }, { projection: { name: 1 } })
        : null,
      t.business_profiles.findOne({}, { projection: { name: 1, timezone: 1 } }),
      this.db.tenants.findOne({ _id: tenantId }, { projection: { name: 1 } }),
    ]);
    const at = (o: Intl.DateTimeFormatOptions) => {
      const timeZone = c?.timezone || profile?.timezone || 'UTC';
      try {
        return new Intl.DateTimeFormat('en-GB', { ...o, timeZone }).format(new Date());
      } catch {
        return new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date());
      }
    };
    const out: Record<string, string> = {
      first_name: fullName.split(/\s+/)[0] ?? '',
      name: fullName,
      company: company?.name ?? '',
      city: c?.city ?? '',
      business_name: profile?.name || tenant?.name || '',
      campaign_name: broadcast,
      date: at({ day: 'numeric', month: 'long', year: 'numeric' }),
      time: at({ hour: '2-digit', minute: '2-digit' }),
    };
    for (const [k, v] of Object.entries(c?.customFields ?? {})) out[`custom.${k}`] = v;
    return out;
  }

  private withUtm(
    url: string,
    b: Pick<BroadcastDoc, 'utmCampaign'> & { medium?: string },
    ch: BroadcastChannel,
  ) {
    if (!b.utmCampaign) return url;
    try {
      const u = new URL(url);
      if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', `sampconnect_${ch}`);
      if (!u.searchParams.has('utm_medium'))
        u.searchParams.set('utm_medium', b.medium ?? 'broadcast');
      if (!u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', b.utmCampaign);
      return u.toString();
    } catch {
      return url;
    }
  }

  /** One message. `row` null = a test send (no tracking, marked as a test). */
  private async sendOne(
    row: Pick<
      MarketingSendDoc,
      '_id' | 'tenantId' | 'channel' | 'to' | 'contactName' | 'reminder'
    > | null,
    b: SendPlan,
    tpl: MarketingTemplateDoc,
    values: Record<string, string>,
    test?: { tenantId: string; to: string },
  ): Promise<{ id: string | null; links: string[]; seq?: number }> {
    const tenantId = row?.tenantId ?? test!.tenantId;
    const to = row?.to ?? test!.to;
    const ch = tpl.channel;
    const fill = (s: string) => fillVariables(s, values, b.fallback);
    const links: string[] = [];
    const track = (url: string) => {
      let full = this.withUtm(url, b, ch);
      if (!row) return full;
      if (b.trackDone)
        try {
          const u = new URL(full);
          u.searchParams.set('sc_ref', this.token({ kind: 'd', tenantId, sendId: row._id, i: 0 }));
          full = u.toString();
        } catch {
          // Not an address we can add to: the link works, the end is just not reported.
        }
      links.push(full);
      return this.url({ kind: 'c', tenantId, sendId: row._id, i: links.length - 1 });
    };
    const unsubscribe = row ? this.url({ kind: 'u', tenantId, sendId: row._id, i: 0 }) : null;

    if (ch === 'sampconnect') {
      const buttons = tpl.buttons.map((x, i): BusinessButton => ({
        id: `b${i + 1}`,
        kind: x.kind === 'quick_reply' ? 'reply' : x.kind,
        label: x.label,
        // Without a public address there is nothing to count clicks with: the link itself.
        value: x.kind === 'url' && this.cfg.PUBLIC_API_URL ? track(x.value) : x.value,
      }));
      const sent = await this.reach.send(tenantId, to, {
        key: row ? `send:${row._id}` : `test:${randomBytes(12).toString('hex')}`,
        title: tpl.subject ? fill(tpl.subject) : null,
        text: `${row ? '' : '[Test] '}${fill(tpl.body)}`,
        footer: tpl.footer ? fill(tpl.footer) : null,
        buttons,
        purpose: tpl.category === 'utility' ? 'updates' : 'offers',
        reminder: !!row?.reminder,
      });
      return { id: sent.messageId, links, seq: sent.seq };
    }

    if (ch === 'whatsapp') {
      const r = await this.settings.get(tenantId, WHATSAPP_PROVIDER);
      if (!r?.enabled || r.source !== 'tenant')
        throw new SendError('WhatsApp is not connected', false);
      const order = tpl.whatsapp?.order.length ? tpl.whatsapp.order : variablesIn(tpl.body);
      // Meta refuses empty values, new lines and long runs of spaces in variables.
      const params = order.map((k) =>
        (values[k]?.trim() || b.fallback || '-').replace(/\s+/g, ' ').slice(0, 200),
      );
      try {
        const id = await sendWaTemplate(this.svc.fetch, r.values, to, {
          metaName: tpl.whatsapp!.metaName,
          language: tpl.language,
          params,
        });
        return { id, links };
      } catch (e) {
        const w = e as WhatsAppError;
        throw new SendError(w.message, w.retryable, WA_OPTED_OUT_CODES.has(w.code ?? -1));
      }
    }

    if (ch === 'sms') {
      const r = await this.settings.get(tenantId, 'sms');
      if (!r?.enabled || r.source !== 'tenant') throw new SendError('SMS is not connected', false);
      let text = fill(tpl.body).replace(URL_RE, (u) => track(u));
      text += unsubscribe ? `\nOpt out: ${unsubscribe}` : '\n(Test message)';
      try {
        await sendSms(r.values, to, text);
        return { id: null, links };
      } catch (e) {
        const m = (e as Error).message;
        if (e instanceof MailError) throw new SendError(m, e.transient);
        throw new SendError(m, /HTTP (429|5\d\d)|timeout|fetch failed/i.test(m));
      }
    }

    // Email: the workspace's own mail server only.
    const smtp = await this.settings.get(tenantId, 'smtp');
    if (!smtp?.enabled || smtp.source !== 'tenant')
      throw new SendError('Your own mail server is not set up', false);
    const settings = await this.svc.settings(tenantId);
    const body = fill(tpl.body);
    const textLinks = body.replace(URL_RE, (u) => track(u));
    const html = this.emailHtml(
      await this.look(tenantId, values.business_name ?? ''),
      tpl,
      body,
      values,
      track,
      unsubscribe,
      settings.postalAddress,
      row && settings.trackOpens ? this.url({ kind: 'o', tenantId, sendId: row._id, i: 0 }) : null,
    );
    const text = [
      textLinks,
      ...tpl.buttons.filter((x) => x.kind === 'url').map((x) => `${x.label}: ${track(x.value)}`),
      '',
      tpl.footer ? fill(tpl.footer) : '',
      settings.postalAddress,
      unsubscribe
        ? `Unsubscribe: ${unsubscribe}`
        : 'Test message: real sends have an unsubscribe link here.',
    ]
      .filter((l, i, a) => l !== '' || a[i - 1] !== '')
      .join('\n');
    try {
      await this.mailer.send(
        tenantId,
        {
          to: { name: row?.contactName ?? '', email: to },
          subject: `${row ? '' : '[Test] '}${fill(tpl.subject)}`,
          text,
          html,
          headers: unsubscribe
            ? {
                'List-Unsubscribe': `<${unsubscribe}>`,
                'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
              }
            : undefined,
        },
        { log: false },
      );
      return { id: null, links };
    } catch (e) {
      const m = (e as Error).message;
      // 4xx SMTP replies and connection trouble are temporary; 5xx means "no".
      throw new SendError(m, /^4\d\d|ECONN|ETIMEDOUT|timeout|EAI_AGAIN/i.test(m));
    }
  }

  private readonly looks = new Map<string, { at: number; look: Omit<CampaignLook, 'name'> }>();
  /** The organization's logo and colour, kept for a minute while a broadcast goes out. */
  private async look(tenantId: string, name: string): Promise<CampaignLook> {
    let hit = this.looks.get(tenantId);
    if (!hit || Date.now() - hit.at > 60_000) {
      const t = await this.db.tenants.findOne({ _id: tenantId }, { projection: { branding: 1 } });
      const path = BrandingService.logoPath(t);
      const api = this.cfg.PUBLIC_API_URL?.replace(/\/+$/, '');
      hit = {
        at: Date.now(),
        look: {
          logoUrl: path && api ? `${api}${path}` : null,
          color: mailColor(BrandingService.resolve(t).primary),
        },
      };
      if (this.looks.size > 500) this.looks.clear();
      this.looks.set(tenantId, hit);
    }
    return { name, ...hit.look };
  }

  private emailHtml(
    look: CampaignLook,
    tpl: MarketingTemplateDoc,
    body: string,
    values: Record<string, string>,
    track: (u: string) => string,
    unsubscribe: string | null,
    postal: string,
    pixel: string | null,
  ) {
    return campaignHtml({
      look,
      bodyHtml: escapeHtml(body)
        .replace(URL_RE, (u) => {
          const raw = u.replace(/&amp;/g, '&');
          return `<a href="${escapeHtml(track(raw))}" style="color:${deep(look.color)}">${u}</a>`;
        })
        .replace(/\n/g, '<br>'),
      imageUrl: tpl.imageUrl || null,
      buttons: tpl.buttons
        .filter((x) => x.kind === 'url' || x.kind === 'phone')
        .map((x) => ({
          label: x.label,
          url: x.kind === 'url' ? track(x.value) : `tel:${x.value}`,
        })),
      footer: [tpl.footer ? fillVariables(tpl.footer, values) : '', look.name, postal].filter(
        Boolean,
      ),
      unsubscribe,
      pixel,
    });
  }

  // ─── test sends ─────────────────────────────────────────────────────────

  /** A template to up to 5 of your own addresses, with sample values, marked as a test. */
  async testSend(ctx: TenantContext, templateId: string, body: unknown) {
    const input = parse(TestSendSchema, body);
    const tpl = await this.svc.templateDoc(ctx.tenantId, templateId);
    if (tpl.channel !== input.channel)
      throw new AppError('VALIDATION_FAILED', 'Pick the template’s own channel');
    if (tpl.channel === 'whatsapp' && tpl.whatsapp?.status !== 'approved')
      throw new AppError('VALIDATION_FAILED', 'WhatsApp can only send templates Meta approved');
    const key = `mkt:test:${ctx.tenantId}:${ctx.userId}`;
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, 3600);
    if (n > 20) throw new AppError('RATE_LIMITED', 'Up to 20 test sends an hour');
    const t = this.db.for(ctx.tenantId);
    const addresses: string[] = [];
    if (tpl.channel === 'sampconnect') {
      if (!(await this.svc.settings(ctx.tenantId)).sampconnect)
        throw new AppError('VALIDATION_FAILED', 'Switch SampConnect on in Channels first');
      const me = await this.reach.networkId(ctx.tenantId, ctx.userId);
      if (!me)
        throw new AppError(
          'VALIDATION_FAILED',
          'Open the Connect side of SampConnect once, then the test arrives in your messages there',
        );
      addresses.push(me);
    }
    for (const raw of tpl.channel === 'sampconnect' ? [] : input.to) {
      if (tpl.channel === 'email') {
        const e = raw.toLowerCase();
        if (!isEmail(e)) throw new AppError('VALIDATION_FAILED', `${raw} is not an email address`);
        // Tests go to your team only.
        const member = await t.users.findOne(
          { email: e, status: 'active' },
          { projection: { _id: 1 } },
        );
        if (!member)
          throw new AppError('VALIDATION_FAILED', `${raw} is not someone in your workspace`);
        addresses.push(e);
      } else {
        const p = normalizePhone(raw);
        if (!p)
          throw new AppError(
            'VALIDATION_FAILED',
            `${raw} is not a phone number in +country format`,
          );
        addresses.push(p);
      }
    }
    const values: Record<string, string> = Object.fromEntries(
      MESSAGE_VARIABLES.map((v) => [v.key, v.example]),
    );
    const profile = await t.business_profiles.findOne({}, { projection: { name: 1 } });
    if (profile?.name) values.business_name = profile.name;
    const label = (to: string) => (tpl.channel === 'sampconnect' ? 'you' : maskAddress(to));
    const results: { to: string; ok: boolean; error: string | null }[] = [];
    for (const to of addresses) {
      try {
        await this.sendOne(null, { fallback: 'there', utmCampaign: '' }, tpl, values, {
          tenantId: ctx.tenantId,
          to,
        });
        results.push({ to: label(to), ok: true, error: null });
      } catch (e) {
        results.push({ to: label(to), ok: false, error: (e as Error).message });
      }
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'broadcasts.test_sent',
      target: { type: 'template', id: tpl._id },
      metadata: {
        channel: tpl.channel,
        to: results.map((r) => r.to),
        ok: results.filter((r) => r.ok).length,
      },
    });
    return { results };
  }

  // ─── stats ──────────────────────────────────────────────────────────────

  /** Recounts a broadcast (at most every 1.5 s while it sends) and finishes the run when done. */
  async stats(tenantId: string, broadcastId: string | null, now = false) {
    if (!broadcastId) return; // workflow messages are counted when the workflow is shown
    const key = `${tenantId}:${broadcastId}`;
    if (!now && this.cfg.NODE_ENV !== 'test') {
      if (this.statsDue.has(key)) return;
      this.statsDue.set(
        key,
        setTimeout(() => {
          this.statsDue.delete(key);
          void this.recount(tenantId, broadcastId).catch((e) => this.log.warn(String(e)));
        }, 1500).unref(),
      );
      return;
    }
    await this.recount(tenantId, broadcastId);
  }

  private async recount(tenantId: string, broadcastId: string) {
    const t = this.db.for(tenantId);
    const rows = await t.marketing_sends
      .aggregate<{
        _id: { s: SendStatus; c: BroadcastChannel; r: string | null; reminder: boolean };
        engaged: number;
        done: number;
        batch: number;
        n: number;
        clicked: number;
        replied: number;
        unsub: number;
      }>([
        { $match: { broadcastId } },
        {
          $group: {
            _id: {
              s: '$status',
              c: '$channel',
              r: '$skipReason',
              reminder: { $gt: ['$reminder', 0] },
            },
            batch: { $max: '$batch' },
            done: { $sum: { $cond: [{ $gt: ['$doneAt', null] }, 1, 0] } },
            engaged: {
              $sum: {
                $cond: [
                  {
                    $or: [
                      { $gt: ['$clickedAt', null] },
                      { $gt: ['$repliedAt', null] },
                      { $gt: ['$doneAt', null] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            n: { $sum: 1 },
            clicked: { $sum: { $cond: [{ $ne: ['$clickedAt', null] }, 1, 0] } },
            replied: { $sum: { $cond: [{ $ne: ['$repliedAt', null] }, 1, 0] } },
            unsub: { $sum: { $cond: [{ $ne: ['$unsubscribedAt', null] }, 1, 0] } },
          },
        },
      ])
      .toArray();
    const st: BroadcastStats = emptyBroadcastStats();
    for (const r of rows) {
      const { s, c } = r._id;
      if (r._id.reminder) {
        // Reminders are about the same people: they have their own numbers.
        const m = st.reminders;
        if (s === 'queued' || s === 'sending' || s === 'paused') m.waiting += r.n;
        else if (s === 'sent' || s === 'delivered' || s === 'read') m.sent += r.n;
        else if (s === 'skipped') m.notNeeded += r.n;
        else if (s === 'failed') m.failed += r.n;
        st.unsubscribed += r.unsub;
        continue;
      }
      st.engaged += r.engaged;
      st.done += r.done;
      if (s === 'asked') st.asked += r.n;
      st.batches.total = Math.max(st.batches.total, r.batch ?? 0);
      if (s !== 'queued' && s !== 'paused' && s !== 'skipped')
        st.batches.started = Math.max(st.batches.started, r.batch ?? 0);
      st.recipients += r.n;
      st.clicked += r.clicked;
      st.replied += r.replied;
      st.unsubscribed += r.unsub;
      const ch = (st.byChannel[c] ??= { sent: 0, failed: 0, skipped: 0 });
      if (s === 'queued' || s === 'sending' || s === 'paused') st.queued += r.n;
      if (s === 'sent' || s === 'delivered' || s === 'read') {
        st.sent += r.n;
        ch.sent += r.n;
      }
      if (s === 'delivered' || s === 'read') st.delivered += r.n;
      if (s === 'read') st.read += r.n;
      if (s === 'failed') {
        st.failed += r.n;
        ch.failed += r.n;
      }
      if (s === 'skipped') {
        st.skipped += r.n;
        ch.skipped += r.n;
        const why = (r._id.r ?? 'no_address') as keyof BroadcastStats['skippedBy'];
        st.skippedBy[why] = (st.skippedBy[why] ?? 0) + r.n;
      }
    }
    const picks = await t.marketing_sends
      .aggregate<{ _id: string; n: number }>([
        { $match: { broadcastId, answer: { $type: 'string' }, reminder: { $not: { $gt: 0 } } } },
        { $group: { _id: '$answer', n: { $sum: 1 } } },
        { $sort: { n: -1 } },
        { $limit: 30 },
      ])
      .toArray();
    // A field name can't hold a dot or start with a dollar in every place this is copied to.
    st.answers = Object.fromEntries(picks.map((p) => [p._id.replace(/[.$]/g, ' '), p.n]));
    const b = await t.broadcasts.findOne({ _id: broadcastId });
    if (!b) return;
    const set: Partial<BroadcastDoc> = { stats: st, updatedAt: new Date() };
    if (b.status === 'sending' && b.materialized) {
      const left = await t.marketing_sends.countDocuments({
        broadcastId,
        run: b.run,
        status: { $in: ['queued', 'sending', 'paused'] },
      });
      if (!left) {
        const s = b.schedule;
        if (s.kind === 'repeat' && b.run < (s.times ?? 1) && b.nextRunAt) {
          const next = new Date(b.nextRunAt);
          if (s.every === 'day') next.setUTCDate(next.getUTCDate() + 1);
          else if (s.every === 'week') next.setUTCDate(next.getUTCDate() + 7);
          else next.setUTCMonth(next.getUTCMonth() + 1);
          Object.assign(set, { status: 'scheduled', nextRunAt: next, materialized: false });
        } else
          Object.assign(set, { status: 'completed', nextRunAt: null, completedAt: new Date() });
      }
    }
    await t.broadcasts.updateOne({ _id: broadcastId }, { $set: set });
    await this.svc.changed(tenantId, { area: 'broadcasts', id: broadcastId });
  }

  // ─── public: tracked links, unsubscribe, opens ──────────────────────────

  private async sendFor(l: Link | null) {
    if (!l) return null;
    return this.db.for(l.tenantId).marketing_sends.findOne({ _id: l.sendId });
  }

  async click(token: string): Promise<string | null> {
    const l = this.readToken(token, 'c');
    const row = await this.sendFor(l);
    const url = row?.links[l!.i];
    if (!row || !url) return null;
    await this.db
      .for(row.tenantId)
      .marketing_sends.updateOne({ _id: row._id }, { $inc: { clicks: 1 } });
    if (!row.clickedAt) {
      await this.reacted(row, { clickedAt: new Date() });
      this.tell(row, 'link_clicked');
    }
    return url;
  }

  /** Workflows hear about it (docs/automation.md). */
  private tell(
    row: Pick<MarketingSendDoc, 'tenantId' | 'contactId' | 'broadcastId' | 'channel'>,
    type: 'message_sent' | 'link_clicked' | 'answered' | 'finished' | 'replied' | 'unsubscribed',
    answer?: string,
  ) {
    this.bus.emit({
      tenantId: row.tenantId,
      type,
      contactId: row.contactId,
      broadcastId: row.broadcastId,
      channel: row.channel,
      ...(answer ? { answer } : {}),
    });
  }

  /**
   * Somebody did something with a message. A reminder is about the first message, so that one
   * gets it too, and reminders that have no reason any more are dropped at once.
   */
  private async reacted(
    row: MarketingSendDoc,
    did: Partial<
      Pick<MarketingSendDoc, 'clickedAt' | 'repliedAt' | 'doneAt' | 'answer' | 'contactName'>
    >,
  ) {
    const t = this.db.for(row.tenantId);
    const now = new Date();
    const first = await this.firstOf(row);
    for (const x of new Map([row, first].map((r) => [r._id, r])).values()) {
      const set: Partial<MarketingSendDoc> = { updatedAt: now };
      if (did.clickedAt) set.clickedAt = x.clickedAt ?? did.clickedAt;
      if (did.repliedAt) set.repliedAt = x.repliedAt ?? did.repliedAt;
      if (did.doneAt) set.doneAt = x.doneAt ?? did.doneAt;
      if (did.answer) set.answer = did.answer;
      if (did.contactName) set.contactName = did.contactName;
      // Who presses or answers has read it, also with read receipts off.
      if (x.channel === 'sampconnect' && ['sent', 'delivered'].includes(x.status))
        Object.assign(set, {
          status: 'read',
          deliveredAt: x.deliveredAt ?? now,
          readAt: x.readAt ?? now,
        });
      await t.marketing_sends.updateOne({ _id: x._id }, { $set: set });
      Object.assign(x, set);
    }
    if (row.broadcastId) {
      const b = await t.broadcasts.findOne(
        { _id: row.broadcastId },
        { projection: { reminders: 1 } },
      );
      const over = (b?.reminders ?? []).flatMap((r, i) =>
        stillNeeded(r.who, first) ? [] : [i + 1],
      );
      if (over.length)
        await t.marketing_sends.updateMany(
          {
            broadcastId: row.broadcastId,
            run: row.run,
            contactId: row.contactId,
            reminder: { $in: over },
            status: { $in: ['queued', 'paused'] },
          },
          { $set: { status: 'skipped', skipReason: 'answered', updatedAt: now } },
        );
    }
    await this.stats(row.tenantId, row.broadcastId);
  }

  /** The end page of a survey: false = not one of our links. */
  async finished(token: string): Promise<boolean> {
    const row = await this.sendFor(this.readToken(token, 'd'));
    if (!row) return false;
    if (!row.doneAt) {
      await this.reacted(row, { doneAt: new Date() });
      this.tell(row, 'finished');
    }
    return true;
  }

  /** What people did in the chat with the business account (docs/broadcasts.md → SampConnect). */
  private async onReach(e: ReachEvent) {
    const t = this.db.for(e.businessId);
    const mine = { channel: 'sampconnect' as const, to: e.userId };
    const now = new Date();
    if (e.type === 'seen') {
      // The receipt can be faster than our own note that it was sent.
      if (await t.marketing_sends.countDocuments({ ...mine, status: 'sending' }))
        await new Promise((r) => setTimeout(r, 500));
      const f = {
        ...mine,
        seq: { $lte: e.upTo },
        status: { $in: (e.read ? ['sent', 'delivered'] : ['sent']) as SendStatus[] },
      };
      const rows = await t.marketing_sends.find(f, { projection: { broadcastId: 1 } }).toArray();
      if (!rows.length) return;
      await t.marketing_sends.updateMany({ ...f, _id: { $in: rows.map((r) => r._id) } }, [
        {
          $set: {
            status: e.read ? 'read' : 'delivered',
            deliveredAt: { $ifNull: ['$deliveredAt', now] },
            ...(e.read ? { readAt: now } : {}),
            updatedAt: now,
          },
        },
      ] as never);
      for (const id of new Set(rows.map((r) => r.broadcastId))) await this.stats(e.businessId, id);
      return;
    }
    if (e.type === 'answered' || e.type === 'done') {
      const row = await t.marketing_sends.findOne({ ...mine, providerMessageId: e.messageId });
      if (!row) return;
      const again = !!row.doneAt; // `reacted` fills it in
      await this.reacted(
        row,
        e.type === 'done'
          ? { doneAt: now }
          : { repliedAt: now, answer: e.label, contactName: e.name },
      );
      if (e.type === 'answered') this.tell(row, 'answered', e.label);
      else if (!again) this.tell(row, 'finished');
      return;
    }
    if (e.type === 'replied') {
      const last = await t.marketing_sends
        .find(
          { ...mine, sentAt: { $gte: new Date(now.getTime() - 30 * 86_400_000) } },
          { sort: { sentAt: -1 }, limit: 1 },
        )
        .next();
      if (last) {
        await this.reacted(last, { repliedAt: now, contactName: e.name });
        this.tell(last, 'replied');
      }
      return;
    }
    if (e.type === 'allowed') {
      // They said yes: what waited for the answer goes out now, unless it is long over.
      const waiting = { ...mine, status: 'asked' as const };
      const fresh = new Date(now.getTime() - ASK_VALID_MS);
      await t.marketing_sends.updateMany(
        { ...waiting, dueAt: { $gte: fresh } },
        { $set: { status: 'queued', ask: false, dueAt: now, updatedAt: now } },
      );
      await this.dropAll(e.businessId, waiting, 'no_consent');
      return;
    }
    if (e.type === 'declined') {
      await this.dropAll(e.businessId, { ...mine, status: 'asked' }, 'suppressed');
      return;
    }
    const last = await t.marketing_sends
      .find({ ...mine, sentAt: { $ne: null } }, { sort: { sentAt: -1 }, limit: 1 })
      .next();
    if (last && !last.unsubscribedAt)
      await t.marketing_sends.updateOne(
        { _id: last._id },
        { $set: { unsubscribedAt: now, updatedAt: now } },
      );
    await this.dropAll(
      e.businessId,
      { ...mine, status: { $in: ['queued', 'paused', 'asked'] } },
      'suppressed',
    );
    if (last) {
      await this.stats(e.businessId, last.broadcastId);
      if (!last.unsubscribedAt) this.tell(last, 'unsubscribed');
    }
  }

  private async dropAll(
    tenantId: string,
    f: { channel: 'sampconnect'; to: string; status: SendStatus | { $in: SendStatus[] } },
    skipReason: SkipReason,
  ) {
    const t = this.db.for(tenantId);
    const rows = await t.marketing_sends.find(f, { projection: { broadcastId: 1 } }).toArray();
    if (!rows.length) return;
    await t.marketing_sends.updateMany(
      { ...f, _id: { $in: rows.map((r) => r._id) } },
      { $set: { status: 'skipped', skipReason, ask: false, updatedAt: new Date() } },
    );
    for (const id of new Set(rows.map((r) => r.broadcastId))) await this.stats(tenantId, id);
  }

  async open(token: string) {
    const row = await this.sendFor(this.readToken(token, 'o'));
    if (!row || row.readAt) return;
    await this.db
      .for(row.tenantId)
      .marketing_sends.updateOne(
        { _id: row._id, status: { $in: ['sent', 'delivered'] } },
        { $set: { status: 'read', readAt: new Date(), updatedAt: new Date() } },
      );
    await this.stats(row.tenantId, row.broadcastId);
  }

  /** What the unsubscribe page shows. */
  async unsubscribeInfo(token: string) {
    const row = await this.sendFor(this.readToken(token, 'u'));
    if (!row) return null;
    const t = this.db.for(row.tenantId);
    const [profile, tenant] = await Promise.all([
      t.business_profiles.findOne({}, { projection: { name: 1 } }),
      this.db.tenants.findOne({ _id: row.tenantId }, { projection: { name: 1 } }),
    ]);
    return {
      business: profile?.name || tenant?.name || 'this business',
      channel: CHANNEL_GUIDES[row.channel].label,
      address: maskAddress(row.to),
      done: !!row.unsubscribedAt,
    };
  }

  async unsubscribe(token: string) {
    const row = await this.sendFor(this.readToken(token, 'u'));
    if (!row) return false;
    // SampConnect has its own Stop in the chat and no such links.
    if (row.channel === 'sampconnect') return false;
    await this.svc.suppress(row.tenantId, row.channel, row.to, 'unsubscribed', null);
    const now = new Date();
    await this.db
      .for(row.tenantId)
      .marketing_sends.updateOne(
        { _id: row._id },
        { $set: { unsubscribedAt: row.unsubscribedAt ?? now, updatedAt: now } },
      );
    await this.stats(row.tenantId, row.broadcastId);
    await this.svc.changed(row.tenantId, { area: 'marketing' });
    return true;
  }

  // ─── WhatsApp webhook ───────────────────────────────────────────────────

  private async waFor(key: string) {
    const s = await this.db.marketingDue.settings.findOne({ webhookKey: key });
    if (!s) return null;
    const r = await this.settings.get(s.tenantId, WHATSAPP_PROVIDER);
    if (!r?.enabled || r.source !== 'tenant') return null;
    return { tenantId: s.tenantId, values: r.values };
  }

  /** Meta's GET check when the webhook is saved. */
  async verifyWebhook(key: string, q: Record<string, string>): Promise<string | null> {
    const wa = await this.waFor(key);
    const want = String(wa?.values.verifyToken ?? '');
    const got = q['hub.verify_token'] ?? '';
    if (!wa || q['hub.mode'] !== 'subscribe' || !want || want.length !== got.length) return null;
    return timingSafeEqual(Buffer.from(want), Buffer.from(got)) ? (q['hub.challenge'] ?? '') : null;
  }

  /** Delivery receipts, replies (STOP opts out) and template reviews. false = not from Meta. */
  async webhook(
    key: string,
    raw: Buffer | undefined,
    signature: string | undefined,
  ): Promise<boolean> {
    const wa = await this.waFor(key);
    if (!wa || !raw || !signature?.startsWith('sha256=')) return false;
    const want = Buffer.from(
      `sha256=${createHmac('sha256', String(wa.values.appSecret ?? ''))
        .update(raw)
        .digest('hex')}`,
    );
    const got = Buffer.from(signature);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
    const body = JSON.parse(raw.toString('utf8')) as WaWebhook;
    const t = this.db.for(wa.tenantId);
    const touched = new Set<string | null>();
    for (const entry of body.entry ?? [])
      for (const change of entry.changes ?? []) {
        const v = change.value ?? {};
        if (change.field === 'message_template_status_update' && v.message_template_name) {
          const status = WA_TEMPLATE_STATUS[String(v.event ?? '').toUpperCase()];
          if (status)
            await t.marketing_templates.updateOne(
              { 'whatsapp.metaName': v.message_template_name },
              {
                $set: {
                  'whatsapp.status': status,
                  'whatsapp.reason': v.reason && v.reason !== 'NONE' ? v.reason : null,
                  'whatsapp.checkedAt': new Date(),
                },
              },
            );
          await this.svc.changed(wa.tenantId, { area: 'templates' });
          continue;
        }
        if (change.field !== 'messages') continue;
        for (const st of v.statuses ?? []) {
          const row = await t.marketing_sends.findOne({ providerMessageId: st.id });
          if (!row) continue;
          const at = st.timestamp ? new Date(Number(st.timestamp) * 1000) : new Date();
          if (st.status === 'failed') {
            const err = st.errors?.[0];
            await t.marketing_sends.updateOne(
              { _id: row._id },
              {
                $set: {
                  status: 'failed',
                  error:
                    `Meta: ${err?.error_data?.details ?? err?.title ?? err?.message ?? 'not delivered'}`.slice(
                      0,
                      300,
                    ),
                  updatedAt: new Date(),
                },
              },
            );
            if (err?.code && WA_OPTED_OUT_CODES.has(err.code))
              await this.svc.suppress(
                wa.tenantId,
                'whatsapp',
                row.to,
                'unsubscribed',
                null,
                'Told by WhatsApp',
              );
          } else if ((STATUS_RANK[st.status] ?? -1) > (STATUS_RANK[row.status] ?? 99)) {
            await t.marketing_sends.updateOne(
              { _id: row._id },
              {
                $set: {
                  status: st.status as SendStatus,
                  ...(st.status === 'delivered' || st.status === 'read'
                    ? { deliveredAt: row.deliveredAt ?? at }
                    : {}),
                  ...(st.status === 'read' ? { readAt: at } : {}),
                  updatedAt: new Date(),
                },
              },
            );
          }
          touched.add(row.broadcastId);
        }
        for (const m of v.messages ?? []) {
          const from = normalizePhone(`+${m.from}`);
          if (!from) continue;
          const text =
            m.text?.body ??
            m.button?.text ??
            m.interactive?.button_reply?.title ??
            `[${m.type ?? 'message'}]`;
          const stop = STOP_RE.test(text);
          const last = await t.marketing_sends
            .find(
              {
                channel: 'whatsapp',
                to: from,
                sentAt: { $gte: new Date(Date.now() - 30 * 86_400_000) },
              },
              { sort: { sentAt: -1 }, limit: 1 },
            )
            .next();
          if (last) {
            await t.marketing_sends.updateOne(
              { _id: last._id },
              {
                $set: {
                  repliedAt: last.repliedAt ?? new Date(),
                  ...(stop ? { unsubscribedAt: new Date() } : {}),
                  updatedAt: new Date(),
                },
              },
            );
            touched.add(last.broadcastId);
          }
          if (stop) await this.svc.suppress(wa.tenantId, 'whatsapp', from, 'stop_reply', null);
          const b = last?.broadcastId
            ? await t.broadcasts.findOne({ _id: last.broadcastId }, { projection: { name: 1 } })
            : null;
          const w = last?.workflowId
            ? await t.marketing_workflows.findOne(
                { _id: last.workflowId },
                { projection: { name: 1 } },
              )
            : null;
          const what = b ? ` to “${b.name}”` : w ? ` to workflow “${w.name}”` : '';
          const contacts = await t.crm_contacts
            .find({ phones: from }, { projection: { _id: 1 } })
            .toArray();
          if (contacts.length) {
            await t.crm_contacts.updateMany(
              { _id: { $in: contacts.map((c) => c._id) } },
              { $set: { lastActivityAt: new Date() } },
            );
            if (!stop)
              for (const c of contacts)
                this.bus.emit({
                  tenantId: wa.tenantId,
                  type: 'replied',
                  contactId: c._id,
                  channel: 'whatsapp',
                });
          }
          if (contacts.length)
            await t.crm_activities.insertMany(
              contacts.map((c) => ({
                kind: 'conversation',
                text: `WhatsApp reply${what}: ${text.slice(0, 300)}`,
                contactId: c._id,
                dealId: null,
                dueAt: null,
                done: true,
                doneAt: null,
                assigneeId: null,
                actorId: null,
                at: new Date(),
              })),
            );
        }
      }
    for (const id of touched) await this.stats(wa.tenantId, id);
    return true;
  }
}

interface WaWebhook {
  entry?: {
    changes?: {
      field?: string;
      value?: {
        statuses?: {
          id: string;
          status: string;
          timestamp?: string;
          errors?: {
            code?: number;
            title?: string;
            message?: string;
            error_data?: { details?: string };
          }[];
        }[];
        messages?: {
          from: string;
          type?: string;
          text?: { body?: string };
          button?: { text?: string };
          interactive?: { button_reply?: { title?: string } };
        }[];
        message_template_name?: string;
        event?: string;
        reason?: string;
      };
    }[];
  }[];
}
