import { randomBytes } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  calendarLink,
  CALENDY_MAX_EVENTS,
  CalendyDoneSchema,
  CalendyPrefsSchema,
  CalendyRsvpSchema,
  CalendySkipSchema,
  CreateCalendyEventSchema,
  NOTIFICATION_PREVIEW_LENGTH,
  UpdateCalendyEventSchema,
  UpdateCalendyPrefsSchema,
  addDaysYmd,
  calendyDate,
  calendyDates,
  calendyInstant,
  calendyType,
  calendyWhen,
  defaultCalendyPrefs,
  readCalendyPrefs,
  nextCalendyReminder,
  nextSpecialDayReminder,
  safeTimeZone,
  type CalendyEvent,
  type CalendyFile,
  type CalendyPrefs,
  type CalendyState,
  type MySeasons,
  type NotificationKind,
  matchRanges,
  type EventHit,
} from '@sampledge/contracts';
import type { Redis } from 'ioredis';
import { TextGuard } from '../safety/text-guard.service.js';
import { CelebrationsService } from '../celebrations/celebrations.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { CalendyEventDoc, CalendyPrefsDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { runJob } from '../health/jobs.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService, toNotification } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { CalendarFilesService } from './calendar-files.service.js';
import { CalendarMail } from './calendar-mail.js';
import { SeasonsService } from './seasons.service.js';
import { MAX_TIME_MS, allTerms } from '../search/terms.js';

const SWEEP_MS = 30_000;
const HOUR = 3_600_000;
/** A special-day reminder that is later than this (the server was down) isn't worth sending. */
const SPECIAL_LATE_MS = 14 * HOUR;
const MAX_PER_SWEEP = 2000;

type Kind = Extract<NotificationKind, `calendar_${string}` | 'special_day'>;
interface Actor {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
}

/**
 * My Calendar (docs/my-calendy.md). An event belongs to one person: every read is filtered to
 * events they own or are invited to, only the owner changes one, and there is no admin path to
 * anyone's calendar. Devices work out the occurrences; the server keeps only the next reminder
 * time on each event, so the sweep reads nothing but what is due.
 */
