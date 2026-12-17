import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  ACHIEVEMENTS,
  GamesSettingsSchema,
  HUB_GAME_BY_ID,
  PLAYER_TITLE_INFO,
  RANK_RULES,
  RankQuerySchema,
  hubGameTitle,
  type GamePlayerProfile,
  type GamePrefs,
  type PlayerTitle,
  type PlayerTitleId,
  type RankBoard,
  type RankPeriod,
  type RankRow,
  type RankSort,
  type RewardDifficulty,
} from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { GameScoreDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';

const DAY_MS = 86_400_000;
/** Boards are cached briefly; a finished game bumps the workspace's version so they refresh. */
const BOARD_TTL_S = 30;
const TITLES_TTL_S = 300;
/** Live leaderboard pushes and rank notifications: at most one pass per workspace this often. */
const RANKS_EVERY_MS = 5_000;
/** Win percentage boards only list people with at least this many finished games. */
export const MIN_GAMES_FOR_WIN_RATE = 5;

type Agg = {
  _id: string;
  points: number;
  played: number;
  completed: number;
  wins: number;
  losses: number;
  draws: number;
  defeated: number;
  bestScore: number;
  winStreak: number;
  lastAt: Date;
  easyP: number;
  easyW: number;
  easyPts: number;
  mediumP: number;
  mediumW: number;
  mediumPts: number;
  hardP: number;
  hardW: number;
  hardPts: number;
};

/** The UTC range of a period, `ago` periods back (0 = the current one). */
export function periodRange(
  period: RankPeriod,
  ago: number,
  now = new Date(),
): { from: Date | null; to: Date | null } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  switch (period) {
    case 'day':
      return { from: new Date(Date.UTC(y, m, d - ago)), to: new Date(Date.UTC(y, m, d - ago + 1)) };
    case 'week': {
      const monday = d - ((now.getUTCDay() + 6) % 7);
      return {
        from: new Date(Date.UTC(y, m, monday - 7 * ago)),
        to: new Date(Date.UTC(y, m, monday - 7 * ago + 7)),
      };
    }
    case 'month':
      return { from: new Date(Date.UTC(y, m - ago, 1)), to: new Date(Date.UTC(y, m - ago + 1, 1)) };
    case 'year':
      return { from: new Date(Date.UTC(y - ago, 0, 1)), to: new Date(Date.UTC(y - ago + 1, 0, 1)) };
    default:
      return { from: null, to: null };
  }
}

/** The difficulty a score row counts under (multiplayer games count as medium). */
const DIFF_EXPR = { $ifNull: ['$reward.difficulty', { $ifNull: ['$difficulty', 'medium'] }] };

function keyOf(r: RankRow, sort: RankSort): number {
  return sort === 'winRate' ? r.winRate : (r[sort] as number);
}

/** Highest first on the chosen measure; ties go to points, wins, win %, then who got there first. */
export function compareRows(sort: RankSort) {
  return (a: RankRow & { lastAt: number }, b: RankRow & { lastAt: number }) =>
    keyOf(b, sort) - keyOf(a, sort) ||
    b.points - a.points ||
    b.wins - a.wins ||
    b.winRate - a.winRate ||
    a.lastAt - b.lastAt ||
    a.userId.localeCompare(b.userId);
}

/**
 * Company game leaderboards (docs/games-hub.md → Company leaderboard). Everything is read from
 * the one small score row each finished game leaves (verified by the server), grouped per
 * person in one aggregation, cached for 30 seconds and refreshed when someone finishes a game.
 * Titles (Company Champion, Rising Star…) are worked out from the same boards every 5 minutes.
 */
@Injectable()
export class GameRanksService {
  private readonly log = new Logger('GameRanks');
  private readonly lastPass = new Map<string, number>();
  private readonly pending = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly db: TenantDb,
    private readonly realtime: RealtimePublisher,
    private readonly notifications: NotificationsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  // ---------------------------------------------------------------- boards

