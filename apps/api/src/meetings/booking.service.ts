import { Inject, Injectable } from '@nestjs/common';
import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import { randomBytes } from 'node:crypto';
import {
  BOOKING_LINK_TAIL_LENGTH,
  BookingSlotsQuerySchema,
  CancelBookingSchema,
  CreateBookingPageSchema,
  CreateBookingSchema,
  RegenerateBookingLinkSchema,
  RescheduleBookingSchema,
  UpdateBookingPageSchema,
  calendarCategories,
  type BookingConfirmation,
  type BookingPage,
  type BookingSlotsResponse,
  type CalendarPrefs,
  type ManagedBooking,
  type PublicBookingPage,
} from '@sampledge/contracts';
import { BrandingService } from '../branding/branding.service.js';
import { dateKey } from '../calendar/availability.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { BookingPageDoc } from '../database/documents.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { GuestsService } from './guests.service.js';
import { MeetingsService } from './meetings.service.js';
import { localParts } from './time.js';

const DAY = 86_400_000;
const DEFAULT_QUESTIONS: NonNullable<BookingPageDoc['questions']> = [
  { key: 'company', required: false },
  { key: 'phone', required: false },
  { key: 'purpose', required: false },
];

/** Lowercase letters and digits without look-alikes (no 0/o, 1/l). */
const TAIL_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
export function linkTail(n = BOOKING_LINK_TAIL_LENGTH) {
  const bytes = randomBytes(n);
  return [...bytes].map((b) => TAIL_ALPHABET[b % TAIL_ALPHABET.length]).join('');
}
export function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/g, '') || 'meet'
  );
}

/**
 * Team booking pages. Hosts set them up; anyone with the link picks a free time, which
 * becomes an ordinary meeting with the booker as an external guest. Free times come from the
 * hosts' working hours and meetings (MeetingsService.freeSlots), so a booking also blocks that
 * time on every other page and in "find a time".
 */
