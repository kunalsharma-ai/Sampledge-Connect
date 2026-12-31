import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  MATCH_GONE_MS,
  gamerNameKey,
  playerIdOf,
  ALONE_MODES,
  BRAIN_SECTION,
  isAccount,
  winRateOfMatches,
  gameOpenIn,
  type GamePrefs,
  type OnlinePlayer,
  type OnlinePlayers,
  type PlayerState,
} from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkService } from '../network/network.service.js';
import { PresenceService } from '../presence/presence.service.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { GamesHubService } from './games-hub.service.js';
import { MASK_TTL_S } from './match-mask.js';
import { PlayerRanksService } from './player-ranks.service.js';
import { EngagementService } from '../streaks/engagement.service.js';
import { MatchPeople, type GameSection } from './match-people.js';

/** People looked at for one list, and how many of them are sent. */
const POOL = 500;
const SHOWN = 60;
const FOUND = 20;
const POOL_MS = 3_000;
/** Checked this many at a time: each asks the database a few things. */
const AT_ONCE = 25;
/** Ranks and results on the list are at most this old. */
const STANDING_MS = 60_000;
type Standing = NonNullable<OnlinePlayer['standing']>;

export interface OnlineOne {
  userId: string;
  sections: GameSection[];
  state: PlayerState;
  game: string | null;
  invites: GamePrefs['invites'];
  available: boolean;
  /** Belongs to an organization that may keep its people apart from others. */
  org: boolean;
  /** Keeps out of the leaderboards. */
  offBoards: boolean;
}

const keysOf = (tenantId: string, viewer: string) => `gm:keys:${tenantId}:${viewer}`;

/**
 * Who is online and can be played with (docs/multiplayer.md → Online players): everybody with the
 * app open who may meet others and doesn't hide. Real connections only; people see each other's
 * player name, never who they are.
 */
@Injectable()
export class MatchOnline {
  private pools = new Map<string, { at: number; list: Promise<OnlineOne[]> }>();
  private standings = new Map<string, { at: number; standing: Standing }>();

  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly people: MatchPeople,
    private readonly network: NetworkService,
    private readonly presence: PresenceService,
    private readonly ranks: PlayerRanksService,
    private readonly engagement: EngagementService,
    private readonly rateLimit: RateLimitService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  /** Everybody online here, the same for all viewers. */
  async pool(tenantId: string): Promise<OnlineOne[]> {
    if (this.cfg.NODE_ENV === 'test') return this.look(tenantId, await this.online(tenantId));
    const hit = this.pools.get(tenantId);
    if (hit && Date.now() - hit.at < POOL_MS) return hit.list;
    const list = this.online(tenantId).then((ids) => this.look(tenantId, ids));
    this.pools.set(tenantId, { at: Date.now(), list });
    list.catch(() => this.pools.delete(tenantId));
    return list;
  }

  private online(tenantId: string) {
    return this.presence.onlineIds(tenantId, POOL);
  }

