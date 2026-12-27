import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  CreateLiveRoomSchema,
  LIVE_EVENT_LATE_MINUTES,
  LIVE_MOD_RIGHT_IDS,
  LIVE_ROOMS_MAX,
  LiveRoomModeratorSchema,
  LiveRoomPostSchema,
  UpdateLiveRoomSchema,
  calendyDate,
  calendyInstant,
  type LiveCommunityRoom,
  type LivePast,
  type LiveRoomPostPage,
  type LiveRoomTimes,
} from '@sampledge/contracts';
import { MongoServerError } from 'mongodb';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { LiveRoomDoc, LiveSessionDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { LiveEventsService } from './live-events.service.js';
import { LiveRecordingsService } from './live-recordings.service.js';
import { LiveSettingsService } from './live-settings.service.js';
import { LiveStageService } from './live-stage.service.js';
import { LiveService, type Eyes } from './live.service.js';

const MINUTE = 60_000;
const DAY = 86_400_000;
const isTwice = (e: unknown) => e instanceof MongoServerError && e.code === 11000;
const asLive = (r: LiveRoomDoc) => ({
  hostId: r.ownerId,
  audience: r.audience,
  groupId: null,
  invitedUserIds: r.moderators.map((m) => m.userId),
  homeTenantId: r.homeTenantId,
});

/** The first time of the week after `from`, in the room's own time zone. */
export function nextRoomTime(t: LiveRoomTimes, from: Date): Date {
  for (let i = 0; i <= 8; i++) {
    const date = calendyDate(new Date(from.getTime() + i * DAY), t.timeZone);
    const at = calendyInstant(date, t.time, t.timeZone);
    if (at > from && t.weekdays.includes(new Date(`${date}T00:00:00Z`).getUTCDay())) return at;
  }
  throw new Error('no weekday');
}

/**
 * Community rooms: a place for a topic with its own sessions, moderators, followers and
 * discussion (docs/vibelive.md → Community rooms). Joins the plans to the broadcasts too.
 */
@Injectable()
export class LiveRoomsService implements OnModuleInit {
  constructor(
    private readonly live: LiveService,
    private readonly stage: LiveStageService,
    private readonly events: LiveEventsService,
    private readonly recordings: LiveRecordingsService,
    private readonly network: NetworkService,
    private readonly settings: LiveSettingsService,
    private readonly rateLimit: RateLimitService,
    private readonly safety: SafetyService,
  ) {}

  onModuleInit() {
    const h = this.live.hooks;
    h.plan = (net, userId, req) => this.plan(net, userId, req);
    h.started = (net, l) => this.started(net, l);
    const { ended } = h;
    h.ended = async (net, l) => {
      await ended?.(net, l);
      await this.events.ended(net, l);
    };
    h.sweep = async (net, now) => {
      await this.events.sweep(net, now);
      await this.recordings.sweep(net, now);
      for (const r of await net.live_rooms
        .find({ planAt: { $lte: now, $gt: new Date(0) } }, { limit: 50 })
        .toArray())
        await this.planNext(net, r);
    };
    h.erase = async (net, l) => {
      await net.live_questions.deleteMany({ liveId: l._id });
      await net.live_polls.deleteMany({ liveId: l._id });
      await net.live_votes.deleteMany({ liveId: l._id });
      for (const r of await net.live_replays.find({ liveId: l._id }).toArray())
        await this.recordings.erase(net, r);
    };
    h.forget = async (net, userId) => {
      for (const e of await net.live_events.find({ hostId: userId }).toArray()) {
        await this.events.cancel(net, e);
        await this.events.erase(net, e);
      }
      for (const r of await net.live_rooms.find({ ownerId: userId }).toArray())
        await this.erase(net, r);
    };
  }

  // ─── broadcasts of a plan or a room ───────────────────────────────────────

  private mayHost(r: LiveRoomDoc, userId: string) {
    return r.ownerId === userId || r.moderators.some((m) => m.userId === userId);
  }

  private async plan(
    net: ScopedDb,
    userId: string,
    req: { eventId: string | null; roomId: string | null },
  ): Promise<Partial<LiveSessionDoc>> {
    const id =
      req.roomId ??
      (req.eventId ? (await net.live_events.findOne({ _id: req.eventId }))?.roomId : null);
    const room = id ? await net.live_rooms.findOne({ _id: id }) : null;
    if (id && (!room || !this.mayHost(room, userId))) throw notFound('Room');
    const planned = req.eventId
      ? (await this.events.forStart(net, userId, req.eventId, room?._id ?? null)).set
      : null;
    if (!room) return planned ?? {};
    const helpers = [
      { userId: room.ownerId, rights: [...LIVE_MOD_RIGHT_IDS] },
      ...room.moderators,
    ].filter((m) => m.userId !== userId);
    return {
      ...planned,
      roomId: room._id,
      moderators: helpers,
      invitedUserIds: [...(planned?.invitedUserIds ?? []), ...helpers.map((m) => m.userId)],
    };
  }

  /** Who else hears that it began: registered for it, or following the room. */
  private async started(net: ScopedDb, l: LiveSessionDoc): Promise<string[]> {
    const ids = new Set(l.eventId ? await this.events.started(net, l) : []);
    if (l.roomId)
      for (const p of await net.live_room_people
        .find({ roomId: l.roomId }, { projection: { userId: 1 }, limit: 1000 })
        .toArray())
        ids.add(p.userId);
    ids.delete(l.hostId);
    if (!ids.size) return [];
    // Only those who may watch: the circle of a limited broadcast is told anyway.
    if (l.audience !== 'public') {
      const circle = new Set(await this.live.circle(net, l));
      return [...ids].filter((id) => circle.has(id));
    }
    const [host, hidden] = await Promise.all([
      this.network.requireProfile(l.hostId),
      this.network.hiddenFor(l.hostId),
    ]);
    if (host.privacy.privateAccount) return [];
    return [...ids].filter((id) => !hidden.has(id));
  }

  // ─── rooms ────────────────────────────────────────────────────────────────

  private async assertOn(ctx: TenantContext) {
    const a = await this.live.enterSection(ctx);
    const s = await this.settings.get();
    if (!s.enabled || !s.rooms || !(await this.live.allowed(ctx, a.me, 'live.schedule')))
      throw forbidden('Community rooms aren’t available for your account');
    return { ...a, s };
  }

  async seen(net: ScopedDb, rows: LiveRoomDoc[], e: Eyes): Promise<LiveCommunityRoom[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r._id);
    const [owners, mine, next, now, done] = await Promise.all([
      net.network_profiles.find({ userId: { $in: rows.map((r) => r.ownerId) } }).toArray(),
      net.live_room_people.find({ roomId: { $in: ids }, userId: e.userId }).toArray(),
      this.events.upcoming(net, e, { roomId: { $in: ids }, state: 'scheduled' }),
      net.live_sessions.find({ roomId: { $in: ids }, state: 'live' } as never).toArray(),
      net.live_sessions
        .aggregate<{ _id: string; n: number }>([
          { $match: { roomId: { $in: ids }, state: 'ended', startedAt: { $ne: null } } },
          { $group: { _id: '$roomId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const hosts = now.length
      ? await net.network_profiles.find({ userId: { $in: now.map((l) => l.hostId) } }).toArray()
      : [];
    const out: LiveCommunityRoom[] = [];
    for (const r of rows) {
      const owner = owners.find((o) => o.userId === r.ownerId);
      if (!owner || !this.live.mayWatch(asLive(r), owner, e)) continue;
      out.push({
        roomId: r._id,
        name: r.name,
        description: r.description,
        category: r.category,
        language: r.language,
        audience: r.audience,
        owner: toPerson(owner),
        isOwner: r.ownerId === e.userId,
        mayHost: this.mayHost(r, e.userId),
        moderators: await this.stage.moderatorsOf(net, r.moderators),
        times: r.times,
        followers: r.followers,
        following: mine.some((m) => m.roomId === r._id),
        next: next.find((x) => x.room?.roomId === r._id) ?? null,
        liveId:
          now.find(
            (l) =>
              l.roomId === r._id &&
              this.live.mayWatch(
                l,
                hosts.find((h) => h.userId === l.hostId),
                e,
              ),
          )?._id ?? null,
        sessions: done.find((d) => d._id === r._id)?.n ?? 0,
      });
    }
    return out;
  }

  private async access(ctx: TenantContext, id: string) {
    const { net, me } = await this.live.enterSection(ctx);
    const doc = await net.live_rooms.findOne({ _id: id });
    const eyes = await this.live.eyes(net, me);
    const [room] = doc ? await this.seen(net, [doc], eyes) : [];
    if (!doc || !room) throw notFound('Room');
    return { net, me, doc, room, eyes };
  }
  async one(ctx: TenantContext, id: string): Promise<LiveCommunityRoom> {
    return (await this.access(ctx, id)).room;
  }

  /** Yours and the ones you follow first, then the most followed. */
  async list(ctx: TenantContext): Promise<{ rooms: LiveCommunityRoom[] }> {
    const { net, me } = await this.live.enterSection(ctx);
    const followed = (await net.live_room_people.find({ userId: ctx.userId }).toArray()).map(
      (p) => p.roomId,
    );
    const [mine, popular, eyes] = await Promise.all([
      net.live_rooms
        .find({
          $or: [
            { ownerId: ctx.userId },
            { 'moderators.userId': ctx.userId },
            { _id: { $in: followed } },
          ],
        } as never)
        .toArray(),
      net.live_rooms.find({}, { sort: { followers: -1 }, limit: 100 }).toArray(),
      this.live.eyes(net, me),
    ]);
    const first = new Set(mine.map((r) => r._id));
    return {
      rooms: await this.seen(net, [...mine, ...popular.filter((r) => !first.has(r._id))], eyes),
    };
  }

  async create(ctx: TenantContext, body: unknown): Promise<LiveCommunityRoom> {
    const { net, me, s } = await this.assertOn(ctx);
    const r = parse(CreateLiveRoomSchema, body);
    const key = { ownerId: ctx.userId, clientRoomId: r.clientRoomId };
    const again = await net.live_rooms.findOne(key);
    if (again) return this.one(ctx, again._id);
    await this.rateLimit.consume('live_plan', ctx.userId);
    if ((await net.live_rooms.countDocuments({ ownerId: ctx.userId })) >= LIVE_ROOMS_MAX)
      throw new AppError('CONFLICT', `You can have ${LIVE_ROOMS_MAX} rooms`);
    if (!(await this.live.audiencesFor(ctx, me, s)).includes(r.audience))
      throw forbidden('You can’t broadcast to this audience');
    await this.safety.check(ctx, { surface: 'post', texts: [r.name, r.description ?? ''] });
    let doc: LiveRoomDoc;
    try {
      doc = await net.live_rooms.insertOne({
        ...key,
        name: r.name,
        description: r.description ?? '',
        category: r.category,
        language: r.language ?? 'en',
        audience: r.audience,
        homeTenantId: me.homeTenantId ?? null,
        times: r.times ?? null,
        moderators: [],
        followers: 0,
        createdAt: new Date(),
      });
    } catch (e) {
      if (!isTwice(e)) throw e;
      return this.create(ctx, body);
    }
    await this.planNext(net, doc);
    return this.one(ctx, doc._id);
  }

  private async own(ctx: TenantContext, id: string) {
    const a = await this.assertOn(ctx);
    const r = await a.net.live_rooms.findOne({ _id: id, ownerId: ctx.userId });
    if (!r) throw notFound('Room');
    return { ...a, r };
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<LiveCommunityRoom> {
    const { net, me, s, r } = await this.own(ctx, id);
    const set = parse(UpdateLiveRoomSchema, body);
    if (set.audience && !(await this.live.audiencesFor(ctx, me, s)).includes(set.audience))
      throw forbidden('You can’t broadcast to this audience');
    if (set.name || set.description)
      await this.safety.check(ctx, {
        surface: 'post',
        texts: [set.name ?? '', set.description ?? ''],
      });
    await net.live_rooms.updateOne({ _id: id }, { $set: set });
    const next = { ...r, ...set };
    if (JSON.stringify(next.times) !== JSON.stringify(r.times)) {
      await this.cancelPlanned(net, id);
      await this.planNext(net, next);
    } else
      // The session already planned says the same as its room.
      await this.live.raw
        .collection('live_events')
        .updateMany({ tenantId: r.tenantId, roomId: id, state: 'scheduled' } as never, {
          $set: {
            title: next.name,
            description: next.description,
            category: next.category,
            language: next.language,
            audience: next.audience,
          },
        });
    return this.one(ctx, id);
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    const r = await net.live_rooms.findOne({ _id: id, ownerId: ctx.userId });
    if (r) await this.erase(net, r);
  }
  private async erase(net: ScopedDb, r: LiveRoomDoc) {
    await this.cancelPlanned(net, r._id);
    await net.live_room_people.deleteMany({ roomId: r._id });
    await net.live_room_posts.deleteMany({ roomId: r._id });
    await net.live_rooms.deleteMany({ _id: r._id });
  }
  private async cancelPlanned(net: ScopedDb, roomId: string) {
    for (const e of await net.live_events.find({ roomId, state: 'scheduled' }).toArray())
      await this.events.cancel(net, e);
  }

  /** One weekly session is planned at a time; the next one once its time is over. */
  private async planNext(net: ScopedDb, r: LiveRoomDoc) {
    if (!r.times || !(await this.settings.get()).rooms) {
      await net.live_rooms.updateOne({ _id: r._id }, { $unset: { planAt: '' } } as never);
      return;
    }
    const at = nextRoomTime(r.times, new Date());
    try {
      await this.events.insert(net, {
        hostId: r.ownerId,
        // The same session is never planned twice.
        clientEventId: `room:${r._id}:${at.getTime()}`,
        title: r.name,
        description: r.description,
        category: r.category,
        language: r.language,
        audience: r.audience,
        groupId: null,
        invitedUserIds: [],
        homeTenantId: r.homeTenantId,
        startsAt: at,
        timeZone: r.times.timeZone,
        minutes: r.times.minutes,
        registration: false,
        guestIds: [],
        roomId: r._id,
      });
    } catch (e) {
      if (!isTwice(e)) throw e;
      await this.live.raw.collection('live_events').updateOne(
        // The times were changed and changed back.
        { tenantId: r.tenantId, roomId: r._id, startsAt: at, state: 'cancelled' } as never,
        { $set: { state: 'scheduled', minutes: r.times.minutes, timeZone: r.times.timeZone } },
      );
    }
    await net.live_rooms.updateOne(
      { _id: r._id },
      {
        $set: {
          planAt: new Date(
            at.getTime() + Math.min(r.times.minutes, LIVE_EVENT_LATE_MINUTES) * MINUTE,
          ),
        },
      },
    );
  }

  async follow(ctx: TenantContext, id: string, on: boolean): Promise<LiveCommunityRoom> {
    const { net, room } = await this.access(ctx, id);
    if (room.isOwner) throw new AppError('VALIDATION_FAILED', 'This is your own room');
    const key = { roomId: id, userId: ctx.userId };
    const n = on
      ? (
          await net.live_room_people.updateOne(
            key,
            { $setOnInsert: { at: new Date() } },
            { upsert: true },
          )
        ).upsertedCount
      : -(await net.live_room_people.deleteMany(key)).deletedCount;
    if (n) await net.live_rooms.updateOne({ _id: id }, { $inc: { followers: n } });
    return this.one(ctx, id);
  }

  async setModerator(ctx: TenantContext, id: string, userId: string, body: unknown) {
    const { net, r } = await this.own(ctx, id);
    const { rights } = parse(LiveRoomModeratorSchema, body);
    if (userId === ctx.userId) throw new AppError('VALIDATION_FAILED', 'That’s you');
    const had = r.moderators.some((m) => m.userId === userId);
    if (rights.length && !had) await this.live.invitable(net, ctx.userId, [userId]);
    await net.live_rooms.updateOne(
      { _id: id },
      {
        $set: {
          moderators: [
            ...r.moderators.filter((m) => m.userId !== userId),
            ...(rights.length ? [{ userId, rights: [...new Set(rights)] }] : []),
          ],
        },
      },
    );
    if (rights.length && !had)
      await this.live.notify(
        { ...r, title: r.name },
        [userId],
        ctx.userId,
        'live_moderator',
        'Made you a moderator of a room',
      );
    return this.one(ctx, id);
  }

  // ─── discussion ───────────────────────────────────────────────────────────

  async posts(ctx: TenantContext, id: string, before?: string): Promise<LiveRoomPostPage> {
    const { net, doc, eyes } = await this.access(ctx, id);
    const rows = await net.live_room_posts
      .find(
        {
          roomId: id,
          userId: { $nin: [...eyes.hidden] },
          ...(before ? { _id: { $lt: before } } : {}),
        } as never,
        { sort: { _id: -1 }, limit: 31 },
      )
      .toArray();
    const people = await net.network_profiles
      .find({ userId: { $in: rows.map((r) => r.userId) } })
      .toArray();
    const manages =
      doc.ownerId === ctx.userId ||
      doc.moderators.some((m) => m.userId === ctx.userId && m.rights.includes('comments'));
    return {
      posts: rows.slice(0, 30).flatMap((r) => {
        const p = people.find((x) => x.userId === r.userId);
        return p
          ? [
              {
                postId: r._id,
                author: toPerson(p),
                text: r.text,
                createdAt: r.createdAt.toISOString(),
                canDelete: manages || r.userId === ctx.userId,
              },
            ]
          : [];
      }),
      next: rows.length > 30 ? rows[29]!._id : null,
    };
  }

  async post(ctx: TenantContext, id: string, body: unknown): Promise<LiveRoomPostPage> {
    const { net } = await this.access(ctx, id);
    const r = parse(LiveRoomPostSchema, body);
    await this.rateLimit.consume('live_plan', ctx.userId);
    await this.safety.check(ctx, { surface: 'comment', texts: [r.text] });
    try {
      await net.live_room_posts.insertOne({
        roomId: id,
        userId: ctx.userId,
        clientPostId: r.clientPostId,
        text: r.text,
        createdAt: new Date(),
      });
    } catch (e) {
      if (!isTwice(e)) throw e;
    }
    return this.posts(ctx, id);
  }

  async removePost(ctx: TenantContext, id: string, postId: string): Promise<void> {
    const { net, doc } = await this.access(ctx, id);
    const p = await net.live_room_posts.findOne({ _id: postId, roomId: id });
    if (!p) return;
    const manages =
      doc.ownerId === ctx.userId ||
      doc.moderators.some((m) => m.userId === ctx.userId && m.rights.includes('comments'));
    if (!manages && p.userId !== ctx.userId) throw forbidden();
    await net.live_room_posts.deleteMany({ _id: postId });
  }

  // ─── what was on ──────────────────────────────────────────────────────────

  async past(ctx: TenantContext, id: string): Promise<{ items: LivePast[] }> {
    const { net, eyes } = await this.access(ctx, id);
    const rows = await net.live_sessions
      .find({ roomId: id, state: 'ended' } as never, { sort: { startedAt: -1 }, limit: 50 })
      .toArray();
    return { items: await this.pastSeen(net, rows, eyes) };
  }
  async pastSeen(net: ScopedDb, rows: LiveSessionDoc[], e: Eyes): Promise<LivePast[]> {
    if (!rows.length) return [];
    const [hosts, docs] = await Promise.all([
      net.network_profiles.find({ userId: { $in: rows.map((r) => r.hostId) } }).toArray(),
      net.live_replays.find({ liveId: { $in: rows.map((r) => r._id) }, state: 'ready' }).toArray(),
    ]);
    const replays = await this.recordings.seen(net, docs, e);
    return rows.flatMap((l) => {
      const host = hosts.find((h) => h.userId === l.hostId);
      if (!host || !l.startedAt || !this.live.mayWatch(l, host, e)) return [];
      return [
        {
          liveId: l._id,
          host: toPerson(host),
          title: l.title,
          category: l.category,
          startedAt: l.startedAt.toISOString(),
          durationSeconds: Math.round(
            ((l.endedAt ?? new Date()).getTime() - l.startedAt.getTime()) / 1000,
          ),
          hasCover: !!l.coverKey,
          replayId: replays.find((r) => r.liveId === l._id)?.replayId ?? null,
        },
      ];
    });
  }
}
