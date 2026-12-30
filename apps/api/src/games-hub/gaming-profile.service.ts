import { Injectable } from '@nestjs/common';
import { sectionOfGame, winRateOfMatches, type GamingProfile } from '@sampledge/contracts';
import { notFound } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { FameService } from './fame.service.js';
import { GameMatchService } from './game-match.service.js';
import { GamesHubService } from './games-hub.service.js';
import { MatchOnline } from './match-online.js';
import { PlayerRanksService } from './player-ranks.service.js';
import { MatchPeople } from './match-people.js';

const GAMES = 6;
const BADGES = 12;
const RECENT = 10;

/**
 * The gaming profile (docs/multiplayer.md → Gaming profile): what somebody did in games, by player
 * name. Who switched the leaderboards off shows a name and an avatar only.
 */
@Injectable()
export class GamingProfileService {
  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly match: GameMatchService,
    private readonly online: MatchOnline,
    private readonly people: MatchPeople,
    private readonly fame: FameService,
    private readonly rateLimit: RateLimitService,
    private readonly ranks: PlayerRanksService,
  ) {}

  async mine(ctx: TenantContext): Promise<GamingProfile> {
    await this.people.assertMayMeet(ctx);
    return this.of(ctx, ctx.userId);
  }

  /** Somebody from one of the viewer's lists. */
  async player(ctx: TenantContext, key: string): Promise<GamingProfile> {
    await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
    await this.people.assertMayMeet(ctx);
    const them = await this.online.real(ctx, key);
    if (them === ctx.userId) return this.of(ctx, them);
    if (!them || !(await this.people.mayMeet(ctx.tenantId, ctx.userId, them)))
      throw notFound('Player');
    return this.of(ctx, them);
  }

  private async of(ctx: TenantContext, userId: string): Promise<GamingProfile> {
    const me = userId === ctx.userId;
    const [cards, prefs, look, known] = await Promise.all([
      this.people.cards(ctx.tenantId, [userId], null),
      this.games.prefs(ctx.tenantId, userId),
      me ? [] : this.online.look(ctx.tenantId, [userId]),
      me ? new Set<string>() : this.online.knownOf(ctx, [userId]),
    ]);
    const card = cards.get(userId)!;
    const base: GamingProfile = {
      me,
      key: me ? null : this.games.mask.id(ctx.userId, userId),
      name: card.name,
      avatar: card.avatar,
      hidden: !me && !prefs.leaderboards,
      state: look[0]?.state ?? null,
      open: !!look[0] && this.online.takes(look[0], known.has(userId)),
      record: { played: 0, wins: 0, losses: 0, draws: 0, winRate: null },
      tier: null,
      games: [],
      badges: [],
      badgeCount: 0,
      cups: { gold: 0, silver: 0, bronze: 0 },
      recent: [],
    };
    if (base.hidden) return base;
    const t = this.db.for(ctx.tenantId);
    const who = { ...ctx, userId } as TenantContext;
    // Only the sections the viewer has as well.
    const mine = await this.people.sections(ctx.tenantId, ctx.userId);
    const seen = (g: string) => mine.includes(sectionOfGame(g));
    const [history, hidden, earned, podiums] = await Promise.all([
      this.match.history(who),
      this.fame.hiddenPeople(ctx.tenantId),
      t.game_achievements.find({ userId }, { sort: { at: -1 }, limit: 200 }).toArray(),
      t.game_tournaments
        .find(
          { status: 'finished', 'podium.userId': userId },
          { projection: { podium: 1 }, limit: 200 },
        )
        .toArray(),
    ]);
    const list = history.games.filter((g) => seen(g.game));
    const top = list.slice(0, GAMES);
    const ranks = await Promise.all(
      top.map(async (g) =>
        !prefs.leaderboards
          ? null
          : (await t.game_ratings.countDocuments({
              game: g.game,
              games: { $gte: 1 },
              rating: { $gt: g.rating },
              userId: { $nin: [...hidden] },
            } as never)) + 1,
      ),
    );
    const place = (n: number) =>
      podiums.filter((x) => x.podium.some((p) => p.userId === userId && p.place === n)).length;
    const badges = earned.flatMap((e) => {
      const b = this.ranks.achievement(e.achievementId);
      return b
        ? [
            {
              id: b.id,
              title: b.title,
              emoji: b.emoji,
              description: b.description,
              at: e.at.toISOString(),
            },
          ]
        : [];
    });
    return {
      ...base,
      record: { ...history.record, winRate: winRateOfMatches(history.record) },
      tier: list.length ? list.reduce((a, b) => (b.rating > a.rating ? b : a)).tier : null,
      games: top.map((g, i) => ({ ...g, rank: ranks[i]! })),
      badges: badges.slice(0, BADGES),
      badgeCount: badges.length,
      cups: { gold: place(1), silver: place(2), bronze: place(3) },
      recent: history.history
        .filter((h) => seen(h.game))
        .slice(0, RECENT)
        .map((h) => ({ game: h.game, result: h.result, players: h.players, at: h.at })),
    };
  }
}
