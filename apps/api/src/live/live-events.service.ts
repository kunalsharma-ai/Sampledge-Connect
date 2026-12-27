import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CreateLiveEventSchema,
  LIVE_EVENTS_MAX,
  LIVE_EVENT_AHEAD_DAYS,
  LIVE_EVENT_LATE_MINUTES,
  LiveEventMeSchema,
  UpdateLiveEventSchema,
  calendyDate,
  liveLinkPath,
  zonedParts,
  type LiveEvent,
  type LiveEventPage,
} from '@sampledge/contracts';
import { MongoServerError } from 'mongodb';
import { CalendyService } from '../calendy/calendy.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type {
  LiveEventDoc,
  LiveEventPersonDoc,
  LiveSessionDoc,
  NetworkProfileDoc,
} from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { LiveSettingsService } from './live-settings.service.js';
import { LiveStageService } from './live-stage.service.js';
import { LiveService, type Eyes } from './live.service.js';

const MINUTE = 60_000;
const DAY = 86_400_000;
const isTwice = (e: unknown) => e instanceof MongoServerError && e.code === 11000;
/** What `LiveService.mayWatch` looks at: guests are always let in. */
export const eventAsLive = (e: LiveEventDoc) => ({
  hostId: e.hostId,
  audience: e.audience,
  groupId: e.groupId,
  invitedUserIds: [...e.invitedUserIds, ...e.guestIds],
  homeTenantId: e.homeTenantId,
});

/** Planned broadcasts: registering, reminders and calendars (docs/vibelive.md → Planning). */
@Injectable()
export class LiveEventsService {
  private readonly log = new Logger('VibeLiveEvents');

  constructor(
    private readonly live: LiveService,
    private readonly stage: LiveStageService,
    private readonly network: NetworkService,
    private readonly settings: LiveSettingsService,
    private readonly calendy: CalendyService,
    private readonly rateLimit: RateLimitService,
    private readonly safety: SafetyService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private async assertOn(ctx: TenantContext) {
    const a = await this.live.enterSection(ctx);
    const s = await this.settings.get();
    if (!s.enabled || !s.scheduling || !(await this.live.allowed(ctx, a.me, 'live.schedule')))
      throw forbidden('Planning broadcasts isn’t available for your account');
    if (await a.net.live_suspensions.findOne({ userId: ctx.userId }))
      throw forbidden('The SampConnect team stopped you from going live');
    return { ...a, s };
  }

  // ─── reading ──────────────────────────────────────────────────────────────

  /** Those of these that this person may know about. */
  async seen(net: ScopedDb, rows: LiveEventDoc[], e: Eyes): Promise<LiveEvent[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r._id);
    const [people, going, mine, rooms] = await Promise.all([
      net.network_profiles
        .find({ userId: { $in: rows.flatMap((r) => [r.hostId, ...r.guestIds]) } })
        .toArray(),
      net.live_event_people
        .aggregate<{ _id: string; n: number }>([
          { $match: { eventId: { $in: ids }, going: true } },
          { $group: { _id: '$eventId', n: { $sum: 1 } } },
        ])
        .toArray(),
      net.live_event_people.find({ eventId: { $in: ids }, userId: e.userId }).toArray(),
      net.live_rooms
        .find({ _id: { $in: rows.flatMap((r) => (r.roomId ? [r.roomId] : [])) } })
        .toArray(),
    ]);
    const who = new Map(people.map((p) => [p.userId, p]));
    return rows.flatMap((r) => {
      const host = who.get(r.hostId);
      if (!host || !this.live.mayWatch(eventAsLive(r), host, e)) return [];
      const me = mine.find((m) => m.eventId === r._id);
      const room = rooms.find((x) => x._id === r.roomId);
      const isHost = r.hostId === e.userId;
      return [
        {
          eventId: r._id,
          state: r.state,
          host: toPerson(host),
          isHost,
          title: r.title,
          description: r.description,
          category: r.category,
          language: r.language,
          audience: r.audience,
          groupId: r.groupId,
          ...(isHost ? { invitedUserIds: r.invitedUserIds } : {}),
          hasCover: !!r.coverKey,
          startsAt: r.startsAt.toISOString(),
          timeZone: r.timeZone,
          minutes: r.minutes,
          registration: r.registration,
          guests: r.guestIds.flatMap((g) => {
            const p = who.get(g);
            return p ? [toPerson(p)] : [];
          }),
          isGuest: r.guestIds.includes(e.userId),
          goingCount: going.find((g) => g._id === r._id)?.n ?? 0,
          me: {
            going: me?.going ?? false,
            remindMinutes: me?.remindMinutes ?? null,
            calendar: !!me?.calendarEventId,
          },
          room: room ? { roomId: room._id, name: room.name } : null,
          liveId: r.liveId,
        },
      ];
    });
  }

