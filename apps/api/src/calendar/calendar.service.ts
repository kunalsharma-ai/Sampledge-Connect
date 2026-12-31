import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Db, Filter } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  CalendarFeedQuerySchema,
  CalendarPrefsSchema,
  CreateCalendarBlockSchema,
  DEFAULT_CALENDAR_PREFS,
  DEFAULT_WORKING_HOURS,
  UpdateCalendarBlockSchema,
  UpdateCalendarEventSchema,
  calendarStatus,
  tenantCan,
  type CalendarBlock,
  type CalendarFeed,
  type CalendarHistoryItem,
  type CalendarPrefs,
  type CalendarStats,
  type Meeting,
} from '@sampledge/contracts';
import { z } from 'zod';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CalendarBlockDoc, CallDoc, MeetingDoc } from '../database/documents.js';
import { MONGO_DB } from '../database/database.module.js';
import { TenantDb } from '../database/tenant-db.js';
import { MeetingsService, toCalendarInfo, toMeeting } from '../meetings/meetings.service.js';
import { escapeText, foldLine, icsDate } from '../meetings/ics.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { CalendarBus } from './calendar-bus.js';
import { dateKey, holidayInstants } from './availability.js';
import { SampforceSyncService } from './sampforce-sync.service.js';
import { runJob } from '../health/jobs.js';
import { loadWorkingHours } from '../meetings/working-hours.js';

const DAY = 86_400_000;
const SWEEP_MS = 5 * 60_000;
const FEED_LIMIT = 3000;

const RangeSchema = z
  .object({ from: z.string().datetime(), to: z.string().datetime() })
  .refine(
    (q) =>
      Date.parse(q.to) > Date.parse(q.from) && Date.parse(q.to) - Date.parse(q.from) <= 400 * DAY,
    { message: 'range must be positive and at most 400 days', path: ['to'] },
  );

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Calendar & Meetings for people in the app: the calendar feed (meetings, blocks, holidays),
 * statistics, busy blocks, availability preferences, client history, exports, and the sweep
 * that marks ended meetings completed (a call took place) or missed.
 */
