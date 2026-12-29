import { Injectable } from '@nestjs/common';
import {
  LiveBellSchema,
  LiveDoorAnswerSchema,
  LiveInvitePeopleSchema,
  type LiveBell,
  type LiveDoor,
  type LiveDoorQueue,
  type LiveView,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { LiveService } from './live.service.js';

const requestKey = (liveId: string, from: string) => `live_watch_request:${liveId}:${from}`;

/**
 * The door of a broadcast (docs/vibelive.md → Asking to watch): people it isn't for ask to come
 * in and the host decides, invitations while on air, and the bell of one broadcaster.
 */
@Injectable()
export class LiveDoorService {
  constructor(
    private readonly live: LiveService,
    private readonly network: NetworkService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
  ) {}

  /** A broadcast this person may ask about. Anything else is "not found", as everywhere. */
  private async at(ctx: TenantContext, liveId: string) {
    const { net, me } = await this.live.enterSection(ctx);
    const live = await net.live_sessions.findOne({ _id: liveId, state: 'live' });
    const host = live && (await this.network.profileOf(live.hostId));
    const eyes = await this.live.eyes(net, me);
    if (!live || !host || !this.live.mayKnock(live, host, eyes)) throw notFound('Broadcast');
    const mine = await net.live_viewers.findOne({ liveId, userId: ctx.userId });
    if (mine?.removed) throw notFound('Broadcast');
    return { net, live, host, mine };
  }

  async look(ctx: TenantContext, liveId: string): Promise<LiveDoor> {
    const { live, host, mine } = await this.at(ctx, liveId);
    return this.live.toDoor(live, host, mine);
  }

  async ask(ctx: TenantContext, liveId: string, on: boolean): Promise<LiveDoor> {
    const { net, live, host, mine } = await this.at(ctx, liveId);
    const state = mine?.door ?? 'none';
    if (state === 'declined') throw forbidden('The host said no for this broadcast');
    if (on !== (state === 'asked')) {
      if (on) await this.rateLimit.consume('live_ask', ctx.userId);
      const now = new Date();
      await net.live_viewers.updateOne(
        { liveId, userId: ctx.userId },
        {
          $set: { door: on ? 'asked' : 'none', doorAt: now },
          $setOnInsert: this.live.newViewer(now),
        } as never,
        { upsert: true },
      );
      this.live.tellLists(live, 'door');
      if (on)
        await this.live.notify(
          live,
          [live.hostId],
          ctx.userId,
          'live_watch_request',
          'Asks to watch your broadcast',
        );
      else await this.answered(live.tenantId, liveId, ctx.userId, 'Taken back');
    }
    return this.live.toDoor(
      live,
      host,
      await net.live_viewers.findOne({ liveId, userId: ctx.userId }),
    );
  }
  private answered(tenantId: string, liveId: string, from: string, label: string) {
    return this.notifications.markGameDone(tenantId, requestKey(liveId, from), null, label);
  }

  async queue(ctx: TenantContext, liveId: string): Promise<LiveDoorQueue> {
    const { net } = await this.live.managing(ctx, liveId, 'viewers');
    const rows = await net.live_viewers
      .find({ liveId, door: 'asked', removed: false }, { sort: { doorAt: 1 }, limit: 100 })
      .toArray();
    const people = new Map(
      (
        await net.network_profiles.find({ userId: { $in: rows.map((r) => r.userId) } }).toArray()
      ).map((p) => [p.userId, toPerson(p)]),
    );
    return {
      asked: rows.flatMap((r) => {
        const person = people.get(r.userId);
        return person ? [{ person, at: (r.doorAt ?? r.firstAt).toISOString() }] : [];
      }),
    };
  }

  async answer(ctx: TenantContext, liveId: string, userId: string, body: unknown) {
    const { net, live } = await this.live.managing(ctx, liveId, 'viewers');
    const { accept } = parse(LiveDoorAnswerSchema, body);
    const r = await net.live_viewers.updateOne(
      { liveId, userId, door: 'asked' },
      { $set: { door: accept ? 'in' : 'declined', doorAt: new Date() } },
    );
    if (r.modifiedCount) {
      if (accept)
        await net.live_sessions.updateOne({ _id: liveId }, {
          $addToSet: { invitedUserIds: userId },
        } as never);
      this.realtime.toUser(live.tenantId, userId, 'live:you', {
        liveId,
        what: accept ? 'let_in' : 'declined',
        mutedUntil: null,
      });
      this.realtime.toUser(live.tenantId, userId, 'live:feed', { liveId });
      this.live.tellLists(live, 'door');
      await this.answered(live.tenantId, liveId, userId, accept ? 'Let in' : 'Not this time');
      // A "no" is only shown where they asked; it isn't pushed at them.
      if (accept)
        await this.live.notify(live, [userId], live.hostId, 'live_watch_accepted', 'Lets you in');
    }
    return this.queue(ctx, liveId);
  }

  /** More people for a broadcast that is on: they may watch it, whoever it is for. */
  async invite(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveView> {
    const { net, live } = await this.live.asHostOnAir(ctx, liveId);
    if (live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast isn’t on air');
    const { userIds } = parse(LiveInvitePeopleSchema, body);
    await this.rateLimit.consume('live_ask', ctx.userId);
    const ok = await this.live.invitable(net, ctx.userId, userIds);
    await net.live_sessions.updateOne({ _id: liveId }, {
      $addToSet: { invitedUserIds: { $each: ok } },
    } as never);
    await this.live.tellLiveInvite(live, ok);
    return this.live.view(ctx, liveId);
  }

  /** Whether you hear when this person goes live, whatever your general choice is. */
  async setBell(ctx: TenantContext, hostId: string, body: unknown): Promise<{ bell: LiveBell }> {
    const { net } = await this.live.enterSection(ctx);
    const { bell } = parse(LiveBellSchema, body);
    if (hostId === ctx.userId) throw new AppError('VALIDATION_FAILED', 'That’s you');
    await this.network.requireProfile(hostId);
    await net.live_creators.updateOne(
      { userId: ctx.userId },
      (bell === 'default'
        ? { $unset: { [`bells.${hostId}`]: '' } }
        : { $set: { [`bells.${hostId}`]: bell } }) as never,
      { upsert: true },
    );
    return { bell };
  }
}