  private async access(ctx: TenantContext, id: string) {
    const { net, me } = await this.live.enterSection(ctx);
    const doc = await net.live_events.findOne({ _id: id });
    const eyes = await this.live.eyes(net, me);
    const [event] = doc ? await this.seen(net, [doc], eyes) : [];
    if (!doc || !event) throw notFound('Planned broadcast');
    return { net, me, doc, event };
  }
  async one(ctx: TenantContext, id: string): Promise<LiveEvent> {
    return (await this.access(ctx, id)).event;
  }
  async cover(ctx: TenantContext, id: string) {
    return this.live.readPicture((await this.access(ctx, id)).doc.coverKey);
  }

  /** `mine`: planned by you, also the past; `going`: you registered; else all you may see. */
  async list(ctx: TenantContext, tab: string | undefined): Promise<LiveEventPage> {
    const { net, me } = await this.live.enterSection(ctx);
    const eyes = await this.live.eyes(net, me);
    if (tab === 'mine')
      return {
        items: await this.seen(
          net,
          await net.live_events
            .find({ hostId: ctx.userId }, { sort: { startsAt: -1 }, limit: 100 })
            .toArray(),
          eyes,
        ),
      };
    const ids =
      tab === 'going'
        ? (await net.live_event_people.find({ userId: ctx.userId, going: true }).toArray()).map(
            (p) => p.eventId,
          )
        : null;
    return {
      items: (await this.upcoming(net, eyes, ids ? { _id: { $in: ids } } : {})).slice(0, 100),
    };
  }
  async upcoming(net: ScopedDb, eyes: Eyes, filter: object): Promise<LiveEvent[]> {
    const rows = await net.live_events
      .find(
        {
          state: { $in: ['scheduled', 'live'] },
          startsAt: { $gte: new Date(Date.now() - LIVE_EVENT_LATE_MINUTES * MINUTE - DAY) },
          ...filter,
        } as never,
        { sort: { startsAt: 1 }, limit: 300 },
      )
      .toArray();
    return this.seen(net, rows, eyes);
  }

  // ─── planning ─────────────────────────────────────────────────────────────

  private assertTime(at: Date) {
    if (at.getTime() < Date.now() + MINUTE)
      throw new AppError('VALIDATION_FAILED', 'Choose a time in the future');
    if (at.getTime() > Date.now() + LIVE_EVENT_AHEAD_DAYS * DAY)
      throw new AppError('VALIDATION_FAILED', `Plan at most ${LIVE_EVENT_AHEAD_DAYS} days ahead`);
  }
  /** The same checks as going live: an audience you may use, people you know. */
  private async checked(
    ctx: TenantContext,
    net: ScopedDb,
    me: NetworkProfileDoc,
    v: Pick<LiveEventDoc, 'audience' | 'groupId' | 'invitedUserIds' | 'guestIds'>,
    had: string[] = [],
  ) {
    const s = await this.settings.get();
    if (!(await this.live.audiencesFor(ctx, me, s)).includes(v.audience))
      throw forbidden('You can’t broadcast to this audience');
    if (v.audience === 'group') await this.live.assertGroup(net, ctx.userId, v.groupId!);
    if (v.guestIds.length > s.maxGuests)
      throw new AppError('VALIDATION_FAILED', `At most ${s.maxGuests} guests fit on screen`);
    const fresh = [...(v.audience === 'private' ? v.invitedUserIds : []), ...v.guestIds].filter(
      (id) => !had.includes(id),
    );
    if (fresh.length) await this.live.invitable(net, ctx.userId, fresh);
    return {
      groupId: v.audience === 'group' ? v.groupId : null,
      invitedUserIds: v.audience === 'private' ? [...new Set(v.invitedUserIds)] : [],
      guestIds: [...new Set(v.guestIds)].filter((id) => id !== ctx.userId),
    };
  }

