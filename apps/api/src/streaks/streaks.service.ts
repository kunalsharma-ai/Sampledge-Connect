import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import {
  DEFAULT_STREAK_PREFS,
  EMPTY_STREAK,
  FRIEND_MILESTONES,
  HUB_GAME_BY_ID,
  brainGame,
  LEVEL_TIERS,
  MAX_BREAK_DAYS,
  RESTORE_NEEDS,
  RESTORE_WINDOW_DAYS,
  STREAK_INFO,
  STREAK_KINDS,
  STREAK_MILESTONES,
  ShareStreakSchema,
  EquipLockerSchema,
  lockerFor,
  type LockerView,
  communityChallenge,
  type CommunityChallenge,
  shareText,
  StartBreakSchema,
  StreakKindSchema,
  StreakLeaderboardQuerySchema,
  BADGE_POINTS,
  REFERRAL_POINTS,
  WEEKLY_BONUS_DAYS,
  WEEKLY_BONUS_POINTS,
  weekOf,
  type RewardCategory,
  type RewardRef,
  UpdateStreakPrefsSchema,
  XP_DAILY_CAP,
  XP_RULES,
  addDays,
  applyStreakDay,
  badgeInfo,
  dayDiff,
  friendStatus,
  levelFor,
  localDayHour,
  lookAt,
  milestoneBonus,
  nextMilestone,
  periodKey,
  restoreStreak,
  safeTimeZone,
  streakDayFor,
  tierFor,
  xpProgress,
  type ActivityDay,
  type BreakWindow,
  type DailyMission,
  type EarnedBadge,
  type FriendStreakView,
  type StreakBoard,
  type NotificationKind,
  type PublicStreaks,
  type StreakCelebration,
  type StreakKind,
  type StreakLeaderboard,
  type StreakLeaderboardRow,
  type StreakPrefs,
  type StreakState,
  type StreakView,
  type StreaksOverview,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  ConversationDoc,
  FriendStreakDoc,
  GameScoreDoc,
  MessageDoc,
  RewardLedgerDoc,
  RewardProfileDoc,
  StreakDoc,
} from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { InsightsService } from '../insights/insights.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService, toNotification } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { runJob } from '../health/jobs.js';

/** Who streaks belong to: the network identity when linked, else the work account. */
export interface Owner {
  tenantId: string;
  userId: string;
}
const ownerKey = (o: Owner) => `${o.tenantId}:${o.userId}`;

const SWEEP_MS = 5 * 60_000;
const OWNER_TTL_MS = 10 * 60_000;
const LB_TTL_S = 40 * 86_400;
const MIN_COMMUNITY_CHARS = 15;
const MIN_STATUS_CHARS = 10;

/** What a qualifying action gives. */
interface Activity {
  kind: StreakKind;
  /** Unique per action (the same key never counts twice). */
  key: string;
  xp: number;
  at?: Date;
  /** Leaderboard points (besides XP). */
  board?: { board: StreakBoard; points: number };
  /** Rewards history line (defaults per kind). */
  title?: string;
  detail?: string;
  ref?: RewardRef;
  /** Game rewards: the activity's points use this daily game cap, not the XP cap. */
  gameCap?: number;
}

/** Where a credit comes from: one rewards history row (docs/streaks.md → Rewards wallet). */
export interface XpSource {
  /** Unique per person: the same credit is never written or paid twice. */
  key: string;
  category: RewardCategory;
  title: string;
  detail: string;
  ref: RewardRef | null;
}

const ACTIVITY_TITLE: Record<StreakKind, string> = {
  status: 'Shared a status',
  content: 'Published a post',
  games: 'Finished a game',
  learning: 'Daily challenge or quiz done',
  engagement: 'Commented or replied',
  community: 'Took part in a community',
  login: 'Daily check-in',
};
const OVER_CAP = `Over today’s ${XP_DAILY_CAP}-point cap, so not credited. The cap resets at midnight in your time zone.`;

/**
 * Streaks, XP and rewards (docs/streaks.md). Everything is counted here from what the server
 * saw: features call `track*` after their own action is committed, and nothing here may fail
 * that action. Each action writes a mark (unique key), one streak record and one profile
 * record; leaderboards are Redis sorted sets. Reminder sweeps read only what is due.
 */
