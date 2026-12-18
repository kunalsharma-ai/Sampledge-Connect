import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import {
  CreateBattleSchema,
  CreateTeamSchema,
  DEFAULT_TEAM_SETTINGS,
  GamesSettingsSchema,
  HUB_GAME_BY_ID,
  STAKES_LABELS,
  TEAM_BOARD_PERIODS,
  TeamPeopleSchema,
  TeamPersonSchema,
  TeamSettingsSchema,
  UpdateTeamSchema,
  gamerNameKey,
  gamerNameProblem,
  hubGameTitle,
  settleMatch,
  stakesPreview,
  teamBadges,
  tenantCan,
  type BattleSide,
  type BattleView,
  type TeamBoardPeriod,
  type TeamBoardRow,
  type TeamSettings,
  type TeamView,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import type { GameBattleDoc, GameTeamDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { CompetitionService } from './competition.service.js';
import { startOfMonth, startOfWeek, streakOf } from './periods.js';

const DAY_MS = 86_400_000;
const ANSWER_MS = DAY_MS;
const BOARD_TTL_S = 30;

type Points = {
  points: number;
  played: number;
  wins: number;
  active: Set<string>;
  byUser: Map<string, number>;
};

/**
 * Teams and team-vs-team battles (docs/game-teams.md). Team points are members' verified game
 * points while in the team; battles settle once into the one rewards wallet as `team` matches.
 */
@Injectable()
export class TeamsService {
  private readonly log = new Logger('GameTeams');

  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly competition: CompetitionService,
    private readonly conversations: ConversationsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  // ---------------------------------------------------------------- settings

  async settings(tenantId: string): Promise<TeamSettings> {
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { gameTeams: 1, games: 1 } });
    const games = GamesSettingsSchema.safeParse(s?.games ?? {}).data;
    const teams = s?.gameTeams
      ? (TeamSettingsSchema.safeParse(s.gameTeams).data ?? DEFAULT_TEAM_SETTINGS)
      : DEFAULT_TEAM_SETTINGS;
    return games && !games.enabled ? { ...teams, enabled: false } : teams;
  }

  private isAdmin(ctx: TenantContext) {
    return tenantCan(ctx, 'tenant.manage');
  }

  async adminView(ctx: TenantContext) {
    if (!this.isAdmin(ctx)) throw forbidden('Only the workspace owner can change team rules');
    const t = this.db.for(ctx.tenantId);
    const [cur, history] = await Promise.all([
      t.tenant_settings.findOne({}, { projection: { gameTeams: 1, gameTeamsVersion: 1 } }),
      t.game_config_versions
        .find({ area: 'teams' }, { sort: { version: -1 }, limit: 20 })
        .toArray(),
    ]);
    const names = await this.competition.names(
      ctx.tenantId,
      history.map((h) => h.by),
    );
    return {
      settings: cur?.gameTeams
        ? (TeamSettingsSchema.safeParse(cur.gameTeams).data ?? DEFAULT_TEAM_SETTINGS)
        : DEFAULT_TEAM_SETTINGS,
      version: cur?.gameTeamsVersion ?? 0,
      history: history.map((h) => ({
        version: h.version,
        by: names.get(h.by) ?? 'Someone',
        at: h.at.toISOString(),
      })),
    };
  }

  async setSettings(ctx: TenantContext, body: unknown) {
    if (!this.isAdmin(ctx)) throw forbidden('Only the workspace owner can change team rules');
    const next = parse(TeamSettingsSchema, body);
    const t = this.db.for(ctx.tenantId);
    const cur = await t.tenant_settings.findOne(
      {},
      { projection: { gameTeams: 1, gameTeamsVersion: 1 } },
    );
    const before = (cur?.gameTeams ?? DEFAULT_TEAM_SETTINGS) as Record<string, unknown>;
    const version = (cur?.gameTeamsVersion ?? 0) + 1;
    const now = new Date();
    try {
      await t.game_config_versions.insertOne({
        area: 'teams',
        version,
        config: next,
        by: ctx.userId,
        at: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError(
          'CONFLICT',
          'Someone else saved team rules just now. Reload and try again',
        );
      throw e;
    }
    await t.tenant_settings.updateOne(
      {},
      { $set: { gameTeams: next, gameTeamsVersion: version, updatedAt: now } },
      { upsert: true },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.teams_rules_changed',
      target: { type: 'game_config', id: `teams:${version}` },
      metadata: {
        version,
        fields: Object.keys(next).filter(
          (k) => JSON.stringify(before[k]) !== JSON.stringify((next as Record<string, unknown>)[k]),
        ),
      },
    });
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'teams' });
    return this.adminView(ctx);
  }

  // ---------------------------------------------------------------- helpers

  /** Player names (gaming name when set, else first name). */
  private async names(tenantId: string, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const t = this.db.for(tenantId);
    const [users, prefs] = await Promise.all([
      this.competition.names(tenantId, ids),
      t.game_prefs
        .find(
          { userId: { $in: [...new Set(ids)] }, gamerName: { $exists: true } },
          { projection: { userId: 1, gamerName: 1 } },
        )
        .toArray(),
    ]);
    for (const p of prefs) if (p.gamerName) users.set(p.userId, p.gamerName);
    return users;
  }

  private async load(tenantId: string, id: string): Promise<GameTeamDoc> {
    const team = await this.db.for(tenantId).game_teams.findOne({ _id: id, archivedAt: null });
    if (!team) throw notFound('That team doesn’t exist any more');
    return team;
  }

  private role(team: GameTeamDoc, userId: string) {
    return team.members.find((m) => m.userId === userId)?.role ?? null;
  }

  private assertCaptain(ctx: TenantContext, team: GameTeamDoc) {
    if (team.captainId !== ctx.userId) throw forbidden('Only the team captain can do that');
  }

  private async assertOn(ctx: TenantContext) {
    const s = await this.settings(ctx.tenantId);
    if (!s.enabled) throw forbidden('Teams are switched off in this workspace');
    return s;
  }

  private async myTeamCount(tenantId: string, userId: string) {
    return this.db
      .for(tenantId)
      .game_teams.countDocuments({ 'members.userId': userId, archivedAt: null });
  }

  private changed(tenantId: string, userIds: string[]) {
    this.realtime.toUsers(tenantId, [...new Set(userIds)], 'games:changed', { scope: 'teams' });
    void this.redis
      .del(...TEAM_BOARD_PERIODS.map((p) => `gtb:${tenantId}:${p}`))
      .catch(() => undefined);
  }

  /** Keep the team chat's members in line (only once someone opened it). */
  private async syncChat(ctx: TenantContext, team: GameTeamDoc, create: boolean) {
    return this.conversations.gameRoomChat(
      ctx,
      {
        roomId: `team:${team._id}`,
        team: null,
        name: `${team.emoji} ${team.name} · team chat`,
        memberIds: team.archivedAt ? [] : team.members.map((m) => m.userId),
      },
      create,
    );
  }

  /**
   * Members' verified game points per team since `since`, counting only games finished while
   * they were in the team (hour buckets keep it one cheap aggregate).
   */
  private async teamPoints(
    tenantId: string,
    teams: GameTeamDoc[],
    since: Date | null,
  ): Promise<Map<string, Points>> {
    const ids = [...new Set(teams.flatMap((t) => t.members.map((m) => m.userId)))];
    const out = new Map<string, Points>();
    for (const team of teams)
      out.set(team._id, { points: 0, played: 0, wins: 0, active: new Set(), byUser: new Map() });
    if (!ids.length) return out;
    const rows = await this.db
      .for(tenantId)
      .game_scores.aggregate<{
        _id: { u: string; h: string };
        points: number;
        played: number;
        wins: number;
      }>([
        { $match: { userId: { $in: ids }, ...(since ? { at: { $gte: since } } : {}) } },
        {
          $group: {
            _id: {
              u: '$userId',
              h: { $dateToString: { format: '%Y-%m-%dT%H', date: '$at' } },
            },
            points: { $sum: { $max: [0, '$points'] } },
            played: { $sum: 1 },
            wins: { $sum: { $cond: ['$won', 1, 0] } },
          },
        },
      ])
      .toArray();
    const byUser = new Map<string, typeof rows>();
    for (const r of rows) {
      const list = byUser.get(r._id.u) ?? [];
      list.push(r);
      byUser.set(r._id.u, list);
    }
    for (const team of teams) {
      const acc = out.get(team._id)!;
      for (const m of team.members) {
        const joined = m.joinedAt.toISOString().slice(0, 13);
        for (const r of byUser.get(m.userId) ?? []) {
          if (r._id.h < joined) continue;
          acc.points += r.points;
          acc.played += r.played;
          acc.wins += r.wins;
          acc.active.add(m.userId);
          acc.byUser.set(m.userId, (acc.byUser.get(m.userId) ?? 0) + r.points);
        }
      }
    }
    return out;
  }

  private since(period: TeamBoardPeriod, now = new Date()) {
    return period === 'week' ? startOfWeek(now) : period === 'month' ? startOfMonth(now) : null;
  }

  // ---------------------------------------------------------------- boards

  async board(
    ctx: TenantContext,
    periodRaw?: string,
  ): Promise<{ period: TeamBoardPeriod; rows: TeamBoardRow[] }> {
    const period = (TEAM_BOARD_PERIODS as readonly string[]).includes(periodRaw ?? '')
      ? (periodRaw as TeamBoardPeriod)
      : 'week';
    const key = `gtb:${ctx.tenantId}:${period}`;
    let rows: Omit<TeamBoardRow, 'mine'>[] | null = null;
    const cached = await this.redis.get(key).catch(() => null);
    if (cached) rows = JSON.parse(cached) as Omit<TeamBoardRow, 'mine'>[];
    if (!rows) {
      const teams = await this.db
        .for(ctx.tenantId)
        .game_teams.find({ archivedAt: null }, { limit: 500 })
        .toArray();
      const pts = await this.teamPoints(ctx.tenantId, teams, this.since(period));
      rows = teams
        .map((team) => {
          const p = pts.get(team._id)!;
          return {
            rank: 0,
            teamId: team._id,
            name: team.name,
            emoji: team.emoji,
            color: team.color,
            points: p.points,
            played: p.played,
            wins: p.wins,
            members: team.members.length,
            active: p.active.size,
            createdAt: team.createdAt.getTime(),
          };
        })
        .sort((a, b) => b.points - a.points || b.wins - a.wins || a.createdAt - b.createdAt)
        .map(({ createdAt: _c, ...r }, i) => ({ ...r, rank: i + 1 }));
      void this.redis.set(key, JSON.stringify(rows), 'EX', BOARD_TTL_S).catch(() => undefined);
    }
    const mine = new Set(
      (
        await this.db
          .for(ctx.tenantId)
          .game_teams.find(
            { 'members.userId': ctx.userId, archivedAt: null },
            { projection: { _id: 1 } },
          )
          .toArray()
      ).map((t) => t._id),
    );
    return { period, rows: rows.map((r) => ({ ...r, mine: mine.has(r.teamId) })) };
  }

  // ---------------------------------------------------------------- teams

  private summary(ctx: TenantContext, team: GameTeamDoc, pointsWeek = 0): TeamView {
    return {
      id: team._id,
      name: team.name,
      emoji: team.emoji,
      color: team.color,
      description: team.description,
      visibility: team.visibility,
      captainId: team.captainId,
      memberCount: team.members.length,
      mine: this.role(team, ctx.userId),
      invited: team.invited.includes(ctx.userId),
      createdAt: team.createdAt.toISOString(),
      pointsWeek,
    };
  }

  async list(ctx: TenantContext, q?: string) {
    const s = await this.settings(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const filter: Record<string, unknown> = {
      archivedAt: null,
      $or: [{ visibility: 'public' }, { 'members.userId': ctx.userId }, { invited: ctx.userId }],
    };
    if (q?.trim())
      filter.name = { $regex: q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    const teams = await t.game_teams.find(filter, { sort: { createdAt: 1 }, limit: 200 }).toArray();
    const board = await this.board(ctx, 'week');
    const pts = new Map(board.rows.map((r) => [r.teamId, r.points]));
    const views = teams.map((team) => this.summary(ctx, team, pts.get(team._id) ?? 0));
    return {
      settings: s,
      canCreate: s.enabled && (s.whoCanCreate === 'everyone' || this.isAdmin(ctx)),
      mine: views.filter((v) => v.mine),
      invites: views.filter((v) => v.invited && !v.mine),
      teams: views.filter((v) => !v.mine).sort((a, b) => b.pointsWeek - a.pointsWeek),
    };
  }

  async view(ctx: TenantContext, id: string): Promise<TeamView> {
    const team = await this.load(ctx.tenantId, id);
    if (
      team.visibility === 'private' &&
      !this.role(team, ctx.userId) &&
      !team.invited.includes(ctx.userId) &&
      !this.isAdmin(ctx)
    )
      throw notFound('That team is private');
    const now = new Date();
    const [week, month, all, names, boardW, boardM, days] = await Promise.all([
      this.teamPoints(ctx.tenantId, [team], this.since('week', now)),
      this.teamPoints(ctx.tenantId, [team], this.since('month', now)),
      this.teamPoints(ctx.tenantId, [team], null),
      this.names(
        ctx.tenantId,
        team.members.map((m) => m.userId),
      ),
      this.board(ctx, 'week'),
      this.board(ctx, 'month'),
      this.db
        .for(ctx.tenantId)
        .game_scores.aggregate<{ _id: string }>([
          {
            $match: {
              userId: { $in: team.members.map((m) => m.userId) },
              at: { $gte: new Date(now.getTime() - 120 * DAY_MS) },
            },
          },
          { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at' } } } },
        ])
        .toArray(),
    ]);
    const w = week.get(team._id)!;
    const a = all.get(team._id)!;
    const facts = {
      members: team.members.length,
      played: a.played,
      battleWins: team.battles.wins,
      bestRun: team.battles.bestRun,
    };
    return {
      ...this.summary(ctx, team, w.points),
      members: team.members
        .map((m) => ({
          userId: m.userId,
          name: names.get(m.userId) ?? 'Someone',
          role: m.role,
          joinedAt: m.joinedAt.toISOString(),
          pointsWeek: w.byUser.get(m.userId) ?? 0,
        }))
        .sort((x, y) =>
          x.role === 'captain' ? -1 : y.role === 'captain' ? 1 : y.pointsWeek - x.pointsWeek,
        ),
      stats: {
        points: { week: w.points, month: month.get(team._id)!.points, all: a.points },
        played: a.played,
        wins: a.wins,
        participation: team.members.length
          ? Math.round((w.active.size / team.members.length) * 100)
          : 0,
        streak: streakOf(
          days.map((d) => d._id),
          now.toISOString().slice(0, 10),
        ).current,
        battles: team.battles,
        rank: {
          week: boardW.rows.find((r) => r.teamId === team._id)?.rank ?? null,
          month: boardM.rows.find((r) => r.teamId === team._id)?.rank ?? null,
        },
      },
      badges: teamBadges(facts),
    };
  }

  async create(ctx: TenantContext, body: unknown): Promise<TeamView> {
    const s = await this.assertOn(ctx);
    if (s.whoCanCreate === 'admins' && !this.isAdmin(ctx))
      throw forbidden('Only admins can start teams in this workspace');
    const r = parse(CreateTeamSchema, body);
    const t = this.db.for(ctx.tenantId);
    const again = await t.game_teams.findOne({ clientId: r.clientId });
    if (again) return this.view(ctx, again._id);
    const problem = gamerNameProblem(r.name);
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    if ((await this.myTeamCount(ctx.tenantId, ctx.userId)) >= s.maxTeamsPerPerson)
      throw new AppError(
        'VALIDATION_FAILED',
        s.maxTeamsPerPerson === 1
          ? 'You’re already in a team. Leave it first to start another.'
          : `You can be in ${s.maxTeamsPerPerson} teams at most`,
      );
    const now = new Date();
    let team: GameTeamDoc;
    try {
      team = await t.game_teams.insertOne({
        name: r.name.replace(/\s+/g, ' '),
        nameKey: gamerNameKey(r.name),
        emoji: r.emoji,
        color: r.color,
        description: r.description,
        visibility: r.visibility,
        captainId: ctx.userId,
        members: [{ userId: ctx.userId, role: 'captain', joinedAt: now }],
        invited: [],
        battles: { wins: 0, losses: 0, draws: 0, run: 0, bestRun: 0 },
        createdBy: ctx.userId,
        clientId: r.clientId,
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const dup = await t.game_teams.findOne({ clientId: r.clientId });
        if (dup) return this.view(ctx, dup._id);
        throw new AppError('CONFLICT', 'A team with that name already exists');
      }
      throw e;
    }
    this.changed(ctx.tenantId, [ctx.userId]);
    return this.view(ctx, team._id);
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<TeamView> {
    const team = await this.load(ctx.tenantId, id);
    this.assertCaptain(ctx, team);
    const r = parse(UpdateTeamSchema, body);
    const set: Partial<GameTeamDoc> = { updatedAt: new Date() };
    if (r.name !== undefined && r.name !== team.name) {
      const problem = gamerNameProblem(r.name);
      if (problem) throw new AppError('VALIDATION_FAILED', problem);
      set.name = r.name.replace(/\s+/g, ' ');
      set.nameKey = gamerNameKey(r.name);
    }
    if (r.emoji !== undefined) set.emoji = r.emoji;
    if (r.color !== undefined) set.color = r.color;
    if (r.description !== undefined) set.description = r.description;
    if (r.visibility !== undefined) set.visibility = r.visibility;
    try {
      await this.db.for(ctx.tenantId).game_teams.updateOne({ _id: id }, { $set: set });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError('CONFLICT', 'A team with that name already exists');
      throw e;
    }
    this.changed(
      ctx.tenantId,
      team.members.map((m) => m.userId),
    );
    return this.view(ctx, id);
  }

  async join(ctx: TenantContext, id: string): Promise<TeamView> {
    const s = await this.assertOn(ctx);
    const team = await this.load(ctx.tenantId, id);
    if (this.role(team, ctx.userId)) return this.view(ctx, id);
    if (team.visibility === 'private' && !team.invited.includes(ctx.userId))
      throw forbidden('This team is private: ask its captain for an invite');
    if (team.members.length >= s.maxSize)
      throw new AppError('VALIDATION_FAILED', 'This team is full');
    if ((await this.myTeamCount(ctx.tenantId, ctx.userId)) >= s.maxTeamsPerPerson)
      throw new AppError(
        'VALIDATION_FAILED',
        s.maxTeamsPerPerson === 1
          ? 'You’re already in a team. Leave it first to join another.'
          : `You can be in ${s.maxTeamsPerPerson} teams at most`,
      );
    const res = await this.db.for(ctx.tenantId).game_teams.findOneAndUpdate(
      {
        _id: id,
        archivedAt: null,
        'members.userId': { $ne: ctx.userId },
        [`members.${s.maxSize - 1}`]: { $exists: false },
      },
      {
        $push: { members: { userId: ctx.userId, role: 'member', joinedAt: new Date() } },
        $pull: { invited: ctx.userId },
        $set: { updatedAt: new Date() },
      },
      { returnDocument: 'after' },
    );
    if (!res) throw new AppError('CONFLICT', 'This team just filled up or changed. Try again');
    await this.syncChat(ctx, res, false);
    this.changed(
      ctx.tenantId,
      res.members.map((m) => m.userId),
    );
    return this.view(ctx, id);
  }

  async leave(ctx: TenantContext, id: string) {
    const team = await this.load(ctx.tenantId, id);
    if (!this.role(team, ctx.userId)) return { left: true };
    return this.removeMember(ctx, team, ctx.userId);
  }

  private async removeMember(ctx: TenantContext, team: GameTeamDoc, userId: string) {
    const t = this.db.for(ctx.tenantId);
    const rest = team.members.filter((m) => m.userId !== userId);
    if (!rest.length) {
      await this.archive(ctx, team);
      return { left: true, archived: true };
    }
    let captainId = team.captainId;
    if (userId === team.captainId) {
      const next = [...rest].sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime())[0]!;
      captainId = next.userId;
    }
    const members = rest.map(
      (m) => ({ ...m, role: m.userId === captainId ? 'captain' : 'member' }) as const,
    );
    const res = await t.game_teams.findOneAndUpdate(
      { _id: team._id },
      { $set: { members, captainId, updatedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (res) await this.syncChat(ctx, res, false);
    this.changed(ctx.tenantId, [userId, ...rest.map((m) => m.userId)]);
    return { left: true, archived: false };
  }

  async removePerson(ctx: TenantContext, id: string, body: unknown) {
    const { userId } = parse(TeamPersonSchema, body);
    const team = await this.load(ctx.tenantId, id);
    this.assertCaptain(ctx, team);
    if (userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'Hand over the captaincy or leave the team instead');
    if (!this.role(team, userId)) throw notFound('They aren’t in this team');
    await this.removeMember(ctx, team, userId);
    return this.view(ctx, id);
  }

  async makeCaptain(ctx: TenantContext, id: string, body: unknown) {
    const { userId } = parse(TeamPersonSchema, body);
    const team = await this.load(ctx.tenantId, id);
    this.assertCaptain(ctx, team);
    if (!this.role(team, userId)) throw notFound('They aren’t in this team');
    const members = team.members.map(
      (m) => ({ ...m, role: m.userId === userId ? 'captain' : 'member' }) as const,
    );
    await this.db
      .for(ctx.tenantId)
      .game_teams.updateOne(
        { _id: id },
        { $set: { members, captainId: userId, updatedAt: new Date() } },
      );
    this.changed(
      ctx.tenantId,
      team.members.map((m) => m.userId),
    );
    return this.view(ctx, id);
  }

  async invite(ctx: TenantContext, id: string, body: unknown) {
    const { userIds } = parse(TeamPeopleSchema, body);
    const team = await this.load(ctx.tenantId, id);
    this.assertCaptain(ctx, team);
    const t = this.db.for(ctx.tenantId);
    const real = (
      await t.users
        .find({ _id: { $in: userIds }, status: 'active' }, { projection: { _id: 1 } })
        .toArray()
    )
      .map((u) => u._id)
      .filter((u) => !this.role(team, u) && !team.invited.includes(u));
    if (!real.length) return this.view(ctx, id);
    await t.game_teams.updateOne(
      { _id: id },
      { $addToSet: { invited: { $each: real } }, $set: { updatedAt: new Date() } },
    );
    const me = (await this.names(ctx.tenantId, [ctx.userId])).get(ctx.userId) ?? 'Someone';
    await this.notifications.notifyGame(ctx.tenantId, real, {
      pref: 'competitionAlerts',
      kind: 'game_invite',
      roomId: `team-invite:${id}`,
      actorId: ctx.userId,
      title: `${team.emoji} ${me} invited you to team ${team.name}`,
      preview: `${team.emoji} Join ${team.name} in Games → Teams${team.description ? `: ${team.description}` : ''}`,
      push: false,
    });
    this.changed(ctx.tenantId, [...real, ctx.userId]);
    return this.view(ctx, id);
  }

  async declineInvite(ctx: TenantContext, id: string) {
    await this.db
      .for(ctx.tenantId)
      .game_teams.updateOne({ _id: id }, { $pull: { invited: ctx.userId } });
    this.changed(ctx.tenantId, [ctx.userId]);
    return { ok: true };
  }

  private async archive(ctx: TenantContext, team: GameTeamDoc) {
    const t = this.db.for(ctx.tenantId);
    const now = new Date();
    await t.game_teams.updateOne(
      { _id: team._id },
      { $set: { archivedAt: now, nameKey: `${team.nameKey}#${team._id}`, updatedAt: now } },
    );
    await t.game_battles.updateMany(
      { status: 'pending', $or: [{ fromTeamId: team._id }, { toTeamId: team._id }] },
      { $set: { status: 'cancelled' } },
    );
    await this.syncChat(ctx, { ...team, archivedAt: now }, false);
    this.changed(
      ctx.tenantId,
      team.members.map((m) => m.userId),
    );
  }

  /** Captain closes the team (the owner can too, for moderation). */
  async remove(ctx: TenantContext, id: string) {
    const team = await this.load(ctx.tenantId, id);
    if (team.captainId !== ctx.userId && !this.isAdmin(ctx))
      throw forbidden('Only the team captain can close the team');
    await this.archive(ctx, team);
    if (team.captainId !== ctx.userId)
      await this.audit.record({
        tenantId: ctx.tenantId,
        actorId: ctx.userId,
        action: 'games.team_closed',
        target: { type: 'game_team', id },
        metadata: { name: team.name },
      });
    return { ok: true };
  }

  async chat(ctx: TenantContext, id: string) {
    const team = await this.load(ctx.tenantId, id);
    if (!this.role(team, ctx.userId)) throw forbidden('Join the team to use its chat');
    return { conversationId: await this.syncChat(ctx, team, true) };
  }

  // ---------------------------------------------------------------- battles

  private async scores(tenantId: string, b: GameBattleDoc, until: Date) {
    const ids = [...b.fromMembers, ...b.toMembers];
    const per = new Map<string, number>();
    const played = new Set<string>();
    if (b.startsAt && ids.length) {
      const rows = await this.db
        .for(tenantId)
        .game_scores.aggregate<{ _id: string; points: number }>([
          {
            $match: {
              userId: { $in: ids },
              at: { $gte: b.startsAt, $lt: until },
              ...(b.game ? { game: b.game } : {}),
            },
          },
          { $group: { _id: '$userId', points: { $sum: { $max: [0, '$points'] } } } },
        ])
        .toArray();
      for (const r of rows) {
        per.set(r._id, r.points);
        played.add(r._id);
      }
    }
    const sum = (m: string[]) => m.reduce((a, u) => a + (per.get(u) ?? 0), 0);
    return { from: sum(b.fromMembers), to: sum(b.toMembers), per, played };
  }

  private async battleView(ctx: TenantContext, b: GameBattleDoc): Promise<BattleView> {
    const t = this.db.for(ctx.tenantId);
    const [from, to] = await Promise.all([
      t.game_teams.findOne({ _id: b.fromTeamId }),
      t.game_teams.findOne({ _id: b.toTeamId }),
    ]);
    const live =
      b.status === 'active' || b.status === 'settling'
        ? await this.scores(
            ctx.tenantId,
            b,
            new Date(Math.min(Date.now(), b.endsAt?.getTime() ?? Date.now())),
          )
        : null;
    const per = live?.per ?? new Map<string, number>();
    if (b.result) for (const l of b.result.lines) if (!per.has(l.userId)) per.set(l.userId, 0);
    const names = await this.names(ctx.tenantId, [...b.fromMembers, ...b.toMembers]);
    const side = (
      team: GameTeamDoc | null,
      id: string,
      members: string[],
      score: number,
    ): BattleSide => ({
      teamId: id,
      name: team?.name ?? 'Closed team',
      emoji: team?.emoji ?? '🏳️',
      color: team?.color ?? '#334155',
      score,
      members: members.length || (team?.members.length ?? 0),
      top: members
        .map((u) => ({ userId: u, name: names.get(u) ?? 'Someone', points: per.get(u) ?? 0 }))
        .filter((x) => x.points > 0)
        .sort((x, y) => y.points - x.points)
        .slice(0, 3),
    });
    const config = await this.competition.config(ctx.tenantId);
    const mineLine = b.result?.lines.find((l) => l.userId === ctx.userId);
    return {
      id: b._id,
      status: b.status === 'settling' ? 'active' : b.status,
      from: side(from, b.fromTeamId, b.fromMembers, b.result?.from ?? live?.from ?? 0),
      to: side(to, b.toTeamId, b.toMembers, b.result?.to ?? live?.to ?? 0),
      game: b.game,
      stakes: b.stakes,
      hours: b.hours,
      message: b.message,
      deadlineAt: b.deadlineAt.toISOString(),
      startsAt: b.startsAt?.toISOString() ?? null,
      endsAt: b.endsAt?.toISOString() ?? null,
      preview: stakesPreview(config, 'team', b.stakes, b.game ?? ''),
      winner: b.result?.winner ?? null,
      draw: b.status === 'finished' && !b.result?.winner,
      mine: mineLine
        ? { earned: mineLine.earned, deducted: mineLine.deducted, why: mineLine.why }
        : null,
      canAnswer: b.status === 'pending' && to?.captainId === ctx.userId,
    };
  }

  async battles(ctx: TenantContext) {
    const t = this.db.for(ctx.tenantId);
    const mine = (
      await t.game_teams
        .find({ 'members.userId': ctx.userId, archivedAt: null }, { projection: { _id: 1 } })
        .toArray()
    ).map((x) => x._id);
    if (!mine.length) return { pending: [], active: [], past: [] };
    const rows = await t.game_battles
      .find(
        { $or: [{ fromTeamId: { $in: mine } }, { toTeamId: { $in: mine } }] },
        { sort: { createdAt: -1 }, limit: 60 },
      )
      .toArray();
    const views = await Promise.all(rows.map((b) => this.battleView(ctx, b)));
    return {
      pending: views.filter((v) => v.status === 'pending'),
      active: views.filter((v) => v.status === 'active'),
      past: views.filter((v) => !['pending', 'active'].includes(v.status)).slice(0, 20),
    };
  }

  async battle(ctx: TenantContext, id: string) {
    const b = await this.db.for(ctx.tenantId).game_battles.findOne({ _id: id });
    if (!b) throw notFound('That battle doesn’t exist');
    return this.battleView(ctx, b);
  }

  private async activeCount(tenantId: string, teamId: string) {
    return this.db.for(tenantId).game_battles.countDocuments({
      status: { $in: ['pending', 'active', 'settling'] },
      $or: [{ fromTeamId: teamId }, { toTeamId: teamId }],
    });
  }

  async challenge(ctx: TenantContext, body: unknown): Promise<BattleView> {
    const s = await this.assertOn(ctx);
    if (!s.battles) throw forbidden('Team battles are switched off in this workspace');
    const r = parse(CreateBattleSchema, body);
    const t = this.db.for(ctx.tenantId);
    const again = await t.game_battles.findOne({ clientId: r.clientId });
    if (again) return this.battleView(ctx, again);
    if (r.fromTeamId === r.toTeamId) throw new AppError('VALIDATION_FAILED', 'Pick another team');
    if (r.game && !HUB_GAME_BY_ID[r.game]) throw new AppError('VALIDATION_FAILED', 'Unknown game');
    const [from, to] = await Promise.all([
      this.load(ctx.tenantId, r.fromTeamId),
      this.load(ctx.tenantId, r.toTeamId),
    ]);
    this.assertCaptain(ctx, from);
    if (from.members.length < s.battleMinMembers || to.members.length < s.battleMinMembers)
      throw new AppError(
        'VALIDATION_FAILED',
        `Both teams need at least ${s.battleMinMembers} members`,
      );
    if (from.members.some((m) => this.role(to, m.userId)))
      throw new AppError(
        'VALIDATION_FAILED',
        'Someone is in both teams, so they can’t battle each other',
      );
    for (const team of [from, to])
      if ((await this.activeCount(ctx.tenantId, team._id)) >= s.maxActiveBattles)
        throw new AppError(
          'VALIDATION_FAILED',
          `${team.name} already has ${s.maxActiveBattles} battles going`,
        );
    const now = new Date();
    let b: GameBattleDoc;
    try {
      b = await t.game_battles.insertOne({
        fromTeamId: from._id,
        toTeamId: to._id,
        fromMembers: [],
        toMembers: [],
        game: r.game,
        stakes: r.stakes,
        hours: r.hours,
        message: r.message,
        status: 'pending',
        createdBy: ctx.userId,
        clientId: r.clientId,
        createdAt: now,
        deadlineAt: new Date(now.getTime() + ANSWER_MS),
        startsAt: null,
        endsAt: null,
        result: null,
        settledAt: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const dup = await t.game_battles.findOne({ clientId: r.clientId });
        if (dup) return this.battleView(ctx, dup);
      }
      throw e;
    }
    const config = await this.competition.config(ctx.tenantId);
    const p = stakesPreview(config, 'team', r.stakes, r.game ?? '');
    await this.notifications.notifyGame(ctx.tenantId, [to.captainId], {
      pref: 'competitionAlerts',
      kind: 'game_invite',
      roomId: `battle:${b._id}`,
      actorId: ctx.userId,
      title: `⚔️ ${from.emoji} ${from.name} challenged ${to.emoji} ${to.name}`,
      preview: `${r.hours} h battle${r.game ? ` in ${hubGameTitle(r.game)}` : ''} · ${STAKES_LABELS[r.stakes]}: each winner who plays earns ${p.win}${p.deducts ? `, a loss costs ${p.loss}` : ''}. Answer within 24 hours.`,
      push: true,
    });
    this.changed(
      ctx.tenantId,
      [...from.members, ...to.members].map((m) => m.userId),
    );
    return this.battleView(ctx, b);
  }

  async answer(ctx: TenantContext, id: string, action: 'accept' | 'decline' | 'cancel') {
    const t = this.db.for(ctx.tenantId);
    const b = await t.game_battles.findOne({ _id: id });
    if (!b) throw notFound('That battle doesn’t exist');
    if (b.status !== 'pending') throw new AppError('CONFLICT', 'This battle was already answered');
    const [from, to] = await Promise.all([
      this.load(ctx.tenantId, b.fromTeamId),
      this.load(ctx.tenantId, b.toTeamId),
    ]);
    if (action === 'cancel') {
      if (from.captainId !== ctx.userId)
        throw forbidden('Only the challenging captain can withdraw');
      await t.game_battles.updateOne(
        { _id: id, status: 'pending' },
        { $set: { status: 'cancelled' } },
      );
    } else {
      if (to.captainId !== ctx.userId)
        throw forbidden('Only the challenged team’s captain can answer');
      if (b.deadlineAt.getTime() < Date.now())
        throw new AppError('CONFLICT', 'This challenge has expired');
      if (action === 'decline')
        await t.game_battles.updateOne(
          { _id: id, status: 'pending' },
          { $set: { status: 'declined' } },
        );
      else {
        if (from.members.some((m) => this.role(to, m.userId)))
          throw new AppError(
            'VALIDATION_FAILED',
            'Someone is in both teams, so they can’t battle each other',
          );
        const now = new Date();
        const res = await t.game_battles.updateOne(
          { _id: id, status: 'pending' },
          {
            $set: {
              status: 'active',
              fromMembers: from.members.map((m) => m.userId),
              toMembers: to.members.map((m) => m.userId),
              startsAt: now,
              endsAt: new Date(now.getTime() + b.hours * 3_600_000),
            },
          },
        );
        if (res.modifiedCount) {
          const everyone = [...from.members, ...to.members].map((m) => m.userId);
          await this.notifications.notifyGame(ctx.tenantId, everyone, {
            pref: 'competitionAlerts',
            kind: 'game_start',
            roomId: `battle:${id}`,
            actorId: ctx.userId,
            title: `⚔️ Battle on: ${from.emoji} ${from.name} vs ${to.emoji} ${to.name}`,
            preview: `Points you earn in ${b.game ? hubGameTitle(b.game) : 'any game'} over the next ${b.hours} hours count for your team.`,
            push: false,
          });
        }
      }
    }
    this.changed(
      ctx.tenantId,
      [...from.members, ...to.members].map((m) => m.userId),
    );
    return this.battle(ctx, id);
  }

  /** Settles a finished battle once: scores, wallet lines (unique keys), team records. */
  async settle(tenantId: string, id: string, now = new Date()) {
    const t = this.db.for(tenantId);
    const b = await t.game_battles.findOneAndUpdate(
      {
        _id: id,
        $or: [
          { status: 'active', endsAt: { $lte: now } },
          { status: 'settling', settledAt: null },
        ],
      },
      { $set: { status: 'settling' } },
      { returnDocument: 'after' },
    );
    if (!b || !b.endsAt) return null;
    const sc = await this.scores(tenantId, b, b.endsAt);
    const winner = sc.from > sc.to ? b.fromTeamId : sc.to > sc.from ? b.toTeamId : null;
    const config = await this.competition.config(tenantId);
    // Only members who played in the window win or lose points: nobody is penalised for not playing.
    const players = [
      ...b.fromMembers.map((u) => ({ u, side: b.fromTeamId })),
      ...b.toMembers.map((u) => ({ u, side: b.toTeamId })),
    ].filter((x) => sc.played.has(x.u));
    const outcome =
      sc.from === 0 && sc.to === 0
        ? null
        : settleMatch({
            config,
            type: 'team',
            stakes: b.stakes,
            game: b.game ?? '',
            end: 'completed',
            players: players.map((x) => ({
              userId: x.u,
              result: !winner ? 'draw' : x.side === winner ? 'win' : 'loss',
            })),
            leftBy: null,
            balances: Object.fromEntries(players.map((x) => [x.u, 1e9])),
            pairCountToday: 0,
          });
    const [from, to] = await Promise.all([
      t.game_teams.findOne({ _id: b.fromTeamId }),
      t.game_teams.findOne({ _id: b.toTeamId }),
    ]);
    const label = `${from?.name ?? 'Team'} vs ${to?.name ?? 'Team'}`;
    const lines: NonNullable<GameBattleDoc['result']>['lines'] = [];
    for (const l of outcome?.lines ?? []) {
      const owner = await this.streaks.ownerOf(tenantId, l.userId);
      const res =
        l.earned || l.deducted
          ? await this.competition.walletLine(
              owner,
              `battle:${b._id}:${l.userId}`,
              l.earned ? 'match_win' : 'match_loss',
              { earned: l.earned, deducted: l.deducted },
              {
                title: `${l.result === 'win' ? 'Won' : l.result === 'draw' ? 'Drew' : 'Lost'} team battle: ${label}`,
                detail: `Team battle · ${STAKES_LABELS[b.stakes]} · ${l.why}`,
                matchId: b._id,
                refKind: 'battle',
              },
              config,
            )
          : null;
      lines.push({
        ...l,
        ...(res && res.balance !== null ? { earned: res.earned, deducted: res.deducted } : {}),
        owner,
      });
    }
    // Team records, once (guarded by the battle row).
    const first = await t.game_battles.updateOne(
      { _id: b._id, result: null },
      { $set: { result: { from: sc.from, to: sc.to, winner, lines } } },
    );
    if (first.modifiedCount && (sc.from || sc.to)) {
      for (const [team, won] of [
        [from, winner === b.fromTeamId],
        [to, winner === b.toTeamId],
      ] as const) {
        if (!team) continue;
        const bt = { ...team.battles };
        if (!winner) {
          bt.draws++;
          bt.run = 0;
        } else if (won) {
          bt.wins++;
          bt.run++;
          bt.bestRun = Math.max(bt.bestRun, bt.run);
        } else {
          bt.losses++;
          bt.run = 0;
        }
        await t.game_teams.updateOne({ _id: team._id }, { $set: { battles: bt } });
      }
    }
    await t.game_battles.updateOne(
      { _id: b._id },
      { $set: { status: 'finished', settledAt: new Date() } },
    );
    const everyone = [...b.fromMembers, ...b.toMembers];
    const winTeam = winner === b.fromTeamId ? from : winner === b.toTeamId ? to : null;
    for (const u of everyone) {
      const l = lines.find((x) => x.userId === u);
      const mine = l
        ? l.earned
          ? ` You earned ${l.earned} points.`
          : l.deducted
            ? ` ${l.deducted} points were deducted.`
            : ''
        : ' You didn’t play in this one, so your points didn’t change.';
      await this.notifications.notifyGame(tenantId, [u], {
        pref: 'competitionAlerts',
        kind: 'game_result',
        roomId: `battle:${b._id}`,
        actorId: 'sampconnect',
        actorName: 'Games',
        title: winTeam
          ? `🏆 ${winTeam.emoji} ${winTeam.name} won the battle`
          : '🤝 The battle ended in a draw',
        preview: `${label}: ${sc.from}–${sc.to}.${mine}`,
        push: false,
        done: 'Finished',
      });
    }
    this.realtime.toUsers(tenantId, everyone, 'games:changed', { scope: 'teams' });
    return { from: sc.from, to: sc.to, winner };
  }

  /** Expire unanswered challenges and settle finished battles (Games hub sweep, every 10 s). */
  async sweep(now = new Date()) {
    await this.db.gameBattlesDue
      .updateMany({ status: 'pending', deadlineAt: { $lte: now } }, { $set: { status: 'expired' } })
      .catch(() => null);
    const due = await this.db.gameBattlesDue
      .find(
        {
          $or: [
            { status: 'active', endsAt: { $lte: now } },
            {
              status: 'settling',
              settledAt: null,
              endsAt: { $lte: new Date(now.getTime() - 60_000) },
            },
          ],
        },
        { projection: { _id: 1, tenantId: 1 }, limit: 50 },
      )
      .toArray()
      .catch(() => []);
    for (const b of due)
      await this.settle(b.tenantId, b._id, now).catch((e) =>
        this.log.warn(`battle ${b._id}: ${String(e)}`),
      );
    return due.length;
  }
}
