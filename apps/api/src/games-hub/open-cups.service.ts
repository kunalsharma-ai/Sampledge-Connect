import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  OWN_CUPS_MAX,
  matchTextProblem,
  matchableGame,
  sectionOfGame,
  weeklyCups,
  type CreateTournamentRequest,
  type TournamentView,
} from '@sampledge/contracts';
import { runJob } from '../health/jobs.js';
import { AppError, forbidden } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { FameService } from './fame.service.js';
import { GamesHubService } from './games-hub.service.js';
import { MatchPeople } from './match-people.js';
import { TournamentsService } from './tournaments.service.js';

const TICK_MS = 60_000;
/** Whoever looked at the cups this recently hears what changes, at most once in NEWS_MS. */
const LOOKING_S = 15 * 60;
const NEWS_MS = 1_500;
const seconds = () => Math.floor(Date.now() / 1000);
const lookKey = (tenantId: string) => `games:cups:look:${tenantId}`;

/**
 * Cups for everybody on the Network (docs/game-tournaments.md → Open cups): the weekly ones are
 * made here, and the rules of Find an Opponent decide who may take part. Inside a company
 * tournaments stay as its owner set them up.
 */
@Injectable()
export class OpenCupsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('OpenCups');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly people: MatchPeople,
    private readonly games: GamesHubService,
    private readonly tournaments: TournamentsService,
    private readonly fame: FameService,
    private readonly rateLimit: RateLimitService,
    private readonly realtime: RealtimePublisher,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.tournaments.open = {
      allowed: (tenantId, ids, game) => this.allowed(tenantId, ids, game),
      names: async (tenantId, ids) =>
        (await this.network.isNetwork(tenantId))
          ? new Map(
              [...(await this.people.cards(tenantId, ids, null))].map(([id, c]) => [id, c.name]),
            )
          : null,
      changed: (tenantId) => void this.changed(tenantId).catch(() => undefined),
    };
    this.games.onScore = (tenantId, game) =>
      void this.scored(tenantId, game).catch(() => undefined);
    this.fame.open = this.tournaments.open;
    if (this.cfg.NODE_ENV === 'test') return; // tests call tick() directly
    const run = () => void runJob('games-cups.tick', () => this.tick());
    setTimeout(run, 5_000).unref();
    this.timer = setInterval(run, TICK_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Makes the cups of this week. */
  async tick(now = new Date()): Promise<number> {
    if (this.cfg.NODE_ENV !== 'test') {
      const got = await this.redis.set('games:cups:tick', '1', 'PX', TICK_MS - 5_000, 'NX');
      if (got !== 'OK') return 0;
    }
    const net = await this.network.id();
    const [s, games] = await Promise.all([
      this.tournaments.settings(net),
      this.games.settings(net),
    ]);
    if (!s.enabled) return 0;
    let made = 0;
    for (const c of weeklyCups(now, games.disabledGames))
      try {
        if (await this.tournaments.createWeekly(net, c, now)) made++;
      } catch (e) {
        this.log.warn(`${c.series}: ${String(e)}`);
      }
    return made;
  }

  /** The Network has no room everybody is in: those who have the cups on screen are told. */
  private async changed(tenantId: string) {
    if (!(await this.network.isNetwork(tenantId))) return;
    if ((await this.redis.set(`games:cups:news:${tenantId}`, '1', 'PX', NEWS_MS, 'NX')) !== 'OK')
      return;
    // At the end of the wait, so everything that changed in it is in what they read.
    setTimeout(() => {
      void this.redis
        .zrevrangebyscore(lookKey(tenantId), '+inf', seconds() - LOOKING_S, 'LIMIT', 0, 500)
        .then((ids) =>
          this.realtime.toUsers(tenantId, ids, 'games:changed', { scope: 'tournaments' }),
        )
        .catch(() => undefined);
    }, NEWS_MS).unref();
  }

  /** A result in a game that a cup is played with now. */
  private async scored(tenantId: string, game: string) {
    if (!(await this.network.isNetwork(tenantId))) return;
    const cup = await this.db
      .for(tenantId)
      .game_tournaments.findOne({ status: 'running', game }, { projection: { _id: 1 } });
    if (cup) await this.changed(tenantId);
  }

  private look(ctx: TenantContext) {
    const k = lookKey(ctx.tenantId);
    void this.redis
      .pipeline()
      .zadd(k, seconds(), ctx.userId)
      .zremrangebyscore(k, '-inf', seconds() - LOOKING_S)
      .expire(k, LOOKING_S)
      .exec()
      .catch(() => undefined);
  }

  private async allowed(tenantId: string, ids: string[], game: string | null) {
    if (!(await this.network.isNetwork(tenantId))) return new Set(ids);
    const section = game ? sectionOfGame(game) : null;
    const out = new Set<string>();
    for (let i = 0; i < ids.length; i += 20)
      await Promise.all(
        ids.slice(i, i + 20).map(async (id) => {
          const s = await this.people.sections(tenantId, id);
          if (section ? s.includes(section) : s.length) out.add(id);
        }),
      );
    return out;
  }

  // ---------------------------------------------------------------- what a member does

  async list(ctx: TenantContext) {
    const all = await this.tournaments.list(ctx);
    if (!(await this.network.isNetwork(ctx.tenantId))) return { ...all, everyone: false };
    const s = await this.people.assertMayMeet(ctx);
    this.look(ctx);
    const mine = (x: TournamentView) => s.includes(x.section);
    return {
      ...all,
      everyone: true,
      canCreate: all.settings.enabled,
      open: all.open.filter(mine),
      running: all.running.filter(mine),
      // A week in which nobody played is no result.
      finished: all.finished.filter((x) => mine(x) && (!x.official || x.podium.length)),
    };
  }

  async view(ctx: TenantContext, id: string) {
    const v = await this.tournaments.view(ctx, id);
    await this.assertOpen(ctx, v.game);
    this.look(ctx);
    return v;
  }

  async season(ctx: TenantContext) {
    await this.assertOpen(ctx);
    return this.tournaments.season(ctx);
  }

  async create(ctx: TenantContext, body: unknown) {
    if (!(await this.network.isNetwork(ctx.tenantId))) return this.tournaments.create(ctx, body);
    return this.tournaments.create(ctx, body, async (req: CreateTournamentRequest) => {
      const problem = matchTextProblem(req.name);
      if (problem) throw new AppError('VALIDATION_FAILED', problem);
      await this.people.assertMayMeet(ctx, req.game);
      const { game } = await this.games.assertGame(ctx, req.game);
      if (!matchableGame(game))
        throw new AppError('VALIDATION_FAILED', 'This game can’t be played in a cup for everyone');
      await this.rateLimit.consume('game_match', `${ctx.tenantId}:${ctx.userId}`);
      const mine = await this.db.for(ctx.tenantId).game_tournaments.countDocuments({
        createdBy: ctx.userId,
        clientId: { $ne: req.clientId },
        status: { $in: ['registering', 'running'] },
      });
      if (mine >= OWN_CUPS_MAX)
        throw new AppError('CONFLICT', `You can have ${OWN_CUPS_MAX} cups open at a time`);
    });
  }

  async act(ctx: TenantContext, id: string, action: string) {
    if (action === 'join') {
      const v = await this.tournaments.view(ctx, id);
      await this.assertOpen(ctx, v.game);
      if (await this.network.isNetwork(ctx.tenantId)) await this.games.assertGame(ctx, v.game);
      return this.tournaments.join(ctx, id);
    }
    if (action === 'leave') return this.tournaments.leave(ctx, id);
    if (action === 'cancel') return this.tournaments.cancel(ctx, id);
    if (action === 'start') return this.tournaments.startNow(ctx, id);
    return null;
  }

  private async assertOpen(ctx: TenantContext, game?: string) {
    if (!(await this.network.isNetwork(ctx.tenantId))) return;
    await this.people.assertMayMeet(ctx, game);
  }
}
