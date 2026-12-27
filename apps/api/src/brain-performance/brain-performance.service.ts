import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  ACHIEVEMENTS,
  BRAIN_PERFORMANCE_DISCLAIMER,
  BrainPerfPrefsSchema,
  BrainPerfSettingsSchema,
  DEFAULT_BRAIN_PERF_SETTINGS,
  EMPTY_BRAIN_XP,
  IQ_STYLE_LABEL,
  PERF_BOARDS,
  PERF_BOARD_PERIODS,
  PERF_BOARD_SCOPES,
  PERF_CATEGORIES,
  PERF_LEVEL_INFO,
  buildProgress,
  buildSnapshot,
  categoryScore,
  brainIndex,
  brainLevelFor,
  BRAIN_GAMES,
  foldXp,
  hubGameTitle,
  perfCategoryForGame,
  tenantCan,
  type BrainPerfSettings,
  type BrainRun,
  type BrainXpState,
  type Difficulty,
  type PerfBoard,
  type PerfBoardEntry,
  type PerfBoardPeriod,
  type PerfBoardResponse,
  type PerfBoardScope,
  type PerfSnapshot,
  type PerformanceOverview,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { BrainSnapshotDoc, GameScoreDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { GameRanksService } from '../games-hub/game-ranks.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const SCOPE_ORDER: PerfBoardScope[] = [...PERF_BOARD_SCOPES];
const RUN_LIMIT = 3000;
const DAY_MS = 86_400_000;
const WEEKS = 8;

/**
 * Brain Performance Center (docs/brain-performance.md), on the Connect side of the app. Work
 * accounts get everything; personal (network) accounts get their own private dashboard only. Scores are worked out from server-replayed runs only; there is no route that accepts
 * a score, and nobody (admins included) can edit a run, a snapshot or a ranking.
 */
@Injectable()
export class BrainPerformanceService {
  private readonly log = new Logger('BrainPerformance');

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly audit: AuditService,
    private readonly realtime: RealtimePublisher,
    private readonly ranks: GameRanksService,
  ) {}

  // ---------------------------------------------------------------- settings

  async settings(tenantId: string): Promise<{ settings: BrainPerfSettings; version: number }> {
    // Personal (network) accounts: a private dashboard only. No departments or teams there, so no
    // leaderboards, reports or owner rules (docs/brain-performance.md → Connect side).
    if (await this.network.isNetwork(tenantId))
      return {
        settings: { ...DEFAULT_BRAIN_PERF_SETTINGS, leaderboard: 'off', managerView: 'none' },
        version: 0,
      };
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne(
        {},
        { projection: { brainPerformance: 1, brainPerformanceVersion: 1 } },
      );
    return {
      settings: s?.brainPerformance
        ? BrainPerfSettingsSchema.parse(s.brainPerformance)
        : DEFAULT_BRAIN_PERF_SETTINGS,
      version: s?.brainPerformanceVersion ?? 0,
    };
  }

  private assertOwner(ctx: TenantContext) {
    if (!tenantCan(ctx, 'tenant.manage'))
      throw forbidden('Only the workspace owner can change Brain Performance rules');
  }

  private async assertWork(ctx: TenantContext) {
    if (await this.network.isNetwork(ctx.tenantId))
      throw forbidden('Rules and reports belong to your work account');
  }

  async adminSettings(ctx: TenantContext) {
    this.assertOwner(ctx);
    const cur = await this.settings(ctx.tenantId);
    const history = await this.db
      .for(ctx.tenantId)
      .game_config_versions.find(
        { area: 'brain-performance' },
        { sort: { version: -1 }, limit: 20 },
      )
      .toArray();
    return {
      ...cur,
      defaults: DEFAULT_BRAIN_PERF_SETTINGS,
      history: history.map((h) => ({ version: h.version, by: h.by, at: h.at.toISOString() })),
    };
  }

  async setSettings(ctx: TenantContext, body: unknown) {
    this.assertOwner(ctx);
    await this.assertWork(ctx);
    const next = parse(BrainPerfSettingsSchema, body);
    // Levels must climb: each needs at least what the one below needs.
    const order = Object.keys(PERF_LEVEL_INFO) as (keyof typeof next.levels)[];
    for (let i = 1; i < order.length; i++) {
      const a = next.levels[order[i - 1]!];
      const b = next.levels[order[i]!];
      if (b.minIndex < a.minIndex || b.minRuns < a.minRuns || b.minPoints < a.minPoints)
        throw new AppError(
          'VALIDATION_FAILED',
          `${PERF_LEVEL_INFO[order[i]!].label} can't need less than ${PERF_LEVEL_INFO[order[i - 1]!].label}`,
        );
    }
    const t = this.db.for(ctx.tenantId);
    const before = await this.settings(ctx.tenantId);
    const version = before.version + 1;
    const now = new Date();
    try {
      await t.game_config_versions.insertOne({
        area: 'brain-performance',
        version,
        config: next,
        by: ctx.userId,
        at: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError(
          'CONFLICT',
          'Someone else saved the rules just now. Reload and try again',
        );
      throw e;
    }
    // Tracking off opens a pause (runs inside it never count); back on closes it.
    const pauses = [...(await this.pauses(ctx.tenantId))];
    const open = pauses.find((p) => !p.to);
    if (!next.enabled && !open) pauses.push({ from: now, to: null });
    if (next.enabled && open) open.to = now;
    await t.tenant_settings.updateOne(
      {},
      {
        $set: {
          brainPerformance: next,
          brainPerformanceVersion: version,
          brainPerformancePauses: pauses.slice(-50),
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    const fields = Object.keys(next).filter(
      (k) =>
        JSON.stringify((before.settings as Record<string, unknown>)[k]) !==
        JSON.stringify((next as Record<string, unknown>)[k]),
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'brain.performance_rules_changed',
      target: { type: 'game_config', id: `brain-performance:${version}` },
      metadata: { version, fields },
    });
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'brain' });
    return { settings: next, version };
  }

  // ---------------------------------------------------------------- runs

  /**
   * Verified arena runs: the games hub writes one game_scores row per finished brain- game after
   * replaying its moves (with right/wrong/stats/elapsedMs). Runs inside a tracking pause are left
   * out. Nothing here accepts numbers from the device.
   */
  private async runs(tenantId: string, userId: string, days: number): Promise<BrainRun[]> {
    const from = new Date(Date.now() - Math.max(days, 60) * 86_400_000);
    const [rows, pauses] = await Promise.all([
      this.db
        .for(tenantId)
        .game_scores.find(
          { userId, game: { $regex: '^brain-' }, at: { $gte: from } },
          { sort: { at: -1 }, limit: RUN_LIMIT },
        )
        .toArray(),
      this.pauses(tenantId),
    ]);
    const paused = (at: Date) => pauses.some((p) => at >= p.from && (!p.to || at < p.to));
    return rows
      .filter((r) => !paused(r.at))
      .map((r) => scoreRowToRun(r))
      .filter((r): r is BrainRun => r != null);
  }

  private async pauses(tenantId: string) {
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { brainPerformancePauses: 1 } });
    return s?.brainPerformancePauses ?? [];
  }

  /** Record 1: Brain Arena points in the one wallet (game_scores rows of brain- games). */
  private async points(
    tenantId: string,
    userId: string,
  ): Promise<{ points: number; games: number }> {
    const [agg] = await this.db
      .for(tenantId)
      .game_scores.aggregate<{ points: number; games: number }>([
        { $match: { userId, game: { $regex: '^brain-' } } },
        { $group: { _id: null, points: { $sum: '$points' }, games: { $sum: 1 } } },
      ])
      .toArray();
    return { points: agg?.points ?? 0, games: agg?.games ?? 0 };
  }

  /**
   * Lifetime Brain XP. Each verified run is folded in once: only rows newer than the stored total
   * are read, so opening a dashboard costs the same however long someone has played. The write
   * never moves the total backwards when two reads overlap (both work out the same numbers).
   */
  private async xp(
    tenantId: string,
    userId: string,
    settings: BrainPerfSettings,
  ): Promise<BrainXpState> {
    const t = this.db.for(tenantId);
    const [doc, pauses] = await Promise.all([
      t.brain_snapshots.findOne({ userId }, { projection: { xp: 1 } }),
      this.pauses(tenantId),
    ]);
    let state = doc?.xp ?? EMPTY_BRAIN_XP;
    let after = new Date(state.upTo);
    for (;;) {
      const rows = await t.game_scores
        .find(
          { userId, game: { $regex: '^brain-' }, at: { $gt: after } },
          { sort: { at: 1 }, limit: RUN_LIMIT },
        )
        .toArray();
      const last = rows[rows.length - 1];
      if (!last) break;
      after = last.at;
      state = foldXp(
        state,
        rows.flatMap((r) => {
          if (pauses.some((p) => r.at >= p.from && (!p.to || r.at < p.to))) return [];
          const run = scoreRowToRun(r);
          return run ? [{ ...run, daily: r.daily != null }] : [];
        }),
        settings,
      );
      if (rows.length < RUN_LIMIT) break;
    }
    if (state !== doc?.xp)
      await t.brain_snapshots.updateOne(
        {
          userId,
          $or: [{ 'xp.upTo': { $exists: false } }, { 'xp.upTo': { $lt: state.upTo } }],
        },
        { $set: { xp: state } },
      );
    return state;
  }

  /** Snapshot plus levels and skills, from one read of the recent runs. */
  private async refreshAll(tenantId: string, userId: string, tzOffsetMin = 0) {
    const { snap, runs, settings, now } = await this.compute(tenantId, userId, tzOffsetMin);
    const state = await this.xp(tenantId, userId, settings);
    return { snapshot: snap, progress: buildProgress({ state, runs, now, settings }) };
  }

  /** Recompute one person's snapshot (records 2-4) and today's history row. */
  async refresh(tenantId: string, userId: string, tzOffsetMin = 0): Promise<PerfSnapshot> {
    return (await this.compute(tenantId, userId, tzOffsetMin)).snap;
  }

  private async compute(tenantId: string, userId: string, tzOffsetMin: number) {
    const { settings, version } = await this.settings(tenantId);
    const now = new Date();
    const [runs, wallet] = await Promise.all([
      this.runs(tenantId, userId, settings.windowDays),
      this.points(tenantId, userId),
    ]);
    const snap = buildSnapshot({
      runs,
      points: wallet.points,
      now,
      settings,
      catalogueSize: BRAIN_GAMES.length,
      tzOffsetMin,
      rulesVersion: version,
    });
    const period = (days: number) => {
      const s = { ...settings, windowDays: days };
      const cats = PERF_CATEGORIES.map((c) => categoryScore(c, runs, now, s));
      return Object.fromEntries([
        ['overall', brainIndex(cats)],
        ...cats.map((c) => [c.category, c.score] as const),
      ]);
    };
    const t = this.db.for(tenantId);
    await t.brain_snapshots.updateOne(
      { userId },
      {
        $set: {
          index: snap.index,
          iqStyle: snap.iqStyle,
          level: snap.level.level,
          boards: { all: period(settings.windowDays), week: period(7), month: period(30) },
          points: wallet.points,
          games: runs.length,
          lastRunAt: runs[0] ? new Date(runs[0].at) : null,
          rulesVersion: version,
          computedAt: now,
        },
        $setOnInsert: { leaderboard: 'off' },
      },
      { upsert: true },
    );
    if (snap.index != null) {
      const day = now.toISOString().slice(0, 10);
      await t.brain_history.updateOne(
        { userId, day },
        {
          $set: { index: snap.index, iqStyle: snap.iqStyle, level: snap.level.level, at: now },
        },
        { upsert: true },
      );
    }
    return { snap, runs, settings, now };
  }

  // ---------------------------------------------------------------- my dashboard

  async me(ctx: TenantContext, tzOffsetMin = 0) {
    const personal = await this.network.isNetwork(ctx.tenantId);
    const { snapshot, progress } = await this.refreshAll(
      ctx.tenantId,
      ctx.userId,
      clampTz(tzOffsetMin),
    );
    const { settings, version } = await this.settings(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const [mine, history] = await Promise.all([
      t.brain_snapshots.findOne({ userId: ctx.userId }),
      t.brain_history.find({ userId: ctx.userId }, { sort: { day: -1 }, limit: 90 }).toArray(),
    ]);
    const board = await this.myRank(ctx.tenantId, ctx.userId, settings);
    return {
      snapshot,
      progress,
      history: history.reverse().map((h) => ({ day: h.day, index: h.index, iqStyle: h.iqStyle })),
      prefs: { leaderboard: mine?.leaderboard ?? 'off' },
      rank: board,
      rules: {
        version,
        enabled: settings.enabled,
        accuracyWeight: settings.accuracyWeight,
        windowDays: settings.windowDays,
        runsPerCategory: settings.runsPerCategory,
        timers: settings.timers,
        levels: settings.levels,
        leaderboard: settings.leaderboard,
      },
      disclaimer: BRAIN_PERFORMANCE_DISCLAIMER,
      iqStyleLabel: IQ_STYLE_LABEL,
      canManage: !personal && tenantCan(ctx, 'tenant.manage'),
      canReport: !personal && (tenantCan(ctx, 'tenant.manage') || tenantCan(ctx, 'analytics.org')),
    };
  }

  /**
   * The Gaming & Brain Performance Dashboard: every game this person finished, the arena levels
   * and skills, and this month's points among colleagues (work) or connections (personal).
   */
  async overview(ctx: TenantContext, now = new Date()): Promise<PerformanceOverview> {
    const t = this.db.for(ctx.tenantId);
    const personal = await this.network.isNetwork(ctx.tenantId);
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const from = new Date(monday.getTime() - (WEEKS - 1) * 7 * DAY_MS);
    const ms = { $ifNull: ['$elapsedMs', 0] };
    const [{ progress }, [facts], badges, badgeCount, board, friends] = await Promise.all([
      this.refreshAll(ctx.tenantId, ctx.userId),
      t.game_scores
        .aggregate<{
          games: {
            _id: string;
            n: number;
            wins: number;
            ms: number;
            points: number;
            best: number;
            fast: number | null;
          }[];
          weeks: { _id: number; n: number; brain: number; ms: number; points: number }[];
        }>([
          { $match: { userId: ctx.userId } },
          {
            $facet: {
              games: [
                {
                  $group: {
                    _id: '$game',
                    n: { $sum: 1 },
                    wins: { $sum: { $cond: ['$won', 1, 0] } },
                    ms: { $sum: ms },
                    points: { $sum: { $max: [0, '$points'] } },
                    best: { $max: '$score' },
                    fast: {
                      $min: { $cond: [{ $and: ['$won', { $gt: [ms, 0] }] }, '$elapsedMs', null] },
                    },
                  },
                },
                { $sort: { n: -1, _id: 1 } },
              ],
              weeks: [
                { $match: { at: { $gte: from } } },
                {
                  $group: {
                    _id: { $floor: { $divide: [{ $subtract: ['$at', from] }, 7 * DAY_MS] } },
                    n: { $sum: 1 },
                    brain: {
                      $sum: {
                        $cond: [{ $regexMatch: { input: '$game', regex: '^brain-' } }, 1, 0],
                      },
                    },
                    ms: { $sum: ms },
                    points: { $sum: { $max: [0, '$points'] } },
                  },
                },
              ],
            },
          },
        ])
        .toArray(),
      t.game_achievements.find({ userId: ctx.userId }, { sort: { at: -1 }, limit: 8 }).toArray(),
      t.game_achievements.countDocuments({ userId: ctx.userId }),
      this.ranks.board(ctx, { period: 'month', limit: 100 }),
      personal
        ? t.network_connections
            .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: 500 })
            .toArray()
        : null,
    ]);
    const games = facts?.games ?? [];
    const total = (k: 'n' | 'wins' | 'ms' | 'points') => games.reduce((a, g) => a + g[k], 0);
    const known = friends && new Set([ctx.userId, ...friends.map((f) => f.otherUserId)]);
    const people = [...board.rows, ...(board.mine ? [board.mine] : [])]
      .filter((r) => !known || known.has(r.userId))
      .map((r, i) => ({ ...r, rank: known ? i + 1 : r.rank }));
    const top = people.slice(0, 5);
    const me = people.find((r) => r.me);
    if (me && !top.includes(me)) top.push(me);
    return {
      totals: {
        games: total('n'),
        brainGames: games.filter((g) => g._id.startsWith('brain-')).reduce((a, g) => a + g.n, 0),
        wins: total('wins'),
        hours: Math.round(total('ms') / 360_000) / 10,
        points: total('points'),
        achievements: badgeCount,
      },
      progress,
      weekly: Array.from({ length: WEEKS }, (_, i) => {
        const w = facts?.weeks.find((x) => x._id === i);
        return {
          from: new Date(from.getTime() + i * 7 * DAY_MS).toISOString().slice(0, 10),
          games: w?.n ?? 0,
          brain: w?.brain ?? 0,
          minutes: Math.round((w?.ms ?? 0) / 60_000),
          points: w?.points ?? 0,
        };
      }),
      records: games
        .filter((g) => g.wins > 0 || g.best > 0)
        .slice(0, 6)
        .map((g) => ({
          game: g._id,
          title: hubGameTitle(g._id),
          played: g.n,
          wins: g.wins,
          bestScore: g.best,
          fastestMs: g.fast,
        })),
      achievements: badges.map((b) => {
        const info = ACHIEVEMENTS.find((x) => x.id === b.achievementId);
        return {
          id: b.achievementId,
          title: info?.title ?? b.achievementId,
          emoji: info?.emoji ?? '🏅',
          at: b.at.toISOString(),
        };
      }),
      people: {
        kind: personal ? 'friends' : 'colleagues',
        rows: top.map((r) => ({
          rank: r.rank,
          userId: r.userId,
          name: r.name,
          avatarUrl: r.avatarUrl,
          points: r.points,
          played: r.played,
          wins: r.wins,
          me: r.me,
        })),
      },
    };
  }

  async setPrefs(ctx: TenantContext, body: unknown) {
    const p = parse(BrainPerfPrefsSchema, body);
    const { settings } = await this.settings(ctx.tenantId);
    // You can't opt into a wider board than the workspace allows.
    const leaderboard =
      SCOPE_ORDER.indexOf(p.leaderboard) > SCOPE_ORDER.indexOf(settings.leaderboard)
        ? settings.leaderboard
        : p.leaderboard;
    await this.refresh(ctx.tenantId, ctx.userId);
    await this.db
      .for(ctx.tenantId)
      .brain_snapshots.updateOne({ userId: ctx.userId }, { $set: { leaderboard } });
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'games:changed', { scope: 'brain' });
    return { leaderboard };
  }

  private async myRank(tenantId: string, userId: string, s: BrainPerfSettings) {
    const t = this.db.for(tenantId);
    const me = await t.brain_snapshots.findOne({ userId });
    if (!me || me.index == null || s.leaderboard === 'off') return null;
    const above = await t.brain_snapshots.countDocuments({
      leaderboard: { $ne: 'off' },
      index: { $gt: me.index },
      userId: { $ne: userId },
    });
    const total = await t.brain_snapshots.countDocuments({
      leaderboard: { $ne: 'off' },
      index: { $ne: null },
    });
    return { rank: above + 1, of: Math.max(total, above + 1), optedIn: me.leaderboard !== 'off' };
  }

  // ---------------------------------------------------------------- leaderboard

  async leaderboard(ctx: TenantContext, q: Record<string, unknown>): Promise<PerfBoardResponse> {
    const { settings } = await this.settings(ctx.tenantId);
    const board = (PERF_BOARDS as readonly string[]).includes(String(q.board))
      ? (q.board as PerfBoard)
      : 'overall';
    const period = (PERF_BOARD_PERIODS as readonly string[]).includes(String(q.period))
      ? (q.period as PerfBoardPeriod)
      : 'all';
    let scope = (['team', 'department', 'org'] as const).find((s) => s === q.scope) ?? 'org';
    if (SCOPE_ORDER.indexOf(scope) > SCOPE_ORDER.indexOf(settings.leaderboard))
      scope = settings.leaderboard === 'off' ? 'team' : settings.leaderboard;
    const t = this.db.for(ctx.tenantId);
    const me = await t.users.findOne({ _id: ctx.userId }, { projection: { department: 1 } });
    const groups = await t.member_groups
      .find({}, { projection: { name: 1, memberIds: 1 } })
      .toArray();
    const myGroups = groups.filter((g) => g.memberIds.includes(ctx.userId));
    const isAdmin = tenantCan(ctx, 'tenant.manage') || tenantCan(ctx, 'analytics.org');
    const departments = (
      await t.users.distinct('department', { status: 'active', department: { $nin: [null, ''] } })
    )
      .filter((d): d is string => typeof d === 'string')
      .sort();
    const empty: PerfBoardResponse = {
      board,
      period,
      scope,
      entries: [],
      mine: { rank: null, score: null, optedIn: false },
      departments,
      teams: (isAdmin ? groups : myGroups).map((g) => g.name).sort(),
    };
    if (settings.leaderboard === 'off') return empty;
    await this.refreshStale(ctx.tenantId);

    // People who opted into a board at least as wide as this one.
    const wide = SCOPE_ORDER.slice(SCOPE_ORDER.indexOf(scope));
    const filter: Record<string, unknown> = { leaderboard: { $in: wide } };
    let ids: string[] | null = null;
    if (scope === 'team' || q.team) {
      const name = typeof q.team === 'string' ? q.team : null;
      const pool = isAdmin ? groups : myGroups;
      const chosen = name ? pool.filter((g) => g.name === name) : pool;
      ids = [...new Set(chosen.flatMap((g) => g.memberIds))];
    }
    const dept =
      typeof q.department === 'string' && q.department
        ? q.department
        : scope === 'department'
          ? (me?.department ?? null)
          : null;
    if (dept) {
      const inDept = (
        await t.users.find({ department: dept }, { projection: { _id: 1 } }).toArray()
      ).map((u) => u._id);
      ids = ids ? ids.filter((i) => inDept.includes(i)) : inDept;
    }
    if (ids) filter.userId = { $in: ids };
    if (period !== 'all')
      filter.lastRunAt = { $gte: new Date(Date.now() - (period === 'week' ? 7 : 30) * 86_400_000) };
    const key = `boards.${period}.${board}`;
    filter[key] = { $ne: null };
    const rows = await t.brain_snapshots
      .find(filter, { sort: { [key]: -1, points: -1 }, limit: 50 })
      .toArray();
    const users = await t.users
      .find(
        { _id: { $in: rows.map((r) => r.userId) } },
        {
          projection: {
            displayName: 1,
            department: 1,
            avatarKey: 1,
            linkedAvatarUrl: 1,
            tenantId: 1,
          },
        },
      )
      .toArray();
    const byId = new Map(users.map((u) => [u._id, u]));
    const teamOf = (id: string) => groups.find((g) => g.memberIds.includes(id))?.name ?? null;
    const score = (r: BrainSnapshotDoc) => r.boards?.[period]?.[board] ?? 0;
    const entries: PerfBoardEntry[] = rows
      .filter((r) => byId.has(r.userId))
      .map((r, i) => {
        const u = byId.get(r.userId)!;
        return {
          rank: i + 1,
          userId: r.userId,
          name: u.displayName,
          avatarUrl: u.avatarKey
            ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
            : (u.linkedAvatarUrl ?? null),
          department: u.department ?? null,
          team: teamOf(r.userId),
          score: Math.round(score(r)),
          level: r.level,
          brainLevel: brainLevelFor(r.xp?.xp ?? 0, r.xp?.skills.length ?? 0).level,
          points: r.points,
          games: r.games,
          me: r.userId === ctx.userId,
        };
      });
    // Your own place: shown only to you, even when you haven't opted in.
    const mineRow = await t.brain_snapshots.findOne({ userId: ctx.userId });
    const myScore = mineRow?.boards?.[period]?.[board] ?? null;
    let rank: number | null = null;
    if (myScore != null) {
      const above = await t.brain_snapshots.countDocuments({
        ...filter,
        userId: ids ? { $in: ids.filter((i) => i !== ctx.userId) } : { $ne: ctx.userId },
        [key]: { $gt: myScore },
      });
      rank = above + 1;
    }
    return {
      ...empty,
      entries,
      mine: {
        rank,
        score: myScore == null ? null : Math.round(myScore),
        optedIn: !!mineRow && mineRow.leaderboard !== 'off',
      },
    };
  }

  /**
   * Snapshots are recomputed when their owner opens the dashboard; before a board is read, the
   * opted-in people who played since their snapshot are recomputed too (at most 30 per read).
   */
  private async refreshStale(tenantId: string) {
    const t = this.db.for(tenantId);
    const snaps = await t.brain_snapshots
      .find(
        { leaderboard: { $ne: 'off' } },
        { projection: { userId: 1, computedAt: 1, 'xp.upTo': 1 } },
      )
      .toArray();
    if (!snaps.length) return;
    const since = new Date(Math.min(...snaps.map((s) => s.computedAt.getTime())));
    const latest = await t.game_scores
      .aggregate<{ _id: string; at: Date }>([
        {
          $match: {
            userId: { $in: snaps.map((s) => s.userId) },
            game: { $regex: '^brain-' },
            at: { $gt: since },
          },
        },
        { $group: { _id: '$userId', at: { $max: '$at' } } },
      ])
      .toArray();
    const computed = new Map(snaps.map((s) => [s.userId, s.computedAt.getTime()]));
    const stale = new Set([
      ...latest.filter((l) => l.at.getTime() > (computed.get(l._id) ?? 0)).map((l) => l._id),
      // Snapshots from before Brain XP existed.
      ...snaps.filter((s) => !s.xp).map((s) => s.userId),
    ]);
    for (const id of [...stale].slice(0, 30)) await this.refreshAll(tenantId, id);
  }

  // ---------------------------------------------------------------- reports

  /**
   * Aggregate report (owner, or people with organization analytics). Groups smaller than the
   * workspace's minimum group size are folded into "Other" so nobody's scores can be singled out.
   * Individual rows only appear when the manager view allows it AND the person opted in.
   */
  async report(ctx: TenantContext) {
    await this.assertWork(ctx);
    if (!(tenantCan(ctx, 'tenant.manage') || tenantCan(ctx, 'analytics.org')))
      throw forbidden('Only the owner and people with organization analytics see reports');
    const { settings } = await this.settings(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const [snaps, users, active] = await Promise.all([
      t.brain_snapshots.find({ index: { $ne: null } }).toArray(),
      t.users
        .find({ status: 'active' }, { projection: { department: 1, displayName: 1 } })
        .toArray(),
      t.users.countDocuments({ status: 'active' }),
    ]);
    const dept = new Map(users.map((u) => [u._id, u.department || 'No department']));
    const groups = new Map<string, BrainSnapshotDoc[]>();
    for (const s of snaps) {
      const d = dept.get(s.userId);
      if (!d) continue;
      groups.set(d, [...(groups.get(d) ?? []), s]);
    }
    const other: BrainSnapshotDoc[] = [];
    const rows: ReportRow[] = [];
    for (const [name, list] of groups) {
      if (list.length < settings.minGroupSize) other.push(...list);
      else rows.push(reportRow(name, list));
    }
    if (other.length >= settings.minGroupSize) rows.push(reportRow('Other (small groups)', other));
    rows.sort((a, b) => b.people - a.people);
    const individuals =
      settings.managerView === 'team'
        ? snaps
            .filter((s) => s.leaderboard !== 'off' && dept.has(s.userId))
            .map((s) => ({
              name: users.find((u) => u._id === s.userId)?.displayName ?? 'Someone',
              department: dept.get(s.userId) ?? null,
              index: s.index,
              level: s.level,
              games: s.games,
            }))
            .sort((a, b) => (b.index ?? 0) - (a.index ?? 0))
        : [];
    return {
      generatedAt: new Date().toISOString(),
      participation: { active, playing: snaps.length },
      overall: snaps.length >= settings.minGroupSize ? reportRow('Whole workspace', snaps) : null,
      departments: rows,
      hiddenSmallGroups:
        other.length > 0 && other.length < settings.minGroupSize ? other.length : 0,
      minGroupSize: settings.minGroupSize,
      managerView: settings.managerView,
      individuals,
      disclaimer: BRAIN_PERFORMANCE_DISCLAIMER,
    };
  }

  async reportCsv(ctx: TenantContext): Promise<string> {
    const r = await this.report(ctx);
    const head = [
      'Group',
      'People',
      'Average index',
      'Games',
      ...PERF_CATEGORIES.map((c) => `Avg ${c}`),
    ];
    const lines = [
      head,
      ...[r.overall, ...r.departments].filter(Boolean).map((x) => {
        const row = x as ReportRow;
        return [
          row.name,
          String(row.people),
          fmt(row.avgIndex),
          String(row.games),
          ...PERF_CATEGORIES.map((c) => fmt(row.categories[c] ?? null)),
        ];
      }),
    ];
    const csv = lines.map((l) => l.map(csvCell).join(',')).join('\n');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'brain.report_exported',
      metadata: { groups: r.departments.length },
    });
    return `${csv}\n\n${csvCell(BRAIN_PERFORMANCE_DISCLAIMER)}\n`;
  }
}

