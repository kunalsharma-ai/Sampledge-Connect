import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import {
  ENGAGEMENT_LEDGER,
  EMPTY_STREAK,
  FRIEND_MILESTONES,
  HUB_GAME_BY_ID,
  brainGame,
  ALL_TIME_BOARDS,
  BOOST_KINDS,
  LEVEL_TIERS,
  POINT_MILESTONES,
  categoryBadge,
  categoryBadgeId,
  MAX_BREAK_DAYS,
  MAX_RECOVERY_TOKENS,
  OVERALL,
  STREAK_INFO,
  STREAK_BOARDS,
  STREAK_KINDS,
  STREAK_MILESTONES,
  ShareStreakSchema,
  EquipLockerSchema,
  onBoard,
  showcaseOf,
  type AchievementCategory,
  lockerFor,
  type LockerView,
  communityChallenge,
  type CommunityChallenge,
  shareText,
  StartBreakSchema,
  StreakIdSchema,
  activityInfo,
  breakStreak,
  challengeProgress,
  challengeWindow,
  eventPct,
  excusedDay,
  finishedActivities,
  publicRules,
  rankBadge,
  rankBadgeId,
  rankFor,
  rarityOf,
  rulesFor,
  streakInfo,
  type AchievementType,
  type ActivityId,
  type BadgeInfo,
  type Challenge,
  type EngagementConfig,
  type RecoveryMethod,
  type StreakBoardPeriod,
  type StreakChallengeView,
  type StreakEvent,
  type StreakEventType,
  type StreakHistory,
  type StreakId,
  type StreakRecovery,
  StreakLeaderboardQuerySchema,
  BADGE_POINTS,
  REFERRAL_POINTS,
  weekOf,
  type RewardCategory,
  type RewardRef,
  UpdateStreakPrefsSchema,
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
  type StreakMoments,
  type StreakLeaderboardRow,
  type StreakPrefs,
  type StreakState,
  type StreakView,
  type StreaksOverview,
  streakName,
  activeDay,
} from '@sampledge/contracts';
import { COIN_LIMIT_TEXT, fitCoins, type CoinLimit } from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  CallDoc,
  ConversationDoc,
  FriendStreakDoc,
  GameScoreDoc,
  MessageDoc,
  RewardLedgerDoc,
  RewardProfileDoc,
  StreakDoc,
  StreakRecoveryDoc,
} from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { InsightsService } from '../insights/insights.service.js';
import { isMaskId, maskKey } from '../games-hub/match-mask.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService, toNotification } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS } from '../redis/redis.module.js';
import { runJob } from '../health/jobs.js';
import { EngagementService } from './engagement.service.js';
import {
  StreakPeople,
  ownerFrom,
  ownerKey,
  type Owner,
  type PersonCard,
  type Viewer,
} from './people.service.js';
import { nameOf, photoOf } from '../common/shown-user.js';

export type { Owner } from './people.service.js';
interface Person {
  name: string;
  avatarUrl: string | null;
  handle?: string | null;
}

const SWEEP_MS = 5 * 60_000;
const OWNER_TTL_MS = 10 * 60_000;
const LB_TTL_S = 40 * 86_400;
const MIN_COMMUNITY_CHARS = 15;
const MIN_STATUS_CHARS = 10;

/** What a qualifying action gives. */
interface Activity {
  kind: ActivityId;
  /** Unique per action (the same key never counts twice). */
  key: string;
  /** Only games set this (Console → Game rewards); the rest pays the Console's points. */
  xp?: number;
  at?: Date;
  /** Leaderboard points (besides XP). */
  board?: { board: StreakBoard; points: number };
  /** Rewards history line (defaults per kind). */
  title?: string;
  detail?: string;
  ref?: RewardRef;
  /** Game rewards: the activity's points use this daily game cap, not the XP cap. */
  gameCap?: { day: number; week: number };
}

/** Something worth showing on StreakSphere, once per person and key. */
export interface Achievement {
  key: string;
  type: AchievementType;
  title: string;
  body: string;
  emoji: string;
  color: string;
  /** The streak it is about, which gives its category. */
  streak?: StreakId;
  categoryId?: string;
  days?: number;
  points?: number;
  badge?: Pick<BadgeInfo, 'title' | 'emoji' | 'color' | 'rarity'>;
  communityId?: string;
  major?: boolean;
}
export interface SphereHooks {
  achieved(o: Owner, a: Achievement): Promise<void>;
  /** The SampConnect streak moved on by a day. */
  extended(o: Owner, days: number): Promise<void>;
  /** The app was opened: is there a new community challenge? */
  opened(o: Owner, ctx: TenantContext): Promise<void>;
  sweep(now: Date): Promise<void>;
  daily(now: Date): Promise<void>;
}
/** Shorter streaks are celebrated privately, so StreakSphere never fills up with small news. */
const SHARE_FROM_DAYS = 7;
const MAJOR_DAYS = 30;

/** Where a credit comes from: one rewards history row (docs/streaks.md → Rewards wallet). */
export interface XpSource {
  /** Unique per person: the same credit is never written or paid twice. */
  key: string;
  category: RewardCategory;
  title: string;
  detail: string;
  ref: RewardRef | null;
}

/** Days an activity was finished, for the achievement category boards. */
type ActivityBoard = `act-${ActivityId}`;
const ACT_FILLED = 'slb:act:filled';

const ACTIVITY_TITLE: Record<ActivityId, string> = {
  status: 'Shared a status',
  content: 'Published a post',
  games: 'Finished a game',
  learning: 'Daily challenge or quiz done',
  engagement: 'Commented or replied',
  community: 'Took part in a community',
  chat: 'Real conversation',
  calls: 'Call',
  meetings: 'Attended a meeting',
  work: 'Got something done',
  network: 'New connection',
  group: 'Took part in a group',
  login: 'Daily check-in',
};
const over = (by: CoinLimit | null, limits: Record<CoinLimit, number>) =>
  COIN_LIMIT_TEXT[by ?? 'week'](limits[by ?? 'week']);
