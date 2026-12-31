import { Inject, Injectable } from '@nestjs/common';
import {
  BRAIN_SECTION,
  PlayerBoardQuerySchema,
  gamesOfArena,
  competitiveScore,
  rankProgress,
  sectionOfGame,
  type BoardScope,
  type PlayerBoard,
  type PlayerBoardId,
  type PlayerBoardRow,
} from '@sampledge/contracts';
import type { Redis } from 'ioredis';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RankingScores } from '../rankings/ranking-scores.js';
import { REDIS } from '../redis/redis.module.js';
import { GamesHubService } from './games-hub.service.js';
import { MatchOnline } from './match-online.js';
import { MatchPeople } from './match-people.js';
import { startOfMonth, startOfWeek } from './periods.js';
import { PlayerRanksService } from './player-ranks.service.js';

const SHOWN = 50;
/** People looked at for one board, best first. */
const DEEP = 5000;
const FRESH_S = 60;
/** The board over all time reads the most and moves the least. */
const EVER_FRESH_S = 600;
const halfOf = (scope: BoardScope, game?: string): 'games' | 'brain' =>
  scope === 'game'
    ? sectionOfGame(game!)
    : scope === 'all' || scope === 'games'
      ? 'games'
      : 'brain';
/** A database filter on `game`. */
function gamesIn(scope: BoardScope, game?: string): object {
  if (scope === 'all') return {};
  if (scope === 'game') return { game };
  if (scope === 'games') return { game: { $not: BRAIN_SECTION } };
  if (scope === 'brain') return { game: { $regex: BRAIN_SECTION } };
  return { game: { $in: gamesOfArena(scope) } };
}
type Scored = [userId: string, value: number, place: number];

/**
 * Boards by how well people play (docs/gaming-profile.md → Leaderboards). SampCoins somebody
 * holds are on none of them.
 */
@Injectable()
export class PlayerBoardsService {
  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly people: MatchPeople,
    private readonly online: MatchOnline,
    private readonly ranks: PlayerRanksService,
    private readonly scores: RankingScores,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async board(ctx: TenantContext, query: unknown): Promise<PlayerBoard> {
    const q = parse(PlayerBoardQuerySchema, query);
    // The boards by rank are their own scope; the others count what is asked for.
    const scope: BoardScope =
      q.board === 'overall'
        ? 'all'
        : q.board === 'games' || q.board === 'brain' || q.board === 'game'
          ? q.board
          : q.scope;
    const game = scope === 'game' ? q.game : undefined;
    if (scope === 'game') {
      if (!q.game) throw new AppError('VALIDATION_FAILED', 'Pick a game');
      await this.people.assertMayMeet(ctx, q.game);
      await this.games.assertGame(ctx, q.game);
    } else {
      const mine = await this.people.assertMayMeet(ctx);
      if (scope !== 'all' && !mine.includes(halfOf(scope)))
        throw forbidden('This section is not open for you');
    }
    const [all, blocked, prefs] = await Promise.all([
      this.list(ctx.tenantId, q.board, scope, game),
      this.people.blocked(ctx.tenantId, ctx.userId),
      this.games.prefs(ctx.tenantId, ctx.userId),
    ]);
    const top = all.filter(([u]) => !blocked.includes(u)).slice(0, SHOWN);
    const own = all.find(([u]) => u === ctx.userId);
    const rows = await this.rows(
      ctx,
      halfOf(scope, game),
      own && !top.includes(own) ? [...top, own] : top,
    );
    return {
      board: q.board,
      rows: rows.slice(0, top.length),
      me: rows.length > top.length ? rows.at(-1)! : null,
      hidden: !prefs.leaderboards,
    };
  }

  /** Somebody's place by rating, for the profile. */
  async placeOf(tenantId: string, userId: string, board: 'games' | 'brain') {
    return (await this.list(tenantId, board, board)).find(([u]) => u === userId)?.[2] ?? null;
  }

  private async rows(
    ctx: TenantContext,
    system: 'games' | 'brain',
    list: Scored[],
  ): Promise<PlayerBoardRow[]> {
    const ids = list.map(([u]) => u);
    const [cards, badges] = await Promise.all([
      this.people.cards(ctx.tenantId, ids, null),
      this.ranks.stored(ctx.tenantId, ids, system),
      this.online.keep(
        ctx,
        ids.filter((u) => u !== ctx.userId),
      ),
    ]);
    return list.map(([u, value, place]) => {
      const c = cards.get(u)!;
      const me = u === ctx.userId;
      return {
        place,
        me,
        key: me ? null : this.games.mask.id(ctx.userId, u),
        name: c.name,
        avatar: c.avatar,
        value,
        badge: { system, rank: badges.get(u)?.rank ?? 1 },
      };
    });
  }