  /** What these people are doing now; without those who hide or may not meet others. */
  async look(tenantId: string, ids: string[]): Promise<OnlineOne[]> {
    if (!ids.length) return [];
    const t = this.db.for(tenantId);
    const now = Date.now();
    const net = await this.people.isNetwork(tenantId);
    const users = await t.users.find({ _id: { $in: ids }, status: 'active' }).toArray();
    const [open, bases, prefs, rooms, seekers, profiles] = await Promise.all([
      this.presence.connected(tenantId, ids),
      this.presence.bases(tenantId, users, net),
      t.game_prefs
        .find({ userId: { $in: ids } }, { projection: { userId: 1, prefs: 1 } })
        .toArray(),
      t.game_rooms
        .find(
          {
            memberIds: { $in: ids },
            // Also a match both are just being brought into.
            $or: [{ status: 'active' }, { status: 'lobby', 'connect.until': { $gt: now } }],
            activityAt: { $gt: new Date(now - 10 * 60_000).toISOString() },
          } as never,
          { projection: { game: 1, members: 1 }, limit: 1000 },
        )
        .toArray(),
      t.game_seekers
        .find(
          { userId: { $in: ids }, state: { $in: ['waiting', 'claimed', 'offered'] } },
          { projection: { userId: 1, game: 1 } },
        )
        .toArray(),
      net
        ? t.network_profiles
            .find({ userId: { $in: ids } }, { projection: { userId: 1, homeTenantId: 1 } })
            .toArray()
        : [],
    ]);
    const playing = new Map<string, string>();
    for (const r of rooms)
      for (const m of r.members)
        if (
          m.status === 'joined' &&
          isAccount(m) &&
          m.seenAt &&
          now - Date.parse(m.seenAt) < MATCH_GONE_MS
        )
          playing.set(m.userId, r.game);
    const pref = new Map(prefs.map((p) => [p.userId, p.prefs]));
    const seek = new Map(seekers.map((s) => [s.userId, s.game]));
    const org = new Set(profiles.filter((p) => p.homeTenantId).map((p) => p.userId));
    const seen = bases.filter((b, i) => {
      // Somebody who chose that nobody sees them online is not on this list either.
      if (users[i]!.presenceSettings?.showOnline === 'nobody') return false;
      return !pref.get(b.userId)?.hidden;
    });
    const out: OnlineOne[] = [];
    for (let i = 0; i < seen.length; i += AT_ONCE) {
      const some = seen.slice(i, i + AT_ONCE);
      const sections = await Promise.all(some.map((b) => this.people.sections(tenantId, b.userId)));
      some.forEach((b, k) => {
        if (!sections[k]!.length) return;
        const p = pref.get(b.userId);
        const available = p?.available ?? true;
        const game = playing.get(b.userId);
        const state: PlayerState =
          // Also right after they closed it, while others still see them online for a moment.
          b.status === 'offline' || !open.has(b.userId)
            ? 'offline'
            : game
              ? 'playing'
              : seek.has(b.userId)
                ? 'searching'
                : !available || b.inCall || b.status === 'busy' || b.status === 'dnd'
                  ? 'busy'
                  : 'available';
        out.push({
          userId: b.userId,
          sections: sections[k]!,
          state,
          game: state === 'offline' ? null : (game ?? seek.get(b.userId) ?? null),
          invites: p?.invites ?? 'everyone',
          available,
          org: org.has(b.userId),
          offBoards: p?.leaderboards === false,
        });
      });
    }
    return out;
  }

  /** May this one be asked for a game by somebody who does (not) know them? */
  takes(p: OnlineOne, known: boolean): boolean {
    return (
      p.available &&
      p.state !== 'playing' &&
      p.state !== 'busy' &&
      (p.invites === 'everyone' || (p.invites === 'connections' && known))
    );
  }

  /** The people of a pool this viewer may see. */
  private async seenBy(ctx: TenantContext, pool: OnlineOne[]): Promise<OnlineOne[]> {
    const [mine, blocked, net] = await Promise.all([
      this.people.sections(ctx.tenantId, ctx.userId),
      this.people.blocked(ctx.tenantId, ctx.userId),
      this.people.isNetwork(ctx.tenantId),
    ]);
    const no = new Set([ctx.userId, ...blocked]);
    const list = pool.filter((p) => !no.has(p.userId) && p.sections.some((s) => mine.includes(s)));
    if (!net || !list.length) return list;
    const me = await this.db
      .for(ctx.tenantId)
      .network_profiles.findOne({ userId: ctx.userId }, { projection: { homeTenantId: 1 } });
    const may = await Promise.all(
      list.map((p) =>
        me?.homeTenantId || p.org ? this.network.mayMeet(ctx.userId, p.userId) : true,
      ),
    );
    return list.filter((_, i) => may[i]);
  }

