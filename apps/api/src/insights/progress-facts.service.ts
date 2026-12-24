import { Injectable } from '@nestjs/common';
import { addDays, rewardCategoryInfo, todayIn } from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import { RewardsService } from '../streaks/rewards.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { localTime, only, Tally } from './day-math.js';
import type { Fact, Span } from './hub-types.js';

/** How far back the streak system keeps each day's activity. */
const KEPT_DAYS = 400;

/**
 * Streaks, challenges, points and badges (docs/streaks.md), read from the streak and rewards
 * services so these figures always match those screens.
 */
@Injectable()
export class ProgressFactsService {
  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly rewards: RewardsService,
  ) {}

  async progress(ctx: TenantContext, s: Span): Promise<Fact> {
    const [o, details, wallet, activity, board, docs] = await Promise.all([
      this.streaks.overview(ctx),
      this.rewards.details(ctx),
      this.rewards.summary(ctx),
      this.streaks.activity(ctx, KEPT_DAYS),
      this.streaks.leaderboard(ctx, { board: 'xp', period: 'week', circle: 'connections' }),
      this.streaks.ownerOf(ctx.tenantId, ctx.userId).then((who) =>
        this.db
          .for(who.tenantId)
          .streaks.find(
            { userId: who.userId },
            { projection: { restoreUsedDay: 1, frozenDays: 1 } },
          )
          .toArray(),
      ),
    ]);
    const r = s.range;
    const points = new Tally(r);
    const active = new Tally(r);
    for (const d of activity) {
      points.add(d.day, d.xp);
      if (Object.values(d.counts).some((n) => n > 0)) active.add(d.day);
    }
    const broken = new Tally(r);
    for (const run of details.history) if (run.state === 'ended') broken.add(run.end);
    const recovered = new Tally(r);
    const frozen = new Tally(r);
    for (const d of docs) {
      if (d.restoreUsedDay) recovered.add(d.restoreUsedDay);
      for (const f of d.frozenDays ?? []) frozen.add(f);
    }
    const badges = new Tally(r);
    for (const b of o.badges) badges.add(localTime(new Date(b.earnedAt), s.tz).day);
    // Days older than what is kept can't be compared: unknown, not zero.
    const kept = r.compareFrom >= addDays(todayIn(s.tz), -KEPT_DAYS);
    const known = (t: Tally) => (kept ? t.value() : { ...t.value(), previous: null });
    const best = o.streaks.filter((x) => !x.off);
    return {
      metrics: {
        streakCurrent: only(Math.max(0, ...best.map((x) => x.current))),
        streakLongest: only(details.longest.days),
        streakActiveDays: known(active),
        streaksBroken: known(broken),
        streaksRecovered: only(recovered.total),
        freezesUsed: only(frozen.total),
        leaderboardRank: only(board.me?.rank ?? null),
        challengesToday: only(o.missions.filter((x) => x.done).length),
        pointsEarned: known(points),
        pointsTotal: only(wallet.lifetime),
        pointsAvailable: only(wallet.available),
        pointsRedeemed: only(wallet.redeemed),
        badgesTotal: only(o.badges.length),
        badgesEarned: badges.value(),
        level: only(o.xp.level),
      },
      breakdowns: {
        pointsByCategory: {
          title: 'Where your points came from',
          unit: 'points',
          items: wallet.byCategory
            .filter((c) => c.points > 0)
            .map((c) => ({ key: c.id, label: rewardCategoryInfo(c.id).title, count: c.points }))
            .sort((a, b) => b.count - a.count),
          note: 'All time.',
        },
      },
      heatmaps: {},
      calendar: {
        title: 'Activity points',
        noun: 'points',
        days: activity
          .filter((d) => d.xp > 0 || Object.values(d.counts).some((n) => n > 0))
          .map((d) => ({ day: d.day, value: Math.max(1, d.xp) })),
      },
      badges: o.badges
        .map((b) => ({
          id: b.id,
          title: b.title,
          description: b.description,
          emoji: b.emoji,
          earnedAt: b.earnedAt,
        }))
        .sort((a, b) => b.earnedAt.localeCompare(a.earnedAt)),
      streaks: best.map((x) => ({
        kind: x.kind,
        title: x.title,
        emoji: x.emoji,
        color: x.color,
        current: x.current,
        longest: x.longest,
        totalDays: x.totalDays,
        status: x.status,
        nextMilestone: x.nextMilestone,
      })),
      missions: o.missions.map(({ id, title, emoji, done, progress, goal }) => ({
        id,
        title,
        emoji,
        done,
        progress,
        goal,
      })),
    };
  }
}