@Injectable()
export class CalendarService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Calendar');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    @Inject(MONGO_DB) private readonly rawDb: Db,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly meetings: MeetingsService,
    private readonly sync: SampforceSyncService,
    private readonly bus: CalendarBus,
    private readonly realtime: RealtimePublisher,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweepOutcomes() directly
    this.timer = setInterval(
      () => void runJob('calendar.sweepOutcomes', () => this.sweepOutcomes()),
      SWEEP_MS,
    );
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------- preferences ----------

  async prefs(ctx: TenantContext): Promise<CalendarPrefs> {
    const s = await this.db.for(ctx.tenantId).user_settings.findOne({ userId: ctx.userId });
    return CalendarPrefsSchema.parse(s?.calendar ?? {});
  }

  async setPrefs(ctx: TenantContext, input: unknown): Promise<CalendarPrefs> {
    const prefs = parse(CalendarPrefsSchema, input);
    const t = this.db.for(ctx.tenantId);
    const existing = await t.user_settings.findOne({ userId: ctx.userId });
    await t.user_settings.updateOne(
      { userId: ctx.userId },
      {
        $set: { calendar: prefs, updatedAt: new Date() },
        ...(existing ? {} : { $setOnInsert: { workingHours: DEFAULT_WORKING_HOURS } }),
      },
      { upsert: true },
    );
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'calendar:changed', { area: 'prefs' });
    // Free times on booking links change too.
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'meetings:changed', { area: 'working_hours' });
    this.bus.busyChanged(ctx.tenantId, [ctx.userId]);
    return prefs;
  }

  private async availabilityOf(tenantId: string, userId: string) {
    const { hours, settings: s } = (await loadWorkingHours(this.db.for(tenantId), [userId])).get(
      userId,
    )!;
    return {
      hours,
      prefs: s?.calendar ? CalendarPrefsSchema.parse(s.calendar) : DEFAULT_CALENDAR_PREFS,
    };
  }

  // ---------- feed ----------

  private blockDto(b: CalendarBlockDoc): CalendarBlock {
    return {
      blockId: b._id,
      userId: b.userId,
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      allDay: b.allDay,
      title: b.title,
      source: b.source,
      sampforceBlockId: b.sampforceBlockId,
      createdBy: b.createdBy,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    };
  }

  /** The organizer sees the room link; everyone gets calendar details. */
  private withCalendar(tenantId: string, m: MeetingDoc, me: string): Meeting {
    const dto = toMeeting(m);
    if (m.cal)
      dto.calendar = toCalendarInfo(
        m.cal,
        m.organizerId === me ? this.sync.joinUrl(tenantId, m) : null,
      );
    return dto;
  }

  async feed(ctx: TenantContext, query: unknown): Promise<CalendarFeed> {
    const q = parse(CalendarFeedQuerySchema, query);
    const from = new Date(q.from);
    const to = new Date(q.to);
    const t = this.db.for(ctx.tenantId);
    const who = q.userId ?? ctx.userId;
    if (who !== ctx.userId) return this.colleague(ctx, who, from, to);

    const filter: Filter<MeetingDoc> = {
      'attendees.userId': ctx.userId,
      startsAt: { $lt: to },
      endsAt: { $gt: from },
    };
    if (q.category) filter['cal.category'] = q.category;
    if (q.source) filter['cal.source'] = q.source;
    if (q.q) {
      const re = new RegExp(escapeRegex(q.q), 'i');
      filter.$or = [
        { title: re },
        { 'cal.client.name': re },
        { 'cal.client.email': re },
        { 'cal.client.company': re },
        { 'guests.name': re },
        { 'guests.email': re },
      ];
    }
    const docs = await t.meetings
      .find(filter, { sort: { startsAt: 1 }, limit: FEED_LIMIT + 1 })
      .toArray();
    let events = docs
      .slice(0, FEED_LIMIT)
      .map((m) => this.withCalendar(ctx.tenantId, m, ctx.userId));
    if (q.status) events = events.filter((m) => calendarStatus(m) === q.status);
    const [blocks, a] = await Promise.all([
      t.calendar_blocks
        .find(
          {
            $or: [{ userId: ctx.userId }, { userId: null }],
            startsAt: { $lt: to },
            endsAt: { $gt: from },
          },
          { sort: { startsAt: 1 }, limit: 2000 },
        )
        .toArray(),
      this.availabilityOf(ctx.tenantId, ctx.userId),
    ]);
    return {
      events,
      blocks: blocks.map((b) => this.blockDto(b)),
      holidays: holidayInstants(a, from.getTime(), to.getTime()).map((h) => ({
        date: h.date,
        label: h.label,
        startsAt: h.startsAt.toISOString(),
        endsAt: h.endsAt.toISOString(),
      })),
      busy: [],
      truncated: docs.length > FEED_LIMIT,
    };
  }

  /** A colleague's shared availability: when they are busy, never what with. */
  private async colleague(
    ctx: TenantContext,
    userId: string,
    from: Date,
    to: Date,
  ): Promise<CalendarFeed> {
    const t = this.db.for(ctx.tenantId);
    const u = await t.users.findOne({ _id: userId, status: 'active' });
    if (!u) throw notFound('Person');
    const [meetings, blocks, a] = await Promise.all([
      t.meetings
        .find(
          {
            status: 'scheduled',
            attendees: { $elemMatch: { userId, response: { $ne: 'declined' } } },
            startsAt: { $lt: to },
            endsAt: { $gt: from },
          },
          { projection: { startsAt: 1, endsAt: 1 }, limit: FEED_LIMIT },
        )
        .toArray(),
      t.calendar_blocks
        .find({ $or: [{ userId }, { userId: null }], startsAt: { $lt: to }, endsAt: { $gt: from } })
        .toArray(),
      this.availabilityOf(ctx.tenantId, userId),
    ]);
    return {
      events: [],
      blocks: [],
      holidays: [],
      busy: [
        ...meetings.map((m) => ({
          startsAt: m.startsAt.toISOString(),
          endsAt: m.endsAt.toISOString(),
          kind: 'meeting' as const,
        })),
        ...blocks.map((b) => ({
          startsAt: b.startsAt.toISOString(),
          endsAt: b.endsAt.toISOString(),
          kind: 'block' as const,
        })),
        ...holidayInstants(a, from.getTime(), to.getTime()).map((h) => ({
          startsAt: h.startsAt.toISOString(),
          endsAt: h.endsAt.toISOString(),
          kind: 'holiday' as const,
        })),
      ].sort((x, y) => x.startsAt.localeCompare(y.startsAt)),
      truncated: false,
    };
  }

  // ---------- statistics ----------

  async stats(ctx: TenantContext, query: unknown): Promise<CalendarStats> {
    const q = parse(RangeSchema, query);
    const from = new Date(q.from);
    const to = new Date(q.to);
    const t = this.db.for(ctx.tenantId);
    const a = await this.availabilityOf(ctx.tenantId, ctx.userId);
    const tz = a.hours.timeZone;
    const docs = await t.meetings
      .find(
        { 'attendees.userId': ctx.userId, startsAt: { $gte: from, $lt: to } },
        { limit: 10_000 },
      )
      .toArray();
    const now = Date.now();
    const todayKey = dateKey(now, tz);
    const counts = {
      completed: 0,
      cancelled: 0,
      rescheduled: 0,
      pending: 0,
      missed: 0,
    };
    let total = 0;
    let today = 0;
    let upcoming = 0;
    const byCategory = new Map<string, number>();
    const bySource = new Map<string, number>();
    const byDay = new Map<string, number>();
    for (const m of docs) {
      const status = calendarStatus({
        status: m.status,
        endsAt: m.endsAt.toISOString(),
        calendar: m.cal ? toCalendarInfo(m.cal) : null,
      });
      if (status in counts) counts[status as keyof typeof counts]++;
      if (m.status === 'cancelled') continue;
      total++;
      const key = dateKey(m.startsAt.getTime(), tz);
      if (key === todayKey) today++;
      if (m.startsAt.getTime() > now) upcoming++;
      const cat = m.cal?.category ?? 'general';
      byCategory.set(cat, (byCategory.get(cat) ?? 0) + 1);
      const src = m.cal?.source ?? 'sampconnect';
      bySource.set(src, (bySource.get(src) ?? 0) + 1);
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    }
    const { slots } = await this.meetings.freeSlots(ctx.tenantId, [ctx.userId], {
      durationMinutes: a.prefs.defaultDurationMinutes,
      from: new Date(now),
      to: new Date(now + 7 * DAY),
      stepMinutes: 30,
      limit: 1000,
      mode: 'all',
    });
    return {
      range: { from: from.toISOString(), to: to.toISOString() },
      total,
      today,
      upcoming,
      ...counts,
      availableSlots: slots.length,
      byCategory: [...byCategory].map(([category, count]) => ({ category, count })),
      bySource: [...bySource].map(([source, count]) => ({
        source: source as CalendarStats['bySource'][number]['source'],
        count,
      })),
      byDay: [...byDay]
        .sort(([x], [y]) => x.localeCompare(y))
        .map(([date, count]) => ({ date, count })),
      sync: await this.sync.summary(ctx.tenantId),
    };
  }

  // ---------- notes, outcome, state ----------

  updateEvent(ctx: TenantContext, meetingId: string, input: unknown) {
    const req = parse(UpdateCalendarEventSchema, input);
    return this.meetings.updateCalendar(ctx, meetingId, req);
  }

  /** Sends one of my meetings to SampForce again. */
  async retrySync(ctx: TenantContext, meetingId: string) {
    await this.meetings.get(ctx, meetingId);
    return this.sync.retry(ctx.tenantId, meetingId);
  }

  /** Earlier meetings with this client (by email), newest first. */
  async history(
    ctx: TenantContext,
    email: string,
    exceptId?: string,
  ): Promise<CalendarHistoryItem[]> {
    const e = String(email ?? '')
      .trim()
      .toLowerCase();
    if (!e) return [];
    const docs = await this.db
      .for(ctx.tenantId)
      .meetings.find(
        {
          'attendees.userId': ctx.userId,
          $or: [{ 'cal.client.email': e }, { 'guests.email': e }],
          ...(exceptId ? { _id: { $ne: exceptId } } : {}),
        },
        { sort: { startsAt: -1 }, limit: 20 },
      )
      .toArray();
    return docs.map((m) => ({
      meetingId: m._id,
      title: m.title,
      startsAt: m.startsAt.toISOString(),
      status: calendarStatus({
        status: m.status,
        endsAt: m.endsAt.toISOString(),
        calendar: m.cal ? toCalendarInfo(m.cal) : null,
      }),
      outcome: m.cal?.outcome ?? '',
    }));
  }

  // ---------- busy blocks ----------

  async createBlock(ctx: TenantContext, input: unknown): Promise<CalendarBlock> {
    const req = parse(CreateCalendarBlockSchema, input);
    if (req.company && !tenantCan(ctx, 'tenant.manage'))
      throw forbidden('Only admins can block time for the whole company');
    const now = new Date();
    const doc = await this.db.for(ctx.tenantId).calendar_blocks.insertOne({
      userId: req.company ? null : ctx.userId,
      startsAt: new Date(req.startsAt),
      endsAt: new Date(req.endsAt),
      allDay: req.allDay,
      title: req.title || 'Busy',
      source: 'manual',
      sampforceBlockId: null,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    });
    this.blocksChanged(ctx.tenantId, doc.userId);
    this.bus.blockChanged(ctx.tenantId, 'saved', doc);
    return this.blockDto(doc);
  }

  private async ownBlock(ctx: TenantContext, id: string) {
    const b = await this.db.for(ctx.tenantId).calendar_blocks.findOne({ _id: id });
    if (!b) throw notFound('Block');
    if (b.source === 'sampforce')
      throw new AppError('CONFLICT', 'This time was blocked in SampForce. Change it there.');
    if (b.source === 'business')
      throw new AppError(
        'CONFLICT',
        'This is a customer’s booking. Change it in Business → Bookings.',
      );
    if (b.userId ? b.userId !== ctx.userId : !tenantCan(ctx, 'tenant.manage')) throw forbidden();
    return b;
  }

  async updateBlock(ctx: TenantContext, id: string, input: unknown): Promise<CalendarBlock> {
    const req = parse(UpdateCalendarBlockSchema, input);
    const b = await this.ownBlock(ctx, id);
    const startsAt = req.startsAt ? new Date(req.startsAt) : b.startsAt;
    const endsAt = req.endsAt ? new Date(req.endsAt) : b.endsAt;
    if (endsAt <= startsAt) throw new AppError('VALIDATION_FAILED', 'end must be after start');
    const doc = await this.db.for(ctx.tenantId).calendar_blocks.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          startsAt,
          endsAt,
          ...(req.allDay !== undefined ? { allDay: req.allDay } : {}),
          ...(req.title !== undefined ? { title: req.title || 'Busy' } : {}),
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );
    this.blocksChanged(ctx.tenantId, b.userId);
    this.bus.blockChanged(ctx.tenantId, 'saved', doc!);
    return this.blockDto(doc!);
  }

  async deleteBlock(ctx: TenantContext, id: string) {
    const b = await this.ownBlock(ctx, id);
    await this.db.for(ctx.tenantId).calendar_blocks.deleteMany({ _id: id });
    this.blocksChanged(ctx.tenantId, b.userId);
    this.bus.blockChanged(ctx.tenantId, 'deleted', b);
    return { deleted: true };
  }

  private blocksChanged(tenantId: string, userId: string | null) {
    if (userId) {
      this.realtime.toUser(tenantId, userId, 'calendar:changed', { area: 'blocks' });
      this.realtime.toUser(tenantId, userId, 'meetings:changed', { area: 'working_hours' });
    } else this.realtime.toTenant(tenantId, 'calendar:changed', { area: 'blocks' });
    this.bus.busyChanged(tenantId, [userId]);
  }

  // ---------- export ----------

  private async exportRows(ctx: TenantContext, query: unknown) {
    const feed = await this.feed(ctx, query);
    return feed.events;
  }

  /** My meetings in the range as an iCalendar file (PUBLISH; internal notes left out). */
  async exportIcs(ctx: TenantContext, query: unknown): Promise<string> {
    const events = await this.exportRows(ctx, query);
    const now = new Date();
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Sampledge//SampConnect Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:SampConnect',
    ];
    for (const m of events) {
      const c = m.calendar;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${m.meetingId}@sampconnect`,
        `DTSTAMP:${icsDate(now)}`,
        `DTSTART:${icsDate(new Date(m.startsAt))}`,
        `DTEND:${icsDate(new Date(m.endsAt))}`,
        `SUMMARY:${escapeText(m.title)}`,
        `DESCRIPTION:${escapeText(
          [
            m.agenda,
            c?.client?.name && `Client: ${c.client.name}`,
            c?.client?.company && `Company: ${c.client.company}`,
            c?.outcome && `Outcome: ${c.outcome}`,
          ]
            .filter(Boolean)
            .join('\n'),
        )}`,
        ...(c?.location || c?.joinUrl
          ? [`LOCATION:${escapeText(c.location || c.joinUrl || '')}`]
          : []),
        ...(c?.category ? [`CATEGORIES:${escapeText(c.category)}`] : []),
        `STATUS:${m.status === 'cancelled' ? 'CANCELLED' : c?.state === 'tentative' ? 'TENTATIVE' : 'CONFIRMED'}`,
        'END:VEVENT',
      );
    }
    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join('\r\n') + '\r\n';
  }

  /** My meetings in the range as CSV (spreadsheet-safe). */
  async exportCsv(ctx: TenantContext, query: unknown): Promise<string> {
    const events = await this.exportRows(ctx, query);
    const cell = (v: unknown) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // no formula injection
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const head = [
      'Title',
      'Start (UTC)',
      'End (UTC)',
      'Time zone',
      'Status',
      'Category',
      'Source',
      'Client',
      'Client email',
      'Client phone',
      'Company',
      'Location',
      'Outcome',
      'SampForce id',
      'Sync',
    ];
    const rows = events.map((m) => {
      const c = m.calendar;
      return [
        m.title,
        m.startsAt,
        m.endsAt,
        m.timeZone,
        calendarStatus(m),
        c?.category ?? '',
        c?.source ?? 'sampconnect',
        c?.client?.name ?? '',
        c?.client?.email ?? '',
        c?.client?.phone ?? '',
        c?.client?.company ?? '',
        c?.location ?? '',
        c?.outcome ?? '',
        c?.sampforce?.id ?? '',
        c?.sync.state ?? 'off',
      ];
    });
    return [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  // ---------- after the meeting ----------

  /**
   * Ended meetings nobody marked: completed when a call took place in the meeting chat
   * around that time, missed otherwise. A person's own choice is never overwritten.
   */
  async sweepOutcomes(now = new Date()): Promise<number> {
    if (this.cfg.NODE_ENV !== 'test') {
      const ok = await this.redis.set('lock:calendar:outcomes', '1', 'PX', SWEEP_MS - 5000, 'NX');
      if (ok !== 'OK') return 0;
    }
    const col = this.rawDb.collection<MeetingDoc>('meetings');
    const calls = this.rawDb.collection<CallDoc>('calls');
    const due = await col
      .find({
        status: 'scheduled',
        endsAt: {
          $lte: new Date(now.getTime() - 30 * 60_000),
          $gt: new Date(now.getTime() - 7 * DAY),
        },
        cal: { $exists: true },
        'cal.state': { $in: [null, 'confirmed', 'tentative'] },
        'cal.stateSetBy': { $ne: 'person' },
      })
      .limit(500)
      .toArray();
    let n = 0;
    for (const m of due) {
      const held = await calls.findOne({
        tenantId: m.tenantId,
        conversationId: m.conversationId,
        startedAt: {
          $gte: new Date(m.startsAt.getTime() - 30 * 60_000),
          $lte: new Date(m.endsAt.getTime() + 30 * 60_000),
        },
      });
      // In person (a location set) and no call: we can't tell, so leave it to the host.
      if (!held && m.cal?.location) continue;
      const state = held ? 'completed' : 'missed';
      const updated = await col.findOneAndUpdate(
        { _id: m._id, tenantId: m.tenantId, 'cal.stateSetBy': { $ne: 'person' } },
        { $set: { 'cal.state': state, 'cal.stateSetBy': 'system' } },
        { returnDocument: 'after' },
      );
      if (updated) {
        this.meetings.rebroadcast(m.tenantId, updated);
        n++;
      }
    }
    return n;
  }
}