  /**
   * The list of online players. With `q`: by player name, Player ID, and people you are connected
   * with by their real name, also those who are away. With `friends`: your connections first, all
   * of them.
   */
  async list(
    ctx: TenantContext,
    query: { section?: string; q?: string; friends?: string },
  ): Promise<OnlinePlayers> {
    await this.rateLimit.consume('game_match_beat', `${ctx.tenantId}:${ctx.userId}`);
    const mine = await this.people.assertMayMeet(ctx);
    const section = query.section === 'games' || query.section === 'brain' ? query.section : null;
    const q = typeof query.q === 'string' ? gamerNameKey(query.q).slice(0, 40) : '';
    const all = (await this.seenBy(ctx, await this.pool(ctx.tenantId))).filter(
      (p) => p.state !== 'offline' && (!section || p.sections.includes(section)),
    );
    const count = (s: PlayerState) => all.filter((p) => p.state === s).length;
    const order: PlayerState[] = ['searching', 'available', 'playing', 'busy', 'offline'];
    let show = [...all].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
    let cards = await this.people.cards(
      ctx.tenantId,
      (q ? show : show.slice(0, SHOWN)).map((p) => p.userId),
      null,
    );
    const names = new Map<string, string>();
    if (q || query.friends) {
      // By real name only people who know each other.
      for (const [u, n] of await this.friends(ctx)) names.set(u, n);
      const have = new Set(all.map((p) => p.userId));
      const met = q.length >= 2 ? await this.met(ctx) : [];
      const extra = [
        ...new Set([...(q.length >= 2 ? await this.byName(ctx, q) : []), ...names.keys(), ...met]),
      ].filter((u) => !have.has(u));
      const more = await this.people.cards(ctx.tenantId, q ? extra : [], null);
      const hit = (u: string) =>
        !q ||
        [cards.get(u)?.name ?? more.get(u)?.name, names.get(u)].some(
          (n) => n && gamerNameKey(n).includes(q),
        );
      const id = playerIdOf(query.q ?? '');
      const one = id
        ? await this.db
            .for(ctx.tenantId)
            .gaming_identities.findOne({ playerId: id }, { projection: { userId: 1 } })
        : null;
      const picked = extra.filter((u) => u !== one?.userId && hit(u)).slice(0, SHOWN);
      if (one && !have.has(one.userId)) picked.unshift(one.userId);
      const away = await this.seenBy(ctx, await this.look(ctx.tenantId, picked));
      const missing = away.map((p) => p.userId).filter((u) => !more.has(u));
      cards = new Map([
        ...cards,
        ...more,
        ...(await this.people.cards(ctx.tenantId, missing, null)),
        // The list of a page holds only the first cards.
        ...(await this.people.cards(
          ctx.tenantId,
          show.map((p) => p.userId).filter((u) => !cards.has(u)),
          null,
        )),
      ]);
      show = [...show.filter((p) => p.userId === one?.userId || hit(p.userId)), ...away];
      if (query.friends)
        show.sort((x, y) => Number(names.has(y.userId)) - Number(names.has(x.userId)));
    }
    show = show.slice(0, q ? FOUND : SHOWN);
    const ids = show.map((p) => p.userId);
    const [likes, known, standing] = await Promise.all([
      this.likes(ctx.tenantId, ids),
      this.knownOf(ctx, ids),
      this.standing(
        ctx.tenantId,
        show.filter((p) => !p.offBoards).map((p) => p.userId),
        section ?? 'games',
      ),
      this.keep(ctx, ids),
    ]);
    const visible = (g: string | null) => (g && gameOpenIn(mine, g) ? g : null);
    return {
      online: all.length,
      available: count('available'),
      searching: count('searching'),
      playing: count('playing'),
      busy: count('busy'),
      players: show.map((p): OnlinePlayer => {
        const c = cards.get(p.userId)!;
        return {
          key: this.games.mask.id(ctx.userId, p.userId),
          name: c.name,
          ...(names.has(p.userId) ? { friend: names.get(p.userId)! } : {}),
          avatar: c.avatar,
          state: p.state,
          game: visible(p.game),
          likes: (likes.get(p.userId) ?? []).filter((g) => visible(g)).slice(0, 3),
          standing: standing.get(p.userId) ?? null,
          open: this.takes(p, known.has(p.userId)),
        };
      }),
      serverNow: Date.now(),
    };
  }

