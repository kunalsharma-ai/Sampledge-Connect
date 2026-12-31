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
  BOOKING_STEP_LABELS,
  BookingUpdateSchema,
  MakeBookingSchema,
  MoveBookingSchema,
  TeamBookingSchema,
  VISIT_FILTERS,
  bookingPrice,
  currencyDigits,
  networkContactId,
  nextBookingSteps,
  visitWhen,
  type BookingNumbers,
  type BookingStep,
  type MyVisit,
  type PublicVisit,
  type Visit,
  type VisitBase,
  type VisitFilter,
  type VisitList,
  type VisitRow,
} from '@sampledge/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { dateKey } from '../../calendar/availability.js';
import { CalendarBus } from '../../calendar/calendar-bus.js';
import { csv } from '../../common/csv.js';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type {
  BookableServiceDoc,
  BookingDeskDoc,
  ServiceBookingDoc,
} from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { runJob } from '../../health/jobs.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { withLock } from '../../redis/lock.js';
import { REDIS, RateLimitService } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { CustomersService } from '../customers.service.js';
import { AutomationBus } from '../marketing/automation.bus.js';
import { BusinessReachService } from '../reach/business-reach.service.js';
import { OrdersService } from '../shop/orders.service.js';
import { BookingDeskService } from './booking-desk.service.js';
import { addDays, dayStart, leftAt, startsOn } from './slots.js';

const PAGE = 50;
const SWEEP_MS = 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Bookings one customer can have ahead of them, so nobody fills a whole week. */
const AHEAD = 8;
const ALIVE: BookingStep[] = ['pending', 'confirmed'];
const GONE = 'This time was just taken. Choose another one.';

/** The next reminder that is still ahead, or null. */
export function nextReminder(startsAt: Date, hours: number[], after: number): Date | null {
  const at = hours.map((h) => startsAt.getTime() - h * HOUR).filter((x) => x > after);
  return at.length ? new Date(Math.min(...at)) : null;
}

type Placed = {
  key: string;
  startsAt: Date;
  people: number;
  staffId: string | null;
  customer: { name: string; email: string; phone: string; address: string };
  note: string;
  timeZone: string | null;
  ref?: string;
  source: 'page' | 'team';
  personId: string | null;
  contactId: string | null;
  createdBy: string | null;
};

/**
 * Business → Bookings (docs/bookings.md): making, moving and finishing bookings, reminders, and the
 * customer's own page. Every change of a time goes through one lock per workspace, so a place is
 * never given twice.
 */