@Injectable()
export class StreaksService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Streaks');
  private readonly owners = new Map<string, { o: Owner; at: number }>();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    insights: InsightsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    // Comments and replies on other people's things count towards Community spirit.
    insights.onRecorded((events) => {
      for (const e of events) {
        if (!e.actorId || e.actorId === e.ownerId) continue;
        if (!['post.comment', 'post.reply', 'status.comment', 'status.reply'].includes(e.kind))
          continue;
        void this.keep(
          this.network
            .id()
            .then((net) =>
              this.trackEngagement(net, e.actorId!, `${e.subjectType}:${e.subjectId}`),
            ),
        ).catch(() => undefined);
      }
    });
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    this.timer = setInterval(() => void runJob('streaks.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * Hooks run after the request that caused them has answered. Shutdown waits (briefly) for
   * the ones still running, so they never touch Redis or Mongo after those have closed.
   */
  /** Extra sweep work (the rewards wallet's reconcile), set by RewardsService. */
  afterSweep: ((now: Date) => Promise<number>) | null = null;
  private readonly running = new Set<Promise<unknown>>();
  private keep<T>(p: Promise<T>): Promise<T> {
    this.running.add(p);
    void p.finally(() => this.running.delete(p)).catch(() => undefined);
    return p;
  }
  async beforeApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    await Promise.race([
      Promise.allSettled([...this.running]),
      new Promise((r) => setTimeout(r, 5000).unref()),
    ]);
  }

  trackStatus(...a: Parameters<StreaksService['trackStatusNow']>) {
    return this.keep(this.trackStatusNow(...a));
  }
  trackContent(...a: Parameters<StreaksService['trackContentNow']>) {
    return this.keep(this.trackContentNow(...a));
  }
  trackEngagement(...a: Parameters<StreaksService['trackEngagementNow']>) {
    return this.keep(this.trackEngagementNow(...a));
  }
  trackGame(...a: Parameters<StreaksService['trackGameNow']>) {
    return this.keep(this.trackGameNow(...a));
  }
  onMessage(...a: Parameters<StreaksService['onMessageNow']>) {
    return this.keep(this.onMessageNow(...a));
  }

  // ─── identity ───────────────────────────────────────────────────────────────

  /** The streak owner for an account (cached for a few minutes). */
  async ownerOf(tenantId: string, userId: string): Promise<Owner> {
    const k = `${tenantId}:${userId}`;
    const hit = this.owners.get(k);
    if (hit && Date.now() - hit.at < OWNER_TTL_MS) return hit.o;
    let o: Owner = { tenantId, userId };
    if (!(await this.network.isNetwork(tenantId))) {
      const net = await this.network.scoped();
      const p = await net.network_profiles.findOne(
        { homeTenantId: tenantId, homeUserId: userId },
        { projection: { userId: 1, suspendedAt: 1 } },
      );
      if (p && !p.suspendedAt) o = { tenantId: await this.network.id(), userId: p.userId };
    }
    if (this.owners.size > 5000) this.owners.clear();
    this.owners.set(k, { o, at: Date.now() });
    return o;
  }

  /** Accounts that should hear about an owner's changes (the network id and its work login). */
  private async accountsOf(o: Owner): Promise<Owner[]> {
    const out = [o];
    if (await this.network.isNetwork(o.tenantId)) {
      const net = await this.network.scoped();
      const p = await net.network_profiles.findOne(
        { userId: o.userId },
        { projection: { homeTenantId: 1, homeUserId: 1 } },
      );
      if (p?.homeTenantId && p.homeUserId)
        out.push({ tenantId: p.homeTenantId, userId: p.homeUserId });
    }
    return out;
  }

  async ping(o: Owner) {
    for (const a of await this.accountsOf(o))
      this.realtime.toUser(a.tenantId, a.userId, 'streaks:changed', { scope: 'me' });
  }

  async tzFor(tenantId: string, userId: string): Promise<string> {
    const u = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { timeZone: 1, detectedTimeZone: 1 } });
    return safeTimeZone(u?.timeZone || u?.detectedTimeZone || null);
  }

  // ─── profile ─────────────────────────────────────────────────────────────────

  async profile(o: Owner, tz?: string): Promise<RewardProfileDoc> {
    const t = this.db.for(o.tenantId);
    const found = await t.reward_profiles.findOne({ userId: o.userId });
    if (found) {
      if (tz && found.tz !== tz) {
        await t.reward_profiles.updateOne({ _id: found._id }, { $set: { tz } });
        found.tz = tz;
      }
      return found;
    }
    try {
      return await t.reward_profiles.insertOne({
        userId: o.userId,
        xp: 0,
        xpDay: null,
        xpToday: 0,
        level: 1,
        badges: [],
        prefs: {},
        tz: tz ?? 'UTC',
        breakFrom: null,
        breakUntil: null,
        breakNextAllowed: null,
        winRun: 0,
        bestWinRun: 0,
        celebrations: [],
        nextReminderAt: null,
        v: 0,
        updatedAt: new Date(),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        return (await t.reward_profiles.findOne({ userId: o.userId }))!;
      throw e;
    }
  }

  prefsOf(p: Pick<RewardProfileDoc, 'prefs'>): StreakPrefs {
    return { ...DEFAULT_STREAK_PREFS, ...p.prefs };
  }

  breakOf(p: RewardProfileDoc): BreakWindow | null {
    return p.breakFrom && p.breakUntil ? { from: p.breakFrom, until: p.breakUntil } : null;
  }

  /**
   * Change the profile with a version check (retried). `fn` returns the $set fields and side
   * effects to run once the write went in.
   */
  async updateProfile(
    o: Owner,
    fn: (
      p: RewardProfileDoc,
    ) => { set: Partial<RewardProfileDoc>; after?: () => Promise<void> } | null,
  ) {
    const t = this.db.for(o.tenantId);
    for (let i = 0; i < 5; i++) {
      const p = await this.profile(o);
      const r = fn(p);
      if (!r) return p;
      const res = await t.reward_profiles.updateOne(
        { _id: p._id, v: p.v },
        { $set: { ...r.set, v: p.v + 1, updatedAt: new Date() } },
      );
      if (res.modifiedCount === 1) {
        await r.after?.();
        return { ...p, ...r.set, v: p.v + 1 } as RewardProfileDoc;
      }
    }
    this.log.warn(`profile update gave up for ${ownerKey(o)}`);
    return null;
  }

  // ─── XP, badges, celebrations ────────────────────────────────────────────────

  /**
   * Give XP (capped per local day unless `bonus`), level up, leaderboards. Writes the rewards
   * history row first (unique key: a repeat is a no-op), then credits the profile, which
   * remembers the key so a retried credit never pays twice. Returns the points credited.
   */
  async giveXp(
    o: Owner,
    amount: number,
    day: string,
    src: XpSource,
    bonus = false,
    gameCap: number | null = null,
  ) {
    if (amount <= 0) return 0;
    let row: RewardLedgerDoc;
    try {
      row = await this.db.for(o.tenantId).reward_ledger.insertOne({
        userId: o.userId,
        key: src.key,
        type: 'earned',
        category: src.category,
        amount,
        wanted: amount,
        status: 'pending',
        title: src.title,
        detail: src.detail,
        reason: 'Being credited to your balance.',
        ref: src.ref,
        uncapped: bonus,
        gameCap,
        day,
        at: new Date(),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return 0; // already credited
      throw e;
    }
    return this.creditRow(o, row);
  }

  /** Credit a pending history row (also used to finish rows a crash left pending). */
  async creditRow(o: Owner, row: RewardLedgerDoc): Promise<number> {
    const wanted = row.wanted ?? row.amount;
    const day = row.day;
    let granted = 0;
    let already = false;
    let levelUp: number | null = null;
    await this.updateProfile(o, (p) => {
      if (p.recentKeys?.includes(row.key)) {
        already = true;
        return null;
      }
      const today = p.xpDay === day ? p.xpToday : 0;
      const gameToday = p.gameDay === day ? (p.gameToday ?? 0) : 0;
      granted = row.gameCap
        ? Math.max(0, Math.min(wanted, row.gameCap - gameToday))
        : row.uncapped
          ? wanted
          : Math.max(0, Math.min(wanted, XP_DAILY_CAP - today));
      const recentKeys = [...(p.recentKeys ?? []), row.key].slice(-100);
      if (granted <= 0) return { set: { recentKeys } };
      const xp = p.xp + granted;
      const level = levelFor(xp);
      levelUp = level > p.level ? level : null;
      return {
        set: {
          xp,
          level,
          xpDay: day,
          xpToday: row.uncapped || row.gameCap ? today : today + granted,
          ...(row.gameCap ? { gameDay: day, gameToday: gameToday + granted } : {}),
          recentKeys,
        },
      };
    });
    const t = this.db.for(o.tenantId);
    if (already) {
      await t.reward_ledger.updateOne(
        { _id: row._id, status: 'pending' },
        { $set: { status: 'completed', reason: null } },
      );
      return 0;
    }
    if (granted <= 0) {
      await t.reward_ledger.updateOne(
        { _id: row._id },
        { $set: { type: 'over_cap', status: 'completed', reason: OVER_CAP } },
      );
      return 0;
    }
    await t.reward_ledger.updateOne(
      { _id: row._id },
      {
        $set: {
          status: 'completed',
          amount: granted,
          reason:
            granted < wanted ? `Only ${granted} of ${wanted} fitted under today’s cap.` : null,
        },
      },
    );
    if (granted < wanted)
      await t.reward_ledger
        .insertOne({
          userId: o.userId,
          key: `${row.key}:cap`,
          type: 'over_cap',
          category: row.category,
          amount: wanted - granted,
          wanted,
          status: 'completed',
          title: row.title,
          detail: row.detail,
          reason: OVER_CAP,
          ref: row.ref,
          day,
          at: new Date(),
        })
        .catch(() => undefined);
    await t.activity_days.updateOne(
      { userId: o.userId, day },
      { $inc: { xp: granted }, $setOnInsert: { counts: {} } },
      { upsert: true },
    );
    await this.addBoard(o, 'xp', granted);
    if (levelUp) await this.onLevelUp(o, levelUp);
    return granted;
  }

  private async localToday(o: Owner): Promise<string> {
    return localDayHour(new Date(), (await this.profile(o)).tz).day;
  }

  private async onLevelUp(o: Owner, level: number) {
    const tier = tierFor(level);
    await this.celebrate(o, {
      kind: 'level',
      title: `Level ${level}`,
      body: `You reached level ${level}. ${tier.title} tier ${tier.emoji}`,
      emoji: tier.emoji,
      color: tier.color,
      value: level,
    });
    await this.notify(
      o,
      'level_up',
      `lvl:${o.userId}`,
      `Level ${level} ${tier.emoji}`,
      `You reached level ${level} on SampConnect.`,
      'achievements',
    );
    const reached = LEVEL_TIERS.find((t) => t.from === level && t.from > 1);
    if (reached) await this.award(o, `level-${reached.id}`);
  }

  /** Award a badge once. */
  async award(o: Owner, badgeId: string): Promise<boolean> {
    const info = badgeInfo(badgeId);
    if (!info) return false;
    const res = await this.db
      .for(o.tenantId)
      .reward_profiles.updateOne(
        { userId: o.userId, 'badges.id': { $ne: badgeId } },
        { $push: { badges: { id: badgeId, at: new Date() } }, $inc: { v: 1 } },
      );
    if (res.modifiedCount !== 1) return false;
    await this.giveXp(
      o,
      BADGE_POINTS[info.rarity],
      await this.localToday(o),
      {
        key: `badge:${badgeId}`,
        category: 'achievement',
        title: `Badge: ${info.title}`,
        detail: `${info.description} ${info.rarity[0]!.toUpperCase()}${info.rarity.slice(1)} badge.`,
        ref: { kind: 'badge', id: badgeId },
      },
      true,
    );
    await this.celebrate(o, {
      kind: 'badge',
      title: info.title,
      body: info.description,
      emoji: info.emoji,
      color: info.color,
      value: 0,
    });
    await this.notify(
      o,
      'reward_unlocked',
      `badge:${badgeId}`,
      `New badge: ${info.title} ${info.emoji}`,
      info.description,
      'achievements',
    );
    return true;
  }

  private async celebrate(o: Owner, c: Omit<StreakCelebration, 'id' | 'at'>) {
    const p = await this.profile(o);
    if (!this.prefsOf(p).celebrations) return;
    const item: StreakCelebration = { ...c, id: newId(), at: new Date().toISOString() };
    await this.db
      .for(o.tenantId)
      .reward_profiles.updateOne(
        { userId: o.userId },
        { $push: { celebrations: { $each: [item], $slice: -10 } }, $inc: { v: 1 } },
      );
  }

  /** One notification per owner and subject, replaced as it changes. */
  async notify(
    o: Owner,
    kind: NotificationKind,
    subject: string,
    title: string,
    body: string,
    category: 'streaks' | 'achievements',
  ) {
    try {
      const t = this.db.for(o.tenantId);
      const messageId = `${subject}`;
      await t.notifications.deleteMany({ userId: o.userId, messageId, kind });
      const now = new Date();
      const d = await t.notifications.insertOne({
        userId: o.userId,
        kind,
        conversationId: null,
        messageId,
        actorId: o.userId,
        actorName: null,
        preview: body.slice(0, 140),
        createdAt: now,
        readAt: null,
        doneAt: null,
        doneLabel: null,
      });
      this.realtime.toUser(o.tenantId, o.userId, 'notification:new', toNotification(d));
      void this.notifications
        .pushToUsers(
          o.tenantId,
          [o.userId],
          title,
          body,
          {
            type: 'celebration',
            kind,
            notificationId: d._id,
            messageId,
            route: 'streaks',
          },
          // The notification settings thread adds these categories; until then the kind's
          // own category (celebrations) applies.
          { category: category as never },
        )
        .catch((e) => this.log.warn(`streak push failed: ${String(e)}`));
    } catch (e) {
      this.log.warn(`streak notification failed: ${String(e)}`);
    }
  }

  private async addBoard(o: Owner, board: StreakBoard, points: number) {
    if (points <= 0) return;
    const now = new Date();
    const m = this.redis.multi();
    for (const period of ['day', 'week', 'month'] as const) {
      const key = `slb:${board}:${periodKey(period, now)}`;
      m.zincrby(key, points, ownerKey(o));
      m.expire(key, LB_TTL_S);
    }
    await m.exec().catch(() => undefined);
  }

  // ─── tracking ────────────────────────────────────────────────────────────────

  /**
   * Count one qualifying action for the person behind (tenantId, userId). Never throws.
   * Returns whether it counted.
   */
  async track(tenantId: string, userId: string, a: Activity): Promise<boolean> {
    try {
      return await this.trackInner(tenantId, userId, a);
    } catch (e) {
      this.log.warn(`track ${a.kind} failed: ${String(e)}`);
      return false;
    }
  }

  private async trackInner(tenantId: string, userId: string, a: Activity): Promise<boolean> {
    const o = await this.ownerOf(tenantId, userId);
    const t = this.db.for(o.tenantId);
    try {
      await t.streak_marks.insertOne({
        userId: o.userId,
        kind: a.kind,
        key: a.key,
        at: new Date(),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return false; // already counted
      throw e;
    }
    const tz = await this.tzFor(tenantId, userId);
    const p = await this.profile(o, tz);
    const prefs = this.prefsOf(p);
    const at = a.at ?? new Date();
    const info = STREAK_INFO[a.kind];
    let day = localDayHour(at, tz).day;
    let step: ReturnType<typeof applyStreakDay> | null = null;

    if (!prefs.off.includes(a.kind)) {
      for (let i = 0; i < 5; i++) {
        const cur = await this.streakDoc(o, a.kind);
        day = streakDayFor(at, tz, cur.lastDay);
        const count = cur.todayDay === day ? cur.todayCount + 1 : 1;
        const s = count === info.perDay ? applyStreakDay(cur, day, this.breakOf(p)) : null;
        const res = await t.streaks.updateOne(
          { _id: cur._id, v: cur.v },
          {
            $set: {
              ...(s ? stateOf(s.state) : {}),
              todayDay: day,
              todayCount: count,
              v: cur.v + 1,
              updatedAt: new Date(),
            },
          },
        );
        if (res.modifiedCount === 1) {
          step = s;
          break;
        }
      }
    }

    const dayRow = await t.activity_days.findOneAndUpdate(
      { userId: o.userId, day },
      { $inc: { [`counts.${a.kind}`]: 1 }, $setOnInsert: { xp: 0 } },
      { upsert: true, returnDocument: 'before' },
    );
    await this.giveXp(
      o,
      a.xp,
      day,
      {
        key: `act:${a.kind}:${a.key}`,
        category: a.kind === 'games' || a.kind === 'learning' ? 'game' : 'daily',
        title: a.title ?? ACTIVITY_TITLE[a.kind],
        detail: a.detail ?? info.rule,
        ref: a.ref ?? { kind: 'activity', id: a.kind },
      },
      false,
      a.gameCap ?? null,
    );
    if (step && step.event !== 'none')
      await this.giveXp(o, XP_RULES.streakDay, day, {
        key: `sday:${a.kind}:${day}`,
        category: 'streak',
        title: `${info.title}: day ${step.state.current}`,
        detail:
          step.event === 'started'
            ? 'First day of a new streak.'
            : step.freezesUsed
              ? `Streak kept going; ${step.freezesUsed} freeze${step.freezesUsed === 1 ? '' : 's'} covered missed days.`
              : 'Kept your streak going for one more day.',
        ref: { kind: 'streak', id: a.kind },
      });
    // First activity of the day: maybe the weekly bonus (5 active days in a week).
    if (!dayRow) await this.weeklyBonus(o, day);
    if (a.board) await this.addBoard(o, a.board.board, a.board.points);

    if (step?.milestone) {
      const m = step.milestone;
      await this.celebrate(o, {
        kind: 'milestone',
        title: `${m}-day ${info.title.toLowerCase()}`,
        body: `${m} days in a row. Keep the flame going!`,
        emoji: '🔥',
        color: info.color,
        value: m,
      });
      await this.notify(
        o,
        'streak_milestone',
        `streak:${a.kind}`,
        `${m}-day streak! 🔥`,
        `You kept your ${info.title.toLowerCase()} for ${m} days in a row.`,
        'streaks',
      );
      await this.award(o, `streak-${a.kind}-${m}`);
      await this.giveXp(
        o,
        milestoneBonus(m),
        day,
        {
          key: `ms:${a.kind}:${m}:${day}`,
          category: 'streak',
          title: `${m}-day milestone bonus`,
          detail: `${info.title} reached ${m} days in a row.`,
          ref: { kind: 'streak', id: a.kind },
        },
        true,
      );
    }
    // A reminder for tomorrow evening (only sent if the streak is then at risk).
    if (step && step.event !== 'none') await this.planReminder(o, day, tz, prefs);
    await this.ping(o);
    return true;
  }

  /** Weekly bonus: active on WEEKLY_BONUS_DAYS days of a week (Monday start, own time zone). */
  private async weeklyBonus(o: Owner, day: string) {
    const monday = weekOf(day);
    const days = await this.db.for(o.tenantId).activity_days.countDocuments({
      userId: o.userId,
      day: { $gte: monday, $lte: addDays(monday, 6) },
    });
    if (days < WEEKLY_BONUS_DAYS) return;
    await this.giveXp(
      o,
      WEEKLY_BONUS_POINTS,
      day,
      {
        key: `week:${monday}`,
        category: 'bonus',
        title: 'Weekly bonus',
        detail: `Active on ${WEEKLY_BONUS_DAYS} days in the week of ${monday}.`,
        ref: { kind: 'week', id: monday },
      },
      true,
    );
  }

  /** Daily check-in: the app was opened (web or phone). Once a local day. */
  async checkin(ctx: TenantContext): Promise<{ counted: boolean }> {
    const tz = await this.tzFor(ctx.tenantId, ctx.userId);
    const day = localDayHour(new Date(), tz).day;
    const counted = await this.track(ctx.tenantId, ctx.userId, {
      kind: 'login',
      key: `login:${day}`,
      xp: XP_RULES.login,
    });
    return { counted };
  }

  /** Someone created an account from the owner's personal invite link (network identity). */
  async trackReferral(networkTenantId: string, inviterId: string, joinedId: string) {
    try {
      const o = { tenantId: networkTenantId, userId: inviterId };
      await this.giveXp(
        o,
        REFERRAL_POINTS,
        await this.localToday(o),
        {
          key: `ref:${joinedId}`,
          category: 'referral',
          title: 'Invite joined SampConnect',
          detail: 'Someone created a SampConnect account from your personal invite link.',
          ref: { kind: 'invite', id: joinedId },
        },
        true,
      );
      await this.ping(o);
    } catch (e) {
      this.log.warn(`referral reward failed: ${String(e)}`);
    }
  }

  /** A game was quit or restarted before the end: the completion run starts again. */
  async gameQuit(tenantId: string, userId: string) {
    try {
      const o = await this.ownerOf(tenantId, userId);
      await this.updateProfile(o, (p) => (p.completionRun ? { set: { completionRun: 0 } } : null));
    } catch (e) {
      this.log.warn(`game quit failed: ${String(e)}`);
    }
  }

  async streakDoc(o: Owner, kind: StreakKind): Promise<StreakDoc> {
    const t = this.db.for(o.tenantId);
    const found = await t.streaks.findOne({ userId: o.userId, kind });
    if (found) return found;
    try {
      return await t.streaks.insertOne({
        userId: o.userId,
        kind,
        ...EMPTY_STREAK,
        todayDay: null,
        todayCount: 0,
        v: 0,
        updatedAt: new Date(),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000)
        return (await t.streaks.findOne({ userId: o.userId, kind }))!;
      throw e;
    }
  }

  private async planReminder(o: Owner, day: string, tz: string, prefs: StreakPrefs) {
    const next = prefs.reminders ? zonedInstant(addDays(day, 1), prefs.reminderHour, tz) : null;
    await this.db
      .for(o.tenantId)
      .reward_profiles.updateOne({ userId: o.userId }, { $set: { nextReminderAt: next } });
  }

  // ─── feature hooks ───────────────────────────────────────────────────────────

  /** A status was posted (network tenant). */
  private async trackStatusNow(
    tenantId: string,
    userId: string,
    s: { _id: string; kind: string; text: string },
  ) {
    if (s.kind === 'text' && s.text.trim().length < MIN_STATUS_CHARS) return false;
    return this.track(tenantId, userId, {
      kind: 'status',
      key: `status:${s._id}`,
      xp: XP_RULES.status,
      board: { board: 'publishing', points: 1 },
    });
  }

  /** A post went live (Content Studio) or a Social publishing job was published. */
  private async trackContentNow(tenantId: string, userId: string, postKey: string) {
    const ok = await this.track(tenantId, userId, {
      kind: 'content',
      key: `post:${postKey}`,
      xp: XP_RULES.content,
      board: { board: 'publishing', points: 2 },
    });
    if (ok) void this.checkCreatorBadges(tenantId, userId).catch(() => undefined);
    return ok;
  }

  private async checkCreatorBadges(tenantId: string, userId: string) {
    const o = await this.ownerOf(tenantId, userId);
    const p = await this.profile(o);
    const today = localDayHour(new Date(), p.tz).day;
    const rows = await this.db
      .for(o.tenantId)
      .activity_days.find(
        { userId: o.userId, day: { $gte: addDays(today, -31) } },
        { projection: { day: 1, counts: 1 } },
      )
      .toArray();
    const sum = (from: string) =>
      rows.filter((r) => r.day >= from).reduce((n, r) => n + (r.counts.content ?? 0), 0);
    const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    if (sum(monday) >= 3) await this.award(o, 'creator-week');
    if (sum(`${today.slice(0, 7)}-01`) >= 10) await this.award(o, 'creator-month');
  }

  /** A comment, reply, wish or community message on someone else's thing. Each target once a day. */
  private async trackEngagementNow(tenantId: string, userId: string, target: string) {
    const o = await this.ownerOf(tenantId, userId);
    const tz = (await this.profile(o)).tz;
    const day = localDayHour(new Date(), tz).day;
    return this.track(tenantId, userId, {
      kind: 'engagement',
      key: `eng:${target}:${day}`,
      xp: XP_RULES.engagement,
    });
  }

  /** A game score was recorded by the Games hub (finished, server-checked). */
  private async trackGameNow(
    tenantId: string,
    row: Pick<
      GameScoreDoc,
      | 'userId'
      | 'game'
      | 'won'
      | 'draw'
      | 'daily'
      | 'sourceId'
      | 'points'
      | 'mode'
      | 'reward'
      | 'difficulty'
    > & { gameCap?: number | null },
  ) {
    const hub = HUB_GAME_BY_ID[row.game as keyof typeof HUB_GAME_BY_ID] as
      { category?: string } | undefined;
    const key = `game:${row.sourceId}:${row.game}`;
    const gameTitle =
      (HUB_GAME_BY_ID[row.game as keyof typeof HUB_GAME_BY_ID] as { title?: string } | undefined)
        ?.title ??
      brainGame(row.game)?.title ??
      row.game;
    // The game's reward (Console → Game rewards) is what lands in the wallet: one system.
    const reward = row.reward;
    const diff = row.difficulty ? ` (${row.difficulty})` : '';
    await this.track(tenantId, row.userId, {
      kind: 'games',
      key,
      xp: reward ? reward.total : XP_RULES.game + (row.won ? XP_RULES.gameWin : 0),
      board: { board: 'games', points: Math.max(1, row.points) },
      title: `${row.won ? 'Won' : row.draw ? 'Drew' : 'Finished'} ${gameTitle}${diff}`,
      detail: reward
        ? `${reward.lines.join('; ')}. Credited after the server checked the finished game.`
        : `${XP_RULES.game} points for finishing${row.won ? ` + ${XP_RULES.gameWin} for the win` : ''}. Credited after the server checked the finished game.`,
      ref: { kind: 'game', id: row.sourceId },
      ...(reward ? { gameCap: row.gameCap ?? undefined } : {}),
    });
    {
      const o = await this.ownerOf(tenantId, row.userId);
      await this.updateProfile(o, (p) => {
        const run = (p.completionRun ?? 0) + 1;
        return {
          set: { completionRun: run, bestCompletionRun: Math.max(p.bestCompletionRun ?? 0, run) },
        };
      });
    }
    if (row.daily || hub?.category === 'trivia')
      await this.track(tenantId, row.userId, {
        kind: 'learning',
        key: `learn:${row.sourceId}:${row.game}`,
        xp: XP_RULES.learning,
        title: row.daily ? `Daily challenge: ${gameTitle}` : `Quiz: ${gameTitle}`,
        ref: { kind: 'game', id: row.sourceId },
        board: { board: 'learning', points: Math.max(1, row.points) },
      });
    // Win run (not days): a win adds one, a loss ends it, a draw keeps it.
    if (row.mode === 'solo') return; // solo puzzles have no opponent to beat
    const o = await this.ownerOf(tenantId, row.userId);
    let run = 0;
    await this.updateProfile(o, (p) => {
      if (row.draw) return null;
      run = row.won ? p.winRun + 1 : 0;
      return { set: { winRun: run, bestWinRun: Math.max(p.bestWinRun, run) } };
    });
    if (run === 5) await this.award(o, 'games-wins-5');
    if (run === 10) await this.award(o, 'games-wins-10');
  }

  /**
   * A message was sent. 1:1 chats feed friend streaks; community groups feed the community
   * streak (and Community spirit). Cheap: one Redis check per sender, chat and day first.
   */
  private async onMessageNow(
    tenantId: string,
    msg: Pick<MessageDoc, '_id' | 'conversationId' | 'senderId' | 'content' | 'messageType'>,
  ) {
    try {
      if (msg.messageType === 'system') return;
      const tz = await this.tzFor(tenantId, msg.senderId);
      const day = localDayHour(new Date(), tz).day;
      const gate = `smsg:${tenantId}:${msg.conversationId}:${msg.senderId}:${day}`;
      const text = (msg.content?.text ?? '').trim();
      // Short messages in communities don't count, so they don't use up the daily gate.
      const conv = await this.db
        .for(tenantId)
        .conversations.findOne(
          { _id: msg.conversationId },
          { projection: { kind: 1, communityId: 1, dmKey: 1 } },
        );
      if (!conv) return;
      if (conv.kind !== 'dm' && !conv.communityId) return;
      if (conv.communityId && text.length < MIN_COMMUNITY_CHARS) return;
      if ((await this.redis.set(gate, '1', 'EX', 2 * 86_400, 'NX')) !== 'OK') return;
      if (conv.kind === 'dm') await this.friendMessage(tenantId, conv, msg.senderId, tz);
      else if (conv.communityId) {
        const ok = await this.track(tenantId, msg.senderId, {
          kind: 'community',
          key: `comm:${conv.communityId}:${day}`,
          xp: XP_RULES.community,
          board: { board: 'community', points: 1 },
        });
        if (ok) {
          await this.award(await this.ownerOf(tenantId, msg.senderId), 'community-first');
          await this.redis
            .multi()
            .hincrby(`scomm:${conv.communityId}`, day, 1)
            .expire(`scomm:${conv.communityId}`, 60 * 86_400)
            .exec()
            .catch(() => undefined);
        }
        await this.trackEngagement(tenantId, msg.senderId, `conv:${conv._id}`);
      }
    } catch (e) {
      this.log.warn(`message streak failed: ${String(e)}`);
    }
  }

  private async friendMessage(
    tenantId: string,
    conv: Pick<ConversationDoc, '_id' | 'dmKey'> & { memberIds?: string[] },
    senderId: string,
    senderTz: string,
  ) {
    const t = this.db.for(tenantId);
    let members = conv.memberIds;
    if (!members?.length) {
      members = (
        await t.conversation_members
          .find({ conversationId: conv._id }, { projection: { userId: 1 } })
          .toArray()
      ).map((m) => m.userId);
    }
    if (members.length !== 2 || !members.includes(senderId)) return;
    let doc = await t.friend_streaks.findOne({ conversationId: conv._id });
    if (!doc) {
      try {
        doc = await t.friend_streaks.insertOne({
          conversationId: conv._id,
          members: [...members].sort(),
          tz: senderTz,
          current: 0,
          longest: 0,
          lastDay: null,
          today: null,
          riskAt: null,
          updatedAt: new Date(),
        });
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        doc = (await t.friend_streaks.findOne({ conversationId: conv._id }))!;
      }
    }
    const day = localDayHour(new Date(), doc.tz).day;
    const by = doc.today?.day === day ? [...new Set([...doc.today.by, senderId])] : [senderId];
    const both = by.length >= 2;
    let current = doc.current;
    let longest = doc.longest;
    let lastDay = doc.lastDay;
    let milestone: number | null = null;
    if (both && lastDay !== day) {
      const step = applyStreakDay(
        { ...EMPTY_STREAK, current: doc.current, longest: doc.longest, lastDay: doc.lastDay },
        day,
      );
      current = step.state.current;
      longest = step.state.longest;
      lastDay = day;
      milestone = (FRIEND_MILESTONES as readonly number[]).includes(current) ? current : null;
    }
    const res = await t.friend_streaks.updateOne(
      { _id: doc._id, updatedAt: doc.updatedAt },
      {
        $set: {
          today: { day, by },
          current,
          longest,
          lastDay,
          // Warn both a few hours before the day ends, if tomorrow isn't done.
          riskAt: both && current >= 3 ? zonedInstant(addDays(day, 1), 20, doc.tz) : doc.riskAt,
          updatedAt: new Date(),
        },
      },
    );
    if (res.modifiedCount !== 1) return; // raced with the other side: their write counts
    if (both && lastDay === day && doc.lastDay !== day) {
      for (const m of doc.members) {
        const o = await this.ownerOf(tenantId, m);
        await this.giveXp(o, XP_RULES.friend, await this.localToday(o), {
          key: `friend:${doc.conversationId}:${day}`,
          category: 'daily',
          title: `Friend streak: day ${current}`,
          detail: 'You and a friend both messaged each other today.',
          ref: { kind: 'streak', id: 'friend' },
        });
        if (milestone) {
          await this.award(o, `friend-${milestone}`);
          await this.celebrate(o, {
            kind: 'friend',
            title: `${milestone}-day friend streak`,
            body: 'You and your friend messaged each other every day. 🔥',
            emoji: '🔥',
            color: '#f97316',
            value: milestone,
          });
        }
      }
    }
    for (const m of doc.members)
      this.realtime.toUser(tenantId, m, 'streaks:changed', { scope: 'friends' });
  }

  // ─── reading ─────────────────────────────────────────────────────────────────

  async overview(ctx: TenantContext): Promise<StreaksOverview> {
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const tz = await this.tzFor(ctx.tenantId, ctx.userId);
    const p = await this.profile(o, tz);
    const prefs = this.prefsOf(p);
    const today = localDayHour(new Date(), tz).day;
    const brk = this.breakOf(p);
    const docs = await this.db.for(o.tenantId).streaks.find({ userId: o.userId }).toArray();
    const byKind = new Map(docs.map((d) => [d.kind, d]));
    const streaks = STREAK_KINDS.map((k) =>
      viewOf(k, byKind.get(k) ?? null, today, brk, prefs.off.includes(k)),
    );
    const friends = await this.friendsOf(ctx, today, 20);
    const badges: EarnedBadge[] = p.badges
      .map((b) => {
        const info = badgeInfo(b.id);
        return info ? { ...info, earnedAt: b.at.toISOString() } : null;
      })
      .filter((b): b is EarnedBadge => !!b)
      .reverse();
    const missions = missionsFor(streaks, friends);
    const brkActive = brk && today <= brk.until ? brk : null;
    return {
      tz,
      today,
      streaks,
      friends,
      xp: xpProgress(p.xp, p.xpDay === today ? p.xpToday : 0),
      badges,
      missions,
      celebrations: p.celebrations,
      breakMode: brkActive ? { ...brkActive, nextAllowed: p.breakNextAllowed } : null,
      breakNextAllowed: p.breakNextAllowed,
      winRun: p.winRun,
      bestWinRun: p.bestWinRun,
      prefs,
      flame: Math.max(0, ...streaks.map((s) => s.current), ...friends.map((f) => f.current)),
      equipped: this.lockerOf(p).equipped,
    };
  }

  /** Friend streaks of the caller in this account (1:1 chats). */
  async friendsOf(ctx: TenantContext, today?: string, limit = 50): Promise<FriendStreakView[]> {
    const t = this.db.for(ctx.tenantId);
    const rows = await t.friend_streaks
      .find(
        { members: ctx.userId, current: { $gt: 0 } },
        { sort: { current: -1 }, limit: limit * 2 },
      )
      .toArray();
    const out: FriendStreakView[] = [];
    const others = rows.map((r) => r.members.find((m) => m !== ctx.userId)!).filter(Boolean);
    const people = await this.people(ctx.tenantId, others);
    for (const r of rows) {
      const day =
        today && r.tz ? localDayHour(new Date(), r.tz).day : localDayHour(new Date(), r.tz).day;
      // Lost (more than a day missed): not shown.
      if (!r.lastDay || dayDiff(r.lastDay, day) > 1) continue;
      const other = r.members.find((m) => m !== ctx.userId)!;
      const who = people.get(other);
      out.push({
        conversationId: r.conversationId,
        otherUserId: other,
        name: who?.name ?? 'Someone',
        avatarUrl: who?.avatarUrl ?? null,
        current: r.current,
        longest: r.longest,
        status: friendStatus(r, ctx.userId, day),
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  private async people(tenantId: string, ids: string[]) {
    const out = new Map<string, { name: string; avatarUrl: string | null }>();
    if (!ids.length) return out;
    if (await this.network.isNetwork(tenantId)) {
      const net = await this.network.scoped();
      const rows = await net.network_profiles
        .find(
          { userId: { $in: [...new Set(ids)] } },
          { projection: { userId: 1, displayName: 1, avatarUrl: 1 } },
        )
        .toArray();
      for (const r of rows)
        out.set(r.userId, { name: r.displayName, avatarUrl: r.avatarUrl ?? null });
    }
    const missing = ids.filter((i) => !out.has(i));
    if (missing.length) {
      const rows = await this.db
        .for(tenantId)
        .users.find(
          { _id: { $in: [...new Set(missing)] } },
          { projection: { displayName: 1, avatarKey: 1, linkedAvatarUrl: 1 } },
        )
        .toArray();
      for (const u of rows)
        out.set(u._id, {
          name: u.displayName,
          avatarUrl: u.avatarKey
            ? `/v1/avatars/${tenantId}/${u.avatarKey}`
            : (u.linkedAvatarUrl ?? null),
        });
    }
    return out;
  }

  /** Map of conversationId → friend streak days for chat lists (only live streaks). */
  async friendFlames(
    ctx: TenantContext,
  ): Promise<Record<string, { days: number; atRisk: boolean }>> {
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const p = await this.profile(o);
    if (!this.prefsOf(p).friendStreaks) return {};
    const list = await this.friendsOf(ctx, undefined, 200);
    return Object.fromEntries(
      list.map((f) => [
        f.conversationId,
        { days: f.current, atRisk: f.status === 'at_risk' || f.status === 'waiting_you' },
      ]),
    );
  }

  /**
   * The words and the network account for sharing an achievement as a status. Status posts
   * live on the SampConnect Network, so a work login without a Network profile can't share.
   */
  async shareCard(
    ctx: TenantContext,
    input: unknown,
  ): Promise<{ owner: { tenantId: string; userId: string }; text: string; audience: string }> {
    const req = parse(ShareStreakSchema, input);
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    if (!(await this.network.isNetwork(o.tenantId)))
      throw new AppError('CONFLICT', 'Set up your SampConnect profile to share.', {
        reason: 'no_network_profile',
      });
    const ov = await this.overview(ctx);
    const text = shareText(req, {
      flame: ov.flame,
      level: ov.xp.level,
      streaks: ov.streaks,
      badges: ov.badges.map((b) => b.id),
    });
    if (!text)
      throw new AppError('CONFLICT', 'You don’t have that one yet.', {
        reason: 'nothing_to_share',
      });
    return { owner: o, text, audience: req.audience };
  }

  /** A community's weekly challenge and community streak (members only). */
  async community(ctx: TenantContext, communityId: string): Promise<CommunityChallenge> {
    if (!/^[a-f0-9]{24}$/.test(communityId)) throw notFound('Community');
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const db = this.db.for(o.tenantId);
    const mine = await db.community_members.findOne(
      { communityId, userId: o.userId, status: 'active' },
      { projection: { _id: 1 } },
    );
    if (!mine) throw notFound('Community');
    const [members, raw, p] = await Promise.all([
      db.community_members.countDocuments({ communityId, status: 'active' }),
      this.redis.hgetall(`scomm:${communityId}`).catch(() => ({}) as Record<string, string>),
      this.profile(o),
    ]);
    const counts = Object.fromEntries(Object.entries(raw).map(([d, n]) => [d, Number(n) || 0]));
    return communityChallenge(communityId, counts, members, localDayHour(new Date(), p.tz).day);
  }

  async activity(ctx: TenantContext, days = 371): Promise<ActivityDay[]> {
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const p = await this.profile(o);
    const today = localDayHour(new Date(), p.tz).day;
    const rows = await this.db
      .for(o.tenantId)
      .activity_days.find({ userId: o.userId, day: { $gte: addDays(today, -Math.min(days, 400)) } })
      .toArray();
    return rows
      .map((r) => ({ day: r.day, xp: r.xp, counts: r.counts }))
      .sort((a, b) => a.day.localeCompare(b.day));
  }

  /** Someone's streaks and badges as the caller may see them. */
  async publicFor(ctx: TenantContext, userId: string): Promise<PublicStreaks> {
    if (!/^[a-f0-9]{24}$/.test(userId)) throw notFound('Person');
    const me = await this.ownerOf(ctx.tenantId, ctx.userId);
    const them = await this.ownerOf(ctx.tenantId, userId);
    const hidden: PublicStreaks = {
      userId,
      visible: false,
      level: null,
      tier: null,
      flame: 0,
      streaks: [],
      badges: [],
      totalCompleted: 0,
      withYou: 0,
      frame: null,
      flair: null,
    };
    const p = await this.db.for(them.tenantId).reward_profiles.findOne({ userId: them.userId });
    const fs = await this.db
      .for(ctx.tenantId)
      .friend_streaks.findOne({ members: { $all: [ctx.userId, userId] } });
    const withYou =
      fs?.lastDay && dayDiff(fs.lastDay, localDayHour(new Date(), fs.tz).day) <= 1 ? fs.current : 0;
    if (!p) return { ...hidden, visible: ownerKey(me) === ownerKey(them), withYou };
    if (!(await this.canSee(ctx, me, them, this.prefsOf(p).visibility)))
      return { ...hidden, withYou };
    const prefs = this.prefsOf(p);
    const today = localDayHour(new Date(), p.tz).day;
    const docs = await this.db.for(them.tenantId).streaks.find({ userId: them.userId }).toArray();
    const streaks = docs
      .filter((d) => !prefs.off.includes(d.kind))
      .map((d) => {
        const look = lookAt(d, today, this.breakOf(p));
        const info = STREAK_INFO[d.kind];
        return {
          kind: d.kind,
          title: info.title,
          emoji: info.emoji,
          color: info.color,
          current: look.current,
          longest: d.longest,
        };
      })
      .filter((s) => s.longest > 0)
      .sort((a, b) => b.current - a.current || b.longest - a.longest);
    return {
      userId,
      visible: true,
      level: p.level,
      tier: tierFor(p.level),
      flame: Math.max(0, withYou, ...streaks.map((s) => s.current)),
      streaks,
      badges: prefs.showBadges
        ? p.badges
            .map((b) => {
              const info = badgeInfo(b.id);
              return info ? { ...info, earnedAt: b.at.toISOString() } : null;
            })
            .filter((b): b is EarnedBadge => !!b)
            .reverse()
            .slice(0, 24)
        : [],
      totalCompleted: docs.reduce((n, d) => n + d.completedRuns, 0),
      withYou,
      frame: this.lockerOf(p).equipped.frame,
      flair: this.lockerOf(p).equipped.flair,
    };
  }

  /** Privacy: yourself always; blocks never; connections = network connection or same workspace. */
  private async canSee(ctx: TenantContext, me: Owner, them: Owner, aud: StreakPrefs['visibility']) {
    if (ownerKey(me) === ownerKey(them)) return true;
    if (aud === 'only_me') return false;
    const net = await this.network.scoped();
    const netId = await this.network.id();
    if (me.tenantId === netId && them.tenantId === netId) {
      const blocked = await net.network_blocks.findOne({
        $or: [
          { userId: me.userId, blockedUserId: them.userId },
          { userId: them.userId, blockedUserId: me.userId },
        ],
      });
      if (blocked) return false;
    }
    if (aud === 'everyone') return true;
    // Colleagues in the workspace you are looking from count as connections.
    if (!(await this.network.isNetwork(ctx.tenantId))) return true;
    return !!(await net.network_connections.findOne({
      userId: me.userId,
      otherUserId: them.userId,
    }));
  }

  // ─── changes ─────────────────────────────────────────────────────────────────

  lockerOf(p: RewardProfileDoc): LockerView {
    return lockerFor(
      p.level,
      p.badges.map((b) => b.id),
      p.equipped,
      p.owned ?? [],
    );
  }

  /** Rewards locker: every frame, flair and effect, which are unlocked, and what's on. */
  async locker(ctx: TenantContext): Promise<LockerView> {
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    return this.lockerOf(await this.profile(o));
  }

  /** Put on (or take off, with null) a frame, flair or effect. Only unlocked ones. */
  async equip(ctx: TenantContext, body: unknown): Promise<LockerView> {
    const req = parse(EquipLockerSchema, body);
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const cur = this.lockerOf(await this.profile(o));
    for (const [kind, id] of Object.entries(req) as [string, string | null | undefined][]) {
      if (id === null || id === undefined) continue;
      const it = cur.items.find((i) => i.id === id && i.kind === kind);
      if (!it) throw new AppError('VALIDATION_FAILED', 'Unknown item', { reason: 'unknown_item' });
      if (!it.unlocked)
        throw new AppError('CONFLICT', `Locked: ${it.how}`, { reason: 'locked', how: it.how });
    }
    const p = await this.updateProfile(o, (p) => ({
      set: { equipped: { ...(p.equipped ?? {}), ...req } },
    }));
    await this.ping(o);
    return this.lockerOf(p ?? (await this.profile(o)));
  }

  async setPrefs(ctx: TenantContext, body: unknown): Promise<StreakPrefs> {
    const patch = parse(UpdateStreakPrefsSchema, body);
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const p = await this.updateProfile(o, (cur) => ({
      set: { prefs: { ...cur.prefs, ...patch } },
    }));
    const prefs = this.prefsOf(p ?? (await this.profile(o)));
    if (!prefs.reminders)
      await this.db
        .for(o.tenantId)
        .reward_profiles.updateOne({ userId: o.userId }, { $set: { nextReminderAt: null } });
    await this.ping(o);
    return prefs;
  }

  async restore(ctx: TenantContext, kindRaw: string): Promise<StreakView> {
    const kind = parse(StreakKindSchema, kindRaw);
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const p = await this.profile(o);
    const today = localDayHour(new Date(), p.tz).day;
    const cur = await this.streakDoc(o, kind);
    const count = cur.todayDay === today ? cur.todayCount : 0;
    const next = restoreStreak(cur, today, count);
    if (!next)
      throw new AppError('CONFLICT', "This streak can't be restored right now", {
        reason: 'not_restorable',
      });
    const res = await this.db
      .for(o.tenantId)
      .streaks.updateOne(
        { _id: cur._id, v: cur.v },
        { $set: { ...stateOf(next), v: cur.v + 1, updatedAt: new Date() } },
      );
    if (res.modifiedCount !== 1) throw new AppError('CONFLICT', 'Try again', { reason: 'busy' });
    const info = STREAK_INFO[kind];
    await this.celebrate(o, {
      kind: 'restored',
      title: 'Streak restored',
      body: `Your ${info.title.toLowerCase()} is back at ${next.current} days.`,
      emoji: '🦅',
      color: info.color,
      value: next.current,
    });
    await this.notify(
      o,
      'streak_recovered',
      `streak:${kind}`,
      'Streak restored 🔥',
      `Your ${info.title.toLowerCase()} is back at ${next.current} days.`,
      'streaks',
    );
    await this.award(o, 'restored');
    await this.ping(o);
    return viewOf(kind, { ...cur, ...next }, today, this.breakOf(p), false);
  }

  async startBreak(ctx: TenantContext, body: unknown) {
    const { days } = parse(StartBreakSchema, body);
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const p = await this.profile(o);
    const today = localDayHour(new Date(), p.tz).day;
    if (p.breakNextAllowed && today < p.breakNextAllowed)
      throw new AppError('CONFLICT', `You can take another break from ${p.breakNextAllowed}`, {
        reason: 'break_cooldown',
      });
    const until = addDays(today, Math.min(days, MAX_BREAK_DAYS) - 1);
    await this.db.for(o.tenantId).reward_profiles.updateOne(
      { userId: o.userId },
      {
        $set: {
          breakFrom: today,
          breakUntil: until,
          // A week after the break ends before the next one.
          breakNextAllowed: addDays(until, 8),
          nextReminderAt: null,
        },
        $inc: { v: 1 },
      },
    );
    await this.ping(o);
    return this.overview(ctx);
  }

  async endBreak(ctx: TenantContext) {
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const p = await this.profile(o);
    const today = localDayHour(new Date(), p.tz).day;
    if (p.breakFrom && p.breakUntil && today <= p.breakUntil) {
      // Ending early: the break covers up to yesterday; the cooldown starts now.
      const until = addDays(today, -1);
      await this.db.for(o.tenantId).reward_profiles.updateOne(
        { userId: o.userId },
        {
          $set: {
            breakUntil: until < p.breakFrom ? null : until,
            breakFrom: until < p.breakFrom ? null : p.breakFrom,
            breakNextAllowed: addDays(today, 7),
          },
          $inc: { v: 1 },
        },
      );
    }
    await this.ping(o);
    return this.overview(ctx);
  }

  async seenCelebrations(ctx: TenantContext, body: unknown) {
    const ids = Array.isArray((body as { ids?: unknown })?.ids)
      ? ((body as { ids: unknown[] }).ids.filter((x) => typeof x === 'string') as string[])
      : null;
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    await this.db
      .for(o.tenantId)
      .reward_profiles.updateOne(
        { userId: o.userId },
        ids ? { $pull: { celebrations: { id: { $in: ids } } } } : { $set: { celebrations: [] } },
      );
    await this.ping(o);
    return { ok: true };
  }

  // ─── leaderboards ────────────────────────────────────────────────────────────

  async leaderboard(ctx: TenantContext, query: unknown): Promise<StreakLeaderboard> {
    const q = parse(StreakLeaderboardQuerySchema, query);
    const me = await this.ownerOf(ctx.tenantId, ctx.userId);
    const myProfile = await this.profile(me);
    const key = `slb:${q.board}:${periodKey(q.period)}`;
    const net = await this.network.scoped();
    const netId = await this.network.id();

    // Who is in the circle (as owner keys).
    let members: string[] | null = null;
    if (q.circle === 'connections') {
      const ids =
        me.tenantId === netId
          ? (
              await net.network_connections
                .find({ userId: me.userId }, { projection: { otherUserId: 1 } })
                .toArray()
            ).map((c) => c.otherUserId)
          : [];
      members = [ownerKey(me), ...ids.map((id) => `${netId}:${id}`)];
    } else if (q.circle === 'workspace') {
      if (await this.network.isNetwork(ctx.tenantId)) members = [ownerKey(me)];
      else {
        const users = await this.db
          .for(ctx.tenantId)
          .users.find({ status: 'active' }, { projection: { _id: 1 } })
          .limit(2000)
          .toArray();
        const owners = await Promise.all(users.map((u) => this.ownerOf(ctx.tenantId, u._id)));
        members = owners.map(ownerKey);
      }
    }
    let scored: { k: string; score: number }[];
    if (members) {
      const scores = members.length ? await this.redis.zmscore(key, ...members) : [];
      scored = members
        .map((k, i) => ({ k, score: Number(scores[i] ?? 0) }))
        .filter((x) => x.score > 0);
    } else {
      const flat = await this.redis.zrevrange(key, 0, 199, 'WITHSCORES');
      scored = [];
      for (let i = 0; i < flat.length; i += 2)
        scored.push({ k: flat[i]!, score: Number(flat[i + 1]) });
    }
    // Respect each person's leaderboard setting.
    const byTenant = new Map<string, string[]>();
    for (const s of scored) {
      const [tid, uid] = s.k.split(':') as [string, string];
      byTenant.set(tid, [...(byTenant.get(tid) ?? []), uid]);
    }
    const allowed = new Set<string>();
    const levels = new Map<string, number>();
    for (const [tid, ids] of byTenant) {
      const rows = await this.db
        .for(tid)
        .reward_profiles.find(
          { userId: { $in: ids } },
          { projection: { userId: 1, prefs: 1, level: 1 } },
        )
        .toArray();
      for (const r of rows) {
        const lb = this.prefsOf(r).leaderboard;
        const k = `${tid}:${r.userId}`;
        levels.set(k, r.level);
        if (
          k === ownerKey(me) ||
          lb === 'everyone' ||
          (lb === 'connections' && q.circle !== 'everyone')
        )
          allowed.add(k);
      }
    }
    const mine = this.prefsOf(myProfile).leaderboard;
    const hiddenByPrefs = mine === 'off' || (mine === 'connections' && q.circle === 'everyone');
    const list = scored
      .filter((s) => allowed.has(s.k) && !(s.k === ownerKey(me) && hiddenByPrefs))
      .sort((a, b) => b.score - a.score)
      .slice(0, 50);
    const names = new Map<string, { name: string; avatarUrl: string | null }>();
    const groups = new Map<string, string[]>();
    for (const s of list) {
      const [tid, uid] = s.k.split(':') as [string, string];
      groups.set(tid, [...(groups.get(tid) ?? []), uid]);
    }
    for (const [tid, ids] of groups) {
      const ppl = await this.people(tid, ids);
      for (const [id, v] of ppl) names.set(`${tid}:${id}`, v);
    }
    // Rows show ids the caller can use where possible (their own account's id for themselves).
    const rows: StreakLeaderboardRow[] = list.map((s, i) => ({
      userId: s.k === ownerKey(me) ? ctx.userId : s.k.split(':')[1]!,
      name: names.get(s.k)?.name ?? 'Someone',
      avatarUrl: names.get(s.k)?.avatarUrl ?? null,
      score: s.score,
      rank: i + 1,
      level: levels.get(s.k) ?? 1,
      me: s.k === ownerKey(me),
    }));
    let meRow = rows.find((r) => r.me) ?? null;
    if (!meRow && !hiddenByPrefs) {
      const score = Number((await this.redis.zscore(key, ownerKey(me))) ?? 0);
      if (score > 0) {
        const higher = scored.filter((s) => allowed.has(s.k) && s.score > score).length;
        meRow = {
          userId: ctx.userId,
          name: 'You',
          avatarUrl: null,
          score,
          rank: higher + 1,
          level: myProfile.level,
          me: true,
        };
      }
    }
    return {
      board: q.board,
      period: q.period,
      circle: q.circle,
      periodKey: periodKey(q.period),
      rows,
      me: meRow,
      hiddenByPrefs,
    };
  }

  // ─── reminders ───────────────────────────────────────────────────────────────

  /** Every few minutes on one replica: due streak reminders and friend streaks at risk. */
  async sweep(now = new Date()): Promise<{ sent: number }> {
    const token = randomBytes(8).toString('hex');
    const lock = 'streaks:sweep';
    if ((await this.redis.set(lock, token, 'PX', 4 * 60_000, 'NX')) !== 'OK') return { sent: 0 };
    let sent = 0;
    try {
      sent += await this.sweepReminders(now);
      sent += await this.sweepFriends(now);
      if (this.afterSweep) await this.afterSweep(now).catch(() => 0);
    } finally {
      if ((await this.redis.get(lock)) === token) await this.redis.del(lock);
    }
    return { sent };
  }

  private async sweepReminders(now: Date): Promise<number> {
    const due = await this.db.streaksDue.reward_profiles
      // $type matches the partial index, so only due rows are read.
      .find({ nextReminderAt: { $type: 'date', $lte: now } })
      .limit(500)
      .toArray();
    let sent = 0;
    for (const p of due) {
      const o = { tenantId: p.tenantId, userId: p.userId };
      const t = this.db.for(p.tenantId);
      await t.reward_profiles.updateOne({ _id: p._id }, { $set: { nextReminderAt: null } });
      const prefs = this.prefsOf(p);
      if (!prefs.reminders) continue;
      const today = localDayHour(now, p.tz).day;
      const docs = await t.streaks.find({ userId: p.userId }).toArray();
      const atRisk = docs
        .filter((d) => !prefs.off.includes(d.kind))
        .map((d) => ({ d, look: lookAt(d, today, this.breakOf(p)) }))
        .filter((x) => x.look.status === 'at_risk' && x.look.current >= 3)
        .sort((a, b) => b.look.current - a.look.current);
      // A lost streak whose restore chance ends tonight: one warning per lost run.
      const lost = docs
        .filter((d) => !prefs.off.includes(d.kind) && d.lastDay && d.current >= 3)
        .map((d) => ({ d, look: lookAt(d, today, this.breakOf(p)) }))
        .filter((x) => x.look.status === 'lost' && x.look.restore?.available);
      for (const x of lost) {
        const lostDay = addDays(x.d.lastDay!, 1);
        const mark = `${x.d.kind}:${lostDay}`;
        if (dayDiff(lostDay, today) !== RESTORE_WINDOW_DAYS) continue;
        if ((p.expiryWarned ?? []).includes(mark)) continue;
        const info = STREAK_INFO[x.d.kind];
        await t.reward_profiles.updateOne(
          { _id: p._id },
          { $push: { expiryWarned: { $each: [mark], $slice: -20 } } },
        );
        await this.notify(
          o,
          'reward_expiring',
          `expire:${x.d.kind}`,
          `Last day to restore your ${x.look.restore!.length}-day streak`,
          `${info.mission} ${RESTORE_NEEDS} times today, then press Restore on your ${info.title.toLowerCase()}.`,
          'streaks',
        );
        sent++;
      }
      // Keep looking daily while a streak is at risk or can still be restored.
      if (
        atRisk.length ||
        lost.some((x) => dayDiff(addDays(x.d.lastDay!, 1), today) < RESTORE_WINDOW_DAYS)
      )
        await t.reward_profiles.updateOne(
          { _id: p._id },
          { $set: { nextReminderAt: zonedInstant(addDays(today, 1), prefs.reminderHour, p.tz) } },
        );
      if (!atRisk.length) continue;
      const top = atRisk[0]!;
      const info = STREAK_INFO[top.d.kind];
      const more = atRisk.length > 1 ? ` (and ${atRisk.length - 1} more)` : '';
      await this.notify(
        o,
        'streak_reminder',
        `remind:${today}`,
        `Your ${top.look.current}-day streak is waiting 🔥`,
        `${info.mission} today to keep your ${info.title.toLowerCase()}${more}.`,
        'streaks',
      );
      sent++;
    }
    return sent;
  }

  private async sweepFriends(now: Date): Promise<number> {
    const due = await this.db.streaksDue.friend_streaks
      // $type matches the partial index, so only due rows are read.
      .find({ riskAt: { $type: 'date', $lte: now } })
      .limit(500)
      .toArray();
    let sent = 0;
    for (const f of due) {
      const t = this.db.for(f.tenantId);
      await t.friend_streaks.updateOne({ _id: f._id }, { $set: { riskAt: null } });
      const today = localDayHour(now, f.tz).day;
      if (f.lastDay === today || !f.lastDay || dayDiff(f.lastDay, today) !== 1) continue;
      const by = f.today?.day === today ? f.today.by : [];
      const people = await this.people(f.tenantId, f.members);
      for (const m of f.members) {
        if (by.includes(m)) continue; // they already did their part
        const other = f.members.find((x) => x !== m)!;
        const o = await this.ownerOf(f.tenantId, m);
        const prof = await this.profile(o);
        const prefs = this.prefsOf(prof);
        if (!prefs.reminders || !prefs.friendStreaks) continue;
        // Notifications live in the chat's account, where the chat opens.
        await this.notify(
          { tenantId: f.tenantId, userId: m },
          'streak_at_risk',
          `fs:${f.conversationId}`,
          `⏳ Your ${f.current}-day streak with ${people.get(other)?.name ?? 'a friend'}`,
          'Send a message today to keep it going.',
          'streaks',
        );
        sent++;
      }
    }
    return sent;
  }
}

// ─── helpers ──────────────────────────────────────────────────────────────────

function stateOf(s: StreakState): StreakState {
  return {
    current: s.current,
    longest: s.longest,
    lastDay: s.lastDay,
    freezes: s.freezes,
    totalDays: s.totalDays,
    completedRuns: s.completedRuns,
    lost: s.lost,
    restoreUsedDay: s.restoreUsedDay,
    frozenDays: s.frozenDays,
    longestDay: s.longestDay ?? null,
  };
}

/** The instant of `hour`:00 on local `day` in `tz` (good to within the hour across DST). */
export function zonedInstant(day: string, hour: number, tz: string): Date {
  const guess = new Date(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
  for (let i = 0; i < 2; i++) {
    const { day: d, hour: h } = localDayHour(guess, tz);
    const diffH = dayDiff(d, day) * 24 + (hour - h);
    if (diffH === 0) break;
    guess.setTime(guess.getTime() + diffH * 3_600_000);
  }
  return guess;
}

export function viewOf(
  kind: StreakKind,
  d: StreakDoc | (StreakState & { todayDay?: string | null; todayCount?: number }) | null,
  today: string,
  brk: BreakWindow | null,
  off: boolean,
): StreakView {
  const info = STREAK_INFO[kind];
  const s = d ?? EMPTY_STREAK;
  const todayCount = d && 'todayDay' in d && d.todayDay === today ? (d.todayCount ?? 0) : 0;
  const look = lookAt(s, today, brk, todayCount);
  const recent: StreakView['recent'] = [];
  // Rebuild the last 14 days from the run: the run covers lastDay-current+1..lastDay.
  const frozen = new Set(s.frozenDays);
  const runStart = s.lastDay && look.current > 0 ? addDays(s.lastDay, -(s.current - 1)) : null;
  for (let i = 13; i >= 0; i--) {
    const day = addDays(today, -i);
    let state: StreakView['recent'][number]['state'] = 'missed';
    if (brk && day >= brk.from && day <= brk.until) state = 'paused';
    if (runStart && s.lastDay && day >= runStart && day <= s.lastDay)
      state = frozen.has(day) ? 'frozen' : 'done';
    if (day === today && state !== 'done') state = 'today';
    recent.push({ day, state });
  }
  return {
    kind,
    title: info.title,
    emoji: info.emoji,
    color: info.color,
    rule: info.rule,
    current: look.current,
    longest: s.longest,
    status: off ? 'none' : look.status,
    todayCount,
    perDay: info.perDay,
    freezes: s.freezes,
    freezesPending: look.freezesPending,
    totalDays: s.totalDays,
    completedRuns: s.completedRuns,
    nextMilestone: nextMilestone(look.current),
    restore: look.restore,
    off,
    recent,
  };
}

const OPEN: Record<StreakKind, DailyMission['open']> = {
  status: 'status',
  content: 'compose',
  games: 'games',
  learning: 'daily',
  engagement: 'feed',
  community: 'communities',
  login: 'feed',
};

/** Three missions for today: what keeps a live streak first, then the rest. */
function missionsFor(streaks: StreakView[], friends: FriendStreakView[]): DailyMission[] {
  const rank = (s: StreakView) =>
    s.off
      ? 99
      : s.status === 'at_risk' || s.status === 'frozen'
        ? 0
        : s.status === 'done'
          ? 3
          : s.current > 0
            ? 1
            : 2;
  const list: DailyMission[] = [...streaks]
    // Check-in counts by itself when the app opens: never a mission.
    .filter((s) => !s.off && s.kind !== 'login')
    .sort((a, b) => rank(a) - rank(b) || b.current - a.current)
    .slice(0, 3)
    .map((s) => ({
      id: s.kind,
      kind: s.kind,
      title: STREAK_INFO[s.kind].mission,
      emoji: s.emoji,
      done: s.status === 'done',
      progress: Math.min(s.todayCount, s.perDay),
      goal: s.perDay,
      xp: missionXp(s.kind),
      open: OPEN[s.kind],
    }));
  const waiting = friends.find((f) => f.status === 'waiting_you' || f.status === 'at_risk');
  if (waiting)
    list.unshift({
      id: `friend:${waiting.conversationId}`,
      kind: 'friend',
      title: `Message ${waiting.name.split(' ')[0]} (🔥${waiting.current})`,
      emoji: '🔥',
      done: false,
      progress: 0,
      goal: 1,
      xp: XP_RULES.friend,
      open: 'messages',
    });
  return list.slice(0, 4);
}

function missionXp(k: StreakKind): number {
  return {
    status: XP_RULES.status,
    content: XP_RULES.content,
    games: XP_RULES.game,
    learning: XP_RULES.learning,
    engagement: XP_RULES.engagement * 3,
    community: XP_RULES.community,
    login: XP_RULES.login,
  }[k];
}

export const _test = { viewOf, missionsFor, STREAK_MILESTONES };
