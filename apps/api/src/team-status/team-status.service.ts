import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import {
  TEAM_FAVOURITES_MAX,
  readNotificationPrefs,
  toneFor,
  type OnlineAlertEvent,
  type SetTeamFavouriteRequest,
  type TeamMember,
  type TeamStatusResponse,
} from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import type { UserDoc } from '../database/documents.js';
import { REDIS } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PresenceService, type PresenceBase } from '../presence/presence.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { isDnd, statusOf } from '../auth/auth.service.js';

/** At most this many "online now" pop-ups per person per window, however many people sign in. */
export const ONLINE_ALERT_CAP = 6;
const CAP_WINDOW_S = 10 * 60;
/** Biggest team listed in one answer. */
const TEAM_MAX = 5000;

const pairKey = (t: string, viewer: string, user: string) => `online-alert:${t}:${viewer}:${user}`;
const capKey = (t: string, viewer: string) => `online-alert-cap:${t}:${viewer}`;

/** Users collection field holding the people you starred in Team status. */
type WithFavourites = UserDoc & { teamFavourites?: string[] };

/**
 * Team status (docs/team-status.md): everyone you work with and their live presence, plus the
 * "X is online now" pop-ups. Presence privacy and blocks are applied by PresenceService.
 */
@Injectable()
export class TeamStatusService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('TeamStatusService');
  private stop: (() => void) | null = null;

  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly realtime: RealtimePublisher,
    private readonly network: NetworkTenant,
    private readonly presence: PresenceService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    this.stop = this.presence.onCameOnline((tenantId, user, base, reason) =>
      this.alert(tenantId, user, base, reason),
    );
  }

  onApplicationShutdown() {
    this.stop?.();
  }

  // ---------- the list ----------

  async list(ctx: TenantContext): Promise<TeamStatusResponse> {
    const t = this.db.for(ctx.tenantId);
    const isNetwork = await this.network.isNetwork(ctx.tenantId);
    const me = (await t.users.findOne({ _id: ctx.userId })) as WithFavourites | null;
    const favourites = me?.teamFavourites ?? [];
    let people: UserDoc[];
    let guests = new Set<string>();
    const headline = new Map<string, string>();
    if (isNetwork) {
      // Your connections, minus anyone blocked either way.
      const [conns, blocks] = await Promise.all([
        t.network_connections
          .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: TEAM_MAX })
          .toArray(),
        t.network_blocks
          .find(
            { $or: [{ userId: ctx.userId }, { blockedUserId: ctx.userId }] },
            { projection: { userId: 1, blockedUserId: 1 } },
          )
          .toArray(),
      ]);
      const blocked = new Set(
        blocks.map((b) => (b.userId === ctx.userId ? b.blockedUserId : b.userId)),
      );
      const ids = conns.map((c) => c.otherUserId).filter((id) => !blocked.has(id));
      const [users, profiles] = await Promise.all([
        t.users.find({ _id: { $in: ids }, status: 'active' }).toArray(),
        t.network_profiles
          .find(
            { userId: { $in: ids }, suspendedAt: { $in: [null, undefined] } },
            { projection: { userId: 1, headline: 1 } },
          )
          .toArray(),
      ]);
      const live = new Set(profiles.map((p) => p.userId));
      for (const p of profiles) if (p.headline) headline.set(p.userId, p.headline);
      people = users.filter((u) => live.has(u._id));
    } else {
      const [users, g] = await Promise.all([
        t.users.find({ status: 'active', _id: { $ne: ctx.userId } }, { limit: TEAM_MAX }).toArray(),
        t.memberships.find({ role: 'guest' }, { projection: { userId: 1 } }).toArray(),
      ]);
      people = users;
      guests = new Set(g.map((x) => x.userId));
    }
    const views = await this.presence.viewsFor(
      ctx,
      people.map((u) => u._id),
    );
    const fav = new Set(favourites);
    const members: TeamMember[] = [];
    for (const u of people) {
      const view = views.get(u._id);
      if (!view) continue;
      const s = statusOf(u);
      members.push({
        userId: u._id,
        displayName: u.displayName,
        avatarUrl: u.avatarKey
          ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
          : (u.linkedAvatarUrl ?? null),
        title: headline.get(u._id) ?? u.headline ?? u.title ?? null,
        department: isNetwork ? null : (u.department ?? null),
        statusEmoji: s?.emoji ?? null,
        statusText: s?.text ?? null,
        guest: guests.has(u._id),
        favourite: fav.has(u._id),
        presence: view,
      });
    }
    const tenant = isNetwork ? null : await this.db.tenants.findOne({ _id: ctx.tenantId });
    return {
      scope: isNetwork ? 'connections' : 'workspace',
      name: tenant?.name ?? 'SampConnect Network',
      members,
      favourites: favourites.filter((id) => members.some((m) => m.userId === id)),
    };
  }

  async setFavourite(ctx: TenantContext, req: SetTeamFavouriteRequest): Promise<string[]> {
    const t = this.db.for(ctx.tenantId);
    if (req.userId === ctx.userId) return this.favouritesOf(ctx);
    if (req.favourite) {
      const me = (await t.users.findOne(
        { _id: ctx.userId },
        { projection: { teamFavourites: 1 } },
      )) as WithFavourites | null;
      if ((me?.teamFavourites?.length ?? 0) < TEAM_FAVOURITES_MAX)
        await t.users.updateOne({ _id: ctx.userId }, {
          $addToSet: { teamFavourites: req.userId },
        } as never);
    } else {
      await t.users.updateOne({ _id: ctx.userId }, {
        $pull: { teamFavourites: req.userId },
      } as never);
    }
    const favourites = await this.favouritesOf(ctx);
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'team-status:favourites', { favourites });
    return favourites;
  }

  private async favouritesOf(ctx: TenantContext): Promise<string[]> {
    const me = (await this.db
      .for(ctx.tenantId)
      .users.findOne(
        { _id: ctx.userId },
        { projection: { teamFavourites: 1 } },
      )) as WithFavourites | null;
    return me?.teamFavourites ?? [];
  }

  // ---------- "X is online now" ----------

  /**
   * Someone signed in or came back after a long Away. Tell the people who want to know:
   * `online` category on, "everyone" or starred them, allowed to see their badge, not blocked,
   * not in do not disturb or a call (unless the person is one of their priority people), and
   * not already told within their cooldown. Open apps get a pop-up; push only if turned on.
   */
  async alert(tenantId: string, user: UserDoc, _base: PresenceBase, reason: 'login' | 'back') {
    const t = this.db.for(tenantId);
    const isNetwork = await this.network.isNetwork(tenantId);
    // Who could care: network = connections; organization = members (not the person).
    let candidates: string[];
    if (isNetwork) {
      candidates = (
        await t.network_connections
          .find({ userId: user._id }, { projection: { otherUserId: 1 }, limit: TEAM_MAX })
          .toArray()
      ).map((c) => c.otherUserId);
    } else {
      candidates = (
        await t.users
          .find(
            { status: 'active', _id: { $ne: user._id } },
            { projection: { _id: 1 }, limit: 20000 },
          )
          .toArray()
      ).map((u) => u._id);
    }
    if (candidates.length === 0) return;
    const visible = await this.presence.canSeeOnline(tenantId, user._id, candidates);
    if (visible.size === 0) return;
    const viewers = (await t.users
      .find(
        { _id: { $in: [...visible] }, status: 'active' },
        {
          projection: {
            _id: 1,
            tenantId: 1,
            notificationPrefs: 1,
            teamFavourites: 1,
            userStatus: 1,
            dndSchedule: 1,
            presenceSettings: 1,
            lastSeenAt: 1,
          },
        },
      )
      .toArray()) as WithFavourites[];
    const wanted = viewers
      .map((v) => ({ v, prefs: readNotificationPrefs(v.notificationPrefs) }))
      .filter(
        ({ v, prefs }) =>
          (prefs.categories.online.inApp || prefs.categories.online.push) &&
          (prefs.onlineAlerts.who === 'everyone' || (v.teamFavourites ?? []).includes(user._id)),
      );
    if (wanted.length === 0) return;
    const bases = new Map(
      (
        await this.presence.bases(
          tenantId,
          wanted.map((w) => w.v),
          isNetwork,
        )
      ).map((b) => [b.userId, b]),
    );
    const now = new Date();
    const space: OnlineAlertEvent['space'] = isNetwork ? 'network' : 'work';
    const avatarUrl = user.avatarKey
      ? `/v1/avatars/${user.tenantId}/${user.avatarKey}`
      : (user.linkedAvatarUrl ?? null);
    const pushTo: string[] = [];
    for (const { v, prefs } of wanted) {
      const vb = bases.get(v._id);
      const priority = prefs.priorityUserIds.includes(user._id);
      if (!priority && (isDnd(v, now) || vb?.inCall)) continue;
      const online = !!vb && vb.status !== 'offline';
      const viaPopup = online && prefs.categories.online.inApp && prefs.popups;
      const viaPush = !online && prefs.categories.online.push;
      if (!viaPopup && !viaPush) continue;
      // Once per pair per cooldown, and a cap per viewer so a busy morning isn't a flood.
      const ok = await this.redis.set(
        pairKey(tenantId, v._id, user._id),
        '1',
        'EX',
        prefs.onlineAlerts.cooldownMinutes * 60,
        'NX',
      );
      if (ok !== 'OK') continue;
      const n = await this.redis
        .multi()
        .incr(capKey(tenantId, v._id))
        .expire(capKey(tenantId, v._id), CAP_WINDOW_S, 'NX')
        .exec();
      if (Number(n?.[0]?.[1] ?? 0) > ONLINE_ALERT_CAP && !priority) continue;
      if (viaPush) {
        pushTo.push(v._id);
        continue;
      }
      const event: OnlineAlertEvent = {
        alertId: randomUUID(),
        userId: user._id,
        displayName: user.displayName,
        avatarUrl,
        title: user.title ?? null,
        reason,
        sound: toneFor(prefs, 'online'),
        space,
        at: now.toISOString(),
      };
      this.realtime.toUser(tenantId, v._id, 'presence:online', event);
    }
    if (pushTo.length)
      await this.notifications
        .pushToUsers(
          tenantId,
          pushTo,
          `${user.displayName} is online now`,
          reason === 'login' ? 'Just signed in. Say hello?' : 'Back and available. Say hello?',
          { type: 'presence.online', userId: user._id, actorId: user._id },
          { actorId: user._id },
        )
        .catch((e: Error) => this.logger.debug(`online push failed: ${e.message}`));
  }
}
