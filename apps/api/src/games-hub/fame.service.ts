import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import {
  DEFAULT_FAME_SETTINGS,
  FameSettingsSchema,
  GamePrefsSchema,
  GamesSettingsSchema,
  ShowcaseSchema,
  hubGameTitle,
  mysteryOdds,
  mysteryPick,
  seasonLabel,
  tenantCan,
  type FameRow,
  type FameSettings,
  type GamesFeedItem,
  type HallOfFameView,
  type MysteryView,
  type TrophyRoomView,
  type TrophyView,
  lockFame,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { EngagementService } from '../streaks/engagement.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import type { OpenRules } from './tournaments.service.js';
import { CompetitionService } from './competition.service.js';
import { startOfWeek } from './periods.js';

const DAY_MS = 86_400_000;
const FEED_DAYS = 14;
const HOF_TTL_S = 60;
const MEDALS = ['🥇', '🥈', '🥉'];

/**
 * Trophy room, weekly mystery box, games feed with cheers and the Hall of Fame
 * (docs/game-fame.md). Read from verified results; light on the server (indexed reads, small
 * limits, Redis-cached Hall of Fame).
 */
@Injectable()
export class FameService {
  /** Set by OpenCupsService. */
  open: Pick<OpenRules, 'names'> | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly competition: CompetitionService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly audit: AuditService,
    private readonly engagement: EngagementService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  // ---------------------------------------------------------------- settings

  private isAdmin(ctx: TenantContext) {
    return tenantCan(ctx, 'tenant.manage');
  }

  async settings(tenantId: string): Promise<FameSettings> {
    const s = await this.db
      .for(tenantId)
      .tenant_settings.findOne({}, { projection: { gameFame: 1, games: 1 } });
    const cur = lockFame(
      (s?.gameFame && FameSettingsSchema.safeParse(s.gameFame).data) || DEFAULT_FAME_SETTINGS,
    );
    const games = s?.games ? GamesSettingsSchema.safeParse(s.games).data : null;
    return games && !games.enabled
      ? {
          trophyRoom: false,
          feed: false,
          cheers: false,
          hallOfFame: false,
          mystery: { ...cur.mystery, enabled: false },
        }
      : cur;
  }

  async adminView(ctx: TenantContext) {
    if (!this.isAdmin(ctx)) throw forbidden('Only the workspace owner can change these rules');
    const t = this.db.for(ctx.tenantId);
    const [cur, history] = await Promise.all([
      t.tenant_settings.findOne({}, { projection: { gameFame: 1, gameFameVersion: 1 } }),
      t.game_config_versions.find({ area: 'fame' }, { sort: { version: -1 }, limit: 20 }).toArray(),
    ]);
    const names = await this.competition.names(
      ctx.tenantId,
      history.map((h) => h.by),
    );
    return {
      settings: cur?.gameFame
        ? (FameSettingsSchema.safeParse(cur.gameFame).data ?? DEFAULT_FAME_SETTINGS)
        : DEFAULT_FAME_SETTINGS,
      version: cur?.gameFameVersion ?? 0,
      history: history.map((h) => ({
        version: h.version,
        by: names.get(h.by) ?? 'Someone',
        at: h.at.toISOString(),
      })),
    };
  }

  async setSettings(ctx: TenantContext, body: unknown) {
    if (!this.isAdmin(ctx)) throw forbidden('Only the workspace owner can change these rules');
    const next = lockFame(parse(FameSettingsSchema, body));
    const t = this.db.for(ctx.tenantId);
    const cur = await t.tenant_settings.findOne(
      {},
      { projection: { gameFame: 1, gameFameVersion: 1 } },
    );
    const before = (cur?.gameFame ?? DEFAULT_FAME_SETTINGS) as Record<string, unknown>;
    const version = (cur?.gameFameVersion ?? 0) + 1;
    const now = new Date();
    try {
      await t.game_config_versions.insertOne({
        area: 'fame',
        version,
        config: next,
        by: ctx.userId,
        at: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        throw new AppError(
          'CONFLICT',
          'Someone else saved these rules just now. Reload and try again',
        );
      throw e;
    }
    await t.tenant_settings.updateOne(
      {},
      { $set: { gameFame: next, gameFameVersion: version, updatedAt: now } },
      { upsert: true },
    );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'games.fame_rules_changed',
      target: { type: 'game_config', id: `fame:${version}` },
      metadata: {
        version,
        fields: Object.keys(next).filter(
          (k) => JSON.stringify(before[k]) !== JSON.stringify((next as Record<string, unknown>)[k]),
        ),
      },
    });
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'settings' });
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

  /** People who hide themselves from leaderboards (their items stay private). */
  async hiddenPeople(tenantId: string): Promise<Set<string>> {
    const rows = await this.db
      .for(tenantId)
      .game_prefs.find({ 'prefs.leaderboards': false }, { projection: { userId: 1 } })
      .toArray();
    return new Set(rows.map((r) => r.userId));
  }

  // ---------------------------------------------------------------- trophy room

  async trophies(ctx: TenantContext, userIdRaw: string): Promise<TrophyRoomView> {
    const s = await this.settings(ctx.tenantId);
    if (!s.trophyRoom) throw forbidden('The trophy room is switched off in this workspace');
    const userId = userIdRaw === 'me' ? ctx.userId : userIdRaw;
    const t = this.db.for(ctx.tenantId);
    const user = await t.users.findOne({ _id: userId }, { projection: { _id: 1 } });
    if (!user) throw notFound('That person isn’t in this workspace');
    const names = await this.names(ctx.tenantId, [userId]);
    const mine = userId === ctx.userId;
    const empty = { gold: 0, silver: 0, bronze: 0, battles: 0, challenges: 0, achievements: 0 };
    const hidden = !mine && (await this.hiddenPeople(ctx.tenantId)).has(userId);
    if (hidden)
      return {
        userId,
        name: names.get(userId) ?? 'Player',
        hidden: true,
        mine,
        counts: empty,
        showcase: [],
        trophies: [],
        records: [],
      };
    const [tournaments, seasons, battles, challenges, achievements, records, prefs] =
      await Promise.all([
        t.game_tournaments
          .find(
            { status: 'finished', 'podium.userId': userId },
            { projection: { name: 1, game: 1, podium: 1, finishedAt: 1 }, limit: 100 },
          )
          .toArray(),
        t.game_seasons
          .find({ status: 'settled', 'results.userId': userId }, { limit: 50 })
          .toArray(),
        t.game_battles
          .find(
            { status: 'finished', 'result.lines': { $elemMatch: { userId, result: 'win' } } },
            { limit: 100, sort: { settledAt: -1 } },
          )
          .toArray(),
        t.game_matches.countDocuments({
          counts: true,
          lines: { $elemMatch: { userId, result: 'win' } },
        }),
        t.game_achievements.find({ userId }, { sort: { at: -1 }, limit: 200 }).toArray(),
        t.game_scores
          .aggregate<{ _id: string; best: number; at: Date }>([
            { $match: { userId } },
            { $sort: { points: -1, at: 1 } },
            { $group: { _id: '$game', best: { $first: '$points' }, at: { $first: '$at' } } },
            { $sort: { best: -1 } },
            { $limit: 8 },
          ])
          .toArray(),
        t.game_prefs.findOne({ userId }, { projection: { showcase: 1 } }),
      ]);
    const teamIds = [...new Set(battles.flatMap((b) => [b.fromTeamId, b.toTeamId]))];
    const teams = new Map(
      (
        await t.game_teams
          .find({ _id: { $in: teamIds } }, { projection: { name: 1, emoji: 1 } })
          .toArray()
      ).map((x) => [x._id, x]),
    );
    const list: TrophyView[] = [];
    for (const x of tournaments) {
      const p = x.podium.find((q) => q.userId === userId)!;
      list.push({
        id: `tournament:${x._id}`,
        kind: 'tournament',
        emoji: MEDALS[p.place - 1]!,
        title: p.place === 1 ? `Won ${x.name}` : `Place ${p.place} in ${x.name}`,
        detail: `${hubGameTitle(x.game)} tournament${p.prize ? ` · +${p.prize} SC` : ''}`,
        place: p.place,
        at: (x.finishedAt ?? new Date(0)).toISOString(),
      });
    }
    for (const x of seasons) {
      const r = x.results.find((q) => q.userId === userId)!;
      list.push({
        id: `season:${x.key}`,
        kind: 'season',
        emoji: MEDALS[r.place - 1]!,
        title: `${seasonLabel(x.key)}: place ${r.place}`,
        detail: `${r.points} SC${r.prize ? ` · +${r.prize} SC` : ''}`,
        place: r.place,
        at: (x.settledAt ?? new Date(0)).toISOString(),
      });
    }
    for (const b of battles) {
      const mineSide = b.fromMembers.includes(userId) ? b.fromTeamId : b.toTeamId;
      const other = mineSide === b.fromTeamId ? b.toTeamId : b.fromTeamId;
      const a = teams.get(mineSide);
      const o = teams.get(other);
      list.push({
        id: `battle:${b._id}`,
        kind: 'battle',
        emoji: '⚔️',
        title: `${a?.emoji ?? ''} ${a?.name ?? 'Your team'} beat ${o?.name ?? 'a team'}`.trim(),
        detail: `Team battle ${b.result?.from ?? 0}–${b.result?.to ?? 0}`,
        place: null,
        at: (b.settledAt ?? b.endsAt ?? new Date(0)).toISOString(),
      });
    }
    for (const a of achievements) {
      const def = this.engagement.achievement(a.achievementId);
      if (!def) continue;
      list.push({
        id: `achievement:${a.achievementId}`,
        kind: 'achievement',
        emoji: def.emoji,
        title: def.title,
        detail: def.description,
        place: null,
        at: a.at.toISOString(),
      });
    }
    list.sort((a, b) => b.at.localeCompare(a.at));
    const pins = (prefs?.showcase ?? []).filter((id) => list.some((x) => x.id === id));
    const counts = {
      gold: list.filter((x) => x.place === 1).length,
      silver: list.filter((x) => x.place === 2).length,
      bronze: list.filter((x) => x.place === 3).length,
      battles: battles.length,
      challenges,
      achievements: achievements.length,
    };
    return {
      userId,
      name: names.get(userId) ?? 'Player',
      hidden: false,
      mine,
      counts,
      showcase: pins.map((id) => list.find((x) => x.id === id)!),
      trophies: list,
      records: records.map((r) => ({ game: r._id, best: r.best, at: r.at.toISOString() })),
    };
  }

  async setShowcase(ctx: TenantContext, body: unknown) {
    const { ids } = parse(ShowcaseSchema, body);
    const room = await this.trophies(ctx, 'me');
    const valid = [...new Set(ids)].filter((id) => room.trophies.some((x) => x.id === id));
    await this.db.for(ctx.tenantId).game_prefs.updateOne(
      { userId: ctx.userId },
      {
        $set: { showcase: valid, updatedAt: new Date() },
        $setOnInsert: { prefs: GamePrefsSchema.parse({}) },
      },
      { upsert: true },
    );
    this.realtime.toUsers(ctx.tenantId, [ctx.userId], 'games:changed', { scope: 'me' });
    return this.trophies(ctx, 'me');
  }

  // ---------------------------------------------------------------- mystery box

  private async daysPlayed(tenantId: string, userId: string, from: Date, to: Date) {
    const rows = await this.db
      .for(tenantId)
      .game_scores.aggregate<{ _id: string }>([
        { $match: { userId, at: { $gte: from, $lt: to }, real: { $ne: false } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at' } } } },
      ])
      .toArray();
    return rows.length;
  }

  async mystery(ctx: TenantContext, now = new Date()): Promise<MysteryView> {
    const s = await this.settings(ctx.tenantId);
    const start = startOfWeek(now);
    const end = new Date(start.getTime() + 7 * DAY_MS);
    const week = start.toISOString().slice(0, 10);
    const [days, opened] = await Promise.all([
      this.daysPlayed(ctx.tenantId, ctx.userId, start, end),
      this.db
        .for(ctx.tenantId)
        .reward_ledger.findOne({ userId: ctx.userId, key: `mystery:${week}` }),
    ]);
    const pick = mysteryPick(`${ctx.tenantId}:${ctx.userId}:${week}`);
    const points = Math.round((pick.points * s.mystery.percent) / 100);
    return {
      enabled: s.mystery.enabled,
      week,
      daysPlayed: days,
      daysNeeded: s.mystery.days,
      status: opened ? 'opened' : days >= s.mystery.days ? 'ready' : 'locked',
      reward: opened ? { points: opened.amount, label: pick.label, emoji: pick.emoji } : null,
      endsAt: end.toISOString(),
      odds: mysteryOdds(s.mystery.percent),
    };
  }

  async openMystery(ctx: TenantContext, now = new Date()) {
    const s = await this.settings(ctx.tenantId);
    if (!s.mystery.enabled) throw forbidden('Mystery boxes are switched off in this workspace');
    const v = await this.mystery(ctx, now);
    if (v.status === 'opened') return v;
    if (v.status === 'locked')
      throw new AppError(
        'VALIDATION_FAILED',
        `Play on ${v.daysNeeded - v.daysPlayed} more day${v.daysNeeded - v.daysPlayed === 1 ? '' : 's'} this week to unlock it`,
      );
    const pick = mysteryPick(`${ctx.tenantId}:${ctx.userId}:${v.week}`);
    const points = Math.round((pick.points * s.mystery.percent) / 100);
    const owner = await this.streaks.ownerOf(ctx.tenantId, ctx.userId);
    if (points > 0)
      await this.streaks.giveXp(
        owner,
        points,
        now.toISOString().slice(0, 10),
        {
          key: `mystery:${v.week}`,
          category: 'game',
          title: `${pick.emoji} Mystery box: ${pick.label}`,
          detail: `Weekly box for playing ${v.daysPlayed} days. Odds are published in Games → Trophies.`,
          ref: { kind: 'game', id: `mystery:${v.week}` },
        },
        true,
      );
    this.realtime.toUsers(ctx.tenantId, [ctx.userId], 'games:changed', { scope: 'me' });
    const after = await this.mystery(ctx, now);
    // Nothing to pay (0%): still show what was in the box.
    return after.status === 'opened'
      ? after
      : {
          ...after,
          status: 'opened' as const,
          reward: { points, label: pick.label, emoji: pick.emoji },
        };
  }

  // ---------------------------------------------------------------- feed

  async feed(ctx: TenantContext, now = new Date()): Promise<{ items: GamesFeedItem[] }> {
    const s = await this.settings(ctx.tenantId);
    if (!s.feed) return { items: [] };
    const t = this.db.for(ctx.tenantId);
    const since = new Date(now.getTime() - FEED_DAYS * DAY_MS);
    const [tournaments, seasons, battles, achievements, hidden] = await Promise.all([
      t.game_tournaments
        .find(
          { status: 'finished', finishedAt: { $gte: since } },
          { limit: 20, sort: { finishedAt: -1 } },
        )
        .toArray(),
      t.game_seasons
        .find({ status: 'settled', settledAt: { $gte: since } }, { limit: 4 })
        .toArray(),
      t.game_battles
        .find(
          { status: 'finished', settledAt: { $gte: since }, 'result.winner': { $ne: null } },
          { limit: 20, sort: { settledAt: -1 } },
        )
        .toArray(),
      t.game_achievements.find({ at: { $gte: since } }, { limit: 30, sort: { at: -1 } }).toArray(),
      this.hiddenPeople(ctx.tenantId),
    ]);
    const teamIds = [...new Set(battles.flatMap((b) => [b.fromTeamId, b.toTeamId]))];
    const teams = new Map(
      (
        await t.game_teams
          .find({ _id: { $in: teamIds } }, { projection: { name: 1, emoji: 1 } })
          .toArray()
      ).map((x) => [x._id, x]),
    );
    const people = [
      ...tournaments.flatMap((x) => x.podium.map((p) => p.userId)),
      ...seasons.flatMap((x) => x.results.map((r) => r.userId)),
      ...achievements.map((a) => a.userId),
    ];
    // The names stand inside sentences here, so nothing can hide them later on.
    const names =
      (await this.open?.names(ctx.tenantId, people)) ?? (await this.names(ctx.tenantId, people));
    const nm = (u: string) => (u === ctx.userId ? 'You' : (names.get(u) ?? 'Someone'));
    const ok = (u: string) => u === ctx.userId || !hidden.has(u);
    const raw: Omit<GamesFeedItem, 'cheers' | 'cheered' | 'canCheer'>[] = [];
    for (const x of tournaments) {
      const w = x.podium[0];
      if (!w || !ok(w.userId)) continue;
      raw.push({
        id: `tournament:${x._id}`,
        kind: 'tournament',
        at: (x.finishedAt ?? now).toISOString(),
        userId: w.userId,
        emoji: '🏆',
        text: `${nm(w.userId)} won ${x.name} (${hubGameTitle(x.game)})`,
      });
    }
    for (const x of seasons) {
      const w = x.results[0];
      if (!w || !ok(w.userId)) continue;
      raw.push({
        id: `season:${x.key}`,
        kind: 'season',
        at: (x.settledAt ?? now).toISOString(),
        userId: w.userId,
        emoji: '👑',
        text: `${nm(w.userId)} ${w.userId === ctx.userId ? 'are' : 'is'} the champion of ${seasonLabel(x.key)} with ${w.points} SC`,
      });
    }
    for (const b of battles) {
      const win = teams.get(b.result!.winner!);
      const lose = teams.get(b.result!.winner === b.fromTeamId ? b.toTeamId : b.fromTeamId);
      const [ws, ls] =
        b.result!.winner === b.fromTeamId
          ? [b.result!.from, b.result!.to]
          : [b.result!.to, b.result!.from];
      raw.push({
        id: `battle:${b._id}`,
        kind: 'battle',
        at: (b.settledAt ?? now).toISOString(),
        userId: null,
        emoji: '⚔️',
        text: `${win?.emoji ?? ''} ${win?.name ?? 'A team'} beat ${lose?.name ?? 'a team'} ${ws}–${ls}`.trim(),
      });
    }
    for (const a of achievements) {
      const def = this.engagement.achievement(a.achievementId);
      if (!def || !ok(a.userId)) continue;
      raw.push({
        id: `achievement:${a._id}`,
        kind: 'achievement',
        at: a.at.toISOString(),
        userId: a.userId,
        emoji: def.emoji,
        text: `${nm(a.userId)} unlocked ${def.title}`,
      });
    }
    raw.sort((a, b) => b.at.localeCompare(a.at));
    const items = raw.slice(0, 40);
    const cheers = await t.game_cheers
      .aggregate<{ _id: string; n: number; mine: number }>([
        { $match: { itemId: { $in: items.map((i) => i.id) } } },
        {
          $group: {
            _id: '$itemId',
            n: { $sum: 1 },
            mine: { $sum: { $cond: [{ $eq: ['$userId', ctx.userId] }, 1, 0] } },
          },
        },
      ])
      .toArray();
    const cm = new Map(cheers.map((c) => [c._id, c]));
    return {
      items: items.map((i) => ({
        ...i,
        cheers: cm.get(i.id)?.n ?? 0,
        cheered: (cm.get(i.id)?.mine ?? 0) > 0,
        canCheer: s.cheers && i.userId !== ctx.userId,
      })),
    };
  }

  /** Cheer (or un-cheer) a feed item. The person it's about hears about the first cheer from you. */
  async cheer(ctx: TenantContext, itemId: string) {
    const s = await this.settings(ctx.tenantId);
    if (!s.cheers) throw forbidden('Cheers are switched off in this workspace');
    const { items } = await this.feed(ctx);
    const item = items.find((i) => i.id === itemId);
    if (!item) throw notFound('That moment isn’t in the feed any more');
    if (item.userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can’t cheer yourself');
    const t = this.db.for(ctx.tenantId);
    let on = true;
    try {
      await t.game_cheers.insertOne({
        itemId,
        userId: ctx.userId,
        toUserId: item.userId,
        at: new Date(),
      } as never);
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      await t.game_cheers.deleteMany({ itemId, userId: ctx.userId });
      on = false;
    }
    if (on && item.userId) {
      const me = (await this.names(ctx.tenantId, [ctx.userId])).get(ctx.userId) ?? 'Someone';
      await this.notifications.notifyGame(ctx.tenantId, [item.userId], {
        pref: 'cheerAlerts',
        kind: 'game_achievement',
        roomId: `cheer:${itemId}:${ctx.userId}`,
        actorId: ctx.userId,
        title: `👏 ${me} cheered for you`,
        preview: item.text.replace(/^You /, ''),
        push: false,
        done: 'Seen',
      });
    }
    void this.redis.del(`ghof:${ctx.tenantId}`).catch(() => undefined);
    this.realtime.toTenant(ctx.tenantId, 'games:changed', { scope: 'tournaments' });
    return { cheered: on, cheers: await t.game_cheers.countDocuments({ itemId }) };
  }

  // ---------------------------------------------------------------- Hall of Fame

  async hallOfFame(ctx: TenantContext): Promise<HallOfFameView> {
    const s = await this.settings(ctx.tenantId);
    if (!s.hallOfFame) throw forbidden('The Hall of Fame is switched off in this workspace');
    const key = `ghof:${ctx.tenantId}`;
    const cached = await this.redis.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as HallOfFameView;
    const t = this.db.for(ctx.tenantId);
    const hidden = await this.hiddenPeople(ctx.tenantId);
    const notHidden = { $nin: [...hidden] };
    const [seasons, tournaments, points, streaks, achievers, cheered, teams] = await Promise.all([
      t.game_seasons.find({ status: 'settled' }, { sort: { settledAt: -1 }, limit: 12 }).toArray(),
      t.game_tournaments
        .aggregate<{ _id: string; value: number }>([
          { $match: { status: 'finished' } },
          { $unwind: '$podium' },
          { $match: { 'podium.place': 1, 'podium.userId': notHidden } },
          { $group: { _id: '$podium.userId', value: { $sum: 1 } } },
          { $sort: { value: -1, _id: 1 } },
          { $limit: 10 },
        ])
        .toArray(),
      t.game_scores
        .aggregate<{ _id: string; value: number }>([
          { $match: { hidden: { $ne: true }, userId: notHidden } },
          { $group: { _id: '$userId', value: { $sum: '$points' } } },
          { $sort: { value: -1, _id: 1 } },
          { $limit: 10 },
        ])
        .toArray(),
      t.game_scores
        .aggregate<{ _id: string; value: number }>([
          { $match: { run: { $gte: 2 }, hidden: { $ne: true }, userId: notHidden } },
          { $group: { _id: '$userId', value: { $max: '$run' } } },
          { $sort: { value: -1, _id: 1 } },
          { $limit: 10 },
        ])
        .toArray(),
      t.game_achievements
        .aggregate<{ _id: string; value: number }>([
          { $match: { userId: notHidden } },
          { $group: { _id: '$userId', value: { $sum: 1 } } },
          { $sort: { value: -1, _id: 1 } },
          { $limit: 10 },
        ])
        .toArray(),
      t.game_cheers
        .aggregate<{ _id: string; value: number }>([
          { $match: { toUserId: { $ne: null, ...notHidden } } },
          { $group: { _id: '$toUserId', value: { $sum: 1 } } },
          { $sort: { value: -1, _id: 1 } },
          { $limit: 10 },
        ])
        .toArray(),
      t.game_teams
        .find(
          { archivedAt: null, 'battles.wins': { $gt: 0 } },
          { sort: { 'battles.wins': -1, 'battles.bestRun': -1 }, limit: 5 },
        )
        .toArray(),
    ]);
    const ids = [
      ...seasons.flatMap((x) => x.results.map((r) => r.userId)),
      ...[tournaments, points, streaks, achievers, cheered].flatMap((l) => l.map((r) => r._id)),
    ];
    const names = await this.names(ctx.tenantId, ids);
    const rows = (l: { _id: string; value: number }[]): FameRow[] =>
      l.map((r) => ({ userId: r._id, name: names.get(r._id) ?? 'Player', value: r.value }));
    const view: HallOfFameView = {
      seasons: seasons.map((x) => ({
        key: x.key,
        label: seasonLabel(x.key),
        champions: x.results
          .filter((r) => !hidden.has(r.userId))
          .map((r) => ({
            place: r.place,
            userId: r.userId,
            name: names.get(r.userId) ?? 'Player',
            points: r.points,
          })),
      })),
      tournaments: rows(tournaments),
      points: rows(points),
      winStreaks: rows(streaks),
      achievers: rows(achievers),
      cheered: rows(cheered),
      teams: teams.map((x) => ({
        teamId: x._id,
        name: x.name,
        emoji: x.emoji,
        color: x.color,
        wins: x.battles.wins,
        bestRun: x.battles.bestRun,
      })),
    };
    void this.redis.set(key, JSON.stringify(view), 'EX', HOF_TTL_S).catch(() => undefined);
    return view;
  }
}