const later = (a: string | null | undefined, b: string) => (a && a > b ? a : b);
const PAUSED = 'Rewards are paused for your account by SampConnect, so this was not credited.';
const MIN_CHAT_CHARS = 10;
const MIN_CALL_SEC = 60;
const MIN_MEETING_SEC = 5 * 60;
/** Breaks found later than this (after an update, a long absence) are recorded quietly. */
const TELL_WITHIN_DAYS = 14;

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
    private readonly engagement: EngagementService,
    private readonly crowd: StreakPeople,
    insights: InsightsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    // Comments and replies on other people's things count towards Community spirit.
    insights.onRecorded((events) => {
      for (const e of events) {
        if (!e.actorId || e.actorId === e.ownerId) continue;
        // A new connection counts for both people.
        if (e.kind === 'connection.gained') {
          const { ownerId, actorId } = e;
          void this.keep(
            this.network.id().then((net) => this.trackConnection(net, ownerId, actorId)),
          ).catch(() => undefined);
          continue;
        }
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

  async onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweep() directly
    // Down for a while? That time is protected before anything is settled.
    await this.engagement.beat().catch((e) => this.log.warn(`streak beat failed: ${String(e)}`));
    this.timer = setInterval(
      () =>
        void runJob('streaks.sweep', async () => {
          if (await this.engagement.closed()) return;
          await this.engagement.beat();
          await this.sweep();
        }),
      SWEEP_MS,
    );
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
  /** Rewards & Benefits looks whether something opened (benefits.service.ts). */
  earned: ((o: Owner, points: number) => Promise<void>) | null = null;
  /** StreakSphere's part, set by StreakSocialService (docs/streaks.md → StreakSphere). */
  sphere: SphereHooks | null = null;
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

  /** Tell StreakSphere, after the work itself; it may never fail or slow the action down. */
  private share(o: Owner, a: Achievement) {
    if (!this.sphere) return;
    void this.keep(this.sphere.achieved(o, a)).catch((e) =>
      this.log.warn(`achievement ${a.key} not shared: ${String(e)}`),
    );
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
  onCallEnded(...a: Parameters<StreaksService['onCallEndedNow']>) {
    return this.keep(this.onCallEndedNow(...a));
  }
  trackWork(...a: Parameters<StreaksService['trackWorkNow']>) {
    return this.keep(this.trackWorkNow(...a));
  }
  onMessage(...a: Parameters<StreaksService['onMessageNow']>) {
    return this.keep(this.onMessageNow(...a));
  }

  // ─── identity ───────────────────────────────────────────────────────────────

  /** The streak owner for an account (cached for a few minutes; `fresh` asks again if unlinked). */
  async ownerOf(tenantId: string, userId: string, fresh = false): Promise<Owner> {
    const k = `${tenantId}:${userId}`;
    const hit = this.owners.get(k);
    if (hit && Date.now() - hit.at < OWNER_TTL_MS && !(fresh && hit.o.tenantId === tenantId))
      return hit.o;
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

  /** Finished activities on one of their days: what a turn for being active asks for. */
  async finishedOn(o: Owner, day: string): Promise<number> {
    const [row, cfg] = await Promise.all([
      this.db.for(o.tenantId).activity_days.findOne({ userId: o.userId, day }),
      this.engagement.config(),
    ]);
    return finishedActivities(cfg, row?.counts);
  }

  /** Days in a row of the SampConnect streak, as it stands now. */
  async overallDays(o: Owner): Promise<number> {
    const d = await this.db.for(o.tenantId).streaks.findOne({ userId: o.userId, kind: OVERALL });
    if (!d) return 0;
    const p = await this.profile(o);
    const day = this.dayFor(d, p.tz);
    return lookAt(
      d,
      day,
      this.breakOf(p),
      d.todayDay === day ? d.todayCount : 0,
      this.rules(OVERALL),
    ).current;
  }

  /** Accounts that should hear about an owner's changes (the network id and its work login). */
  async accountsOf(o: Owner): Promise<Owner[]> {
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
    // The Console can run everyone's days in one time zone.
    const fixed = (await this.engagement.config()).day.timeZone;
    if (fixed !== 'person') return safeTimeZone(fixed);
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
        // Travelling can cut a day short: the day of the change never counts as missed. Once
        // every two weeks, so switching time zones can't keep a streak alive.
        const day = localDayHour(new Date(), tz).day;
        const last = found.tzDays?.at(-1);
        const tzDays =
          !last || dayDiff(last, day) >= 14 ? [...(found.tzDays ?? []), day].slice(-5) : undefined;
        await t.reward_profiles.updateOne(
          { _id: found._id },
          { $set: { tz, ...(tzDays ? { tzDays } : {}) } },
        );
        found.tz = tz;
        if (tzDays) found.tzDays = tzDays;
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
    return this.crowd.prefsOf(p);
  }

  breakOf(p: RewardProfileDoc): BreakWindow | null {
    return this.crowd.breakOf(p);
  }

  /** As it looked when earned; a streak title always carries the name it has now. */
  badgeLook(b: RewardProfileDoc['badges'][number]) {
    const title = this.engagement.current().ranks.find((r) => rankBadgeId(r.days) === b.id);
    return title ? rankBadge(title) : (b.info ?? badgeInfo(b.id));
  }

  /** Badges, newest first. */
  badgesOf(p: Pick<RewardProfileDoc, 'badges'>): EarnedBadge[] {
    return p.badges
      .map((b) => {
        const info = this.badgeLook(b);
        return info ? { ...info, earnedAt: b.at.toISOString() } : null;
      })
      .filter((b): b is EarnedBadge => !!b)
      .reverse();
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
    /** Games and Brain Arena: their own limits for a day and a week. */
    game: { day: number; week: number } | null = null,
  ) {
    if (amount <= 0) return 0;
    let row: RewardLedgerDoc;
    try {
      row = await this.db.for(o.tenantId).reward_ledger.insertOne({
        ...ENGAGEMENT_LEDGER,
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
        gameCap: game?.day ?? null,
        gameWeekCap: game?.week ?? null,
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
    let levelUp: { from: number; to: number } | null = null;
    let total = 0;
    let paused = false;
    const { dailyCap: cap, weekCap, monthCap } = (await this.engagement.config()).points;
    const limits: Record<CoinLimit, number> = {
      day: cap,
      gamesDay: row.gameCap ?? 0,
      gamesWeek: row.gameWeekCap ?? 0,
      week: weekCap,
      month: monthCap,
    };
    let by: CoinLimit | null = null;
    await this.updateProfile(o, (p) => {
      if (p.recentKeys?.includes(row.key)) {
        already = true;
        return null;
      }
      paused = !!p.suspended;
      // A credit dated a little earlier (another time zone) never opens the limits again.
      const xpDay = later(p.xpDay, day);
      const gameDay = later(p.gameDay, day);
      const week = later(p.coinUse?.week, weekOf(day));
      const month = later(p.coinUse?.month, day.slice(0, 7));
      const today = p.xpDay === xpDay ? p.xpToday : 0;
      const gameToday = p.gameDay === gameDay ? (p.gameToday ?? 0) : 0;
      const sameWeek = p.coinUse?.week === week ? p.coinUse : null;
      const weekAll = sameWeek?.weekAll ?? 0;
      const weekGames = sameWeek?.weekGames ?? 0;
      const monthAll = p.coinUse?.month === month ? p.coinUse.monthAll : 0;
      const fit = fitCoins(wanted, {
        ...(row.gameCap
          ? {
              gamesDay: row.gameCap - gameToday,
              ...(row.gameWeekCap ? { gamesWeek: row.gameWeekCap - weekGames } : {}),
            }
          : row.uncapped
            ? {}
            : { day: cap - today }),
        week: weekCap - weekAll,
        month: monthCap - monthAll,
      });
      by = fit.by;
      granted = paused ? 0 : fit.granted;
      const recentKeys = [...(p.recentKeys ?? []), row.key].slice(-100);
      if (granted <= 0) return { set: { recentKeys } };
      const xp = (total = p.xp + granted);
      const level = levelFor(xp);
      levelUp = level > p.level ? { from: p.level, to: level } : null;
      return {
        set: {
          xp,
          level,
          xpDay,
          xpToday: row.uncapped || row.gameCap ? today : today + granted,
          ...(row.gameCap ? { gameDay, gameToday: gameToday + granted } : {}),
          coinUse: {
            week,
            weekAll: weekAll + granted,
            weekGames: weekGames + (row.gameCap ? granted : 0),
            month,
            monthAll: monthAll + granted,
          },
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
        {
          $set: {
            type: 'over_cap',
            status: 'completed',
            reason: paused ? PAUSED : over(by, limits),
          },
        },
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
            granted < wanted ? `Only ${granted} of ${wanted} SC fitted. ${over(by, limits)}` : null,
        },
      },
    );
    if (granted < wanted)
      await t.reward_ledger
        .insertOne({
          ...ENGAGEMENT_LEDGER,
          userId: o.userId,
          key: `${row.key}:cap`,
          type: 'over_cap',
          category: row.category,
          amount: wanted - granted,
          wanted,
          status: 'completed',
          title: row.title,
          detail: row.detail,
          reason: over(by, limits),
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
    await this.setBoard(o, 'xp', total);
    if (levelUp) await this.onLevelUp(o, levelUp);
    void this.earned?.(o, granted).catch((e) => this.log.warn(`after earning: ${String(e)}`));
    const reached = POINT_MILESTONES.filter((m) => total >= m && total - granted < m).at(-1);
    if (reached)
      this.share(o, {
        key: `points:${reached}`,
        type: 'points',
        title: `Earned ${reached.toLocaleString('en')} SC`,
        body: 'Every one of them from something really done on SampConnect.',
        emoji: '💰',
        color: '#eab308',
        major: reached >= 5000,
      });
    return granted;
  }

  private async localToday(o: Owner): Promise<string> {
    return localDayHour(new Date(), (await this.profile(o)).tz).day;
  }

  private async onLevelUp(o: Owner, { from, to: level }: { from: number; to: number }) {
    const levels = this.engagement.current().levels;
    const tier = tierFor(level, levels);
    await this.celebrate(o, {
      kind: 'level',
      title: `Level ${level}`,
      body: `You reached level ${level}. ${tier.title} ${tier.emoji}`,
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
    // One big credit can pass several levels at once.
    for (const t of LEVEL_TIERS)
      if (t.from > from && t.from <= level) await this.award(o, `level-${t.id}`);
    if (tier.from > from)
      this.share(o, {
        key: `level:${tier.id}`,
        type: 'level',
        title: `Is now ${/^[aeiou]/i.test(tier.title) ? 'an' : 'a'} ${tier.title}`,
        body: `Reached level ${level}.`,
        emoji: tier.emoji,
        color: tier.color,
        major: tier.from >= 10,
      });
  }

  /**
   * Award a badge once. Badges are kept for good: `custom` (a rank or a challenge set in the
   * Console) is stored with the badge, so changing the rules later never takes it away.
   */
  async award(
    o: Owner,
    badgeId: string,
    custom: BadgeInfo | null = null,
    quiet = false,
    /** Badges for opening the app, and those a company makes itself, bring no points. */
    pays = true,
  ): Promise<boolean> {
    const info = custom ?? badgeInfo(badgeId);
    if (!info) return false;
    const res = await this.db.for(o.tenantId).reward_profiles.updateOne(
      { userId: o.userId, 'badges.id': { $ne: badgeId } },
      {
        $push: { badges: { id: badgeId, at: new Date(), ...(custom ? { info: custom } : {}) } },
        $inc: { v: 1 },
      },
    );
    if (res.modifiedCount !== 1) return false;
    const p = await this.profile(o);
    await this.setBoard(o, 'badges', p.badges.length);
    await this.giveXp(
      o,
      pays ? BADGE_POINTS[info.rarity] : 0,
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
    if (quiet) return true;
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
    // Streak and level badges come with a milestone of their own.
    if (!custom && !/^(streak|level)-/.test(badgeId) && /^(epic|legendary)$/.test(info.rarity))
      this.share(o, {
        key: `badge:${badgeId}`,
        type: 'badge',
        title: `Unlocked the ${info.title} badge`,
        body: info.description,
        emoji: info.emoji,
        color: info.color,
        points: BADGE_POINTS[info.rarity],
        badge: info,
        major: info.rarity === 'legendary',
      });
    return true;
  }

  private async celebrate(o: Owner, c: Omit<StreakCelebration, 'id' | 'at'>) {
    const p = await this.profile(o);
    if (!this.prefsOf(p).celebrations) return;
    const item: StreakCelebration = { ...c, id: newId(), at: new Date().toISOString() };
    // "Day 8" replaces an unseen "Day 7".
    if (c.kind === 'daily')
      await this.db.for(o.tenantId).reward_profiles.updateOne({ userId: o.userId }, {
        $pull: { celebrations: { kind: 'daily' } },
        $inc: { v: 1 },
      } as never);
    await this.db
      .for(o.tenantId)
      .reward_profiles.updateOne(
        { userId: o.userId },
        { $push: { celebrations: { $each: [item], $slice: -10 } }, $inc: { v: 1 } },
      );
  }

  /** SampCoins from a part of SampConnect that keeps its own list (achievements). Once per key. */
  async bonus(
    tenantId: string,
    userId: string,
    b: { key: string; amount: number; title: string; detail: string; ref: XpSource['ref'] },
  ): Promise<number> {
    const cfg = await this.engagement.config();
    if (!cfg.enabled || b.amount <= 0) return 0;
    const o = await this.ownerOf(tenantId, userId);
    return this.giveXp(
      o,
      b.amount,
      await this.localToday(o),
      { key: b.key, category: 'achievement', title: b.title, detail: b.detail, ref: b.ref },
      true,
    );
  }

  /** Something to celebrate on the next screen, and in the bell. Never throws. */
  async moment(
    tenantId: string,
    userId: string,
    m: {
      key: string;
      celebration: Omit<StreakCelebration, 'id' | 'at'>;
      notify: { title: string; body: string } | null;
    },
  ): Promise<void> {
    try {
      const o = await this.ownerOf(tenantId, userId);
      await this.celebrate(o, m.celebration);
      if (m.notify)
        await this.notify(
          o,
          'reward_unlocked',
          m.key,
          m.notify.title,
          m.notify.body,
          'achievements',
        );
      await this.ping(o);
    } catch (e) {
      this.log.error(`Moment ${m.key}: ${(e as Error).message}`);
    }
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

  private async addBoard(o: Owner, board: StreakBoard | ActivityBoard, points: number) {
    if (points <= 0) return;
    const now = new Date();
    const m = this.redis.multi();
    for (const period of ['day', 'week', 'month'] as const) {
      const key = `slb:${board}:${periodKey(period, now)}`;
      m.zincrby(key, points, ownerKey(o));
      m.expire(key, LB_TTL_S);
    }
    // All time: XP is set from the profile itself (`setBoard`), the rest adds up here.
    if (board !== 'xp') m.zincrby(`slb:${board}:all`, points, ownerKey(o));
    await m.exec().catch(() => undefined);
  }

  /** All-time boards that show a value people hold (XP, badges, the running streak). */
  async setBoard(o: Owner, board: StreakBoard, value: number) {
    const key = `slb:${board}:all`;
    await (
      value > 0 ? this.redis.zadd(key, value, ownerKey(o)) : this.redis.zrem(key, ownerKey(o))
    ).catch(() => undefined);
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

  /** The counting rules of a streak right now. */
  rules(id: StreakId) {
    return rulesFor(this.engagement.current(), id);
  }

  /** The streak day it is for this streak: yesterday while the grace hours can still save it. */
  dayFor(d: Pick<StreakDoc, 'lastDay' | 'current'>, tz: string, at = new Date()): string {
    return streakDayFor(
      at,
      tz,
      d.current > 0 ? d.lastDay : null,
      this.engagement.current().day.graceHour,
    );
  }

  private async trackInner(tenantId: string, userId: string, a: Activity): Promise<boolean> {
    const cfg = await this.engagement.config();
    const rule = cfg.activities[a.kind];
    if (!cfg.enabled || !rule.enabled) return false;
    if ((await this.engagement.companyOf(tenantId)).off.includes(a.kind)) return false;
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
    const info = activityInfo(a.kind);
    const own = (BOOST_KINDS as readonly string[]).includes(a.kind) ? null : (a.kind as StreakKind);
    let day = localDayHour(at, tz).day;
    let step: ReturnType<typeof applyStreakDay> | null = null;

    if (own && !prefs.off.includes(own)) {
      for (let i = 0; i < 5; i++) {
        const cur = await this.streakDoc(o, own);
        day = this.dayFor(cur, tz, at);
        const count = cur.todayDay === day ? cur.todayCount + 1 : 1;
        const s =
          count === rule.perDay ? applyStreakDay(cur, day, this.breakOf(p), this.rules(own)) : null;
        const res = await t.streaks.updateOne(
          { _id: cur._id, v: cur.v },
          {
            $set: {
              ...(s ? stateOf(s.state) : {}),
              todayDay: day,
              todayCount: count,
              lastAt: at,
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
    const counts = {
      ...dayRow?.counts,
      [a.kind]: (dayRow?.counts?.[a.kind] ?? 0) + 1,
    } as Partial<Record<string, number>>;

    const base = a.kind === 'games' ? (a.xp ?? rule.points) : rule.points;
    await this.giveXp(
      o,
      Math.round((base * eventPct(cfg, at)) / 100),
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
    if (a.board) await this.addBoard(o, a.board.board, a.board.points);
    if ((counts[a.kind] ?? 0) === rule.perDay) await this.addBoard(o, `act-${a.kind}`, 1);
    if (own && step) await this.stepped(o, own, step, day, cfg);

    // The SampConnect streak: any finished activity, kept apart from the streak above.
    if (rule.overall && (counts[a.kind] ?? 0) >= rule.perDay) {
      const done = finishedActivities(cfg, counts);
      const all = await this.stepOverall(o, p, at, tz, done, cfg);
      if (all) {
        await this.stepped(o, OVERALL, all.step, all.day, cfg);
        await this.setBoard(o, 'streak', all.step.state.current);
        await this.addBoard(o, 'consistent', 1);
        const big = await this.awardRanks(o, all.step.state, cfg);
        if (!big)
          await this.celebrate(o, {
            kind: 'daily',
            title:
              all.step.state.current === 1
                ? 'Your streak has started!'
                : `${all.step.state.current} days in a row!`,
            body: cheer(all.step.state.current, cfg),
            emoji: '🔥',
            color: '#f97316',
            value: all.step.state.current,
            streak: OVERALL,
          });
        await this.nearMilestone(o, all.step.state, prefs, cfg);
        if (this.sphere)
          void this.keep(this.sphere.extended(o, all.step.state.current)).catch(() => undefined);
      }
    }
    // First finished activity of the day (opening the app is none): maybe the weekly or monthly bonus.
    if (!activeDay(cfg, dayRow?.counts) && activeDay(cfg, counts))
      await this.periodBonuses(o, day, cfg);
    // A reminder for tomorrow evening (only sent if the streak is then at risk).
    if (step && step.event !== 'none') await this.planReminder(o, day, tz, prefs);
    await this.challenges(o, tenantId, tz, cfg);
    await this.ping(o);
    return true;
  }

  /** One day before the next rank: worth knowing tonight. */
  private async nearMilestone(o: Owner, s: StreakState, prefs: StreakPrefs, cfg: EngagementConfig) {
    if (!prefs.reminders) return;
    const next = cfg.ranks.find((r) => r.days === s.current + 1 && r.days > s.longest);
    if (!next || next.days < SHARE_FROM_DAYS) return;
    await this.notify(
      o,
      'streak_near',
      'streak:next',
      `One more day to ${next.title} ${next.emoji}`,
      `Your streak is ${s.current} days. Finish something tomorrow and the ${next.days}-day rank is yours.`,
      'streaks',
    );
  }

  /** Category badges for the longest run on one of its streaks (docs/streaks.md → Categories). */
  private async awardCategories(
    o: Owner,
    id: StreakId,
    longest: number,
    cfg: EngagementConfig,
    quiet: boolean,
    have?: Set<string>,
  ) {
    for (const c of cfg.categories) {
      if (!c.enabled || longest < c.badgeDays || !c.sources.includes(id)) continue;
      const badge = categoryBadge(c);
      if (have?.has(badge.id)) continue;
      if (!(await this.award(o, badge.id, badge, quiet)) || quiet) continue;
      this.share(o, {
        key: badge.id,
        type: 'category',
        title: `Earned the ${c.label} title`,
        body: badge.description,
        emoji: c.emoji,
        color: c.color,
        categoryId: c.id,
        days: c.badgeDays,
        points: BADGE_POINTS[badge.rarity],
        badge,
      });
    }
  }

  /** Move the SampConnect streak on. Null when today was already done (or isn't yet). */
  private async stepOverall(
    o: Owner,
    p: RewardProfileDoc,
    at: Date,
    tz: string,
    done: number,
    cfg: EngagementConfig,
  ) {
    const t = this.db.for(o.tenantId);
    for (let i = 0; i < 5; i++) {
      const cur = await this.streakDoc(o, OVERALL);
      const day = this.dayFor(cur, tz, at);
      if (cur.todayDay === day && cur.todayCount >= done && cur.lastDay === day) return null;
      const step =
        done >= cfg.overallNeeds
          ? applyStreakDay(cur, day, this.breakOf(p), this.rules(OVERALL))
          : null;
      const res = await t.streaks.updateOne(
        { _id: cur._id, v: cur.v },
        {
          $set: {
            ...(step && step.event !== 'none' ? stateOf(step.state) : {}),
            todayDay: day,
            todayCount: done,
            lastAt: at,
            v: cur.v + 1,
            updatedAt: new Date(),
          },
        },
      );
      if (res.modifiedCount !== 1) continue;
      if (!step || step.event === 'none') return null;
      await this.planReminder(o, day, tz, this.prefsOf(p));
      return { step, day };
    }
    return null;
  }

  /** Points, history, milestones and tokens for a streak that moved on by a day. */
  private async stepped(
    o: Owner,
    id: StreakId,
    step: ReturnType<typeof applyStreakDay>,
    day: string,
    cfg: EngagementConfig,
  ) {
    if (step.event === 'none') return;
    const info = streakInfo(id);
    const n = step.state.current;
    // The old run ended before this activity and nobody had settled it yet.
    if (step.event === 'reset' && step.state.lost)
      await this.broke(o, [{ id, ...step.state.lost, lostDay: step.state.lost.day }], day);
    // The check-in streak is only for keeping: opening the app never pays.
    const pays = id !== 'login';
    const perDay = id === OVERALL ? cfg.points.streakDay : cfg.points.otherStreakDay;
    await this.giveXp(o, pays ? perDay : 0, day, {
      key: `sday:${id}:${day}`,
      category: 'streak',
      title: `${info.title}: day ${n}`,
      detail:
        step.event !== 'extended'
          ? 'First day of a new streak.'
          : step.freezesUsed
            ? `Streak kept going; ${step.freezesUsed} freeze${step.freezesUsed === 1 ? '' : 's'} covered missed days.`
            : 'Kept your streak going for one more day.',
      ref: { kind: 'streak', id },
    });
    if (step.freezesUsed)
      for (const d of step.state.frozenDays.slice(-step.freezesUsed))
        await this.event(o, 'frozen', id, n - 1, d, 'A freeze covered this missed day.');
    if (id === OVERALL && n % cfg.recovery.tokenEvery === 0) {
      await this.db.for(o.tenantId).reward_profiles.updateOne(
        {
          userId: o.userId,
          $or: [{ tokens: { $exists: false } }, { tokens: { $lt: MAX_RECOVERY_TOKENS } }],
        },
        { $inc: { tokens: 1, v: 1 } },
      );
    }
    await this.awardCategories(o, id, step.state.longest, cfg, false);
    if (id === OVERALL || !step.milestone) return; // ranks are the overall milestones
    const m = step.milestone;
    await this.event(o, 'milestone', id, m, day, `${info.title} reached ${m} days in a row.`);
    await this.celebrate(o, {
      kind: 'milestone',
      title: `${m}-day ${streakName(info.title)}`,
      body: `${m} days in a row. Keep the flame going!`,
      emoji: '🔥',
      color: info.color,
      value: m,
      streak: id,
    });
    const say = this.engagement.say('milestone', { days: m, streak: streakName(info.title) });
    if (say)
      await this.notify(o, 'streak_milestone', `streak:${id}`, say.title, say.body, 'streaks');
    await this.award(o, `streak-${id}-${m}`, null, false, pays);
    const bonus = pays ? milestoneBonus(m, cfg.points.milestones) : 0;
    await this.giveXp(
      o,
      bonus,
      day,
      {
        key: `ms:${id}:${m}:${day}`,
        category: 'streak',
        title: `${m}-day milestone bonus`,
        detail: `${info.title} reached ${m} days in a row.`,
        ref: { kind: 'streak', id },
      },
      true,
    );
    if (m >= SHARE_FROM_DAYS)
      this.share(o, {
        key: `ms:${id}:${m}:${day}`,
        type: 'milestone',
        title: `Reached a ${m}-day ${streakName(info.title)}`,
        body: `${m} days in a row, every one of them counted by SampConnect.`,
        emoji: info.emoji,
        color: info.color,
        streak: id,
        days: m,
        ...(bonus ? { points: bonus } : {}),
        major: m >= MAJOR_DAYS,
      });
  }

  /**
   * Ranks reached by the longest run so far. Several at once (a new rank in the Console, or
   * the first count from earlier days) are all awarded, and only the highest is celebrated.
   */
  private async awardRanks(o: Owner, s: StreakState, cfg: EngagementConfig): Promise<boolean> {
    const p = await this.profile(o);
    const have = new Set(p.badges.map((b) => b.id));
    const due = cfg.ranks
      .filter((r) => r.days <= s.longest && !have.has(`rank-${r.days}`))
      .sort((a, b) => a.days - b.days);
    const top = due.at(-1);
    let shown = false;
    for (const r of due) {
      const badge = rankBadge(r);
      // The title's own SampCoins are all it pays.
      if (!(await this.award(o, badge.id, badge, true, false))) continue;
      const day = s.longestDay ?? s.lastDay ?? localDayHour(new Date(), p.tz).day;
      await this.event(o, 'rank', OVERALL, r.days, day, `New rank: ${r.title}.`, `rank:${r.days}`);
      await this.giveXp(
        o,
        r.points,
        await this.localToday(o),
        {
          key: `rank:${r.days}`,
          category: 'achievement',
          title: `Rank: ${r.title}`,
          detail: `${r.days} days in a row on SampConnect.`,
          ref: { kind: 'rank', id: String(r.days) },
        },
        true,
      );
      if (r !== top) continue;
      shown = true;
      await this.celebrate(o, {
        kind: 'rank',
        title: r.title,
        body: `${r.description} This rank is yours for good.`,
        emoji: r.emoji,
        color: r.color,
        value: r.days,
        streak: OVERALL,
        art: cfg.ranks.map((x) => x.days).filter((d) => d <= r.days).length,
      });
      if (r.days >= SHARE_FROM_DAYS)
        this.share(o, {
          key: `rank:${r.days}`,
          type: 'rank',
          title: `Reached a ${r.days}-day streak`,
          body: `${r.title}. ${r.description}`,
          emoji: r.emoji,
          color: r.color,
          streak: OVERALL,
          days: r.days,
          points: r.points,
          badge,
          major: r.days >= MAJOR_DAYS,
        });
      const say = this.engagement.say('rank', { days: r.days, rank: `${r.title} ${r.emoji}` });
      if (say)
        await this.notify(
          o,
          'reward_unlocked',
          `badge:${badge.id}`,
          say.title,
          say.body,
          'achievements',
        );
    }
    return shown;
  }

  /** The SampConnect streak of someone who was here before it existed, from their daily records. */
  private async overallFromHistory(o: Owner): Promise<StreakState> {
    const cfg = await this.engagement.config();
    const [rows, p] = await Promise.all([
      this.db
        .for(o.tenantId)
        .activity_days.find(
          { userId: o.userId },
          { projection: { day: 1, counts: 1 }, sort: { day: -1 }, limit: 800 },
        )
        .toArray(),
      this.profile(o),
    ]);
    let s: StreakState = EMPTY_STREAK;
    for (const d of rows.reverse())
      if (finishedActivities(cfg, d.counts) >= cfg.overallNeeds)
        s = applyStreakDay(s, d.day, this.breakOf(p), rulesFor(cfg, OVERALL)).state;
    // A run that was already over starts out as ended, without a late "your streak ended".
    const { day, hour } = localDayHour(new Date(), p.tz);
    const today = hour < cfg.day.graceHour ? addDays(day, -1) : day;
    s = breakStreak(s, today, this.breakOf(p), this.rules(OVERALL)) ?? s;
    if (s.current > 0 && !p.settleAt)
      await this.db
        .for(o.tenantId)
        .reward_profiles.updateOne(
          { userId: o.userId },
          { $set: { settleAt: this.settleTime(addDays(today, 1), p.tz) } },
        );
    return s;
  }

  /** One line of the streak history. Never changed afterwards. Returns false when it's there. */
  async event(
    o: Owner,
    type: StreakEventType,
    streak: StreakId,
    length: number,
    day: string,
    detail: string,
    key = `${type}:${streak}:${day}`,
  ): Promise<boolean> {
    try {
      await this.db.for(o.tenantId).streak_events.insertOne({
        userId: o.userId,
        key,
        type,
        streak,
        length,
        day,
        detail,
        at: new Date(),
      });
      return true;
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return false;
      throw e;
    }
  }

  /** Streaks ended: history for each, and one clear moment for the one that matters most. */
  private async broke(
    o: Owner,
    list: { id: StreakId; length: number; lostDay: string }[],
    today: string,
  ) {
    const fresh: typeof list = [];
    for (const b of list) {
      const info = streakInfo(b.id);
      const isNew = await this.event(
        o,
        'broken',
        b.id,
        b.length,
        b.lostDay,
        `No activity counted on this day, so the ${b.length}-day ${streakName(info.title)} ended.`,
      );
      if (b.id === OVERALL) await this.setBoard(o, 'streak', 0);
      if (isNew && b.length >= 2 && dayDiff(b.lostDay, today) <= TELL_WITHIN_DAYS) fresh.push(b);
    }
    if (!fresh.length) return 0;
    const top =
      fresh.find((b) => b.id === OVERALL) ?? fresh.sort((a, b) => b.length - a.length)[0]!;
    const info = streakInfo(top.id);
    const more = fresh.length - 1;
    await this.celebrate(o, {
      kind: 'broken',
      title: `Your ${top.length}-day ${streakName(info.title)} has ended`,
      body: `${more ? `${more} other streak${more === 1 ? '' : 's'} ended too. ` : ''}Your badges, rank and SampCoins stay yours.`,
      emoji: '💔',
      color: '#475569',
      value: top.length,
      streak: top.id,
    });
    const p = await this.profile(o);
    if (top.length < 3 || !this.prefsOf(p).reminders) return 0;
    const say = this.engagement.say('broken', {
      days: top.length,
      streak: streakName(info.title),
    });
    if (!say) return 0;
    await this.notify(o, 'streak_broken', `streak:${top.id}`, say.title, say.body, 'streaks');
    return 1;
  }

  /**
   * The day is over: end every streak that missed it, or note the freeze that covered it. Only
   * people with a missed day get here (`settleAt`), never everyone.
   */
  async settle(o: Owner, now = new Date()): Promise<number> {
    const cfg = await this.engagement.config();
    const t = this.db.for(o.tenantId);
    const p = await this.profile(o);
    const prefs = this.prefsOf(p);
    const { day, hour } = localDayHour(now, p.tz);
    // Until the grace hours are over it is still "yesterday" for a streak.
    const today = hour < cfg.day.graceHour ? addDays(day, -1) : day;
    const brk = this.breakOf(p);
    const docs = await t.streaks.find({ userId: o.userId, current: { $gt: 0 } }).toArray();
    const ended: Parameters<StreaksService['broke']>[1] = [];
    const saved: { id: StreakId; length: number }[] = [];
    let alive = false;
    for (const d of docs) {
      const on = d.kind === OVERALL || cfg.activities[d.kind].enabled;
      if (!cfg.enabled || !on) {
        alive = true; // switched off in the Console: nothing ends meanwhile
        continue;
      }
      const rules = this.rules(d.kind);
      const next = breakStreak(d, today, brk, rules);
      if (next) {
        const res = await t.streaks.updateOne(
          { _id: d._id, v: d.v },
          { $set: { ...stateOf(next), v: d.v + 1, updatedAt: new Date() } },
        );
        // Raced with an activity: that one counted the day or ended the run itself.
        if (res.modifiedCount === 1 && (d.kind === OVERALL || !prefs.off.includes(d.kind)))
          ended.push({ id: d.kind, length: next.lost!.length, lostDay: next.lost!.day });
        continue;
      }
      alive = true;
      if (lookAt(d, today, brk, 0, rules).status !== 'frozen') continue;
      const missed = addDays(today, -1);
      if (excusedDay(missed, brk)) continue;
      if (
        await this.event(
          o,
          'frozen',
          d.kind,
          d.current,
          missed,
          'A freeze covered this missed day.',
        )
      )
        saved.push({ id: d.kind, length: d.current });
    }
    await t.reward_profiles.updateOne(
      { userId: o.userId },
      alive
        ? { $set: { settleAt: this.settleTime(addDays(today, 1), p.tz) } }
        : { $unset: { settleAt: '' } },
    );
    let sent = 0;
    if (ended.length) sent += await this.broke(o, ended, today);
    const kept =
      saved.find((x) => x.id === OVERALL) ?? saved.sort((a, b) => b.length - a.length)[0];
    if (kept) {
      const title = streakName(streakInfo(kept.id).title);
      await this.celebrate(o, {
        kind: 'frozen',
        title: `A freeze saved your ${kept.length}-day streak`,
        body: `You missed a day, so a freeze covered your ${title}. Do something today to keep it.`,
        emoji: '❄️',
        color: '#0ea5e9',
        value: kept.length,
        streak: kept.id,
      });
      const say = this.engagement.say('frozen', { days: kept.length, streak: title });
      if (say && prefs.reminders && kept.length >= 3) {
        await this.notify(o, 'streak_frozen', `streak:${kept.id}`, say.title, say.body, 'streaks');
        sent++;
      }
    }
    if (ended.length || saved.length) await this.ping(o);
    return sent;
  }

  /** Weekly and monthly bonus: enough active days in the week or month (own time zone). */
  private async periodBonuses(o: Owner, day: string, cfg: EngagementConfig) {
    const monday = weekOf(day);
    const month = day.slice(0, 7);
    const rows = await this.db
      .for(o.tenantId)
      .activity_days.find(
        { userId: o.userId, day: { $gte: monday < `${month}-01` ? monday : `${month}-01` } },
        { projection: { day: 1, counts: 1 } },
      )
      .toArray()
      .then((all) => all.filter((r) => activeDay(cfg, r.counts)));
    const week = rows.filter((r) => r.day >= monday).length;
    const inMonth = rows.filter((r) => r.day.startsWith(month)).length;
    if (week >= cfg.points.weeklyDays)
      await this.giveXp(
        o,
        cfg.points.weeklyBonus,
        day,
        {
          key: `week:${monday}`,
          category: 'bonus',
          title: 'Weekly bonus',
          detail: `Active on ${cfg.points.weeklyDays} days in the week of ${monday}.`,
          ref: { kind: 'week', id: monday },
        },
        true,
      );
    if (inMonth >= cfg.points.monthlyDays)
      await this.giveXp(
        o,
        cfg.points.monthlyBonus,
        day,
        {
          key: `month:${month}`,
          category: 'bonus',
          title: 'Monthly consistency bonus',
          detail: `Active on ${cfg.points.monthlyDays} days in ${month}.`,
          ref: null,
        },
        true,
      );
  }

  // ─── challenges ──────────────────────────────────────────────────────────────

  /**
   * The person's challenges with their progress, counted from the server's daily records.
   * A finished one pays once per round (its history row has a unique key) and is remembered.
   */
  async challenges(
    o: Owner,
    tenantId: string,
    tz: string,
    cfg: EngagementConfig,
  ): Promise<StreakChallengeView[]> {
    const today = localDayHour(new Date(), tz).day;
    const company = await this.engagement.companyOf(tenantId);
    const running = [
      ...cfg.challenges.map((c) => ({ c, id: c.id, company: false })),
      ...company.challenges.map((c) => ({ c, id: `${tenantId}-${c.id}`, company: true })),
    ]
      .map((x) => ({ ...x, win: challengeWindow(x.c, today) }))
      .filter((x): x is typeof x & { win: NonNullable<typeof x.win> } => !!x.win);
    if (!running.length || !cfg.enabled) return [];
    const t = this.db.for(o.tenantId);
    const from = running.reduce((m, x) => (x.win.start < m ? x.win.start : m), today);
    const [days, all, saved] = await Promise.all([
      t.activity_days.find({ userId: o.userId, day: { $gte: from, $lte: today } }).toArray(),
      t.streaks.findOne({ userId: o.userId, kind: OVERALL }),
      t.streak_challenges
        .find({ userId: o.userId, challengeId: { $in: running.map((x) => x.id) } })
        .toArray(),
    ]);
    const facts = {
      days,
      streak: all?.current ?? 0,
      finished: (c: Partial<Record<string, number>>) =>
        finishedActivities(cfg, c) >= cfg.overallNeeds,
    };
    const out: StreakChallengeView[] = [];
    for (const { c, id, company: own, win } of running) {
      const row = saved.find((r) => r.challengeId === id && r.round === win.key);
      const n = Math.min(c.goal, challengeProgress(c, win, facts));
      // A finished round stays finished, also when a streak ends later or the goal is raised.
      let completedAt = row?.completedAt ?? null;
      const progress = completedAt ? c.goal : n;
      if (!completedAt && (progress !== (row?.progress ?? 0) || (row && row.goal !== c.goal))) {
        const done = progress >= c.goal ? new Date() : null;
        const res = await t.streak_challenges
          .updateOne(
            { userId: o.userId, challengeId: id, round: win.key, completedAt: null },
            {
              $set: { progress, goal: c.goal, completedAt: done, at: new Date() },
            },
            { upsert: true },
          )
          .catch((e) => {
            // Two devices at once: the other one finished it.
            if (e instanceof MongoServerError && e.code === 11000) return null;
            throw e;
          });
        if (done) {
          completedAt = done;
          if (res) await this.challengeDone(o, id, win.key, c, today, own);
        }
      }
      out.push({
        id,
        title: c.title,
        description: c.description,
        emoji: c.emoji,
        color: c.color,
        level: c.level,
        metric: c.metric,
        repeat: c.repeat,
        company: own,
        start: win.start,
        end: win.end,
        goal: c.goal,
        progress,
        pct: Math.round((progress / c.goal) * 100),
        points: c.points,
        badge: c.badge,
        status: completedAt ? 'completed' : 'active',
        completedAt: completedAt?.toISOString() ?? null,
      });
    }
    return out;
  }

  private async challengeDone(
    o: Owner,
    id: string,
    round: string,
    c: Challenge,
    day: string,
    company: boolean,
  ) {
    await this.giveXp(
      o,
      c.points,
      day,
      {
        key: `chal:${id}:${round}`,
        category: 'bonus',
        title: `Challenge: ${c.title}`,
        detail: c.description,
        ref: { kind: 'challenge', id },
      },
      true,
    );
    if (c.badge)
      await this.award(
        o,
        `challenge-${id}`,
        {
          id: `challenge-${id}`,
          group: 'challenges',
          title: c.title,
          description: c.description,
          emoji: c.emoji,
          rarity:
            c.level === 'exclusive'
              ? 'legendary'
              : c.level === 'advanced'
                ? 'epic'
                : c.level === 'intermediate'
                  ? 'rare'
                  : 'common',
          color: c.color,
        },
        true,
        !company,
      );
    await this.celebrate(o, {
      kind: 'challenge',
      title: c.title,
      body: c.points ? `Challenge complete. You earned ${c.points} SC.` : 'Challenge complete.',
      emoji: c.emoji,
      color: c.color,
      value: c.points,
    });
    this.share(o, {
      key: `challenge:${id}:${round}`,
      type: 'challenge',
      title: `Completed the ${c.title} challenge`,
      body: c.description,
      emoji: c.emoji,
      color: c.color,
      points: c.points,
      major: c.level === 'exclusive',
    });
    const say = this.engagement.say('challenge', { challenge: c.title, points: c.points });
    if (say)
      await this.notify(
        o,
        'reward_challenge',
        `challenge:${id}`,
        say.title,
        say.body,
        'achievements',
      );
  }

  /** Daily check-in: the app was opened (web or phone). Once a local day. */
  async checkin(ctx: TenantContext): Promise<{ counted: boolean }> {
    const tz = await this.tzFor(ctx.tenantId, ctx.userId);
    const day = localDayHour(new Date(), tz).day;
    const counted = await this.track(ctx.tenantId, ctx.userId, {
      kind: 'login',
      key: `login:${day}`,
    });
    if (counted && this.sphere)
      void this.keep(
        this.ownerOf(ctx.tenantId, ctx.userId).then((o) => this.sphere!.opened(o, ctx)),
      ).catch(() => undefined);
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

  async streakDoc(o: Owner, kind: StreakId): Promise<StreakDoc> {
    const t = this.db.for(o.tenantId);
    const found = await t.streaks.findOne({ userId: o.userId, kind });
    if (found) return found;
    const start = kind === OVERALL ? await this.overallFromHistory(o) : EMPTY_STREAK;
    try {
      return await t.streaks.insertOne({
        userId: o.userId,
        kind,
        ...start,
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
    const t = this.db.for(o.tenantId);
    // Tomorrow is over two midnights from now (plus the grace hours): then a miss is settled.
    const settle = this.settleTime(addDays(day, 2), tz);
    await t.reward_profiles.updateOne({ userId: o.userId }, { $set: { nextReminderAt: next } });
    await t.reward_profiles.updateOne(
      {
        userId: o.userId,
        $or: [{ settleAt: null }, { settleAt: { $gt: settle } }],
      },
      { $set: { settleAt: settle } },
    );
  }

  /** The first minute after `day` started and the grace hours of the day before are over. */
  private settleTime(day: string, tz: string): Date {
    const grace = this.engagement.current().day.graceHour;
    return new Date(zonedInstant(day, grace, tz).getTime() + 60_000);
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
      board: { board: 'publishing', points: 1 },
    });
  }

  /** A post went live (Content Studio) or a Social publishing job was published. */
  private async trackContentNow(tenantId: string, userId: string, postKey: string) {
    const ok = await this.track(tenantId, userId, {
      kind: 'content',
      key: `post:${postKey}`,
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
    > & { gameCap?: { day: number; week: number } | null },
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
      xp: reward ? reward.total : row.won ? XP_RULES.game + XP_RULES.gameWin : 0,
      board: { board: 'games', points: Math.max(1, row.points) },
      title: `${row.won ? 'Won' : row.draw ? 'Drew' : 'Finished'} ${gameTitle}${diff}`,
      detail: reward
        ? `${reward.lines.join('; ')}. Credited after the server checked the finished game.`
        : `${XP_RULES.game + XP_RULES.gameWin} SC for the win. Credited after the server checked the finished game.`,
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
    msg: Pick<
      MessageDoc,
      '_id' | 'conversationId' | 'senderId' | 'content' | 'messageType' | 'attachmentIds'
    >,
  ) {
    try {
      if (msg.messageType === 'system') return;
      const cfg = await this.engagement.config();
      if (!cfg.enabled) return;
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
      // Notes to yourself are not a conversation.
      if (!conv || conv.dmKey?.startsWith('self:')) return;
      if (!conv.communityId) await this.realMessage(tenantId, conv, msg, text, day, cfg);
      if (conv.kind !== 'dm' && !conv.communityId) return;
      if (conv.communityId && text.length < MIN_COMMUNITY_CHARS) return;
      if ((await this.redis.set(gate, '1', 'EX', 2 * 86_400, 'NX')) !== 'OK') return;
      if (conv.kind === 'dm') await this.friendMessage(tenantId, conv, msg.senderId, tz);
      else if (conv.communityId) {
        const ok = await this.track(tenantId, msg.senderId, {
          kind: 'community',
          key: `comm:${conv.communityId}:${day}`,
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
          await this.teamGoal(tenantId, msg.senderId, conv.communityId, day);
        }
        await this.trackEngagement(tenantId, msg.senderId, `conv:${conv._id}`);
      }
    } catch (e) {
      this.log.warn(`message streak failed: ${String(e)}`);
    }
  }

  /** The member whose message reached the community's weekly goal shares it for the team. */
  private async teamGoal(tenantId: string, userId: string, communityId: string, day: string) {
    if (!this.sphere) return;
    const t = this.db.for(tenantId);
    const [members, raw] = await Promise.all([
      t.community_members.countDocuments({ communityId, status: 'active' }),
      this.redis.hgetall(`scomm:${communityId}`),
    ]);
    const counts = Object.fromEntries(Object.entries(raw).map(([d, n]) => [d, Number(n) || 0]));
    const c = communityChallenge(communityId, counts, members, day);
    if (!c.done) return;
    const once = `steam:${communityId}:${c.weekStart}`;
    if ((await this.redis.set(once, '1', 'EX', 8 * 86_400, 'NX')) !== 'OK') return;
    const team = await t.communities.findOne({ _id: communityId }, { projection: { name: 1 } });
    if (!team) return;
    this.share(await this.ownerOf(tenantId, userId), {
      key: `team:${communityId}:${c.weekStart}`,
      type: 'team',
      title: 'Completed a 7-day community challenge',
      body: `${members} members reached their goal of ${c.goal} active days together this week.`,
      emoji: '🤝',
      color: '#10b981',
      streak: 'community',
      communityId,
    });
  }

  /**
   * Conversation streak and group conversations: different texts of 10+ characters. After the
   * day's goal is reached a message costs one Redis read and nothing else.
   */
  private async realMessage(
    tenantId: string,
    conv: Pick<ConversationDoc, '_id' | 'kind'>,
    msg: Pick<MessageDoc, '_id' | 'senderId' | 'content' | 'attachmentIds'>,
    text: string,
    day: string,
    cfg: EngagementConfig,
  ) {
    if (msg.attachmentIds?.length && !(await this.network.isNetwork(tenantId)))
      await this.trackWork(tenantId, msg.senderId, `file:${day}`, 'Shared a file');
    if (text.length < MIN_CHAT_CHARS) return;
    if (conv.kind !== 'dm') {
      const gate = `sgrp:${tenantId}:${conv._id}:${msg.senderId}:${day}`;
      if ((await this.redis.set(gate, '1', 'EX', 2 * 86_400, 'NX')) === 'OK')
        await this.track(tenantId, msg.senderId, {
          kind: 'group',
          key: `grp:${conv._id}:${day}`,
        });
    }
    // Only the day's goal counts, so sending more is never worth more.
    const seen = `schat:${tenantId}:${msg.senderId}:${day}`;
    const needs = cfg.activities.chat.perDay;
    if ((await this.redis.scard(seen)) >= Math.max(needs, 5)) return;
    const mark = createHash('sha1').update(text.toLowerCase().replace(/\s+/g, ' ')).digest('hex');
    if ((await this.redis.sadd(seen, mark)) !== 1) return; // the same text again
    await this.redis.expire(seen, 2 * 86_400);
    await this.track(tenantId, msg.senderId, { kind: 'chat', key: `chat:${mark}:${day}` });
  }

  /** People got connected: each new person counts once, ever. */
  private async trackConnection(tenantId: string, userId: string, otherId: string) {
    const key = `con:${otherId}`;
    const before = await this.db
      .for(tenantId)
      .reward_ledger.findOne({ userId, key: `act:network:${key}` }, { projection: { _id: 1 } });
    if (before) return false; // reconnecting doesn't pay again
    return this.track(tenantId, userId, { kind: 'network', key });
  }

  /** A task was finished, an approval answered or a file shared (a work account). */
  private async trackWorkNow(tenantId: string, userId: string, key: string, title: string) {
    return this.track(tenantId, userId, { kind: 'work', key: `work:${key}`, title });
  }

  /**
   * A call ended. Counts for everyone who really talked: at least a minute with someone else
   * (each person once a day), or 5 minutes in a scheduled meeting with others.
   */
  private async onCallEndedNow(tenantId: string, call: CallDoc) {
    try {
      const cfg = await this.engagement.config();
      if (!cfg.enabled || !call.endedAt) return;
      const end = call.endedAt.getTime();
      const spans = [
        ...call.participants.map((p) => ({ id: p.userId, from: p.joinedAt, to: p.leftAt })),
        ...(call.guests ?? []).map((g) => ({
          id: `g:${g.guestId}`,
          from: g.joinedAt,
          to: g.leftAt,
        })),
      ]
        .filter((x) => x.from)
        .map((x) => ({ id: x.id, from: x.from!.getTime(), to: x.to?.getTime() ?? end }));
      if (spans.length < 2) return;
      const meeting = await this.db.for(tenantId).meetings.findOne(
        {
          conversationId: call.conversationId,
          status: 'scheduled',
          startsAt: { $lte: new Date(end) },
          endsAt: { $gte: new Date(call.startedAt.getTime() - 15 * 60_000) },
        },
        { projection: { _id: 1, title: 1 } },
      );
      for (const me of spans.filter((x) => !x.id.startsWith('g:'))) {
        const shared = spans
          .filter((x) => x.id !== me.id)
          .map((x) => ({
            id: x.id,
            sec: (Math.min(me.to, x.to) - Math.max(me.from, x.from)) / 1000,
          }));
        const tz = await this.tzFor(tenantId, me.id);
        const day = localDayHour(new Date(), tz).day;
        if (meeting && shared.some((x) => x.sec >= MIN_MEETING_SEC))
          await this.track(tenantId, me.id, {
            kind: 'meetings',
            key: `meet:${meeting._id}`,
            ref: { kind: 'activity', id: 'meetings' },
          });
        else {
          const other = shared.filter((x) => x.sec >= MIN_CALL_SEC).map((x) => x.id);
          if (other.length)
            await this.track(tenantId, me.id, {
              kind: 'calls',
              key: `call:${other.sort().slice(0, 5).join('+')}:${day}`,
              title: call.media === 'video' ? 'Video call' : 'Voice call',
            });
        }
      }
    } catch (e) {
      this.log.warn(`call streak failed: ${String(e)}`);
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
        this.sharedBreak(doc.tz),
        // Friend streaks have no freezes.
        { ...rulesFor(this.engagement.current(), 'chat'), maxFreezes: 0 },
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

  /** Protected days for something two people share (outages and maintenance only). */
  private sharedBreak(tz: string): BreakWindow | null {
    const days = this.engagement.excusedDays(tz);
    return days.length ? { from: '', until: '', days } : null;
  }
  /** The last day a friend streak counted, moved over protected days in between. */
  private friendLastDay(f: { lastDay: string | null; tz: string }, today: string): string | null {
    const brk = this.sharedBreak(f.tz);
    if (!f.lastDay || !brk) return f.lastDay;
    let last = f.lastDay;
    while (addDays(last, 1) < today && excusedDay(addDays(last, 1), brk)) last = addDays(last, 1);
    return last;
  }

  // ─── reading ─────────────────────────────────────────────────────────────────

  async overview(ctx: TenantContext): Promise<StreaksOverview> {
    const cfg = await this.engagement.config();
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const tz = await this.tzFor(ctx.tenantId, ctx.userId);
    let p = await this.profile(o, tz);
    // Someone opens the app before the sweep got to them: the truth, right away.
    if (p.settleAt && p.settleAt <= new Date()) {
      await this.settle(o);
      p = await this.profile(o, tz);
    }
    const all = await this.streakDoc(o, OVERALL);
    // Days from before ranks existed count too: hand those ranks over on the first look.
    if (cfg.enabled) await this.awardRanks(o, all, cfg);
    if (cfg.enabled) {
      const have = new Set((await this.profile(o)).badges.map((b) => b.id));
      for (const d of await this.db.for(o.tenantId).streaks.find({ userId: o.userId }).toArray())
        await this.awardCategories(o, d.kind, d.longest, cfg, true, have);
    }
    const challenges = await this.challenges(o, ctx.tenantId, tz, cfg);
    // Reading can finish a challenge (a new one in the Console): show it at once.
    p = await this.profile(o, tz);
    const prefs = this.prefsOf(p);
    const today = localDayHour(new Date(), tz).day;
    const brk = this.breakOf(p);
    const t = this.db.for(o.tenantId);
    const [docs, asked, personal] = await Promise.all([
      t.streaks.find({ userId: o.userId }).toArray(),
      t.streak_recoveries.find({ userId: o.userId, status: 'pending' }).toArray(),
      this.network.isNetwork(ctx.tenantId),
    ]);
    const view = (k: StreakId, d: StreakDoc | null, off: boolean): StreakView => {
      const v = viewOf(k, d, d ? this.dayFor(d, tz) : today, brk, off, cfg);
      if (v.restore && asked.some((r) => r.streak === k)) v.restore.pending = true;
      return v;
    };
    const byKind = new Map(docs.map((d) => [d.kind, d]));
    const streaks = STREAK_KINDS.filter((k) => cfg.activities[k].enabled).map((k) =>
      view(k, byKind.get(k) ?? null, prefs.off.includes(k)),
    );
    const overall = view(OVERALL, byKind.get(OVERALL) ?? all, false);
    const friends = await this.friendsOf(ctx, today, 20);
    const badges = this.badgesOf(p);
    const brkActive = p.breakFrom && p.breakUntil && today <= p.breakUntil;
    const rank = rankFor(cfg.ranks, overall.longest);
    return {
      tz,
      today,
      enabled: cfg.enabled,
      overall,
      todayDone: { done: overall.todayCount, needs: cfg.overallNeeds },
      endsAt: zonedInstant(
        addDays(this.dayFor(byKind.get(OVERALL) ?? all, tz), 1),
        cfg.day.graceHour,
        tz,
      ).toISOString(),
      rank,
      ranks: [...cfg.ranks]
        .sort((a, b) => a.days - b.days)
        .map((r) => ({
          ...r,
          earnedAt: badges.find((b) => b.id === `rank-${r.days}`)?.earnedAt ?? null,
        })),
      tokens: p.tokens ?? 0,
      rules: publicRules(cfg),
      challenges,
      streaks,
      friends,
      xp: xpProgress(p.xp, p.xpDay === today ? p.xpToday : 0, cfg.points.dailyCap, cfg.levels),
      badges,
      missions: missionsFor(streaks, friends, cfg, personal),
      celebrations: p.celebrations,
      breakMode: brkActive
        ? { from: p.breakFrom!, until: p.breakUntil!, nextAllowed: p.breakNextAllowed }
        : null,
      breakNextAllowed: p.breakNextAllowed,
      winRun: p.winRun,
      bestWinRun: p.bestWinRun,
      prefs,
      flame: overall.current,
      equipped: this.lockerOf(p).equipped,
      levels: cfg.levels,
      categories: cfg.categories
        .filter((c) => c.enabled)
        .map((c) => ({
          ...categoryBadge(c),
          badgeDays: c.badgeDays,
          earnedAt: badges.find((b) => b.id === categoryBadgeId(c.id))?.earnedAt ?? null,
        })),
      social: cfg.social,
      visibilityChosen: p.prefs.visibility !== undefined,
    };
  }

  /** Moments waiting to be shown (one small read: every open app asks for it). */
  async moments(ctx: TenantContext): Promise<StreakMoments> {
    const cfg = await this.engagement.config();
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    let p = await this.profile(o);
    if (p.settleAt && p.settleAt <= new Date()) {
      await this.settle(o);
      p = await this.profile(o);
    }
    const ended = [
      ...new Set(
        p.celebrations.filter((c) => c.kind === 'broken' && c.streak).map((c) => c.streak!),
      ),
    ];
    return {
      celebrations: p.celebrations,
      lost: await Promise.all(ended.map((id) => this.viewFor(ctx, id))),
      recovery: { method: cfg.recovery.method, cost: cfg.recovery.cost },
      effect: this.lockerOf(p).equipped.effect,
    };
  }

  /** One streak as it stands now. */
  async viewFor(ctx: TenantContext, id: StreakId): Promise<StreakView> {
    const cfg = await this.engagement.config();
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const p = await this.profile(o);
    const d = await this.streakDoc(o, id);
    return viewOf(id, d, this.dayFor(d, p.tz), this.breakOf(p), false, cfg);
  }

  /** What happened to my streaks: breaks, freezes, recoveries, milestones and ranks. */
  async history(ctx: TenantContext, limit = 60): Promise<StreakHistory> {
    return this.historyOf(await this.ownerOf(ctx.tenantId, ctx.userId), limit);
  }

  async historyOf(o: Owner, limit = 60): Promise<StreakHistory> {
    const t = this.db.for(o.tenantId);
    const [events, recoveries] = await Promise.all([
      t.streak_events.find({ userId: o.userId }, { sort: { at: -1 }, limit }).toArray(),
      t.streak_recoveries.find({ userId: o.userId }, { sort: { at: -1 }, limit }).toArray(),
    ]);
    return {
      events: events.map((e): StreakEvent => {
        const i = streakInfo(e.streak);
        return {
          id: e._id,
          type: e.type,
          streak: e.streak,
          title: i.title,
          emoji: i.emoji,
          length: e.length,
          day: e.day,
          detail: e.detail,
          at: e.at.toISOString(),
        };
      }),
      recoveries: recoveries.map(recoveryOut),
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
      const lastDay = this.friendLastDay(r, day);
      if (!lastDay || dayDiff(lastDay, day) > 1) continue;
      const other = r.members.find((m) => m !== ctx.userId)!;
      const who = people.get(other);
      out.push({
        conversationId: r.conversationId,
        otherUserId: other,
        name: who?.name ?? 'Someone',
        avatarUrl: who?.avatarUrl ?? null,
        current: r.current,
        longest: r.longest,
        status: friendStatus({ ...r, lastDay }, ctx.userId, day),
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  async people(tenantId: string, ids: string[]) {
    const out = new Map<string, Person>();
    if (!ids.length) return out;
    if (await this.network.isNetwork(tenantId)) {
      const net = await this.network.scoped();
      const rows = await net.network_profiles
        .find(
          { userId: { $in: [...new Set(ids)] } },
          { projection: { userId: 1, displayName: 1, avatarUrl: 1, handle: 1 } },
        )
        .toArray();
      for (const r of rows)
        out.set(r.userId, {
          name: r.displayName,
          avatarUrl: r.avatarUrl ?? null,
          handle: r.handle ?? null,
        });
    }
    const missing = ids.filter((i) => !out.has(i));
    if (missing.length) {
      const rows = await this.db
        .for(tenantId)
        .users.find(
          { _id: { $in: [...new Set(missing)] } },
          { projection: { displayName: 1, avatarKey: 1, linkedAvatarUrl: 1, shown: 1 } },
        )
        .toArray();
      for (const u of rows)
        out.set(u._id, {
          name: nameOf(u),
          avatarUrl: photoOf(u, tenantId),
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
      streaks: [ov.overall, ...ov.streaks],
      badges: ov.badges.map((b) => b.id),
      badgeInfo: (id) => ov.badges.find((b) => b.id === id) ?? null,
      tier: ov.xp.tier,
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
    const them = await this.resolve(ctx, me, userId);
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
      rank: null,
    };
    await this.engagement.config();
    const p = await this.db.for(them.tenantId).reward_profiles.findOne({ userId: them.userId });
    const fs = await this.db
      .for(ctx.tenantId)
      .friend_streaks.findOne({ members: { $all: [ctx.userId, userId] } });
    const withYou =
      fs?.lastDay &&
      dayDiff(
        this.friendLastDay(fs, localDayHour(new Date(), fs.tz).day)!,
        localDayHour(new Date(), fs.tz).day,
      ) <= 1
        ? fs.current
        : 0;
    if (!p) return { ...hidden, visible: ownerKey(me) === ownerKey(them), withYou };
    const [viewer, card] = await Promise.all([this.crowd.viewer(ctx, me), this.crowd.card(them)]);
    if (!card || !this.crowd.maySee(viewer, card)) return { ...hidden, withYou };
    const prefs = card.prefs;
    const docs = await this.db.for(them.tenantId).streaks.find({ userId: them.userId }).toArray();
    const all = docs.find((d) => d.kind === OVERALL);
    const now = (d: StreakDoc) =>
      lookAt(d, this.dayFor(d, p.tz), this.breakOf(p), 0, this.rules(d.kind)).current;
    const streaks = docs
      .filter((d): d is StreakDoc & { kind: StreakKind } => d.kind !== OVERALL)
      .filter((d) => !prefs.off.includes(d.kind))
      .map((d) => {
        const look = { current: now(d) };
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
      tier: tierFor(p.level, this.engagement.current().levels),
      flame: all ? now(all) : 0,
      streaks,
      badges: prefs.showBadges ? this.badgesOf(p).slice(0, 24) : [],
      totalCompleted: docs.reduce((n, d) => n + d.completedRuns, 0),
      rank: rankFor(this.engagement.current().ranks, all?.longest ?? 0),
      withYou,
      frame: this.lockerOf(p).equipped.frame,
      flair: this.lockerOf(p).equipped.flair,
    };
  }

  /**
   * The person behind an id the viewer has: someone in the account they look from, a person on
   * the Connect side, or a colleague (docs/streaks.md → Who sees what).
   */
  async resolve(ctx: TenantContext, me: Owner, id: string): Promise<Owner> {
    if (isMaskId(id)) {
      const real = await this.redis.hget(maskKey(ctx.tenantId, ctx.userId), id);
      if (!real) throw notFound('Person');
      return { tenantId: await this.network.id(), userId: real };
    }
    if (!/^[a-f0-9]{24}$/.test(id)) throw notFound('Person');
    if (id === ctx.userId || id === me.userId) return me;
    const net = await this.network.scoped();
    const onNet = { tenantId: await this.network.id(), userId: id };
    const here = await this.network.isNetwork(ctx.tenantId);
    if (!here) {
      const u = await this.db
        .for(ctx.tenantId)
        .users.findOne({ _id: id }, { projection: { _id: 1 } });
      if (u) return this.ownerOf(ctx.tenantId, id);
    }
    if (await net.network_profiles.findOne({ userId: id }, { projection: { _id: 1 } }))
      return onNet;
    if (here) {
      const home = (await this.crowd.viewer(ctx, me)).home;
      const u =
        home && (await this.db.for(home).users.findOne({ _id: id }, { projection: { _id: 1 } }));
      if (u) return this.ownerOf(home, id);
    }
    return { tenantId: ctx.tenantId, userId: id };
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
    const all = parse(UpdateStreakPrefsSchema, body);
    // Only what was sent: the schema fills in a default for everything else, and a default
    // must never count as somebody's own choice (above all for who sees their achievements).
    const sent = new Set(Object.keys((body ?? {}) as object));
    const patch = Object.fromEntries(
      Object.entries(all).filter(([k]) => sent.has(k)),
    ) as Partial<StreakPrefs>;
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

  /** A lost streak this person can bring back right now, or a clear reason why not. */
  async restorable(o: Owner, kind: StreakId) {
    await this.engagement.config();
    const p = await this.profile(o);
    const cur = await this.streakDoc(o, kind);
    const today = this.dayFor(cur, p.tz);
    const count = cur.todayDay === today ? cur.todayCount : 0;
    const look = lookAt(cur, today, this.breakOf(p), Math.max(count, 1), this.rules(kind));
    if (!look.restore?.available)
      throw new AppError(
        'CONFLICT',
        look.restore?.reason ?? 'This streak can’t be restored right now',
        { reason: 'not_restorable' },
      );
    // The day may be over without anyone having settled it yet.
    if (cur.current > 0 && look.status === 'lost') {
      await this.settle(o);
      return { p, cur: await this.streakDoc(o, kind), today, count, look };
    }
    return { p, cur, today, count, look };
  }

  /**
   * Bring a lost streak back by doing the activity again, with a recovery token, or by asking
   * for approval (points go through RewardsService.recover). The break stays in the history;
   * the recovery is its own event.
   */
  async restore(ctx: TenantContext, kindRaw: string): Promise<StreakView> {
    const kind = parse(StreakIdSchema, kindRaw);
    const cfg = await this.engagement.config();
    const o = await this.ownerOf(ctx.tenantId, ctx.userId);
    const { p, cur, today, count } = await this.restorable(o, kind);
    const method = cfg.recovery.method;
    if (method === 'activity') {
      if (!restoreStreak(cur, today, count, this.rules(kind)))
        throw new AppError(
          'CONFLICT',
          `Do it ${Math.max(cfg.recovery.needs, perDayOf(kind, cfg))} times today first, then restore the streak`,
          { reason: 'not_restorable' },
        );
      await this.recover(o, kind, 'activity', 0);
    } else if (method === 'token') {
      const took = await this.db
        .for(o.tenantId)
        .reward_profiles.updateOne(
          { userId: o.userId, tokens: { $gte: 1 } },
          { $inc: { tokens: -1, v: 1 } },
        );
      if (took.modifiedCount !== 1)
        throw new AppError(
          'CONFLICT',
          `You need a recovery token. You earn one every ${cfg.recovery.tokenEvery} days in a row.`,
          { reason: 'no_token' },
        );
      try {
        await this.recover(o, kind, 'token', 1);
      } catch (e) {
        await this.db
          .for(o.tenantId)
          .reward_profiles.updateOne({ userId: o.userId }, { $inc: { tokens: 1, v: 1 } });
        throw e;
      }
    } else if (method === 'approval') {
      try {
        await this.db.for(o.tenantId).streak_recoveries.insertOne({
          userId: o.userId,
          key: `ask:${kind}:${cur.lost!.day}`,
          streak: kind,
          length: cur.lost!.length,
          lostDay: cur.lost!.day,
          method,
          cost: 0,
          status: 'pending',
          at: new Date(),
          decidedAt: null,
          decidedBy: null,
          note: null,
        });
      } catch (e) {
        if (e instanceof MongoServerError && e.code === 11000)
          throw new AppError('CONFLICT', 'You already asked for this one', { reason: 'asked' });
        throw e;
      }
      this.realtime.toPlatform('platform:changed', { area: 'engagement' });
      await this.ping(o);
    } else
      throw new AppError('CONFLICT', 'This streak is restored with SampCoins', {
        reason: 'points',
      });
    const fresh = await this.streakDoc(o, kind);
    const view = viewOf(kind, fresh, this.dayFor(fresh, p.tz), this.breakOf(p), false, cfg);
    if (method === 'approval' && view.restore) view.restore.pending = true;
    return view;
  }

  /**
   * Put a lost run back. `request`: an approved recovery request (the window was open when it
   * was asked for, so it isn't checked again).
   */
  async recover(
    o: Owner,
    kind: StreakId,
    method: RecoveryMethod,
    cost: number,
    request: { id: string; by: string; note: string | null } | null = null,
  ): Promise<void> {
    const cfg = await this.engagement.config();
    const t = this.db.for(o.tenantId);
    const p = await this.profile(o);
    const cur = await this.streakDoc(o, kind);
    const today = this.dayFor(cur, p.tz);
    const count = cur.todayDay === today ? cur.todayCount : 0;
    const rules = request
      ? { ...this.rules(kind), restoreDays: 60, restoreCooldown: 0 }
      : this.rules(kind);
    const lost = cur.lost;
    const next = restoreStreak(cur, today, count, rules, method === 'activity');
    if (!next || !lost)
      throw new AppError('CONFLICT', 'This streak can’t be restored right now', {
        reason: 'not_restorable',
      });
    const res = await t.streaks.updateOne(
      { _id: cur._id, v: cur.v },
      { $set: { ...stateOf(next), v: cur.v + 1, updatedAt: new Date() } },
    );
    if (res.modifiedCount !== 1) throw new AppError('CONFLICT', 'Try again', { reason: 'busy' });
    const info = streakInfo(kind);
    const now = new Date();
    if (request)
      await t.streak_recoveries.updateOne(
        { _id: request.id },
        { $set: { status: 'done', decidedAt: now, decidedBy: request.by, note: request.note } },
      );
    else
      await t.streak_recoveries
        .insertOne({
          userId: o.userId,
          key: `rec:${kind}:${lost.day}`,
          streak: kind,
          length: lost.length,
          lostDay: lost.day,
          method,
          cost,
          status: 'done',
          at: now,
          decidedAt: now,
          decidedBy: null,
          note: null,
        })
        .catch((e) => this.log.warn(`recovery record failed: ${String(e)}`));
    await this.event(
      o,
      'recovered',
      kind,
      next.current,
      today,
      `Brought back the ${lost.length}-day run that ended on ${lost.day}.`,
    );
    await this.celebrate(o, {
      kind: 'restored',
      title: 'Streak restored',
      body: `Your ${streakName(info.title)} is back at ${next.current} days.`,
      emoji: '🦅',
      color: info.color,
      value: next.current,
      streak: kind,
    });
    const say = this.engagement.say('recovered', {
      days: next.current,
      streak: streakName(info.title),
    });
    if (say)
      await this.notify(o, 'streak_recovered', `streak:${kind}`, say.title, say.body, 'streaks');
    await this.award(o, 'restored');
    // The joined run may have passed a milestone on the way.
    if (kind === OVERALL) {
      await this.setBoard(o, 'streak', next.current);
      await this.awardRanks(o, next, cfg);
    } else
      for (const m of STREAK_MILESTONES)
        if (m <= next.current)
          await this.award(o, `streak-${kind}-${m}`, null, true, kind !== 'login');
    await this.planReminder(o, next.lastDay!, p.tz, this.prefsOf(p));
    await this.ping(o);
  }

  /** A Console Admin put a streak right (Console). Returns the length it had. */
  async correct(o: Owner, id: StreakId, current: number, reason: string): Promise<number> {
    const cfg = await this.engagement.config();
    const p = await this.profile(o);
    const cur = await this.streakDoc(o, id);
    const today = this.dayFor(cur, p.tz);
    // Still running: keep its last day. Otherwise it stands as if yesterday was done.
    const running =
      cur.current > 0 && !!cur.lastDay && dayDiff(cur.lastDay, today) <= 1 ? cur.lastDay : null;
    const lastDay = running ?? addDays(today, -1);
    const longest = Math.max(cur.longest, current);
    const res = await this.db.for(o.tenantId).streaks.updateOne(
      { _id: cur._id, v: cur.v },
      {
        $set: {
          current,
          longest,
          ...(current ? { lastDay, lost: null } : {}),
          ...(longest > cur.longest ? { longestDay: lastDay } : {}),
          v: cur.v + 1,
          updatedAt: new Date(),
        },
      },
    );
    if (res.modifiedCount !== 1) throw new AppError('CONFLICT', 'Try again', { reason: 'busy' });
    await this.event(
      o,
      'corrected',
      id,
      current,
      today,
      `SampConnect corrected this streak from ${cur.current} to ${current}: ${reason}`,
      `corrected:${id}:${newId()}`,
    );
    if (id === OVERALL) {
      await this.setBoard(o, 'streak', current);
      await this.awardRanks(o, { ...cur, current, longest, longestDay: lastDay }, cfg);
    } else
      for (const m of STREAK_MILESTONES)
        if (m <= current) await this.award(o, `streak-${id}-${m}`, null, true, id !== 'login');
    if (current) await this.planReminder(o, lastDay, p.tz, this.prefsOf(p));
    return cur.current;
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
          // Look again once the first day after the break is over.
          settleAt: this.settleTime(addDays(until, 2), p.tz),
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
            settleAt: this.settleTime(addDays(today, 1), p.tz),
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

  /**
   * People on a board this viewer may see, best first. The board everybody sees is read in
   * pieces until enough of them are visible, so a private profile never leaves a gap.
   */
  async ranked(
    viewer: Viewer,
    key: string,
    opts: { members?: string[] | null; want: number; min: number },
  ): Promise<{ card: PersonCard; score: number }[]> {
    const everyone = !opts.members;
    const out: { card: PersonCard; score: number }[] = [];
    const take = async (list: { k: string; score: number }[]) => {
      const cards = await this.crowd.cards(list.map((x) => x.k));
      for (const x of list) {
        const card = cards.get(x.k);
        if (card && this.crowd.listed(viewer, card, everyone)) out.push({ card, score: x.score });
      }
    };
    if (opts.members) {
      const scores = opts.members.length ? await this.redis.zmscore(key, ...opts.members) : [];
      await take(
        opts.members
          .map((k, i) => ({ k, score: Number(scores[i] ?? 0) }))
          .filter((x) => x.score >= opts.min),
      );
    } else
      for (let from = 0; from < 1000 && out.length < opts.want; from += 200) {
        const flat = await this.redis.zrevrange(key, from, from + 199, 'WITHSCORES');
        const list: { k: string; score: number }[] = [];
        for (let i = 0; i < flat.length; i += 2)
          if (Number(flat[i + 1]) >= opts.min)
            list.push({ k: flat[i]!, score: Number(flat[i + 1]) });
        await take(list);
        if (list.length < 200) break;
      }
    return out.sort((a, b) => b.score - a.score || a.card.key.localeCompare(b.card.key));
  }

  /** The Redis key of a category's board: its activities added up, kept for a minute. */
  async categoryBoard(c: AchievementCategory, period: StreakBoardPeriod): Promise<string> {
    const pk = periodKey(period);
    const keys = c.sources.map((s) =>
      s === OVERALL ? `slb:consistent:${pk}` : `slb:act-${s}:${pk}`,
    );
    if (keys.length === 1) return keys[0]!;
    const sum = `slbc:${[...c.sources].sort().join('+')}:${pk}`;
    if (!(await this.redis.exists(sum)))
      await this.redis
        .multi()
        .zunionstore(sum, keys.length, ...keys)
        .expire(sum, 60)
        .exec();
    return sum;
  }

  boardRow(
    viewer: Viewer,
    { card, score }: { card: PersonCard; score: number },
    rank: number,
    move: number | null,
  ): StreakLeaderboardRow {
    const cfg = this.engagement.current();
    const title = rankFor(cfg.ranks, card.streak.longest);
    const badges = card.reward && card.prefs.showBadges ? this.badgesOf(card.reward) : [];
    const level = card.reward?.level ?? 1;
    const who = this.crowd.person(viewer, card);
    return {
      userId: who.userId,
      name: who.name,
      avatarUrl: who.avatarUrl,
      handle: who.handle,
      score,
      rank,
      level,
      streak: card.streak.current,
      badges: card.reward?.badges.length ?? 0,
      title: title ? { title: title.title, emoji: title.emoji, color: title.color } : null,
      move,
      me: who.me,
      longest: card.streak.longest,
      status: card.streak.status,
      points: card.reward?.xp ?? 0,
      tier: tierFor(level, cfg.levels),
      latest: badges[0]
        ? { title: badges[0].title, emoji: badges[0].emoji, at: badges[0].earnedAt }
        : null,
      topBadges: showcaseOf(badges, card.prefs.showcase, 3).map((b) => ({
        title: b.title,
        emoji: b.emoji,
        color: b.color,
      })),
      outside: who.outside,
    };
  }

  async leaderboard(ctx: TenantContext, query: unknown): Promise<StreakLeaderboard> {
    const q = parse(StreakLeaderboardQuerySchema, query);
    const cfg = await this.engagement.config();
    const me = await this.ownerOf(ctx.tenantId, ctx.userId);
    const myProfile = await this.profile(me);
    const category = q.category
      ? cfg.categories.find((c) => c.id === q.category && c.enabled)
      : undefined;
    if (q.category && !category) throw notFound('Category');
    const period: StreakBoardPeriod =
      !category && ALL_TIME_BOARDS.includes(q.board) ? 'all' : q.period;
    const empty: StreakLeaderboard = {
      board: q.board,
      period,
      circle: q.circle,
      periodKey: periodKey(period),
      rows: [],
      me: null,
      hiddenByPrefs: false,
      category: category
        ? { id: category.id, label: category.label, emoji: category.emoji, color: category.color }
        : null,
    };
    if (!cfg.boards.enabled || (q.circle === 'everyone' && !cfg.boards.everyone)) return empty;
    const key = category
      ? await this.categoryBoard(category, period)
      : `slb:${q.board}:${periodKey(period)}`;
    const viewer = await this.crowd.viewer(ctx, me);
    const netId = await this.network.id();

    // Who is in the circle (as owner keys).
    let members: string[] | null = null;
    if (q.circle === 'connections')
      members = [ownerKey(me), ...[...viewer.connected].map((id) => `${netId}:${id}`)];
    else if (q.circle === 'workspace') {
      const home = viewer.home;
      if (home && !(await this.engagement.companyOf(home)).board) return empty;
      if (!home) members = [ownerKey(me)];
      else {
        const users = await this.db
          .for(home)
          .users.find({ status: 'active' }, { projection: { _id: 1 } })
          .limit(2000)
          .toArray();
        const owners = await Promise.all(users.map((u) => this.ownerOf(home, u._id)));
        members = owners.map(ownerKey);
      }
    } else if (q.circle === 'group') {
      if (!q.group) throw new AppError('VALIDATION_FAILED', 'Pick a group');
      const rows = await this.db
        .for(ctx.tenantId)
        .conversation_members.find(
          { conversationId: q.group },
          { projection: { userId: 1 }, limit: 2000 },
        )
        .toArray();
      if (!rows.some((r) => r.userId === ctx.userId)) throw notFound('Group');
      const owners = await Promise.all(rows.map((r) => this.ownerOf(ctx.tenantId, r.userId)));
      members = [...new Set(owners.map(ownerKey))];
    }
    const mine = this.prefsOf(myProfile);
    const hiddenByPrefs = !onBoard(mine, q.circle === 'everyone');
    const ranked = await this.ranked(viewer, key, {
      members,
      want: q.q ? 1000 : q.limit,
      min: cfg.boards.minScore,
    });
    // Up or down since yesterday: the same people, in yesterday's order.
    const snap = await this.db.streakBoardSnapshots.findOne(
      { board: key, day: { $lt: periodKey('day') } },
      { sort: { day: -1 } },
    );
    const shown = new Set(ranked.map((r) => r.card.key));
    const was = new Map(
      (snap?.scores ?? [])
        .filter((x) => shown.has(x.k))
        .sort((a, b) => b.s - a.s || a.k.localeCompare(b.k))
        .map((x, i) => [x.k, i + 1]),
    );
    const row = (r: { card: PersonCard; score: number }, rank: number) => {
      const before = was.get(r.card.key);
      return this.boardRow(viewer, r, rank, before ? before - rank : null);
    };
    const text = q.q?.toLowerCase();
    const found = ranked
      .map((r, i) => ({ r, rank: i + 1 }))
      .filter(
        ({ r }) =>
          !text ||
          // A real name never finds somebody who is shown as a player.
          (this.crowd.stranger(viewer, r.card)
            ? r.card.player!.toLowerCase().includes(text)
            : r.card.name.toLowerCase().includes(text) ||
              !!r.card.handle?.toLowerCase().includes(text.replace(/^@/, ''))),
      );
    const rows = found.slice(0, q.limit).map(({ r, rank }) => row(r, rank));
    let meRow = rows.find((r) => r.me) ?? null;
    if (!meRow && !hiddenByPrefs) {
      const score = Number((await this.redis.zscore(key, ownerKey(me))) ?? 0);
      const card = score >= cfg.boards.minScore ? await this.crowd.card(me) : null;
      // Further down than was read: at least everyone above.
      if (card) {
        const above = ranked.filter((s) => s.score > score && s.card.key !== card.key).length;
        const at = ranked.findIndex((s) => s.card.key === card.key);
        meRow = row({ card, score }, at >= 0 ? at + 1 : above + 1);
      }
    }
    return { ...empty, rows, me: meRow, hiddenByPrefs };
  }

  /**
   * Fill the activity boards from the daily records once: when they are new, and again if Redis
   * was ever emptied.
   */
  private async fillActivityBoards(now: Date) {
    if ((await this.redis.set(ACT_FILLED, '1', 'NX')) !== 'OK') return;
    const cfg = this.engagement.current();
    const from = {
      day: periodKey('day', now),
      week: periodKey('week', now).slice(1),
      month: `${periodKey('month', now)}-01`,
      all: '',
    } as const;
    try {
      const kinds = [...new Set(cfg.categories.flatMap((c) => c.sources))].filter(
        (s): s is StreakKind => s !== OVERALL,
      );
      for (const period of ['day', 'week', 'month', 'all'] as const) {
        const cond = Object.fromEntries(
          kinds.map((k) => [
            k,
            {
              $sum: {
                $cond: [
                  { $gte: [{ $ifNull: [`$counts.${k}`, 0] }, cfg.activities[k].perDay] },
                  1,
                  0,
                ],
              },
            },
          ]),
        );
        const rows = this.db.streaksDue.activity_days.aggregate<
          { _id: { t: string; u: string } } & Record<string, number>
        >([
          ...(from[period] ? [{ $match: { day: { $gte: from[period] } } }] : []),
          { $group: { _id: { t: '$tenantId', u: '$userId' }, ...cond } },
        ]);
        for await (const r of rows) {
          const m = this.redis.multi();
          for (const k of kinds) {
            const key = `slb:act-${k}:${periodKey(period, now)}`;
            if ((r[k] ?? 0) > 0) m.zadd(key, r[k]!, `${r._id.t}:${r._id.u}`);
            if (period !== 'all') m.expire(key, LB_TTL_S);
          }
          await m.exec();
        }
      }
      const runs = this.db.streaksDue.streaks
        .find(
          { kind: OVERALL, totalDays: { $gt: 0 } },
          { projection: { tenantId: 1, userId: 1, totalDays: 1 } },
        )
        .batchSize(500);
      for await (const s of runs)
        await this.redis.zadd('slb:consistent:all', s.totalDays, ownerKey(s));
    } catch (e) {
      await this.redis.del(ACT_FILLED); // try again tomorrow
      throw e;
    }
  }

  /**
   * Once a day: fill the all-time boards from the database (they live in Redis, which may have
   * been emptied), keep a snapshot of every board for "up 3 places", and tell people who climbed.
   */
  private async daily(now: Date) {
    const day = periodKey('day', now);
    if ((await this.redis.set(`streaks:daily:${day}`, '1', 'EX', 2 * 86_400, 'NX')) !== 'OK')
      return;
    const due = this.db.streaksDue;
    const profiles = await due.reward_profiles
      .find({ xp: { $gt: 0 } }, { projection: { tenantId: 1, userId: 1, xp: 1, 'badges.id': 1 } })
      .sort({ xp: -1 })
      .limit(5000)
      .toArray();
    const running = await due.streaks
      .find(
        { kind: OVERALL, current: { $gt: 0 } },
        { projection: { tenantId: 1, userId: 1, current: 1 } },
      )
      .sort({ current: -1 })
      .limit(5000)
      .toArray();
    const m = this.redis.multi();
    for (const p of profiles) {
      m.zadd('slb:xp:all', p.xp, ownerKey(p));
      if (p.badges.length) m.zadd('slb:badges:all', p.badges.length, ownerKey(p));
    }
    for (const s of running) m.zadd('slb:streak:all', s.current, ownerKey(s));
    await m.exec();
    await this.fillActivityBoards(now).catch((e) =>
      this.log.warn(`category boards not filled: ${String(e)}`),
    );

    // The day that just ended, so "since yesterday" compares with a finished day.
    const end = new Date(`${day}T00:00:00Z`);
    const ended = periodKey('day', new Date(end.getTime() - 1));
    const climbed = await this.climbers(now, ended);
    for (const board of STREAK_BOARDS)
      for (const period of ['week', 'month', 'all'] as const) {
        if (period !== 'all' && ALL_TIME_BOARDS.includes(board)) continue;
        const key = `slb:${board}:${periodKey(period, new Date(end.getTime() - 1))}`;
        const flat = await this.redis.zrevrange(key, 0, 299, 'WITHSCORES');
        if (!flat.length) continue;
        const scores: { k: string; s: number }[] = [];
        for (let i = 0; i < flat.length; i += 2)
          scores.push({ k: flat[i]!, s: Number(flat[i + 1]) });
        await this.db.streakBoardSnapshots.updateOne(
          { _id: `${key}@${ended}` },
          { $set: { board: key, day: ended, at: now, scores } },
          { upsert: true },
        );
      }
    for (const c of climbed) await this.tellClimb(c);
    await this.sphere?.daily(now);
  }

  /** People who moved up at least 3 places into the top 50 of this week's board. */
  private async climbers(now: Date, ended: string) {
    const key = `slb:xp:${periodKey('week', now)}`;
    const before = await this.db.streakBoardSnapshots.findOne(
      { board: key, day: { $lt: ended } },
      { sort: { day: -1 } },
    );
    if (!before) return [];
    const was = new Map(before.scores.map((x, i) => [x.k, i + 1]));
    const top = await this.redis.zrevrange(key, 0, 49);
    return top
      .map((k, i) => ({ k, place: i + 1, places: (was.get(k) ?? 0) - (i + 1) }))
      .filter((x) => x.places >= 3);
  }

  private async tellClimb(c: { k: string; place: number; places: number }) {
    const o = ownerFrom(c.k);
    const p = await this.profile(o);
    const prefs = this.prefsOf(p);
    // Places on the board with everyone are only told to people who are on it.
    if (!prefs.boardAlerts || !onBoard(prefs, true) || p.suspended) return;
    const week = periodKey('week');
    if ((await this.redis.set(`sclimb:${c.k}:${week}`, '1', 'EX', 8 * 86_400, 'NX')) !== 'OK')
      return;
    const say = this.engagement.say('climb', { place: c.place, places: c.places });
    if (say)
      await this.notify(o, 'reward_climb', `climb:${week}`, say.title, say.body, 'achievements');
  }

  // ─── reminders ───────────────────────────────────────────────────────────────

  /** Every few minutes on one replica: due streak reminders and friend streaks at risk. */
  async sweep(now = new Date()): Promise<{ sent: number }> {
    const token = randomBytes(8).toString('hex');
    const lock = 'streaks:sweep';
    if ((await this.redis.set(lock, token, 'PX', 4 * 60_000, 'NX')) !== 'OK') return { sent: 0 };
    let sent = 0;
    try {
      await this.engagement.config();
      sent += await this.sweepSettle(now);
      sent += await this.sweepReminders(now);
      sent += await this.sweepFriends(now);
      if (this.afterSweep) await this.afterSweep(now).catch(() => 0);
      await this.sphere
        ?.sweep(now)
        .catch((e) => this.log.warn(`StreakSphere sweep failed: ${String(e)}`));
      await this.daily(now).catch((e) => this.log.warn(`daily boards failed: ${String(e)}`));
    } finally {
      if ((await this.redis.get(lock)) === token) await this.redis.del(lock);
    }
    return { sent };
  }

  /** People whose missed day is over, in batches (everyone in one zone is due at once). */
  private async sweepSettle(now: Date): Promise<number> {
    const until = Date.now() + 2 * 60_000;
    let sent = 0;
    for (;;) {
      const due = await this.db.streaksDue.reward_profiles
        .find(
          { settleAt: { $type: 'date', $lte: now } },
          { projection: { tenantId: 1, userId: 1 } },
        )
        .limit(300)
        .toArray();
      for (const p of due) {
        const o = { tenantId: p.tenantId, userId: p.userId };
        try {
          sent += await this.settle(o, now);
        } catch (e) {
          this.log.warn(`settling ${ownerKey(o)} failed: ${String(e)}`);
          // Try this one again in an hour; the rest goes on.
          await this.db
            .for(o.tenantId)
            .reward_profiles.updateOne(
              { userId: o.userId },
              { $set: { settleAt: new Date(now.getTime() + 3_600_000) } },
            );
        }
      }
      if (due.length < 300 || Date.now() > until) return sent;
    }
  }

  private async sweepReminders(now: Date): Promise<number> {
    const cfg = this.engagement.current();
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
      if (!prefs.reminders || !cfg.enabled) continue;
      const today = localDayHour(now, p.tz).day;
      const docs = (await t.streaks.find({ userId: p.userId }).toArray())
        .filter(
          (d) =>
            d.kind === OVERALL || (!prefs.off.includes(d.kind) && cfg.activities[d.kind].enabled),
        )
        .map((d) => ({ d, look: lookAt(d, today, this.breakOf(p), 0, this.rules(d.kind)) }));
      const atRisk = docs
        .filter((x) => x.look.status === 'at_risk' && x.look.current >= 3)
        // The SampConnect streak first: any activity saves it.
        .sort(
          (a, b) =>
            Number(b.d.kind === OVERALL) - Number(a.d.kind === OVERALL) ||
            b.look.current - a.look.current,
        );
      // A lost streak whose restore chance ends tonight: one warning per lost run.
      const lost = docs.filter(
        (x) => x.look.status === 'lost' && x.look.restore?.available && x.look.restore.length >= 3,
      );
      for (const x of lost) {
        const r = x.look.restore!;
        const mark = `${x.d.kind}:${r.until}`;
        if (r.until !== today || (p.expiryWarned ?? []).includes(mark)) continue;
        const info = streakInfo(x.d.kind);
        await t.reward_profiles.updateOne(
          { _id: p._id },
          { $push: { expiryWarned: { $each: [mark], $slice: -20 } } },
        );
        await this.notify(
          o,
          'reward_expiring',
          `expire:${x.d.kind}`,
          `Last day to restore your ${r.length}-day streak`,
          cfg.recovery.method === 'activity'
            ? `${info.mission} (${cfg.recovery.needs} times today), then press Restore on your ${streakName(info.title)}.`
            : `Open Streaks & Rewards today and press Restore on your ${streakName(info.title)}.`,
          'streaks',
        );
        sent++;
      }
      // Keep looking daily while a streak is at risk or can still be restored.
      if (atRisk.length || lost.some((x) => x.look.restore!.until > today))
        await t.reward_profiles.updateOne(
          { _id: p._id },
          { $set: { nextReminderAt: zonedInstant(addDays(today, 1), prefs.reminderHour, p.tz) } },
        );
      const top = atRisk[0];
      if (!top) continue;
      const info = streakInfo(top.d.kind);
      const say = this.engagement.say('reminder', {
        days: top.look.current,
        streak: streakName(info.title),
        mission: info.mission,
      });
      if (!say) continue;
      const more = atRisk.length > 1 ? ` ${atRisk.length - 1} more end tonight too.` : '';
      await this.notify(
        o,
        'streak_reminder',
        `remind:${today}`,
        say.title,
        `${say.body}${more}`,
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
      const today = localDayHour(now, f.tz).day;
      const gap = f.lastDay ? dayDiff(this.friendLastDay(f, today)!, today) : 0;
      const over = f.current > 0 && gap > 1;
      // At risk tonight: look again after midnight, when it may have ended.
      const again = f.current > 0 && gap === 1 ? zonedInstant(addDays(today, 1), 1, f.tz) : null;
      const claimed = await t.friend_streaks.updateOne(
        { _id: f._id, updatedAt: f.updatedAt },
        { $set: { riskAt: again, ...(over ? { current: 0 } : {}) } },
      );
      if (claimed.modifiedCount !== 1 || (!over && gap !== 1)) continue;
      const by = f.today?.day === today ? f.today.by : [];
      const people = await this.people(f.tenantId, f.members);
      for (const m of f.members) {
        if (!over && by.includes(m)) continue; // they already did their part
        const other = people.get(f.members.find((x) => x !== m)!)?.name ?? 'a friend';
        const o = await this.ownerOf(f.tenantId, m);
        const prefs = this.prefsOf(await this.profile(o));
        if (over) this.realtime.toUser(f.tenantId, m, 'streaks:changed', { scope: 'friends' });
        if (!prefs.reminders || !prefs.friendStreaks) continue;
        // Notifications live in the chat's account, where the chat opens.
        await this.notify(
          { tenantId: f.tenantId, userId: m },
          over ? 'streak_broken' : 'streak_at_risk',
          `fs:${f.conversationId}`,
          over
            ? `Your ${f.current}-day streak with ${other} has ended 💔`
            : `⏳ Your ${f.current}-day streak with ${other}`,
          over ? 'Say hi today and start a new one.' : 'Send a message today to keep it going.',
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
    recoveredDays: s.recoveredDays ?? [],
  };
}

/** The instant of `hour`:00 on local `day` in `tz`. */
export function zonedInstant(day: string, hour: number, tz: string): Date {
  const guess = new Date(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
  for (let i = 0; i < 2; i++) {
    const { day: d, hour: h } = localDayHour(guess, tz);
    const diffH = dayDiff(d, day) * 24 + (hour - h);
    if (diffH === 0) break;
    guess.setTime(guess.getTime() + diffH * 3_600_000);
  }
  // Zones with half or quarter hours: go back to the full local hour.
  const minute = Number(
    new Intl.DateTimeFormat('en', { timeZone: safeTimeZone(tz), minute: 'numeric' }).format(guess),
  );
  if (minute) guess.setTime(guess.getTime() - minute * 60_000);
  return guess;
}

const perDayOf = (id: StreakId, cfg: EngagementConfig) =>
  id === OVERALL ? cfg.overallNeeds : cfg.activities[id].perDay;

export function viewOf(
  kind: StreakId,
  d: StreakDoc | (StreakState & { todayDay?: string | null; todayCount?: number }) | null,
  today: string,
  brk: BreakWindow | null,
  off: boolean,
  cfg: EngagementConfig,
): StreakView {
  const info = streakInfo(kind);
  const rules = rulesFor(cfg, kind);
  const s = d ?? EMPTY_STREAK;
  const todayCount = d && 'todayDay' in d && d.todayDay === today ? (d.todayCount ?? 0) : 0;
  const look = lookAt(s, today, brk, todayCount, rules);
  // The run, day by day backwards: frozen, recovered and excused days don't add to its length.
  const frozen = new Set(s.frozenDays);
  const recovered = new Set(s.recoveredDays ?? []);
  const run = new Map<string, StreakView['recent'][number]['state']>();
  if (s.lastDay && look.current > 0) {
    let left = s.current;
    for (let day = s.lastDay, i = 0; left > 0 && i < 40; day = addDays(day, -1), i++) {
      if (frozen.has(day)) run.set(day, 'frozen');
      else if (recovered.has(day)) run.set(day, 'recovered');
      else if (!excusedDay(day, brk)) {
        run.set(day, 'done');
        left--;
      }
    }
  }
  const recent: StreakView['recent'] = [];
  for (let i = 13; i >= 0; i--) {
    const day = addDays(today, -i);
    let state = run.get(day);
    if (!state && brk && day >= brk.from && day <= brk.until) state = 'paused';
    if (!state && excusedDay(day, brk)) state = 'protected';
    if (day === today && state !== 'done') state = 'today';
    recent.push({ day, state: state ?? 'missed' });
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
    perDay: perDayOf(kind, cfg),
    freezes: s.freezes,
    freezesPending: look.freezesPending,
    totalDays: s.totalDays,
    completedRuns: s.completedRuns,
    nextMilestone: nextMilestone(
      look.current,
      [...rules.milestones].sort((a, b) => a - b),
    ),
    // Bringing it back by activity also needs today itself to be done.
    restore:
      off || !look.restore
        ? null
        : {
            ...look.restore,
            needed: look.restore.needed ? Math.max(look.restore.needed, perDayOf(kind, cfg)) : 0,
          },
    lost: s.lost && s.lost.length > look.current ? s.lost : null,
    lastAt: (d && 'lastAt' in d && d.lastAt?.toISOString()) || null,
    off,
    recent,
  };
}

export function recoveryOut(
  r: Pick<
    StreakRecoveryDoc,
    | '_id'
    | 'streak'
    | 'length'
    | 'lostDay'
    | 'method'
    | 'cost'
    | 'status'
    | 'at'
    | 'decidedAt'
    | 'note'
  >,
): StreakRecovery {
  const i = streakInfo(r.streak);
  return {
    id: r._id,
    streak: r.streak,
    title: i.title,
    emoji: i.emoji,
    length: r.length,
    lostDay: r.lostDay,
    method: r.method,
    cost: r.cost,
    status: r.status,
    at: r.at.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null,
    note: r.note,
  };
}

/** A warm line for the day's flame. */
function cheer(days: number, cfg: EngagementConfig): string {
  const next = nextMilestone(
    days,
    cfg.ranks.map((r) => r.days).sort((a, b) => a - b),
  );
  const rank = cfg.ranks.find((r) => r.days === next);
  if (days === 1) return 'Come back tomorrow to make it two.';
  if (!next || !rank) return 'You are past every rank. Legendary.';
  const left = next - days;
  return left === 1
    ? `Tomorrow you become ${rank.title} ${rank.emoji}`
    : `${left} more days until ${rank.title} ${rank.emoji}`;
}

const OPEN: Record<StreakKind, DailyMission['open']> = {
  status: 'status',
  content: 'compose',
  games: 'games',
  learning: 'daily',
  engagement: 'feed',
  community: 'communities',
  chat: 'messages',
  calls: 'calls',
  meetings: 'meetings',
  work: 'work',
  login: 'feed',
};
/** Never started: suggested in this order, the easiest first. */
const EASY: readonly StreakKind[] = [
  'chat',
  'status',
  'games',
  'engagement',
  'work',
  'content',
  'calls',
  'learning',
  'community',
  'meetings',
];

/** Missions for today: what keeps a live streak first, then the rest. */
function missionsFor(
  streaks: StreakView[],
  friends: FriendStreakView[],
  cfg: EngagementConfig,
  personal: boolean,
): DailyMission[] {
  const rank = (s: StreakView) =>
    s.status === 'at_risk' || s.status === 'frozen'
      ? 0
      : s.status === 'done'
        ? 3
        : s.current > 0
          ? 1
          : 2;
  const list: DailyMission[] = streaks
    .filter((s): s is StreakView & { kind: StreakKind } => s.kind !== OVERALL)
    // Check-in counts by itself when the app opens: never a mission.
    .filter((s) => !s.off && s.kind !== 'login')
    // Meetings and work belong to a company: a personal account isn't pushed to start them.
    .filter((s) => !(personal && s.current === 0 && (s.kind === 'meetings' || s.kind === 'work')))
    .sort(
      (a, b) =>
        rank(a) - rank(b) || b.current - a.current || EASY.indexOf(a.kind) - EASY.indexOf(b.kind),
    )
    .slice(0, 3)
    .map((s) => ({
      id: s.kind,
      kind: s.kind,
      title: STREAK_INFO[s.kind].mission,
      emoji: s.emoji,
      done: s.status === 'done',
      progress: Math.min(s.todayCount, s.perDay),
      goal: s.perDay,
      xp: cfg.activities[s.kind].points * s.perDay,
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
