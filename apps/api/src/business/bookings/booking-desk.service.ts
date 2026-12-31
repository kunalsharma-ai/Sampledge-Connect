import { Inject, Injectable } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  BookingServiceSchema,
  BookingSettingsSchema,
  SlotsQuerySchema,
  currencyDigits,
  tenantCan,
  type BookingFace,
  type BookingServiceItem,
  type BookingSlots,
  type BookingsHome,
  type PublicBookings,
} from '@sampledge/contracts';
import { AuditService } from '../../audit/audit.service.js';
import { dateKey, holidayInstants } from '../../calendar/availability.js';
import { AppError, forbidden, notFound, parse } from '../../common/errors.js';
import type { TenantContext } from '../../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../../config/config.js';
import type { BookableServiceDoc, BookingDeskDoc } from '../../database/documents.js';
import { TenantDb } from '../../database/tenant-db.js';
import { loadWorkingHours } from '../../meetings/working-hours.js';
import { RealtimePublisher } from '../../realtime/realtime.publisher.js';
import { withLock } from '../../redis/lock.js';
import { REDIS, RateLimitService } from '../../redis/redis.module.js';
import { BusinessAccessService } from '../business-access.service.js';
import { CustomersService } from '../customers.service.js';
import { addDays, dayStart, freeDays, type Busy, type SlotInput } from './slots.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const dupKey = (e: unknown) => e instanceof MongoServerError && e.code === 11000;

/**
 * Business → Bookings (docs/bookings.md): the page, the opening times, the services, and which
 * times are free. The bookings themselves are in ServiceBookingsService.
 */
