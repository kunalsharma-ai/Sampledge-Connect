import { Body, Controller, Get, Header, Injectable, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  DEFAULT_GAME_REWARD_CONFIG,
  readGameRewardConfig,
  SetGameRewardConfigSchema,
  uuidv7,
  type GameRewardConfig,
  type GameRewardConfigView,
  type GameRewardReportRow,
  type GameRewardVersion,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AppError, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { PlatformSettingDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const TTL_MS = 10_000;
const YEAR_MS = 366 * 86_400_000;
type Version = NonNullable<PlatformSettingDoc['gameRewards']>[number];

/**
 * Game rewards (docs/games-hub.md → Rewards): the points every game pays by difficulty, set in
 * Console → Game rewards by Console Admins with `games.manage`. Every change is a new version
 * with an effective date, so points already earned never change and a finished game is always
 * scored by the rules in force when it ended. Cached for 10 s (one small document).
 */
@Injectable()
export class GameRewardsService {
  private cache: { at: number; versions: Version[] } | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
  ) {}

  private async versions(): Promise<Version[]> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.versions;
    const s = await this.db.platformSettings.findOne({ _id: 'game-rewards' });
    const versions = (s?.gameRewards ?? [])
      .map((v) => ({ ...v, config: readGameRewardConfig(v.config) }))
      .sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime());
    this.cache = { at: Date.now(), versions };
    return versions;
  }

  /** The rules in force at `at` (the built-in table until a console admin saves one). */
  async config(at = new Date()): Promise<GameRewardConfig> {
    const v = (await this.versions()).filter((x) => x.effectiveFrom <= at).pop();
    return v?.config ?? DEFAULT_GAME_REWARD_CONFIG;
  }

  async view(ctx: TenantContext): Promise<GameRewardConfigView> {
    await this.admins.assert(ctx, 'games.manage');
    this.cache = null;
    const all = await this.versions();
    const now = new Date();
    const past = all.filter((v) => v.effectiveFrom <= now);
    const current = past.pop();
    const names = await this.names(all.map((v) => v.createdBy));
    const out = (v: Version): GameRewardVersion => ({
      id: v.id,
      config: v.config,
      effectiveFrom: v.effectiveFrom.toISOString(),
      createdAt: v.createdAt.toISOString(),
      createdBy: v.createdBy,
      createdByName: (v.createdBy && names.get(v.createdBy)) ?? null,
      note: v.note,
    });
    return {
      current: current
        ? out(current)
        : {
            id: 'built-in',
            config: DEFAULT_GAME_REWARD_CONFIG,
            effectiveFrom: new Date(0).toISOString(),
            createdAt: new Date(0).toISOString(),
            createdBy: null,
            createdByName: null,
            note: 'Built-in starting table',
          },
      upcoming: all.filter((v) => v.effectiveFrom > now).map(out),
      history: past.reverse().slice(0, 20).map(out),
      report: await this.report(),
    };
  }

  /** Versions as saved, newest first. */
  async history(): Promise<Version[]> {
    this.cache = null;
    return (await this.versions()).slice().reverse();
  }

  /** What MADP saves, from now on (docs/sampcoin.md → Earning rules). */
  async save(config: GameRewardConfig, by: string, note: string): Promise<void> {
    const now = new Date();
    const v: Version = {
      id: uuidv7(),
      config,
      effectiveFrom: now,
      createdAt: now,
      createdBy: by,
      note,
    };
    await this.db.platformSettings.updateOne(
      { _id: 'game-rewards' },
      {
        $push: { gameRewards: { $each: [v], $slice: -60 } },
        $set: { updatedAt: now, updatedBy: by },
      } as never,
      { upsert: true },
    );
    this.cache = null;
  }

  async set(ctx: TenantContext, body: unknown, ip: string | null): Promise<GameRewardConfigView> {
    await this.admins.assert(ctx, 'games.manage');
    const req = parse(SetGameRewardConfigSchema, body);
    const now = new Date();
    const effectiveFrom = req.effectiveFrom ? new Date(req.effectiveFrom) : now;
    if (effectiveFrom.getTime() < now.getTime() - 60_000)
      throw new AppError(
        'VALIDATION_FAILED',
        'New rules can’t start in the past: SampCoins already earned never change',
      );
    if (effectiveFrom.getTime() > now.getTime() + YEAR_MS)
      throw new AppError('VALIDATION_FAILED', 'Pick a start date within a year');
    const before = await this.config(effectiveFrom);
    const v: Version = {
      id: uuidv7(),
      config: req.config,
      effectiveFrom: effectiveFrom < now ? now : effectiveFrom,
      createdAt: now,
      createdBy: ctx.userId,
      note: req.note ?? null,
    };
    await this.db.platformSettings.updateOne(
      { _id: 'game-rewards' },
      {
        $push: { gameRewards: { $each: [v], $slice: -60 } },
        $set: { updatedAt: now, updatedBy: ctx.userId },
      } as never,
      { upsert: true },
    );
    this.cache = null;
    await this.audit.record({
      ctx,
      action: 'platform.game_rewards_changed',
      metadata: {
        version: v.id,
        effectiveFrom: v.effectiveFrom.toISOString(),
        note: v.note,
        before,
        after: v.config,
      },
      ip,
    });
    this.realtime.toPlatform('platform:changed', { area: 'games' });
    return this.view(ctx);
  }

  /** Points paid by game and difficulty in the last 30 days, across every workspace. */
  private async report(): Promise<GameRewardReportRow[]> {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const rows = await this.db.raw
      .collection('game_scores')
      .aggregate<{
        _id: { game: string; difficulty: string | null };
        games: number;
        points: number;
      }>([
        { $match: { at: { $gte: since } } },
        {
          $group: {
            _id: { game: '$game', difficulty: '$difficulty' },
            games: { $sum: 1 },
            points: { $sum: '$points' },
          },
        },
        { $sort: { points: -1 } },
        { $limit: 200 },
      ])
      .toArray();
    return rows.map((r) => ({
      game: r._id.game,
      difficulty: (r._id.difficulty as GameRewardReportRow['difficulty']) ?? null,
      games: r.games,
      points: r.points,
    }));
  }

  private async names(ids: (string | null)[]): Promise<Map<string, string>> {
    const want = [...new Set(ids.filter((x): x is string => !!x))];
    if (!want.length) return new Map();
    const admins = await this.db.platformAdmins
      .find({ userId: { $in: want } } as never, { projection: { userId: 1, name: 1, email: 1 } })
      .toArray();
    return new Map(
      admins.map((a) => {
        const x = a as unknown as { userId: string; name?: string; email?: string };
        return [x.userId, x.name ?? x.email ?? 'Console Admin'];
      }),
    );
  }
}

/** Console → Game rewards. */
@Controller('v1/platform/game-rewards')
@UseGuards(AuthGuard)
export class GameRewardsController {
  constructor(private readonly rewards: GameRewardsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  view(@Ctx() ctx: TenantContext) {
    return this.rewards.view(ctx);
  }

  @Put()
  set(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.rewards.set(ctx, body, req.ip ?? null);
  }
}