@Injectable()
export class CalendyService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('MyCalendy');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly notifications: NotificationsService,
    private readonly people: CelebrationsService,
    private readonly entitlements: EntitlementsService,
    private readonly network: NetworkTenant,
    private readonly seasons: SeasonsService,
    private readonly files: CalendarFilesService,
    private readonly mail: CalendarMail,
    private readonly guard: TextGuard,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('calendy.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private events(ctx: { tenantId: string }) {
    return this.db.for(ctx.tenantId).calendy_events;
  }

  private changed(tenantId: string, userIds: string[]) {
    for (const id of new Set(userIds))
      this.realtime.toUser(tenantId, id, 'calendy:changed', { scope: 'events' });
  }

  // ── Reading ──

  async state(ctx: TenantContext, tz?: string): Promise<CalendyState> {
    const [rows, prefs] = await Promise.all([
      this.events(ctx)
        .find({ $or: [{ ownerId: ctx.userId }, { 'guests.userId': ctx.userId }] })
        .sort({ date: 1 })
        .limit(CALENDY_MAX_EVENTS * 2)
        .toArray(),
      this.prefs(ctx, tz),
    ]);
    return { events: await this.out(ctx.tenantId, rows), prefs };
  }

  /** Find: the caller's events and those they are invited to, the latest day first. */
  async search(
    ctx: TenantContext,
    terms: string[],
    dated: { $gte?: Date; $lt?: Date } | null,
    page: { limit: number; offset: number },
  ): Promise<{ items: EventHit[]; more: boolean }> {
    // Events are kept by their day, so a period is compared by day too.
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const rows = await this.events(ctx)
      .find(
        {
          $or: [{ ownerId: ctx.userId }, { 'guests.userId': ctx.userId }],
          ...allTerms<CalendyEventDoc>(terms, ['title', 'description', 'location']),
          ...(dated
            ? {
                date: {
                  ...(dated.$gte ? { $gte: day(dated.$gte) } : {}),
                  ...(dated.$lt ? { $lt: day(dated.$lt) } : {}),
                },
              }
            : {}),
        },
        {
          sort: { date: -1, _id: 1 },
          skip: page.offset,
          limit: page.limit + 1,
          maxTimeMS: MAX_TIME_MS,
        },
      )
      .toArray();
    return {
      more: rows.length > page.limit,
      items: rows.slice(0, page.limit).map((e) => ({
        eventId: e._id,
        title: e.title,
        color: e.color,
        location: e.location,
        date: e.date,
        time: e.allDay ? null : e.time,
        repeats: !!e.repeat,
        ownerId: e.ownerId,
        matches: matchRanges(e.title, terms),
      })),
    };
  }

  private async out(tenantId: string, rows: CalendyEventDoc[]): Promise<CalendyEvent[]> {
    const ids = rows.flatMap((r) => [r.ownerId, ...r.guests.map((g) => g.userId)]);
    const [people, files] = await Promise.all([
      ids.length ? this.people.people(tenantId, ids) : new Map<string, never>(),
      this.files.of(rows.filter((r) => r.fileIds?.length).map((r) => r._id)),
    ]);
    const name = (id: string) => people.get(id)?.displayName ?? 'Someone';
    return rows.map((r) => ({
      eventId: r._id,
      ownerId: r.ownerId,
      ownerName: name(r.ownerId),
      title: r.title,
      type: r.type,
      color: r.color,
      description: r.description,
      location: r.location,
      link: r.link,
      allDay: r.allDay,
      date: r.date,
      time: r.time,
      durationMinutes: r.durationMinutes,
      days: r.days,
      timeZone: r.timeZone,
      repeat: r.repeat,
      skipped: r.skipped,
      reminders: r.reminders,
      done: r.done ?? [],
      archived: r.archived ?? false,
      files: files.get(r._id) ?? ([] as CalendyFile[]),
      guests: r.guests.map((g) => ({
        userId: g.userId,
        name: name(g.userId),
        avatarUrl: people.get(g.userId)?.avatarUrl ?? null,
        response: g.response,
      })),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  private async one(ctx: TenantContext, row: CalendyEventDoc) {
    return (await this.out(ctx.tenantId, [row]))[0]!;
  }

  private async own(ctx: TenantContext, id: string): Promise<CalendyEventDoc> {
    const e = await this.events(ctx).findOne({ _id: id, ownerId: ctx.userId });
    if (!e) throw notFound('Event');
    return e;
  }

  // ── Changing events ──

  /** Saved once however often the device retries: the id comes from the device. */
  async create(ctx: TenantContext, body: unknown): Promise<CalendyEvent> {
    const r = parse(CreateCalendyEventSchema, body);
    const again = await this.events(ctx).findOne({ _id: r.eventId, ownerId: ctx.userId });
    if (again) return this.one(ctx, again);
    if (
      (await this.events(ctx).countDocuments(
        { ownerId: ctx.userId },
        { limit: CALENDY_MAX_EVENTS },
      )) >= CALENDY_MAX_EVENTS
    )
      throw new AppError(
        'VALIDATION_FAILED',
        `My Calendar holds up to ${CALENDY_MAX_EVENTS} events. Delete some old ones first.`,
      );
    const guestIds = await this.invitable(ctx, r.guestIds ?? [], []);
    if (guestIds.length) await this.assertSendable(ctx, r);
    const fileIds = await this.files.attach(ctx, r.eventId, r.fileIds ?? []);
    const now = new Date();
    const doc: Omit<CalendyEventDoc, 'tenantId'> = {
      _id: r.eventId,
      ownerId: ctx.userId,
      title: r.title,
      type: r.type,
      color: r.color ?? calendyType(r.type).color,
      description: r.description ?? '',
      location: r.location ?? '',
      link: r.link ?? null,
      allDay: r.allDay,
      date: r.date,
      time: r.allDay ? null : (r.time ?? null),
      durationMinutes: r.durationMinutes ?? 30,
      days: r.allDay ? (r.days ?? 1) : 1,
      timeZone: r.timeZone,
      repeat: r.repeat ?? null,
      skipped: [],
      reminders: r.reminders ?? [],
      guests: guestIds.map((userId) => ({ userId, response: 'pending' as const })),
      ...(fileIds.length ? { fileIds } : {}),
      nextRemindAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.assertRepeats(doc);
    doc.nextRemindAt = nextCalendyReminder(doc, now)?.at ?? null;
    let saved: CalendyEventDoc;
    try {
      saved = await this.events(ctx).insertOne(doc);
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
      const mine = await this.events(ctx).findOne({ _id: r.eventId, ownerId: ctx.userId });
      if (!mine) throw new AppError('CONFLICT', 'That event could not be saved. Try again.');
      return this.one(ctx, mine);
    }
    this.changed(ctx.tenantId, [ctx.userId, ...guestIds]);
    if (guestIds.length) await this.invite(ctx, saved, guestIds);
    return this.one(ctx, saved);
  }

  /** Guests read it, so what members may not send each other can't be in it (docs/safety.md). */
  private assertSendable(
    ctx: TenantContext,
    e: { title: string; description?: string; location?: string; link?: string | null },
  ) {
    return this.guard.check(ctx, {
      surface: 'event',
      texts: [e.title, e.description, e.location, e.link],
    });
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<CalendyEvent> {
    const { guestIds: wanted, ...r } = parse(UpdateCalendyEventSchema, body);
    const e = await this.own(ctx, id);
    const now = new Date();
    const next: CalendyEventDoc = { ...e, ...r, updatedAt: now };
    if (next.allDay) next.time = null;
    else {
      next.days = 1;
      if (!next.time) throw new AppError('VALIDATION_FAILED', 'Pick a start time');
    }
    // A new pattern makes the removed days meaningless.
    if (r.repeat !== undefined && !next.repeat) next.skipped = [];
    this.assertRepeats(next);
    const had = e.guests.map((g) => g.userId);
    const want = wanted ? await this.invitable(ctx, wanted, had) : had;
    // Also what it said before anybody was invited.
    if (want.length) await this.assertSendable(ctx, next);
    if (r.fileIds) await this.files.attach(ctx, id, r.fileIds);
    next.guests = want.map(
      (userId) => e.guests.find((g) => g.userId === userId) ?? { userId, response: 'pending' },
    );
    next.nextRemindAt = this.due(next, this.since(e, now))?.at ?? null;
    const { _id, tenantId, guests, ...set } = next;
    void _id;
    void tenantId;
    // Guests are written only when they changed, so an answer given meanwhile is never lost.
    const saved = await this.events(ctx).findOneAndUpdate(
      { _id: id, ownerId: ctx.userId },
      { $set: wanted ? { ...set, guests } : set },
      { returnDocument: 'after' },
    );
    if (!saved) throw notFound('Event');
    const added = want.filter((g) => !had.includes(g));
    const removed = had.filter((g) => !want.includes(g));
    const stay = saved.guests
      .filter((g) => had.includes(g.userId) && g.response !== 'declined')
      .map((g) => g.userId);
    this.changed(ctx.tenantId, [ctx.userId, ...had, ...want]);
    if (added.length) await this.invite(ctx, saved, added);
    if (removed.length) await this.withdrawn(ctx, saved, removed);
    const moved =
      e.allDay !== saved.allDay ||
      e.date !== saved.date ||
      e.time !== saved.time ||
      e.timeZone !== saved.timeZone ||
      JSON.stringify(e.repeat) !== JSON.stringify(saved.repeat);
    const place = e.location !== saved.location || e.link !== saved.link;
    if (stay.length && (moved || place)) {
      const me = await this.actor(ctx.tenantId, ctx.userId);
      for (const g of stay)
        await this.notify(ctx.tenantId, g, 'calendar_update', me, {
          title: saved.title,
          text: moved
            ? `Now ${await this.dateText(ctx.tenantId, g, saved)}`
            : `New place: ${saved.location || saved.link || 'no place'}`,
          event: saved,
        });
    }
    return this.one(ctx, saved);
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const e = await this.events(ctx).findOne({ _id: id, ownerId: ctx.userId });
    if (!e) return;
    await this.events(ctx).deleteMany({ _id: id, ownerId: ctx.userId });
    if (e.fileIds?.length) await this.files.removeAll(id);
    const guests = e.guests.filter((g) => g.response !== 'declined').map((g) => g.userId);
    this.changed(ctx.tenantId, [ctx.userId, ...e.guests.map((g) => g.userId)]);
    await this.closeNotices(ctx.tenantId, id);
    if (guests.length && this.hasMore(e)) await this.cancelled(ctx, e, guests, 'Cancelled');
  }

  async skip(ctx: TenantContext, id: string, body: unknown): Promise<CalendyEvent> {
    const { date } = parse(CalendySkipSchema, body);
    const e = await this.own(ctx, id);
    if (!e.repeat) throw new AppError('VALIDATION_FAILED', 'This event doesn’t repeat');
    if (e.skipped.includes(date)) return this.one(ctx, e);
    if (!calendyDates(e, date, date).length)
      throw new AppError('VALIDATION_FAILED', 'The event isn’t on that day');
    const now = new Date();
    const next = { ...e, skipped: [...e.skipped, date].sort() };
    const saved = await this.events(ctx).findOneAndUpdate(
      { _id: id, ownerId: ctx.userId },
      {
        $addToSet: { skipped: date },
        $set: {
          updatedAt: now,
          nextRemindAt: this.due(next, this.since(e, now))?.at ?? null,
        },
      },
      { returnDocument: 'after' },
    );
    if (!saved) throw notFound('Event');
    this.changed(ctx.tenantId, [ctx.userId, ...e.guests.map((g) => g.userId)]);
    const guests = e.guests.filter((g) => g.response !== 'declined').map((g) => g.userId);
    if (guests.length && date >= calendyDate(now, e.timeZone))
      await this.cancelled(ctx, { ...e, date, repeat: null }, guests, 'This day is cancelled');
    return this.one(ctx, saved);
  }

  async rsvp(ctx: TenantContext, id: string, body: unknown): Promise<CalendyEvent> {
    const { response } = parse(CalendyRsvpSchema, body);
    const before = await this.events(ctx).findOne({ _id: id, 'guests.userId': ctx.userId });
    if (!before) throw notFound('Invitation');
    const was = before.guests.find((g) => g.userId === ctx.userId)!.response;
    const saved = await this.events(ctx).findOneAndUpdate(
      { _id: id, 'guests.userId': ctx.userId },
      { $set: { 'guests.$.response': response } } as never,
      { returnDocument: 'after' },
    );
    if (!saved) throw notFound('Invitation');
    await this.closeNotices(ctx.tenantId, id, ctx.userId);
    this.changed(ctx.tenantId, [saved.ownerId, ...saved.guests.map((g) => g.userId)]);
    if (was !== response) {
      const text = {
        accepted: 'Is coming',
        maybe: 'Might come',
        declined: 'Can’t come',
      }[response];
      await this.notify(
        ctx.tenantId,
        saved.ownerId,
        'calendar_update',
        await this.actor(ctx.tenantId, ctx.userId),
        { title: saved.title, text, event: saved },
      );
    }
    return this.one(ctx, saved);
  }

  /** Tick off one day of an event you own (a task, a reminder), or take the tick back. */
  async done(ctx: TenantContext, id: string, body: unknown): Promise<CalendyEvent> {
    const { date, done } = parse(CalendyDoneSchema, body);
    const e = await this.own(ctx, id);
    if (done && !calendyDates(e, date, date).length)
      throw new AppError('VALIDATION_FAILED', 'The event isn’t on that day');
    const now = new Date();
    const rest = (e.done ?? []).filter((d) => d !== date);
    // Old ticks of something that repeats daily for years aren't kept for ever.
    const next = { ...e, done: done ? [...rest, date].sort().slice(-1000) : rest };
    const saved = await this.events(ctx).findOneAndUpdate(
      { _id: id, ownerId: ctx.userId },
      {
        $set: {
          done: next.done,
          updatedAt: now,
          nextRemindAt: this.due(next, this.since(e, now))?.at ?? null,
        },
      },
      { returnDocument: 'after' },
    );
    if (!saved) throw notFound('Event');
    this.changed(ctx.tenantId, [ctx.userId, ...e.guests.map((g) => g.userId)]);
    return this.one(ctx, saved);
  }

  /** The next reminder: none for what is put away, or already done. */
  private due(e: CalendyEventDoc, after: Date) {
    if (e.archived || (!e.repeat && e.done?.length)) return null;
    return nextCalendyReminder(
      e.done?.length ? { ...e, skipped: [...e.skipped, ...e.done] } : e,
      after,
    );
  }

  /** Whether a document on this event may be opened: its owner and guests. */
  async canOpen(ctx: TenantContext, eventId: string): Promise<boolean> {
    return !!(await this.events(ctx).findOne(
      { _id: eventId, $or: [{ ownerId: ctx.userId }, { 'guests.userId': ctx.userId }] },
      { projection: { _id: 1 } },
    ));
  }

  /** A repeat rule must land on at least one day ("until" before the first day never does). */
  private assertRepeats(e: Pick<CalendyEventDoc, 'date' | 'repeat' | 'skipped'>) {
    if (e.repeat?.endsOn && e.repeat.endsOn < e.date)
      throw new AppError('VALIDATION_FAILED', 'It can’t stop repeating before it starts');
  }

  /** Where to look for the next reminder from: one that is due but not sent yet still counts. */
  private since(e: CalendyEventDoc, now: Date): Date {
    return e.nextRemindAt && e.nextRemindAt <= now ? new Date(e.nextRemindAt.getTime() - 1) : now;
  }

  /** Whether any of it is still to come. */
  private hasMore(e: CalendyEventDoc): boolean {
    const from = addDaysYmd(calendyDate(new Date(), e.timeZone), 1 - e.days);
    return calendyDates(e, from, addDaysYmd(from, 366 * 5)).length > 0;
  }

  // ── Guests ──

  /**
   * People you may invite: active members of your workspace, or for a personal account your
   * connections. Someone already invited may stay even if that changed since.
   */
  async invitable(ctx: TenantContext, ids: string[], already: string[]): Promise<string[]> {
    const fresh = ids.filter((id) => id !== ctx.userId && !already.includes(id));
    if (fresh.length) {
      await this.entitlements.check(ctx, 'calendar.invites');
      const people = await this.people.people(ctx.tenantId, fresh);
      for (const id of fresh) {
        const rel = people.has(id)
          ? await this.people.relation(ctx.tenantId, ctx.userId, id)
          : null;
        if (!rel?.connection || rel.blocked)
          throw new AppError(
            'VALIDATION_FAILED',
            (await this.network.isNetwork(ctx.tenantId))
              ? 'You can invite only your connections'
              : 'You can invite only people in your workspace',
            { userId: id },
          );
      }
    }
    return ids.filter((id) => id !== ctx.userId);
  }

  private async actor(tenantId: string, userId: string): Promise<Actor> {
    const p = (await this.people.people(tenantId, [userId])).get(userId);
    return {
      userId,
      displayName: p?.displayName ?? 'Someone',
      avatarUrl: p?.avatarUrl ?? null,
    };
  }

  private async invite(ctx: TenantContext, e: CalendyEventDoc, guestIds: string[]) {
    const me = await this.actor(ctx.tenantId, ctx.userId);
    for (const g of guestIds)
      await this.notify(ctx.tenantId, g, 'calendar_invite', me, {
        title: e.title,
        text: `Invited you, ${await this.dateText(ctx.tenantId, g, e)}`,
        event: e,
      });
  }

  private async withdrawn(ctx: TenantContext, e: CalendyEventDoc, guestIds: string[]) {
    for (const g of guestIds) await this.closeNotices(ctx.tenantId, e._id, g);
    if (this.hasMore(e)) await this.cancelled(ctx, e, guestIds, 'You’re no longer invited');
  }

  private async cancelled(
    ctx: TenantContext,
    e: CalendyEventDoc,
    guestIds: string[],
    text: string,
  ) {
    const me = await this.actor(ctx.tenantId, ctx.userId);
    for (const g of guestIds)
      await this.notify(ctx.tenantId, g, 'calendar_update', me, {
        title: e.title,
        text: `${text}: ${await this.dateText(ctx.tenantId, g, e)}`,
        event: e,
      });
  }

  /** Invitations about this event no longer need an answer. */
  private closeNotices(tenantId: string, eventId: string, userId?: string) {
    return this.notifications.complete(tenantId, {
      ...(userId ? { userId } : {}),
      calendarEventId: eventId,
      kind: 'calendar_invite',
    });
  }

  /** The event's time as `userId` reads it: their own time zone when we know it. */
  private async localized(
    tenantId: string,
    userId: string,
    e: CalendyEventDoc,
    date = e.date,
  ): Promise<Pick<CalendyEventDoc, 'allDay' | 'time' | 'timeZone' | 'date'>> {
    const p = await this.db
      .for(tenantId)
      .calendy_prefs.findOne(
        { userId },
        { projection: { 'prefs.timeZone': 1, 'prefs.fixedZone': 1 } },
      );
    const zone = safeTimeZone(p?.prefs?.fixedZone ?? p?.prefs?.timeZone ?? e.timeZone);
    if (e.allDay) return { allDay: true, time: null, timeZone: zone, date };
    const at = calendyInstant(date, e.time, e.timeZone);
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(at);
    return { allDay: false, time, timeZone: zone, date: calendyDate(at, zone) };
  }

  private async dateText(tenantId: string, userId: string, e: CalendyEventDoc): Promise<string> {
    const l = await this.localized(tenantId, userId, e);
    const day = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${l.date}T00:00:00Z`));
    return l.time ? `${day} at ${l.time}` : day;
  }

  // ── Settings ──

  /** Your settings, made on first use from the device's time zone. */
  async prefs(ctx: TenantContext, tz?: string): Promise<CalendyPrefs> {
    const t = this.db.for(ctx.tenantId);
    const doc = await t.calendy_prefs.findOne({ userId: ctx.userId });
    if (doc) {
      // Settings saved before a newer switch existed are filled in, never thrown away.
      const prefs = readCalendyPrefs(doc.prefs, tz);
      // You travelled: reminders follow the device you opened last, or the zone you chose.
      const zone = prefs.fixedZone ?? (tz && safeTimeZone(tz) === tz ? tz : prefs.timeZone);
      if (zone === prefs.timeZone) return prefs;
      const moved = { ...prefs, timeZone: zone };
      await this.savePrefs(ctx, moved);
      return moved;
    }
    let zone = tz;
    if (!zone) {
      const u = await t.users.findOne(
        { _id: ctx.userId },
        { projection: { timeZone: 1, detectedTimeZone: 1 } },
      );
      zone = u?.timeZone ?? u?.detectedTimeZone ?? undefined;
      // Nothing to go on yet: answer with defaults, save once a device says where it is.
      if (!zone) return defaultCalendyPrefs(null);
    }
    const prefs = defaultCalendyPrefs(zone);
    await this.savePrefs(ctx, prefs);
    return prefs;
  }

  async setPrefs(ctx: TenantContext, body: unknown): Promise<CalendyPrefs> {
    const patch = parse(UpdateCalendyPrefsSchema, body);
    const had = await this.prefs(ctx, patch.timeZone);
    const prefs = parse(CalendyPrefsSchema, {
      ...had,
      ...patch,
      layers: { ...had.layers, ...patch.layers },
    });
    if (prefs.fixedZone) prefs.timeZone = prefs.fixedZone;
    await this.savePrefs(ctx, prefs);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'calendy:changed', { scope: 'prefs' });
    return prefs;
  }

  private async savePrefs(ctx: TenantContext, prefs: CalendyPrefs) {
    const now = new Date();
    await this.db.for(ctx.tenantId).calendy_prefs.updateOne(
      { userId: ctx.userId },
      {
        $set: {
          prefs,
          nextSpecialAt: nextSpecialDayReminder(prefs, now)?.at ?? null,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
  }

  async seasonsFor(ctx: TenantContext, tz?: string): Promise<MySeasons> {
    const [view, prefs] = await Promise.all([this.seasons.current(), this.prefs(ctx, tz)]);
    return { ...view, countries: prefs.countries };
  }

  // ── Reminders ──

  /** Every 30 s, one replica at a time: event reminders and special days that came due. */
  async sweep(now = new Date()): Promise<{ sent: number }> {
    const token = randomBytes(8).toString('hex');
    const key = 'calendy:sweep';
    if ((await this.redis.set(key, token, 'PX', 5 * 60_000, 'NX')) !== 'OK') return { sent: 0 };
    let sent = 0;
    try {
      for await (const e of this.db.calendyDue.events
        .find({ nextRemindAt: { $lte: now } })
        .sort({ nextRemindAt: 1 })
        .limit(MAX_PER_SWEEP))
        sent += await this.remind(e, now).catch((err) => this.failed(err));
      for await (const p of this.db.calendyDue.prefs
        .find({ nextSpecialAt: { $lte: now } })
        .sort({ nextSpecialAt: 1 })
        .limit(MAX_PER_SWEEP))
        sent += await this.remindSpecial(p, now).catch((err) => this.failed(err));
    } finally {
      if ((await this.redis.get(key)) === token) await this.redis.del(key);
    }
    return { sent };
  }

  private failed(err: unknown) {
    this.log.warn(`reminder failed: ${(err as Error).message}`);
    return 0;
  }

  /** Off for this person's plan or workspace (Console → Features); unknown keys count as on. */
  async allowed(tenantId: string, userId: string, key: string): Promise<boolean> {
    const t = this.db.for(tenantId);
    const [m, u] = await Promise.all([
      t.memberships.findOne({ userId }, { projection: { role: 1 } }),
      t.users.findOne({ _id: userId }, { projection: { status: 1 } }),
    ]);
    if (!m || u?.status !== 'active') return false;
    const { rules } = await this.entitlements.rules({ tenantId, userId, role: m.role });
    return !rules[key] || rules[key].access === 'on';
  }

  private async remind(e: CalendyEventDoc, now: Date): Promise<number> {
    const due = this.due(e, new Date(e.nextRemindAt!.getTime() - 1));
    // Claim it: whoever moves the time on is the one that sends. After an outage the missed
    // ones are not replayed one by one.
    const claimed = await this.db
      .for(e.tenantId)
      .calendy_events.updateOne(
        { _id: e._id, nextRemindAt: e.nextRemindAt },
        { $set: { nextRemindAt: this.due(e, now)?.at ?? null } },
      );
    if (!claimed.modifiedCount || !due) return 0;
    const over = e.allDay
      ? calendyInstant(addDaysYmd(due.date, e.days), null, e.timeZone)
      : new Date(
          calendyInstant(due.date, e.time, e.timeZone).getTime() + e.durationMinutes * 60_000,
        );
    if (now >= over) return 0;
    let sent = 0;
    const who = [
      e.ownerId,
      ...e.guests
        .filter((g) => g.response === 'accepted' || g.response === 'maybe')
        .map((g) => g.userId),
    ];
    for (const userId of who) {
      if (!(await this.allowed(e.tenantId, userId, 'calendar.reminders'))) continue;
      const at = await this.localized(e.tenantId, userId, e, due.date);
      const when = calendyWhen(at, at.date, now);
      await this.notify(
        e.tenantId,
        userId,
        'calendar_reminder',
        await this.actor(e.tenantId, userId),
        {
          title: `${calendyType(e.type).emoji} ${e.title}`,
          text: `${when[0]!.toUpperCase()}${when.slice(1)}${e.location ? ` · ${e.location}` : ''}`,
          event: { ...e, date: due.date },
        },
      );
      void this.mail.remind(e.tenantId, userId, {
        title: e.title,
        when: `${when[0]!.toUpperCase()}${when.slice(1)}`,
        startsAt: calendyInstant(due.date, e.time, e.timeZone),
        timeZone: at.timeZone,
        allDay: e.allDay,
        place: e.location,
        link: e.link,
        path: calendarLink(e._id, due.date),
      });
      sent++;
    }
    return sent;
  }

  private async remindSpecial(p: CalendyPrefsDoc, now: Date): Promise<number> {
    const t = this.db.for(p.tenantId);
    const at = p.nextSpecialAt!;
    const due = nextSpecialDayReminder(p.prefs, new Date(at.getTime() - 1));
    const claimed = await t.calendy_prefs.updateOne(
      { _id: p._id, nextSpecialAt: at },
      { $set: { nextSpecialAt: nextSpecialDayReminder(p.prefs, now)?.at ?? null } },
    );
    if (!claimed.modifiedCount || !due || now.getTime() - at.getTime() > SPECIAL_LATE_MS) return 0;
    // One person, one reminder: a personal account linked to a work one leaves it to that one.
    if (await this.network.isNetwork(p.tenantId)) {
      const n = await t.network_profiles.findOne(
        { userId: p.userId },
        { projection: { homeUserId: 1 } },
      );
      if (n?.homeUserId) return 0;
    }
    if (!(await this.allowed(p.tenantId, p.userId, 'calendar.special_days'))) return 0;
    const say = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);
    const [first] = due.days;
    const rest = due.days.slice(1);
    await this.notify(p.tenantId, p.userId, 'special_day', await this.actor(p.tenantId, p.userId), {
      title: `${first!.day.emoji} ${first!.day.name}`,
      text: [
        say(first!.daysBefore),
        ...(rest.length
          ? [
              `also ${rest.map((d) => `${d.day.name} (${say(d.daysBefore).toLowerCase()})`).join(', ')}`,
            ]
          : []),
      ].join(', '),
      date: first!.day.date,
    });
    return 1;
  }

  /** In the app, live, and as a push to every device (which works when the app is closed). */
  private async notify(
    tenantId: string,
    userId: string,
    kind: Kind,
    actor: Actor,
    n: {
      title: string;
      text: string;
      event?: Pick<CalendyEventDoc, '_id' | 'date'>;
      date?: string;
    },
  ): Promise<void> {
    const target = {
      ...(n.event ? { calendarEventId: n.event._id } : {}),
      calendarDate: n.event?.date ?? n.date ?? null,
    };
    const d = await this.db.for(tenantId).notifications.insertOne({
      userId,
      kind,
      conversationId: null,
      // Every reminder of a repeating event is its own notification.
      messageId: newId(),
      actorId: actor.userId,
      actorName: actor.displayName,
      actorAvatarUrl: actor.avatarUrl,
      ...target,
      preview: `${n.title}: ${n.text}`.slice(0, NOTIFICATION_PREVIEW_LENGTH),
      createdAt: new Date(),
      readAt: null,
    });
    this.realtime.toUser(tenantId, userId, 'notification:new', toNotification(d));
    const fromSomeone = kind === 'calendar_invite' || kind === 'calendar_update';
    void this.notifications
      .pushToUsers(
        tenantId,
        [userId],
        fromSomeone ? actor.displayName : n.title,
        fromSomeone ? `${n.title}: ${n.text}` : n.text,
        { type: 'calendy', kind, notificationId: d._id, messageId: d.messageId, ...target },
        {
          actorId: fromSomeone ? actor.userId : null,
          category: fromSomeone ? 'meetings' : 'reminders',
        },
      )
      .catch((e) => this.log.warn(`calendar push failed: ${String(e)}`));
  }
}
