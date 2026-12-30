import { Injectable } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  ClaimMissionSchema,
  DEFAULT_MISSION_SETTINGS,
  GOTD_GAME_IDS,
  HUB_GAME_BY_ID,
  MISSION_BY_ID,
  MISSION_PERIODS,
  MissionSettingsSchema,
  PinGameSchema,
  availablePoints,
  enabledHubGames,
  gameOfTheDay,
  hubGameTitle,
  insightsFor,
  missionPeriod,
  outcomeOf,
  pctOf,
  pickMissions,
  rewardTable,
  skillTierFor,
  tenantCan,
  type GameOfTheDayView,
  type GamingDashboard,
  type MissionMetric,
  type MissionSettings,
  type MissionTemplate,
  type MissionView,
  type MissionsView,
  type PeriodStats,
  lockMissions,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { GameScoreDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { PlayerRanksService } from './player-ranks.service.js';
import { CompetitionService } from './competition.service.js';
import { GameRanksService } from './game-ranks.service.js';
import { GameRewardsService } from './game-rewards.service.js';
import { GamesHubService, streakOf } from './games-hub.service.js';

const DAY_MS = 86_400_000;
type Score = Pick<
  GameScoreDoc,
  | 'game'
  | 'mode'
  | 'difficulty'
  | 'score'
  | 'won'
  | 'draw'
  | 'points'
  | 'daily'
  | 'perfect'
  | 'at'
  | 'with'
  | 'lost'
  | 'outcome'
>;
const SCORE_FIELDS = {
  game: 1,
  mode: 1,
  difficulty: 1,
  score: 1,
  won: 1,
  draw: 1,
  points: 1,
  daily: 1,
  perfect: 1,
  at: 1,
  with: 1,
  lost: 1,
  outcome: 1,
} as const;

/**
 * Missions, Game of the Day and the personal gaming dashboard (docs/game-missions.md).
 * Read-only on the hot path: progress is counted from verified results when someone looks;
 * the only write is a claim, which pays once into the rewards wallet.
 */
@Injectable()
export class MissionsService {
  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly games: GamesHubService,
    private readonly rewards: GameRewardsService,
    private readonly ranks: GameRanksService,
    private readonly competition: CompetitionService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly playerRanks: PlayerRanksService,
  ) {}

  // ---------------------------------------------------------------- settings

  async settings(tenantId: string): Promise<MissionSettings> {
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { gameMissions: 1 } });
    return lockMissions(
      (s?.gameMissions && MissionSettingsSchema.safeParse(s.gameMissions).data) ||
        DEFAULT_MISSION_SETTINGS,
    );
  }

  private assertAdmin(ctx: TenantContext) {
    if (!tenantCan(ctx, 'tenant.manage'))
      throw forbidden('Only the workspace owner can change missions');
  }

  async adminView(ctx: TenantContext) {
    this.assertAdmin(ctx);
    const t = this.db.for(ctx.tenantId);
    const [settings, cur, history] = await Promise.all([
      this.settings(ctx.tenantId),
      t.tenant_settings.findOne({}, { projection: { gameMissionsVersion: 1 } }),
      t.game_config_versions
        .find({ area: 'missions' }, { sort: { version: -1 }, limit: 20 })
        .toArray(),
    ]);
    const names = await this.competition.names(
      ctx.tenantId,
      history.map((h) => h.by),
    );
    return {
      settings,
      version: cur?.gameMissionsVersion ?? 0,
      gotdGames: GOTD_GAME_IDS,
      history: history.map((h) => ({
        version: h.version,
        by: names.get(h.by) ?? 'Someone',
        at: h.at.toISOString(),
      })),
    };
  }

  async setSettings(ctx: TenantContext, body: unknown) {
    this.assertAdmin(ctx);
    const next = lockMissions(parse(MissionSettingsSchema, body));
    next.disabled = next.disabled.filter((id) => MISSION_BY_ID[id]);
    next.points = Object.fromEntries(
      Object.entries(next.points).filter(([id]) => MISSION_BY_ID[id]),
    );
    // Keep pins for today onwards only, and only for games that can be featured.
    const today = new Date().toISOString().slice(0, 10);
    next.featured = Object.fromEntries(
      Object.entries(next.featured).filter(([d, g]) => d >= today && GOTD_GAME_IDS.includes(g)),
    );
    const t = this.db.for(ctx.tenantId);
    const before = await this.settings(ctx.tenantId);
    const cur = await t.tenant_settings.findOne({}, { projection: { gameMissionsVersion: 1 } });
    const version = (cur?.gameMissionsVersion ?? 0) + 1;
    const now = new Date();
    try {
      await t.game_config_versions.insertOne({
        area: 'missions',
        version,
        config: next,
        by: ctx.userId,
        at: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError(
          'CONFLICT',
          'Someone else saved missions just now. Reload and try again',
        );
      throw e;
    }
    await t.tenant_settings.updateOne(
      {},
      { $set: { gameMissions: next, gameMissionsVersion: version, updatedAt: now } },
      { upsert: true },
    );
    const fields = Object.keys(next).filter(
      (k) =>
        JSON.stringify((before as Record<string, unknown>)[k]) !==
        JSON.stringify((next as Record<string, unknown>)[k]),
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.missions_changed',
      target: { type: 'game_config', id: `missions:${version}` },
      metadata: { version, fields },
    });
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'settings' });
    return this.adminView(ctx);
  }

  /** Pin (or unpin) the Game of the Day for a date. */
  async pin(ctx: TenantContext, body: unknown) {
    this.assertAdmin(ctx);
    const { day, game } = parse(PinGameSchema, body);
    const s = await this.settings(ctx.tenantId);
    const featured = { ...s.featured };
    if (game) {
      if (!GOTD_GAME_IDS.includes(game))
        throw new AppError(
          'VALIDATION_FAILED',
          'That game can’t be played alone, so it can’t be featured',
        );
      featured[day] = game;
    } else delete featured[day];
    return this.setSettings(ctx, { ...s, featured });
  }

  // ---------------------------------------------------------------- progress

  private async scores(tenantId: string, userId: string, since: Date): Promise<Score[]> {
    return (await this.db
      .for(tenantId)
      .game_scores.find(
        // Games ended at once, skipped through or left count for no mission.
        { userId, at: { $gte: since }, real: { $ne: false } },
        { projection: SCORE_FIELDS, sort: { at: 1 }, limit: 2000 },
      )
      .toArray()) as Score[];
  }

  /** Best score per game before a date (for "beat your best"). */
  private async bestBefore(tenantId: string, userId: string, games: string[], before: Date) {
    if (!games.length) return new Map<string, number>();
    const rows = await this.db
      .for(tenantId)
      .game_scores.aggregate<{ _id: string; best: number }>([
        { $match: { userId, game: { $in: games }, at: { $lt: before } } },
        { $group: { _id: '$game', best: { $max: '$score' } } },
      ])
      .toArray();
    return new Map(rows.map((r) => [r._id, r.best]));
  }

  private progressOf(
    metric: MissionMetric,
    rows: Score[],
    ctx: {
      best: Map<string, number>;
      gotdByDay: Map<string, string>;
      challengeWins: number;
      badges: number;
      streak: number;
    },
  ): number {
    switch (metric) {
      case 'play':
        return rows.length;
      case 'play_easy':
      case 'play_medium':
      case 'play_hard':
        return rows.filter((r) => r.difficulty === metric.slice(5)).length;
      case 'win':
        return rows.filter((r) => r.won).length;
      case 'daily':
        return rows.filter((r) => r.daily).length;
      case 'perfect':
        return rows.filter((r) => r.perfect).length;
      case 'points':
        return rows.reduce((a, r) => a + Math.max(0, r.points), 0);
      case 'variety':
        return new Set(rows.map((r) => r.game)).size;
      case 'together':
        return rows.filter((r) => r.with.length > 0).length;
      case 'team':
        return rows.filter((r) => r.mode === 'teams').length;
      case 'gotd':
        return rows.filter((r) => ctx.gotdByDay.get(r.at.toISOString().slice(0, 10)) === r.game)
          .length;
      case 'beat_best': {
        // Each time a score beats every earlier score in that game (only games played before).
        const best = new Map(ctx.best);
        let n = 0;
        for (const r of rows) {
          const b = best.get(r.game);
          if (b !== undefined && r.score > b) n++;
          if (b === undefined || r.score > b) best.set(r.game, r.score);
        }
        return n;
      }
      case 'challenge_win':
        return ctx.challengeWins;
      case 'badge':
        return ctx.badges;
      case 'streak':
        return ctx.streak;
    }
  }

  /** Everyone's missions for now, with progress worked out from verified results. */
  async list(ctx: TenantContext, now = new Date()): Promise<MissionsView> {
    const s = await this.settings(ctx.tenantId);
    if (!s.enabled)
      return { missions: [], budget: { used: 0, limit: s.monthlyBudget }, enabled: false };
    const picks = MISSION_PERIODS.flatMap((period) => {
      const p = missionPeriod(period, now);
      return pickMissions(s, period, ctx.userId, p.key).map((m) => ({ m, p }));
    });
    const month = missionPeriod('monthly', now);
    const earliest = picks.reduce((a, x) => (x.p.start < a ? x.p.start : a), month.start);
    const t = this.db.for(ctx.tenantId);
    const owner = await this.streaks.ownerOf(ctx.tenantId, ctx.userId);
    const keys = picks.map((x) => `mission:${x.m.id}:${x.p.key}`);
    const games = enabledHubGames(await this.games.settings(ctx.tenantId));
    const needs = new Set(picks.map((x) => x.m.metric));
    const rows = await this.scores(ctx.tenantId, ctx.userId, earliest);
    const [best, claimed, used, challengeWins, badges, streakDays] = await Promise.all([
      needs.has('beat_best')
        ? this.bestBefore(ctx.tenantId, ctx.userId, [...new Set(rows.map((r) => r.game))], earliest)
        : Promise.resolve(new Map<string, number>()),
      this.db
        .for(owner.tenantId)
        .reward_ledger.find(
          { userId: owner.userId, key: { $in: keys } },
          { projection: { key: 1, at: 1 } },
        )
        .toArray(),
      this.budgetUsed(owner, month.start),
      needs.has('challenge_win') ? this.challengeWins(ctx, picks) : Promise.resolve(new Map()),
      needs.has('badge') ? this.badgesSince(ctx, picks) : Promise.resolve(new Map()),
      needs.has('streak')
        ? t.game_scores
            .aggregate<{ _id: string }>([
              {
                $match: {
                  userId: ctx.userId,
                  at: { $gte: new Date(now.getTime() - 60 * DAY_MS) },
                  real: { $ne: false },
                },
              },
              { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at' } } } },
            ])
            .toArray()
        : Promise.resolve([] as { _id: string }[]),
    ]);
    const gotdByDay = new Map<string, string>();
    for (let d = earliest.getTime(); d <= now.getTime(); d += DAY_MS) {
      const day = new Date(d).toISOString().slice(0, 10);
      const g = gameOfTheDay(s, games, ctx.tenantId, day);
      if (g) gotdByDay.set(day, g.id);
    }
    const claimedAt = new Map(claimed.map((c) => [c.key, c.at.toISOString()]));
    const streak = streakOf(
      streakDays.map((d) => d._id),
      now.toISOString().slice(0, 10),
    ).current;
    const missions = picks.map(({ m, p }): MissionView => {
      const inPeriod = rows.filter((r) => r.at >= p.start && r.at < p.end);
      const progress = Math.min(
        m.target,
        this.progressOf(m.metric, inPeriod, {
          best,
          gotdByDay,
          challengeWins: (challengeWins as Map<string, number>).get(p.key) ?? 0,
          badges: (badges as Map<string, number>).get(p.key) ?? 0,
          streak,
        }),
      );
      const key = `${m.id}:${p.key}`;
      const at = claimedAt.get(`mission:${key}`) ?? null;
      return {
        key,
        id: m.id,
        period: m.period,
        title: m.title,
        description: m.description,
        emoji: m.emoji,
        difficulty: m.difficulty,
        points: m.points,
        progress,
        target: m.target,
        percent: Math.round((progress / m.target) * 100),
        status: at ? 'claimed' : progress >= m.target ? 'complete' : 'active',
        endsAt: p.end.toISOString(),
        claimedAt: at,
      };
    });
    return { missions, budget: { used, limit: s.monthlyBudget }, enabled: true };
  }

  private async budgetUsed(owner: { tenantId: string; userId: string }, since: Date) {
    const [r] = await this.db
      .for(owner.tenantId)
      .reward_ledger.aggregate<{ n: number }>([
        { $match: { userId: owner.userId, key: { $regex: '^mission:' }, at: { $gte: since } } },
        { $group: { _id: null, n: { $sum: '$amount' } } },
      ])
      .toArray();
    return r?.n ?? 0;
  }

  private async challengeWins(
    ctx: TenantContext,
    picks: { m: MissionTemplate; p: { key: string; start: Date; end: Date } }[],
  ) {
    const out = new Map<string, number>();
    for (const { m, p } of picks.filter((x) => x.m.metric === 'challenge_win')) {
      out.set(
        p.key,
        await this.db.for(ctx.tenantId).game_matches.countDocuments({
          playerIds: ctx.userId,
          at: { $gte: p.start, $lt: p.end },
          state: { $in: ['settled', 'upheld'] },
          lines: { $elemMatch: { userId: ctx.userId, result: 'win' } },
        }),
      );
      void m;
    }
    return out;
  }

  private async badgesSince(
    ctx: TenantContext,
    picks: { m: MissionTemplate; p: { key: string; start: Date; end: Date } }[],
  ) {
    const out = new Map<string, number>();
    for (const { p } of picks.filter((x) => x.m.metric === 'badge'))
      out.set(
        p.key,
        await this.db.for(ctx.tenantId).game_achievements.countDocuments({
          userId: ctx.userId,
          at: { $gte: p.start, $lt: p.end },
        }),
      );
    return out;
  }

  /** Claim a finished mission's points: checked again on the server, paid once. */
  async claim(ctx: TenantContext, body: unknown) {
    const { key } = parse(ClaimMissionSchema, body);
    const view = await this.list(ctx);
    const m = view.missions.find((x) => x.key === key);
    if (!m) throw notFound('That mission isn’t yours or has ended');
    if (m.status === 'claimed') return { mission: m, credited: 0, budget: view.budget };
    if (m.status !== 'complete')
      throw new AppError('VALIDATION_FAILED', 'Finish the mission first');
    const left = Math.max(0, view.budget.limit - view.budget.used);
    if (left <= 0)
      throw new AppError(
        'VALIDATION_FAILED',
        'You’ve claimed this month’s mission SampCoins. New ones open on the 1st.',
      );
    const amount = Math.min(m.points, left);
    const owner = await this.streaks.ownerOf(ctx.tenantId, ctx.userId);
    const credited = await this.streaks.giveXp(
      owner,
      amount,
      new Date().toISOString().slice(0, 10),
      {
        key: `mission:${key}`,
        category: 'game',
        title: `Mission: ${m.title}`,
        detail:
          amount < m.points
            ? `${amount} of ${m.points} SC: the rest is over this month’s mission budget.`
            : `${m.description} Checked by the server from your finished games.`,
        ref: { kind: 'mission', id: key },
      },
      true,
    );
    this.realtime.toUsers(ctx.tenantId, [ctx.userId], 'games:changed', { scope: 'me' });
    const after = await this.list(ctx);
    return {
      mission: after.missions.find((x) => x.key === key) ?? m,
      credited,
      budget: after.budget,
    };
  }

  // ---------------------------------------------------------------- Game of the Day

  async gameOfTheDay(ctx: TenantContext, now = new Date()): Promise<GameOfTheDayView | null> {
    const [s, gs] = await Promise.all([
      this.settings(ctx.tenantId),
      this.games.settings(ctx.tenantId),
    ]);
    const day = now.toISOString().slice(0, 10);
    const g = gameOfTheDay(s, enabledHubGames(gs), ctx.tenantId, day);
    if (!g) return null;
    const p = missionPeriod('daily', now);
    const t = this.db.for(ctx.tenantId);
    const [config, top, players, mine] = await Promise.all([
      this.rewards.config(now),
      t.game_scores
        .aggregate<{ _id: string; points: number; score: number }>([
          { $match: { game: g.id, at: { $gte: p.start, $lt: p.end }, hidden: { $ne: true } } },
          {
            $group: {
              _id: '$userId',
              points: { $sum: '$points' },
              score: { $max: '$score' },
              first: { $min: '$at' },
            },
          },
          { $sort: { points: -1, score: -1, first: 1 } },
          { $limit: 10 },
        ])
        .toArray(),
      t.game_scores.distinct('userId', { game: g.id, at: { $gte: p.start, $lt: p.end } }),
      t.game_scores
        .find(
          { userId: ctx.userId, game: g.id, at: { $gte: p.start, $lt: p.end } },
          { projection: { score: 1 } },
        )
        .toArray(),
    ]);
    const names = await this.competition.names(
      ctx.tenantId,
      top.map((r) => r._id),
    );
    const table = rewardTable(config, g.id, now);
    const pts = (d: 'easy' | 'medium' | 'hard') =>
      table.enabled ? (table.rows.find((r) => r.difficulty === d)?.base ?? 0) : 0;
    const bonusTpl =
      s.enabled && !s.disabled.includes('d-gotd')
        ? (s.points['d-gotd'] ?? MISSION_BY_ID['d-gotd']!.points)
        : 0;
    const myRank = top.findIndex((r) => r._id === ctx.userId);
    return {
      day,
      game: g.id,
      title: g.title,
      emoji: g.emoji,
      blurb: g.blurb,
      minutes: g.minutes,
      difficulty: g.difficulty,
      pinned: s.featured[day] === g.id,
      endsAt: p.end.toISOString(),
      points: { easy: pts('easy'), medium: pts('medium'), hard: pts('hard') },
      bonus: bonusTpl,
      players: players.length,
      board: top.map((r, i) => ({
        rank: i + 1,
        userId: r._id,
        name: names.get(r._id) ?? 'Someone',
        points: r.points,
        score: r.score,
        me: r._id === ctx.userId,
      })),
      mine: {
        played: mine.length > 0,
        best: mine.length ? Math.max(...mine.map((x) => x.score)) : null,
        rank: myRank >= 0 ? myRank + 1 : null,
      },
    };
  }

  // ---------------------------------------------------------------- dashboard

  private stats(rows: Score[]): PeriodStats {
    const played = rows.length;
    const wins = rows.filter((r) => r.won).length;
    const done = rows.map((r) => outcomeOf(r)).filter((o) => o !== 'left').length;
    return {
      played,
      wins,
      points: rows.reduce((a, r) => a + Math.max(0, r.points), 0),
      winRate: pctOf(wins, done),
    };
  }

  async dashboard(ctx: TenantContext, now = new Date()): Promise<GamingDashboard> {
    const t = this.db.for(ctx.tenantId);
    const week = missionPeriod('weekly', now);
    const month = missionPeriod('monthly', now);
    const lastWeek = new Date(week.start.getTime() - 7 * DAY_MS);
    const lastMonth = new Date(
      Date.UTC(month.start.getUTCFullYear(), month.start.getUTCMonth() - 1, 1),
    );
    const from = lastWeek < lastMonth ? lastWeek : lastMonth;
    const owner = await this.streaks.ownerOf(ctx.tenantId, ctx.userId);
    const [
      user,
      missions,
      gotd,
      saved,
      rows,
      achievements,
      profile,
      weekBoard,
      monthBoard,
      days,
      records,
    ] = await Promise.all([
      t.users.findOne({ _id: ctx.userId }, { projection: { displayName: 1 } }),
      this.list(ctx, now),
      this.gameOfTheDay(ctx, now),
      this.games.unfinished(ctx),
      this.scores(ctx.tenantId, ctx.userId, from),
      t.game_achievements.find({ userId: ctx.userId }, { sort: { at: -1 }, limit: 5 }).toArray(),
      this.streaks.profile(owner),
      this.ranks.board(ctx, { period: 'week', limit: 1 }).catch(() => null),
      this.ranks.board(ctx, { period: 'month', limit: 1 }).catch(() => null),
      t.game_scores
        .aggregate<{ _id: string }>([
          { $match: { userId: ctx.userId } },
          { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at' } } } },
          { $sort: { _id: -1 } },
          { $limit: 400 },
        ])
        .toArray(),
      this.competition.records(ctx),
    ]);
    const rankOf = (b: typeof weekBoard) =>
      b ? (b.mine?.rank ?? b.rows.find((r) => r.userId === ctx.userId)?.rank ?? null) : null;
    const between = (a: Date, b: Date) => rows.filter((r) => r.at >= a && r.at < b);
    const weekNow = this.stats(between(week.start, week.end));
    const weekBefore = this.stats(between(lastWeek, week.start));
    const monthNow = this.stats(between(month.start, month.end));
    const monthBefore = this.stats(between(lastMonth, month.start));
    const streak = streakOf(
      days.map((d) => d._id),
      now.toISOString().slice(0, 10),
    );
    const perGame = new Map<string, number>();
    for (const r of rows) if (r.won) perGame.set(r.game, (perGame.get(r.game) ?? 0) + 1);
    const bestGame = [...perGame.entries()].sort((a, b) => b[1] - a[1])[0];
    // Suggested 1v1: fairest opponents in your most played two-player game.
    const twoPlayer = [...new Set(rows.map((r) => r.game))].find((g) =>
      HUB_GAME_BY_ID[g]?.modes.includes('two'),
    );
    let suggested: GamingDashboard['suggested'] = [];
    if (twoPlayer) {
      const candidates = await this.games.challengeCandidates(ctx).catch(() => [] as string[]);
      const opp = candidates.length
        ? await this.competition.opponents(ctx, twoPlayer, candidates).catch(() => [])
        : [];
      suggested = opp
        .filter((o) => o.fair)
        .slice(0, 3)
        .map((o) => ({
          userId: o.userId,
          name: o.name,
          game: twoPlayer,
          tier: skillTierFor(o.rating, this.playerRanks.rules().games),
        }));
    }
    const lifetime = profile.xp + (profile.comp?.earned ?? 0);
    return {
      name: (user?.displayName ?? '').split(' ')[0] || 'there',
      rank: {
        week: rankOf(weekBoard),
        month: rankOf(monthBoard),
        players: weekBoard?.totalPlayers ?? 0,
      },
      points: {
        available: availablePoints(profile),
        lifetime,
        competitive: (profile.comp?.earned ?? 0) - (profile.comp?.deducted ?? 0),
      },
      streak,
      missions: missions.missions.filter((m) => m.status !== 'claimed'),
      claimable: missions.missions.filter((m) => m.status === 'complete').length,
      gameOfTheDay: gotd,
      resume: saved.slice(0, 4).map((u) => ({
        sessionId: u.sessionId,
        game: u.game,
        title: hubGameTitle(u.game),
        difficulty: u.difficulty,
        daily: u.daily,
        updatedAt: u.updatedAt,
      })),
      achievements: achievements.map((a) => {
        const info = this.playerRanks.achievement(a.achievementId);
        return {
          id: a.achievementId,
          title: info?.title ?? a.achievementId,
          emoji: info?.emoji ?? '🏅',
          at: a.at.toISOString(),
        };
      }),
      victories: rows
        .filter((r) => r.won)
        .slice(-5)
        .reverse()
        .map((r, i) => ({
          id: `${r.game}-${r.at.getTime()}-${i}`,
          game: r.game,
          title: hubGameTitle(r.game),
          points: r.points,
          at: r.at.toISOString(),
        })),
      record: {
        wins: records.wins,
        losses: records.losses,
        draws: records.draws,
        winRate: records.winPercent,
      },
      suggested,
      week: { now: weekNow, before: weekBefore },
      month: { now: monthNow, before: monthBefore },
      bestGame: bestGame
        ? { game: bestGame[0], title: hubGameTitle(bestGame[0]), wins: bestGame[1] }
        : null,
      insights: insightsFor({ now: weekNow, before: weekBefore }),
    };
  }
}
