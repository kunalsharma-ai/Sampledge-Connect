import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AnswerFeedbackSchema,
  FEEDBACK_FILTERS,
  FeedbackDoneSchema,
  FeedbackSettingsSchema,
  isLowScore,
  isTopScore,
  type FeedbackAbout,
  type FeedbackFilter,
  type FeedbackList,
  type PublicFeedback,
} from '@sampledge/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { AppError, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type {
  BusinessFeedbackDoc,
  LoyaltyProgramDoc,
  ServiceBookingDoc,
  ShopOrderDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { RateLimitService } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { CustomersService } from '../customers.service.js';
import { AutomationBus } from '../marketing/automation.bus.js';
import { BusinessReachService } from '../reach/business-reach.service.js';
import { dupKey } from './loyalty-points.service.js';

const DAY = 86_400_000;

/** Asking customers how it was, and their answers (docs/loyalty.md → Feedback). */
@Injectable()
export class FeedbackService {
  private readonly log = new Logger('Feedback');
  private readonly secret: Buffer;

  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly customers: CustomersService,
    private readonly reach: BusinessReachService,
    private readonly bus: AutomationBus,
    private readonly notifications: NotificationsService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('feedback-links').digest()
      : randomBytes(32);
  }

  private get web() {
    return (this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '');
  }
  private token(id: string) {
    return `${id}.${createHmac('sha256', this.secret).update(id).digest('base64url').slice(0, 32)}`;
  }
  private async changed(tenantId: string) {
    const people = await this.access.holders(tenantId, 'loyalty');
    this.realtime.toUsers(tenantId, people, 'business:changed', { area: 'loyalty' });
  }

  asks(p: LoyaltyProgramDoc) {
    const f = p.feedback;
    return f.afterOrder || f.afterBooking || f.afterChat || f.afterTicket;
  }

  async saveSettings(ctx: TenantContext, p: LoyaltyProgramDoc, body: unknown) {
    const feedback = parse(FeedbackSettingsSchema, body);
    const now = new Date();
    const was = this.asks(p) || p.settings.on;
    await this.db.for(ctx.tenantId).loyalty_programs.updateOne(
      { _id: p._id },
      {
        $set: {
          feedback,
          updatedBy: ctx.userId,
          updatedAt: now,
          ...(was ? {} : { seenAt: now }),
          ...(this.asks(p) ? {} : { askSince: now }),
        },
      },
    );
  }

  // ─── asking ─────────────────────────────────────────────────────────────

  async afterOrder(p: LoyaltyProgramDoc, o: ShopOrderDoc) {
    if (!p.feedback.afterOrder || o.status !== 'completed') return;
    await this.plan(p, {
      about: 'order',
      refId: o._id,
      what: `Order ${o.number}`,
      contactId: o.contactId,
      personId: o.personId,
      customer: o.customer,
      staffId: null,
      over: o.completedAt ?? o.updatedAt,
    });
  }
  async afterBooking(p: LoyaltyProgramDoc, b: ServiceBookingDoc) {
    if (!p.feedback.afterBooking || b.status !== 'completed') return;
    await this.plan(p, {
      about: 'booking',
      refId: b._id,
      what: b.serviceName,
      contactId: b.contactId,
      personId: b.personId,
      customer: b.customer,
      staffId: b.staffId,
      over: b.endsAt,
    });
  }

  /** Conversations the team solved. What the chatbot solved alone is not asked about. */
  async afterTalks(p: LoyaltyProgramDoc, since: Date, until: Date) {
    if (!p.feedback.afterChat) return;
    const t = this.db.for(p.tenantId);
    const rows = await t.external_conversations
      .find(
        {
          status: 'resolved',
          resolvedAt: { $gt: since, $lte: until },
          firstResponseAt: { $ne: null },
          assigneeId: { $ne: null },
        },
        { limit: 1000 },
      )
      .toArray();
    for (const c of rows) {
      const [contact, account, client] = await Promise.all([
        t.crm_contacts.findOne({ inboxClientId: c.clientId }),
        t.external_accounts.findOne({ provider: 'sampconnect', clientId: c.clientId }),
        t.client_profiles.findOne({ _id: c.clientId }),
      ]);
      await this.plan(p, {
        about: 'chat',
        // The same chat can be solved again next month.
        refId: `${c._id}:${c.resolvedAt!.toISOString().slice(0, 10)}`,
        what: 'Your conversation with us',
        contactId: contact?._id ?? null,
        personId: account?.externalUserId ?? null,
        customer: {
          name: contact?.name ?? client?.name ?? 'Customer',
          email: contact?.emails[0] ?? client?.email ?? '',
        },
        staffId: c.assigneeId,
        over: c.resolvedAt!,
      });
    }
  }

  async plan(
    p: LoyaltyProgramDoc,
    a: {
      about: FeedbackAbout;
      refId: string;
      what: string;
      contactId: string | null;
      personId: string | null;
      customer: { name: string; email: string };
      staffId: string | null;
      over: Date;
    },
  ) {
    if (a.over < p.askSince || (!a.personId && !a.customer.email)) return;
    const now = new Date();
    try {
      await this.db.for(p.tenantId).business_feedback.insertOne({
        about: a.about,
        refId: a.refId,
        what: a.what,
        question: p.feedback.question,
        state: 'waiting',
        why: null,
        sendAt: new Date(
          Math.max(now.getTime(), a.over.getTime() + p.feedback.waitHours * 3_600_000),
        ),
        sentAt: null,
        contactId: a.contactId,
        personId: a.personId,
        customer: { name: a.customer.name, email: a.customer.email },
        staffId: a.staffId,
        score: null,
        comment: '',
        low: false,
        answeredAt: null,
        done: null,
        createdAt: now,
      });
    } catch (e) {
      if (!dupKey(e)) throw e;
    }
  }

  /** Each question is taken before it goes out: never twice, whatever happens in between. */
  async sendDue(now = new Date()) {
    for (let i = 0; i < 500; i++) {
      const due = await this.db.unscoped.business_feedback.findOne(
        { sendAt: { $lte: now } },
        { sort: { sendAt: 1 } },
      );
      if (!due) return;
      const t = this.db.for(due.tenantId);
      const took = await t.business_feedback.updateOne(
        { _id: due._id, sendAt: due.sendAt },
        { $set: { sendAt: null, sentAt: now, state: 'sent' } },
      );
      if (!took.modifiedCount) continue;
      let why: string | null;
      try {
        why = await this.ask(due, now);
      } catch (e) {
        why = (e as Error).message;
      }
      if (why)
        await t.business_feedback.updateOne(
          { _id: due._id, state: 'sent' },
          { $set: { state: 'skipped', why, sentAt: null } },
        );
    }
  }

  /** Answers why they were not asked, or null. */
  private async ask(f: BusinessFeedbackDoc, now: Date): Promise<string | null> {
    if (!(await this.access.allows(f.tenantId, 'loyalty'))) return 'switched off';
    const t = this.db.for(f.tenantId);
    const p = await t.loyalty_programs.findOne({});
    if (!p) return 'switched off';
    const same = [
      ...(f.contactId ? [{ contactId: f.contactId }] : []),
      ...(f.personId ? [{ personId: f.personId }] : []),
      ...(f.customer.email ? [{ 'customer.email': f.customer.email }] : []),
    ];
    if (
      p.feedback.restDays &&
      (await t.business_feedback.countDocuments({
        _id: { $ne: f._id },
        $or: same,
        sentAt: { $gt: new Date(now.getTime() - p.feedback.restDays * DAY) },
      } as never))
    )
      return 'asked a short time ago';
    // Somebody who wants no messages is not asked either.
    if (f.personId && (await this.reach.stoppedBy(f.tenantId, f.personId)))
      return 'wants no messages';
    const contact = f.contactId ? await t.crm_contacts.findOne({ _id: f.contactId }) : null;
    const email = f.customer.email.toLowerCase();
    if (
      contact?.consent?.email === 'opted_out' ||
      (email && (await t.marketing_suppressions.findOne({ channel: 'email', address: email })))
    )
      return 'wants no messages';
    const face = await this.customers.face(f.tenantId);
    return this.customers.tell(
      f.tenantId,
      { personId: f.personId, customer: f.customer },
      {
        key: `feedback:${f._id}`,
        title: 'How was it?',
        text: `${f.what}: tell ${face.name} how it was. It takes less than a minute.`,
        link: `${this.web}/feedback/about/${this.token(f._id)}`,
        button: 'Say how it was',
        eyebrow: 'Your opinion',
        about: 'you were a customer',
      },
    );
  }

  // ─── answering ──────────────────────────────────────────────────────────

  private async byToken(token: string, ip: string) {
    await this.limits.consume('feedback_open', ip);
    const m = /^([A-Za-z0-9-]{1,64})\.([\w-]{32})$/.exec(token);
    if (!m || !timingSafeEqual(Buffer.from(token), Buffer.from(this.token(m[1]!))))
      throw notFound('Question');
    const f = await this.db.unscoped.business_feedback.findOne({ _id: m[1]! });
    const p = f ? await this.db.for(f.tenantId).loyalty_programs.findOne({}) : null;
    if (!f || !p || !(await this.access.allows(f.tenantId, 'loyalty'))) throw notFound('Question');
    return { f, p };
  }
  private canAnswer(f: BusinessFeedbackDoc) {
    const now = Date.now();
    return f.answeredAt
      ? !f.done && now - f.answeredAt.getTime() < DAY
      : now - f.createdAt.getTime() < 90 * DAY;
  }
  private async toPublic(
    p: LoyaltyProgramDoc,
    f: BusinessFeedbackDoc | null,
  ): Promise<PublicFeedback> {
    return {
      business: await this.customers.face(p.tenantId),
      color: p.settings.color,
      question: f?.question ?? p.feedback.question,
      what: f?.what ?? '',
      intro: p.feedback.intro,
      thanks: p.feedback.thanks,
      score: f?.score ?? null,
      comment: f?.comment ?? '',
      canAnswer: f ? this.canAnswer(f) : true,
      asksName: !f,
    };
  }
  async see(token: string, ip: string): Promise<PublicFeedback> {
    const { f, p } = await this.byToken(token, ip);
    return this.toPublic(p, f);
  }

  async answer(token: string, body: unknown, ip: string): Promise<PublicFeedback> {
    const { f, p } = await this.byToken(token, ip);
    const input = parse(AnswerFeedbackSchema, body);
    this.fits(f.question, input.score);
    if (!this.canAnswer(f)) throw new AppError('CONFLICT', 'This can’t be answered any more.');
    const next = (await this.db.for(f.tenantId).business_feedback.findOneAndUpdate(
      { _id: f._id },
      {
        $set: {
          state: 'answered',
          sendAt: null,
          score: input.score,
          comment: input.comment,
          low: isLowScore(f.question, input.score),
          answeredAt: f.answeredAt ?? new Date(),
        },
      },
      { returnDocument: 'after' },
    ))!;
    await this.told(p, next, f.score === null);
    return this.toPublic(p, next);
  }
  private fits(q: BusinessFeedbackDoc['question'], score: number) {
    if (q === 'csat' && (score < 1 || score > 5))
      throw new AppError('VALIDATION_FAILED', 'Choose 1 to 5');
  }

  private async bySlug(slug: string) {
    const p = /^[a-z0-9-]{3,40}$/.test(slug)
      ? await this.db.unscoped.loyalty_programs.findOne({ slug })
      : null;
    if (!p?.feedback.page || !(await this.access.allows(p.tenantId, 'loyalty')))
      throw notFound('Feedback page');
    return p;
  }
  async openPage(slug: string, ip: string): Promise<PublicFeedback> {
    await this.limits.consume('feedback_open', ip);
    return this.toPublic(await this.bySlug(slug), null);
  }
  /** Anybody: the name and email they type are shown as typed, and match no contact. */
  async answerPage(slug: string, body: unknown, ip: string): Promise<PublicFeedback> {
    await this.limits.consume('feedback_give', ip);
    const p = await this.bySlug(slug);
    const input = parse(AnswerFeedbackSchema, body);
    this.fits(p.feedback.question, input.score);
    const now = new Date();
    const f = await this.db.for(p.tenantId).business_feedback.insertOne({
      about: 'page',
      refId: '',
      what: 'Feedback page',
      question: p.feedback.question,
      state: 'answered',
      why: null,
      sendAt: null,
      sentAt: null,
      contactId: null,
      personId: null,
      customer: { name: input.name, email: input.email },
      staffId: null,
      score: input.score,
      comment: input.comment,
      low: isLowScore(p.feedback.question, input.score),
      answeredAt: now,
      done: null,
      createdAt: now,
    });
    await this.told(p, f, true);
    return { ...(await this.toPublic(p, f)), canAnswer: false, asksName: true };
  }

  private async told(p: LoyaltyProgramDoc, f: BusinessFeedbackDoc, first: boolean) {
    await this.changed(p.tenantId);
    if (!first) return;
    const score = `${f.score} of ${f.question === 'csat' ? 5 : 10}`;
    const text = `Feedback for ${f.what}: ${score}${f.comment ? `, “${f.comment.slice(0, 200)}”` : ''}`;
    await this.customers.note(p.tenantId, f.contactId, text);
    if (f.contactId)
      this.bus.emit({
        tenantId: p.tenantId,
        type: 'feedback_given',
        contactId: f.contactId,
        score,
        mood: f.low ? 'low' : isTopScore(f.question, f.score!) ? 'top' : 'middle',
      });
    if (f.low && p.feedback.alert)
      await this.notifications.notifyBusiness(p.tenantId, {
        userIds: await this.access.holders(p.tenantId, 'loyalty'),
        actorId: f.personId ?? 'customer',
        client: { name: f.customer.name || 'A customer', does: `was not happy: ${score}` },
        target: `feedback:${f._id}`,
        title: `Low score from ${f.customer.name || 'a customer'}`,
        preview: `${f.what}: ${score}${f.comment ? `. ${f.comment}` : ''}`,
      });
  }

  // ─── for the team ───────────────────────────────────────────────────────

  async scores(tenantId: string, days = 90) {
    const t = this.db.for(tenantId);
    const [rows, lowOpen] = await Promise.all([
      t.business_feedback
        .aggregate<{ _id: string; n: number; top: number; low: number }>([
          { $match: { answeredAt: { $gte: new Date(Date.now() - days * DAY) } } },
          {
            $group: {
              _id: '$question',
              n: { $sum: 1 },
              top: {
                $sum: {
                  $cond: [
                    {
                      $gte: ['$score', { $cond: [{ $eq: ['$question', 'csat'] }, 4, 9] }],
                    },
                    1,
                    0,
                  ],
                },
              },
              low: { $sum: { $cond: ['$low', 1, 0] } },
            },
          },
        ])
        .toArray(),
      t.business_feedback.countDocuments(this.filter('open')),
    ]);
    const c = rows.find((r) => r._id === 'csat');
    const n = rows.find((r) => r._id === 'nps');
    return {
      scores: {
        csat: c ? Math.round((c.top / c.n) * 100) : null,
        csatCount: c?.n ?? 0,
        nps: n ? Math.round(((n.top - n.low) / n.n) * 100) : null,
        npsCount: n?.n ?? 0,
      },
      lowOpen,
    };
  }

  private filter(f: FeedbackFilter): Record<string, unknown> {
    const answered = { answeredAt: { $gt: new Date(0) } };
    if (f === 'open') return { ...answered, low: true, done: null };
    if (f === 'low') return { ...answered, low: true };
    if (f === 'top')
      return {
        ...answered,
        $or: [
          { question: 'csat', score: { $gte: 4 } },
          { question: 'nps', score: { $gte: 9 } },
        ],
      };
    return answered;
  }

  async list(ctx: TenantContext, q: Record<string, string>): Promise<FeedbackList> {
    const t = this.db.for(ctx.tenantId);
    const f = FEEDBACK_FILTERS.find((x) => x === q.filter) ?? 'all';
    const [rows, ...counts] = await Promise.all([
      t.business_feedback
        .find(this.filter(f) as never, { sort: { answeredAt: -1 }, limit: 200 })
        .toArray(),
      ...FEEDBACK_FILTERS.map((x) => t.business_feedback.countDocuments(this.filter(x) as never)),
    ]);
    const users = await t.users
      .find(
        {
          _id: {
            $in: rows
              .flatMap((r) => [r.staffId, r.done?.by ?? null])
              .filter((x): x is string => !!x),
          },
        },
        { projection: { displayName: 1 } },
      )
      .toArray();
    const name = new Map(users.map((u) => [u._id, u.displayName]));
    return {
      answers: rows.map((r) => ({
        id: r._id,
        about: r.about,
        what: r.what,
        question: r.question,
        score: r.score!,
        comment: r.comment,
        name: r.customer.name,
        email: r.customer.email || null,
        contactId: r.contactId,
        staffName: r.staffId ? (name.get(r.staffId) ?? null) : null,
        at: r.answeredAt!.toISOString(),
        low: r.low,
        done: r.done
          ? {
              at: r.done.at.toISOString(),
              byName: name.get(r.done.by) ?? 'Somebody',
              note: r.done.note,
            }
          : null,
      })),
      counts: Object.fromEntries(
        FEEDBACK_FILTERS.map((x, i) => [x, counts[i] as number]),
      ) as FeedbackList['counts'],
    };
  }

  async done(ctx: TenantContext, id: string, body: unknown): Promise<{ done: boolean }> {
    const { done, note } = parse(FeedbackDoneSchema, body);
    const t = this.db.for(ctx.tenantId);
    const f = await t.business_feedback.findOneAndUpdate(
      { _id: id, answeredAt: { $gt: new Date(0) } },
      { $set: { done: done ? { at: new Date(), by: ctx.userId, note } : null } },
      { returnDocument: 'after' },
    );
    if (!f) throw notFound('Answer');
    if (done)
      await this.customers.note(
        ctx.tenantId,
        f.contactId,
        `Feedback looked after${note ? `: ${note}` : ''}`,
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: done ? 'feedback.looked_after' : 'feedback.opened_again',
      target: { type: 'business_feedback', id },
      metadata: {},
    });
    await this.changed(ctx.tenantId);
    return { done };
  }
}