  async create(ctx: TenantContext, body: unknown): Promise<LiveEvent> {
    const { net, me } = await this.assertOn(ctx);
    const r = parse(CreateLiveEventSchema, body);
    const again = await net.live_events.findOne({
      hostId: ctx.userId,
      clientEventId: r.clientEventId,
    });
    if (again) return this.one(ctx, again._id);
    await this.rateLimit.consume('live_plan', ctx.userId);
    const startsAt = new Date(r.startsAt);
    this.assertTime(startsAt);
    if (
      (await net.live_events.countDocuments({
        hostId: ctx.userId,
        state: 'scheduled',
        roomId: null,
      })) >= LIVE_EVENTS_MAX
    )
      throw new AppError('CONFLICT', `You can plan ${LIVE_EVENTS_MAX} broadcasts at a time`);
    const people = await this.checked(ctx, net, me, {
      audience: r.audience,
      groupId: r.groupId ?? null,
      invitedUserIds: r.invitedUserIds ?? [],
      guestIds: r.guestIds ?? [],
    });
    await this.safety.check(ctx, { surface: 'post', texts: [r.title, r.description ?? ''] });
    let doc: LiveEventDoc;
    try {
      doc = await this.insert(net, {
        hostId: ctx.userId,
        clientEventId: r.clientEventId,
        title: r.title,
        description: r.description ?? '',
        category: r.category,
        language: r.language ?? 'en',
        audience: r.audience,
        ...people,
        homeTenantId: me.homeTenantId ?? null,
        startsAt,
        timeZone: r.timeZone,
        minutes: r.minutes ?? 60,
        registration: r.registration ?? false,
        roomId: null,
      });
    } catch (e) {
      if (!isTwice(e)) throw e;
      return this.create(ctx, body);
    }
    if (r.calendar) await this.setPerson(ctx, net, doc, { remindMinutes: 10, calendar: true });
    void this.tellPlanned(net, doc).catch((e) => this.log.warn(`plan ${doc._id}: ${String(e)}`));
    return this.one(ctx, doc._id);
  }
  /** Also for the weekly sessions of a room. The host is always reminded. */
  async insert(
    net: ScopedDb,
    v: Omit<LiveEventDoc, '_id' | 'tenantId' | 'state' | 'liveId' | 'coverKey' | 'createdAt'>,
  ): Promise<LiveEventDoc> {
    const doc = await net.live_events.insertOne({
      ...v,
      state: 'scheduled',
      liveId: null,
      coverKey: null,
      createdAt: new Date(),
    });
    await net.live_event_people.insertOne({
      eventId: doc._id,
      userId: v.hostId,
      going: false,
      remindMinutes: 10,
      remindAt: new Date(v.startsAt.getTime() - 10 * MINUTE),
      calendarEventId: null,
      at: new Date(),
    });
    return doc;
  }