  /** The people this one is connected with (a workspace: the colleagues), by real name. */
  private async friends(ctx: TenantContext): Promise<Map<string, string>> {
    const t = this.db.for(ctx.tenantId);
    const net = await this.people.isNetwork(ctx.tenantId);
    const ids = net
      ? (
          await t.network_connections
            .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: POOL })
            .toArray()
        ).map((c) => c.otherUserId)
      : null;
    const rows = await t.users
      .find(
        { status: 'active', ...(ids ? { _id: { $in: ids } } : {}) },
        { projection: { displayName: 1 }, limit: POOL },
      )
      .toArray();
    return new Map(
      rows.filter((u) => u._id !== ctx.userId && u.displayName).map((u) => [u._id, u.displayName]),
    );
  }

  /** Whom this one played with lately: also found by the name the app gave them. */
  private async met(ctx: TenantContext): Promise<string[]> {
    const rows = await this.db
      .for(ctx.tenantId)
      .game_meets.find({ users: ctx.userId } as never, { sort: { at: -1 }, limit: 200 })
      .toArray();
    return rows.flatMap((m) => m.users.filter((u) => u !== ctx.userId));
  }

  /** People who chose a player name that begins like this. */
  private async byName(ctx: TenantContext, q: string): Promise<string[]> {
    const rows = await this.db
      .for(ctx.tenantId)
      .game_prefs.find(
        { gamerKey: { $gte: q, $lt: `${q}\uffff` }, 'prefs.hidden': { $ne: true } } as never,
        { projection: { userId: 1 }, limit: FOUND },
      )
      .toArray();
    return rows.map((r) => r.userId);
  }

  /** Rank and results against people in one half, for the players on a list. */
  private async standing(
    tenantId: string,
    ids: string[],
    section: GameSection,
  ): Promise<Map<string, Standing>> {
    const key = (u: string) => `${tenantId}:${section}:${u}`;
    const now = Date.now();
    const out = new Map<string, Standing>();
    const ask: string[] = [];
    for (const u of ids) {
      const hit = this.standings.get(key(u));
      if (hit && now - hit.at < STANDING_MS && this.cfg.NODE_ENV !== 'test')
        out.set(u, hit.standing);
      else ask.push(u);
    }
    if (!ask.length) return out;
    const [ranks, cfg, rows] = await Promise.all([
      this.ranks.stored(tenantId, ask, section),
      this.engagement.config(),
      this.db
        .for(tenantId)
        .game_scores.aggregate<{ _id: string; played: number; wins: number; losses: number }>([
          {
            $match: {
              userId: { $in: ask },
              mode: { $nin: [...ALONE_MODES] },
              game: section === 'brain' ? { $regex: BRAIN_SECTION } : { $not: BRAIN_SECTION },
            },
          },
          // The same reading of a row as outcomeOf (contracts, game-stats.ts).
          {
            $project: {
              userId: 1,
              o: {
                $ifNull: [
                  '$outcome',
                  {
                    $switch: {
                      branches: [
                        { case: { $eq: ['$draw', true] }, then: 'draw' },
                        { case: { $eq: ['$won', true] }, then: 'win' },
                        { case: { $eq: ['$lost', false] }, then: 'left' },
                      ],
                      default: 'loss',
                    },
                  },
                ],
              },
            },
          },
          {
            $group: {
              _id: '$userId',
              played: { $sum: { $cond: [{ $eq: ['$o', 'left'] }, 0, 1] } },
              wins: { $sum: { $cond: [{ $eq: ['$o', 'win'] }, 1, 0] } },
              losses: { $sum: { $cond: [{ $eq: ['$o', 'loss'] }, 1, 0] } },
            },
          },
        ])
        .toArray(),
    ]);
    const met = new Map(rows.map((r) => [r._id, r]));
    if (this.standings.size > 5_000) this.standings.clear();
    for (const u of ask) {
      const rank = ranks.get(u)?.rank ?? 1;
      const step = cfg.players[section][rank - 1]!;
      const r = met.get(u) ?? { played: 0, wins: 0, losses: 0 };
      const standing: Standing = {
        rank: { rank, title: step.title, art: step.art },
        played: r.played,
        wins: r.wins,
        winRate: winRateOfMatches(r),
      };
      this.standings.set(key(u), { at: now, standing });
      out.set(u, standing);
    }
    return out;
  }

  private async likes(tenantId: string, ids: string[]): Promise<Map<string, string[]>> {
    if (!ids.length) return new Map();
    const rows = await this.db
      .for(tenantId)
      .game_ratings.find(
        { userId: { $in: ids } },
        { projection: { userId: 1, game: 1 }, sort: { updatedAt: -1 }, limit: 600 },
      )
      .toArray();
    const out = new Map<string, string[]>();
    for (const r of rows) out.set(r.userId, [...(out.get(r.userId) ?? []), r.game]);
    return out;
  }

  /** Which of these the viewer is connected with. */
  async knownOf(ctx: TenantContext, ids: string[]): Promise<Set<string>> {
    if (!(await this.people.isNetwork(ctx.tenantId))) return new Set(ids);
    const rows = await this.db
      .for(ctx.tenantId)
      .network_connections.find(
        { userId: ctx.userId, otherUserId: { $in: ids } },
        { projection: { otherUserId: 1 } },
      )
      .toArray();
    return new Set(rows.map((r) => r.otherUserId));
  }

  /** Remembers whom the keys on this viewer's list stand for. */
  async keep(ctx: Pick<TenantContext, 'tenantId' | 'userId'>, ids: string[]): Promise<void> {
    if (!ids.length) return;
    const key = keysOf(ctx.tenantId, ctx.userId);
    await this.redis
      .multi()
      .hset(key, Object.fromEntries(ids.map((u) => [this.games.mask.id(ctx.userId, u), u])))
      .expire(key, MASK_TTL_S)
      .exec();
  }

  async real(ctx: TenantContext, key: string): Promise<string | null> {
    return this.redis.hget(keysOf(ctx.tenantId, ctx.userId), key);
  }
}
