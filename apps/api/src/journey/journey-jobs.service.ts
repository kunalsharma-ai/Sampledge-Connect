import { randomBytes } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  addDays,
  calendyDate,
  dayDiff,
  habitDayState,
  weekStartOf,
  type JourneyPrefs,
} from '@sampledge/contracts';
import type { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { JourneyGoalDoc, JourneyHabitDoc, JourneyProfileDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { runJob } from '../health/jobs.js';
import { REDIS } from '../redis/redis.module.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { JourneyFiles } from './journey-files.service.js';
import { JourneyStore, habitOut, type Me } from './journey-store.js';

const SWEEP_MS = 60_000;
const MAX_PER_SWEEP = 2000;
const AT_ONCE = 10;
/** A reminder found this late (the server was down) is skipped rather than sent at an odd hour. */
const LATE_MS = 3 * 3_600_000;

/**
 * My Journey's clock (docs/my-journey.md → Reminders), one replica at a time. It reads only rows
 * whose time has come, so it costs next to nothing while nobody is due.
 */
@Injectable()
export class JourneyJobs implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('MyJourney');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: TenantDb,
    private readonly store: JourneyStore,
    private readonly files: JourneyFiles,
    private readonly streaks: StreaksService,
    private readonly entitlements: EntitlementsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void runJob('journey.sweep', () => this.sweep()), SWEEP_MS);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(now = new Date()): Promise<{ sent: number }> {
    const token = randomBytes(8).toString('hex');
    const key = 'journey:sweep';
    if ((await this.redis.set(key, token, 'PX', 5 * 60_000, 'NX')) !== 'OK') return { sent: 0 };
    try {
      const due = this.db.journeyDue;
      let sent = 0;
      sent += await this.each(
        await due.habits
          .find({ nextRemindAt: { $lte: now } })
          .sort({ nextRemindAt: 1 })
          .limit(MAX_PER_SWEEP)
          .toArray(),
        (h) => this.habit(h, now),
      );
      sent += await this.each(
        await due.goals
          .find({ nextRemindAt: { $lte: now } })
          .sort({ nextRemindAt: 1 })
          .limit(MAX_PER_SWEEP)
          .toArray(),
        (g) => this.goal(g, now),
      );
      sent += await this.each(
        await due.profiles
          .find({ nextNudgeAt: { $lte: now } })
          .sort({ nextNudgeAt: 1 })
          .limit(MAX_PER_SWEEP)
          .toArray(),
        (p) => this.evening(p, now),
      );
      await this.files.sweep(now);
      return { sent };
    } finally {
      if ((await this.redis.get(key)) === token) await this.redis.del(key);
    }
  }
  private async each<T>(rows: T[], fn: (row: T) => Promise<number>): Promise<number> {
    let sent = 0;
    for (let i = 0; i < rows.length; i += AT_ONCE)
      for (const n of await Promise.all(
        rows.slice(i, i + AT_ONCE).map((r) =>
          fn(r).catch((e) => {
            this.log.warn(`reminder failed: ${(e as Error).message}`);
            return 0;
          }),
        ),
      ))
        sent += n;
    return sent;
  }
  /** The person, unless the section is off for them everywhere. */
  private async who(d: { tenantId: string; userId: string }, now: Date): Promise<Me | null> {
    const o = { tenantId: d.tenantId, userId: d.userId };
    for (const a of await this.streaks.accountsOf(o))
      if (await this.entitlements.canUser(a.tenantId, a.userId, 'journey.hub')) {
        const me = await this.store.of(o);
        return { ...me, now, today: calendyDate(now, me.zone) };
      }
    return null;
  }
  private late = (at: Date, now: Date) => now.getTime() - at.getTime() > LATE_MS;
  private async send(
    me: Me,
    kind: Parameters<JourneyStore['notify']>[1],
    subject: string,
    title: string,
    body: string,
    email = false,
  ): Promise<number> {
    await this.store.notify(me.o, kind, subject, title, body);
    if (email) await this.store.mail(me.o, title, body, 'Open My Journey');
    return 1;
  }

  private async habit(d: JourneyHabitDoc, now: Date): Promise<number> {
    const me = await this.who(d, now);
    const h = habitOut(d);
    const t = this.db.for(d.tenantId);
    const rows = me
      ? await this.store.days(me.o, addDays(me.today, -1), addDays(me.today, 366), {
          habitId: d._id,
        })
      : [];
    // A planned rest day is as quiet as a finished one.
    const quiet = new Set(rows.filter((x) => x.done || x.mark).map((x) => x.date));
    const claimed = await t.journey_habits.updateOne(
      { _id: d._id, nextRemindAt: d.nextRemindAt },
      { $set: { nextRemindAt: me ? this.store.remindAt(me, h, quiet) : null } },
    );
    if (!claimed.modifiedCount || !me || !me.prefs.notify.habits) return 0;
    if (this.late(d.nextRemindAt!, now) || quiet.has(me.today)) return 0;
    const day = rows.find((x) => x.date === me.today);
    const s = habitDayState(h, me.today, day, me.today, me.prefs.restDays);
    if (s !== 'open' && s !== 'part') return 0;
    return this.send(
      me,
      'journey_habit',
      `journey:habit:${d._id}`,
      `${h.icon} ${h.name}`,
      h.streak.current > 1
        ? `Time for your habit. ${h.streak.current} ${h.streak.unit}s in a row so far.`
        : 'Time for your habit.',
    );
  }

  private async goal(d: JourneyGoalDoc, now: Date): Promise<number> {
    const me = await this.who(d, now);
    const at = d.nextRemindAt!;
    const about = me && this.store.goalRemindAt(me, d, new Date(at.getTime() - 1))?.about;
    const claimed = await this.db
      .for(d.tenantId)
      .journey_goals.updateOne(
        { _id: d._id, nextRemindAt: at },
        { $set: { nextRemindAt: me ? (this.store.goalRemindAt(me, d, now)?.at ?? null) : null } },
      );
    if (!claimed.modifiedCount || !me || !about?.length || this.late(at, now)) return 0;
    const when = (date: string) => {
      const n = dayDiff(me.today, date);
      return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
    };
    return this.send(
      me,
      'journey_goal',
      `journey:goal:${d._id}`,
      `${d.icon} ${d.title}`,
      about
        .slice(0, 3)
        .map((x) =>
          x.kind === 'goal' ? `Target date ${when(x.date)}` : `${x.title}: ${when(x.date)}`,
        )
        .join('. '),
      me.prefs.email.goals,
    );
  }

  /** The evening: the open streak, and the week, month or year that ends tonight. */
  private async evening(p: JourneyProfileDoc, now: Date): Promise<number> {
    const me = await this.who(p, now);
    const t = this.db.for(p.tenantId);
    const at = p.nextNudgeAt!;
    if (!me) {
      await t.journey_profiles.updateOne({ _id: p._id }, { $set: { nextNudgeAt: null } });
      return 0;
    }
    const docs = await this.store.habits(me.o);
    const days = await this.store.days(me.o, addDays(me.today, -2));
    const live = this.store.liveStreak(me, docs.map(habitOut), days);
    me.profile = { ...me.profile, streak: { ...me.profile.streak, current: live.current } };
    const claimed = await t.journey_profiles.updateOne(
      { _id: p._id, nextNudgeAt: at },
      { $set: { nextNudgeAt: this.store.nudgeAt(me, live.doneToday, docs.length > 0) } },
    );
    if (!claimed.modifiedCount || this.late(at, now)) return 0;
    const tomorrow = addDays(me.today, 1);
    const { notify, weekStart, restDays }: JourneyPrefs = me.prefs;
    let sent = 0;
    const asked = docs.some((d) => {
      const day = days.find((x) => x.habitId === d._id && x.date === me.today);
      const s = habitDayState(habitOut(d), me.today, day, me.today, restDays);
      return s === 'open' || s === 'part';
    });
    if (notify.streaks && live.current >= 3 && !live.doneToday && asked)
      sent += await this.send(
        me,
        'journey_streak',
        'journey:streak',
        `🔥 ${live.current}-day streak`,
        'One finished habit keeps it going today.',
      );
    if (notify.monthly && tomorrow.endsWith('-01-01'))
      sent += await this.send(
        me,
        'journey_review',
        'journey:review',
        `🎁 Your ${me.today.slice(0, 4)} is ready`,
        'Open My Year Wrapped to look back at everything you did.',
        me.prefs.email.reviews,
      );
    else if (notify.monthly && tomorrow.endsWith('-01'))
      sent += await this.send(
        me,
        'journey_review',
        'journey:review',
        '🌙 Monthly review',
        'The month ends tonight. Take a few minutes to look back and plan the next one.',
        me.prefs.email.reviews,
      );
    else if (notify.weekly && weekStartOf(tomorrow, weekStart) === tomorrow)
      sent += await this.send(
        me,
        'journey_review',
        'journey:review',
        '🗓️ Weekly review',
        'The week ends tonight. See how it went and choose what matters next week.',
        me.prefs.email.reviews,
      );
    return sent;
  }
}
