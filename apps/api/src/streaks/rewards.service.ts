import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  BADGE_POINTS,
  availablePoints,
  EXPIRY_NOTE,
  FREEZE_COST,
  FREEZE_EVERY,
  HUB_GAME_BY_ID,
  MAX_FREEZES,
  REDEEMABLE_ITEMS,
  REWARD_CATEGORIES,
  RESTORE_COOLDOWN_DAYS,
  RESTORE_NEEDS,
  RESTORE_WINDOW_DAYS,
  RedeemRequestSchema,
  RewardTxnQuerySchema,
  STREAK_INFO,
  STREAK_KINDS,
  WEEKLY_BONUS_DAYS,
  WEEKLY_BONUS_POINTS,
  XP_DAILY_CAP,
  XP_RULES,
  addDays,
  badgeInfo,
  dayDiff,
  dayStreak,
  freezeBlocked,
  localDayHour,
  lookAt,
  milestonesFor,
  periodStreaks,
  streakRuns,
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
  type StreakDetails,
  type StreakKind,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { RewardLedgerDoc, StreakDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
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
    { $add: ['$xp', { $ifNull: ['$comp.earned', 0] }] },
    { $add: [{ $ifNull: ['$spent', 0] }, { $ifNull: ['$comp.deducted', 0] }] },
  ],
};