  private async enabled(tenantId: string): Promise<boolean> {
    const row = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { games: 1 } });
    const s = GamesSettingsSchema.safeParse(row?.games ?? {}).data;
    return (s?.enabled ?? true) && (s?.leaderboards ?? true);
  }

  private async hidden(tenantId: string): Promise<string[]> {
    return (
      await this.db
        .for(tenantId)
        .game_prefs.find({ 'prefs.leaderboards': false }, { projection: { userId: 1 } })
        .toArray()
    ).map((p) => p.userId);
  }

  private async version(tenantId: string): Promise<string> {
    return (await this.redis.get(`grkv:${tenantId}`)) ?? '0';
  }

  /** Every ranked player for a period (sorted by the chosen measure), cached briefly. */
  private async rows(
    tenantId: string,
    q: { period: RankPeriod; ago: number; game?: string; difficulty?: RewardDifficulty },
  ): Promise<(RankRow & { lastAt: number })[]> {
    const v = await this.version(tenantId);
    const key = `grk:${tenantId}:${v}:${q.period}:${q.ago}:${q.game ?? ''}:${q.difficulty ?? ''}`;
    const hit = await this.redis.get(key);
    if (hit) return JSON.parse(hit) as (RankRow & { lastAt: number })[];
    const { from, to } = periodRange(q.period, q.ago);
    const hidden = await this.hidden(tenantId);
    const match: Record<string, unknown> = {
      hidden: { $ne: true },
      ...(hidden.length ? { userId: { $nin: hidden } } : {}),
      ...(from && to ? { at: { $gte: from, $lt: to } } : {}),
      ...(q.game ? { game: q.game } : {}),
    };
    const t = this.db.for(tenantId);
    const sum = (cond: unknown, v: unknown = 1) => ({ $sum: { $cond: [cond, v, 0] } });
    const isD = (d: RewardDifficulty) => ({ $eq: [DIFF_EXPR, d] });
    const pipeline: Record<string, unknown>[] = [{ $match: match }];
    if (q.difficulty) pipeline.push({ $match: { $expr: isD(q.difficulty) } });
    pipeline.push({
      $group: {
        _id: '$userId',
        points: { $sum: '$points' },
        played: { $sum: 1 },
        completed: sum({ $or: ['$won', '$draw', { $eq: ['$lost', true] }] }),
        wins: sum('$won'),
        losses: sum({ $eq: ['$lost', true] }),
        draws: sum('$draw'),
        defeated: { $sum: { $ifNull: ['$defeated', 0] } },
        bestScore: { $max: '$score' },
        winStreak: { $max: { $ifNull: ['$run', 0] } },
        lastAt: { $max: '$at' },
        easyP: sum(isD('easy')),
        easyW: sum({ $and: [isD('easy'), '$won'] }),
        easyPts: sum(isD('easy'), '$points'),
        mediumP: sum(isD('medium')),
        mediumW: sum({ $and: [isD('medium'), '$won'] }),
        mediumPts: sum(isD('medium'), '$points'),
        hardP: sum(isD('hard')),
        hardW: sum({ $and: [isD('hard'), '$won'] }),
        hardPts: sum(isD('hard'), '$points'),
      },
    });
    const agg = await t.game_scores.aggregate<Agg>(pipeline).toArray();
    const ids = agg.map((a) => a._id);
    const [users, achievements, bestGames, current] = await Promise.all([
      t.users
        .find(
          { _id: { $in: ids } },
          {
            projection: {
              displayName: 1,
              title: 1,
              department: 1,
              avatarKey: 1,
              linkedAvatarUrl: 1,
            },
          },
        )
        .toArray(),
      t.game_achievements
        .aggregate<{ _id: string; n: number }>([
          {
            $match: {
              userId: { $in: ids },
              ...(from && to ? { at: { $gte: from, $lt: to } } : {}),
            },
          },
          { $group: { _id: '$userId', n: { $sum: 1 } } },
        ])
        .toArray(),
      q.game
        ? Promise.resolve([] as { _id: { u: string; g: string }; pts: number }[])
        : t.game_scores
            .aggregate<{ _id: { u: string; g: string }; pts: number }>([
              { $match: match },
              ...(q.difficulty ? [{ $match: { $expr: isD(q.difficulty) } }] : []),
              { $group: { _id: { u: '$userId', g: '$game' }, pts: { $sum: '$points' } } },
            ])
            .toArray(),
      // Current win run: the latest game of each person (any period).
      t.game_scores
        .aggregate<{ _id: string; run: number }>([
          { $match: { userId: { $in: ids }, ...(q.game ? { game: q.game } : {}) } },
          { $sort: { userId: 1, at: -1 } },
          { $group: { _id: '$userId', run: { $first: { $ifNull: ['$run', 0] } } } },
        ])
        .toArray(),
    ]);
    const userBy = new Map(users.map((u) => [u._id, u]));
    const achBy = new Map(achievements.map((a) => [a._id, a.n]));
    const runBy = new Map(current.map((c) => [c._id, c.run]));
    const bestBy = new Map<string, { g: string; pts: number }>();
    for (const b of bestGames) {
      const cur = bestBy.get(b._id.u);
      if (!cur || b.pts > cur.pts) bestBy.set(b._id.u, { g: b._id.g, pts: b.pts });
    }
    const out = agg
      .filter((a) => userBy.has(a._id))
      .map((a) => {
        const u = userBy.get(a._id)!;
        const decided = a.wins + a.losses + a.draws;
        return {
          rank: 0,
          userId: a._id,
          name: u.displayName,
          avatarUrl: u.avatarKey
            ? `/v1/avatars/${tenantId}/${u.avatarKey}`
            : (u.linkedAvatarUrl ?? null),
          department: u.department ?? null,
          title: u.title ?? null,
          points: a.points,
          played: a.played,
          completed: a.completed,
          wins: a.wins,
          losses: a.losses,
          defeated: a.defeated,
          winRate: decided ? Math.round((a.wins / decided) * 100) : 0,
          achievements: achBy.get(a._id) ?? 0,
          winStreak: a.winStreak,
          currentStreak: runBy.get(a._id) ?? 0,
          bestScore: a.bestScore ?? 0,
          bestGame: q.game ?? bestBy.get(a._id)?.g ?? null,
          byDifficulty: {
            easy: { played: a.easyP, wins: a.easyW, points: a.easyPts },
            medium: { played: a.mediumP, wins: a.mediumW, points: a.mediumPts },
            hard: { played: a.hardP, wins: a.hardW, points: a.hardPts },
          },
          titles: [] as PlayerTitle[],
          me: false,
          lastAt: new Date(a.lastAt).getTime(),
        };
      });
    await this.redis.set(key, JSON.stringify(out), 'EX', BOARD_TTL_S);
    return out;
  }

  /** Rank a list by a measure (win % only counts people with enough games). */
  private ranked(rows: (RankRow & { lastAt: number })[], sort: RankSort) {
    const list = rows
      .filter((r) => sort !== 'winRate' || r.completed >= MIN_GAMES_FOR_WIN_RATE)
      .map((r) => ({ ...r }))
      .sort(compareRows(sort));
    list.forEach((r, i) => (r.rank = i + 1));
    return list;
  }

  async board(ctx: TenantContext, query: unknown): Promise<RankBoard> {
    const q = parse(RankQuerySchema, query);
    if (q.game && !HUB_GAME_BY_ID[q.game]) throw notFound('Game');
    const { from, to } = periodRange(q.period, q.ago);
    const base: RankBoard = {
      period: q.period,
      sort: q.sort,
      game: q.game ?? null,
      difficulty: q.difficulty ?? null,
      ago: q.ago,
      from: from?.toISOString() ?? null,
      to: to?.toISOString() ?? null,
      rows: [],
      mine: null,
      totalPlayers: 0,
      rules: [
        ...RANK_RULES,
        ...(q.sort === 'winRate'
          ? [`Win % lists people with at least ${MIN_GAMES_FOR_WIN_RATE} finished games.`]
          : []),
      ],
      updatedAt: new Date().toISOString(),
    };
    if (!(await this.enabled(ctx.tenantId))) return base;
    const [all, titles] = await Promise.all([
      this.rows(ctx.tenantId, q),
      this.titles(ctx.tenantId),
    ]);
    const list = this.ranked(all, q.sort).map((r) => ({
      ...r,
      me: r.userId === ctx.userId,
      titles: titles[r.userId] ?? [],
    }));
    const strip = ({ lastAt: _l, ...r }: RankRow & { lastAt: number }): RankRow => r;
    const rows = list.slice(0, q.limit).map(strip);
    const mineRow = list.find((r) => r.me);
    return {
      ...base,
      rows,
      mine: mineRow && mineRow.rank > q.limit ? strip(mineRow) : null,
      totalPlayers: list.length,
    };
  }

  // ---------------------------------------------------------------- titles

  /** Titles held right now, per person (cached for 5 minutes). */
  async titles(tenantId: string): Promise<Record<string, PlayerTitle[]>> {
    const key = `grkt:${tenantId}`;
    const hit = await this.redis.get(key);
    if (hit) return JSON.parse(hit) as Record<string, PlayerTitle[]>;
    const [allTime, week, lastWeek, month, lastMonth, monthHard] = await Promise.all([
      this.rows(tenantId, { period: 'all', ago: 0 }),
      this.rows(tenantId, { period: 'week', ago: 0 }),
      this.rows(tenantId, { period: 'week', ago: 1 }),
      this.rows(tenantId, { period: 'month', ago: 0 }),
      this.rows(tenantId, { period: 'month', ago: 1 }),
      this.rows(tenantId, { period: 'month', ago: 0, difficulty: 'hard' }),
    ]);
    const out: Record<string, PlayerTitle[]> = {};
    const give = (userId: string | undefined, id: PlayerTitleId, detail: string) => {
      if (!userId) return;
      (out[userId] ??= []).push({ id, detail });
    };
    const top = (rows: (RankRow & { lastAt: number })[], sort: RankSort) =>
      this.ranked(rows, sort)[0];
    const champ = top(allTime, 'points');
    if (champ?.points) give(champ.userId, 'company-champion', `${champ.points} points all time`);
    const wk = top(week, 'points');
    if (wk?.points) give(wk.userId, 'top-performer', `${wk.points} points this week`);
    const lm = top(lastMonth, 'points');
    if (lm?.points) give(lm.userId, 'monthly-winner', `${lm.points} points last month`);
    const earner = top(month, 'points');
    if (earner?.points) give(earner.userId, 'highest-earner', `${earner.points} points this month`);
    const wins = top(month, 'wins');
    if (wins?.wins) give(wins.userId, 'most-wins', `${wins.wins} wins this month`);
    const hard = top(monthHard, 'wins');
    if (hard && hard.wins >= 3)
      give(hard.userId, 'hard-champion', `${hard.wins} hard wins this month`);
    for (const r of month)
      if (r.wins >= 5 && r.losses === 0)
        give(r.userId, 'unbeaten', `${r.wins} wins and no losses this month`);
    const streak = top(allTime, 'winStreak');
    if (streak && streak.winStreak >= 3)
      give(streak.userId, 'streak-champion', `${streak.winStreak} wins in a row`);
    const before = new Map(lastWeek.map((r) => [r.userId, r.points]));
    const rise = week
      .map((r) => ({ r, up: r.points - (before.get(r.userId) ?? 0) }))
      .filter((x) => x.up > 0)
      .sort((a, b) => b.up - a.up || a.r.lastAt - b.r.lastAt)[0];
    if (rise) give(rise.r.userId, 'rising-star', `+${rise.up} points on last week`);
    const t = this.db.for(tenantId);
    const masters = await t.game_scores
      .aggregate<{ _id: string; n: number }>([
        { $match: { won: true, hidden: { $ne: true } } },
        { $group: { _id: { u: '$userId', g: '$game' } } },
        { $group: { _id: '$_id.u', n: { $sum: 1 } } },
        { $match: { n: { $gte: 10 } } },
      ])
      .toArray();
    const ranked = new Set(allTime.map((r) => r.userId));
    for (const m of masters)
      if (ranked.has(m._id)) give(m._id, 'gaming-master', `Won ${m.n} different games`);
    await this.redis.set(key, JSON.stringify(out), 'EX', TITLES_TTL_S);
    return out;
  }

  // ---------------------------------------------------------------- player profile

  async profile(ctx: TenantContext, userId: string): Promise<GamePlayerProfile> {
    const t = this.db.for(ctx.tenantId);
    const u = await t.users.findOne(
      { _id: userId },
      { projection: { displayName: 1, title: 1, avatarKey: 1, linkedAvatarUrl: 1 } },
    );
    if (!u) throw notFound('Player');
    const prefs = await t.game_prefs.findOne({ userId });
    const hidden = userId !== ctx.userId && prefs?.prefs?.leaderboards === false;
    const base: GamePlayerProfile = {
      userId,
      name: u.displayName,
      avatarUrl: u.avatarKey
        ? `/v1/avatars/${ctx.tenantId}/${u.avatarKey}`
        : (u.linkedAvatarUrl ?? null),
      title: u.title ?? null,
      ranks: [],
      totals: null,
      titles: [],
      badges: [],
      byGame: [],
      recent: [],
      winStreak: { current: 0, best: 0 },
      hidden,
    };
    if (hidden || !(await this.enabled(ctx.tenantId))) return base;
    const periods: RankPeriod[] = ['day', 'week', 'month', 'year', 'all'];
    const boards = await Promise.all(
      periods.map(async (p) =>
        this.ranked(await this.rows(ctx.tenantId, { period: p, ago: 0 }), 'points'),
      ),
    );
    // A person who hid themselves still sees their own numbers (outside the ranks).
    const own = boards[4]!.find((r) => r.userId === userId);
    const [titles, badges, byGame, recent, allOwn] = await Promise.all([
      this.titles(ctx.tenantId),
      t.game_achievements.find({ userId }, { sort: { at: -1 } }).toArray(),
      t.game_scores
        .aggregate<{ _id: string; played: number; wins: number; points: number; best: number }>([
          { $match: { userId } },
          {
            $group: {
              _id: '$game',
              played: { $sum: 1 },
              wins: { $sum: { $cond: ['$won', 1, 0] } },
              points: { $sum: '$points' },
              best: { $max: '$score' },
            },
          },
          { $sort: { points: -1, wins: -1 } },
          { $limit: 20 },
        ])
        .toArray(),
      t.game_scores.find({ userId }, { sort: { at: -1 }, limit: 15 }).toArray(),
      own ? Promise.resolve(null) : this.ownTotals(ctx.tenantId, userId),
    ]);
    const achById = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
    const strip = ({ lastAt: _l, ...r }: RankRow & { lastAt: number }): RankRow => r;
    const totals = own ? strip(own) : allOwn;
    return {
      ...base,
      ranks: periods.map((p, i) => ({
        period: p,
        rank: boards[i]!.find((r) => r.userId === userId)?.rank ?? null,
        of: boards[i]!.length,
      })),
      totals: totals
        ? { ...totals, titles: titles[userId] ?? [], me: userId === ctx.userId }
        : null,
      titles: titles[userId] ?? [],
      badges: badges.flatMap((b) => {
        const a = achById.get(b.achievementId);
        return a
          ? [{ id: a.id, title: a.title, emoji: a.emoji, earnedAt: b.at.toISOString() }]
          : [];
      }),
      byGame: byGame.map((g) => ({
        game: g._id,
        played: g.played,
        wins: g.wins,
        points: g.points,
        best: g.best ?? 0,
      })),
      recent: recent.map((r) => ({
        game: r.game,
        won: r.won,
        draw: r.draw,
        points: r.points,
        score: r.score,
        difficulty: r.difficulty,
        mode: r.mode,
        at: r.at.toISOString(),
      })),
      winStreak: { current: recent[0]?.run ?? 0, best: totals?.winStreak ?? 0 },
    };
  }

  /** Totals for someone not on the boards (hid themselves): only ever shown to themselves. */
  private async ownTotals(tenantId: string, userId: string): Promise<RankRow | null> {
    const rows = await this.db
      .for(tenantId)
      .game_scores.find({ userId }, { projection: { reward: 0, summary: 0 } })
      .toArray();
    if (!rows.length) return null;
    const by = (d: RewardDifficulty) => {
      const x = rows.filter((r) => (r.reward?.difficulty ?? r.difficulty ?? 'medium') === d);
      return {
        played: x.length,
        wins: x.filter((r) => r.won).length,
        points: x.reduce((s, r) => s + r.points, 0),
      };
    };
    const wins = rows.filter((r) => r.won).length;
    const losses = rows.filter((r) => r.lost).length;
    const draws = rows.filter((r) => r.draw).length;
    return {
      rank: 0,
      userId,
      name: '',
      avatarUrl: null,
      department: null,
      title: null,
      points: rows.reduce((s, r) => s + r.points, 0),
      played: rows.length,
      completed: wins + losses + draws,
      wins,
      losses,
      defeated: rows.reduce((s, r) => s + (r.defeated ?? 0), 0),
      winRate: wins + losses + draws ? Math.round((wins / (wins + losses + draws)) * 100) : 0,
      achievements: 0,
      winStreak: rows.reduce((m, r) => Math.max(m, r.run ?? 0), 0),
      currentStreak: 0,
      bestScore: rows.reduce((m, r) => Math.max(m, r.score), 0),
      bestGame: null,
      byDifficulty: { easy: by('easy'), medium: by('medium'), hard: by('hard') },
      titles: [],
      me: true,
    };
  }

  /** The top players of one game this month (game chat header). */
  async leaders(tenantId: string, game: string, n = 5) {
    const rows = this.ranked(
      await this.rows(tenantId, { period: 'month', ago: 0, game }),
      'points',
    );
    return rows
      .filter((r) => r.points > 0)
      .slice(0, n)
      .map((r) => ({ userId: r.userId, name: r.name, rank: r.rank, points: r.points }));
  }

  // ---------------------------------------------------------------- after a finished game

  /** The win run a new score row continues (wins in a row including it). */
  async runAfter(tenantId: string, userId: string, won: boolean): Promise<number> {
    if (!won) return 0;
    const prev = await this.db
      .for(tenantId)
      .game_scores.findOne({ userId }, { sort: { at: -1 }, projection: { run: 1, won: 1 } });
    return (prev?.won ? (prev.run ?? 1) : 0) + 1;
  }

  /** "You earned 50 reward points": one quiet notification per person per day, updated. */
  async pointsEarned(
    tenantId: string,
    row: Pick<GameScoreDoc, 'userId' | 'game' | 'points' | 'reward' | 'won' | 'draw'>,
    prefs: GamePrefs | null,
  ) {
    if (row.points <= 0 || prefs?.pointAlerts === false) return;
    const day = new Date().toISOString().slice(0, 10);
    const t = this.db.for(tenantId);
    const today = await t.game_scores
      .aggregate<{ n: number }>([
        { $match: { userId: row.userId, at: { $gte: new Date(`${day}T00:00:00Z`) } } },
        { $group: { _id: null, n: { $sum: '$points' } } },
      ])
      .toArray();
    const title = hubGameTitle(row.game);
    const how = row.won ? 'winning' : row.draw ? 'a draw in' : 'finishing';
    const diff = row.reward?.difficulty ? ` (${row.reward.difficulty})` : '';
    await this.notifications.notifyGame(tenantId, [row.userId], {
      kind: 'game_points',
      roomId: `pts-${row.userId}-${day}`,
      actorId: 'sampconnect',
      actorName: 'Games',
      title: `+${row.points} reward points`,
      preview: `You earned ${row.points} reward points for ${how} ${title}${diff}. ${today[0]?.n ?? row.points} today.`,
      push: false,
      done: 'Earned',
    });
  }

  /**
   * Someone finished a game: bump the board version, tell open leaderboards to refetch, and
   * send rank notifications (top 10, #1, overtaken). At most one pass per workspace every
   * few seconds; a later game inside the window is folded into the next pass.
   */
  changed(tenantId: string) {
    void this.redis.incr(`grkv:${tenantId}`).catch(() => undefined);
    if (this.pending.has(tenantId)) return;
    const wait = Math.max(0, (this.lastPass.get(tenantId) ?? 0) + RANKS_EVERY_MS - Date.now());
    const timer = setTimeout(() => {
      this.pending.delete(tenantId);
      this.lastPass.set(tenantId, Date.now());
      void this.redis.del(`grkt:${tenantId}`).catch(() => undefined);
      this.realtime.toTenant(tenantId, 'games:ranks', { at: Date.now() });
      void this.rankAlerts(tenantId).catch((e) => this.log.warn(`rank alerts: ${String(e)}`));
    }, wait);
    timer.unref?.();
    this.pending.set(tenantId, timer);
  }

  /** Compare this week's top 10 with what each person was last told. */
  async rankAlerts(tenantId: string) {
    const week = periodRange('week', 0).from!.toISOString().slice(0, 10);
    const top = this.ranked(await this.rows(tenantId, { period: 'week', ago: 0 }), 'points')
      .filter((r) => r.points > 0)
      .slice(0, 10);
    if (!top.length) return;
    const t = this.db.for(tenantId);
    const prefs = await t.game_prefs.find({ userId: { $in: top.map((r) => r.userId) } }).toArray();
    const prefBy = new Map(prefs.map((p) => [p.userId, p]));
    for (const r of top) {
      const p = prefBy.get(r.userId);
      const last = p?.lastRank?.week === week ? p.lastRank.rank : null;
      if (last === r.rank) continue;
      await t.game_prefs.updateOne(
        { userId: r.userId },
        {
          $set: { lastRank: { week, rank: r.rank } },
          $setOnInsert: {
            prefs: {
              leaderboards: true,
              invites: 'everyone',
              pointAlerts: true,
              rankAlerts: true,
            } as GamePrefs,
            updatedAt: new Date(),
          },
        },
        { upsert: true },
      );
      if (p?.prefs?.rankAlerts === false) continue;
      if (last !== null && r.rank > last) {
        const above = top[r.rank - 2];
        if (!above) continue;
        await this.notifications.notifyGame(tenantId, [r.userId], {
          kind: 'game_overtaken',
          roomId: `over-${r.userId}-${week}`,
          actorId: above.userId,
          actorName: above.name,
          title: `${above.name} overtook you`,
          preview: `${above.name} passed you on this week's games leaderboard. You're #${r.rank} with ${r.points} points.`,
          push: false,
        });
      } else if (last === null || r.rank < last) {
        const first = r.rank === 1;
        await this.notifications.notifyGame(tenantId, [r.userId], {
          kind: 'game_rank',
          roomId: `rank-${r.userId}-${week}`,
          actorId: 'sampconnect',
          actorName: 'Games',
          title: first ? '👑 You lead the company!' : `🏅 You're #${r.rank} this week`,
          preview: first
            ? `You're #1 on this week's games leaderboard with ${r.points} points.`
            : `You're in this week's top 10: #${r.rank} with ${r.points} points.`,
          push: first,
        });
      }
    }
  }
}