  private async tellPlanned(net: ScopedDb, e: LiveEventDoc) {
    const circle = await this.live.circle(net, { ...e, ...eventAsLive(e) });
    const to = [...new Set([...circle, ...e.guestIds])];
    await this.live.notify(e, to, e.hostId, 'live_event', 'Planned a live broadcast');
  }
  private going(net: ScopedDb, eventId: string) {
    return net.live_event_people.find({ eventId }).toArray();
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<LiveEvent> {
    const { net, me } = await this.assertOn(ctx);
    const e = await this.own(net, ctx, id);
    const r = parse(UpdateLiveEventSchema, body);
    const startsAt = r.startsAt ? new Date(r.startsAt) : e.startsAt;
    const moved = startsAt.getTime() !== e.startsAt.getTime();
    if (moved) this.assertTime(startsAt);
    const next = { ...e, ...r, startsAt };
    if (next.audience === 'group' && !next.groupId)
      throw new AppError('VALIDATION_FAILED', 'Choose a group');
    if (next.audience === 'private' && !next.invitedUserIds.length)
      throw new AppError('VALIDATION_FAILED', 'Invite at least one person');
    const people = await this.checked(ctx, net, me, next, [...e.invitedUserIds, ...e.guestIds]);
    if (r.title || r.description)
      await this.safety.check(ctx, { surface: 'post', texts: [next.title, next.description] });
    const { title, description, category, language, audience, timeZone, minutes } = next;
    const saved = await net.live_events.findOneAndUpdate(
      { _id: id, state: 'scheduled' },
      {
        $set: {
          title,
          description,
          category,
          language,
          audience,
          timeZone,
          minutes,
          startsAt,
          registration: next.registration,
          ...people,
        },
      },
      { returnDocument: 'after' },
    );
    if (!saved) throw new AppError('CONFLICT', 'It has started or was cancelled');
    if (moved || title !== e.title || minutes !== e.minutes) {
      const rows = await this.going(net, id);
      for (const p of rows) {
        if (moved && p.remindMinutes !== null)
          await net.live_event_people.updateOne(
            { eventId: id, userId: p.userId },
            { $set: { remindAt: new Date(startsAt.getTime() - p.remindMinutes * MINUTE) } },
          );
        if (p.calendarEventId)
          await this.calendy
            .update(this.as(ctx, p.userId), p.calendarEventId, this.entry(saved))
            .catch(() => undefined); // They deleted the entry themselves.
      }
      if (moved)
        await this.live.notify(
          { ...saved, title: `New time: ${saved.title}` },
          rows.filter((p) => p.going).map((p) => p.userId),
          e.hostId,
          'live_event',
          'Planned broadcast',
        );
    }
    const added = people.guestIds.filter((g) => !e.guestIds.includes(g));
    await this.live.notify(saved, added, e.hostId, 'live_event', 'Asks you to be a guest');
    return this.one(ctx, id);
  }
  private async own(net: ScopedDb, ctx: TenantContext, id: string) {
    const e = await net.live_events.findOne({ _id: id, hostId: ctx.userId });
    if (!e) throw notFound('Planned broadcast');
    if (e.state !== 'scheduled') throw new AppError('CONFLICT', 'It has started or is over');
    return e;
  }

  async setCover(ctx: TenantContext, id: string, data: Buffer): Promise<LiveEvent> {
    const { net } = await this.assertOn(ctx);
    const e = await this.own(net, ctx, id);
    const coverKey = await this.live.savePicture(e.tenantId, id, data);
    await net.live_events.updateOne({ _id: id }, { $set: { coverKey } });
    await this.live.dropCover(e);
    return this.one(ctx, id);
  }

  /** Cancels a planned one (whoever registered hears it); takes an old one off the list. */
  async remove(ctx: TenantContext, id: string): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    const e = await net.live_events.findOne({ _id: id, hostId: ctx.userId });
    if (!e) return;
    if (e.state === 'scheduled') return this.cancel(net, e);
    if (e.state === 'live') throw new AppError('CONFLICT', 'End the broadcast first');
    await this.erase(net, e);
  }
  async cancel(net: ScopedDb, e: LiveEventDoc): Promise<void> {
    const r = await net.live_events.updateOne(
      { _id: e._id, state: 'scheduled' },
      { $set: { state: 'cancelled' } },
    );
    if (!r.modifiedCount) return;
    const rows = await this.going(net, e._id);
    for (const p of rows)
      if (p.calendarEventId)
        await this.calendy
          .remove(this.as({ tenantId: e.tenantId } as TenantContext, p.userId), p.calendarEventId)
          .catch(() => undefined);
    await this.stopReminders(e);
    await this.live.notify(
      { ...e, title: `Cancelled: ${e.title}` },
      rows.filter((p) => p.going).map((p) => p.userId),
      e.hostId,
      'live_event',
      'Planned broadcast',
    );
  }
  async erase(net: ScopedDb, e: LiveEventDoc) {
    await this.live.dropCover(e);
    await net.live_event_people.deleteMany({ eventId: e._id });
    await net.live_events.deleteMany({ _id: e._id });
  }
  private stopReminders(e: LiveEventDoc) {
    return this.live.raw
      .collection('live_event_people')
      .updateMany({ tenantId: e.tenantId, eventId: e._id }, { $unset: { remindAt: '' } });
  }

