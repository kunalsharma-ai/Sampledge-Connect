import { Controller, Get, Injectable, Query, UseGuards } from '@nestjs/common';
import {
  BRAIN_GAMES,
  brainGame,
  type BrainBoard,
  type BrainBoardRow,
  type BrainGameStats,
  type BrainHistoryPoint,
  type BrainOverview,
  type BrainRecentRun,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AppError } from '../common/errors.js';
import { TenantDb } from '../database/tenant-db.js';
import type { GameScoreDoc } from '../database/documents.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { StreaksService } from '../streaks/streaks.service.js';

const DAY_MS = 86_400_000;
/** Rows read for one person's overview: enough for a long history, bounded for memory. */
const OVERVIEW_ROWS = 2000;
const BOARD_ROWS = 20;
const VARIANT_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** YYYY-MM-DD in a time zone. */
function dayIn(d: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * Brain & Skills Arena reads (docs/brain-arena.md). Playing and scoring go through the Games
 * solo pipeline (`/v1/games/solo`); this service only reads the verified score rows whose game
 * starts with `brain-`, so there is no second scoring system and nothing runs while people play.
 */
@Injectable()
export class BrainArenaService {
  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly network: NetworkTenant,
  ) {}

  private async rows(ctx: TenantContext, game?: string): Promise<GameScoreDoc[]> {
    return this.db
      .for(ctx.tenantId)
      .game_scores.find(
        { userId: ctx.userId, game: game ?? { $regex: '^brain-' } },
        {
          projection: {
            game: 1,
            difficulty: 1,
            score: 1,
            won: 1,
            points: 1,
            summary: 1,
            sourceId: 1,
            at: 1,
            variant: 1,
            stats: 1,
            mode: 1,
          },
        },
      )
      .sort({ at: -1 })
      .limit(OVERVIEW_ROWS)
      .toArray();
  }

  async overview(ctx: TenantContext): Promise<BrainOverview> {
    const settings = await this.db.for(ctx.tenantId).tenant_settings.findOne({});
    const disabled = new Set(
      (settings as { games?: { disabledGames?: string[] } } | null)?.games?.disabledGames ?? [],
    );
    const rows = (await this.rows(ctx)).filter((r) => brainGame(r.game));
    const games: Record<string, BrainGameStats> = {};
    const categories: BrainOverview['categories'] = {};
    for (const r of rows) {
      const g = brainGame(r.game)!;
      const s = (games[r.game] ??= {
        game: r.game,
        played: 0,
        completed: 0,
        best: 0,
        bestSummary: null,
        accuracy: null,
        points: 0,
        lastPlayed: null,
        bestByVariant: {},
      });
      s.played++;
      if (r.won) s.completed++;
      s.points += r.points;
      if (!s.lastPlayed) s.lastPlayed = r.at.toISOString();
      if (r.score > s.best || s.bestSummary === null) {
        s.best = Math.max(s.best, r.score);
        if (r.score >= s.best) s.bestSummary = r.summary;
      }
      const v = r.variant ?? '';
      const bv = s.bestByVariant[v];
      if (!bv || r.score > bv.score)
        s.bestByVariant[v] = { score: r.score, summary: r.summary, stats: r.stats ?? {} };
      const c = (categories[g.arena] ??= { played: 0, points: 0, best: null });
      c.played++;
      c.points += r.points;
      c.best = Math.max(c.best ?? 0, r.score);
    }
    // Average accuracy over each game's last 20 runs that report it.
    for (const id of Object.keys(games)) {
      const acc = rows
        .filter((r) => r.game === id && typeof r.stats?.accuracy === 'number')
        .slice(0, 20)
        .map((r) => r.stats!.accuracy!);
      games[id]!.accuracy = acc.length
        ? Math.round((acc.reduce((a, b) => a + b, 0) / acc.length) * 10) / 10
        : null;
    }
    const recent: BrainRecentRun[] = rows.slice(0, 20).map((r) => this.run(r));
    const tz = await this.streaks.tzFor(ctx.tenantId, ctx.userId);
    const days = new Set(rows.map((r) => dayIn(r.at, tz)));
    // Days in a row with practice, ending today (or yesterday, if today isn't played yet).
    let streak = 0;
    let d = Date.now();
    if (!days.has(dayIn(new Date(d), tz))) d -= DAY_MS;
    while (days.has(dayIn(new Date(d), tz)) && streak < 3650) {
      streak++;
      d -= DAY_MS;
    }
    return {
      enabled: BRAIN_GAMES.some((g) => !disabled.has(g.id)),
      disabledGames: [...disabled].filter((id) => brainGame(id)),
      games,
      categories,
      recent,
      totals: {
        played: rows.length,
        points: rows.reduce((a, r) => a + r.points, 0),
        days: days.size,
        streak,
      },
    };
  }

  private run(r: GameScoreDoc): BrainRecentRun {
    return {
      sessionId: r.sourceId,
      game: r.game,
      variant: r.variant ?? null,
      difficulty: r.difficulty,
      score: r.score,
      won: r.won,
      points: r.points,
      summary: r.summary,
      stats: r.stats ?? {},
      at: r.at.toISOString(),
    };
  }

  /** Your runs of one game (optionally one variant), oldest first, for improvement graphs. */
  async history(ctx: TenantContext, game: string, variant?: string): Promise<BrainHistoryPoint[]> {
    if (!brainGame(game)) throw new AppError('NOT_FOUND', 'Unknown game');
    if (variant && !VARIANT_RE.test(variant))
      throw new AppError('VALIDATION_FAILED', 'Bad variant');
    const rows = (await this.rows(ctx, game))
      .filter((r) => !variant || r.variant === variant)
      .slice(0, 200)
      .reverse();
    return rows.map((r) => ({
      at: r.at.toISOString(),
      score: r.score,
      stats: r.stats ?? {},
      difficulty: r.difficulty,
      variant: r.variant ?? null,
    }));
  }

  /** Best run per person this week / month / ever (people who hid themselves are left out). */
  async board(
    ctx: TenantContext,
    game: string,
    period: string,
    variant?: string,
  ): Promise<BrainBoard> {
    if (!brainGame(game)) throw new AppError('NOT_FOUND', 'Unknown game');
    if (variant && !VARIANT_RE.test(variant))
      throw new AppError('VALIDATION_FAILED', 'Bad variant');
    const p = period === 'month' || period === 'all' ? period : 'week';
    const since =
      p === 'week' ? Date.now() - 7 * DAY_MS : p === 'month' ? Date.now() - 30 * DAY_MS : 0;
    const t = this.db.for(ctx.tenantId);
    const match: Record<string, unknown> = { game, hidden: false };
    if (since) match.at = { $gte: new Date(since) };
    if (variant) match.variant = variant;
    // Personal (network) accounts: only you and your connections, never strangers.
    if (await this.network.isNetwork(ctx.tenantId)) {
      const friends = await t.network_connections
        .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: 2000 })
        .toArray();
      match.userId = { $in: [ctx.userId, ...friends.map((c) => c.otherUserId)] };
    }
    // Best row per person, computed in the database (one small group per player).
    const best = await t.game_scores
      .aggregate<{
        _id: string;
        score: number;
        summary: string;
        difficulty: string | null;
        at: Date;
      }>([
        { $match: match },
        { $sort: { score: -1, at: 1 } },
        {
          $group: {
            _id: '$userId',
            score: { $first: '$score' },
            summary: { $first: '$summary' },
            difficulty: { $first: '$difficulty' },
            at: { $first: '$at' },
          },
        },
        { $sort: { score: -1, at: 1 } },
        { $limit: 500 },
      ])
      .toArray();
    const top = best.slice(0, BOARD_ROWS);
    const mineIdx = best.findIndex((b) => b._id === ctx.userId);
    const ids = [...new Set([...top.map((b) => b._id), ctx.userId])];
    const [users, prefs] = await Promise.all([
      t.users
        .find({ _id: { $in: ids } }, { projection: { displayName: 1, avatarUrl: 1 } })
        .toArray(),
      t.game_prefs
        .find({ userId: { $in: ids } }, { projection: { userId: 1, gamerName: 1 } })
        .toArray(),
    ]);
    const u = new Map(users.map((x) => [x._id, x]));
    const gn = new Map(prefs.map((x) => [x.userId, x.gamerName]));
    const row = (b: (typeof best)[number], i: number): BrainBoardRow => ({
      rank: i + 1,
      userId: b._id,
      name: gn.get(b._id) || u.get(b._id)?.displayName || 'Someone',
      avatarUrl: (u.get(b._id) as { avatarUrl?: string | null } | undefined)?.avatarUrl ?? null,
      score: b.score,
      summary: b.summary,
      difficulty: b.difficulty,
      at: b.at.toISOString(),
      me: b._id === ctx.userId,
    });
    return {
      game,
      variant: variant ?? null,
      period: p,
      rows: top.map(row),
      mine: mineIdx >= BOARD_ROWS ? row(best[mineIdx]!, mineIdx) : null,
    };
  }
}

@Controller('v1/brain')
@UseGuards(AuthGuard)
export class BrainArenaController {
  constructor(private readonly brain: BrainArenaService) {}

  @Get('overview')
  overview(@Ctx() ctx: TenantContext) {
    return this.brain.overview(ctx);
  }

  @Get('history')
  history(
    @Ctx() ctx: TenantContext,
    @Query('game') game: string,
    @Query('variant') variant?: string,
  ) {
    return this.brain.history(ctx, game ?? '', variant || undefined);
  }

  @Get('board')
  board(
    @Ctx() ctx: TenantContext,
    @Query('game') game: string,
    @Query('period') period?: string,
    @Query('variant') variant?: string,
  ) {
    return this.brain.board(ctx, game ?? '', period ?? 'week', variant || undefined);
  }
}
