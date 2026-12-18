import { Injectable } from '@nestjs/common';
import {
  GAME_CONFIG_AREAS,
  tenantCan,
  type GamesInsights,
  type GamesOverview,
} from '@sampledge/contracts';
import { forbidden } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { CompetitionService } from './competition.service.js';
import { FameService } from './fame.service.js';
import { GamesHubService } from './games-hub.service.js';
import { MissionsService } from './missions.service.js';
import { TeamsService } from './teams.service.js';
import { TournamentsService } from './tournaments.service.js';
import { startOfWeek } from './periods.js';

const DAY_MS = 86_400_000;

/**
 * The owner's games control centre and analytics (docs/game-control.md). Read-only: each
 * module keeps its own versioned, audited settings; this brings them together.
 */
@Injectable()
export class GamesControlService {
  constructor(
    private readonly db: TenantDb,
    private readonly games: GamesHubService,
    private readonly competition: CompetitionService,
    private readonly missions: MissionsService,
    private readonly teams: TeamsService,
    private readonly tournaments: TournamentsService,
    private readonly fame: FameService,
  ) {}

  private assertOwner(ctx: TenantContext) {
    if (!tenantCan(ctx, 'tenant.manage'))
      throw forbidden('Only the workspace owner can see the games control centre');
  }

  async overview(ctx: TenantContext): Promise<GamesOverview> {
    this.assertOwner(ctx);
    const id = ctx.tenantId;
    const [g, c, m, t, tn, f, history] = await Promise.all([
      this.games.settings(id),
      this.competition.config(id),
      this.missions.settings(id),
      this.teams.settings(id),
      this.tournaments.settings(id),
      this.fame.settings(id),
      this.db
        .for(id)
        .game_config_versions.find({}, { sort: { at: -1 }, limit: 25 })
        .toArray(),
    ]);
    const on = g.enabled;
    const modules = [
      {
        id: 'games',
        label: 'Games',
        on,
        detail: on ? `${g.disabledGames.length} games switched off` : 'Everything is off',
        anchor: 'games-settings',
      },
      {
        id: 'leaderboards',
        label: 'Leaderboards',
        on: on && g.leaderboards,
        detail: 'Company boards and ranks',
        anchor: 'games-settings',
      },
      {
        id: 'competition',
        label: 'Win/loss points',
        on: on && c.enabled,
        detail: c.deductions ? 'Loss deductions on' : 'Loss deductions off',
        anchor: 'competition-admin',
      },
      {
        id: 'missions',
        label: 'Missions',
        on: on && m.enabled,
        detail: `Budget ${m.monthlyBudget} points a month`,
        anchor: 'missions-admin',
      },
      {
        id: 'gotd',
        label: 'Game of the Day',
        on: on && m.gameOfTheDay,
        detail: 'Featured game each day',
        anchor: 'missions-admin',
      },
      {
        id: 'teams',
        label: 'Teams',
        on: on && t.enabled,
        detail: `Up to ${t.maxSize} per team`,
        anchor: 'teams-admin',
      },
      {
        id: 'battles',
        label: 'Team battles',
        on: on && t.enabled && t.battles,
        detail: `${t.battleMinMembers}+ members a side`,
        anchor: 'teams-admin',
      },
      {
        id: 'tournaments',
        label: 'Tournaments',
        on: on && tn.enabled,
        detail:
          tn.whoCanCreate === 'everyone' ? 'Anyone can set one up' : 'Owner and admins set them up',
        anchor: 'tournaments-admin',
      },
      {
        id: 'seasons',
        label: 'Seasons',
        on: on && tn.seasons.enabled,
        detail: tn.seasons.length === 'quarter' ? 'Quarterly' : 'Monthly',
        anchor: 'tournaments-admin',
      },
      {
        id: 'trophies',
        label: 'Trophy room',
        on: on && f.trophyRoom,
        detail: 'Podiums, battles and badges',
        anchor: 'fame-admin',
      },
      {
        id: 'mystery',
        label: 'Mystery box',
        on: on && f.mystery.enabled,
        detail: `${f.mystery.days} days to unlock · ${f.mystery.percent}% prizes`,
        anchor: 'fame-admin',
      },
      {
        id: 'feed',
        label: 'Moments and cheers',
        on: on && f.feed,
        detail: f.cheers ? 'Cheers on' : 'Cheers off',
        anchor: 'fame-admin',
      },
      {
        id: 'hof',
        label: 'Hall of Fame',
        on: on && f.hallOfFame,
        detail: 'All-time greats',
        anchor: 'fame-admin',
      },
    ];
    const names = await this.competition.names(
      id,
      history.map((h) => h.by),
    );
    return {
      modules,
      history: history.map((h) => ({
        area: h.area,
        label: GAME_CONFIG_AREAS[h.area] ?? h.area,
        version: h.version,
        by: names.get(h.by) ?? 'Someone',
        at: h.at.toISOString(),
      })),
    };
  }