  // ─── registering, reminders, calendar ─────────────────────────────────────

  private as(ctx: TenantContext, userId: string): TenantContext {
    return { ...ctx, userId };
  }
  private entry(e: LiveEventDoc) {
    const z = zonedParts(e.startsAt, e.timeZone);
    const two = (n: number) => String(n).padStart(2, '0');
    const web = this.cfg.PUBLIC_WEB_URL?.replace(/\/+$/, '');
    return {
      title: `Live: ${e.title}`.slice(0, 120),
      allDay: false,
      date: calendyDate(e.startsAt, e.timeZone),
      time: `${two(z.hour)}:${two(z.minute)}`,
      timeZone: e.timeZone,
      durationMinutes: e.minutes,
      ...(web ? { link: web + liveLinkPath(e._id) } : {}),
    };
  }

  private async setPerson(
    ctx: TenantContext,
    net: ScopedDb,
    e: LiveEventDoc,
    v: { going?: boolean; remindMinutes: number | null; calendar: boolean },
  ) {
    const had = await net.live_event_people.findOne({ eventId: e._id, userId: ctx.userId });
    let calendarEventId = had?.calendarEventId ?? null;
    if (v.calendar && !calendarEventId) {
      calendarEventId = randomUUID();
      await this.calendy.create(ctx, {
        eventId: calendarEventId,
        type: 'occasion',
        // The reminder comes from VibeLive itself.
        reminders: [],
        ...this.entry(e),
      });
    } else if (!v.calendar && calendarEventId) {
      await this.calendy.remove(ctx, calendarEventId).catch(() => undefined);
      calendarEventId = null;
    }
    const at =
      v.remindMinutes === null ? null : new Date(e.startsAt.getTime() - v.remindMinutes * MINUTE);
    const set: Partial<LiveEventPersonDoc> = {
      ...(v.going === undefined ? {} : { going: v.going }),
      remindMinutes: v.remindMinutes,
      calendarEventId,
      at: new Date(),
      ...(at && at > new Date() ? { remindAt: at } : {}),
    };
    await net.live_event_people.updateOne(
      { eventId: e._id, userId: ctx.userId },
      {
        $set: set,
        ...(set.remindAt ? {} : { $unset: { remindAt: '' } }),
        ...(v.going === undefined ? { $setOnInsert: { going: false } } : {}),
      } as never,
      { upsert: true },
    );
  }

  /** Your own answer: registered, when to be reminded, in your calendar. */
  async answer(ctx: TenantContext, id: string, body: unknown): Promise<LiveEvent> {
    const { net, doc, event } = await this.access(ctx, id);
    const r = parse(LiveEventMeSchema, body);
    if (!['scheduled', 'live'].includes(doc.state))
      throw new AppError('CONFLICT', 'This broadcast is over or was cancelled');
    await this.rateLimit.consume('live_vote', ctx.userId);
    const on = event.isHost || r.going;
    await this.setPerson(ctx, net, doc, {
      ...(event.isHost ? {} : { going: r.going }),
      remindMinutes: on ? r.remindMinutes : null,
      calendar: on && r.calendar,
    });
    return this.one(ctx, id);
  }