@Injectable()
export class BookingDeskService {
  constructor(
    private readonly db: TenantDb,
    private readonly access: BusinessAccessService,
    private readonly customers: CustomersService,
    private readonly limits: RateLimitService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  get web() {
    return (this.cfg.PUBLIC_WEB_URL ?? '').replace(/\/+$/, '');
  }
  isManager(ctx: TenantContext) {
    return ctx.role === 'owner' || tenantCan(ctx, 'business.manage');
  }
  private assertManager(ctx: TenantContext) {
    if (!this.isManager(ctx)) throw forbidden('Only a Business manager can change this.');
  }
  async changed(tenantId: string, id?: string) {
    const people = await this.access.holders(tenantId, 'bookings');
    this.realtime.toUsers(tenantId, people, 'business:changed', {
      area: 'bookings',
      ...(id ? { id } : {}),
    });
  }
  private async record(ctx: TenantContext, action: string, id: string, name: string) {
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: `bookings.${action}`,
      target: { type: 'bookings', id },
      metadata: { name },
    });
    await this.changed(ctx.tenantId);
  }

  // ─── settings and services ──────────────────────────────────────────────

  desk(tenantId: string): Promise<BookingDeskDoc | null> {
    return this.db.for(tenantId).booking_desks.findOne({});
  }

  /** Made with sensible settings the first time somebody opens Bookings; closed until saved. */
  async ensure(tenantId: string): Promise<BookingDeskDoc> {
    const have = await this.desk(tenantId);
    if (have) return have;
    const t = this.db.for(tenantId);
    const [face, profile, shop] = await Promise.all([
      this.customers.face(tenantId),
      t.business_profiles.findOne({}),
      t.shops.findOne({}),
    ]);
    const base =
      face.name
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 30)
        .replace(/-+$/, '') || 'business';
    const open = profile?.hours.filter((h) => !h.closed && h.close > h.open) ?? [];
    for (let i = 0; ; i++) {
      const tail = i || base.length < 3 || base === 'visit';
      const slug = tail ? `${base}-${Math.random().toString(36).slice(2, 6).padEnd(4, 'x')}` : base;
      const { slug: _, ...settings } = BookingSettingsSchema.parse({
        slug,
        timeZone: profile?.timezone || 'Asia/Kolkata',
        ...(shop ? { currency: shop.settings.currency } : {}),
        ...(open.length
          ? { hours: open.map((h) => ({ day: h.day, start: h.open, end: h.close })) }
          : {}),
      });
      try {
        return await t.booking_desks.insertOne({
          slug,
          settings,
          seq: 0,
          updatedBy: '',
          updatedAt: new Date(0),
        });
      } catch (e) {
        if (!dupKey(e) || i > 5) throw e;
        const now = await this.desk(tenantId);
        if (now) return now;
      }
    }
  }

  async home(ctx: TenantContext): Promise<BookingsHome> {
    const d = await this.ensure(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const [services, limits, staff, me, counts] = await Promise.all([
      t.bookable_services.find({}, { sort: { createdAt: 1 } }).toArray(),
      this.access.supportLimits(ctx.tenantId),
      this.staff(ctx.tenantId),
      this.access.me(ctx),
      t.service_bookings
        .aggregate<{ _id: string; n: number }>([
          { $match: { status: { $in: ['pending', 'confirmed'] }, startsAt: { $gte: new Date() } } },
          { $group: { _id: '$serviceId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const products = me.modules.includes('catalog')
      ? await t.shop_products
          .find({ variants: { $size: 0 } } as never, {
            sort: { name: 1 },
            projection: { name: 1 },
            limit: 1000,
          })
          .toArray()
      : [];
    const upcoming = new Map(counts.map((c) => [c._id, c.n]));
    return {
      settings: { ...d.settings, slug: d.slug },
      ready: d.updatedAt.getTime() > 0,
      url: `${this.web}/bookings/${d.slug}`,
      services: services.map((s) => this.item(s, d, upcoming.get(s._id) ?? 0)),
      staff,
      maxServices: limits.maxServices,
      products: products.map((p) => ({ id: p._id, name: p.name })),
      canOrder: me.modules.includes('orders'),
      canManage: this.isManager(ctx),
    };
  }

  /** Active people who have Bookings. Somebody who lost it is not offered to customers. */
  async staff(tenantId: string) {
    const ids = await this.access.holders(tenantId, 'bookings');
    const users = await this.db
      .for(tenantId)
      .users.find(
        { _id: { $in: ids }, status: 'active' },
        { projection: { displayName: 1 }, sort: { displayName: 1 } },
      )
      .toArray();
    return users.map((u) => ({ userId: u._id, name: u.displayName }));
  }

  private item(s: BookableServiceDoc, d: BookingDeskDoc, upcoming: number): BookingServiceItem {
    const { _id, tenantId: _t, createdBy: _b, createdAt: _c, updatedAt: _u, ...rest } = s;
    return {
      ...rest,
      id: _id,
      url: `${this.web}/bookings/${d.slug}?service=${encodeURIComponent(_id)}`,
      upcoming,
    };
  }

  async saveSettings(ctx: TenantContext, body: unknown): Promise<BookingsHome> {
    this.assertManager(ctx);
    const { slug, ...settings } = parse(BookingSettingsSchema, body);
    settings.reminders = [...new Set(settings.reminders)].sort((a, b) => b - a);
    const d = await this.ensure(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    if (
      currencyDigits(settings.currency) !== currencyDigits(d.settings.currency) &&
      (await t.bookable_services.countDocuments({ price: { $type: 'number' } } as never))
    )
      throw new AppError(
        'VALIDATION_FAILED',
        'The prices you have can’t be read in this currency. Take the prices off your services first.',
      );
    try {
      await t.booking_desks.updateOne(
        { _id: d._id },
        { $set: { slug, settings, updatedAt: new Date(), updatedBy: ctx.userId } },
      );
    } catch (e) {
      if (dupKey(e))
        throw new AppError('CONFLICT', 'Another business has this address. Choose another one.');
      throw e;
    }
    await this.record(ctx, 'settings_changed', d._id, slug);
    return this.home(ctx);
  }

  async saveService(ctx: TenantContext, id: string | null, body: unknown): Promise<BookingsHome> {
    this.assertManager(ctx);
    const input = parse(BookingServiceSchema, body);
    const t = this.db.for(ctx.tenantId);
    const old = id ? await t.bookable_services.findOne({ _id: id }) : null;
    if (id && !old) throw notFound('Service');
    input.staffIds = [...new Set(input.staffIds)];
    const known = new Set((await this.staff(ctx.tenantId)).map((s) => s.userId));
    // Somebody who was already there and lost Bookings may stay: they are skipped until then.
    if (input.staffIds.some((s) => !known.has(s) && !old?.staffIds.includes(s)))
      throw new AppError('VALIDATION_FAILED', 'Only people who have Bookings can do a service.');
    if (input.productId) {
      const p = await t.shop_products.findOne({ _id: input.productId });
      if (!p) throw new AppError('VALIDATION_FAILED', 'This product is not in the catalogue.');
      if (p.variants.length)
        throw new AppError('VALIDATION_FAILED', 'Take a product without choices.');
    }
    const now = new Date();
    if (old)
      await t.bookable_services.updateOne({ _id: old._id }, { $set: { ...input, updatedAt: now } }); // prettier-ignore
    else
      await withLock(this.redis, `lock:bookings:new:${ctx.tenantId}`, async () => {
        const { maxServices } = await this.access.supportLimits(ctx.tenantId);
        if (maxServices !== null && (await t.bookable_services.countDocuments({})) >= maxServices)
          throw new AppError(
            'CONFLICT',
            `Your workspace can have ${maxServices} services to book. Ask SampConnect for more.`,
            { reason: 'limit', limit: 'maxServices', max: maxServices },
          );
        await t.bookable_services.insertOne({
          ...input,
          createdBy: ctx.userId,
          createdAt: now,
          updatedAt: now,
        });
      });
    await this.record(ctx, old ? 'service_changed' : 'service_added', id ?? ctx.tenantId, input.name); // prettier-ignore
    return this.home(ctx);
  }

  /** Bookings that were made stay as they are: they remember the service. */
  async deleteService(ctx: TenantContext, id: string): Promise<BookingsHome> {
    this.assertManager(ctx);
    const t = this.db.for(ctx.tenantId);
    const s = await t.bookable_services.findOne({ _id: id });
    if (!s) throw notFound('Service');
    await t.bookable_services.deleteMany({ _id: id });
    await this.record(ctx, 'service_deleted', id, s.name);
    return this.home(ctx);
  }

  // ─── free times ─────────────────────────────────────────────────────────

  async service(tenantId: string, id: string, live: boolean): Promise<BookableServiceDoc> {
    const s = await this.db
      .for(tenantId)
      .bookable_services.findOne({ _id: id, ...(live ? { live: true } : {}) });
    if (!s) throw notFound('Service');
    return s;
  }

  /** People who can do it, `null` when nobody in particular does. */
  async whoDoes(s: BookableServiceDoc, only?: string | null): Promise<string[] | null> {
    if (!s.staffIds.length) return null;
    const active = new Set((await this.staff(s.tenantId)).map((x) => x.userId));
    return s.staffIds.filter((x) => active.has(x) && (!only || x === only));
  }

  /** What is taken around a time: other bookings, meetings, blocked time and days off of people. */
  async around(
    s: BookableServiceDoc,
    staff: string[] | null,
    from: number,
    to: number,
    ignoreId?: string,
  ): Promise<SlotInput> {
    const t = this.db.for(s.tenantId);
    const pad = s.bufferMinutes * 60_000;
    const lt = new Date(to + pad);
    const gt = new Date(from);
    const taken = await t.service_bookings
      .find({
        status: { $ne: 'cancelled' },
        startsAt: { $lt: lt },
        freeAt: { $gt: gt },
        ...(staff ? { staffId: { $in: staff } } : { serviceId: s._id, staffId: null }),
        ...(ignoreId ? { _id: { $ne: ignoreId } } : {}),
      })
      .toArray();
    const busy: Busy[] = [];
    if (staff?.length) {
      const [meetings, blocks, prefs] = await Promise.all([
        t.meetings
          .find({
            status: 'scheduled',
            'attendees.userId': { $in: staff },
            startsAt: { $lt: lt },
            endsAt: { $gt: gt },
          })
          .toArray(),
        t.calendar_blocks
          .find({
            $or: [{ userId: { $in: staff } }, { userId: null }],
            source: { $ne: 'business' },
            startsAt: { $lt: lt },
            endsAt: { $gt: gt },
          })
          .toArray(),
        loadWorkingHours(t, staff),
      ]);
      for (const m of meetings)
        for (const a of m.attendees)
          if (staff.includes(a.userId) && a.response !== 'declined')
            busy.push({ userId: a.userId, startsAt: m.startsAt, endsAt: m.endsAt });
      for (const b of blocks)
        for (const userId of b.userId ? [b.userId] : staff)
          busy.push({ userId, startsAt: b.startsAt, endsAt: b.endsAt });
      for (const [userId, { hours, settings }] of prefs)
        for (const h of holidayInstants(
          { hours, prefs: (settings?.calendar as never) ?? null },
          from,
          to,
        ))
          busy.push({ userId, startsAt: h.startsAt, endsAt: h.endsAt });
    }
    return {
      service: { id: s._id, minutes: s.minutes, bufferMinutes: s.bufferMinutes, seats: s.seats },
      staff,
      taken,
      busy,
    };
  }

  /** From when and until when a customer can book. The team can book any time from now. */
  window(d: BookingDeskDoc, team: boolean) {
    const now = Date.now();
    const tz = d.settings.timeZone;
    const lastDay = addDays(dateKey(now, tz), team ? 730 : d.settings.horizonDays);
    return {
      earliest: team ? now : now + d.settings.noticeHours * HOUR,
      latest: dayStart(addDays(lastDay, 1), tz) - 1,
      lastDay,
    };
  }

  async slots(
    d: BookingDeskDoc,
    query: unknown,
    o: { team: boolean; ignoreId?: string },
  ): Promise<BookingSlots> {
    const q = parse(SlotsQuerySchema, query);
    const s = await this.service(d.tenantId, q.serviceId, !o.team && !o.ignoreId);
    const tz = d.settings.timeZone;
    const dates = Array.from({ length: q.days }, (_, i) => addDays(q.from, i));
    const w = this.window(d, o.team);
    const from = dayStart(dates[0]!, tz);
    const to = dayStart(addDays(dates.at(-1)!, 1), tz);
    if (to <= w.earliest || from > w.latest)
      return { timeZone: tz, days: dates.map((date) => ({ date, slots: [] })) };
    const staff = await this.whoDoes(s, o.team || o.ignoreId || s.chooseStaff ? q.staffId : null);
    const around = await this.around(s, staff, from, to + DAY / 2, o.ignoreId);
    return freeDays(around, dates, {
      timeZone: tz,
      hours: s.hours ?? d.settings.hours,
      daysOff: d.settings.daysOff,
      stepMinutes: s.stepMinutes,
      people: q.people,
      ...w,
    });
  }

  async slotsForTeam(ctx: TenantContext, query: Record<string, string>) {
    const own = query.ignoreId ? { ignoreId: String(query.ignoreId) } : {};
    return this.slots(await this.ensure(ctx.tenantId), query, { team: true, ...own });
  }

  // ─── the page ───────────────────────────────────────────────────────────

  /** An open page of a workspace that has Bookings; everything else does not exist. */
  async bySlug(slug: string): Promise<BookingDeskDoc> {
    const d = /^[a-z0-9-]{3,40}$/.test(slug)
      ? await this.db.unscoped.booking_desks.findOne({ slug })
      : null;
    if (!d?.settings.open || !(await this.access.allows(d.tenantId, 'bookings')))
      throw notFound('Booking page');
    return d;
  }

  async face(d: BookingDeskDoc): Promise<BookingFace> {
    return {
      ...(await this.customers.face(d.tenantId)),
      slug: d.slug,
      title: d.settings.title,
      color: d.settings.color,
      timeZone: d.settings.timeZone,
      open: d.settings.open,
    };
  }

  async page(slug: string, ip: string): Promise<PublicBookings> {
    await this.limits.consume('visit_open', ip);
    const d = await this.bySlug(slug);
    const [services, staff, face] = await Promise.all([
      this.db
        .for(d.tenantId)
        .bookable_services.find({ live: true }, { sort: { createdAt: 1 } })
        .toArray(),
      this.staff(d.tenantId),
      this.face(d),
    ]);
    const c = d.settings;
    const w = this.window(d, false);
    return {
      ...face,
      intro: c.intro,
      currency: c.currency,
      firstDay: dateKey(w.earliest, c.timeZone),
      lastDay: w.lastDay,
      changeHours: c.changeHours,
      autoConfirm: c.autoConfirm,
      needPhone: c.needPhone,
      terms: c.terms,
      services: services.map((s) => ({
        id: s._id,
        name: s.name,
        description: s.description,
        minutes: s.minutes,
        seats: s.seats,
        price: s.price,
        place: s.place,
        staff: s.chooseStaff
          ? staff
              .filter((x) => s.staffIds.includes(x.userId))
              .map((x) => ({ id: x.userId, name: x.name }))
          : [],
      })),
    };
  }

  async slotsForPage(slug: string, query: unknown, ip: string) {
    await this.limits.consume('visit_open', ip);
    return this.slots(await this.bySlug(slug), query, { team: false });
  }
}
