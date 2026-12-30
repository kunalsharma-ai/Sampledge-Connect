import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  ENGAGEMENT_LEDGER,
  REWARDS_POLICY_TEXT,
  isInAppUse,
  BADGE_POINTS,
  availablePoints,
  usablePoints,
  type BenefitWallet,
  type PointsBalance,
  type RewardTxnType,
  HUB_GAME_BY_ID,
  REDEEMABLE_ITEMS,
  REWARD_CATEGORIES,
  RedeemRequestSchema,
  RewardTxnQuerySchema,
  OVERALL,
  STREAK_KINDS,
  rewardDifficulty,
  ruleFor,
  addDays,
  badgeInfo,
  dayDiff,
  dayStreak,
  excusedDay,
  expiryNote,
  finishedActivities,
  freezeBlocked,
  localDayHour,
  lookAt,
  milestonesFor,
  periodStreaks,
  rankBadge,
  streakInfo,
  streakRuns,
  uuidv7,
  weekOf,
  type DayDetail,
  type DayKindState,
  type ExpiredReward,
  type PendingReward,
  type RedeemOption,
  type RedeemResult,
  type RewardCategory,
  type RewardTxn,
  type RewardTxnPage,
  type RewardsSummary,
  type EngagementConfig,
  type StreakDetails,
  type StreakId,
  streakName,
  activeDay,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { RewardLedgerDoc, StreakDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { GameRewardsService } from '../games-hub/game-rewards.service.js';
import { EngagementService } from './engagement.service.js';
import { StreaksService, viewOf, type Owner } from './streaks.service.js';

const PENDING_AFTER_MS = 2 * 60_000;

/**
 * Rewards wallet and streak details (docs/streaks.md → Rewards wallet, Streak details).
 * Balances come from the reward profile (xp − spent); every credit, cap cut, redemption and
 * refund is a row in `reward_ledger`. Redemption is cosmetic only: locker items and freezes.
 */
/** `availablePoints` (contracts) as a MongoDB expression, for the atomic redeem check. */
const AVAILABLE_EXPR = {
  $subtract: [
    { $add: ['$xp', { $ifNull: ['$comp.earned', 0] }, { $ifNull: ['$prizes', 0] }] },
    {
      $add: [
        { $ifNull: ['$spent', 0] },
        { $ifNull: ['$comp.deducted', 0] },
        { $ifNull: ['$lapsed', 0] },
      ],
    },
  ],
};

/** What adds to or takes from the points earned since Rewards & Benefits started. */
const FRESH_TYPES: RewardTxnType[] = [
  'earned',
  'corrected',
  'match_win',
  'match_loss',
  'match_hold',
  'match_reversal',
  'prize',
];
const freshSign = (type: RewardTxnType, sign: number | null): number =>
  sign ?? (type === 'corrected' || type === 'match_loss' ? -1 : 1);

/** What the ledger says about the balance around one change. */
const balanceOf = (after: PointsBalance | null, change: number) => {
  if (!after) return {};
  const n = availablePoints(after);
  return { balance: { before: Math.max(0, n - change), after: n } };
};

@Injectable()
export class RewardsService {
  private readonly log = new Logger('Rewards');

  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly engagement: EngagementService,
    private readonly games: GameRewardsService,
  ) {
    // Finish credits and redemptions left pending, in the streaks sweep (one replica, locked).
    this.streaks.afterSweep = (now) => this.reconcile(now);
  }

  private txnOut(r: RewardLedgerDoc): RewardTxn {
    return {
      id: r._id,
      type: r.type,
      ...(r.sign ? { sign: r.sign } : {}),
      category: r.category,
      amount: r.amount,
      wanted: r.wanted,
      status: r.status,
      title: r.title,
      detail: r.detail.replace(/^Redeemed for/, 'Unlocked for'),
      reason: r.reason,
      ref: r.ref,
      ...(r.balance ? { balance: r.balance } : {}),
      day: r.day,
      at: r.at.toISOString(),
      ...ENGAGEMENT_LEDGER,
    };
  }

  private async me(ctx: TenantContext) {
    const o = await this.streaks.ownerOf(ctx.tenantId, ctx.userId);
    const tz = await this.streaks.tzFor(ctx.tenantId, ctx.userId);
    const cfg = await this.engagement.config();
    const today = localDayHour(new Date(), tz).day;
    let p = await this.streaks.profile(o, tz);
    if (cfg.points.expireAfterDays && p.lapsedDay !== today) {
      await this.expire(o, today, cfg.points.expireAfterDays);
      p = await this.streaks.profile(o, tz);
    }
    return { o, p, tz, today, cfg, t: this.db.for(o.tenantId) };
  }

  /**
   * Points nobody used in time run out, oldest first (only when the Console sets an expiry).
   * Worked out when the wallet is opened, at most once a day; the level never drops.
   */
  private async expire(o: Owner, today: string, afterDays: number) {
    const t = this.db.for(o.tenantId);
    const [recent] = await t.reward_ledger
      .aggregate<{ points: number }>([
        {
          $match: {
            userId: o.userId,
            type: { $in: ['earned', 'prize'] },
            status: 'completed',
            day: { $gt: addDays(today, -afterDays) },
          },
        },
        { $group: { _id: null, points: { $sum: '$amount' } } },
      ])
      .toArray();
    const p = await this.streaks.profile(o);
    // What was spent came out of the oldest points.
    const old = p.xp + (p.prizes ?? 0) - (recent?.points ?? 0) - (p.spent ?? 0) - (p.lapsed ?? 0);
    const amount = Math.min(Math.max(0, old), availablePoints(p));
    const claimed = await t.reward_profiles.updateOne(
      { userId: o.userId, v: p.v },
      { $set: { lapsedDay: today }, $inc: { lapsed: amount, v: 1 } },
    );
    if (claimed.modifiedCount !== 1 || !amount) return;
    await t.reward_ledger
      .insertOne({
        ...ENGAGEMENT_LEDGER,
        userId: o.userId,
        key: `lapse:${today}`,
        type: 'lapsed',
        category: 'redeem',
        amount,
        wanted: null,
        status: 'completed',
        title: 'SampCoins expired',
        detail: `Not used within ${afterDays} days.`,
        reason: null,
        ref: null,
        day: today,
        at: new Date(),
      })
      .catch((e) => this.log.warn(`expiry row failed: ${String(e)}`));
  }

  // ─── wallet ──────────────────────────────────────────────────────────────────

  async summary(ctx: TenantContext): Promise<RewardsSummary> {
    const { o, p, today, cfg, t } = await this.me(ctx);
    const { windowDays, needs, method } = cfg.recovery;
    const monday = weekOf(today);
    const [byCat, sums, recent, overCap, docs, weekDays, unfinished] = await Promise.all([
      t.reward_ledger
        .aggregate<{ _id: RewardCategory; points: number; count: number }>([
          { $match: { userId: o.userId, type: 'earned', status: 'completed' } },
          { $group: { _id: '$category', points: { $sum: '$amount' }, count: { $sum: 1 } } },
        ])
        .toArray(),
      t.reward_ledger
        .aggregate<{ _id: null; today: number; week: number }>([
          {
            $match: {
              userId: o.userId,
              type: 'earned',
              status: 'completed',
              day: { $gte: monday < today ? monday : today },
            },
          },
          {
            $group: {
              _id: null,
              today: { $sum: { $cond: [{ $eq: ['$day', today] }, '$amount', 0] } },
              week: { $sum: { $cond: [{ $gte: ['$day', monday] }, '$amount', 0] } },
            },
          },
        ])
        .toArray(),
      t.reward_ledger.find({ userId: o.userId }, { sort: { at: -1 }, limit: 10 }).toArray(),
      t.reward_ledger
        .aggregate<{ _id: string; points: number; count: number; title: string }>([
          {
            $match: { userId: o.userId, type: 'over_cap', day: { $gte: addDays(today, -30) } },
          },
          {
            $group: {
              _id: '$day',
              points: { $sum: '$amount' },
              count: { $sum: 1 },
              title: { $first: '$title' },
            },
          },
          { $sort: { _id: -1 } },
        ])
        .toArray(),
      t.streaks.find({ userId: o.userId }).toArray(),
      // Days with something finished; opening the app is no active day.
      t.activity_days
        .find(
          { userId: o.userId, day: { $gte: monday, $lte: addDays(monday, 6) } },
          { projection: { counts: 1 } },
        )
        .toArray()
        .then((all) => all.filter((d) => activeDay(this.engagement.current(), d.counts)).length),
      this.db
        .for(ctx.tenantId)
        .game_solo.find(
          { userId: ctx.userId, status: 'playing' },
          { sort: { updatedAt: -1 }, limit: 5, projection: { log: 0 } },
        )
        .toArray(),
    ]);
    const pendingRows = await t.reward_ledger
      .find({ userId: o.userId, status: 'pending' }, { sort: { at: -1 }, limit: 20 })
      .toArray();
    const weeklyClaimed = !!(await t.reward_ledger.findOne(
      { userId: o.userId, key: `week:${monday}` },
      { projection: { _id: 1 } },
    ));
    const lifetime = p.xp;
    const redeemed = p.spent ?? 0;
    const available = availablePoints(p);
    const tracked = byCat.reduce((n, c) => n + c.points, 0);
    const prefs = this.streaks.prefsOf(p);

    // Pending: credits being written, unfinished games, restores and freezes on the way.
    const pendingItems: PendingReward[] = pendingRows.map((r) => ({
      id: `txn:${r._id}`,
      title: r.title,
      emoji: r.type === 'redeemed' ? '🛍️' : '⏳',
      points: r.amount,
      reason:
        r.type === 'redeemed'
          ? 'Your redemption is being processed. It completes or is refunded within a few minutes.'
          : (r.reason ?? 'Being credited to your balance.'),
      next: 'Nothing to do: it finishes on its own.',
      progress: null,
      ref: { kind: 'item', id: r._id },
    }));
    const gameRules = await this.games.config();
    for (const g of unfinished) {
      const game = HUB_GAME_BY_ID[g.game];
      const rule = ruleFor(gameRules, g.game);
      if (!game || !rule.enabled) continue;
      const pays = rule.base[rewardDifficulty(g.difficulty)];
      pendingItems.push({
        id: `game:${g._id}`,
        title: `${game.title} (unfinished)`,
        emoji: game.emoji,
        points: pays,
        reason:
          'SampCoins are credited only when you win or solve it and the server checked the game.',
        next: `Resume ${game.title} and win it: ${pays} SC for a good result on this level, more or less by how you play. Leaving or losing pays nothing.`,
        progress: g.progress?.pct != null ? { done: Math.round(g.progress.pct), goal: 100 } : null,
        ref: { kind: 'game', id: g._id },
      });
    }
    const expiredItems: ExpiredReward[] = overCap.map((c) => ({
      id: `cap:${c._id}`,
      title: `Over a limit on ${c._id}`,
      emoji: '⌛',
      points: c.points,
      reason: `${c.count} reward${c.count === 1 ? '' : 's'} came after a limit for the day, week or month was reached, so ${c.points} SC were not credited.`,
      day: c._id,
      ref: null,
    }));
    for (const d of docs) {
      if (d.kind !== OVERALL && (prefs.off.includes(d.kind) || !cfg.activities[d.kind].enabled))
        continue;
      const info = streakInfo(d.kind);
      const look = this.look(d, p, p.tz);
      if (look.restore && look.restore.available) {
        const todayCount = d.todayDay === today ? d.todayCount : 0;
        const comeback = p.badges.some((b) => b.id === 'restored');
        pendingItems.push({
          id: `restore:${d.kind}`,
          title: `Restore your ${look.restore.length}-day ${streakName(info.title)}`,
          emoji: '🦅',
          points: comeback ? 0 : BADGE_POINTS.common,
          reason: `Your streak ended. You can bring it back until ${look.restore.until}${comeback ? '' : ' and earn the Comeback badge'}.`,
          next:
            method === 'activity'
              ? `${info.mission}: ${Math.min(todayCount, needs)} of ${needs} done, then press Restore.`
              : 'Open the streak and press Restore.',
          progress:
            method === 'activity' ? { done: Math.min(todayCount, needs), goal: needs } : null,
          ref: { kind: 'streak', id: d.kind },
        });
      }
      if (cfg.freeze.enabled && look.current > 0 && d.freezes < cfg.freeze.max) {
        const { every } = cfg.freeze;
        const into = look.current % every;
        pendingItems.push({
          id: `freeze:${d.kind}`,
          title: `Free streak freeze: ${info.title}`,
          emoji: '❄️',
          points: 0,
          reason: `A freeze is earned every ${every} days in a row (you can hold ${cfg.freeze.max}).`,
          next: `${every - into} more day${every - into === 1 ? '' : 's'} of your ${streakName(info.title)}.`,
          progress: { done: into, goal: every },
          ref: { kind: 'streak', id: d.kind },
        });
      }
      // A lost streak whose restore chance has passed (last 30 days).
      if (
        cfg.recovery.enabled &&
        d.lost &&
        d.lost.length >= 2 &&
        dayDiff(d.lost.day, today) > windowDays &&
        dayDiff(d.lost.day, today) <= 30
      )
        expiredItems.push({
          id: `restore-ended:${d.kind}`,
          title: `Restore chance ended: ${info.title}`,
          emoji: info.emoji,
          points: 0,
          reason: `Your ${d.lost.length}-day streak could be restored until ${addDays(d.lost.day, windowDays)}.`,
          day: addDays(d.lost.day, windowDays),
          ref: { kind: 'streak', id: d.kind },
        });
    }
    if (!weeklyClaimed)
      pendingItems.push({
        id: `week:${monday}`,
        title: 'Weekly bonus',
        emoji: '🎁',
        points: cfg.points.weeklyBonus,
        reason: `Be active on ${cfg.points.weeklyDays} days this week (Monday to Sunday, your time zone).`,
        next: `${Math.max(0, cfg.points.weeklyDays - weekDays)} more active day${cfg.points.weeklyDays - weekDays === 1 ? '' : 's'} this week.`,
        progress: { done: Math.min(weekDays, cfg.points.weeklyDays), goal: cfg.points.weeklyDays },
        ref: { kind: 'week', id: monday },
      });

    return {
      ...ENGAGEMENT_LEDGER,
      available,
      lifetime: lifetime + (p.comp?.earned ?? 0),
      competitive: {
        earned: p.comp?.earned ?? 0,
        deducted: p.comp?.deducted ?? 0,
        net: (p.comp?.earned ?? 0) - (p.comp?.deducted ?? 0),
      },
      redeemed,
      pending: {
        count: pendingItems.length,
        points: pendingItems.reduce((n, x) => n + x.points, 0),
      },
      expired: {
        count: expiredItems.length,
        points: expiredItems.reduce((n, x) => n + x.points, 0),
      },
      today: sums[0]?.today ?? 0,
      thisWeek: sums[0]?.week ?? 0,
      byCategory: REWARD_CATEGORIES.map((c) => {
        const r = byCat.find((x) => x._id === c.id);
        return { id: c.id, points: r?.points ?? 0, count: r?.count ?? 0 };
      }),
      earlier: Math.max(0, lifetime - tracked),
      pendingItems,
      expiredItems,
      options: this.options(p, docs, cfg, available),
      recent: recent.map((r) => this.txnOut(r)),
      weekly: {
        days: Math.min(weekDays, 7),
        goal: cfg.points.weeklyDays,
        claimed: weeklyClaimed,
        points: cfg.points.weeklyBonus,
      },
      lapsed: p.lapsed ?? 0,
      expiryNote: expiryNote(cfg.points.expireAfterDays, windowDays),
    };
  }

  /** A streak as it stands now (rules, breaks and protected days applied). */
  private look(d: StreakDoc, p: Awaited<ReturnType<StreaksService['profile']>>, tz: string) {
    const today = this.streaks.dayFor(d, tz);
    return lookAt(
      d,
      today,
      this.streaks.breakOf(p),
      d.todayDay === today ? d.todayCount : 0,
      this.streaks.rules(d.kind),
    );
  }

  private options(
    p: Awaited<ReturnType<StreaksService['profile']>>,
    docs: StreakDoc[],
    cfg: EngagementConfig,
    available: number,
  ): RedeemOption[] {
    if (!cfg.points.redeem) return [];
    const owned = p.owned ?? [];
    const { max, cost: freezeCost } = cfg.freeze;
    const kinds = [OVERALL, ...STREAK_KINDS.filter((k) => cfg.activities[k].enabled)] as const;
    const streaks = kinds.map((k) => {
      const d = docs.find((x) => x.kind === k);
      const look = d ? this.look(d, p, p.tz) : null;
      return {
        kind: k,
        title: streakInfo(k).title,
        emoji: streakInfo(k).emoji,
        current: look?.current ?? 0,
        freezes: d?.freezes ?? 0,
      };
    });
    const anyFreezable = streaks.some((s) => !freezeBlocked(s, max));
    const short = (cost: number) =>
      available < cost ? `You need ${cost - available} more SampCoins.` : null;
    const freeze: RedeemOption = {
      id: 'freeze',
      kind: 'freeze',
      title: 'Streak freeze',
      emoji: '❄️',
      colors: ['#e0f2fe', '#38bdf8'],
      cost: freezeCost,
      description: 'Covers one missed day of a streak, so it keeps going.',
      conditions: [
        'Goes on one streak you choose, which must be running.',
        `A streak can hold at most ${max} freeze${max === 1 ? '' : 's'}.`,
        'Used automatically on a day you miss; never expires while the streak runs.',
        'SampCoins are taken only if the freeze is added; otherwise nothing is charged.',
      ],
      eligible: anyFreezable && available >= freezeCost,
      blocked: !anyFreezable
        ? `No running streak has room for a freeze (max ${max} each).`
        : short(freezeCost),
      owned: false,
      streaks,
    };
    const items: RedeemOption[] = REDEEMABLE_ITEMS.map((i) => {
      const has = owned.includes(i.id);
      return {
        id: i.id,
        kind: i.kind,
        title: i.title,
        emoji: i.emoji,
        colors: i.colors,
        cost: i.unlock.points,
        description:
          i.kind === 'frame'
            ? 'An animated ring around your profile photo.'
            : i.kind === 'flair'
              ? 'A chip beside your name on your profile.'
              : 'The confetti colours of your celebrations.',
        conditions: [
          'Yours forever once unlocked; put it on or take it off in the Locker.',
          'Spending SampCoins never lowers your level.',
          'Cosmetic only: no money value and can’t be transferred.',
        ],
        eligible: !has && available >= i.unlock.points,
        blocked: has ? 'You already have it.' : short(i.unlock.points),
        owned: has,
      };
    });
    return [...(cfg.freeze.enabled ? [freeze] : []), ...items].sort((a, b) => a.cost - b.cost);
  }

  async transactions(ctx: TenantContext, query: unknown): Promise<RewardTxnPage> {
    const q = parse(RewardTxnQuerySchema, query);
    const { o, t } = await this.me(ctx);
    const f: Filter<RewardLedgerDoc> = { userId: o.userId };
    if (q.type === 'earned')
      Object.assign(f, { type: { $in: ['earned', 'prize'] }, status: 'completed' });
    if (q.type === 'redeemed') Object.assign(f, { type: { $in: ['redeemed', 'refunded'] } });
    if (q.type === 'pending') Object.assign(f, { status: 'pending' });
    if (q.type === 'expired') Object.assign(f, { type: { $in: ['over_cap', 'lapsed'] } });
    if (q.type === 'competitive')
      Object.assign(f, {
        type: { $in: ['match_win', 'match_loss', 'match_hold', 'match_reversal'] },
      });
    if (q.category) Object.assign(f, { category: q.category });
    if (q.day) Object.assign(f, { day: q.day });
    else if (q.from) Object.assign(f, { day: { $gte: q.from } });
    if (q.before) {
      const b = await t.reward_ledger.findOne({ _id: q.before, userId: o.userId });
      // Several rows can carry the same moment; the id keeps them apart, so none is skipped.
      if (b) Object.assign(f, { $or: [{ at: { $lt: b.at } }, { at: b.at, _id: { $lt: b._id } }] });
    }
    const rows = await t.reward_ledger
      .find(f, { sort: { at: -1, _id: -1 }, limit: q.limit + 1 })
      .toArray();
    const items = rows.slice(0, q.limit).map((r) => this.txnOut(r));
    return { items, next: rows.length > q.limit ? items[items.length - 1]!.id : null };
  }

  async transaction(ctx: TenantContext, id: string): Promise<RewardTxn> {
    const { o, t } = await this.me(ctx);
    const r = await t.reward_ledger.findOne({ _id: id, userId: o.userId });
    if (!r) throw notFound('Transaction');
    return this.txnOut(r);
  }

  // ─── redemption ──────────────────────────────────────────────────────────────

  /**
   * Redeem points for a cosmetic item or a streak freeze. Checked on the server: the item
   * exists, you don't have it, the streak has room, and the balance covers it at the moment of
   * the debit (one atomic update). Idempotent on `clientId`. Failures are recorded and shown.
   */
  async redeem(ctx: TenantContext, body: unknown): Promise<RedeemResult> {
    const req = parse(RedeemRequestSchema, body);
    const { o, p, today, cfg, t } = await this.me(ctx);
    if (!cfg.enabled || !cfg.points.redeem)
      throw new AppError('CONFLICT', 'Unlocking with SampCoins is switched off right now');
    if (p.suspended)
      throw new AppError('FORBIDDEN', 'Rewards are paused for your account', { reason: 'paused' });
    const key = `redeem:${req.clientId}`;
    const again = await t.reward_ledger.findOne({ userId: o.userId, key });
    if (again) return this.result(o, again);

    let cost: number;
    let title: string;
    let item: string;
    let blocked: string | null = null;
    let freezeDoc: StreakDoc | null = null;
    if (req.item === 'freeze') {
      if (!req.kind) throw new AppError('VALIDATION_FAILED', 'Pick the streak the freeze goes on');
      freezeDoc = await this.streaks.streakDoc(o, req.kind);
      const look = this.look(freezeDoc, p, p.tz);
      cost = cfg.freeze.cost;
      title = `Streak freeze: ${streakInfo(req.kind).title}`;
      item = `freeze:${req.kind}`;
      blocked = cfg.freeze.enabled
        ? freezeBlocked({ current: look.current, freezes: freezeDoc.freezes }, cfg.freeze.max)
        : 'Streak freezes are switched off right now.';
    } else {
      const it = REDEEMABLE_ITEMS.find((i) => i.id === req.item);
      if (!it) throw new AppError('VALIDATION_FAILED', 'Unknown item');
      cost = it.unlock.points;
      title = `${it.emoji} ${it.title}`;
      item = it.id;
      if ((p.owned ?? []).includes(it.id)) blocked = 'You already have this item.';
    }
    const available = availablePoints(p);
    if (!blocked && available < cost)
      blocked = `Not enough SampCoins: you have ${available}, it needs ${cost}.`;

    let row: RewardLedgerDoc;
    try {
      row = await t.reward_ledger.insertOne({
        ...ENGAGEMENT_LEDGER,
        userId: o.userId,
        key,
        type: 'redeemed',
        category: 'redeem',
        amount: cost,
        wanted: null,
        status: blocked ? 'failed' : 'pending',
        title,
        detail: blocked ? 'Nothing was charged.' : `Unlocked for ${cost} SC.`,
        reason: blocked ?? 'Being processed.',
        ref: { kind: 'item', id: item },
        item,
        day: today,
        at: new Date(),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const r = await t.reward_ledger.findOne({ userId: o.userId, key });
        if (r) return this.result(o, r);
      }
      throw e;
    }
    if (blocked) return this.result(o, row);
    return this.result(o, await this.applyRedemption(o, row));
  }

  /**
   * Bring a lost streak back with points (when the Console set recovery to points). The points
   * come back by themselves if the streak can't be restored after all.
   */
  async recover(ctx: TenantContext, kind: StreakId): Promise<void> {
    const { o, p, today, cfg, t } = await this.me(ctx);
    if (p.suspended)
      throw new AppError('FORBIDDEN', 'Rewards are paused for your account', { reason: 'paused' });
    await this.streaks.restorable(o, kind);
    const cost = cfg.recovery.cost;
    if (availablePoints(p) < cost)
      throw new AppError(
        'CONFLICT',
        `Not enough SampCoins: you have ${availablePoints(p)}, it needs ${cost}.`,
        { reason: 'points' },
      );
    const title = `Restore: ${streakInfo(kind).title}`;
    const row = await t.reward_ledger.insertOne({
      ...ENGAGEMENT_LEDGER,
      userId: o.userId,
      key: `recover:${kind}:${uuidv7()}`,
      type: 'redeemed',
      category: 'redeem',
      amount: cost,
      wanted: null,
      status: 'pending',
      title,
      detail: `Paid ${cost} SC to bring the streak back.`,
      reason: 'Being processed.',
      ref: { kind: 'streak', id: kind },
      item: `recover:${kind}`,
      day: today,
      at: new Date(),
    });
    const done = await this.applyRedemption(o, row);
    if (done.status !== 'completed')
      throw new AppError('CONFLICT', done.reason ?? 'This streak can’t be restored right now');
  }

  /** The points of a redemption that couldn't be delivered go back. */
  private async refund(o: Owner, row: RewardLedgerDoc, reason: string, detail: string) {
    const t = this.db.for(o.tenantId);
    await t.reward_profiles.updateOne({ userId: o.userId }, { $inc: { spent: -row.amount, v: 1 } });
    await t.reward_ledger.updateOne(
      { _id: row._id },
      { $set: { status: 'failed', detail: `Refunded ${row.amount} SC.`, reason } },
    );
    await t.reward_ledger
      .insertOne({
        ...ENGAGEMENT_LEDGER,
        userId: o.userId,
        key: `${row.key}:refund`,
        type: 'refunded',
        category: 'redeem',
        amount: row.amount,
        wanted: null,
        status: 'completed',
        title: `Refund: ${row.title}`,
        detail,
        reason: null,
        ref: row.ref,
        day: row.day,
        at: new Date(),
      })
      .catch(() => undefined);
    await this.streaks.ping(o);
    return (await t.reward_ledger.findOne({ _id: row._id }))!;
  }

  /** Debit and deliver a pending redemption (also finishes ones a crash left pending). */
  private async applyRedemption(o: Owner, row: RewardLedgerDoc): Promise<RewardLedgerDoc> {
    const t = this.db.for(o.tenantId);
    // Points only ever become something inside the app (rewards-policy.ts).
    if (!row.item || !isInAppUse(row.item))
      throw new AppError('FORBIDDEN', REWARDS_POLICY_TEXT, { reason: 'rewards_policy' });
    const isItem = !!row.item && !/^(freeze|recover):/.test(row.item);
    // Atomic: only if the balance covers it and this redemption wasn't charged yet.
    const debit = await t.reward_profiles.updateOne(
      {
        userId: o.userId,
        recentKeys: { $ne: row.key },
        $expr: { $gte: [AVAILABLE_EXPR, row.amount] },
      },
      {
        $inc: { spent: row.amount, v: 1 },
        $push: { recentKeys: { $each: [row.key], $slice: -100 } },
        ...(isItem ? { $addToSet: { owned: row.item! } } : {}),
      },
    );
    let charged = debit.modifiedCount === 1;
    if (!charged) {
      const p = await this.streaks.profile(o);
      charged = !!p.recentKeys?.includes(row.key); // charged earlier (a retry)
      if (!charged) {
        await t.reward_ledger.updateOne(
          { _id: row._id },
          {
            $set: {
              status: 'failed',
              detail: 'Nothing was charged.',
              reason: `Not enough SampCoins: you have ${availablePoints(p)}, it needs ${row.amount}.`,
            },
          },
        );
        return (await t.reward_ledger.findOne({ _id: row._id }))!;
      }
    }
    if (row.item?.startsWith('freeze:')) {
      const kind = row.item.slice(7) as StreakId;
      const { max } = (await this.engagement.config()).freeze;
      const add = await t.streaks.updateOne(
        { userId: o.userId, kind, freezes: { $lt: max }, freezeKeys: { $ne: row.key } },
        {
          $inc: { freezes: 1, v: 1 },
          $push: { freezeKeys: { $each: [row.key], $slice: -20 } },
          $set: { updatedAt: new Date() },
        },
      );
      const had = await t.streaks.findOne({ userId: o.userId, kind, freezeKeys: row.key });
      if (add.modifiedCount !== 1 && !had) {
        // The streak filled up meanwhile: give the points back.
        return this.refund(
          o,
          row,
          `The streak already has the most freezes (${max}).`,
          'The freeze couldn’t be added, so the SampCoins came back.',
        );
      }
    }
    if (row.item?.startsWith('recover:')) {
      const kind = row.item.slice(8) as StreakId;
      // Already brought back before a crash?
      const had = await t.streak_recoveries.findOne({
        userId: o.userId,
        streak: kind,
        method: 'points',
        status: 'done',
        at: { $gte: row.at },
      });
      if (!had)
        try {
          await this.streaks.recover(o, kind, 'points', row.amount);
        } catch (e) {
          if (!(e instanceof AppError)) throw e;
          return this.refund(
            o,
            row,
            'This streak can’t be restored any more.',
            'The streak couldn’t be restored, so the SampCoins came back.',
          );
        }
      await t.reward_ledger.updateOne(
        { _id: row._id },
        { $set: { status: 'completed', reason: null } },
      );
      await this.streaks.ping(o);
      return (await t.reward_ledger.findOne({ _id: row._id }))!;
    }
    await t.reward_ledger.updateOne(
      { _id: row._id },
      { $set: { status: 'completed', reason: null } },
    );
    await this.streaks.notify(
      o,
      'reward_redeemed',
      `redeem:${row._id}`,
      `Unlocked: ${row.title}`,
      `You used ${row.amount} SC. ${isItem ? 'Put it on in Streaks → Locker.' : 'It covers your next missed day.'}`,
      'achievements',
    );
    await this.streaks.ping(o);
    return (await t.reward_ledger.findOne({ _id: row._id }))!;
  }

  private async result(o: Owner, row: RewardLedgerDoc): Promise<RedeemResult> {
    const p = await this.streaks.profile(o);
    return {
      status: row.status,
      txn: this.txnOut(row),
      available: availablePoints(p),
    };
  }

  // ─── Rewards & Benefits (docs/rewards-benefits.md) ───────────────────────────

  /**
   * What somebody has, and what of it can be used in Rewards & Benefits: all points earned since
   * it started, and older ones up to MADP's limit.
   */
  async usable(o: Owner, startedAt: Date, oldLimit: number) {
    const t = this.db.for(o.tenantId);
    const cfg = await this.engagement.config();
    let p = await this.streaks.profile(o);
    const today = localDayHour(new Date(), p.tz).day;
    if (cfg.points.expireAfterDays && p.lapsedDay !== today) {
      await this.expire(o, today, cfg.points.expireAfterDays);
      p = await this.streaks.profile(o);
    }
    const rows = await t.reward_ledger
      .aggregate<{ _id: { type: RewardTxnType; sign: number | null }; n: number }>([
        {
          $match: {
            userId: o.userId,
            status: 'completed',
            type: { $in: FRESH_TYPES },
            at: { $gte: startedAt },
          },
        },
        {
          $group: {
            _id: { type: '$type', sign: { $ifNull: ['$sign', null] } },
            n: { $sum: '$amount' },
          },
        },
      ])
      .toArray();
    const won = rows.reduce((n, r) => n + (r._id.type === 'prize' ? r.n : 0), 0);
    const fresh = Math.max(
      0,
      rows.reduce((n, r) => n + freshSign(r._id.type, r._id.sign) * r.n, 0),
    );
    const available = availablePoints(p);
    let old = p.benefitOld;
    if (old === undefined) {
      old = Math.max(0, available - fresh);
      await t.reward_profiles.updateOne(
        { userId: o.userId, benefitOld: { $exists: false } },
        { $set: { benefitOld: old } },
      );
    }
    const used = p.benefitUsed ?? 0;
    const u = usablePoints({ available, fresh, old, oldLimit, used });
    // Points that were won never open a turn: only earned ones do.
    return { ...u, reached: Math.max(0, u.allowance - won), p, available, fresh, old, used, today };
  }

  /**
   * Takes points for a reward or a turn. One update checks the balance, the limit for old points and
   * that this key wasn't paid before, so two requests at the same moment never pay with the same
   * points. The same key again: already paid.
   */
  async payBenefit(
    o: Owner,
    x: { key: string; amount: number; allowance: number; title: string; ref: string },
  ): Promise<boolean> {
    const t = this.db.for(o.tenantId);
    const p = await this.streaks.profile(o);
    let row: RewardLedgerDoc;
    try {
      row = await t.reward_ledger.insertOne({
        ...ENGAGEMENT_LEDGER,
        userId: o.userId,
        key: x.key,
        type: 'redeemed',
        category: 'redeem',
        amount: x.amount,
        wanted: null,
        status: 'pending',
        title: x.title,
        detail: `Used ${x.amount} SC in Rewards & Benefits.`,
        reason: 'Being processed.',
        ref: null,
        item: `benefit:${x.ref}`,
        day: localDayHour(new Date(), p.tz).day,
        at: new Date(),
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      row = (await t.reward_ledger.findOne({ userId: o.userId, key: x.key }))!;
      if (row.status !== 'pending') return row.status === 'completed';
    }
    const debit = await t.reward_profiles.findOneAndUpdate(
      {
        userId: o.userId,
        suspended: null,
        recentKeys: { $ne: x.key },
        $expr: {
          $and: [
            { $gte: [AVAILABLE_EXPR, x.amount] },
            { $lte: [{ $add: [{ $ifNull: ['$benefitUsed', 0] }, x.amount] }, x.allowance] },
          ],
        },
      } as never,
      {
        $inc: { spent: x.amount, benefitUsed: x.amount, v: 1 },
        $push: { recentKeys: { $each: [x.key], $slice: -100 } },
      },
      { returnDocument: 'after' },
    );
    const paid = !!debit || !!(await this.streaks.profile(o)).recentKeys?.includes(x.key);
    await t.reward_ledger.updateOne(
      { _id: row._id },
      {
        $set: paid
          ? { status: 'completed', reason: null, ...balanceOf(debit, -x.amount) }
          : { status: 'failed', detail: 'Nothing was charged.', reason: 'Not enough SampCoins.' },
      },
    );
    if (paid) await this.streaks.ping(o);
    return paid;
  }

  /** Points come back once, however often this is asked. Nothing happens when none were taken. */
  async returnBenefit(o: Owner, key: string, why: string): Promise<number> {
    const t = this.db.for(o.tenantId);
    const row = await t.reward_ledger.findOne({ userId: o.userId, key, status: 'completed' });
    if (!row) return 0;
    const back = `${key}:refund`;
    await t.reward_ledger
      .insertOne({
        ...ENGAGEMENT_LEDGER,
        userId: o.userId,
        key: back,
        type: 'refunded',
        category: 'redeem',
        amount: row.amount,
        wanted: null,
        status: 'pending',
        title: `Refund: ${row.title}`,
        detail: why,
        reason: null,
        ref: null,
        item: row.item,
        day: row.day,
        at: new Date(),
      })
      .catch((e) => {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      });
    if ((await t.reward_ledger.findOne({ userId: o.userId, key: back }))?.status !== 'pending')
      return row.amount;
    const after = await t.reward_profiles.findOneAndUpdate(
      { userId: o.userId, recentKeys: { $ne: back } },
      {
        $inc: { spent: -row.amount, benefitUsed: -row.amount, v: 1 },
        $push: { recentKeys: { $each: [back], $slice: -100 } },
      } as never,
      { returnDocument: 'after' },
    );
    await t.reward_ledger.updateOne(
      { userId: o.userId, key: back },
      { $set: { status: 'completed', ...balanceOf(after, row.amount) } },
    );
    await this.streaks.ping(o);
    return row.amount;
  }

  /** Points won on a wheel or a scratch card: added once per key, and never XP. */
  async prizeBenefit(
    o: Owner,
    x: { key: string; amount: number; title: string; ref: string },
  ): Promise<void> {
    const t = this.db.for(o.tenantId);
    const p = await this.streaks.profile(o);
    await t.reward_ledger
      .insertOne({
        ...ENGAGEMENT_LEDGER,
        userId: o.userId,
        key: x.key,
        type: 'prize',
        category: 'bonus',
        amount: x.amount,
        wanted: null,
        status: 'pending',
        title: x.title,
        detail: `Won ${x.amount} SC in Rewards & Benefits.`,
        reason: null,
        ref: null,
        item: `benefit:${x.ref}`,
        day: localDayHour(new Date(), p.tz).day,
        at: new Date(),
      })
      .catch((e) => {
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      });
    const row = await t.reward_ledger.findOne({ userId: o.userId, key: x.key });
    if (row?.status !== 'pending') return;
    const after = await t.reward_profiles.findOneAndUpdate(
      { userId: o.userId, recentKeys: { $ne: x.key } },
      {
        $inc: { prizes: x.amount, v: 1 },
        $push: { recentKeys: { $each: [x.key], $slice: -100 } },
      } as never,
      { returnDocument: 'after' },
    );
    await t.reward_ledger.updateOne(
      { _id: row._id },
      { $set: { status: 'completed', ...balanceOf(after, x.amount) } },
    );
    await this.streaks.ping(o);
  }

  /** Points by where they came from, all time. */
  async sources(o: Owner): Promise<BenefitWallet['sources']> {
    const rows = await this.db
      .for(o.tenantId)
      .reward_ledger.aggregate<{ _id: { c: string; brain: boolean }; n: number }>([
        {
          $match: {
            userId: o.userId,
            type: { $in: ['earned', 'match_win', 'prize'] },
            status: 'completed',
          },
        },
        {
          $group: {
            _id: {
              c: { $cond: [{ $eq: ['$type', 'prize'] }, 'prize', '$category'] },
              brain: { $eq: [{ $substrCP: [{ $ifNull: ['$ref.id', ''] }, 0, 5] }, 'brain'] },
            },
            n: { $sum: '$amount' },
          },
        },
      ])
      .toArray();
    const sum = new Map<BenefitWallet['sources'][number]['id'], number>();
    for (const r of rows) {
      const id =
        r._id.c === 'game'
          ? r._id.brain
            ? 'brain'
            : 'games'
          : ((
              {
                streak: 'streaks',
                daily: 'activities',
                bonus: 'activities',
                achievement: 'badges',
                prize: 'prizes',
              } as const
            )[r._id.c] ?? 'other');
      sum.set(id, (sum.get(id) ?? 0) + r.n);
    }
    return [...sum].map(([id, points]) => ({ id, points })).sort((a, b) => b.points - a.points);
  }

  /** Sweep: finish credits and redemptions a crash or restart left pending. */
  async reconcile(now = new Date()): Promise<number> {
    const rows = await this.db.streaksDue.reward_ledger
      .find({ status: 'pending', at: { $lte: new Date(now.getTime() - PENDING_AFTER_MS) } })
      .limit(200)
      .toArray();
    let n = 0;
    for (const r of rows) {
      // Rewards & Benefits finishes its own (benefits.service.ts).
      if (r.item?.startsWith('benefit:')) continue;
      const o = { tenantId: r.tenantId, userId: r.userId };
      try {
        if (r.type === 'redeemed') await this.applyRedemption(o, r);
        else await this.streaks.creditRow(o, r);
        n++;
      } catch (e) {
        this.log.warn(`reconcile ${r._id} failed: ${String(e)}`);
      }
    }
    return n;
  }

  // ─── streak details ──────────────────────────────────────────────────────────

  async details(ctx: TenantContext): Promise<StreakDetails> {
    const { o, p, tz, today, cfg, t } = await this.me(ctx);
    const brk = this.streaks.breakOf(p);
    const prefs = this.streaks.prefsOf(p);
    const [docs, rows] = await Promise.all([
      t.streaks.find({ userId: o.userId }).toArray(),
      t.activity_days.find({ userId: o.userId, day: { $gte: addDays(today, -371) } }).toArray(),
    ]);
    const byKind = new Map(docs.map((d) => [d.kind, d]));
    const kinds: StreakId[] = [OVERALL, ...STREAK_KINDS.filter((k) => cfg.activities[k].enabled)];
    const views = kinds.map((k) => {
      const d = byKind.get(k) ?? null;
      return viewOf(
        k,
        d,
        d ? this.streaks.dayFor(d, tz) : today,
        brk,
        k !== OVERALL && prefs.off.includes(k),
        cfg,
      );
    });
    const activeDays = rows
      .filter((r) => Object.values(r.counts ?? {}).some((c) => (c ?? 0) > 0))
      .map((r) => r.day)
      .sort();
    const finished = (k: StreakId, counts: Partial<Record<string, number>> | undefined) =>
      k === OVERALL
        ? finishedActivities(cfg, counts) >= cfg.overallNeeds
        : (counts?.[k] ?? 0) >= cfg.activities[k].perDay;
    const daysOf = (k: StreakId) => {
      const d = byKind.get(k);
      const days = new Set([
        ...rows.filter((r) => finished(k, r.counts)).map((r) => r.day),
        ...(d?.frozenDays ?? []),
        ...(d?.recoveredDays ?? []),
      ]);
      // A protected day in the middle of a run doesn't split it.
      for (const x of brk?.days ?? [])
        if (days.has(addDays(x, -1)) && days.has(addDays(x, 1))) days.add(x);
      return [...days];
    };
    const kindStreak = (k: StreakId) => {
      const d = byKind.get(k);
      const v = views.find((x) => x.kind === k);
      const fallback = dayStreak(daysOf(k), today);
      return {
        current: v?.current ?? 0,
        longest: Math.max(d?.longest ?? 0, fallback.longest),
        longestDay: d?.longestDay ?? fallback.longestDay,
      };
    };
    const per = kinds.map((k) => ({ k, ...kindStreak(k) }));
    const cur = [...per].sort((a, b) => b.current - a.current)[0]!;
    const best = [...per].sort((a, b) => b.longest - a.longest)[0]!;
    const earned = new Map(p.badges.map((b) => [b.id, b.at.toISOString()]));
    const { weekly, monthly } = periodStreaks(activeDays, today);
    return {
      today,
      tz,
      current: { days: cur.current, kind: cur.current ? cur.k : null },
      longest: {
        days: best.longest,
        kind: best.longest ? best.k : null,
        day: best.longest ? best.longestDay : null,
      },
      login: kindStreak('login'),
      games: kindStreak('games'),
      weekly,
      monthly,
      completion: { current: p.completionRun ?? 0, longest: p.bestCompletionRun ?? 0 },
      milestones: views.flatMap((v) =>
        milestonesFor(v, earned, byKind.get(v.kind)?.lost?.day ?? null, today, {
          restoreDays: cfg.recovery.windowDays,
          ranks: cfg.ranks,
          milestones: cfg.points.milestones,
        }),
      ),
      history: kinds
        .flatMap((k) => streakRuns(k, daysOf(k), today))
        .sort((a, b) => b.end.localeCompare(a.end) || b.days - a.days)
        .slice(0, 60),
      activeDays,
    };
  }

  /** One calendar day: what counted, XP, and per streak why it is done, frozen or missed. */
  async day(ctx: TenantContext, day: string): Promise<DayDetail> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)))
      throw new AppError('VALIDATION_FAILED', 'Pick a day');
    const { o, p, today, cfg, t } = await this.me(ctx);
    const { windowDays, needs, cooldownDays, method } = cfg.recovery;
    if (dayDiff(day, today) > 400) throw new AppError('VALIDATION_FAILED', 'That day is too old');
    const brk = this.streaks.breakOf(p);
    const prefs = this.streaks.prefsOf(p);
    const [row, prev, docs, txns] = await Promise.all([
      t.activity_days.findOne({ userId: o.userId, day }),
      t.activity_days.findOne({ userId: o.userId, day: addDays(day, -1) }),
      t.streaks.find({ userId: o.userId }).toArray(),
      t.reward_ledger.find({ userId: o.userId, day }, { sort: { at: -1 }, limit: 100 }).toArray(),
    ]);
    const ids: StreakId[] = [OVERALL, ...STREAK_KINDS.filter((k) => cfg.activities[k].enabled)];
    const countOf = (k: StreakId, counts: Partial<Record<string, number>> | undefined) =>
      k === OVERALL ? finishedActivities(cfg, counts) : (counts?.[k] ?? 0);
    const kinds = ids.map((k) => {
      const info = {
        ...streakInfo(k),
        perDay: k === OVERALL ? cfg.overallNeeds : cfg.activities[k].perDay,
      };
      const d = docs.find((x) => x.kind === k) ?? null;
      const count = countOf(k, row?.counts);
      const base = {
        kind: k,
        title: info.title,
        emoji: info.emoji,
        color: info.color,
        count,
        perDay: info.perDay,
      };
      const out = (state: DayKindState, note: string, recoverable = false) => ({
        ...base,
        state,
        note,
        recoverable,
      });
      if (k !== OVERALL && prefs.off.includes(k))
        return out('none', 'Turned off in your streak settings.');
      if (day > today) return out('none', 'This day hasn’t come yet.');
      if (count >= info.perDay)
        return out('done', `Done: ${count} ${count === 1 ? 'action' : 'actions'} counted.`);
      if (d?.frozenDays.includes(day))
        return out('frozen', 'A freeze covered this day, so your streak kept going.');
      if (d?.recoveredDays?.includes(day))
        return out('recovered', 'Missed, then brought back when you restored the streak.');
      if (brk && day >= brk.from && day <= brk.until)
        return out('paused', 'You were on a break: streaks were paused, nothing was lost.');
      if (day < today && excusedDay(day, brk))
        return out(
          'protected',
          'A protected day (SampConnect was down, or your time zone changed): it never counts as missed.',
        );
      if (day === today) {
        const look = d ? this.look(d, p, p.tz) : null;
        return out(
          'today',
          count
            ? `${count} of ${info.perDay} so far. ${info.mission} to finish today.`
            : look && look.current > 0
              ? `Still to do today: ${info.mission.toLowerCase()} to keep your ${look.current}-day streak.`
              : `${info.mission} to start a streak.`,
        );
      }
      if (count > 0)
        return out(
          'partial',
          `${count} of ${info.perDay} done. A day counts after ${info.perDay} actions.`,
        );
      // Missed: was a streak running into this day?
      const prevCount = countOf(k, prev?.counts);
      const ran = prevCount >= info.perDay || !!d?.frozenDays.includes(addDays(day, -1));
      if (!ran) return out('none', 'Nothing counted and no streak was running.');
      if (d?.lost && d.lost.day === day) {
        const left = windowDays - dayDiff(day, today);
        const cooling = !!d.restoreUsedDay && dayDiff(d.restoreUsedDay, today) < cooldownDays;
        if (!cfg.recovery.enabled)
          return out('missed', `Your ${d.lost.length}-day streak ended here.`);
        if (left >= 0 && !cooling)
          return out(
            'missed',
            `Your ${d.lost.length}-day streak ended here. You can still restore it until ${addDays(day, windowDays)}: ${method === 'activity' ? `${info.mission.toLowerCase()} ${needs} times in one day, then ` : ''}press Restore.`,
            true,
          );
        if (left >= 0 && cooling)
          return out(
            'missed',
            `Your ${d.lost.length}-day streak ended here. It can’t be restored: one restore every ${cooldownDays} days (next on ${addDays(d.restoreUsedDay!, cooldownDays)}).`,
          );
        return out(
          'missed',
          `Your ${d.lost.length}-day streak ended here. The ${windowDays}-day restore window has passed.`,
        );
      }
      const look = d ? this.look(d, p, p.tz) : null;
      if (look?.status === 'frozen')
        return out(
          'missed',
          `Missed, but a freeze will cover it when you ${info.mission.toLowerCase()} today.`,
          true,
        );
      return out('missed', 'Missed: no freeze was left, so the streak started again.');
    });
    return {
      day,
      today,
      xp: row?.xp ?? 0,
      kinds,
      transactions: txns.map((r) => this.txnOut(r)),
    };
  }

  /** Badge detail: how it was earned (the history row). */
  async badge(ctx: TenantContext, id: string) {
    const { o, p, cfg, t } = await this.me(ctx);
    const earned = p.badges.find((b) => b.id === id);
    const rank = cfg.ranks.find((r) => `rank-${r.days}` === id);
    const info = rank ? rankBadge(rank) : (earned?.info ?? badgeInfo(id));
    if (!info) throw notFound('Badge');
    const row = await t.reward_ledger.findOne({
      userId: o.userId,
      key: rank ? `rank:${rank.days}` : `badge:${id}`,
    });
    return {
      badge: info,
      earnedAt: earned?.at.toISOString() ?? null,
      points: rank ? rank.points : BADGE_POINTS[info.rarity],
      txn: row ? this.txnOut(row) : null,
    };
  }
}
