import { createHmac } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  HOOK_EVENTS,
  HOOK_RETRY_MINUTES,
  HOOK_STOP_DAYS,
  type HookEvent,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type { HookDeliveryDoc } from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { runJob } from '../../health/jobs.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { REDIS } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { AutomationBus, type AutomationEvent } from '../marketing/automation.bus.js';
import { postWebhook } from '../marketing/automation.webhook.js';
import {
  bookingView,
  contactView,
  dealView,
  feedbackView,
  formAnswerView,
  orderView,
  ticketView,
} from './api-views.js';
import { AppSwitches } from '../../system/app-switches.service.js';

const TICK_MS = 5000;
const EVENT_OF: Partial<Record<AutomationEvent['type'], HookEvent>> = {
  contact_added: 'contact.added',
  deal_stage_changed: 'deal.moved',
  order_placed: 'order.placed',
  order_paid: 'order.paid',
  order_status: 'order.changed',
  booking_made: 'booking.made',
  booking_status: 'booking.changed',
  form_sent: 'form.sent',
  feedback_given: 'feedback.given',
  ticket_made: 'ticket.made',
  ticket_changed: 'ticket.changed',
};

/** What the network said, for a person. Never the body the other side answered with. */
export const hookSender = { post: postWebhook };

/**
 * Events for other systems (docs/business-integrations.md → Events). Each one is written down
 * first and sent after that, so a restart loses nothing; the same event may arrive twice and
 * always carries the same id.
 */