  async insights(ctx: TenantContext, now = new Date()): Promise<GamesInsights> {
    this.assertOwner(ctx);
    const t = this.db.for(ctx.tenantId);
    const d30 = new Date(now.getTime() - 30 * DAY_MS);
    const d7 = new Date(now.getTime() - 7 * DAY_MS);
    const w8 = new Date(startOfWeek(now).getTime() - 7 * 7 * DAY_MS);
    const [
      members,
      p7,
      p30,
      weeks,
      topGames,
      play,
      matches,
      battles,
      tournaments,
      teams,
      cheers,
      seasons,
      heavy,
    ] = await Promise.all([
      t.users.countDocuments({ status: 'active' }),
      t.game_scores.distinct('userId', { at: { $gte: d7 } }),
      t.game_scores.distinct('userId', { at: { $gte: d30 } }),
      t.game_scores
        .aggregate<{ _id: string; games: number; players: string[] }>([
          { $match: { at: { $gte: w8 } } },
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m-%d',
                  date: { $dateTrunc: { date: '$at', unit: 'week', startOfWeek: 'monday' } },
                },
              },
              games: { $sum: 1 },
              players: { $addToSet: '$userId' },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
      t.game_scores
        .aggregate<{ _id: string; plays: number; players: string[] }>([
          { $match: { at: { $gte: d30 } } },
          { $group: { _id: '$game', plays: { $sum: 1 }, players: { $addToSet: '$userId' } } },
          { $sort: { plays: -1 } },
          { $limit: 5 },
        ])
        .toArray(),
      t.game_scores
        .aggregate<{ _id: null; points: number; games: number }>([
          { $match: { at: { $gte: d30 } } },
          { $group: { _id: null, points: { $sum: '$points' }, games: { $sum: 1 } } },
        ])
        .toArray(),
      t.game_matches
        .aggregate<{ _id: null; n: number; disputes: number; won: number; lost: number }>([
          { $match: { at: { $gte: d30 } } },
          {
            $group: {
              _id: null,
              n: { $sum: 1 },
              disputes: { $sum: { $cond: [{ $ne: ['$dispute', null] }, 1, 0] } },
              won: { $sum: { $sum: '$lines.earned' } },
              lost: { $sum: { $sum: '$lines.deducted' } },
            },
          },
        ])
        .toArray(),
      t.game_battles
        .aggregate<{ _id: null; n: number; won: number; lost: number }>([
          { $match: { status: 'finished', settledAt: { $gte: d30 } } },
          {
            $group: {
              _id: null,
              n: { $sum: 1 },
              won: { $sum: { $sum: '$result.lines.earned' } },
              lost: { $sum: { $sum: '$result.lines.deducted' } },
            },
          },
        ])
        .toArray(),
      t.game_tournaments
        .aggregate<{ _id: null; n: number; prizes: number }>([
          { $match: { status: 'finished', finishedAt: { $gte: d30 } } },
          { $group: { _id: null, n: { $sum: 1 }, prizes: { $sum: { $sum: '$podium.prize' } } } },
        ])
        .toArray(),
      t.game_teams.countDocuments({ archivedAt: null }),
      t.game_cheers.countDocuments({ at: { $gte: d30 } }),
      t.game_seasons
        .aggregate<{ _id: null; prizes: number }>([
          { $match: { status: 'settled', settledAt: { $gte: d30 } } },
          { $group: { _id: null, prizes: { $sum: { $sum: '$results.prize' } } } },
        ])
        .toArray(),
      t.game_scores
        .aggregate<{ _id: string }>([
          { $match: { at: { $gte: d7 } } },
          { $group: { _id: '$userId', n: { $sum: 1 } } },
          { $match: { n: { $gt: 40 } } },
        ])
        .toArray(),
    ]);
    const m = matches[0];
    const b = battles[0];
    const won = (m?.won ?? 0) + (b?.won ?? 0);
    const lost = (m?.lost ?? 0) + (b?.lost ?? 0);
    return {
      from: d30.toISOString(),
      to: now.toISOString(),
      members,
      players7: p7.length,
      players30: p30.length,
      participation: members ? Math.round((p30.length / members) * 100) : 0,
      games30: play[0]?.games ?? 0,
      weeks: weeks.map((w) => ({ week: w._id, games: w.games, players: w.players.length })),
      topGames: topGames.map((g) => ({ game: g._id, plays: g.plays, players: g.players.length })),
      points: {
        play: play[0]?.points ?? 0,
        won,
        lost,
        prizes: (tournaments[0]?.prizes ?? 0) + (seasons[0]?.prizes ?? 0),
      },
      competition: {
        matches: m?.n ?? 0,
        disputes: m?.disputes ?? 0,
        battles: b?.n ?? 0,
        tournaments: tournaments[0]?.n ?? 0,
        teams,
        cheers,
      },
      wellbeing: {
        heavyPlayers: heavy.length,
        deductionShare: won ? Math.round((lost / won) * 100) : 0,
      },
    };
  }
}
