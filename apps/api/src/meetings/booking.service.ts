import { Inject, Injectable } from '@nestjs/common';
import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import { randomBytes } from 'node:crypto';
import {
  BOOKING_FILE_MAX_BYTES,
  BOOKING_FILE_TYPES,
  BOOKING_LINK_TAIL_LENGTH,
  MAX_BOOKING_FILES,
  UpdateBookingProfileSchema,
  type BookingFileInfo,
  type BookingFileTicket,
  type BookingFormat,
  type BookingProfile,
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
import { dateKey, weekKey } from '../calendar/availability.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { assertOrgOpen } from '../common/org-open.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  BookingFileDoc,
  BookingPageDoc,
  BookingProfileDoc,
  MeetingDoc,
} from '../database/documents.js';
import { MediaScreener } from '../safety/media/media-screener.service.js';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { Readable } from 'node:stream';
import { Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { REDIS } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { GuestsService } from './guests.service.js';
import { MeetingsService } from './meetings.service.js';
import { localParts } from './time.js';
import { runJob } from '../health/jobs.js';
import { loadWorkingHours } from './working-hours.js';

const DAY = 86_400_000;
/** What links made before the fuller form ask (new links use DEFAULT_BOOKING_QUESTIONS). */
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
export class BookingService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(BookingService.name);
  private sweep: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly meetings: MeetingsService,
    private readonly guests: GuestsService,
    private readonly realtime: RealtimePublisher,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    private readonly screener: MediaScreener,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    // Files attached on a booking form that was never sent are removed after a day.
    this.sweep = setInterval(
      () => void runJob('meetings.sweepFiles', () => this.sweepFiles()),
      3_600_000,
    );
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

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
      format: this.formatOf(p),
      externalUrl: p.externalUrl ?? '',
      maxPerWeek: p.maxPerWeek ?? 0,
      instructions: p.instructions ?? '',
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

  private formatOf(p: Pick<BookingPageDoc, 'format' | 'media'>): BookingFormat {
    return p.format ?? p.media;
  }

  /** Room type for a format: audio calls are audio rooms, everything else video. */
  private mediaOf(format: BookingFormat): 'audio' | 'video' {
    return format === 'audio' ? 'audio' : 'video';
  }

  /** Personal handles and link slugs share `/book/<…>`: neither may take the other's. */
  private async handleTaken(slug: string, exceptUserId?: string) {
    const p = await this.rawDb
      .collection<BookingProfileDoc>('booking_profiles')
      .findOne({ handle: slug }, { projection: { userId: 1 } });
    return !!p && p.userId !== exceptUserId;
  }

  private checkFormat(format: BookingFormat, location: string, externalUrl: string) {
    if (format === 'in_person' && !location.trim())
      throw new AppError('VALIDATION_FAILED', 'Add the address for in-person meetings');
    if (format === 'external' && !externalUrl.trim())
      throw new AppError('VALIDATION_FAILED', 'Add the meeting link for external meetings');
  }

  async create(ctx: TenantContext, input: unknown): Promise<BookingPage> {
    const { secureTail, slug: wanted, format: f, ...rest } = parse(CreateBookingPageSchema, input);
    const format = f ?? rest.media;
    this.checkFormat(format, rest.location, rest.externalUrl);
    const req = { ...rest, format, media: this.mediaOf(format) };
    const hostIds = [...new Set([ctx.userId, ...req.hostIds])];
    await this.checkHosts(ctx.tenantId, hostIds);
    const now = new Date();
    const base = wanted ?? slugify(req.title);
    // A random tail keeps links unguessable; retry on the rare clash.
    let doc: BookingPageDoc | null = null;
    for (let i = 0; i < 5 && !doc; i++) {
      const slug = secureTail || !wanted ? `${base.slice(0, 52)}-${linkTail()}` : base;
      if (await this.handleTaken(slug)) {
        if (secureTail || !wanted) continue;
        throw new AppError('CONFLICT', 'That link is already taken. Try another.');
      }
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
    if (req.slug && req.slug !== before.slug && (await this.handleTaken(req.slug)))
      throw new AppError('CONFLICT', 'That link is already taken. Try another.');
    const format = req.format ?? (req.media && !before.format ? req.media : undefined);
    if (format || req.location !== undefined || req.externalUrl !== undefined)
      this.checkFormat(
        format ?? this.formatOf(before),
        req.location ?? before.location ?? '',
        req.externalUrl ?? before.externalUrl ?? '',
      );
    if (format) Object.assign(req, { format, media: this.mediaOf(format) });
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
    await this.db
      .for(ctx.tenantId)
      .booking_profiles.updateMany({ pageIds: id }, { $pull: { pageIds: id } });
    this.announce(ctx.tenantId, id, null, before.hostIds);
    return { deleted: true };
  }

  // ---------- public ----------

  /** A link slug, or a personal handle (its first meeting type). */
  private async page(slug: string): Promise<BookingPageDoc> {
    return (await this.resolve(slug)).page;
  }

  private async resolve(
    slug: string,
  ): Promise<{ page: BookingPageDoc; profile: BookingProfileDoc | null; types: BookingPageDoc[] }> {
    const key = String(slug ?? '').toLowerCase();
    const pages = this.rawDb.collection<BookingPageDoc>('booking_pages');
    const p = await pages.findOne({ slug: key, enabled: true });
    if (p) {
      await assertOrgOpen(this.rawDb, p.tenantId);
      return { page: p, profile: null, types: [] };
    }
    const profile = await this.rawDb
      .collection<BookingProfileDoc>('booking_profiles')
      .findOne({ handle: key, enabled: true });
    if (!profile) throw notFound('Booking page');
    await assertOrgOpen(this.rawDb, profile.tenantId);
    const types = await this.typesOf(profile);
    if (!types.length) throw notFound('Booking page');
    return { page: types[0]!, profile, types };
  }

  /** The meeting types on a personal link: chosen links in order, else all the person hosts. */
  private async typesOf(profile: BookingProfileDoc) {
    const all = await this.rawDb
      .collection<BookingPageDoc>('booking_pages')
      .find(
        { tenantId: profile.tenantId, hostIds: profile.userId, enabled: true },
        { sort: { createdAt: 1 }, limit: 50 },
      )
      .toArray();
    if (!profile.pageIds?.length) return all;
    const byId = new Map(all.map((p) => [p._id, p]));
    return profile.pageIds.map((id) => byId.get(id)).filter((p): p is BookingPageDoc => !!p);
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
    const { page: p, profile, types } = await this.resolve(slug);
    const t = this.db.for(p.tenantId);
    const [users, tenant, organizer] = await Promise.all([
      t.users
        .find(
          { _id: { $in: p.hostIds } },
          { projection: { displayName: 1, title: 1, avatarKey: 1, department: 1 } },
        )
        .toArray(),
      this.db.tenants.findOne({ _id: p.tenantId }, { projection: { name: 1, branding: 1 } }),
      loadWorkingHours(t, [p.createdBy]).then((m) => m.get(p.createdBy)!),
    ]);
    const categories = calendarCategories(
      (organizer.settings?.calendar as CalendarPrefs | undefined) ?? null,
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
      hostTimeZone: organizer.hours.timeZone,
      requireConfirmation: !!p.requireConfirmation,
      format: this.formatOf(p),
      instructions: p.instructions ?? '',
      nextAvailable: await this.next(p),
      ...(profile
        ? {
            personal: {
              handle: profile.handle,
              intro:
                profile.intro ||
                (await t.users.findOne({ _id: profile.userId }, { projection: { bio: 1 } }))?.bio ||
                '',
              types: types.map((x) => ({
                slug: x.slug,
                title: x.title,
                description: x.description,
                durationMinutes: x.durationMinutes,
                durationOptions: this.durations(x),
                format: this.formatOf(x),
                color: x.color ?? '#7C3AED',
              })),
            },
          }
        : {}),
      opensAt: w.opens.toISOString(),
      closesAt: w.closes.toISOString(),
    };
  }

  /** The first free time in the booking window, two weeks at a time (null: none). */
  private async next(p: BookingPageDoc): Promise<string | null> {
    const w = this.window(p);
    for (let from = w.opens.getTime(); from < w.closes.getTime(); from += 14 * DAY) {
      const to = Math.min(from + 14 * DAY, w.closes.getTime() + p.durationMinutes * 60_000);
      const slots = await this.free(p, new Date(from), new Date(to), p.durationMinutes);
      if (slots[0]) return slots[0].startsAt;
    }
    return null;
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
    const week = p.maxPerWeek ?? 0;
    if ((!max && !week) || !slots.length) return slots;
    const t = this.db.for(p.tenantId);
    const tzOf = new Map<string, string>();
    for (const [id, { hours }] of await loadWorkingHours(t, p.hostIds))
      tzOf.set(id, hours.timeZone);
    const booked = await t.meetings
      .find({
        status: 'scheduled',
        'cal.bookingPageId': p._id,
        startsAt: {
          $gte: new Date(from.getTime() - (week ? 8 : 1) * DAY),
          $lt: new Date(to.getTime() + (week ? 8 : 1) * DAY),
        },
        ...(ignoreMeetingId ? { _id: { $ne: ignoreMeetingId } } : {}),
      })
      .toArray();
    const count = new Map<string, number>();
    const add = (k: string) => count.set(k, (count.get(k) ?? 0) + 1);
    for (const m of booked)
      for (const a of m.attendees)
        if (p.hostIds.includes(a.userId)) {
          const tz = tzOf.get(a.userId) ?? 'UTC';
          add(`d|${a.userId}|${dateKey(m.startsAt.getTime(), tz)}`);
          add(`w|${a.userId}|${weekKey(m.startsAt.getTime(), tz)}`);
        }
    const under = (h: string, at: number) => {
      const tz = tzOf.get(h) ?? 'UTC';
      if (max && (count.get(`d|${h}|${dateKey(at, tz)}`) ?? 0) >= max) return false;
      if (week && (count.get(`w|${h}|${weekKey(at, tz)}`) ?? 0) >= week) return false;
      return true;
    };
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

  /**
   * Holds every host's booking lock (one per host, any start time), so two bookings that
   * overlap without sharing a start time still can't both go through. Waits up to ~3 s.
   */
  private async lockHosts<T>(
    tenantId: string,
    hostIds: string[],
    fn: () => Promise<T>,
  ): Promise<T> {
    const locks = [...new Set(hostIds)].sort().map((h) => `lock:booking:${tenantId}:${h}`);
    const taken: string[] = [];
    try {
      for (const lock of locks) {
        let ok = false;
        for (let i = 0; i < 30 && !ok; i++) {
          ok = (await this.redis.set(lock, '1', 'PX', 20_000, 'NX')) === 'OK';
          if (!ok) await new Promise((r) => setTimeout(r, 100));
        }
        if (!ok)
          throw new AppError('CONFLICT', 'Someone is booking this time right now. Pick another.');
        taken.push(lock);
      }
      return await fn();
    } finally {
      for (const lock of taken) await this.redis.del(lock).catch(() => undefined);
    }
  }

  /** Books a slot: checks it is still free (under the hosts' locks), then schedules the meeting. */
  async book(slug: string, input: unknown): Promise<BookingConfirmation> {
    const req = parse(CreateBookingSchema, input);
    // Anti-spam: the hidden "website" field is only ever filled in by bots.
    if (req.website)
      throw new AppError('VALIDATION_FAILED', 'That time is not available. Pick another.');
    const p = await this.page(slug);
    const labels: Record<string, string> = {
      title: 'a meeting title',
      agenda: 'the meeting agenda',
      description: 'a meeting description',
      company: 'your company name',
      phone: 'your phone number',
      purpose: 'the meeting objectives',
      participants: 'at least one colleague',
      attachments: 'a document',
    };
    for (const q of p.questions ?? DEFAULT_QUESTIONS) {
      const v =
        q.key === 'participants'
          ? req.participants.length
          : q.key === 'attachments'
            ? req.fileIds.length
            : req[q.key];
      if (q.required && !v) throw new AppError('VALIDATION_FAILED', `Please add ${labels[q.key]}`);
    }
    const asked = new Set((p.questions ?? DEFAULT_QUESTIONS).map((q) => q.key));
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
    const t = this.db.for(p.tenantId);
    const files =
      asked.has('attachments') && req.fileIds.length
        ? await t.booking_files
            .find({ _id: { $in: req.fileIds }, bookingPageId: p._id, meetingId: null })
            .toArray()
        : [];
    // Colleagues: people in this organization join as attendees, everyone else as guests.
    const extra = asked.has('participants')
      ? req.participants.filter((x) => x.email !== req.email)
      : [];
    const members = extra.length
      ? await t.users
          .find(
            { email: { $in: extra.map((x) => x.email) }, status: 'active' },
            { projection: { email: 1 } },
          )
          .toArray()
      : [];
    const memberEmails = new Set(members.map((u) => u.email.toLowerCase()));

    return this.lockHosts(p.tenantId, p.hostIds, async () => {
      const slot = (await this.free(p, start, end, duration, true))[0];
      if (!slot || slot.startsAt !== start.toISOString())
        throw new AppError('CONFLICT', 'That time was just taken. Pick another.');

      const hosts = p.mode === 'all' ? p.hostIds : [await this.leastBusy(p, slot.free, start)];
      const organizerId = p.mode === 'all' && hosts.includes(p.createdBy) ? p.createdBy : hosts[0]!;
      const ctx = await this.contextFor(p.tenantId, organizerId);
      const { hours, settings } = (await loadWorkingHours(t, [organizerId])).get(organizerId)!;
      const tz = hours.timeZone;
      const prefs = (settings?.calendar as CalendarPrefs | undefined) ?? null;
      const format = this.formatOf(p);
      const guestList = [
        { name: req.name, email: req.email },
        ...extra.filter((x) => !memberEmails.has(x.email)),
      ];
      const section = (label: string, v: string) => (v ? `${label}:\n${v}` : '');
      const details = [
        section('Agenda', req.agenda),
        section('Description', req.description),
        section('Objectives', req.purpose),
        req.company && `Company: ${req.company}`,
        req.phone && `Phone: ${req.phone}`,
        extra.length && `Colleagues: ${extra.map((x) => `${x.name} <${x.email}>`).join(', ')}`,
        files.length && `Documents: ${files.map((f) => f.fileName).join(', ')}`,
        section('Comments', req.notes),
        `Booked by ${req.name} <${req.email}> through ${this.url(p.slug)}`,
      ];
      const meeting = await this.meetings.create(
        ctx,
        {
          title: (req.title || `${p.title}: ${req.name}`).slice(0, 120),
          agenda: details.filter(Boolean).join('\n\n').slice(0, 4000),
          startsAt: start.toISOString(),
          endsAt: end.toISOString(),
          timeZone: tz,
          media: p.media,
          attendeeIds: [
            ...hosts.filter((h) => h !== organizerId),
            ...members.map((u) => u._id).filter((id) => !hosts.includes(id)),
          ],
          guests: guestList,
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
          format,
          externalUrl: format === 'external' ? (p.externalUrl ?? '') : '',
        },
      );
      if (files.length)
        await t.booking_files.updateMany(
          { _id: { $in: files.map((f) => f._id) } },
          { $set: { meetingId: meeting.meetingId } },
        );
      await this.meetings.notifyBooked(p.tenantId, meeting.meetingId, organizerId);
      const doc = await t.meetings.findOne({ _id: meeting.meetingId });
      if (doc) this.guests.emailHost(p.tenantId, doc, 'booked');
      const guest = meeting.guests?.find((g) => g.email === req.email) ?? meeting.guests?.[0];
      const { url } = await this.meetings.guestLink(ctx, meeting.meetingId, guest!.guestId);
      const names = await t.users
        .find({ _id: { $in: hosts } }, { projection: { displayName: 1 } })
        .toArray();
      return {
        startsAt: meeting.startsAt,
        endsAt: meeting.endsAt,
        title: req.title || p.title,
        hostNames: names.map((u) => u.displayName),
        joinUrl: url,
        emailed: await this.guests.emailEnabled(p.tenantId),
        manageUrl: this.manageUrl(url),
        pending: !!p.requireConfirmation,
      };
    });
  }

  // ---------- files on the booking form ----------

  /** A file for the booking form, before the client books (kept a day if never used). */
  async uploadFile(
    slug: string,
    body: Buffer,
    fileName: string,
    mimeType: string,
  ): Promise<BookingFileTicket> {
    const p = await this.page(slug);
    if (!(p.questions ?? DEFAULT_QUESTIONS).some((q) => q.key === 'attachments'))
      throw new AppError('VALIDATION_FAILED', 'This booking link does not take documents');
    const mime = mimeType.split(';')[0]!.trim().toLowerCase();
    if (!BOOKING_FILE_TYPES[mime])
      throw new AppError(
        'VALIDATION_FAILED',
        'Attach a PDF, Word, Excel, PowerPoint, text or image file',
      );
    if (!body.length || body.length > BOOKING_FILE_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Each document must be 10 MB or smaller');
    const name =
      fileName
        .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, ' ')
        .trim()
        .slice(0, 200) || `document.${BOOKING_FILE_TYPES[mime]}`;
    await this.screener.refuseBad(p.tenantId, name, mime, body);
    const t = this.db.for(p.tenantId);
    const doc = await t.booking_files.insertOne({
      bookingPageId: p._id,
      meetingId: null,
      fileName: name,
      mimeType: mime,
      sizeBytes: body.length,
      storageKey: null,
      createdAt: new Date(),
    });
    // Files a client sends with a booking go to the workspace's folder store, in a
    // "Booking files" folder (docs/storage-quotas.md).
    const key =
      this.storage.primary === 'disk'
        ? `fs:${p.tenantId}/Booking files/${doc._id}`
        : `${p.tenantId}/booking/${doc._id}`;
    await this.storage.put(key, Readable.from(body), { tenantId: p.tenantId, contentType: mime });
    await t.booking_files.updateOne({ _id: doc._id }, { $set: { storageKey: key } });
    return { fileId: doc._id, fileName: name, sizeBytes: body.length };
  }

  /** Files on a meeting, for its attendees. */
  async meetingFiles(ctx: TenantContext, meetingId: string): Promise<BookingFileInfo[]> {
    await this.attendeeOf(ctx, meetingId);
    const files = await this.db
      .for(ctx.tenantId)
      .booking_files.find({ meetingId }, { sort: { createdAt: 1 } })
      .toArray();
    return files.map((f) => ({
      fileId: f._id,
      fileName: f.fileName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      url: `/v1/schedule/files/${f._id}`,
    }));
  }

  async download(ctx: TenantContext, fileId: string) {
    const f = await this.db.for(ctx.tenantId).booking_files.findOne({ _id: fileId });
    if (!f?.meetingId || !f.storageKey) throw notFound('File');
    await this.attendeeOf(ctx, f.meetingId);
    return { file: f, stream: this.storage.get(f.storageKey) };
  }

  private async attendeeOf(ctx: TenantContext, meetingId: string): Promise<MeetingDoc> {
    const m = await this.db.for(ctx.tenantId).meetings.findOne({ _id: meetingId });
    if (!m || !m.attendees.some((a) => a.userId === ctx.userId)) throw notFound('Meeting');
    return m;
  }

  async sweepFiles(now = Date.now()) {
    const ok = await this.redis.set('lock:booking:files', '1', 'PX', 600_000, 'NX');
    if (ok !== 'OK') return 0;
    const col = this.rawDb.collection<BookingFileDoc>('booking_files');
    const old = await col
      .find({ meetingId: null, createdAt: { $lt: new Date(now - DAY) } })
      .limit(500)
      .toArray();
    for (const f of old) {
      if (f.storageKey) await this.storage.delete(f.storageKey).catch(() => undefined);
      await col.deleteOne({ _id: f._id });
    }
    if (old.length) this.log.log(`Removed ${old.length} unused booking files`);
    return old.length;
  }

  // ---------- personal booking link ----------

  private profileDto(p: BookingProfileDoc): BookingProfile {
    return {
      handle: p.handle,
      enabled: p.enabled,
      intro: p.intro ?? '',
      pageIds: p.pageIds ?? [],
      url: this.url(p.handle),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  /**
   * My personal link. Made on first use: the handle comes from my name (with a short tail when
   * taken), and when I host no booking link yet, a "Meeting with <me>" link is made for it.
   */
  async profile(ctx: TenantContext): Promise<BookingProfile> {
    const t = this.db.for(ctx.tenantId);
    const existing = await t.booking_profiles.findOne({ userId: ctx.userId });
    if (existing) return this.profileDto(existing);
    const me = await t.users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } });
    const name = me?.displayName ?? 'me';
    if (!(await t.booking_pages.countDocuments({ hostIds: ctx.userId })))
      await this.create(ctx, {
        title: `Meeting with ${name.split(' ')[0]}`.slice(0, 120),
        durationMinutes: 30,
        durationOptions: [15, 30, 45, 60],
        category: 'general',
        color: '#7C3AED',
      });
    const base = slugify(name).slice(0, 33).replace(/-+$/, '') || 'meet';
    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const handle = (i === 0 && base.length >= 3 ? base : `${base}-${linkTail()}`).slice(0, 40);
      if (await this.rawDb.collection('booking_pages').findOne({ slug: handle })) continue;
      const doc = await t.booking_profiles
        .insertOne({
          userId: ctx.userId,
          handle,
          enabled: true,
          intro: '',
          pageIds: [],
          createdAt: now,
          updatedAt: now,
        })
        .catch((e) => {
          if ((e as { code?: number }).code === 11000) return null;
          throw e;
        });
      if (doc) {
        this.announceProfile(ctx, doc);
        return this.profileDto(doc);
      }
      const mine = await t.booking_profiles.findOne({ userId: ctx.userId });
      if (mine) return this.profileDto(mine); // made on another device meanwhile
    }
    throw new AppError('CONFLICT', 'Could not make a unique link. Try again.');
  }

  async updateProfile(ctx: TenantContext, input: unknown): Promise<BookingProfile> {
    const req = parse(UpdateBookingProfileSchema, input);
    await this.profile(ctx);
    const t = this.db.for(ctx.tenantId);
    if (req.handle) {
      const page = await this.rawDb.collection('booking_pages').findOne({ slug: req.handle });
      if (page || (await this.handleTaken(req.handle, ctx.userId)))
        throw new AppError('CONFLICT', 'That link is already taken. Try another.');
    }
    if (req.pageIds?.length) {
      const n = await t.booking_pages.countDocuments({
        _id: { $in: req.pageIds },
        hostIds: ctx.userId,
      });
      if (n !== new Set(req.pageIds).size)
        throw new AppError('VALIDATION_FAILED', 'Pick booking links you host');
    }
    const updated = await t.booking_profiles
      .findOneAndUpdate(
        { userId: ctx.userId },
        {
          $set: {
            ...req,
            ...(req.pageIds ? { pageIds: [...new Set(req.pageIds)] } : {}),
            updatedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .catch((e) => this.slugTaken(e));
    this.announceProfile(ctx, updated!);
    return this.profileDto(updated!);
  }

  /** The person's personal link, when on (SampForce shows it beside the availability). */
  async profileUrl(tenantId: string, userId: string): Promise<string | null> {
    const p = await this.db.for(tenantId).booking_profiles.findOne({ userId, enabled: true });
    return p ? this.url(p.handle) : null;
  }

  private announceProfile(ctx: TenantContext, p: BookingProfileDoc) {
    const profile = this.profileDto(p);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'meetings:changed', { area: 'booking_profile' });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'booking:profile', { profile });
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
    this.guests.emailHost(m.tenantId, { ...m, status: 'cancelled' }, 'cancelled');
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
    await this.lockHosts(
      m.tenantId,
      m.attendees.map((a) => a.userId),
      async () => {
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
        const moved = await this.db.for(m.tenantId).meetings.findOne({ _id: m._id });
        if (moved) this.guests.emailHost(m.tenantId, moved, 'moved');
      },
    );
    return this.manage(token);
  }

  /** `any` mode: the free host with the fewest meetings that day (their local day). */
  private async leastBusy(p: BookingPageDoc, free: string[], start: Date): Promise<string> {
    const t = this.db.for(p.tenantId);
    let best = free[0]!;
    let bestCount = Infinity;
    const hoursOf = await loadWorkingHours(t, p.hostIds);
    for (const id of p.hostIds.filter((h) => free.includes(h))) {
      const tz = hoursOf.get(id)!.hours.timeZone;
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