@Injectable()
export class EventHooks implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('EventHooks');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly bus: AutomationBus,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly switches: AppSwitches,
  ) {}

  onModuleInit() {
    this.bus.also((e) => this.happened(e));
    if (this.cfg.NODE_ENV === 'test') return;
    const tick = async () => {
      const ok = await this.redis.set('lock:business:hooks', '1', 'PX', TICK_MS - 500, 'NX');
      if (ok === 'OK') await this.sendDue();
    };
    this.timer = setInterval(() => void runJob('business.hooks', tick), TICK_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Every address has its own secret; it is worked out, never stored. */
  secret(tenantId: string, hookId: string): string | null {
    if (!this.cfg.FILES_URL_SECRET) return null;
    const key = createHmac('sha256', this.cfg.FILES_URL_SECRET).update('business-hooks').digest();
    return `whsec_${createHmac('sha256', key).update(`${tenantId}:${hookId}`).digest('base64url')}`;
  }

  private async may(tenantId: string, event: HookEvent | 'test') {
    const [on, limits, tenant] = await Promise.all([
      this.access.allowed(tenantId),
      this.access.supportLimits(tenantId),
      this.db.tenants.findOne({ _id: tenantId }, { projection: { status: 1 } }),
    ]);
    return (
      limits.webhooks &&
      tenant?.status === 'active' &&
      on.includes('integrations') &&
      (event === 'test' || on.includes(HOOK_EVENTS[event].module))
    );
  }

  private async happened(e: AutomationEvent) {
    const event = EVENT_OF[e.type];
    if (!event) return;
    const t = this.db.for(e.tenantId);
    const hooks = await t.business_hooks.find({ on: true, events: event }).toArray();
    if (!hooks.length || !(await this.may(e.tenantId, event))) return;
    const data = await this.dataOf(e);
    if (!data) return;
    const now = new Date();
    for (const h of hooks)
      await t.business_hook_deliveries.insertOne({
        hookId: h._id,
        event,
        data,
        state: 'waiting',
        tries: 0,
        problem: null,
        at: now,
        nextAt: now,
      });
  }

  private async dataOf(e: AutomationEvent): Promise<Record<string, unknown> | null> {
    const t = this.db.for(e.tenantId);
    const _id = e.recordId ?? '';
    switch (e.type) {
      case 'contact_added': {
        const c = await t.crm_contacts.findOne({ _id: e.contactId });
        return c && { contact: contactView(c) };
      }
      case 'deal_stage_changed': {
        const d = await t.crm_deals.findOne({ _id });
        const stage = d ? await t.crm_stages.findOne({ _id: d.stageId }) : null;
        return d && { deal: dealView(d, stage?.name ?? null) };
      }
      case 'order_placed':
      case 'order_paid':
      case 'order_status': {
        const o = await t.shop_orders.findOne({ _id });
        return o && { order: orderView(o) };
      }
      case 'booking_made':
      case 'booking_status': {
        const b = await t.service_bookings.findOne({ _id });
        return b && { booking: bookingView(b) };
      }
      case 'form_sent': {
        const a = await t.business_form_answers.findOne({ _id });
        return a && { enquiry: formAnswerView(a, e.form ?? '') };
      }
      case 'feedback_given': {
        const f = await t.business_feedback.findOne({ _id });
        return f && { feedback: feedbackView(f) };
      }
      case 'ticket_made':
      case 'ticket_changed': {
        const k = await t.support_tickets.findOne({ _id });
        return k && { ticket: ticketView(k) };
      }
      default:
        return null;
    }
  }

  async sendDue(now = new Date()) {
    if (this.switches.integrationOff('webhooks')) return;
    // Several addresses at once, so one that is slow does not hold up the others.
    const due = await this.db.unscoped.business_hook_deliveries
      .find({ nextAt: { $gt: new Date(0), $lte: now } }, { sort: { nextAt: 1 }, limit: 100 })
      .toArray();
    const byHook = new Map<string, HookDeliveryDoc[]>();
    for (const d of due) byHook.set(d.hookId, [...(byHook.get(d.hookId) ?? []), d]);
    await Promise.all(
      [...byHook.values()].map(async (list) => {
        for (const d of list)
          try {
            await this.send(d, now);
          } catch (e) {
            this.log.warn(`event ${d._id}: ${String(e)}`);
          }
      }),
    );
  }

  async send(d: HookDeliveryDoc, now = new Date()) {
    const t = this.db.for(d.tenantId);
    // Taken first: the next look finds it again only after the try had its time.
    const took = await t.business_hook_deliveries.updateOne(
      { _id: d._id, nextAt: d.nextAt, state: 'waiting' },
      { $set: { nextAt: new Date(now.getTime() + 60_000) } },
    );
    if (!took.modifiedCount) return;
    const h = await t.business_hooks.findOne({ _id: d.hookId });
    const secret = this.secret(d.tenantId, d.hookId);
    const over = async (problem: string) => {
      await t.business_hook_deliveries.updateOne(
        { _id: d._id },
        { $set: { state: 'failed', problem, nextAt: null } },
      );
    };
    if (!h || (!h.on && d.event !== 'test')) return over('switched off');
    if (!secret) return over('this server has no key to sign with (FILES_URL_SECRET)');
    if (!(await this.may(d.tenantId, d.event))) return over('not allowed any more');
    const problem = await hookSender.post(h.url, secret, {
      id: d._id,
      event: d.event,
      at: d.at.toISOString(),
      data: d.data,
    });
    const tries = d.tries + 1;
    if (!problem) {
      await t.business_hook_deliveries.updateOne(
        { _id: d._id },
        { $set: { state: 'sent', tries, problem: null, nextAt: null } },
      );
      await t.business_hooks.updateOne(
        { _id: h._id },
        { $set: { lastOkAt: now, problem: null, failingSince: null, stopped: false } },
      );
      return this.changed(d.tenantId);
    }
    const wait = d.event === 'test' ? undefined : HOOK_RETRY_MINUTES[tries - 1];
    await t.business_hook_deliveries.updateOne(
      { _id: d._id },
      {
        $set: {
          state: wait ? 'waiting' : 'failed',
          tries,
          problem,
          nextAt: wait ? new Date(now.getTime() + wait * 60_000) : null,
        },
      },
    );
    const since = h.failingSince ?? now;
    const stop =
      h.on && d.event !== 'test' && now.getTime() - since.getTime() > HOOK_STOP_DAYS * 86_400_000;
    await t.business_hooks.updateOne(
      { _id: h._id },
      {
        $set: {
          problem,
          ...(d.event === 'test' ? {} : { failingSince: since }),
          ...(stop ? { on: false, stopped: true } : {}),
        },
      },
    );
    if (stop)
      await this.notifications.notifyBusiness(d.tenantId, {
        userIds: await this.access.holders(d.tenantId, 'integrations'),
        actorId: h.createdBy,
        client: { name: h.name, does: 'gets no events any more' },
        target: `integrations:events`,
        title: `Events to ${h.name} were switched off`,
        preview: `Nothing arrived for ${HOOK_STOP_DAYS} days: ${problem}`,
      });
    await this.changed(d.tenantId);
  }

  private async changed(tenantId: string) {
    this.realtime.toUsers(
      tenantId,
      await this.access.holders(tenantId, 'integrations'),
      'business:changed',
      { area: 'integrations' },
    );
  }
}