@Injectable()
export class RewardsService {
  private readonly log = new Logger('Rewards');

  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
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
      detail: r.detail,
      reason: r.reason,
      ref: r.ref,
      day: r.day,
      at: r.at.toISOString(),
    };
  }

  private async me(ctx: TenantContext) {
    const o = await this.streaks.ownerOf(ctx.tenantId, ctx.userId);
    const tz = await this.streaks.tzFor(ctx.tenantId, ctx.userId);
    const p = await this.streaks.profile(o, tz);
    const today = localDayHour(new Date(), tz).day;
    return { o, p, tz, today, t: this.db.for(o.tenantId) };
  }

  // ─── wallet ──────────────────────────────────────────────────────────────────

  async summary(ctx: TenantContext): Promise<RewardsSummary> {
    const { o, p, today, t } = await this.me(ctx);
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
      t.activity_days.countDocuments({
        userId: o.userId,
        day: { $gte: monday, $lte: addDays(monday, 6) },
      }),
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
    const brk = this.streaks.breakOf(p);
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
    for (const g of unfinished) {
      const game = HUB_GAME_BY_ID[g.game];
      if (!game) continue;
      pendingItems.push({
        id: `game:${g._id}`,
        title: `${game.title} (unfinished)`,
        emoji: game.emoji,
        points: XP_RULES.game + XP_RULES.gameWin,
        reason:
          'Game points are credited only after you finish and the server checks the finished game.',
        next: `Resume ${game.title} and finish it (up to ${XP_RULES.game + XP_RULES.gameWin} points with a win).`,
        progress: g.progress?.pct != null ? { done: Math.round(g.progress.pct), goal: 100 } : null,
        ref: { kind: 'game', id: g._id },
      });
    }
    const expiredItems: ExpiredReward[] = overCap.map((c) => ({
      id: `cap:${c._id}`,
      title: `Over the daily cap on ${c._id}`,
      emoji: '⌛',
      points: c.points,
      reason: `${c.count} reward${c.count === 1 ? '' : 's'} came after the ${XP_DAILY_CAP}-point daily cap was reached, so ${c.points} points were not credited.`,
      day: c._id,
      ref: null,
    }));
    for (const d of docs) {
      if (prefs.off.includes(d.kind)) continue;
      const info = STREAK_INFO[d.kind];
      const look = lookAt(d, today, brk, d.todayDay === today ? d.todayCount : 0);
      if (look.restore && look.restore.available) {
        const todayCount = d.todayDay === today ? d.todayCount : 0;
        const comeback = p.badges.some((b) => b.id === 'restored');
        pendingItems.push({
          id: `restore:${d.kind}`,
          title: `Restore your ${look.restore.length}-day ${info.title.toLowerCase()}`,
          emoji: '🦅',
          points: comeback ? 0 : BADGE_POINTS.common,
          reason: `Your streak ended. Do the activity ${RESTORE_NEEDS} times today to bring it back${comeback ? '' : ' and earn the Comeback badge'}.`,
          next: `${info.mission}: ${Math.min(todayCount, RESTORE_NEEDS)} of ${RESTORE_NEEDS} done, then press Restore.`,
          progress: { done: Math.min(todayCount, RESTORE_NEEDS), goal: RESTORE_NEEDS },
          ref: { kind: 'streak', id: d.kind },
        });
      }
      if (look.current > 0 && d.freezes < MAX_FREEZES) {
        const into = look.current % FREEZE_EVERY;
        pendingItems.push({
          id: `freeze:${d.kind}`,
          title: `Free streak freeze: ${info.title}`,
          emoji: '❄️',
          points: 0,
          reason: `A freeze is earned every ${FREEZE_EVERY} days in a row (you can hold ${MAX_FREEZES}).`,
          next: `${FREEZE_EVERY - into} more day${FREEZE_EVERY - into === 1 ? '' : 's'} of your ${info.title.toLowerCase()}.`,
          progress: { done: into, goal: FREEZE_EVERY },
          ref: { kind: 'streak', id: d.kind },
        });
      }
      // A lost streak whose restore chance has passed (last 30 days).
      if (
        d.lost &&
        d.lost.length >= 2 &&
        dayDiff(d.lost.day, today) > RESTORE_WINDOW_DAYS &&
        dayDiff(d.lost.day, today) <= 30
      )
        expiredItems.push({
          id: `restore-ended:${d.kind}`,
          title: `Restore chance ended: ${info.title}`,
          emoji: info.emoji,
          points: 0,
          reason: `Your ${d.lost.length}-day streak could be restored until ${addDays(d.lost.day, RESTORE_WINDOW_DAYS)}.`,
          day: addDays(d.lost.day, RESTORE_WINDOW_DAYS),
          ref: { kind: 'streak', id: d.kind },
        });
    }
    if (!weeklyClaimed)
      pendingItems.push({
        id: `week:${monday}`,
        title: 'Weekly bonus',
        emoji: '🎁',
        points: WEEKLY_BONUS_POINTS,
        reason: `Be active on ${WEEKLY_BONUS_DAYS} days this week (Monday to Sunday, your time zone).`,
        next: `${Math.max(0, WEEKLY_BONUS_DAYS - weekDays)} more active day${WEEKLY_BONUS_DAYS - weekDays === 1 ? '' : 's'} this week.`,
        progress: { done: Math.min(weekDays, WEEKLY_BONUS_DAYS), goal: WEEKLY_BONUS_DAYS },
        ref: { kind: 'week', id: monday },
      });

    return {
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
      options: this.options(p, docs, today, brk, available),
      recent: recent.map((r) => this.txnOut(r)),
      weekly: {
        days: Math.min(weekDays, 7),
        goal: WEEKLY_BONUS_DAYS,
        claimed: weeklyClaimed,
        points: WEEKLY_BONUS_POINTS,
      },
      expiryNote: EXPIRY_NOTE,
    };
  }

  private options(
    p: Awaited<ReturnType<StreaksService['profile']>>,
    docs: StreakDoc[],
    today: string,
    brk: ReturnType<StreaksService['breakOf']>,
    available: number,
  ): RedeemOption[] {
    const owned = p.owned ?? [];
    const streaks = STREAK_KINDS.map((k) => {
      const d = docs.find((x) => x.kind === k);
      const look = d ? lookAt(d, today, brk) : null;
      return {
        kind: k,
        title: STREAK_INFO[k].title,
        emoji: STREAK_INFO[k].emoji,
        current: look?.current ?? 0,
        freezes: d?.freezes ?? 0,
      };
    });
    const anyFreezable = streaks.some((s) => !freezeBlocked(s));
    const short = (cost: number) =>
      available < cost ? `You need ${cost - available} more points.` : null;
    const freeze: RedeemOption = {
      id: 'freeze',
      kind: 'freeze',
      title: 'Streak freeze',
      emoji: '❄️',
      colors: ['#e0f2fe', '#38bdf8'],
      cost: FREEZE_COST,
      description: 'Covers one missed day of a streak, so it keeps going.',
      conditions: [
        'Goes on one streak you choose, which must be running.',
        `A streak can hold at most ${MAX_FREEZES} freezes.`,
        'Used automatically on a day you miss; never expires while the streak runs.',
        'Points are taken only if the freeze is added; otherwise nothing is charged.',
      ],
      eligible: anyFreezable && available >= FREEZE_COST,
      blocked: !anyFreezable
        ? `No running streak has room for a freeze (max ${MAX_FREEZES} each).`
        : short(FREEZE_COST),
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
          'Yours forever once redeemed; put it on or take it off in the Locker.',
          'Spending points never lowers your level.',
          'Cosmetic only: no money value and can’t be transferred.',
        ],
        eligible: !has && available >= i.unlock.points,
        blocked: has ? 'You already have it.' : short(i.unlock.points),
        owned: has,
      };
    });
    return [freeze, ...items].sort((a, b) => a.cost - b.cost);
  }

  async transactions(ctx: TenantContext, query: unknown): Promise<RewardTxnPage> {
    const q = parse(RewardTxnQuerySchema, query);
    const { o, t } = await this.me(ctx);
    const f: Filter<RewardLedgerDoc> = { userId: o.userId };
    if (q.type === 'earned') Object.assign(f, { type: 'earned', status: 'completed' });
    if (q.type === 'redeemed') Object.assign(f, { type: { $in: ['redeemed', 'refunded'] } });
    if (q.type === 'pending') Object.assign(f, { status: 'pending' });
    if (q.type === 'expired') Object.assign(f, { type: 'over_cap' });
    if (q.type === 'competitive')
      Object.assign(f, {
        type: { $in: ['match_win', 'match_loss', 'match_hold', 'match_reversal'] },
      });
    if (q.category) Object.assign(f, { category: q.category });
    if (q.day) Object.assign(f, { day: q.day });
    if (q.before) {
      const b = await t.reward_ledger.findOne({ _id: q.before, userId: o.userId });
      if (b) Object.assign(f, { at: { $lt: b.at } });
    }
    const rows = await t.reward_ledger.find(f, { sort: { at: -1 }, limit: q.limit + 1 }).toArray();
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
    const { o, p, today, t } = await this.me(ctx);
    const key = `redeem:${req.clientId}`;
    const again = await t.reward_ledger.findOne({ userId: o.userId, key });
    if (again) return this.result(o, again);

    const brk = this.streaks.breakOf(p);
    let cost: number;
    let title: string;
    let item: string;
    let blocked: string | null = null;
    let freezeDoc: StreakDoc | null = null;
    if (req.item === 'freeze') {
      if (!req.kind) throw new AppError('VALIDATION_FAILED', 'Pick the streak the freeze goes on');
      freezeDoc = await this.streaks.streakDoc(o, req.kind);
      const look = lookAt(freezeDoc, today, brk);
      cost = FREEZE_COST;
      title = `Streak freeze: ${STREAK_INFO[req.kind].title}`;
      item = `freeze:${req.kind}`;
      blocked = freezeBlocked({ current: look.current, freezes: freezeDoc.freezes });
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
      blocked = `Not enough points: you have ${available}, it needs ${cost}.`;

    let row: RewardLedgerDoc;
    try {
      row = await t.reward_ledger.insertOne({
        userId: o.userId,
        key,
        type: 'redeemed',
        category: 'redeem',
        amount: cost,
        wanted: null,
        status: blocked ? 'failed' : 'pending',
        title,
        detail: blocked ? 'Nothing was charged.' : `Redeemed for ${cost} points.`,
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

  /** Debit and deliver a pending redemption (also finishes ones a crash left pending). */
  private async applyRedemption(o: Owner, row: RewardLedgerDoc): Promise<RewardLedgerDoc> {
    const t = this.db.for(o.tenantId);
    const isItem = !!row.item && !row.item.startsWith('freeze:');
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
              reason: `Not enough points: you have ${availablePoints(p)}, it needs ${row.amount}.`,
            },
          },
        );
        return (await t.reward_ledger.findOne({ _id: row._id }))!;
      }
    }
    if (row.item?.startsWith('freeze:')) {
      const kind = row.item.slice(7) as StreakKind;
      const add = await t.streaks.updateOne(
        { userId: o.userId, kind, freezes: { $lt: MAX_FREEZES }, freezeKeys: { $ne: row.key } },
        {
          $inc: { freezes: 1, v: 1 },
          $push: { freezeKeys: { $each: [row.key], $slice: -20 } },
          $set: { updatedAt: new Date() },
        },
      );
      const had = await t.streaks.findOne({ userId: o.userId, kind, freezeKeys: row.key });
      if (add.modifiedCount !== 1 && !had) {
        // The streak filled up meanwhile: give the points back.
        await t.reward_profiles.updateOne(
          { userId: o.userId },
          { $inc: { spent: -row.amount, v: 1 } },
        );
        await t.reward_ledger.updateOne(
          { _id: row._id },
          {
            $set: {
              status: 'failed',
              detail: `Refunded ${row.amount} points.`,
              reason: `The streak already has the most freezes (${MAX_FREEZES}).`,
            },
          },
        );
        await t.reward_ledger
          .insertOne({
            userId: o.userId,
            key: `${row.key}:refund`,
            type: 'refunded',
            category: 'redeem',
            amount: row.amount,
            wanted: null,
            status: 'completed',
            title: `Refund: ${row.title}`,
            detail: 'The freeze couldn’t be added, so the points came back.',
            reason: null,
            ref: row.ref,
            day: row.day,
            at: new Date(),
          })
          .catch(() => undefined);
        await this.streaks.ping(o);
        return (await t.reward_ledger.findOne({ _id: row._id }))!;
      }
    }
    await t.reward_ledger.updateOne(
      { _id: row._id },
      { $set: { status: 'completed', reason: null } },
    );
    await this.streaks.notify(
      o,
      'reward_redeemed',
      `redeem:${row._id}`,
      `Redeemed: ${row.title}`,
      `You spent ${row.amount} points. ${isItem ? 'Put it on in Streaks → Locker.' : 'It covers your next missed day.'}`,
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

  /** Sweep: finish credits and redemptions a crash or restart left pending. */
  async reconcile(now = new Date()): Promise<number> {
    const rows = await this.db.streaksDue.reward_ledger
      .find({ status: 'pending', at: { $lte: new Date(now.getTime() - PENDING_AFTER_MS) } })
      .limit(200)
      .toArray();
    let n = 0;
    for (const r of rows) {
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
    const { o, p, tz, today, t } = await this.me(ctx);
    const brk = this.streaks.breakOf(p);
    const prefs = this.streaks.prefsOf(p);
    const [docs, rows] = await Promise.all([
      t.streaks.find({ userId: o.userId }).toArray(),
      t.activity_days.find({ userId: o.userId, day: { $gte: addDays(today, -371) } }).toArray(),
    ]);
    const byKind = new Map(docs.map((d) => [d.kind, d]));
    const views = STREAK_KINDS.map((k) =>
      viewOf(k, byKind.get(k) ?? null, today, brk, prefs.off.includes(k)),
    );
    const activeDays = rows
      .filter((r) => Object.values(r.counts ?? {}).some((c) => (c ?? 0) > 0))
      .map((r) => r.day)
      .sort();
    const daysOf = (k: StreakKind) => {
      const need = STREAK_INFO[k].perDay;
      const done = rows.filter((r) => (r.counts?.[k] ?? 0) >= need).map((r) => r.day);
      return [...done, ...(byKind.get(k)?.frozenDays ?? [])];
    };
    const kindStreak = (k: StreakKind) => {
      const d = byKind.get(k);
      const v = views.find((x) => x.kind === k)!;
      const fallback = dayStreak(daysOf(k), today);
      return {
        current: v.current,
        longest: Math.max(d?.longest ?? 0, fallback.longest),
        longestDay: d?.longestDay ?? fallback.longestDay,
      };
    };
    const per = STREAK_KINDS.map((k) => ({ k, ...kindStreak(k) }));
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
        milestonesFor(v, earned, byKind.get(v.kind)?.lost?.day ?? null, today),
      ),
      history: STREAK_KINDS.flatMap((k) => streakRuns(k, daysOf(k), today))
        .sort((a, b) => b.end.localeCompare(a.end) || b.days - a.days)
        .slice(0, 60),
      activeDays,
    };
  }

  /** One calendar day: what counted, XP, and per streak why it is done, frozen or missed. */
  async day(ctx: TenantContext, day: string): Promise<DayDetail> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)))
      throw new AppError('VALIDATION_FAILED', 'Pick a day');
    const { o, p, today, t } = await this.me(ctx);
    if (dayDiff(day, today) > 400) throw new AppError('VALIDATION_FAILED', 'That day is too old');
    const brk = this.streaks.breakOf(p);
    const prefs = this.streaks.prefsOf(p);
    const [row, prev, docs, txns] = await Promise.all([
      t.activity_days.findOne({ userId: o.userId, day }),
      t.activity_days.findOne({ userId: o.userId, day: addDays(day, -1) }),
      t.streaks.find({ userId: o.userId }).toArray(),
      t.reward_ledger.find({ userId: o.userId, day }, { sort: { at: -1 }, limit: 100 }).toArray(),
    ]);
    const kinds = STREAK_KINDS.map((k) => {
      const info = STREAK_INFO[k];
      const d = docs.find((x) => x.kind === k) ?? null;
      const count = row?.counts?.[k] ?? 0;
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
      if (prefs.off.includes(k)) return out('none', 'Turned off in your streak settings.');
      if (day > today) return out('none', 'This day hasn’t come yet.');
      if (count >= info.perDay)
        return out('done', `Done: ${count} ${count === 1 ? 'action' : 'actions'} counted.`);
      if (d?.frozenDays.includes(day))
        return out('frozen', 'A freeze covered this day, so your streak kept going.');
      if (brk && day >= brk.from && day <= brk.until)
        return out('paused', 'You were on a break: streaks were paused, nothing was lost.');
      if (day === today) {
        const look = d ? lookAt(d, today, brk, d.todayDay === today ? d.todayCount : 0) : null;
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
      const prevCount = prev?.counts?.[k] ?? 0;
      const ran = prevCount >= info.perDay || !!d?.frozenDays.includes(addDays(day, -1));
      if (!ran) return out('none', 'Nothing counted and no streak was running.');
      if (d?.lost && d.lost.day === day) {
        const left = RESTORE_WINDOW_DAYS - dayDiff(day, today);
        const cooling =
          !!d.restoreUsedDay && dayDiff(d.restoreUsedDay, today) < RESTORE_COOLDOWN_DAYS;
        if (left >= 0 && !cooling)
          return out(
            'missed',
            `Your ${d.lost.length}-day streak ended here. You can still restore it until ${addDays(day, RESTORE_WINDOW_DAYS)}: ${info.mission.toLowerCase()} ${RESTORE_NEEDS} times in one day, then press Restore.`,
            true,
          );
        if (left >= 0 && cooling)
          return out(
            'missed',
            `Your ${d.lost.length}-day streak ended here. It can’t be restored: one restore every ${RESTORE_COOLDOWN_DAYS} days (next on ${addDays(d.restoreUsedDay!, RESTORE_COOLDOWN_DAYS)}).`,
          );
        return out(
          'missed',
          `Your ${d.lost.length}-day streak ended here. The ${RESTORE_WINDOW_DAYS}-day restore window has passed.`,
        );
      }
      const look = d ? lookAt(d, today, brk) : null;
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
    const info = badgeInfo(id);
    if (!info) throw notFound('Badge');
    const { o, p, t } = await this.me(ctx);
    const earned = p.badges.find((b) => b.id === id);
    const row = await t.reward_ledger.findOne({ userId: o.userId, key: `badge:${id}` });
    return {
      badge: info,
      earnedAt: earned?.at.toISOString() ?? null,
      points: BADGE_POINTS[info.rarity],
      txn: row ? this.txnOut(row) : null,
    };
  }
}