interface ReportRow {
  name: string;
  people: number;
  avgIndex: number | null;
  games: number;
  categories: Record<string, number | null>;
  levels: Record<string, number>;
}

function reportRow(name: string, list: BrainSnapshotDoc[]): ReportRow {
  const mean = (xs: (number | null | undefined)[]) => {
    const v = xs.filter((x): x is number => typeof x === 'number');
    return v.length ? Math.round((10 * v.reduce((a, b) => a + b, 0)) / v.length) / 10 : null;
  };
  const levels: Record<string, number> = {};
  for (const s of list) levels[s.level] = (levels[s.level] ?? 0) + 1;
  return {
    name,
    people: list.length,
    avgIndex: mean(list.map((s) => s.index)),
    games: list.reduce((a, s) => a + s.games, 0),
    categories: Object.fromEntries(
      PERF_CATEGORIES.map((c) => [c, mean(list.map((s) => s.boards?.all?.[c]))]),
    ),
    levels,
  };
}

function fmt(v: number | null) {
  return v == null ? '' : String(v);
}
function csvCell(v: string) {
  const s = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function clampTz(v: number) {
  return Number.isFinite(v) ? Math.max(-840, Math.min(840, Math.round(v))) : 0;
}

/** A verified game_scores row of a brain- game as an engine run (null: not a scored category). */
export function scoreRowToRun(r: GameScoreDoc): BrainRun | null {
  const category = perfCategoryForGame(r.game);
  if (!category) return null;
  const st = r.stats ?? {};
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  const right = n(r.right) ?? n(st.right) ?? n(st.correct) ?? 0;
  const wrong = n(r.wrong) ?? n(st.wrong) ?? n(st.errors) ?? 0;
  const secs = n(st.secs);
  return {
    id: r._id,
    game: r.game,
    category,
    difficulty: r.difficulty ?? 'easy',
    right: Math.min(right, 100_000),
    wrong: Math.min(wrong, 100_000),
    elapsedMs: Math.min(n(r.elapsedMs) ?? (secs != null ? secs * 1000 : 60_000), 6 * 3_600_000),
    wpm: n(st.wpm) == null ? null : Math.min(n(st.wpm)!, 250),
    completed: r.won || (!r.lost && right >= wrong),
    points: Math.max(0, r.points),
    at: r.at,
  };
}