@Injectable()
export class ServiceBookingsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Bookings');
  private readonly secret: Buffer;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly desks: BookingDeskService,
    private readonly access: BusinessAccessService,
    private readonly customers: CustomersService,
    private readonly orders: OrdersService,
    private readonly reach: BusinessReachService,
    private readonly bus: AutomationBus,
    private readonly calendar: CalendarBus,
    private readonly notifications: NotificationsService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    this.secret = cfg.FILES_URL_SECRET
      ? createHmac('sha256', cfg.FILES_URL_SECRET).update('service-booking-links').digest()
      : randomBytes(32);
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    const sweep = async () => {
      const ok = await this.redis.set('lock:bookings:sweep', '1', 'PX', SWEEP_MS - 1000, 'NX');
      if (ok === 'OK') await this.remind();
    };
    this.timer = setInterval(() => void runJob('bookings.remind', sweep), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── the customer's link ────────────────────────────────────────────────

  private token(id: string) {
    return `${id}.${createHmac('sha256', this.secret).update(id).digest('base64url').slice(0, 32)}`;
  }
  private link(b: Pick<ServiceBookingDoc, '_id'>) {
    return `${this.desks.web}/bookings/visit/${this.token(b._id)}`;
  }
  private async byToken(token: string, ip: string): Promise<ServiceBookingDoc> {
    await this.limits.consume('visit_do', ip);
    const m = /^([A-Za-z0-9-]{1,64})\.[\w-]{32}$/.exec(token);
    if (!m || !timingSafeEqual(Buffer.from(token), Buffer.from(this.token(m[1]!))))
      throw notFound('Booking');
    const b = await this.db.unscoped.service_bookings.findOne({ _id: m[1]! });
    if (!b || !(await this.access.allows(b.tenantId, 'bookings'))) throw notFound('Booking');
    return b;
  }

  // ─── making ─────────────────────────────────────────────────────────────

  /** From the booking page. `ctx` when the customer is signed in to SampConnect. */
  async book(slug: string, body: unknown, ip: string, ctx?: TenantContext) {
    const input = parse(MakeBookingSchema, body);
    const d = await this.desks.bySlug(slug);
    const s = await this.desks.service(d.tenantId, input.serviceId, true);
    const c = input.customer;
    if (!c.phone && (d.settings.needPhone || s.place === 'phone'))
      throw new AppError('VALIDATION_FAILED', 'Enter your phone number.');
    if (s.place === 'customer' && c.address.length < 5)
      throw new AppError('VALIDATION_FAILED', 'Enter the address to come to.');
    const personId = ctx ? await this.reach.personOf(ctx) : null;
    const b = await this.locked(d.tenantId, async () => {
      const have = await this.byKey(d.tenantId, input.key);
      if (have) return have;
      await this.limits.consume('visit_book', ip);
      const who = [
        ...(personId ? [{ personId }] : []),
        ...(c.email ? [{ 'customer.email': c.email }] : []),
        ...(c.phone ? [{ 'customer.phone': c.phone }] : []),
      ];
      const ahead = await this.db.for(d.tenantId).service_bookings.countDocuments({
        status: { $in: ALIVE },
        startsAt: { $gt: new Date() },
        $or: who,
      } as never);
      if (ahead >= AHEAD)
        throw new AppError('CONFLICT', 'You have many bookings already. Please write to us for more.'); // prettier-ignore
      return this.create(d, s, {
        ...input,
        startsAt: new Date(input.startsAt),
        staffId: s.chooseStaff ? input.staffId : null,
        customer: { ...c, address: s.place === 'customer' ? c.address : '' },
        timeZone: input.timeZone ?? null,
        source: 'page',
        personId,
        contactId: null,
        createdBy: null,
      });
    });
    return { token: this.token(b._id), link: this.link(b) };
  }

  async bookForTeam(ctx: TenantContext, body: unknown): Promise<Visit> {
    const input = parse(TeamBookingSchema, body);
    const d = await this.desks.ensure(ctx.tenantId);
    const s = await this.desks.service(ctx.tenantId, input.serviceId, false);
    if (
      input.contactId &&
      (!(await this.access.me(ctx)).modules.includes('crm') ||
        !(await this.db.for(ctx.tenantId).crm_contacts.countDocuments({ _id: input.contactId })))
    )
      throw notFound('Contact');
    const b = await this.locked(
      ctx.tenantId,
      async () =>
        (await this.byKey(ctx.tenantId, input.key)) ??
        (await this.create(d, s, {
          ...input,
          startsAt: new Date(input.startsAt),
          timeZone: null,
          source: 'team',
          personId: null,
          createdBy: ctx.userId,
        })),
    );
    return this.toVisit(b);
  }

  private byKey(tenantId: string, key: string) {
    return this.db.for(tenantId).service_bookings.findOne({ key });
  }
  private locked<T>(tenantId: string, fn: () => Promise<T>) {
    return withLock(this.redis, `lock:bookings:${tenantId}`, fn, { ttlMs: 30_000, waitMs: 15_000 });
  }

  /** Is the start allowed, and who does it? Called inside the lock. */
  private async fit(
    d: BookingDeskDoc,
    s: BookableServiceDoc,
    o: { at: Date; people: number; staffId: string | null; team: boolean; ignoreId?: string; prefer?: string | null }, // prettier-ignore
  ): Promise<string | null> {
    const at = o.at.getTime();
    const w = this.desks.window(d, o.team);
    const tz = d.settings.timeZone;
    if (o.people > s.seats)
      throw new AppError('VALIDATION_FAILED', `At most ${s.seats} at one time.`);
    if (at < w.earliest || at > w.latest || at % 60_000)
      throw new AppError('CONFLICT', o.team ? 'Choose a time from now on.' : GONE);
    // Customers only get the times that are offered; the team may agree on any other.
    if (
      !o.team &&
      !startsOn(dateKey(at, tz), {
        timeZone: tz,
        hours: s.hours ?? d.settings.hours,
        daysOff: d.settings.daysOff,
        minutes: s.minutes,
        stepMinutes: s.stepMinutes,
      }).includes(at)
    )
      throw new AppError('CONFLICT', GONE);
    const staff = await this.desks.whoDoes(s, o.staffId);
    const around = await this.desks.around(s, staff, at, at + s.minutes * 60_000, o.ignoreId);
    const can = leftAt(around, at)
      .filter((x) => x.left >= o.people)
      .map((x) => x.staffId);
    if (!can.length)
      throw new AppError(
        'CONFLICT',
        o.team
          ? 'This time is taken: another booking or something in the calendar is there.'
          : GONE,
      );
    if (o.prefer && can.includes(o.prefer)) return o.prefer;
    if (can.length === 1) return can[0]!;
    // Whoever has the least to do that day.
    const day = dayStart(dateKey(at, tz), tz);
    const load = await this.db
      .for(d.tenantId)
      .service_bookings.aggregate<{ _id: string; n: number }>([
        {
          $match: {
            staffId: { $in: can },
            status: { $ne: 'cancelled' },
            startsAt: { $gte: new Date(day), $lt: new Date(day + DAY) },
          },
        },
        { $group: { _id: '$staffId', n: { $sum: 1 } } },
      ])
      .toArray();
    const n = new Map(load.map((x) => [x._id, x.n]));
    return can.reduce((a, b) => ((n.get(b!) ?? 0) < (n.get(a!) ?? 0) ? b : a))!;
  }

  private async create(
    d: BookingDeskDoc,
    s: BookableServiceDoc,
    p: Placed,
  ): Promise<ServiceBookingDoc> {
    const { tenantId } = d;
    const t = this.db.for(tenantId);
    const team = p.source === 'team';
    const staffId = await this.fit(d, s, {
      at: p.startsAt,
      people: p.people,
      staffId: p.staffId,
      team,
    });
    const contact = p.contactId
      ? { id: p.contactId, guess: false }
      : await this.customers.contactFor(tenantId, p.personId, p.customer, p.createdBy, 'bookings');
    const { seq } = (await t.booking_desks.findOneAndUpdate(
      { _id: d._id },
      { $inc: { seq: 1 } },
      { returnDocument: 'after' },
    ))!;
    const now = new Date();
    const endsAt = new Date(p.startsAt.getTime() + s.minutes * 60_000);
    const status: BookingStep = team || d.settings.autoConfirm ? 'confirmed' : 'pending';
    const b = await t.service_bookings.insertOne({
      number: seq,
      key: p.key,
      status,
      serviceId: s._id,
      serviceName: s.name,
      minutes: s.minutes,
      people: p.people,
      startsAt: p.startsAt,
      endsAt,
      freeAt: new Date(endsAt.getTime() + s.bufferMinutes * 60_000),
      staffId,
      staffChosen: !!p.staffId,
      price: bookingPrice(s.price, p.people),
      currency: d.settings.currency,
      place: s.place,
      placeText: s.placeText,
      customer: p.customer,
      timeZone: p.timeZone,
      note: p.note,
      teamNote: '',
      source: p.source,
      personId: p.personId,
      contactId: contact?.id ?? null,
      contactGuess: contact?.guess ?? false,
      ...(p.ref ? { ref: p.ref } : {}),
      history: [
        { at: now, text: team ? 'Written down by the team' : 'Booked', by: p.createdBy, public: true }, // prettier-ignore
      ],
      remindAt:
        status === 'confirmed'
          ? nextReminder(p.startsAt, d.settings.reminders, now.getTime())
          : null,
      orderId: null,
      createdBy: p.createdBy,
      createdAt: now,
      updatedAt: now,
    });
    this.zones.set(tenantId, d.settings.timeZone);
    await this.keepTime(b);
    void this.afterMade(b).catch((e) => this.log.warn(`booking made: ${String(e)}`));
    return b;
  }

  private async afterMade(b: ServiceBookingDoc) {
    await this.desks.changed(b.tenantId, b._id);
    if (b.personId) await this.reach.wrote(b.tenantId, b.personId);
    await this.crmNote(b, `was made for ${this.when(b)}`);
    this.emit(b, 'booking_made');
    if (b.source === 'page')
      await this.tellTeam(b, 'booked', `${b.customer.name} booked ${b.serviceName}`);
    const waits = b.status === 'pending';
    await this.tell(
      b,
      'made',
      waits ? 'We have your request' : 'Your booking is confirmed',
      `${this.what(b)}.${waits ? ' We tell you as soon as it is confirmed.' : this.whereText(b)}`,
    );
  }

  // ─── words ──────────────────────────────────────────────────────────────

  private readonly zones = new Map<string, string>();
  /** In the time zone of the business; for a call or a link in the customer's own. */
  private when(b: ServiceBookingDoc, zone?: string | null) {
    return visitWhen(b.startsAt, zone || (this.zones.get(b.tenantId) ?? 'UTC'));
  }
  private async zone(tenantId: string) {
    const z = (await this.desks.ensure(tenantId)).settings.timeZone;
    this.zones.set(tenantId, z);
    return z;
  }
  private what(b: ServiceBookingDoc) {
    const away = b.place === 'phone' || b.place === 'online';
    return `${b.serviceName}${b.people > 1 ? ` for ${b.people}` : ''}, ${this.when(b, away ? b.timeZone : null)}`;
  }
  private whereText(b: ServiceBookingDoc) {
    if (b.place === 'online') return b.placeText ? ` Join here: ${b.placeText}` : ' We send you the link before it starts.'; // prettier-ignore
    if (b.place === 'phone') return ` We call you on ${b.customer.phone || 'your number'}.`;
    if (b.place === 'customer') return ` We come to ${b.customer.address || 'your address'}.`;
    return b.placeText ? ` Where: ${b.placeText}` : '';
  }
  private nameOf(b: Pick<ServiceBookingDoc, 'number' | 'serviceName'>) {
    return `Booking ${b.number}, ${b.serviceName}`;
  }
  private crmNote(b: ServiceBookingDoc, text: string) {
    return this.customers.note(b.tenantId, b.contactId, `${this.nameOf(b)}: ${text}`);
  }
  private emit(b: ServiceBookingDoc, type: 'booking_made' | 'booking_status') {
    const contactId = b.contactId ?? (b.personId ? networkContactId(b.personId) : null);
    this.bus.emit({
      tenantId: b.tenantId,
      type,
      contactId: contactId ?? '',
      recordId: b._id,
      bookingStatus: b.status,
      booking: this.nameOf(b),
    });
  }

  /** The person who does it; somebody has to say yes, or nobody was chosen: everybody. */
  private async tellTeam(b: ServiceBookingDoc, does: string, title: string) {
    const all = await this.access.holders(b.tenantId, 'bookings');
    const userIds = b.staffId && b.status !== 'pending' ? [b.staffId] : all;
    await this.notifications.notifyBusiness(b.tenantId, {
      userIds,
      actorId: b.personId ?? 'customer',
      client: { name: b.customer.name, does },
      bookingId: b._id,
      title,
      preview: `${this.what({ ...b, place: 'business' })}${b.status === 'pending' ? '. Waiting for your yes' : ''}`,
    });
  }

  private async tell(b: ServiceBookingDoc, key: string, title: string, text: string) {
    const why = await this.customers.tell(b.tenantId, b, {
      key: `visit:${b._id}:${key}`,
      title,
      text,
      link: this.link(b),
      button: 'See the booking',
      eyebrow: 'Your booking',
      about: 'a booking was made',
    });
    if (why)
      await this.note(b, `Could not tell the customer “${title}”: ${why}. Send them the link of the booking.`); // prettier-ignore
  }
  /** A line only the team sees. */
  private async note(b: ServiceBookingDoc, text: string) {
    await this.db.for(b.tenantId).service_bookings.updateOne({ _id: b._id }, {
      $push: { history: { at: new Date(), text: text.slice(0, 400), by: null, public: false } },
      $set: { updatedAt: new Date() },
    } as never);
    await this.desks.changed(b.tenantId, b._id);
  }

  /** The time of the person who does it is busy in their own calendar too, everywhere. */
  private async keepTime(b: ServiceBookingDoc, before?: string | null) {
    const t = this.db.for(b.tenantId);
    const now = new Date();
    if (b.staffId && b.status !== 'cancelled')
      await t.calendar_blocks.updateOne(
        { serviceBookingId: b._id },
        {
          $set: {
            userId: b.staffId,
            startsAt: b.startsAt,
            endsAt: b.endsAt,
            title: `${b.serviceName}: ${b.customer.name}`,
            updatedAt: now,
          },
          $setOnInsert: {
            allDay: false,
            source: 'business',
            sampforceBlockId: null,
            createdBy: null,
            createdAt: now,
          },
        },
        { upsert: true },
      );
    else await t.calendar_blocks.deleteMany({ serviceBookingId: b._id });
    const people = [...new Set([b.staffId, before])].filter((x): x is string => !!x);
    for (const id of people)
      this.realtime.toUser(b.tenantId, id, 'calendar:changed', { area: 'blocks' });
    if (people.length) this.calendar.busyChanged(b.tenantId, people);
  }

  // ─── the team's side ────────────────────────────────────────────────────

  private filter(f: VisitFilter, now: Date) {
    switch (f) {
      case 'coming':
        return { status: { $in: ALIVE }, endsAt: { $gte: now } };
      case 'pending':
        return { status: 'pending' as const };
      case 'open':
        return { status: 'confirmed' as const, endsAt: { $lt: now } };
      case 'past':
        return { status: { $ne: 'cancelled' as const }, endsAt: { $lt: now } };
      case 'cancelled':
        return { status: 'cancelled' as const };
      case 'all':
        return {};
    }
  }

  /** `from` and `to`: everything in a stretch of days, for the calendar. */
  async list(ctx: TenantContext, q: Record<string, string | undefined>): Promise<VisitList> {
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    const timeZone = await this.zone(ctx.tenantId);
    const f = VISIT_FILTERS.find((x) => x === q.filter) ?? 'coming';
    const from = Date.parse(q.from ?? '');
    const to = Date.parse(q.to ?? '');
    const range = to > from && to - from <= 45 * DAY;
    const and: object[] = range
      ? [
          { status: { $ne: 'cancelled' } },
          { startsAt: { $lt: new Date(to) }, endsAt: { $gt: new Date(from) } },
        ]
      : [this.filter(f, now)];
    const text = (q.q ?? '').trim().slice(0, 80);
    if (text) {
      const re = { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      const n = /^#?(\d{1,9})$/.exec(text);
      and.push({
        $or: [
          ...(n ? [{ number: Number(n[1]) }] : []),
          ...['customer.name', 'customer.email', 'customer.phone', 'serviceName'].map((k) => ({
            [k]: re,
          })),
        ],
      });
    }
    if (q.contactId) and.push({ contactId: String(q.contactId) });
    if (q.staffId) and.push({ staffId: String(q.staffId) });
    const skip = Math.min(Math.max(0, Math.trunc(Number(q.after)) || 0), 100_000);
    const up = range || f === 'coming' || f === 'pending';
    const limit = range ? 1000 : PAGE;
    const [rows, ...counts] = await Promise.all([
      t.service_bookings
        .find({ $and: and } as never, {
          sort: { startsAt: up ? 1 : -1, _id: 1 },
          skip,
          limit: limit + 1,
        })
        .toArray(),
      ...VISIT_FILTERS.map((x) => t.service_bookings.countDocuments(this.filter(x, now) as never)),
    ]);
    const page = rows.slice(0, limit);
    const names = await this.names(
      ctx.tenantId,
      page.map((b) => b.staffId),
    );
    return {
      bookings: page.map((b) => rowOf(b, names)),
      next: rows.length > limit ? String(skip + limit) : null,
      counts: Object.fromEntries(VISIT_FILTERS.map((x, i) => [x, counts[i]])) as VisitList['counts'], // prettier-ignore
      timeZone,
    };
  }

  private async names(tenantId: string, ids: (string | null)[]) {
    const list = [...new Set(ids)].filter((x): x is string => !!x);
    const users = list.length
      ? await this.db
          .for(tenantId)
          .users.find({ _id: { $in: list } }, { projection: { displayName: 1 } })
          .toArray()
      : [];
    return new Map(users.map((u) => [u._id, u.displayName]));
  }

  private async doc(tenantId: string, id: string) {
    const b = await this.db.for(tenantId).service_bookings.findOne({ _id: id });
    if (!b) throw notFound('Booking');
    return b;
  }
  async get(ctx: TenantContext, id: string) {
    return this.toVisit(await this.doc(ctx.tenantId, id));
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<Visit> {
    const p = parse(BookingUpdateSchema, body);
    const b = await this.doc(ctx.tenantId, id);
    if (b.place === 'online' && p.placeText && !/^https:\/\/\S+\.\S+/.test(p.placeText))
      throw new AppError('VALIDATION_FAILED', 'Start the link with https://');
    const set = {
      ...(p.placeText !== undefined ? { placeText: p.placeText } : {}),
      ...(p.teamNote !== undefined ? { teamNote: p.teamNote } : {}),
    };
    if (Object.keys(set).length)
      await this.db
        .for(ctx.tenantId)
        .service_bookings.updateOne({ _id: id }, { $set: { ...set, updatedAt: new Date() } });
    if (p.status && p.status !== b.status)
      await this.setStep({ ...b, ...set }, p.status, p.message ?? '', ctx.userId);
    else {
      await this.desks.changed(ctx.tenantId, id);
      if (p.placeText && p.placeText !== b.placeText && b.status === 'confirmed')
        await this.tell(
          b,
          `place:${Date.now()}`,
          b.place === 'online' ? 'The link of your booking' : 'Where your booking is',
          `${this.what(b)}.${this.whereText({ ...b, placeText: p.placeText })}`,
        );
    }
    return this.get(ctx, id);
  }

  /** `by` null: the customer. Only one of two people pressing at once gets through. */
  private async setStep(
    b: ServiceBookingDoc,
    to: BookingStep,
    message: string,
    by: string | null,
    line = '',
  ) {
    if (!nextBookingSteps(b.status, b.startsAt).includes(to))
      throw new AppError(
        'CONFLICT',
        to === 'completed' || to === 'no_show'
          ? 'This is possible once it has started.'
          : `This booking is ${BOOKING_STEP_LABELS[b.status].toLowerCase()} already.`,
      );
    const d = await this.desks.ensure(b.tenantId);
    this.zones.set(b.tenantId, d.settings.timeZone);
    const now = new Date();
    const next = await this.db.for(b.tenantId).service_bookings.findOneAndUpdate(
      { _id: b._id, status: b.status },
      {
        $set: {
          status: to,
          updatedAt: now,
          remindAt:
            to === 'confirmed'
              ? nextReminder(b.startsAt, d.settings.reminders, now.getTime())
              : null,
        },
        $push: {
          history: {
            at: now,
            text: `${line || BOOKING_STEP_LABELS[to]}${message ? `: ${message}` : ''}`,
            by,
            public: to !== 'no_show',
          },
        },
      } as never,
      { returnDocument: 'after' },
    );
    if (!next) throw new AppError('CONFLICT', 'This booking was just changed. Look at it again.');
    await this.keepTime(next);
    if (by)
      await this.audit.record({
        tenantId: b.tenantId,
        actorId: by,
        action: 'bookings.status',
        target: { type: 'service_booking', id: b._id },
        metadata: { number: b.number, from: b.status, to },
      });
    await this.desks.changed(b.tenantId, b._id);
    await this.crmNote(next, BOOKING_STEP_LABELS[to].toLowerCase());
    this.emit(next, 'booking_status');
    if (to === 'completed') await this.customers.nowCustomer(b.tenantId, b.contactId);
    // Whether they came is between the team; the customer hears a yes, a no and a message.
    if (to === 'confirmed' || to === 'cancelled' || (to === 'completed' && message))
      await this.tell(
        next,
        `step:${to}:${now.getTime()}`,
        to === 'confirmed'
          ? 'Your booking is confirmed'
          : to === 'cancelled'
            ? 'Your booking was cancelled'
            : 'Thank you for coming',
        `${this.what(next)}.${message ? `\n\n${message}` : ''}${to === 'confirmed' ? this.whereText(next) : ''}`,
      );
  }

  async move(ctx: TenantContext, id: string, body: unknown): Promise<Visit> {
    const p = parse(MoveBookingSchema, body);
    const b = await this.doc(ctx.tenantId, id);
    await this.moveTo(b, new Date(p.startsAt), {
      by: ctx.userId,
      staffId: p.staffId ?? null,
      message: p.message,
    });
    return this.get(ctx, id);
  }

  private async moveTo(
    seen: ServiceBookingDoc,
    at: Date,
    o: { by: string | null; staffId: string | null; message: string },
  ) {
    const { tenantId } = seen;
    const d = await this.desks.ensure(tenantId);
    this.zones.set(tenantId, d.settings.timeZone);
    const now = new Date();
    const next = await this.locked(tenantId, async () => {
      const b = await this.doc(tenantId, seen._id);
      if (!ALIVE.includes(b.status))
        throw new AppError('CONFLICT', `This booking is ${BOOKING_STEP_LABELS[b.status].toLowerCase()} already.`); // prettier-ignore
      if (b.startsAt.getTime() === at.getTime() && (!o.staffId || o.staffId === b.staffId)) return null; // prettier-ignore
      const live = await this.db.for(tenantId).bookable_services.findOne({ _id: b.serviceId });
      if (!live)
        throw new AppError('CONFLICT', 'This service is not offered any more. Cancel it and make a new booking.'); // prettier-ignore
      // It keeps the length it was booked with.
      const s = { ...live, minutes: b.minutes };
      const staffId = await this.fit(d, s, {
        at,
        people: b.people,
        staffId: o.staffId ?? (b.staffChosen && !o.by ? b.staffId : null),
        prefer: b.staffId,
        team: !!o.by,
        ignoreId: b._id,
      });
      const status: BookingStep = !o.by && !d.settings.autoConfirm ? 'pending' : b.status;
      const endsAt = new Date(at.getTime() + b.minutes * 60_000);
      return this.db.for(tenantId).service_bookings.findOneAndUpdate(
        { _id: b._id, status: b.status },
        {
          $set: {
            startsAt: at,
            endsAt,
            freeAt: new Date(endsAt.getTime() + s.bufferMinutes * 60_000),
            staffId,
            status,
            remindAt:
              status === 'confirmed' ? nextReminder(at, d.settings.reminders, now.getTime()) : null,
            updatedAt: now,
          },
          $push: {
            history: {
              at: now,
              text: `Moved to ${visitWhen(at, d.settings.timeZone)}${o.message ? `: ${o.message}` : ''}`,
              by: o.by,
              public: true,
            },
          },
        } as never,
        { returnDocument: 'after' },
      );
    });
    if (!next) return;
    await this.keepTime(next, seen.staffId);
    await this.desks.changed(tenantId, next._id);
    await this.crmNote(next, `moved to ${this.when(next)}`);
    if (o.by)
      await this.audit.record({
        tenantId,
        actorId: o.by,
        action: 'bookings.moved',
        target: { type: 'service_booking', id: next._id },
        metadata: { number: next.number, to: at.toISOString() },
      });
    else await this.tellTeam(next, 'moved a booking', `${next.customer.name} moved ${next.serviceName}`); // prettier-ignore
    const waits = next.status === 'pending';
    if (seen.startsAt.getTime() !== at.getTime())
      await this.tell(
        next,
        `moved:${now.getTime()}`,
        waits ? 'We have your new time' : 'Your booking has a new time',
        `${this.what(next)}.${o.message ? `\n\n${o.message}` : ''}${waits ? ' We tell you as soon as it is confirmed.' : this.whereText(next)}`,
      );
  }

  /** An order in Orders for what was booked: to be paid online, an invoice, a coupon. */
  async makeOrder(ctx: TenantContext, id: string): Promise<Visit> {
    const b = await this.doc(ctx.tenantId, id);
    if (b.orderId) return this.toVisit(b);
    const me = await this.access.me(ctx);
    if (!me.modules.includes('orders')) throw forbidden('You need Orders for this.');
    const s = await this.db.for(ctx.tenantId).bookable_services.findOne({ _id: b.serviceId });
    if (!s?.productId)
      throw new AppError('CONFLICT', 'Choose what this service sells first, in the service.');
    if (b.status === 'cancelled') throw new AppError('CONFLICT', 'This booking was cancelled.');
    const order = await this.orders.placeForTeam(
      ctx,
      {
        // One order per booking, however often it is pressed.
        key: b.key,
        lines: [{ productId: s.productId, qty: b.people }],
        receive: 'pickup',
        customer: b.customer,
        contactId: me.modules.includes('crm') ? b.contactId : null,
        pay: (await this.orders.canPayOnline(ctx.tenantId)) ? 'online' : 'on_delivery',
        note: `${this.nameOf(b)}`,
      },
      b.personId,
    );
    await this.db
      .for(ctx.tenantId)
      .service_bookings.updateOne(
        { _id: id },
        { $set: { orderId: order.id, updatedAt: new Date() } },
      );
    await this.desks.changed(ctx.tenantId, id);
    return this.get(ctx, id);
  }

  async numbers(ctx: TenantContext, days: number): Promise<BookingNumbers> {
    const n = [7, 30, 90, 365].includes(days) ? days : 30;
    const t = this.db.for(ctx.tenantId);
    const tz = await this.zone(ctx.tenantId);
    const now = new Date();
    const since = new Date(now.getTime() - n * DAY);
    const today = dateKey(now.getTime(), tz);
    const [byStep, top, todays, coming, pending] = await Promise.all([
      t.service_bookings
        .aggregate<{ _id: BookingStep; n: number }>([
          { $match: { startsAt: { $gte: since, $lt: now } } },
          { $group: { _id: '$status', n: { $sum: 1 } } },
        ])
        .toArray(),
      t.service_bookings
        .aggregate<{ _id: string; n: number }>([
          { $match: { startsAt: { $gte: since }, status: { $ne: 'cancelled' } } },
          { $group: { _id: '$serviceName', n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
          { $limit: 5 },
        ])
        .toArray(),
      t.service_bookings.countDocuments({
        status: { $ne: 'cancelled' },
        startsAt: {
          $gte: new Date(dayStart(today, tz)),
          $lt: new Date(dayStart(addDays(today, 1), tz)),
        },
      }),
      t.service_bookings.countDocuments(this.filter('coming', now) as never),
      t.service_bookings.countDocuments({ status: 'pending' }),
    ]);
    const of = (s: BookingStep) => byStep.find((x) => x._id === s)?.n ?? 0;
    return {
      days: n,
      today: todays,
      coming,
      pending,
      done: of('completed'),
      noShow: of('no_show'),
      cancelled: of('cancelled'),
      top: top.map((x) => ({ name: x._id, count: x.n })),
    };
  }

  async export(ctx: TenantContext): Promise<string> {
    if (!this.desks.isManager(ctx)) throw forbidden('Only a Business manager can export bookings.');
    const rows = await this.db
      .for(ctx.tenantId)
      .service_bookings.find({}, { sort: { startsAt: -1 }, limit: 20_000 })
      .toArray();
    const names = await this.names(
      ctx.tenantId,
      rows.map((b) => b.staffId),
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'bookings.exported',
      target: { type: 'bookings', id: ctx.tenantId },
      metadata: { bookings: rows.length },
    });
    return csv(
      ['Booking', 'Starts', 'Ends', 'Service', 'People', 'Status', 'With', 'Customer', 'Email', 'Phone', 'Address', 'Currency', 'Price', 'Note'], // prettier-ignore
      rows.map((b) => [
        b.number,
        b.startsAt.toISOString(),
        b.endsAt.toISOString(),
        b.serviceName,
        b.people,
        BOOKING_STEP_LABELS[b.status],
        names.get(b.staffId ?? '') ?? '',
        b.customer.name,
        b.customer.email,
        b.customer.phone,
        b.customer.address,
        b.currency,
        b.price === null ? '' : b.price / 10 ** currencyDigits(b.currency),
        b.note,
      ]),
    );
  }

  // ─── the customer's side ────────────────────────────────────────────────

  async see(token: string, ip: string): Promise<PublicVisit> {
    return this.toPublic(await this.byToken(token, ip));
  }

  /** Until when the customer can change it, and why not any more. */
  private changeable(b: ServiceBookingDoc, d: BookingDeskDoc) {
    if (!ALIVE.includes(b.status) || b.startsAt.getTime() <= Date.now())
      return { can: false, hint: '' };
    const { changeHours } = d.settings;
    const can = b.status === 'pending' || b.startsAt.getTime() - Date.now() >= changeHours * HOUR;
    return {
      can,
      hint: can
        ? ''
        : `It starts in less than ${changeHours} ${changeHours === 1 ? 'hour' : 'hours'}. Please write or call to change it.`,
    };
  }
  private async assertChangeable(b: ServiceBookingDoc) {
    const d = await this.desks.ensure(b.tenantId);
    const { can, hint } = this.changeable(b, d);
    if (!can) throw new AppError('CONFLICT', hint || 'This booking can’t be changed any more.');
    return d;
  }

  async slotsToMove(token: string, query: Record<string, string>, ip: string) {
    const b = await this.byToken(token, ip);
    const d = await this.assertChangeable(b);
    return this.desks.slots(
      d,
      {
        ...query,
        serviceId: b.serviceId,
        people: b.people,
        staffId: (b.staffChosen && b.staffId) || undefined,
      },
      { team: false, ignoreId: b._id },
    );
  }

  async moveByCustomer(token: string, body: unknown, ip: string): Promise<PublicVisit> {
    const b = await this.byToken(token, ip);
    const { startsAt } = parse(MoveBookingSchema, body);
    await this.assertChangeable(b);
    await this.moveTo(b, new Date(startsAt), { by: null, staffId: null, message: '' });
    return this.toPublic(await this.doc(b.tenantId, b._id));
  }

  async cancelByCustomer(token: string, ip: string): Promise<PublicVisit> {
    const b = await this.byToken(token, ip);
    await this.assertChangeable(b);
    await this.setStep(b, 'cancelled', '', null, 'Cancelled by the customer');
    await this.tellTeam(b, 'cancelled a booking', `${b.customer.name} cancelled ${b.serviceName}`);
    return this.toPublic(await this.doc(b.tenantId, b._id));
  }

  /** Bookings of the signed-in person, at every business. */
  async mine(ctx: TenantContext): Promise<{ bookings: MyVisit[] }> {
    const personId = await this.reach.personOf(ctx);
    const rows = await this.db.unscoped.service_bookings
      .find({ personId }, { sort: { startsAt: -1 }, limit: 100 })
      .toArray();
    const at = new Map<string, { name: string; zone: string }>();
    for (const id of new Set(rows.map((b) => b.tenantId)))
      if (await this.access.allows(id, 'bookings'))
        at.set(id, { name: (await this.customers.face(id)).name, zone: await this.zone(id) });
    return {
      bookings: rows.flatMap((b) => {
        const x = at.get(b.tenantId);
        return x
          ? [
              {
                number: b.number,
                status: b.status === 'no_show' ? 'completed' : b.status,
                serviceName: b.serviceName,
                startsAt: b.startsAt.toISOString(),
                timeZone: x.zone,
                businessName: x.name,
                link: this.link(b),
              },
            ]
          : [];
      }),
    };
  }

  // ─── by itself ──────────────────────────────────────────────────────────

  /** Reminders that are due. Each is taken before it is sent, so nobody gets it twice. */
  async remind(now = new Date()) {
    const due = await this.db.unscoped.service_bookings
      .find({ remindAt: { $lte: now } }, { limit: 100, sort: { remindAt: 1 } })
      .toArray();
    for (const b of due)
      try {
        const d = await this.desks.ensure(b.tenantId);
        this.zones.set(b.tenantId, d.settings.timeZone);
        const took = await this.db
          .for(b.tenantId)
          .service_bookings.findOneAndUpdate(
            { _id: b._id, remindAt: b.remindAt },
            { $set: { remindAt: nextReminder(b.startsAt, d.settings.reminders, now.getTime()) } },
            { returnDocument: 'after' },
          );
        if (
          !took ||
          took.status !== 'confirmed' ||
          took.startsAt <= now ||
          !(await this.access.allows(b.tenantId, 'bookings'))
        )
          continue;
        await this.tell(
          took,
          `remind:${b.remindAt!.getTime()}`,
          'A reminder of your booking',
          `${this.what(took)}.${this.whereText(took)}`,
        );
      } catch (e) {
        this.log.warn(`reminder: ${String(e)}`);
      }
  }

  // ─── shapes ─────────────────────────────────────────────────────────────

  private base(b: ServiceBookingDoc, timeZone: string, staffName: string | null): VisitBase {
    return {
      id: b._id,
      number: b.number,
      status: b.status,
      serviceId: b.serviceId,
      serviceName: b.serviceName,
      minutes: b.minutes,
      people: b.people,
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      timeZone,
      staffName,
      price: b.price,
      currency: b.currency,
      place: b.place,
      placeText: b.placeText,
      customer: b.customer,
      note: b.note,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    };
  }

  private async toVisit(b: ServiceBookingDoc): Promise<Visit> {
    const t = this.db.for(b.tenantId);
    const [zone, names, contact, service] = await Promise.all([
      this.zone(b.tenantId),
      this.names(b.tenantId, [b.staffId, ...b.history.map((h) => h.by)]),
      b.contactId ? t.crm_contacts.findOne({ _id: b.contactId }) : null,
      t.bookable_services.findOne({ _id: b.serviceId }),
    ]);
    return {
      ...this.base(b, zone, b.staffId ? (names.get(b.staffId) ?? 'Somebody') : null),
      source: b.source,
      link: this.link(b),
      signedIn: !!b.personId,
      staffId: b.staffId,
      contactId: contact?._id ?? null,
      contactName: contact?.name ?? null,
      contactGuess: b.contactGuess,
      teamNote: b.teamNote,
      history: b.history.map((h) => ({
        at: h.at.toISOString(),
        text: h.text,
        byName: h.by ? (names.get(h.by) ?? 'Somebody') : null,
      })),
      next: nextBookingSteps(b.status, b.startsAt),
      orderId: b.orderId,
      canOrder: !b.orderId && !!service?.productId && b.status !== 'cancelled',
    };
  }

  private async toPublic(b: ServiceBookingDoc): Promise<PublicVisit> {
    const d = await this.desks.ensure(b.tenantId);
    const [face, names, orderLink] = await Promise.all([
      this.desks.face(d),
      this.names(b.tenantId, [b.staffId]),
      b.orderId ? this.orders.linkOf(b.tenantId, b.orderId) : null,
    ]);
    const { can, hint } = this.changeable(b, d);
    return {
      ...this.base(b, d.settings.timeZone, names.get(b.staffId ?? '') ?? null),
      // That somebody did not come is a note of the team.
      status: b.status === 'no_show' ? 'completed' : b.status,
      placeText: b.status === 'confirmed' ? b.placeText : '',
      business: face,
      history: b.history
        .filter((h) => h.public)
        .map((h) => ({ at: h.at.toISOString(), text: h.text, byName: null })),
      canChange: can,
      changeHint: hint,
      orderLink,
    };
  }
}

const rowOf = (b: ServiceBookingDoc, names: Map<string, string>): VisitRow => ({
  id: b._id,
  number: b.number,
  status: b.status,
  serviceId: b.serviceId,
  serviceName: b.serviceName,
  minutes: b.minutes,
  people: b.people,
  startsAt: b.startsAt.toISOString(),
  endsAt: b.endsAt.toISOString(),
  staffId: b.staffId,
  staffName: b.staffId ? (names.get(b.staffId) ?? 'Somebody') : null,
  customerName: b.customer.name,
});
