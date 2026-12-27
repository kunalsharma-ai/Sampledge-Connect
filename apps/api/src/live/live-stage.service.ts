import { Injectable, Logger } from '@nestjs/common';
import {
  LiveInviteSchema,
  LiveLayoutSchema,
  LiveModeratorSchema,
  LiveStageActionSchema,
  LiveStageJoinSchema,
  type LiveJoin,
  type LiveModerator,
  type LiveStageQueue,
  type LiveView,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { LiveSessionDoc, LiveStageDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { LiveService } from './live.service.js';

const TOKEN_SECONDS = 600;
const sources = (s: Pick<LiveStageDoc, 'mic' | 'cam' | 'screen'>) => [
  ...(s.mic ? (['microphone'] as const) : []),
  ...(s.cam ? (['camera'] as const) : []),
  ...(s.screen ? (['screen_share', 'screen_share_audio'] as const) : []),
];

/**
 * Who is on screen with the host, and who helps run the broadcast (docs/vibelive.md → On screen
 * together). Nobody sends a picture without a place here: the media server's ticket is made from
 * it, and somebody without one is taken out of the room.
 */
@Injectable()
export class LiveStageService {
  private readonly log = new Logger('VibeLiveStage');

  constructor(
    private readonly live: LiveService,
    private readonly network: NetworkService,
    private readonly rateLimit: RateLimitService,
  ) {}

  // ─── moderators ───────────────────────────────────────────────────────────

  async moderators(ctx: TenantContext, liveId: string): Promise<{ moderators: LiveModerator[] }> {
    const { net, live } = await this.live.asHost(ctx, liveId);
    return { moderators: await this.moderatorsOf(net, live.moderators) };
  }
  async moderatorsOf(net: ScopedDb, list: LiveSessionDoc['moderators']): Promise<LiveModerator[]> {
    if (!list.length) return [];
    const people = await net.network_profiles
      .find({ userId: { $in: list.map((m) => m.userId) } })
      .toArray();
    return list.flatMap((m) => {
      const p = people.find((x) => x.userId === m.userId);
      return p ? [{ person: toPerson(p), rights: m.rights }] : [];
    });
  }

  async setModerator(ctx: TenantContext, liveId: string, userId: string, body: unknown) {
    const { net, live } = await this.live.asHostOnAir(ctx, liveId);
    const { rights } = parse(LiveModeratorSchema, body);
    if (userId === ctx.userId) throw new AppError('VALIDATION_FAILED', 'That’s you');
    const had = live.moderators.some((m) => m.userId === userId);
    if (rights.length && !had) await this.reachable(net, live, userId);
    await net.live_sessions.updateOne({ _id: liveId }, { $pull: { moderators: { userId } } });
    if (rights.length)
      await net.live_sessions.updateOne({ _id: liveId }, {
        $push: { moderators: { userId, rights } },
        // They must be able to open it, whoever it is for.
        $addToSet: { invitedUserIds: userId },
      } as never);
    await this.live.tellStatus(net, liveId);
    await this.live.tellMe(net, liveId, userId);
    if (rights.length && !had)
      await this.live.notify(live, [userId], ctx.userId, 'live_moderator', 'Made you a moderator');
    return this.moderators(ctx, liveId);
  }

  /** Watching now, or somebody the host knows: never a stranger who has nothing to do with it. */
  private async reachable(net: ScopedDb, live: LiveSessionDoc, userId: string) {
    const v = await net.live_viewers.findOne({ liveId: live._id, userId });
    if (v?.removed) throw new AppError('CONFLICT', 'Let them back in first');
    if ((await this.network.hiddenFor(live.hostId)).has(userId)) throw notFound('Person');
    if (!v?.online) await this.live.invitable(net, live.hostId, [userId]);
  }

  // ─── coming on screen ─────────────────────────────────────────────────────

  private assertGuests(l: LiveSessionDoc) {
    if (l.state !== 'live') throw new AppError('CONFLICT', 'This broadcast isn’t on air');
    if (!l.maxGuests) throw forbidden('Guests aren’t available in this broadcast');
  }

  /** A viewer asks to join on screen, or takes it back. */
  async ask(ctx: TenantContext, liveId: string, on: boolean): Promise<LiveView> {
    const { net, live, isHost, mine } = await this.live.access(ctx, liveId);
    this.assertGuests(live);
    if (isHost) throw new AppError('VALIDATION_FAILED', 'That’s you');
    if (on) {
      if (!live.allow.guestRequests) throw forbidden('The host isn’t taking requests');
      if (mine?.mutedUntil && mine.mutedUntil > new Date())
        throw forbidden('The host stopped your comments for now');
      await this.rateLimit.consume('live_ask', ctx.userId);
    }
    const now = new Date();
    const changed = await net.live_viewers.updateOne(
      { liveId, userId: ctx.userId, guest: { $in: on ? [null, 'none'] : ['asked'] } } as never,
      { $set: { guest: on ? 'asked' : 'none', guestAt: now } },
    );
    if (on && !changed.matchedCount && !mine)
      throw new AppError('CONFLICT', 'Watch the broadcast first');
    if (changed.modifiedCount) {
      this.live.tellLists(live, 'guests');
      await this.live.tellMe(net, liveId, ctx.userId);
      if (on)
        await this.live.notify(
          live,
          [live.hostId],
          ctx.userId,
          'live_guest_request',
          'Asks to join you',
        );
    }
    return this.live.view(ctx, liveId);
  }

  async queue(ctx: TenantContext, liveId: string): Promise<LiveStageQueue> {
    const { net, live } = await this.live.managing(ctx, liveId, 'guests');
    const rows = await net.live_viewers
      .find(
        { liveId, guest: { $in: ['asked', 'invited'] }, removed: false },
        { sort: { guestAt: 1 }, limit: 100 },
      )
      .toArray();
    const people = new Map(
      (
        await net.network_profiles.find({ userId: { $in: rows.map((r) => r.userId) } }).toArray()
      ).map((p) => [p.userId, toPerson(p)]),
    );
    const list = (state: string) =>
      rows.flatMap((r) => {
        const person = people.get(r.userId);
        return r.guest === state && person
          ? [{ person, at: (r.guestAt ?? r.firstAt).toISOString() }]
          : [];
      });
    return {
      asked: list('asked'),
      invited: list('invited'),
      places: Math.max(0, live.maxGuests - live.stage.length),
    };
  }

  /** `seconds`: the Audience Spotlight, on screen for that long. They still say yes themselves. */
  async invite(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveStageQueue> {
    const { net, live } = await this.live.managing(ctx, liveId, 'guests');
    this.assertGuests(live);
    const { userId, seconds } = parse(LiveInviteSchema, body);
    if (userId === live.hostId || live.stage.some((s) => s.userId === userId))
      throw new AppError('CONFLICT', 'They are on screen already');
    await this.reachable(net, live, userId);
    await this.rateLimit.consume('live_ask', ctx.userId);
    await this.markInvited(net, live, userId, seconds);
    await this.live.notify(
      live,
      [userId],
      live.hostId,
      'live_guest_invite',
      'Invites you on screen',
    );
    return this.queue(ctx, liveId);
  }
  async markInvited(net: ScopedDb, live: LiveSessionDoc, userId: string, seconds: number | null) {
    const now = new Date();
    const set = { guest: 'invited' as const, guestAt: now, spotlightSeconds: seconds };
    await net.live_viewers.updateOne(
      { liveId: live._id, userId },
      { $set: set, $setOnInsert: this.live.newViewer(now) } as never,
      { upsert: true },
    );
    await net.live_sessions.updateOne({ _id: live._id }, {
      $addToSet: { invitedUserIds: userId },
    } as never);
    this.live.tellLists(live, 'guests');
    await this.live.tellMe(net, live._id, userId);
  }

  /** "No, thank you" to an invitation. */
  async decline(ctx: TenantContext, liveId: string): Promise<LiveView> {
    const { net, live } = await this.live.access(ctx, liveId);
    await net.live_viewers.updateOne(
      { liveId, userId: ctx.userId, guest: 'invited' },
      { $set: { guest: 'none', spotlightSeconds: null } },
    );
    this.live.tellLists(live, 'guests');
    await this.live.tellMe(net, liveId, ctx.userId);
    return this.live.view(ctx, liveId);
  }

  /** Takes the place and gives the ticket to send picture and sound; again after a drop. */
  async join(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveJoin> {
    const { net, live, mine } = await this.live.access(ctx, liveId);
    this.assertGuests(live);
    const { consent } = parse(LiveStageJoinSchema, body ?? {});
    let place = live.stage.find((s) => s.userId === ctx.userId);
    if (!place && mine?.guest !== 'invited')
      throw forbidden('The host has to let you on screen first');
    if (live.recording && !consent && !place?.consent)
      throw new AppError(
        'CONFLICT',
        'This broadcast is being recorded. Agree to be recorded to join.',
        { consent: true },
      );
    await this.rateLimit.consume('live_join', ctx.userId);
    const lk = await this.live.requireMedia();
    if (!place) {
      const now = new Date();
      place = {
        userId: ctx.userId,
        cohost: false,
        mic: true,
        cam: true,
        screen: false,
        at: now,
        until: mine!.spotlightSeconds
          ? new Date(now.getTime() + mine!.spotlightSeconds * 1000)
          : null,
        consent,
      };
      const r = await net.live_sessions.updateOne(
        {
          _id: liveId,
          state: 'live',
          'stage.userId': { $ne: ctx.userId },
          // A recording may have been asked for in the meantime.
          ...(consent ? {} : { recording: null }),
          // Room for one more, checked in the same step.
          [`stage.${live.maxGuests - 1}`]: { $exists: false },
        } as never,
        {
          $push: { stage: place },
          ...(place.until ? { $set: { layout: 'focus', focusUserId: ctx.userId } } : {}),
        } as never,
      );
      if (!r.modifiedCount) throw new AppError('CONFLICT', 'The screen is full right now');
      await net.live_viewers.updateOne(
        { liveId, userId: ctx.userId },
        { $set: { guest: 'on', wasGuest: true, lastAt: now } },
      );
      this.live.tellLists(live, 'guests');
      await this.live.tellStatus(net, liveId);
      await this.live.tellMe(net, liveId, ctx.userId);
      this.live.countSoon(net, liveId);
    } else if (consent && !place.consent) await this.consent(ctx, liveId, true);
    const t = await lk.token({
      identity: ctx.userId,
      ttlSeconds: TOKEN_SECONDS,
      grant: {
        room: live.room,
        roomJoin: true,
        canPublish: sources(place).length > 0,
        canPublishSources: [...sources(place)],
        canPublishData: false,
        canSubscribe: true,
        canUpdateOwnMetadata: false,
      },
    });
    return {
      live: await this.live.view(ctx, liveId),
      join: { url: lk.settings.publicUrl, token: t.token, expiresAt: t.expiresAt.toISOString() },
    };
  }

  async leave(ctx: TenantContext, liveId: string): Promise<LiveView> {
    const { net, live } = await this.live.access(ctx, liveId);
    await this.live.offStage(net, live, ctx.userId);
    return this.live.view(ctx, liveId);
  }

  /** What the host, co-hosts and guest moderators do about somebody. */
  async act(ctx: TenantContext, liveId: string, userId: string, body: unknown) {
    const { net, live, isHost } = await this.live.managing(ctx, liveId, 'guests');
    const req = parse(LiveStageActionSchema, body);
    if (req.action === 'accept') {
      const r = await net.live_viewers.findOne({ liveId, userId, guest: 'asked', removed: false });
      if (!r) throw new AppError('CONFLICT', 'They no longer ask to join');
      await this.markInvited(net, live, userId, null);
      await this.live.notify(
        live,
        [userId],
        live.hostId,
        'live_guest_invite',
        'You can come on screen',
      );
    } else if (req.action === 'reject') {
      await net.live_viewers.updateOne(
        { liveId, userId, guest: { $in: ['asked', 'invited'] } },
        { $set: { guest: 'none', spotlightSeconds: null } },
      );
      this.live.tellLists(live, 'guests');
      await this.live.tellMe(net, liveId, userId);
    } else {
      const place = live.stage.find((s) => s.userId === userId);
      if (!place) throw notFound('Guest');
      if (!isHost && (place.cohost || req.cohost !== undefined))
        throw forbidden('Only the host can do this');
      if (req.action === 'remove') await this.live.offStage(net, live, userId);
      else await this.setPlace(ctx, net, live, place, req);
    }
    return this.queue(ctx, liveId);
  }

  private async setPlace(
    ctx: TenantContext,
    net: ScopedDb,
    live: LiveSessionDoc,
    place: LiveStageDoc,
    req: { mic?: boolean; cam?: boolean; screen?: boolean; cohost?: boolean },
  ) {
    if (req.screen && !(await this.live.view(ctx, live._id)).can.screen)
      throw forbidden('Sharing screens is switched off');
    const next = {
      mic: req.mic ?? place.mic,
      cam: req.cam ?? place.cam,
      screen: req.screen ?? place.screen,
      cohost: req.cohost ?? place.cohost,
    };
    await net.live_sessions.updateOne(
      { _id: live._id, 'stage.userId': place.userId } as never,
      {
        $set: Object.fromEntries(Object.entries(next).map(([k, v]) => [`stage.$.${k}`, v])),
      } as never,
    );
    const media = (['mic', 'cam', 'screen'] as const).some((k) => next[k] !== place[k]);
    if (media)
      // The media server drops what is no longer allowed, whatever the guest's app does.
      try {
        const lk = await this.live.requireMedia();
        await lk.updatePermission(live.room, place.userId, {
          canPublishSources: [...sources(next)],
          data: false,
        });
      } catch (e) {
        await net.live_sessions.updateOne(
          { _id: live._id, 'stage.userId': place.userId } as never,
          { $set: { 'stage.$': place } } as never,
        );
        this.log.warn(`permission of a guest in ${live._id}: ${String(e)}`);
        throw new AppError('UNAVAILABLE', 'The video server can’t be reached. Try again.');
      }
    await this.live.tellStatus(net, live._id);
    await this.live.tellMe(net, live._id, place.userId);
  }

  async layout(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveView> {
    const { net, live } = await this.live.running(ctx, liveId);
    const { layout, focusUserId } = parse(LiveLayoutSchema, body);
    const focus = layout === 'focus' && focusUserId !== live.hostId ? focusUserId : null;
    if (focus && !live.stage.some((s) => s.userId === focus)) throw notFound('Guest');
    await net.live_sessions.updateOne({ _id: liveId }, { $set: { layout, focusUserId: focus } });
    await this.live.tellStatus(net, liveId);
    return this.live.view(ctx, liveId);
  }

  /** What a guest says to being recorded. Set by the recordings service. */
  onConsent: ((net: ScopedDb, liveId: string) => Promise<void>) | null = null;
  async consent(ctx: TenantContext, liveId: string, yes: boolean): Promise<LiveView> {
    const { net, live } = await this.live.access(ctx, liveId);
    if (!live.stage.some((s) => s.userId === ctx.userId)) throw forbidden();
    await net.live_sessions.updateOne(
      { _id: liveId, 'stage.userId': ctx.userId } as never,
      {
        $set: { 'stage.$.consent': yes },
        ...(live.recording
          ? { [yes ? '$pull' : '$addToSet']: { 'recording.refused': ctx.userId } }
          : {}),
      } as never,
    );
    await this.live.tellMe(net, liveId, ctx.userId);
    await this.onConsent?.(net, liveId);
    await this.live.tellStatus(net, liveId);
    return this.live.view(ctx, liveId);
  }
}