  // ─── going live from a plan ───────────────────────────────────────────────

  /** The plan a new broadcast belongs to; only whoever may host it. */
  async forStart(net: ScopedDb, userId: string, id: string, mayHostRoom: string | null) {
    const e = await net.live_events.findOne({ _id: id });
    if (!e || (e.hostId !== userId && (!e.roomId || e.roomId !== mayHostRoom)))
      throw notFound('Planned broadcast');
    if (e.state !== 'scheduled') throw new AppError('CONFLICT', 'It has started or is over');
    return {
      event: e,
      set: {
        eventId: e._id,
        registeredOnly: e.registration,
        invitedUserIds: e.guestIds.filter((g) => g !== userId),
        // Its own copy, so either can be deleted.
        ...(e.coverKey
          ? {
              coverKey: await this.live.savePicture(
                e.tenantId,
                e._id,
                (await this.live.readPicture(e.coverKey)).data,
              ),
            }
          : {}),
      } satisfies Partial<LiveSessionDoc>,
    };
  }

  /** On air: the guests are asked on screen, whoever registered is told. */
  async started(net: ScopedDb, l: LiveSessionDoc): Promise<string[]> {
    const e = await net.live_events.findOneAndUpdate(
      { _id: l.eventId!, state: 'scheduled' },
      { $set: { state: 'live', liveId: l._id } },
      { returnDocument: 'after' },
    );
    if (!e) return [];
    await this.stopReminders(e);
    for (const g of e.guestIds.filter((x) => x !== l.hostId)) {
      await this.stage.markInvited(net, l, g, null);
      await this.live.notify(l, [g], l.hostId, 'live_guest_invite', 'Invites you on screen');
    }
    return (await this.going(net, e._id)).filter((p) => p.going).map((p) => p.userId);
  }
  async ended(net: ScopedDb, l: LiveSessionDoc) {
    if (l.eventId)
      await net.live_events.updateOne(
        { _id: l.eventId, liveId: l._id },
        { $set: { state: 'done' } },
      );
  }

  async sweep(net: ScopedDb, now: Date): Promise<void> {
    const due = await net.live_event_people
      .find({ remindAt: { $lte: now, $gt: new Date(0) } }, { limit: 200 })
      .toArray();
    const byEvent = new Map<string, string[]>();
    for (const p of due) {
      const r = await net.live_event_people.updateOne({ _id: p._id, remindAt: p.remindAt! }, {
        $unset: { remindAt: '' },
      } as never);
      if (r.modifiedCount) byEvent.set(p.eventId, [...(byEvent.get(p.eventId) ?? []), p.userId]);
    }
    for (const [id, to] of byEvent) {
      const e = await net.live_events.findOne({ _id: id, state: 'scheduled' });
      if (!e) continue;
      const left = Math.max(0, Math.round((e.startsAt.getTime() - now.getTime()) / MINUTE));
      const when =
        left >= 60 * 24
          ? 'Live tomorrow'
          : left >= 60
            ? `Live in ${Math.round(left / 60)} h`
            : left
              ? `Live in ${left} min`
              : 'Starts now';
      await this.live.notify(e, to, e.hostId, 'live_reminder', when);
    }
    const missed = new Date(now.getTime() - LIVE_EVENT_LATE_MINUTES * MINUTE);
    for (const e of await net.live_events
      .find({ state: 'scheduled', startsAt: { $lte: missed } }, { limit: 50 })
      .toArray())
      await net.live_events.updateOne(
        { _id: e._id, state: 'scheduled' },
        { $set: { state: 'missed' } },
      );
  }
}
