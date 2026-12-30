import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Injectable,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ENGAGEMENT_LEDGER,
  CorrectStreakSchema,
  DecideRecoverySchema,
  OVERALL,
  ProtectedWindowSchema,
  SetEngagementConfigSchema,
  SuspendRewardsSchema,
  addDays,
  availablePoints,
  localDayHour,
  streakInfo,
  uuidv7,
  type EngagementAdminView,
  type EngagementPersonReport,
  type EngagementPersonRow,
  POINT_SOURCES,
  type PointSourceId,
  type PointSourcesReport,
} from '@sampledge/contracts';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { RewardProfileDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { PlatformAdmins } from '../platform/platform-admins.js';
import { PlatformAudit } from '../platform/platform-audit.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { EngagementService } from './engagement.service.js';
import { StreakSocialService } from './social.service.js';
import { StreaksService, recoveryOut, type Owner } from './streaks.service.js';

const DAY_MS = 86_400_000;
/** More counted actions than this in a day is worth a look. */
const BUSY_DAY = 150;
/** Points turned away by the daily cap this often in a week. */
const CAPPED = 40;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Console → Streaks & rewards (docs/streaks.md → Console): the rules, protected days, recovery
 * requests, and checking or correcting one person. Every change needs `engagement.manage` and
 * leaves a line in the platform audit log.
 */
@Injectable()
export class EngagementAdminService {
  constructor(
    private readonly db: TenantDb,
    private readonly engagement: EngagementService,
    private readonly streaks: StreaksService,
    private readonly network: NetworkTenant,
    private readonly admins: PlatformAdmins,
    private readonly audit: PlatformAudit,
    private readonly realtime: RealtimePublisher,
    private readonly social: StreakSocialService,
  ) {}

  /** Achievements and comments people reported on StreakSphere. */
  async reports(ctx: TenantContext) {
    await this.admins.assert(ctx, 'engagement.manage');
    return this.social.reported();
  }

  async decideReport(ctx: TenantContext, id: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'engagement.manage');
    const req = await this.social.decide(id, body, ctx.userId);
    await this.done(ctx, ip, 'platform.engagement_report', {
      target: req.target,
      targetId: id,
      decision: req.action,
      note: req.note ?? null,
    });
    return this.social.reported();
  }

  private async done(
    ctx: TenantContext,
    ip: string | null,
    action: string,
    metadata: Record<string, unknown>,
  ) {
    await this.audit.record({ ctx, action, metadata, ip });
    this.realtime.toPlatform('platform:changed', { area: 'engagement' });
  }

  async view(ctx: TenantContext): Promise<EngagementAdminView> {
    await this.admins.assert(ctx, 'engagement.manage');
    this.engagement.forget();
    const config = await this.engagement.config();
    const doc = await this.engagement.doc();
    const versions = (doc?.engagement ?? []).slice().reverse();
    const ids = [...new Set(versions.map((v) => v.createdBy).filter((x): x is string => !!x))];
    const names = new Map(
      ids.length
        ? (
            await this.db.platformAdmins
              .find({ userId: { $in: ids } } as never, { projection: { userId: 1, name: 1 } })
              .toArray()
          ).map((a) => {
            const x = a as unknown as { userId: string; name?: string };
            return [x.userId, x.name ?? 'Console Admin'] as const;
          })
        : [],
    );
    const history = versions.map((v) => ({
      id: v.id,
      createdAt: v.createdAt.toISOString(),
      createdByName: (v.createdBy && names.get(v.createdBy)) ?? null,
      note: v.note,
    }));
    const due = this.db.streaksDue;
    const week = new Date(Date.now() - 7 * DAY_MS);
    const today = new Date().toISOString().slice(0, 10);
    const [activeToday, onAStreak, broken, recovered, points, challenges, asks] = await Promise.all(
      [
        due.activity_days.countDocuments({ day: today }),
        due.streaks.countDocuments({ kind: OVERALL, current: { $gt: 0 } }),
        due.streak_events.countDocuments({ type: 'broken', streak: OVERALL, at: { $gte: week } }),
        due.streak_events.countDocuments({ type: 'recovered', at: { $gte: week } }),
        due.activity_days
          .aggregate<{ n: number }>([
            { $match: { day: { $gte: addDays(today, -6) } } },
            { $group: { _id: null, n: { $sum: '$xp' } } },
          ])
          .toArray(),
        due.streak_challenges.countDocuments({ completedAt: { $gte: week } }),
        due.streak_recoveries.find({ status: 'pending' }).sort({ at: 1 }).limit(100).toArray(),
      ],
    );
    const people = await this.persons(asks);
    return {
      config,
      version: history[0] ?? null,
      history,
      protected: (doc?.protectedWindows ?? []).slice().reverse(),
      requests: asks.map((r) => ({
        ...recoveryOut(r),
        person: people.get(`${r.tenantId}:${r.userId}`)!,
      })),
      stats: {
        activeToday,
        onAStreak,
        brokenLast7Days: broken,
        recoveredLast7Days: recovered,
        pointsLast7Days: points[0]?.n ?? 0,
        challengesDoneLast7Days: challenges,
      },
    };
  }

  async setConfig(ctx: TenantContext, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'engagement.manage');
    const req = parse(SetEngagementConfigSchema, body);
    const before = await this.engagement.config();
    const v = await this.engagement.save(req.config, ctx.userId, req.note ?? null);
    const changed = (Object.keys(req.config) as (keyof typeof before)[]).filter(
      (k) => JSON.stringify(before[k]) !== JSON.stringify(req.config[k]),
    );
    await this.done(ctx, ip, 'platform.engagement_changed', {
      version: v.id,
      note: v.note,
      before: Object.fromEntries(changed.map((k) => [k, before[k]])),
      after: Object.fromEntries(changed.map((k) => [k, req.config[k]])),
    });
    return this.view(ctx);
  }

  async protect(ctx: TenantContext, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'engagement.manage');
    const w = { ...parse(ProtectedWindowSchema, body), id: uuidv7(), auto: false };
    await this.engagement.setWindows((all) => [...all, w], ctx.userId);
    await this.done(ctx, ip, 'platform.engagement_protected', { added: w });
    return this.view(ctx);
  }

  async unprotect(ctx: TenantContext, id: string, ip: string | null) {
    await this.admins.assert(ctx, 'engagement.manage');
    const w = (await this.engagement.doc())?.protectedWindows?.find((x) => x.id === id);
    if (!w) throw notFound('Protected time');
    await this.engagement.setWindows((all) => all.filter((x) => x.id !== id), ctx.userId);
    await this.done(ctx, ip, 'platform.engagement_protected', { removed: w });
    return this.view(ctx);
  }

  /**
   * Where the credited points came from. Reads the rewards history and changes nothing; runs only
   * when a Console Admin asks for it, for the last `days` days or for all time.
   */
  async sources(ctx: TenantContext, days: number | null): Promise<PointSourcesReport> {
    await this.admins.assert(ctx, 'engagement.manage');
    const now = new Date();
    const from = days ? new Date(now.getTime() - days * DAY_MS) : null;
    const key = (re: string) => ({ $regexMatch: { input: '$key', regex: re } });
    const branches: [PointSourceId, object][] = [
      ['prize', { $eq: ['$type', 'prize'] }],
      ['battle', { $eq: ['$type', 'match_win'] }],
      ['login', key('^(act:login:|sday:login:|ms:login:|badge:streak-login-)')],
      [
        'gameLost',
        {
          $and: [key('^act:games:'), { $regexMatch: { input: '$title', regex: '^Finished ' } }],
        },
      ],
      ['game', key('^(act:games:|act:learning:|brain-daily:)')],
      ['mission', key('^(mission:|mystery:)')],
      ['streak', key('^(sday:|ms:|rank:|friend:)')],
      ['activity', key('^(act:|journey:)')],
      ['badge', key('^badge:')],
      ['bonus', key('^(week:|month:|chal:|ref:)')],
      ['admin', key('^corr:')],
    ];
    const found = await this.db.streaksDue.reward_ledger
      .aggregate<{ _id: PointSourceId; points: number; count: number; people: number }>(
        [
          {
            $match: {
              status: 'completed',
              type: { $in: ['earned', 'match_win', 'prize'] },
              amount: { $gt: 0 },
              ...(from ? { at: { $gte: from } } : {}),
            },
          },
          {
            $group: {
              _id: {
                source: {
                  $switch: {
                    branches: branches.map(([then, when]) => ({ case: when, then })),
                    default: 'other',
                  },
                },
                t: '$tenantId',
                u: '$userId',
              },
              points: { $sum: '$amount' },
              count: { $sum: 1 },
            },
          },
          {
            $group: {
              _id: '$_id.source',
              points: { $sum: '$points' },
              count: { $sum: '$count' },
              people: { $sum: 1 },
            },
          },
        ],
        { allowDiskUse: true, maxTimeMS: 60_000 },
      )
      .toArray();
    const rows = POINT_SOURCES.map(({ id }) => {
      const r = found.find((x) => x._id === id);
      return { id, points: r?.points ?? 0, count: r?.count ?? 0, people: r?.people ?? 0 };
    });
    const sum = (ids: readonly { id: PointSourceId }[]) =>
      rows.filter((r) => ids.some((i) => i.id === r.id)).reduce((n, r) => n + r.points, 0);
    return {
      from: from?.toISOString() ?? null,
      to: now.toISOString(),
      rows,
      total: sum(POINT_SOURCES),
      leaked: sum(POINT_SOURCES.filter((s) => s.leak)),
    };
  }

  // ─── people ──────────────────────────────────────────────────────────────────

  private async persons(list: Owner[]) {
    const net = await this.network.id();
    const by = new Map<string, Set<string>>();
    for (const o of list) by.set(o.tenantId, (by.get(o.tenantId) ?? new Set()).add(o.userId));
    const out = new Map<
      string,
      Pick<EngagementPersonRow, 'tenantId' | 'userId' | 'name' | 'avatarUrl' | 'detail'>
    >();
    const orgs = new Map(
      (
        await this.db.tenants
          .find({ _id: { $in: [...by.keys()] } }, { projection: { name: 1 } })
          .toArray()
      ).map((t) => [t._id, t.name]),
    );
    for (const [tenantId, ids] of by) {
      const people = await this.streaks.people(tenantId, [...ids]);
      for (const userId of ids) {
        const p = people.get(userId);
        out.set(`${tenantId}:${userId}`, {
          tenantId,
          userId,
          name: p?.name ?? 'Someone who left',
          avatarUrl: p?.avatarUrl ?? null,
          detail:
            tenantId === net
              ? p?.handle
                ? `@${p.handle}`
                : 'Personal account'
              : (orgs.get(tenantId) ?? 'Workspace'),
        });
      }
    }
    return out;
  }

  private async rows(list: RewardProfileDoc[], flags = new Map<string, string[]>()) {
    const people = await this.persons(list);
    const streaks = await this.db.streaksDue.streaks
      .find({ kind: OVERALL, userId: { $in: list.map((p) => p.userId) } })
      .toArray();
    return list.map((p): EngagementPersonRow => {
      const s = streaks.find((x) => x.tenantId === p.tenantId && x.userId === p.userId);
      return {
        ...people.get(`${p.tenantId}:${p.userId}`)!,
        streak: s?.current ?? 0,
        longest: s?.longest ?? 0,
        level: p.level,
        points: availablePoints(p),
        badges: p.badges.length,
        suspended: p.suspended
          ? { reason: p.suspended.reason, at: p.suspended.at.toISOString() }
          : null,
        flags: flags.get(`${p.tenantId}:${p.userId}`) ?? [],
      };
    });
  }

  /** Find people by name, or (without a search) the ones worth a look. */
  async people(ctx: TenantContext, q: string): Promise<EngagementPersonRow[]> {
    await this.admins.assert(ctx, 'engagement.manage');
    const due = this.db.streaksDue;
    const text = q.trim().slice(0, 80);
    if (text) {
      const re = new RegExp(escapeRe(text), 'i');
      const net = await this.network.scoped();
      const netId = await this.network.id();
      const [work, personal] = await Promise.all([
        this.db.raw
          .collection('users')
          .find(
            { $or: [{ displayName: re }, { email: re }] },
            { projection: { _id: 1, tenantId: 1 } },
          )
          .limit(60)
          .toArray(),
        net.network_profiles
          .find({ $or: [{ displayName: re }, { handle: re }] }, { projection: { userId: 1 } })
          .limit(60)
          .toArray(),
      ]);
      const ids = [
        ...work.map((u) => ({ tenantId: String(u.tenantId), userId: String(u._id) })),
        ...personal.map((u) => ({ tenantId: netId, userId: u.userId })),
      ];
      if (!ids.length) return [];
      const found = await due.reward_profiles.find({ $or: ids }).limit(30).toArray();
      return this.rows(found);
    }
    // Suspicious: far more counted actions than a person makes, or the cap hit again and again.
    const from = addDays(new Date().toISOString().slice(0, 10), -7);
    const [busy, capped, paused] = await Promise.all([
      due.activity_days
        .aggregate<{ _id: Owner; most: number }>([
          { $match: { day: { $gte: from } } },
          {
            $project: {
              tenantId: 1,
              userId: 1,
              n: {
                $sum: {
                  $map: { input: { $objectToArray: '$counts' }, as: 'c', in: '$$c.v' },
                },
              },
            },
          },
          { $match: { n: { $gt: BUSY_DAY } } },
          {
            $group: { _id: { tenantId: '$tenantId', userId: '$userId' }, most: { $max: '$n' } },
          },
          { $sort: { most: -1 } },
          { $limit: 30 },
        ])
        .toArray(),
      due.reward_ledger
        .aggregate<{ _id: Owner; n: number }>([
          { $match: { at: { $gte: new Date(Date.now() - 7 * DAY_MS) }, type: 'over_cap' } },
          { $group: { _id: { tenantId: '$tenantId', userId: '$userId' }, n: { $sum: 1 } } },
          { $match: { n: { $gte: CAPPED } } },
          { $sort: { n: -1 } },
          { $limit: 30 },
        ])
        .toArray(),
      due.reward_profiles
        .find({ 'suspended.at': { $exists: true } })
        .limit(50)
        .toArray(),
    ]);
    const flags = new Map<string, string[]>();
    const add = (o: Owner, why: string) => {
      const k = `${o.tenantId}:${o.userId}`;
      flags.set(k, [...(flags.get(k) ?? []), why]);
    };
    for (const b of busy) add(b._id, `${b.most} counted actions in one day`);
    for (const c of capped) add(c._id, `${c.n} rewards over the daily cap this week`);
    for (const p of paused) add(p, 'Rewards paused');
    const owners = [...flags.keys()].map((k) => {
      const [tenantId, userId] = k.split(':') as [string, string];
      return { tenantId, userId };
    });
    if (!owners.length) return [];
    return this.rows(await due.reward_profiles.find({ $or: owners }).toArray(), flags);
  }

  private async who(tenantId: string, userId: string) {
    const p = await this.db.for(tenantId).reward_profiles.findOne({ userId });
    if (!p) throw notFound('Person');
    return { o: { tenantId, userId }, p };
  }

  async person(
    ctx: TenantContext,
    tenantId: string,
    userId: string,
  ): Promise<EngagementPersonReport> {
    await this.admins.assert(ctx, 'engagement.manage');
    const { o, p } = await this.who(tenantId, userId);
    const t = this.db.for(tenantId);
    const [row] = await this.rows([p]);
    const [streaks, days, history] = await Promise.all([
      t.streaks.find({ userId }).toArray(),
      t.activity_days.find({ userId }, { sort: { day: -1 }, limit: 30 }).toArray(),
      this.streaks.historyOf(o),
    ]);
    return {
      ...row!,
      streaks: streaks
        .map((s) => {
          const i = streakInfo(s.kind);
          return {
            streak: s.kind,
            title: i.title,
            emoji: i.emoji,
            current: s.current,
            longest: s.longest,
          };
        })
        .sort((a, b) => Number(b.streak === OVERALL) - Number(a.streak === OVERALL)),
      days: days.map((d) => ({
        day: d.day,
        xp: d.xp,
        actions: Object.values(d.counts ?? {}).reduce((n, c) => n + c, 0),
      })),
      history,
    };
  }

  /** Put a mistake right. Adds a line to the person's own history; nothing is rewritten. */
  async correct(
    ctx: TenantContext,
    tenantId: string,
    userId: string,
    body: unknown,
    ip: string | null,
  ) {
    await this.admins.assert(ctx, 'engagement.manage');
    const req = parse(CorrectStreakSchema, body);
    const { o, p } = await this.who(tenantId, userId);
    const today = localDayHour(new Date(), p.tz).day;
    const metadata: Record<string, unknown> = { tenantId, userId, reason: req.reason };
    if (req.streak) {
      const was = await this.streaks.correct(o, req.streak.id, req.streak.current, req.reason);
      metadata.streak = { id: req.streak.id, from: was, to: req.streak.current };
    }
    if (req.points && req.points > 0) {
      if (p.suspended)
        throw new AppError('CONFLICT', 'Rewards are paused for this person: allow them first');
      await this.streaks.giveXp(
        o,
        req.points,
        today,
        {
          key: `corr:${uuidv7()}`,
          category: 'bonus',
          title: 'Added by SampConnect',
          detail: req.reason,
          ref: null,
        },
        true,
      );
      metadata.points = req.points;
    } else if (req.points) {
      // Never below zero.
      const take = Math.min(-req.points, availablePoints(p));
      if (take > 0) {
        const t = this.db.for(tenantId);
        await t.reward_profiles.updateOne({ userId }, { $inc: { lapsed: take, v: 1 } });
        await t.reward_ledger.insertOne({
          ...ENGAGEMENT_LEDGER,
          userId,
          key: `corr:${uuidv7()}`,
          type: 'corrected',
          category: 'bonus',
          amount: take,
          wanted: null,
          status: 'completed',
          title: 'Corrected by SampConnect',
          detail: req.reason,
          reason: null,
          ref: null,
          day: today,
          at: new Date(),
        });
      }
      metadata.points = -take;
    }
    await this.streaks.ping(o);
    await this.done(ctx, ip, 'platform.engagement_corrected', metadata);
    return this.person(ctx, tenantId, userId);
  }

  /** Pause or allow rewards. Streaks go on; points stop and the person leaves the boards. */
  async suspend(
    ctx: TenantContext,
    tenantId: string,
    userId: string,
    body: unknown,
    ip: string | null,
  ) {
    await this.admins.assert(ctx, 'engagement.manage');
    const req = parse(SuspendRewardsSchema, body);
    const { o } = await this.who(tenantId, userId);
    await this.db.for(tenantId).reward_profiles.updateOne(
      { userId },
      req.suspended
        ? {
            $set: { suspended: { reason: req.reason, at: new Date(), by: ctx.userId } },
            $inc: { v: 1 },
          }
        : { $unset: { suspended: '' }, $inc: { v: 1 } },
    );
    await this.streaks.ping(o);
    await this.done(ctx, ip, 'platform.engagement_suspended', {
      tenantId,
      userId,
      suspended: req.suspended,
      reason: req.reason,
    });
    return this.person(ctx, tenantId, userId);
  }

  async decide(ctx: TenantContext, id: string, body: unknown, ip: string | null) {
    await this.admins.assert(ctx, 'engagement.manage');
    const req = parse(DecideRecoverySchema, body);
    const r = await this.db.streaksDue.streak_recoveries.findOne({ _id: id });
    if (!r) throw notFound('Request');
    if (r.status !== 'pending') throw new AppError('CONFLICT', 'Someone already decided this one');
    const o = { tenantId: r.tenantId, userId: r.userId };
    const note = req.note ?? null;
    if (req.approve)
      await this.streaks.recover(o, r.streak, 'approval', 0, { id, by: ctx.userId, note });
    else {
      const res = await this.db
        .for(r.tenantId)
        .streak_recoveries.updateOne(
          { _id: id, status: 'pending' },
          { $set: { status: 'declined', decidedAt: new Date(), decidedBy: ctx.userId, note } },
        );
      if (res.modifiedCount !== 1)
        throw new AppError('CONFLICT', 'Someone already decided this one');
      await this.streaks.ping(o);
    }
    await this.done(ctx, ip, 'platform.engagement_recovery', {
      tenantId: r.tenantId,
      userId: r.userId,
      streak: r.streak,
      length: r.length,
      approved: req.approve,
      note,
    });
    return this.view(ctx);
  }
}

