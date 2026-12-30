import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import {
  CreateTournamentSchema,
  DEFAULT_TOURNAMENT_SETTINGS,
  GamesSettingsSchema,
  HUB_GAME_BY_ID,
  STAKES_LABELS,
  TournamentSettingsSchema,
  decideMatch,
  firstRound,
  hubGameTitle,
  roundCount,
  roundLabel,
  sectionOfGame,
  seasonKeyOf,
  seasonLabel,
  seasonWindow,
  previousSeason,
  settleMatch,
  stakesPreview,
  tenantCan,
  uuidv7,
  WEEKLY_MIN_PLAYED,
  WEEKLY_PRIZES,
  type SeasonRow,
  type SeasonView,
  type WeeklyCup,
  type CreateTournamentRequest,
  type TournamentMatchView,
  type TournamentSettings,
  type TournamentStandingRow,
  type TournamentView,
  lockTournaments,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { GameTournamentDoc, GameTournamentMatchDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { CompetitionService } from './competition.service.js';

const HOUR_MS = 3_600_000;
const SEASON_TTL_S = 30;
/** Places on the page of a big cup; your own is always there. */
const SHOWN = 100;
const SYSTEM = { actorId: 'sampconnect', actorName: 'Games' };

/** What a notification about a cup opens; Brain Arena has its own page of cups. */
const cupRef = (x: Pick<GameTournamentDoc, '_id' | 'game'>) =>
  `tournament:${x._id}${sectionOfGame(x.game) === 'brain' ? ':brain' : ''}`;

/** What is different where people don't know each other (open-cups.service.ts). */
export interface OpenRules {
  /** Who of these may (still) play with strangers; everybody inside a company. */
  allowed(tenantId: string, userIds: string[], game: string | null): Promise<Set<string>>;
  /** The names everybody may read; null inside a company. */
  names(tenantId: string, userIds: string[]): Promise<Map<string, string> | null>;
  /** Something about the cups is different now. */
  changed(tenantId: string): void;
}

/**
 * Tournaments (knockout bracket or best score) and seasons (docs/game-tournaments.md).
 * Everything is decided from verified `game_scores`; prizes and match points go into the one
 * rewards wallet once (unique ledger keys), and the sweep moves brackets on.
 */
@Injectable()
export class TournamentsService {
  private readonly log = new Logger('GameTournaments');
  /** Set by OpenCupsService. */
  open: OpenRules | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly competition: CompetitionService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  // ---------------------------------------------------------------- settings

  private isAdmin(ctx: TenantContext) {
    return tenantCan(ctx, 'tenant.manage');
  }

  async settings(tenantId: string): Promise<TournamentSettings> {
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { gameTournaments: 1, games: 1 } });
    const cur = lockTournaments(
      (s?.gameTournaments && TournamentSettingsSchema.safeParse(s.gameTournaments).data) ||
        DEFAULT_TOURNAMENT_SETTINGS,
    );
    const games = s?.games ? GamesSettingsSchema.safeParse(s.games).data : null;
    return games && !games.enabled
      ? { ...cur, enabled: false, seasons: { ...cur.seasons, enabled: false } }
      : cur;
  }

  async adminView(ctx: TenantContext) {
    if (!this.isAdmin(ctx)) throw forbidden('Only the workspace owner can change tournament rules');
    const t = this.db.for(ctx.tenantId);
    const [cur, history] = await Promise.all([
      t.tenant_settings.findOne(
        {},
        { projection: { gameTournaments: 1, gameTournamentsVersion: 1 } },
      ),
      t.game_config_versions
        .find({ area: 'tournaments' }, { sort: { version: -1 }, limit: 20 })
        .toArray(),
    ]);
    const names = await this.competition.names(
      ctx.tenantId,
      history.map((h) => h.by),
    );
    return {
      settings: cur?.gameTournaments
        ? (TournamentSettingsSchema.safeParse(cur.gameTournaments).data ??
          DEFAULT_TOURNAMENT_SETTINGS)
        : DEFAULT_TOURNAMENT_SETTINGS,
      version: cur?.gameTournamentsVersion ?? 0,
      history: history.map((h) => ({
        version: h.version,
        by: names.get(h.by) ?? 'Someone',
        at: h.at.toISOString(),
      })),
    };
  }

  async setSettings(ctx: TenantContext, body: unknown) {
    if (!this.isAdmin(ctx)) throw forbidden('Only the workspace owner can change tournament rules');
    const next = lockTournaments(parse(TournamentSettingsSchema, body));
    const t = this.db.for(ctx.tenantId);
    const cur = await t.tenant_settings.findOne(
      {},
      { projection: { gameTournaments: 1, gameTournamentsVersion: 1 } },
    );
    const before = (cur?.gameTournaments ?? DEFAULT_TOURNAMENT_SETTINGS) as Record<string, unknown>;
    const version = (cur?.gameTournamentsVersion ?? 0) + 1;
    const now = new Date();
    try {
      await t.game_config_versions.insertOne({
        area: 'tournaments',
        version,
        config: next,
        by: ctx.userId,
        at: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError(
          'CONFLICT',
          'Someone else saved tournament rules just now. Reload and try again',
        );
      throw e;
    }
    await t.tenant_settings.updateOne(
      {},
      { $set: { gameTournaments: next, gameTournamentsVersion: version, updatedAt: now } },
      { upsert: true },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.tournament_rules_changed',
      target: { type: 'game_config', id: `tournaments:${version}` },
      metadata: {
        version,
        fields: Object.keys(next).filter(
          (k) => JSON.stringify(before[k]) !== JSON.stringify((next as Record<string, unknown>)[k]),
        ),
      },
    });
    void this.redis.del(`gsn:${ctx.tenantId}`).catch(() => undefined);
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'tournaments' });
    return this.adminView(ctx);
  }

  // ---------------------------------------------------------------- helpers

  private async names(tenantId: string, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const [users, prefs] = await Promise.all([
      this.competition.names(tenantId, ids),
      this.db
        .for(tenantId)
        .game_prefs.find(
          { userId: { $in: [...new Set(ids)] }, gamerName: { $exists: true } },
          { projection: { userId: 1, gamerName: 1 } },
        )
        .toArray(),
    ]);
    for (const p of prefs) if (p.gamerName) users.set(p.userId, p.gamerName);
    return users;
  }

  /** For texts that several people read: never a real name among strangers. */
  private async shownNames(tenantId: string, ids: string[]) {
    return (await this.open?.names(tenantId, ids)) ?? (await this.names(tenantId, ids));
  }

  private async load(tenantId: string, id: string) {
    const x = await this.db.for(tenantId).game_tournaments.findOne({ _id: id });
    if (!x) throw notFound('That tournament doesn’t exist');
    return x;
  }

  private canManage(ctx: TenantContext, x: GameTournamentDoc) {
    return x.createdBy === ctx.userId || this.isAdmin(ctx);
  }

  private tell(tenantId: string) {
    this.realtime.toTenant(tenantId, 'games:changed', { scope: 'tournaments' });
    this.open?.changed(tenantId);
  }

  private changed(tenantId: string, x?: GameTournamentDoc) {
    void this.redis.del(`gsn:${tenantId}`).catch(() => undefined);
    if (x) this.tell(tenantId);
  }

  /** Best verified points (and when) per player in one game and window. */
  private async bests(
    tenantId: string,
    game: string,
    userIds: string[],
    from: Date,
    to: Date,
  ): Promise<Map<string, { best: number; at: number; played: number }>> {
    const out = new Map<string, { best: number; at: number; played: number }>();
    if (!userIds.length) return out;
    const rows = await this.db
      .for(tenantId)
      .game_scores.aggregate<{ _id: string; best: number; played: number; at: Date[] }>([
        { $match: { userId: { $in: userIds }, game, at: { $gte: from, $lt: to } } },
        { $sort: { points: -1, at: 1 } },
        {
          $group: {
            _id: '$userId',
            best: { $first: '$points' },
            at: { $push: '$at' },
            played: { $sum: 1 },
          },
        },
        { $project: { best: 1, played: 1, at: { $slice: ['$at', 1] } } },
      ])
      .toArray();
    for (const r of rows)
      out.set(r._id, { best: r.best, at: r.at[0]?.getTime() ?? 0, played: r.played });
    return out;
  }

  // ---------------------------------------------------------------- tournaments

  async list(ctx: TenantContext) {
    const s = await this.settings(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const [open, running, finished] = await Promise.all([
      t.game_tournaments
        .find({ status: 'registering' }, { sort: { startsAt: 1 }, limit: 50 })
        .toArray(),
      t.game_tournaments.find({ status: 'running' }, { sort: { endsAt: 1 }, limit: 50 }).toArray(),
      t.game_tournaments
        .find(
          { status: { $in: ['finished', 'cancelled'] } },
          { sort: { finishedAt: -1 }, limit: 10 },
        )
        .toArray(),
    ]);
    const all = [...open, ...running, ...finished];
    const [names, makers, config] = await Promise.all([
      this.names(
        ctx.tenantId,
        all.flatMap((x) => x.podium.map((p) => p.userId)),
      ),
      this.shownNames(
        ctx.tenantId,
        all.map((x) => x.createdBy),
      ),
      this.competition.config(ctx.tenantId),
    ]);
    const view = (x: GameTournamentDoc) => this.summary(ctx, x, names, makers, config);
    return {
      settings: s,
      canCreate: s.enabled && (s.whoCanCreate === 'everyone' || this.isAdmin(ctx)),
      open: open.map(view),
      running: running.map(view),
      finished: finished.map(view),
    };
  }

  private summary(
    ctx: TenantContext,
    x: GameTournamentDoc,
    names: Map<string, string>,
    makers: Map<string, string>,
    config: Awaited<ReturnType<CompetitionService['config']>>,
  ): TournamentView {
    const joined = x.players.some((p) => p.userId === ctx.userId);
    const p =
      x.format === 'knockout' && !x.noPoints
        ? stakesPreview(config, 'tournament', x.stakes, x.game)
        : null;
    return {
      id: x._id,
      name: x.name,
      description: x.description,
      game: x.game,
      format: x.format,
      stakes: x.stakes,
      prizes: x.prizes,
      maxPlayers: x.maxPlayers,
      hours: x.hours,
      status: x.status,
      startsAt: x.startsAt.toISOString(),
      endsAt: x.endsAt.toISOString(),
      createdBy: x.createdBy,
      createdByName: x.series ? 'SampConnect' : (makers.get(x.createdBy) ?? 'Someone'),
      playerCount: x.players.length,
      joined,
      section: sectionOfGame(x.game),
      official: !!x.series,
      minPlayed: x.series ? WEEKLY_MIN_PLAYED : null,
      canJoin:
        !joined &&
        x.players.length < x.maxPlayers &&
        (x.status === 'registering' || this.takesLate(x)),
      canManage: this.canManage(ctx, x),
      preview: p ? { win: p.win, loss: p.loss, deducts: p.deducts } : null,
      podium: x.podium.map((p) => ({ ...p, name: names.get(p.userId) ?? 'Player' })),
    };
  }

  async view(ctx: TenantContext, id: string): Promise<TournamentView> {
    const x = await this.load(ctx.tenantId, id);
    const [names, makers, config] = await Promise.all([
      this.names(
        ctx.tenantId,
        x.players.map((p) => p.userId),
      ),
      this.shownNames(ctx.tenantId, [x.createdBy]),
      this.competition.config(ctx.tenantId),
    ]);
    const v = this.summary(ctx, x, names, makers, config);
    const live = x.status === 'running';
    const cur = x.rounds[x.rounds.length - 1];
    // Live bests for the round (knockout) or the window (best score).
    const liveBests =
      live && x.format === 'knockout' && cur
        ? await this.bests(
            ctx.tenantId,
            x.game,
            cur.matches.flatMap((m) => [m.a, m.b]).filter((u): u is string => !!u),
            cur.startsAt,
            new Date(Math.min(Date.now() + 1, cur.endsAt.getTime())),
          )
        : null;
    const side = (u: string | null, stored: number | null) =>
      u
        ? {
            userId: u,
            name: names.get(u) ?? 'Player',
            best: stored ?? liveBests?.get(u)?.best ?? null,
          }
        : null;
    const rounds = x.rounds.map((r) => ({
      n: r.n,
      label: roundLabel(r.n, roundCount(Math.max(2, x.players.length))),
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      matches: r.matches.map((m): TournamentMatchView => ({
        id: m.id,
        round: r.n,
        a: side(m.a, m.bestA),
        b: side(m.b, m.bestB),
        winner: m.winner,
        why: m.why,
        status: m.winner ? 'done' : live ? 'live' : 'waiting',
      })),
    }));
    let standings: TournamentStandingRow[] | undefined;
    if (x.format === 'score' && x.status !== 'registering') {
      const b = await this.bests(
        ctx.tenantId,
        x.game,
        x.players.map((p) => p.userId),
        x.startsAt,
        new Date(Math.min(Date.now() + 1, x.endsAt.getTime())),
      );
      standings = [...b.entries()]
        .sort((a, z) => z[1].best - a[1].best || a[1].at - z[1].at)
        .map(([userId, r], i) => ({
          rank: i + 1,
          userId,
          name: names.get(userId) ?? 'Player',
          best: r.best,
          played: r.played,
          me: userId === ctx.userId,
        }))
        .filter((r) => r.rank <= SHOWN || r.me);
    }
    const me = x.players.find((p) => p.userId === ctx.userId);
    const myMatch =
      me && cur && x.status === 'running'
        ? (rounds[rounds.length - 1]!.matches.find(
            (m) => m.a?.userId === ctx.userId || m.b?.userId === ctx.userId,
          ) ?? null)
        : null;
    return {
      ...v,
      players: x.players
        .slice()
        .sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999) || +a.joinedAt - +b.joinedAt)
        .slice(0, 2 * SHOWN)
        .map((p) => ({
          userId: p.userId,
          name: names.get(p.userId) ?? 'Player',
          seed: p.seed,
          out: p.out,
          place: p.place,
        })),
      rounds,
      standings,
      mine: me ? { place: me.place, out: me.out, match: myMatch } : null,
    };
  }

  /** `own`: a member of the Network makes one for everybody; the caller has checked the rest. */
  async create(
    ctx: TenantContext,
    body: unknown,
    own?: (req: CreateTournamentRequest) => Promise<void>,
  ): Promise<TournamentView> {
    const s = await this.settings(ctx.tenantId);
    if (!s.enabled) throw forbidden('Tournaments are switched off in this workspace');
    if (!own && s.whoCanCreate === 'admins' && !this.isAdmin(ctx))
      throw forbidden('Only the workspace owner can set up tournaments here');
    const req = parse(CreateTournamentSchema, body);
    if (own) {
      await own(req);
      Object.assign(req, { prizes: [0, 0, 0], stakes: 'easy', description: '' });
    } else if (!HUB_GAME_BY_ID[req.game])
      throw new AppError('VALIDATION_FAILED', 'Pick a game from Games');
    if (req.prizes.some((p) => p > s.maxPrize))
      throw new AppError('VALIDATION_FAILED', `Prizes can be at most ${s.maxPrize} points each`);
    if (req.maxPlayers > s.maxPlayers)
      throw new AppError('VALIDATION_FAILED', `At most ${s.maxPlayers} players per tournament`);
    const startsAt = new Date(req.startsAt);
    const now = Date.now();
    if (startsAt.getTime() < now - 60_000 || startsAt.getTime() > now + 60 * 24 * HOUR_MS)
      throw new AppError('VALIDATION_FAILED', 'Pick a start within the next 60 days');
    const t = this.db.for(ctx.tenantId);
    const span = req.format === 'knockout' ? roundCount(req.maxPlayers) * req.hours : req.hours;
    const id = uuidv7();
    try {
      await t.game_tournaments.insertOne({
        _id: id,
        clientId: req.clientId,
        name: req.name,
        description: req.description,
        game: req.game,
        format: req.format,
        stakes: req.stakes,
        prizes: req.prizes,
        maxPlayers: req.maxPlayers,
        hours: req.hours,
        status: 'registering',
        startsAt,
        endsAt: new Date(startsAt.getTime() + span * HOUR_MS),
        createdBy: ctx.userId,
        createdAt: new Date(),
        players: [],
        rounds: [],
        podium: [],
        rev: 0,
        finishedAt: null,
        reason: null,
        ...(own ? { noPoints: true } : {}),
      } as never);
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      const dup = await t.game_tournaments.findOne({
        clientId: req.clientId,
        createdBy: ctx.userId,
      });
      if (!dup) throw e;
      return this.view(ctx, dup._id);
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.tournament_created',
      target: { type: 'game_tournament', id },
      metadata: { name: req.name, game: req.game, format: req.format, prizes: req.prizes },
    });
    this.tell(ctx.tenantId);
    return this.view(ctx, id);
  }

  /** One of the weekly cups for everybody; false when it is there already. */
  async createWeekly(tenantId: string, c: WeeklyCup, now = new Date()): Promise<boolean> {
    const endsAt = new Date(
      c.startsAt.getTime() +
        (c.format === 'knockout' ? roundCount(c.maxPlayers) * c.hours : c.hours) * HOUR_MS,
    );
    const running = c.startsAt <= now;
    // Too late for this one: next week again.
    if (endsAt <= now || (running && c.format === 'knockout')) return false;
    const r = await this.db.for(tenantId).game_tournaments.updateOne(
      { series: c.series },
      {
        $setOnInsert: {
          _id: uuidv7(),
          clientId: uuidv7(),
          name: c.name,
          description: '',
          game: c.game,
          format: c.format,
          stakes: 'easy',
          prizes: [...WEEKLY_PRIZES],
          maxPlayers: c.maxPlayers,
          hours: c.hours,
          status: running ? 'running' : 'registering',
          startsAt: c.startsAt,
          endsAt,
          createdBy: SYSTEM.actorId,
          createdAt: now,
          players: [],
          rounds: [],
          podium: [],
          rev: 0,
          finishedAt: null,
          reason: null,
        },
      } as never,
      { upsert: true },
    );
    if (r.upsertedCount) this.tell(tenantId);
    return !!r.upsertedCount;
  }

  /** A weekly cup for the best result takes people as long as it runs. */
  private takesLate(x: GameTournamentDoc) {
    return !!x.series && x.format === 'score' && x.status === 'running' && x.endsAt > new Date();
  }

  async join(ctx: TenantContext, id: string) {
    const s = await this.settings(ctx.tenantId);
    if (!s.enabled) throw forbidden('Tournaments are switched off in this workspace');
    const r = await this.db.for(ctx.tenantId).game_tournaments.updateOne(
      {
        _id: id,
        $or: [
          { status: 'registering' },
          {
            status: 'running',
            format: 'score',
            series: { $exists: true },
            endsAt: { $gt: new Date() },
          },
        ],
        'players.userId': { $ne: ctx.userId },
        $expr: { $lt: [{ $size: '$players' }, '$maxPlayers'] },
      },
      {
        $push: {
          players: {
            userId: ctx.userId,
            joinedAt: new Date(),
            seed: null,
            out: false,
            place: null,
          },
        },
      },
    );
    if (!r.modifiedCount) {
      const x = await this.load(ctx.tenantId, id);
      if (x.players.some((p) => p.userId === ctx.userId)) return this.view(ctx, id);
      if (x.status !== 'registering' && !this.takesLate(x))
        throw new AppError('CONFLICT', 'Sign-up for this tournament has closed');
      throw new AppError('CONFLICT', 'This tournament is full');
    }
    this.tell(ctx.tenantId);
    return this.view(ctx, id);
  }

  async leave(ctx: TenantContext, id: string) {
    const r = await this.db
      .for(ctx.tenantId)
      .game_tournaments.updateOne(
        { _id: id, status: 'registering' },
        { $pull: { players: { userId: ctx.userId } } },
      );
    if (!r.matchedCount) throw new AppError('CONFLICT', 'You can only leave before it starts');
    this.tell(ctx.tenantId);
    return this.view(ctx, id);
  }

  async cancel(ctx: TenantContext, id: string) {
    const x = await this.load(ctx.tenantId, id);
    if (!this.canManage(ctx, x)) throw forbidden('Only the organiser or the owner can cancel it');
    const r = await this.db.for(ctx.tenantId).game_tournaments.updateOne(
      { _id: id, status: { $in: ['registering', 'running'] } },
      {
        $set: { status: 'cancelled', finishedAt: new Date(), reason: 'Cancelled by the organiser' },
        $inc: { rev: 1 },
      },
    );
    if (!r.modifiedCount) throw new AppError('CONFLICT', 'It has already finished');
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.tournament_cancelled',
      target: { type: 'game_tournament', id },
      metadata: { name: x.name, status: x.status },
    });
    await this.notifications.notifyGame(
      ctx.tenantId,
      x.players.map((p) => p.userId),
      {
        pref: 'competitionAlerts',
        kind: 'game_result',
        roomId: cupRef(x),
        actorId: ctx.userId,
        title: `🏟️ ${x.name} was cancelled`,
        preview: 'Points already won in played matches stay yours.',
        push: false,
        done: 'Cancelled',
      },
    );
    this.changed(ctx.tenantId, x);
    return this.view(ctx, id);
  }

  /** Organiser or owner: close sign-up now. */
  async startNow(ctx: TenantContext, id: string) {
    const x = await this.load(ctx.tenantId, id);
    if (!this.canManage(ctx, x)) throw forbidden('Only the organiser or the owner can start it');
    if (x.status !== 'registering') throw new AppError('CONFLICT', 'It has already started');
    await this.start(ctx.tenantId, x, new Date());
    return this.view(ctx, id);
  }

  private async stillIn(tenantId: string, x: GameTournamentDoc) {
    const ok = await this.open?.allowed(
      tenantId,
      x.players.map((p) => p.userId),
      x.game,
    );
    return ok ? x.players.filter((p) => ok.has(p.userId)) : x.players;
  }

  private async start(tenantId: string, x: GameTournamentDoc, now: Date) {
    const t = this.db.for(tenantId);
    // Somebody may have been closed, or taken out of Games, since they signed up.
    x = { ...x, players: await this.stillIn(tenantId, x) };
    if (x.players.length < 2) {
      await t.game_tournaments.updateOne(
        { _id: x._id, rev: x.rev, status: 'registering' },
        {
          $set: { status: 'cancelled', finishedAt: now, reason: 'Not enough players signed up' },
          $inc: { rev: 1 },
        },
      );
      await this.notifications.notifyGame(
        tenantId,
        [...(x.series ? [] : [x.createdBy]), ...x.players.map((p) => p.userId)],
        {
          pref: 'competitionAlerts',
          kind: 'game_result',
          roomId: cupRef(x),
          ...SYSTEM,
          title: `🏟️ ${x.name} didn’t start`,
          preview: 'Not enough players signed up.',
          push: false,
          done: 'Cancelled',
        },
      );
      this.changed(tenantId, x);
      return;
    }
    // Seed by this season's points (then who signed up first): fair, and nothing to farm.
    const s = await this.settings(tenantId);
    const key = seasonKeyOf(now, s.seasons.length);
    const { start } = seasonWindow(key);
    const pts = await t.game_scores
      .aggregate<{ _id: string; points: number }>([
        { $match: { userId: { $in: x.players.map((p) => p.userId) }, at: { $gte: start } } },
        { $group: { _id: '$userId', points: { $sum: '$points' } } },
      ])
      .toArray();
    const pm = new Map(pts.map((r) => [r._id, r.points]));
    const seeded = x.players
      .slice()
      .sort(
        (a, b) => (pm.get(b.userId) ?? 0) - (pm.get(a.userId) ?? 0) || +a.joinedAt - +b.joinedAt,
      );
    const players = seeded.map((p, i) => ({ ...p, seed: i + 1 }));
    const bySeed = (n: number | null) => (n ? players[n - 1]!.userId : null);
    const set: Partial<GameTournamentDoc> = { status: 'running', startsAt: now, players };
    if (x.format === 'knockout') {
      const matches: GameTournamentMatchDoc[] = firstRound(players.length).map(([a, b]) => ({
        id: uuidv7(),
        a: bySeed(a),
        b: bySeed(b),
        bestA: null,
        bestB: null,
        winner: b ? null : bySeed(a),
        loser: null,
        why: b ? null : 'bye',
      }));
      set.rounds = [
        { n: 1, startsAt: now, endsAt: new Date(now.getTime() + x.hours * HOUR_MS), matches },
      ];
      set.endsAt = new Date(now.getTime() + roundCount(players.length) * x.hours * HOUR_MS);
    } else set.endsAt = new Date(now.getTime() + x.hours * HOUR_MS);
    const r = await t.game_tournaments.updateOne(
      { _id: x._id, rev: x.rev, status: 'registering' },
      { $set: set, $inc: { rev: 1 } },
    );
    if (!r.modifiedCount) return;
    await this.notifications.notifyGame(
      tenantId,
      players.map((p) => p.userId),
      {
        pref: 'competitionAlerts',
        kind: 'game_start',
        roomId: cupRef(x),
        ...SYSTEM,
        title: `🏟️ ${x.name} has started`,
        preview:
          x.format === 'knockout'
            ? `Round 1 of ${hubGameTitle(x.game)} is on. Play during the round: your best result counts.`
            : `Play ${hubGameTitle(x.game)} before it ends: your best result counts.`,
        push: true,
      },
    );
    this.changed(tenantId, x);
  }

  /** Decide the current round; settle played matches; next round or finish. */
  private async advance(tenantId: string, x: GameTournamentDoc, now: Date) {
    const t = this.db.for(tenantId);
    if (x.format === 'score') {
      const b = await this.bests(
        tenantId,
        x.game,
        x.players.map((p) => p.userId),
        x.startsAt,
        x.endsAt,
      );
      const order = [...b.entries()].sort((a, z) => z[1].best - a[1].best || a[1].at - z[1].at);
      return this.finish(
        tenantId,
        x,
        order.map(([u]) => u),
        now,
        x.players,
      );
    }
    const cur = x.rounds[x.rounds.length - 1]!;
    const ids = cur.matches.flatMap((m) => [m.a, m.b]).filter((u): u is string => !!u);
    const b = await this.bests(tenantId, x.game, ids, cur.startsAt, cur.endsAt);
    const seed = (u: string) => x.players.find((p) => p.userId === u)?.seed ?? 999;
    const config = await this.competition.config(tenantId);
    const matches = cur.matches.map((m) => {
      if (m.winner) return m;
      const sideOf = (u: string) => ({
        userId: u,
        seed: seed(u),
        best: b.get(u)?.best ?? null,
        at: b.get(u)?.at ?? null,
      });
      const d = decideMatch(sideOf(m.a!), m.b ? sideOf(m.b) : null);
      return {
        ...m,
        bestA: b.get(m.a!)?.best ?? null,
        bestB: m.b ? (b.get(m.b)?.best ?? null) : null,
        winner: d.winner,
        loser: d.loser,
        why: d.why,
      };
    });
    const rounds = [...x.rounds.slice(0, -1), { ...cur, matches }];
    const losers = new Set(matches.map((m) => m.loser).filter((u): u is string => !!u));
    const players = x.players.map((p) => (losers.has(p.userId) ? { ...p, out: true } : p));
    const total = roundCount(x.players.length);
    const done = cur.n >= total;
    if (!done) {
      const winners = matches.map((m) => m.winner!);
      const start = now;
      const next: GameTournamentMatchDoc[] = [];
      for (let i = 0; i < winners.length; i += 2)
        next.push({
          id: uuidv7(),
          a: winners[i]!,
          b: winners[i + 1] ?? null,
          bestA: null,
          bestB: null,
          winner: winners[i + 1] ? null : winners[i]!,
          loser: null,
          why: winners[i + 1] ? null : 'bye',
        });
      rounds.push({
        n: cur.n + 1,
        startsAt: start,
        endsAt: new Date(start.getTime() + x.hours * HOUR_MS),
        matches: next,
      });
    }
    const r = await t.game_tournaments.updateOne(
      { _id: x._id, rev: x.rev, status: 'running' },
      {
        $set: {
          rounds,
          players,
          ...(done
            ? {}
            : { endsAt: new Date(now.getTime() + (total - cur.n) * x.hours * HOUR_MS) }),
        },
        $inc: { rev: 1 },
      },
    );
    if (!r.modifiedCount) return;
    // Played matches settle once as `tournament` matches (unique keys per round and player).
    for (const m of matches) {
      if (x.noPoints || !m.a || !m.b || m.bestA === null || m.bestB === null || !m.winner) continue;
      const outcome = settleMatch({
        config,
        type: 'tournament',
        stakes: x.stakes,
        game: x.game,
        end: 'completed',
        players: [m.a, m.b].map((u) => ({ userId: u, result: u === m.winner ? 'win' : 'loss' })),
        leftBy: null,
        balances: { [m.a]: 1e9, [m.b]: 1e9 },
        pairCountToday: 0,
      });
      for (const l of outcome.lines) {
        if (!l.earned && !l.deducted) continue;
        const owner = await this.streaks.ownerOf(tenantId, l.userId);
        await this.competition
          .walletLine(
            owner,
            `tournament:${x._id}:r${cur.n}:${l.userId}`,
            l.earned ? 'match_win' : 'match_loss',
            { earned: l.earned, deducted: l.deducted },
            {
              title: `${l.result === 'win' ? 'Won' : 'Lost'} ${roundLabel(cur.n, total).toLowerCase()} match: ${x.name}`,
              detail: `Tournament · ${STAKES_LABELS[x.stakes]} · ${l.why}`,
              matchId: x._id,
              refKind: 'tournament',
            },
            config,
          )
          .catch((e) => this.log.warn(`tournament line ${x._id}: ${String(e)}`));
      }
    }
    if (done) {
      const final = matches[0]!;
      let third: string | null = null;
      if (x.rounds.length >= 2) {
        const semi = x.rounds[x.rounds.length - 2]!.matches;
        const semiLosers = semi
          .map((m) => ({ u: m.loser, best: m.loser === m.a ? m.bestA : m.bestB }))
          .filter((s): s is { u: string; best: number | null } => !!s.u)
          .sort((a, z) => (z.best ?? -1) - (a.best ?? -1));
        third = semiLosers[0]?.u ?? null;
      }
      const fresh = await t.game_tournaments.findOne({ _id: x._id });
      if (fresh)
        await this.finish(
          tenantId,
          fresh,
          [final.winner!, final.loser, third].filter((u): u is string => !!u),
          now,
          fresh.players,
        );
      return;
    }
    const nextPlayers = rounds[rounds.length - 1]!.matches.flatMap((m) => [m.a, m.b]).filter(
      (u): u is string => !!u,
    );
    await this.notifications.notifyGame(tenantId, nextPlayers, {
      pref: 'competitionAlerts',
      kind: 'game_start',
      roomId: cupRef(x),
      ...SYSTEM,
      title: `🏟️ ${x.name}: ${roundLabel(cur.n + 1, total)}`,
      preview: `You’re through! Play ${hubGameTitle(x.game)} this round: your best result counts.`,
      push: true,
    });
    for (const u of losers)
      await this.notifications.notifyGame(tenantId, [u], {
        pref: 'competitionAlerts',
        kind: 'game_result',
        roomId: cupRef(x),
        ...SYSTEM,
        title: `🏟️ Your ${x.name} run ended`,
        preview: `Knocked out in the ${roundLabel(cur.n, total).toLowerCase()}. Thanks for playing!`,
        push: false,
        done: 'Finished',
      });
    this.changed(tenantId, x);
  }

  private async finish(
    tenantId: string,
    x: GameTournamentDoc,
    order: string[],
    now: Date,
    players: GameTournamentDoc['players'],
  ) {
    const t = this.db.for(tenantId);
    let paid = true;
    if (x.series) {
      // Places are for people who played, prizes only when it was a real contest.
      const ids = players.map((p) => p.userId);
      const [played, ok] = await Promise.all([
        this.bests(tenantId, x.game, ids, x.startsAt, x.format === 'score' ? x.endsAt : now),
        this.open?.allowed(tenantId, order, x.game),
      ]);
      const real = [...played].filter(([, r]) => r.best > 0).map(([u]) => u);
      order = order.filter((u) => real.includes(u) && (ok?.has(u) ?? true));
      paid = real.length >= WEEKLY_MIN_PLAYED;
    }
    const podium = order
      .slice(0, 3)
      .map((u, i) => ({ place: i + 1, userId: u, prize: paid ? (x.prizes[i] ?? 0) : 0 }));
    const places = new Map(podium.map((p) => [p.userId, p.place]));
    const r = await t.game_tournaments.updateOne(
      { _id: x._id, rev: x.rev, status: 'running' },
      {
        $set: {
          status: 'finished',
          podium,
          finishedAt: now,
          endsAt: now,
          players: players.map((p) => ({ ...p, place: places.get(p.userId) ?? null })),
        },
        $inc: { rev: 1 },
      },
    );
    if (!r.modifiedCount) return;
    const config = await this.competition.config(tenantId);
    for (const p of podium) {
      if (!p.prize) continue;
      const owner = await this.streaks.ownerOf(tenantId, p.userId);
      await this.competition
        .walletLine(
          owner,
          `tournament:${x._id}:prize:${p.userId}`,
          'match_win',
          { earned: p.prize, deducted: 0 },
          {
            title: `${['🥇', '🥈', '🥉'][p.place - 1]} ${p.place === 1 ? 'Won' : `Place ${p.place} in`} ${x.name}`,
            detail: `Tournament prize · ${hubGameTitle(x.game)}`,
            matchId: x._id,
            refKind: 'tournament',
          },
          null,
        )
        .catch((e) => this.log.warn(`tournament prize ${x._id}: ${String(e)}`));
    }
    const names = await this.shownNames(
      tenantId,
      podium.map((p) => p.userId),
    );
    const champ = podium[0] ? (names.get(podium[0].userId) ?? 'Someone') : null;
    await this.notifications.notifyGame(
      tenantId,
      players.map((p) => p.userId),
      {
        pref: 'competitionAlerts',
        kind: 'game_result',
        roomId: cupRef(x),
        ...SYSTEM,
        title: champ ? `🏆 ${champ} won ${x.name}` : `🏟️ ${x.name} has finished`,
        preview: podium.length
          ? podium
              .map(
                (p) =>
                  `${p.place}. ${names.get(p.userId) ?? 'Player'}${p.prize ? ` (+${p.prize})` : ''}`,
              )
              .join(' · ')
          : 'Nobody played in the window, so there are no winners.',
        push: false,
        done: 'Finished',
      },
    );
    this.changed(tenantId, x);
  }

  // ---------------------------------------------------------------- seasons

  async season(ctx: TenantContext): Promise<SeasonView> {
    const s = await this.settings(ctx.tenantId);
    const now = new Date();
    const key = seasonKeyOf(now, s.seasons.length);
    const { start, end } = seasonWindow(key);
    const cacheKey = `gsn:${ctx.tenantId}`;
    let all: { userId: string; points: number; played: number }[] | null = null;
    const cached = await this.redis.get(cacheKey).catch(() => null);
    if (cached) {
      const c = JSON.parse(cached) as { key: string; rows: typeof all };
      if (c.key === key) all = c.rows;
    }
    if (!all) {
      const rows = await this.db
        .for(ctx.tenantId)
        .game_scores.aggregate<{ _id: string; points: number; played: number }>([
          { $match: { at: { $gte: start, $lt: end }, hidden: { $ne: true } } },
          { $group: { _id: '$userId', points: { $sum: '$points' }, played: { $sum: 1 } } },
          { $match: { points: { $gt: 0 } } },
          { $sort: { points: -1, played: -1, _id: 1 } },
          { $limit: 500 },
        ])
        .toArray();
      all = rows.map((r) => ({ userId: r._id, points: r.points, played: r.played }));
      const head = all.slice(0, SHOWN).map((r) => r.userId);
      const ok = await this.open?.allowed(ctx.tenantId, head, null);
      if (ok) all = all.filter((r, i) => i >= SHOWN || ok.has(r.userId));
      void this.redis
        .set(cacheKey, JSON.stringify({ key, rows: all }), 'EX', SEASON_TTL_S)
        .catch(() => undefined);
    }
    const top = all.slice(0, s.seasons.top);
    const meIdx = all.findIndex((r) => r.userId === ctx.userId);
    const past = await this.db
      .for(ctx.tenantId)
      .game_seasons.find({ status: 'settled' }, { sort: { settledAt: -1 }, limit: 8 })
      .toArray();
    const names = await this.names(ctx.tenantId, [
      ...top.map((r) => r.userId),
      ...(meIdx >= 0 ? [ctx.userId] : []),
      ...past.flatMap((p) => p.results.map((r) => r.userId)),
    ]);
    const row = (r: (typeof all)[number], i: number): SeasonRow => ({
      rank: i + 1,
      userId: r.userId,
      name: names.get(r.userId) ?? 'Player',
      points: r.points,
      played: r.played,
      me: r.userId === ctx.userId,
    });
    return {
      enabled: s.seasons.enabled,
      key,
      label: seasonLabel(key),
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      prizes: s.seasons.prizes,
      rows: top.map(row),
      me: meIdx >= 0 ? row(all[meIdx]!, meIdx) : null,
      past: past.map((p) => ({
        key: p.key,
        label: seasonLabel(p.key),
        champions: p.results.map((r) => ({ ...r, name: names.get(r.userId) ?? 'Player' })),
      })),
    };
  }

  /** Pay a finished season's prizes, once per workspace and season. */
  async settleSeason(tenantId: string, key: string, now = new Date()) {
    const s = await this.settings(tenantId);
    if (!s.seasons.enabled) return null;
    const { start, end } = seasonWindow(key);
    if (end > now) return null;
    const t = this.db.for(tenantId);
    try {
      await t.game_seasons.insertOne({
        _id: uuidv7(),
        key,
        status: 'settling',
        results: [],
        startedAt: now,
        settledAt: null,
      } as never);
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      // Already settled, or a run that stopped half-way more than 5 minutes ago: retry it.
      const r = await t.game_seasons.updateOne(
        { key, status: 'settling', startedAt: { $lt: new Date(now.getTime() - 300_000) } },
        { $set: { startedAt: now } },
      );
      if (!r.modifiedCount) return null;
    }
    const rows = await t.game_scores
      .aggregate<{ _id: string; points: number }>([
        { $match: { at: { $gte: start, $lt: end }, hidden: { $ne: true } } },
        { $group: { _id: '$userId', points: { $sum: '$points' }, played: { $sum: 1 } } },
        { $match: { points: { $gt: 0 } } },
        { $sort: { points: -1, played: -1, _id: 1 } },
        { $limit: SHOWN },
      ])
      .toArray();
    const ok = await this.open?.allowed(
      tenantId,
      rows.map((r) => r._id),
      null,
    );
    const best = rows.filter((r) => ok?.has(r._id) ?? true).slice(0, 3);
    const results = best.map((r, i) => ({
      place: i + 1,
      userId: r._id,
      points: r.points,
      prize: s.seasons.prizes[i] ?? 0,
    }));
    for (const r of results) {
      if (!r.prize) continue;
      const owner = await this.streaks.ownerOf(tenantId, r.userId);
      await this.competition.walletLine(
        owner,
        `season:${key}:${r.userId}`,
        'match_win',
        { earned: r.prize, deducted: 0 },
        {
          title: `${['🥇', '🥈', '🥉'][r.place - 1]} ${seasonLabel(key)}: place ${r.place}`,
          detail: `Season prize · ${r.points} season points`,
          matchId: key,
          refKind: 'season',
        },
        null,
      );
    }
    await t.game_seasons.updateOne(
      { key },
      { $set: { status: 'settled', results, settledAt: new Date() } },
    );
    for (const r of results)
      await this.notifications.notifyGame(tenantId, [r.userId], {
        pref: 'competitionAlerts',
        kind: 'game_achievement',
        roomId: `season:${key}`,
        ...SYSTEM,
        title: `${['🥇', '🥈', '🥉'][r.place - 1]} You finished #${r.place} in ${seasonLabel(key)}`,
        preview: r.prize ? `+${r.prize} points added to your wallet.` : 'Well played!',
        push: true,
      });
    void this.redis.del(`gsn:${tenantId}`).catch(() => undefined);
    this.tell(tenantId);
    return results;
  }

  // ---------------------------------------------------------------- sweep

  async sweep(now = new Date()) {
    let n = 0;
    const starting = await this.db.gameTournamentsDue
      .find({ status: 'registering', startsAt: { $lte: now } }, { limit: 20 })
      .toArray()
      .catch(() => []);
    for (const x of starting) {
      await this.start(x.tenantId, x, now).catch((e) =>
        this.log.warn(`start ${x._id}: ${String(e)}`),
      );
      n++;
    }
    const due = await this.db.gameTournamentsDue
      .find(
        {
          status: 'running',
          $or: [
            { format: 'score', endsAt: { $lte: now } },
            { format: 'knockout', 'rounds.endsAt': { $lte: now } },
          ],
        },
        { limit: 20 },
      )
      .toArray()
      .catch(() => []);
    for (const x of due) {
      const cur = x.rounds[x.rounds.length - 1];
      if (x.format === 'knockout' && (!cur || cur.endsAt > now)) continue;
      await this.advance(x.tenantId, x, now).catch((e) =>
        this.log.warn(`advance ${x._id}: ${String(e)}`),
      );
      n++;
    }
    // Seasons: at most every 10 minutes, settle the previous month/quarter where it was played.
    const lock = await this.redis.set('gss:tick', '1', 'EX', 600, 'NX').catch(() => null);
    if (lock)
      for (const length of ['month', 'quarter'] as const) {
        const key = previousSeason(seasonKeyOf(now, length));
        const { start, end } = seasonWindow(key);
        const tenants = (await this.db.gameScoresAll
          .distinct('tenantId', { at: { $gte: start, $lt: end } })
          .catch(() => [])) as string[];
        for (const tenantId of tenants) {
          const s = await this.settings(tenantId);
          if (s.seasons.enabled && s.seasons.length === length)
            await this.settleSeason(tenantId, key, now).catch((e) =>
              this.log.warn(`season ${key} ${tenantId}: ${String(e)}`),
            );
        }
      }
    return n;
  }
}