  /** Everybody on this board who may be shown, best first; the same value is the same place. */
  private async list(
    tenantId: string,
    board: PlayerBoardId,
    scope: BoardScope,
    game?: string,
  ): Promise<Scored[]> {
    const key = `gboard:${tenantId}:${board}:${scope}:${game ?? ''}`;
    const kept = await this.redis.get(key).catch(() => null);
    if (kept) return JSON.parse(kept) as Scored[];
    const values = (await this.values(tenantId, board, scope, game))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value || a.userId.localeCompare(b.userId))
      .slice(0, DEEP);
    const { everyone } = await this.scores.shown(
      tenantId,
      halfOf(scope, game),
      values.map((r) => r.userId),
    );
    const out: Scored[] = [];
    for (const r of values) {
      if (!everyone.has(r.userId)) continue;
      const before = out.at(-1);
      out.push([r.userId, r.value, before?.[1] === r.value ? before[2] : out.length + 1]);
    }
    await this.redis
      .set(key, JSON.stringify(out), 'EX', board === 'ever' ? EVER_FRESH_S : FRESH_S)
      .catch(() => {});
    return out;
  }

  private async values(
    tenantId: string,
    board: PlayerBoardId,
    scope: BoardScope,
    game?: string,
  ): Promise<{ userId: string; value: number }[]> {
    const t = this.db.for(tenantId);
    if (board === 'games' || board === 'brain')
      return (
        await t.player_ranks
          .find(
            { system: board, rating: { $gt: 0 } },
            { sort: { rating: -1 }, limit: DEEP, projection: { userId: 1, rating: 1 } },
          )
          .toArray()
      ).map((r) => ({ userId: r.userId, value: Math.round(r.rating) }));
    if (board === 'game')
      return (
        await t.game_ratings
          .find(
            { game: game!, games: { $gte: 1 } },
            { sort: { rating: -1 }, limit: DEEP, projection: { userId: 1, rating: 1 } },
          )
          .toArray()
      ).map((r) => ({ userId: r.userId, value: Math.round(r.rating) }));
    if (board === 'overall') {
      const rules = this.ranks.rules();
      const of = new Map<string, Record<'games' | 'brain', { rank: number; progress: number }>>();
      for (const r of await t.player_ranks
        .find({ rating: { $gt: 0 } }, { projection: { userId: 1, system: 1, rating: 1, rank: 1 } })
        .toArray()) {
        const x = of.get(r.userId) ?? {
          games: { rank: 1, progress: 0 },
          brain: { rank: 1, progress: 0 },
        };
        const p = rankProgress(rules[r.system], r.rating);
        x[r.system] = r.rank < p.rank ? { rank: r.rank, progress: 1 } : p;
        of.set(r.userId, x);
      }
      return [...of].map(([userId, x]) => ({ userId, value: competitiveScore(x.games, x.brain) }));
    }
    if (board === 'cups') {
      const won = new Map<string, number>();
      for (const c of await t.game_tournaments
        .find({ status: 'finished', ...gamesIn(scope, game) } as never, {
          sort: { _id: -1 },
          limit: 2000,
          projection: { podium: 1 },
        })
        .toArray())
        for (const p of c.podium ?? [])
          if (p.place <= 3) won.set(p.userId, (won.get(p.userId) ?? 0) + 4 - p.place);
      return [...won].map(([userId, value]) => ({ userId, value }));
    }
    const at =
      board === 'ever'
        ? {}
        : { at: { $gte: board === 'week' ? startOfWeek(new Date()) : startOfMonth(new Date()) } };
    return (
      await t.game_scores
        .aggregate<{ _id: string; value: number }>([
          { $match: { ...at, ...gamesIn(scope, game), hidden: false, points: { $gt: 0 } } },
          { $group: { _id: '$userId', value: { $sum: '$points' } } },
        ])
        .toArray()
    ).map((r) => ({ userId: r._id, value: r.value }));
  }
}