/** Console → Streaks & rewards. */
@Controller('v1/platform/engagement')
@UseGuards(AuthGuard)
export class EngagementAdminController {
  constructor(private readonly svc: EngagementAdminService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  view(@Ctx() ctx: TenantContext) {
    return this.svc.view(ctx);
  }

  /** Where points came from: counting only. `days` missing means all time. */
  @Get('sources')
  @Header('Cache-Control', 'no-store')
  sources(@Ctx() ctx: TenantContext, @Query('days') days?: string) {
    const n = Number(days);
    return this.svc.sources(ctx, Number.isInteger(n) && n > 0 ? Math.min(n, 3650) : null);
  }

  @Put()
  set(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.svc.setConfig(ctx, body, req.ip ?? null);
  }

  @Post('protected')
  @HttpCode(200)
  protect(@Ctx() ctx: TenantContext, @Body() body: unknown, @Req() req: Request) {
    return this.svc.protect(ctx, body, req.ip ?? null);
  }

  @Delete('protected/:id')
  unprotect(@Ctx() ctx: TenantContext, @Param('id') id: string, @Req() req: Request) {
    return this.svc.unprotect(ctx, id, req.ip ?? null);
  }

  @Post('recoveries/:id')
  @HttpCode(200)
  decide(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.svc.decide(ctx, id, body, req.ip ?? null);
  }

  @Get('reports')
  @Header('Cache-Control', 'no-store')
  reports(@Ctx() ctx: TenantContext) {
    return this.svc.reports(ctx);
  }

  @Post('reports/:id')
  @HttpCode(200)
  decideReport(
    @Ctx() ctx: TenantContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.svc.decideReport(ctx, id, body, req.ip ?? null);
  }

  @Get('people')
  @Header('Cache-Control', 'no-store')
  people(@Ctx() ctx: TenantContext, @Query('q') q?: string) {
    return this.svc.people(ctx, String(q ?? ''));
  }

  @Get('people/:tenantId/:userId')
  @Header('Cache-Control', 'no-store')
  person(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
  ) {
    return this.svc.person(ctx, tenantId, userId);
  }

  @Post('people/:tenantId/:userId/correct')
  @HttpCode(200)
  correct(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.svc.correct(ctx, tenantId, userId, body, req.ip ?? null);
  }

  @Post('people/:tenantId/:userId/suspend')
  @HttpCode(200)
  suspend(
    @Ctx() ctx: TenantContext,
    @Param('tenantId') tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.svc.suspend(ctx, tenantId, userId, body, req.ip ?? null);
  }
}