@Injectable()
export class BookingService {
  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly meetings: MeetingsService,
    private readonly guests: GuestsService,
    private readonly realtime: RealtimePublisher,
  ) {}

  /**
   * Every host (old and new, on all of their devices) sees the change live: web refetches on
   * meetings:changed, mobile applies the page carried by booking:changed.
   */
  private announce(tenantId: string, id: string, page: BookingPage | null, hosts: string[]) {
    for (const userId of new Set(hosts)) {
      this.realtime.toUser(tenantId, userId, 'meetings:changed', { area: 'booking_pages' });
      this.realtime.toUser(tenantId, userId, 'booking:changed', { bookingPageId: id, page });
    }
  }

  private url(slug: string) {
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    return `${base}/book/${slug}`;
  }

  private toDto(p: BookingPageDoc): BookingPage {
    return {
      bookingPageId: p._id,
      slug: p.slug,
      title: p.title,
      description: p.description,
      durationMinutes: p.durationMinutes,
      hostIds: p.hostIds,
      mode: p.mode,
      bufferMinutes: p.bufferMinutes,
      minNoticeMinutes: p.minNoticeMinutes,
      horizonDays: p.horizonDays,
      media: p.media,
      enabled: p.enabled,
      category: p.category ?? 'discovery',
      durationOptions: this.durations(p),
      maxPerDay: p.maxPerDay ?? 0,
      questions: p.questions ?? DEFAULT_QUESTIONS,
      cancelNoticeMinutes: p.cancelNoticeMinutes ?? 60,
      rescheduleNoticeMinutes: p.rescheduleNoticeMinutes ?? 60,
      location: p.location ?? '',
      color: p.color ?? '#6366F1',
      requireConfirmation: !!p.requireConfirmation,
      createdBy: p.createdBy,
      url: this.url(p.slug),
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  private async checkHosts(tenantId: string, hostIds: string[]) {
    const n = await this.db
      .for(tenantId)
      .users.countDocuments({ _id: { $in: hostIds }, status: 'active' });
    if (n !== hostIds.length) throw new AppError('VALIDATION_FAILED', 'Unknown host');
  }

  private slugTaken(e: unknown): never {
    if ((e as { code?: number }).code === 11000)
      throw new AppError('CONFLICT', 'That link is already taken. Try another.');
    throw e;
  }

  // ---------- hosts ----------

  /** Pages I host. */
  async list(ctx: TenantContext): Promise<BookingPage[]> {
    const docs = await this.db
      .for(ctx.tenantId)
      .booking_pages.find({ hostIds: ctx.userId }, { sort: { createdAt: -1 }, limit: 100 })
      .toArray();
    return docs.map((d) => this.toDto(d));
  }

  /** Every length offered on the page, the main one included, sorted. */
  private durations(p: Pick<BookingPageDoc, 'durationMinutes' | 'durationOptions'>) {
    return [...new Set([p.durationMinutes, ...(p.durationOptions ?? [])])].sort((a, b) => a - b);
  }

  async create(ctx: TenantContext, input: unknown): Promise<BookingPage> {
    const { secureTail, slug: wanted, ...req } = parse(CreateBookingPageSchema, input);
    const hostIds = [...new Set([ctx.userId, ...req.hostIds])];
    await this.checkHosts(ctx.tenantId, hostIds);
    const now = new Date();
    const base = wanted ?? slugify(req.title);
    // A random tail keeps links unguessable; retry on the rare clash.
    let doc: BookingPageDoc | null = null;
    for (let i = 0; i < 5 && !doc; i++) {
      const slug = secureTail || !wanted ? `${base.slice(0, 52)}-${linkTail()}` : base;
      doc = await this.db
        .for(ctx.tenantId)
        .booking_pages.insertOne({
          ...req,
          slug,
          hostIds,
          createdBy: ctx.userId,
          createdAt: now,
          updatedAt: now,
        })
        .catch((e) => {
          if ((e as { code?: number }).code === 11000 && (secureTail || !wanted)) return null;
          return this.slugTaken(e);
        });
    }
    if (!doc) throw new AppError('CONFLICT', 'Could not make a unique link. Try again.');
    const page = this.toDto(doc);
    this.announce(ctx.tenantId, page.bookingPageId, page, hostIds);
    return page;
  }

  private async mine(ctx: TenantContext, id: string) {
    const p = await this.db.for(ctx.tenantId).booking_pages.findOne({ _id: id });
    if (!p) throw notFound('Booking page');
    if (!p.hostIds.includes(ctx.userId)) throw forbidden('Only its hosts can change this page');
    return p;
  }

  async update(ctx: TenantContext, id: string, input: unknown): Promise<BookingPage> {
    const req = parse(UpdateBookingPageSchema, input);
    const before = await this.mine(ctx, id);
    if (req.hostIds) await this.checkHosts(ctx.tenantId, [...new Set(req.hostIds)]);
    const updated = await this.db
      .for(ctx.tenantId)
      .booking_pages.findOneAndUpdate(
        { _id: id },
        {
          $set: {
            ...req,
            ...(req.hostIds ? { hostIds: [...new Set(req.hostIds)] } : {}),
            updatedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .catch((e) => this.slugTaken(e));
    const page = this.toDto(updated!);
    this.announce(ctx.tenantId, id, page, [...before.hostIds, ...page.hostIds]);
    return page;
  }

  /** A new link (same settings). The old link stops working at once. */
  async regenerate(ctx: TenantContext, id: string, input: unknown): Promise<BookingPage> {
    const req = parse(RegenerateBookingLinkSchema, input ?? {});
    const before = await this.mine(ctx, id);
    const base = req.slug ?? before.slug.replace(/-[a-z2-9]{6}$/, '');
    let updated: BookingPageDoc | null = null;
    for (let i = 0; i < 5 && !updated; i++) {
      updated = await this.db
        .for(ctx.tenantId)
        .booking_pages.findOneAndUpdate(
          { _id: id },
          { $set: { slug: `${base.slice(0, 52)}-${linkTail()}`, updatedAt: new Date() } },
          { returnDocument: 'after' },
        )
        .catch((e) => {
          if ((e as { code?: number }).code === 11000) return null;
          throw e;
        });
    }
    if (!updated) throw new AppError('CONFLICT', 'Could not make a unique link. Try again.');
    const page = this.toDto(updated);
    this.announce(ctx.tenantId, id, page, page.hostIds);
    return page;
  }

  async remove(ctx: TenantContext, id: string): Promise<{ deleted: true }> {
    const before = await this.mine(ctx, id);
    await this.db.for(ctx.tenantId).booking_pages.deleteMany({ _id: id });
    this.announce(ctx.tenantId, id, null, before.hostIds);
    return { deleted: true };
  }

  // ---------- public ----------

  private async page(slug: string): Promise<BookingPageDoc> {
    const p = await this.rawDb
      .collection<BookingPageDoc>('booking_pages')
      .findOne({ slug: String(slug ?? '').toLowerCase(), enabled: true });
    if (!p) throw notFound('Booking page');
    return p;
  }

  private window(p: BookingPageDoc, now = Date.now()) {
    return {
      opens: new Date(now + p.minNoticeMinutes * 60_000),
      closes: new Date(now + p.horizonDays * DAY),
    };
  }

  private step(duration: number) {
    return duration <= 15 ? 15 : 30;
  }

  async view(slug: string): Promise<PublicBookingPage> {
    const p = await this.page(slug);
    const t = this.db.for(p.tenantId);
    const [users, tenant, organizerSettings] = await Promise.all([
      t.users
        .find(
          { _id: { $in: p.hostIds } },
          { projection: { displayName: 1, title: 1, avatarKey: 1, department: 1 } },
        )
        .toArray(),
      this.db.tenants.findOne({ _id: p.tenantId }, { projection: { name: 1, branding: 1 } }),
      t.user_settings.findOne({ userId: p.createdBy }),
    ]);
    const categories = calendarCategories(
      (organizerSettings?.calendar as CalendarPrefs | undefined) ?? null,
    );
    const branding = tenant ? BrandingService.resolve(tenant) : null;
    const byId = new Map(users.map((u) => [u._id, u]));
    const w = this.window(p);
    return {
      slug: p.slug,
      title: p.title,
      description: p.description,
      durationMinutes: p.durationMinutes,
      mode: p.mode,
      hosts: p.hostIds
        .map((id) => byId.get(id))
        .filter((u) => !!u)
        .map((u) => ({
          name: u!.displayName,
          title: u!.title ?? null,
          avatarUrl: u!.avatarKey ? `/v1/avatars/${p.tenantId}/${u!.avatarKey}` : null,
          headline: u!.department ?? null,
        })),
      organizationName: tenant?.name ?? 'SampConnect',
      organizationLogoUrl: branding?.logo ?? null,
      media: p.media,
      durationOptions: this.durations(p),
      questions: p.questions ?? DEFAULT_QUESTIONS,
      location: p.location ?? '',
      color: p.color ?? '#6366F1',
      categoryLabel: categories.find((c) => c.id === (p.category ?? 'discovery'))?.label,
      hostTimeZone: organizerSettings?.workingHours.timeZone ?? 'UTC',
      requireConfirmation: !!p.requireConfirmation,
      opensAt: w.opens.toISOString(),
      closesAt: w.closes.toISOString(),
    };
  }

  private duration(p: BookingPageDoc, wanted?: number) {
    if (wanted === undefined) return p.durationMinutes;
    if (!this.durations(p).includes(wanted))
      throw new AppError('VALIDATION_FAILED', 'Pick one of the meeting lengths offered');
    return wanted;
  }

  /** Free slots, minus days where this link already has its most bookings for a host. */
  private async free(
    p: BookingPageDoc,
    from: Date,
    to: Date,
    duration: number,
    exact = false,
    ignoreMeetingId?: string,
  ) {
    const { slots } = await this.meetings.freeSlots(p.tenantId, p.hostIds, {
      durationMinutes: duration,
      from,
      to,
      stepMinutes: exact ? 1 : this.step(duration),
      limit: exact ? 1 : 1000,
      mode: p.mode,
      bufferMinutes: p.bufferMinutes,
      ignoreMeetingId,
    });
    const max = p.maxPerDay ?? 0;
    if (!max || !slots.length) return slots;
    const t = this.db.for(p.tenantId);
    const tzOf = new Map<string, string>();
    for (const s of await t.user_settings.find({ userId: { $in: p.hostIds } }).toArray())
      tzOf.set(s.userId, s.workingHours.timeZone);
    const booked = await t.meetings
      .find({
        status: 'scheduled',
        'cal.bookingPageId': p._id,
        startsAt: { $gte: new Date(from.getTime() - DAY), $lt: new Date(to.getTime() + DAY) },
        ...(ignoreMeetingId ? { _id: { $ne: ignoreMeetingId } } : {}),
      })
      .toArray();
    const count = new Map<string, number>();
    for (const m of booked)
      for (const a of m.attendees)
        if (p.hostIds.includes(a.userId)) {
          const k = `${a.userId}|${dateKey(m.startsAt.getTime(), tzOf.get(a.userId) ?? 'UTC')}`;
          count.set(k, (count.get(k) ?? 0) + 1);
        }
    const under = (h: string, at: number) =>
      (count.get(`${h}|${dateKey(at, tzOf.get(h) ?? 'UTC')}`) ?? 0) < max;
    return slots
      .map((s) => ({ ...s, free: s.free.filter((h) => under(h, Date.parse(s.startsAt))) }))
      .filter((s) => (p.mode === 'all' ? s.free.length === p.hostIds.length : s.free.length > 0));
  }

  async slots(slug: string, query: unknown): Promise<BookingSlotsResponse> {
    const q = parse(BookingSlotsQuerySchema, query);
    const p = await this.page(slug);
    const duration = this.duration(p, q.duration);
    const w = this.window(p);
    const from = Math.max(Date.parse(q.from), w.opens.getTime());
    const to = Math.min(Date.parse(q.to), w.closes.getTime() + duration * 60_000);
    if (to <= from) return { slots: [] };
    const slots = await this.free(p, new Date(from), new Date(to), duration);
    return { slots: slots.map((s) => ({ startsAt: s.startsAt, endsAt: s.endsAt })) };
  }

  /** Books a slot: checks it is still free (under a lock), then schedules the meeting. */
  async book(slug: string, input: unknown): Promise<BookingConfirmation> {
    const req = parse(CreateBookingSchema, input);
    // Anti-spam: the hidden "website" field is only ever filled in by bots.
    if (req.website)
      throw new AppError('VALIDATION_FAILED', 'That time is not available. Pick another.');
    const p = await this.page(slug);
    for (const q of p.questions ?? DEFAULT_QUESTIONS)
      if (q.required && !req[q.key])
        throw new AppError(
          'VALIDATION_FAILED',
          `Please fill in your ${q.key === 'purpose' ? 'meeting purpose' : q.key}`,
        );
    const duration = this.duration(p, req.durationMinutes);
    const start = new Date(req.startsAt);
    const end = new Date(start.getTime() + duration * 60_000);
    const w = this.window(p);
    if (
      start < w.opens ||
      start > w.closes ||
      start.getTime() % (this.step(duration) * 60_000) !== 0
    )
      throw new AppError('VALIDATION_FAILED', 'That time is not available. Pick another.');

    // One lock per host and minute, so two links sharing a host can't book the same time.
    const locks = p.hostIds.map((h) => `lock:booking:${p.tenantId}:${h}:${start.getTime()}`);
    const taken: string[] = [];
    try {
      for (const lock of locks) {
        if ((await this.redis.set(lock, '1', 'PX', 20_000, 'NX')) !== 'OK')
          throw new AppError('CONFLICT', 'Someone is booking this time right now. Pick another.');
        taken.push(lock);
      }
      const slot = (await this.free(p, start, end, duration, true))[0];
      if (!slot || slot.startsAt !== start.toISOString())
        throw new AppError('CONFLICT', 'That time was just taken. Pick another.');

      const hosts = p.mode === 'all' ? p.hostIds : [await this.leastBusy(p, slot.free, start)];
      const organizerId = p.mode === 'all' && hosts.includes(p.createdBy) ? p.createdBy : hosts[0]!;
      const ctx = await this.contextFor(p.tenantId, organizerId);
      const settings = await this.db.for(p.tenantId).user_settings.findOne({ userId: organizerId });
      const tz = settings?.workingHours.timeZone ?? 'UTC';
      const prefs = (settings?.calendar as CalendarPrefs | undefined) ?? null;
      const details = [
        req.company && `Company: ${req.company}`,
        req.phone && `Phone: ${req.phone}`,
        req.purpose && `Purpose: ${req.purpose}`,
        req.notes,
        `Booked through ${this.url(p.slug)}`,
      ];
      const meeting = await this.meetings.create(
        ctx,
        {
          title: `${p.title}: ${req.name}`.slice(0, 120),
          agenda: details.filter(Boolean).join('\n\n').slice(0, 4000),
          startsAt: start.toISOString(),
          endsAt: end.toISOString(),
          timeZone: tz,
          media: p.media,
          attendeeIds: hosts.filter((h) => h !== organizerId),
          guests: [{ email: req.email, name: req.name }],
          remindMinutes: prefs?.reminders.length ? prefs.reminders : [60, 15],
          calendar: {
            category: p.category ?? 'discovery',
            client: { name: req.name, email: req.email, phone: req.phone, company: req.company },
            location: p.location ?? '',
            ...(p.requireConfirmation ? { state: 'tentative' as const } : {}),
          },
        },
        {
          source: 'booking',
          bookingPageId: p._id,
          state: p.requireConfirmation ? 'tentative' : 'confirmed',
        },
      );
      await this.meetings.notifyBooked(p.tenantId, meeting.meetingId, organizerId);
      const guest = meeting.guests?.[0];
      const { url } = await this.meetings.guestLink(ctx, meeting.meetingId, guest!.guestId);
      const names = await this.db
        .for(p.tenantId)
        .users.find({ _id: { $in: hosts } }, { projection: { displayName: 1 } })
        .toArray();
      return {
        startsAt: meeting.startsAt,
        endsAt: meeting.endsAt,
        title: p.title,
        hostNames: names.map((u) => u.displayName),
        joinUrl: url,
        emailed: await this.guests.emailEnabled(p.tenantId),
        manageUrl: this.manageUrl(url),
        pending: !!p.requireConfirmation,
      };
    } finally {
      for (const lock of taken) await this.redis.del(lock).catch(() => undefined);
    }
  }

  // ---------- the client manages their booking ----------

  private manageUrl(joinUrl: string) {
    return joinUrl.replace(/\/join\//, '/book/manage/');
  }

  private async managed(token: string) {
    const { meeting, guest } = await this.guests.resolve(token);
    const pageId = meeting.cal?.bookingPageId;
    if (!pageId) throw notFound('Booking');
    const page = await this.db.for(meeting.tenantId).booking_pages.findOne({ _id: pageId });
    return { meeting, guest, page };
  }

  async manage(token: string): Promise<ManagedBooking> {
    const { meeting: m, guest, page } = await this.managed(token);
    const left = m.startsAt.getTime() - Date.now();
    const cancelNotice = (page?.cancelNoticeMinutes ?? 60) * 60_000;
    const moveNotice = (page?.rescheduleNoticeMinutes ?? 60) * 60_000;
    const live = m.status === 'scheduled' && left > 0;
    const names = await this.db
      .for(m.tenantId)
      .users.find(
        { _id: { $in: m.attendees.map((a) => a.userId) } },
        { projection: { displayName: 1 } },
      )
      .toArray();
    const canCancel = live && left >= cancelNotice;
    const canReschedule = live && !!page?.enabled && left >= moveNotice;
    return {
      title: page?.title ?? m.title,
      startsAt: m.startsAt.toISOString(),
      endsAt: m.endsAt.toISOString(),
      status: m.status,
      hostNames: names.map((u) => u.displayName),
      slug: page?.enabled ? page.slug : null,
      durationMinutes: Math.round((m.endsAt.getTime() - m.startsAt.getTime()) / 60_000),
      canCancel,
      canReschedule,
      reason:
        m.status === 'cancelled'
          ? 'This meeting was cancelled.'
          : left <= 0
            ? 'This meeting has already started.'
            : !canCancel || !canReschedule
              ? `Changes are possible up to ${Math.round(Math.min(cancelNotice, moveNotice) / 60_000)} minutes before the start. Please contact your host.`
              : null,
      joinUrl: this.guests.joinUrl(m.tenantId, m, guest),
    };
  }

  async cancelByClient(token: string, input: unknown): Promise<ManagedBooking> {
    const { reason } = parse(CancelBookingSchema, input ?? {});
    const state = await this.manage(token);
    if (!state.canCancel)
      throw new AppError('CONFLICT', state.reason ?? 'This booking can’t be cancelled now');
    const { meeting: m, guest } = await this.managed(token);
    const ctx = await this.contextFor(m.tenantId, m.organizerId);
    if (reason)
      await this.meetings.updateCalendar(ctx, m, {
        notes: [m.cal?.notes, `Cancelled by ${guest.name}: ${reason}`].filter(Boolean).join('\n'),
      });
    await this.meetings.cancel(ctx, m._id);
    await this.meetings.notifyHost(m.tenantId, m._id, 'cancelled');
    return this.manage(token);
  }

  async rescheduleByClient(token: string, input: unknown): Promise<ManagedBooking> {
    const { startsAt } = parse(RescheduleBookingSchema, input);
    const state = await this.manage(token);
    if (!state.canReschedule)
      throw new AppError('CONFLICT', state.reason ?? 'This booking can’t be moved now');
    const { meeting: m, page } = await this.managed(token);
    const duration = m.endsAt.getTime() - m.startsAt.getTime();
    const start = new Date(startsAt);
    const end = new Date(start.getTime() + duration);
    const w = this.window(page!);
    if (start < w.opens || start > w.closes)
      throw new AppError('VALIDATION_FAILED', 'That time is not available. Pick another.');
    const locks = page!.hostIds.map((h) => `lock:booking:${m.tenantId}:${h}:${start.getTime()}`);
    const taken: string[] = [];
    try {
      for (const lock of locks) {
        if ((await this.redis.set(lock, '1', 'PX', 20_000, 'NX')) !== 'OK')
          throw new AppError('CONFLICT', 'Someone is booking this time right now. Pick another.');
        taken.push(lock);
      }
      const people = m.attendees.map((a) => a.userId);
      const { slots } = await this.meetings.freeSlots(m.tenantId, people, {
        durationMinutes: Math.round(duration / 60_000),
        from: start,
        to: end,
        stepMinutes: 1,
        limit: 1,
        mode: 'all',
        bufferMinutes: page!.bufferMinutes,
        ignoreMeetingId: m._id,
      });
      if (slots[0]?.startsAt !== start.toISOString())
        throw new AppError('CONFLICT', 'That time was just taken. Pick another.');
      const ctx = await this.contextFor(m.tenantId, m.organizerId);
      await this.meetings.update(ctx, m._id, {
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
      });
      await this.meetings.notifyHost(m.tenantId, m._id, 'updated');
    } finally {
      for (const lock of taken) await this.redis.del(lock).catch(() => undefined);
    }
    return this.manage(token);
  }

  /** `any` mode: the free host with the fewest meetings that day (their local day). */
  private async leastBusy(p: BookingPageDoc, free: string[], start: Date): Promise<string> {
    const t = this.db.for(p.tenantId);
    let best = free[0]!;
    let bestCount = Infinity;
    for (const id of p.hostIds.filter((h) => free.includes(h))) {
      const tz = (await t.user_settings.findOne({ userId: id }))?.workingHours.timeZone ?? 'UTC';
      const lp = localParts(start.getTime(), tz);
      const dayStart = Math.floor((start.getTime() - lp.minutes * 60_000) / 60_000) * 60_000;
      const n = await t.meetings.countDocuments({
        status: 'scheduled',
        'attendees.userId': id,
        startsAt: { $gte: new Date(dayStart), $lt: new Date(dayStart + DAY) },
      });
      if (n < bestCount) {
        best = id;
        bestCount = n;
      }
    }
    return best;
  }

  /** Acts as the host who organizes the booked meeting (their own role and workspace). */
  private async contextFor(tenantId: string, userId: string): Promise<TenantContext> {
    const m = await this.db.for(tenantId).memberships.findOne({ userId });
    if (!m) throw new AppError('UNAVAILABLE', 'This booking page has no available host');
    return {
      tenantId,
      userId,
      sessionId: 'booking-page',
      deviceId: 'booking-page',
      role: m.role,
      workspaceId: m.workspaceId,
    };
  }
}
