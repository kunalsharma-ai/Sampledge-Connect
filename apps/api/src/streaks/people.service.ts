import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  DEFAULT_STREAK_PREFS,
  OVERALL,
  lookAt,
  maySeeAchievements,
  onBoard,
  rulesFor,
  streakDayFor,
  streakPrefsWith,
  type AchievementPerson,
  type AudienceFacts,
  type BreakWindow,
  type StreakPrefs,
  type StreakStatus,
} from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import type { NetworkProfileDoc, RewardProfileDoc, StreakDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { MASK_TTL_S, PlayerMask, maskKey } from '../games-hub/match-mask.js';
import { REDIS } from '../redis/redis.module.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { toPerson } from '../network/discovery-index.js';
import { EngagementService } from './engagement.service.js';

/** Who streaks belong to: the network identity when linked, else the work account. */
export interface Owner {
  tenantId: string;
  userId: string;
}
export const ownerKey = (o: Owner) => `${o.tenantId}:${o.userId}`;
export const ownerFrom = (key: string): Owner => {
  const [tenantId, userId] = key.split(':') as [string, string];
  return { tenantId, userId };
};

type RewardFacts = Pick<
  RewardProfileDoc,
  | 'userId'
  | 'xp'
  | 'level'
  | 'badges'
  | 'prefs'
  | 'tz'
  | 'breakFrom'
  | 'breakUntil'
  | 'tzDays'
  | 'suspended'
>;

/** One person as boards, the feed and profiles need them, read in batches. */
export interface PersonCard {
  key: string;
  owner: Owner;
  name: string;
  avatarUrl: string | null;
  handle: string | null;
  /**
   * On the Network: the name strangers see on boards and in the feed (docs/rankings.md → Names).
   * Null when everybody may see the real one.
   */
  player: string | null;
  /** Their account in an organization, when they have one. */
  home: Owner | null;
  privateAccount: boolean;
  /** Exists outside their organization. */
  social: boolean;
  /** The account is suspended or gone. */
  gone: boolean;
  /** Their organization lets achievements be seen outside it. */
  outside: boolean;
  /** Null before their first counted action. */
  reward: RewardFacts | null;
  prefs: StreakPrefs;
  /** The SampConnect streak. */
  streak: { current: number; longest: number; status: StreakStatus };
}

/** What a viewer may see, loaded once per request. */
export interface Viewer {
  key: string;
  owner: Owner;
  ctx: Pick<TenantContext, 'tenantId' | 'userId'>;
  /** Looking from the Connect side. */
  network: boolean;
  /** Their organization; null for personal accounts and guests. */
  home: string | null;
  /** Network ids. */
  connected: Set<string>;
  follows: Set<string>;
  /** Blocked by them, or they blocked the viewer. */
  hidden: Set<string>;
  /** Opened by their own account id, so the viewer already sees who they are. */
  named: Set<string>;
}

/** Everyone a person can be connected to is read at most this far. */
const MAX_CIRCLE = 5000;

/**
 * People on StreakSphere, boards and achievement profiles (docs/streaks.md → Who sees what):
 * one batch read for their public facts and one rule for who may see whom.
 */
@Injectable()
export class StreakPeople {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly engagement: EngagementService,
    @Inject(APP_CONFIG) cfg: AppConfig,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    this.mask = new PlayerMask(cfg);
  }
  private readonly mask: PlayerMask;

  /** Someone's choices, with the Console's default for what they never chose. */
  prefsOf(p: Pick<RewardProfileDoc, 'prefs'> | null): StreakPrefs {
    return streakPrefsWith(DEFAULT_STREAK_PREFS, this.engagement.current().social, p?.prefs);
  }

  breakOf(
    p: Pick<RewardProfileDoc, 'tz' | 'breakFrom' | 'breakUntil' | 'tzDays'>,
  ): BreakWindow | null {
    const days = [...this.engagement.excusedDays(p.tz), ...(p.tzDays ?? [])];
    const on = p.breakFrom && p.breakUntil;
    if (!on && !days.length) return null;
    return { from: on ? p.breakFrom! : '', until: on ? p.breakUntil! : '', days };
  }

  /** A streak as it stands today, without changing anything. */
  live(
    d: StreakDoc,
    p: Pick<RewardProfileDoc, 'tz' | 'breakFrom' | 'breakUntil' | 'tzDays'> | null,
  ) {
    const cfg = this.engagement.current();
    const tz = p?.tz ?? 'UTC';
    const day = streakDayFor(new Date(), tz, d.current > 0 ? d.lastDay : null, cfg.day.graceHour);
    const count = d.todayDay === day ? d.todayCount : 0;
    return lookAt(d, day, p ? this.breakOf(p) : null, count, rulesFor(cfg, d.kind));
  }

  /** The viewer: who they are connected to, follow, and who is hidden from them. */
  async viewer(ctx: TenantContext, owner: Owner): Promise<Viewer> {
    await this.engagement.config();
    const netId = await this.network.id();
    const network = ctx.tenantId === netId;
    const v: Viewer = {
      key: ownerKey(owner),
      owner,
      ctx,
      network,
      home: null,
      connected: new Set(),
      follows: new Set(),
      hidden: new Set(),
      named: new Set(),
    };
    if (owner.tenantId === netId) {
      const net = await this.network.scoped();
      const [profile, connections, follows, blocks] = await Promise.all([
        network
          ? net.network_profiles.findOne(
              { userId: owner.userId },
              { projection: { homeTenantId: 1, homeUserId: 1 } },
            )
          : null,
        net.network_connections
          .find({ userId: owner.userId }, { projection: { otherUserId: 1 }, limit: MAX_CIRCLE })
          .toArray(),
        net.network_follows
          .find(
            { followerId: owner.userId, targetType: 'user' },
            { projection: { targetId: 1 }, limit: MAX_CIRCLE },
          )
          .toArray(),
        net.network_blocks
          .find(
            { $or: [{ userId: owner.userId }, { blockedUserId: owner.userId }] },
            { projection: { userId: 1, blockedUserId: 1 } },
          )
          .toArray(),
      ]);
      for (const c of connections) v.connected.add(c.otherUserId);
      for (const f of follows) v.follows.add(f.targetId);
      for (const b of blocks) v.hidden.add(b.userId === owner.userId ? b.blockedUserId : b.userId);
      if (profile?.homeTenantId && profile.homeUserId)
        v.home = await this.homeOf({ tenantId: profile.homeTenantId, userId: profile.homeUserId });
    }
    if (!network) v.home = ctx.role === 'guest' ? null : ctx.tenantId;
    return v;
  }

  /** The organization of a work account. Guests are not colleagues. */
  private async homeOf(o: Owner): Promise<string | null> {
    const m = await this.db
      .for(o.tenantId)
      .memberships.findOne({ userId: o.userId }, { projection: { role: 1 } });
    return m && m.role !== 'guest' ? o.tenantId : null;
  }

  /** People's public facts by owner key. Three small reads per account space. */
  async cards(keys: string[]): Promise<Map<string, PersonCard>> {
    await this.engagement.config();
    const out = new Map<string, PersonCard>();
    const netId = await this.network.id();
    const byTenant = new Map<string, string[]>();
    for (const k of new Set(keys)) {
      const o = ownerFrom(k);
      const list = byTenant.get(o.tenantId);
      if (list) list.push(o.userId);
      else byTenant.set(o.tenantId, [o.userId]);
    }
    await Promise.all(
      [...byTenant].map(async ([tenantId, ids]) => {
        const t = this.db.for(tenantId);
        const [rewards, streaks, profiles, users, games] = await Promise.all([
          t.reward_profiles
            .find(
              { userId: { $in: ids } },
              {
                projection: {
                  userId: 1,
                  xp: 1,
                  level: 1,
                  badges: 1,
                  prefs: 1,
                  tz: 1,
                  breakFrom: 1,
                  breakUntil: 1,
                  tzDays: 1,
                  suspended: 1,
                },
              },
            )
            .toArray(),
          t.streaks.find({ userId: { $in: ids }, kind: OVERALL }).toArray(),
          tenantId === netId
            ? t.network_profiles
                .find(
                  { userId: { $in: ids } },
                  {
                    projection: {
                      userId: 1,
                      displayName: 1,
                      avatarUrl: 1,
                      handle: 1,
                      homeTenantId: 1,
                      homeUserId: 1,
                      privacy: 1,
                      discovery: 1,
                      suspendedAt: 1,
                      colleaguesOnly: 1,
                    },
                  },
                )
                .toArray()
            : ([] as NetworkProfileDoc[]),
          tenantId === netId
            ? []
            : t.users
                .find(
                  { _id: { $in: ids } },
                  {
                    projection: {
                      displayName: 1,
                      avatarKey: 1,
                      linkedAvatarUrl: 1,
                      status: 1,
                    },
                  },
                )
                .toArray(),
          tenantId === netId
            ? t.game_prefs
                .find(
                  {
                    userId: { $in: ids },
                    $or: [{ gamerKey: { $gt: '' } }, { 'prefs.realName': true }],
                  },
                  { projection: { userId: 1, gamerName: 1, 'prefs.realName': 1 } },
                )
                .toArray()
            : [],
        ]);
        const gameOf = new Map(games.map((g) => [g.userId, g]));
        const rewardOf = new Map(rewards.map((r) => [r.userId, r]));
        const streakOf = new Map(streaks.map((s) => [s.userId, s]));
        const add = (
          userId: string,
          who: Pick<
            PersonCard,
            'name' | 'avatarUrl' | 'handle' | 'home' | 'privateAccount' | 'social' | 'gone'
          >,
        ) => {
          const owner = { tenantId, userId };
          const reward = rewardOf.get(userId) ?? null;
          const s = streakOf.get(userId);
          const look = s ? this.live(s, reward) : null;
          out.set(ownerKey(owner), {
            ...who,
            key: ownerKey(owner),
            owner,
            player:
              tenantId !== netId || gameOf.get(userId)?.prefs?.realName
                ? null
                : (gameOf.get(userId)?.gamerName ?? this.mask.madeUp(userId).name),
            outside: true,
            reward,
            prefs: this.prefsOf(reward),
            streak: {
              current: look?.current ?? 0,
              longest: s?.longest ?? 0,
              status: look?.status ?? 'none',
            },
          });
        };
        for (const p of profiles)
          add(p.userId, {
            name: toPerson(p).displayName,
            avatarUrl: toPerson(p).avatarUrl ?? null,
            handle: p.handle ?? null,
            home:
              p.homeTenantId && p.homeUserId
                ? { tenantId: p.homeTenantId, userId: p.homeUserId }
                : null,
            privateAccount: !!p.privacy?.privateAccount,
            social: !p.colleaguesOnly,
            gone: !!p.suspendedAt,
          });
        for (const u of users)
          add(u._id, {
            name: u.displayName,
            avatarUrl: u.avatarKey
              ? `/v1/avatars/${tenantId}/${u.avatarKey}`
              : (u.linkedAvatarUrl ?? null),
            handle: null,
            home: { tenantId, userId: u._id },
            privateAccount: false,
            social: false,
            gone: u.status !== 'active',
          });
      }),
    );
    // Each organization decides whether its people are seen outside it. Guests don't belong to it.
    const homes = new Map<string, PersonCard[]>();
    for (const c of out.values())
      if (c.home) homes.set(c.home.tenantId, [...(homes.get(c.home.tenantId) ?? []), c]);
    await Promise.all(
      [...homes].map(async ([tenantId, list]) => {
        const [company, guests] = await Promise.all([
          this.engagement.companyOf(tenantId),
          this.db
            .for(tenantId)
            .memberships.find(
              { userId: { $in: list.map((c) => c.home!.userId) }, role: 'guest' },
              { projection: { userId: 1 } },
            )
            .toArray(),
        ]);
        const guest = new Set(guests.map((g) => g.userId));
        for (const c of list) {
          c.outside = company.outside;
          if (guest.has(c.home!.userId)) c.home = null;
        }
      }),
    );
    return out;
  }

  async card(o: Owner): Promise<PersonCard | null> {
    return (await this.cards([ownerKey(o)])).get(ownerKey(o)) ?? null;
  }

  facts(v: Viewer, c: PersonCard): AudienceFacts {
    const id = c.owner.userId;
    return {
      self: v.key === c.key,
      blocked: c.gone || v.hidden.has(id),
      connected: v.connected.has(id),
      colleague: !!v.home && c.home?.tenantId === v.home,
      follows: v.follows.has(id),
      privateAccount: c.privateAccount,
      social: c.social,
      outside: c.outside,
    };
  }

  /** May the viewer see this person's achievements right now? */
  maySee(v: Viewer, c: PersonCard): boolean {
    if (v.key === c.key) return true;
    if (!this.engagement.current().social.visible) return false;
    return maySeeAchievements(c.prefs.visibility, this.facts(v, c));
  }

  /** On a board: as they chose, never while rewards are paused for artificial activity. */
  listed(v: Viewer, c: PersonCard, everyone: boolean): boolean {
    if (!onBoard(c.prefs, everyone)) return false;
    return v.key === c.key || (!c.reward?.suspended && this.maySee(v, c));
  }

  /** May the viewer react, comment or challenge? */
  mayInteract(v: Viewer, c: PersonCard): boolean {
    if (v.key === c.key || !this.maySee(v, c)) return false;
    if (c.prefs.interactions === 'nobody') return false;
    const f = this.facts(v, c);
    return c.prefs.interactions === 'everyone' || f.connected || f.colleague;
  }

  /** Does this viewer see only the player? People who know each other see their names. */
  stranger(v: Viewer, c: PersonCard): boolean {
    if (!c.player || v.key === c.key || v.named.has(c.key)) return false;
    const f = this.facts(v, c);
    return !f.connected && !f.colleague;
  }

  /** An id that means this person only to one viewer; it can be opened for two days. */
  private masked(tenantId: string, viewer: string, id: string): string {
    const out = this.mask.id(viewer, id);
    const key = maskKey(tenantId, viewer);
    void this.redis
      .multi()
      .hset(key, out, id)
      .expire(key, MASK_TTL_S)
      .exec()
      .catch(() => undefined);
    return out;
  }

  /** Who somebody is in a notification to `to`: the same rule as on the boards. */
  async asSeenBy(
    c: PersonCard,
    to: Owner,
  ): Promise<{ userId: string; displayName: string; avatarUrl: string | null }> {
    const real = { userId: c.owner.userId, displayName: c.name, avatarUrl: c.avatarUrl };
    if (!c.player) return real;
    const card = await this.card(to);
    const v = await this.viewer({ ...to, role: 'member' } as TenantContext, to);
    if (c.home && card?.home?.tenantId === c.home.tenantId) return real;
    if (!this.stranger(v, c)) return real;
    return {
      userId: this.masked(to.tenantId, to.userId, c.owner.userId),
      displayName: c.player,
      avatarUrl: null,
    };
  }

  /** The person with an id this viewer can open (see `AchievementPerson.userId`). */
  person(v: Viewer, c: PersonCard): AchievementPerson {
    if (this.stranger(v, c))
      return {
        userId: this.masked(v.ctx.tenantId, v.ctx.userId, c.owner.userId),
        name: c.player!,
        avatarUrl: null,
        handle: null,
        me: false,
        outside: true,
      };
    const me = v.key === c.key;
    const colleague = !!v.home && c.home?.tenantId === v.home;
    const here = me
      ? v.ctx.userId
      : v.network
        ? c.owner.tenantId === v.ctx.tenantId
          ? c.owner.userId
          : null
        : colleague
          ? c.home!.userId
          : null;
    return {
      userId: here ?? c.owner.userId,
      name: c.name,
      avatarUrl: c.avatarUrl,
      handle: c.handle,
      me,
      outside: here === null,
    };
  }

  /**
   * Which of these people may see the target's achievements: the same rule as `maySee`, the
   * other way round, for telling many people about one achievement.
   */
  async audience(target: PersonCard, viewers: string[]): Promise<string[]> {
    if (!viewers.length || !this.engagement.current().social.visible) return [];
    const netId = await this.network.id();
    const net = await this.network.scoped();
    const ids = viewers
      .map(ownerFrom)
      .filter((o) => o.tenantId === netId)
      .map((o) => o.userId);
    const id = target.owner.userId;
    const onNet = target.owner.tenantId === netId;
    const [connections, follows, blocks, profiles] = onNet
      ? await Promise.all([
          net.network_connections
            .find({ userId: id, otherUserId: { $in: ids } }, { projection: { otherUserId: 1 } })
            .toArray(),
          net.network_follows
            .find(
              { targetType: 'user', targetId: id, followerId: { $in: ids } },
              { projection: { followerId: 1 } },
            )
            .toArray(),
          net.network_blocks.find({ $or: [{ userId: id }, { blockedUserId: id }] }).toArray(),
          net.network_profiles
            .find({ userId: { $in: ids } }, { projection: { userId: 1, homeTenantId: 1 } })
            .toArray(),
        ])
      : [[], [], [], []];
    const connected = new Set(connections.map((c) => c.otherUserId));
    const following = new Set(follows.map((f) => f.followerId));
    const hidden = new Set(blocks.map((b) => (b.userId === id ? b.blockedUserId : b.userId)));
    const home = new Map(profiles.map((p) => [p.userId, p.homeTenantId]));
    return viewers.filter((k) => {
      const o = ownerFrom(k);
      const org = o.tenantId === netId ? home.get(o.userId) : o.tenantId;
      return maySeeAchievements(target.prefs.visibility, {
        self: k === target.key,
        blocked: target.gone || hidden.has(o.userId),
        connected: connected.has(o.userId),
        colleague: !!org && org === target.home?.tenantId,
        follows: following.has(o.userId),
        privateAccount: target.privateAccount,
        social: target.social,
        outside: target.outside,
      });
    });
  }
}
