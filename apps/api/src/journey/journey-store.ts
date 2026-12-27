import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  JOURNEY_BADGES,
  JOURNEY_XP,
  NOTIFICATION_PREVIEW_LENGTH,
  addDays,
  calendyDate,
  calendyInstant,
  daysByHabit,
  goalDates,
  habitDayState,
  habitStreak,
  isFlexible,
  journeyDays,
  journeyLevel,
  journeyStreak,
  journeyTitle,
  nextGoalReminder,
  nextHabitReminder,
  readJourneyPrefs,
  safeTimeZone,
  weekStartOf,
  type HabitDay,
  type JourneyChangedEvent,
  type JourneyCounts,
  type JourneyGoal,
  type JourneyHabit,
  type JourneyMoment,
  type JourneyPrefs,
  type NotificationKind,
} from '@sampledge/contracts';
import type {
  JourneyGoalDoc,
  JourneyHabitDayDoc,
  JourneyHabitDoc,
  JourneyProfileDoc,
} from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { AccountMailService } from '../mail/account-mail.service.js';
import { renderMail } from '../mail/layout.js';
import { MailerService } from '../mail/mailer.service.js';
import { NotificationsService, toNotification } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { ownerKey, type Owner } from '../streaks/people.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import type { TenantContext } from '../common/tenant-context.js';

/** Everything a request needs about the person: read once. */
export interface Me {
  o: Owner;
  key: string;
  profile: JourneyProfileDoc;
  prefs: JourneyPrefs;
  zone: string;
  today: string;
  now: Date;
}
interface Counted {
  /** Unique for the person: the same thing never counts twice. */
  key: string;
  title: string;
  icon: string;
  xp: number;
  counts: JourneyCounts;
  day: string;
}
const OWN = [
  'journey_habits',
  'journey_habit_days',
  'journey_goals',
  'journey_goal_log',
  'journey_events',
  'journey_notes',
  'journey_focus',
  'journey_boards',
] as const;
const STREAK_MARKS = [7, 30, 100, 365];
const RECENT_DAYS = 35;

export const habitOut = (d: JourneyHabitDoc): JourneyHabit => ({
  habitId: d._id,
  name: d.name,
  description: d.description,
  categoryId: d.categoryId,
  icon: d.icon,
  color: d.color,
  imageId: d.imageId,
  startDate: d.startDate,
  endDate: d.endDate,
  kind: d.kind,
  unit: d.unit,
  target: d.target,
  weeklyTarget: d.weeklyTarget,
  monthlyTarget: d.monthlyTarget,
  ratingMax: d.ratingMax,
  checklist: d.checklist,
  progressive: d.progressive,
  schedule: d.schedule,
  restDays: d.restDays,
  reminders: d.reminders,
  priority: d.priority,
  notes: d.notes,
  visibility: d.visibility,
  goalId: d.goalId,
  status: d.status,
  order: d.order,
  past: d.past,
  pauses: d.pauses,
  moves: d.moves,
  challengeIds: d.challengeIds,
  streak: {
    current: d.streak.current,
    longest: d.streak.longest,
    total: d.streak.total,
    unit: d.streak.unit,
  },
  createdAt: d.createdAt.toISOString(),
  updatedAt: d.archivedOn ? `${d.archivedOn}T12:00:00.000Z` : d.updatedAt.toISOString(),
});
export const dayOut = (d: JourneyHabitDayDoc): HabitDay => ({
  habitId: d.habitId,
  date: d.date,
  value: d.value,
  checks: d.checks,
  answeredNo: d.answeredNo,
  note: d.note,
  done: d.done,
  target: d.target,
  mark: d.mark,
  at: d.at.toISOString(),
});
/** `progress` is filled in by refreshJourney, from the goal's parts as they are now. */
export const goalOut = (d: JourneyGoalDoc): JourneyGoal => {
  const { _id, tenantId, userId, nextRemindAt, completedAt, createdAt, updatedAt, ...g } = d;
  void tenantId;
  void userId;
  void nextRemindAt;
  return {
    ...g,
    goalId: _id,
    progress: 0,
    completedAt: completedAt?.toISOString() ?? null,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
};

/**
 * What every part of My Journey shares (docs/my-journey.md): who the records belong to, the ledger
 * of what was counted (each thing once), streaks, badges and notices. A person's journey belongs to
 * their network identity when their accounts are linked, like streaks, so both accounts show the
 * same one and an employer's workspace never holds it.
 */
@Injectable()
export class JourneyStore {
  private readonly log = new Logger('MyJourney');

  constructor(
    private readonly db: TenantDb,
    private readonly streaks: StreaksService,
    private readonly realtime: RealtimePublisher,
    private readonly notifications: NotificationsService,
    private readonly accounts: AccountMailService,
    private readonly mailer: MailerService,
  ) {}

  t(o: Owner) {
    return this.db.for(o.tenantId);
  }

  // ── The person ──

  owner(ctx: Pick<TenantContext, 'tenantId' | 'userId'>): Promise<Owner> {
    return this.streaks.ownerOf(ctx.tenantId, ctx.userId, true);
  }

  async me(ctx: TenantContext, tz?: string): Promise<Me> {
    const o = await this.owner(ctx);
    if (o.tenantId !== ctx.tenantId) await this.adopt(ctx, o);
    return this.of(o, tz);
  }

  async of(o: Owner, tz?: string): Promise<Me> {
    const now = new Date();
    let profile = await this.t(o).journey_profiles.findOne({ userId: o.userId });
    if (!profile) {
      // Their work account may have begun it before the two were linked.
      for (const a of await this.streaks.accountsOf(o))
        if (a.tenantId !== o.tenantId) await this.adopt(a, o);
      profile =
        (await this.t(o).journey_profiles.findOne({ userId: o.userId })) ??
        (await this.make(o, tz));
    }
    const prefs = readJourneyPrefs(profile.prefs);
    const device = tz && safeTimeZone(tz) === tz ? tz : profile.tz;
    if (device !== profile.tz || now.getTime() - profile.activeAt.getTime() > 3_600_000) {
      await this.t(o).journey_profiles.updateOne(
        { _id: profile._id },
        { $set: { tz: device, ...(tz ? { activeAt: now } : {}) } },
      );
      profile = { ...profile, tz: device };
    }
    const zone = safeTimeZone(prefs.timeZone ?? device);
    return { o, key: ownerKey(o), profile, prefs, zone, today: calendyDate(now, zone), now };
  }

  private async make(o: Owner, tz?: string): Promise<JourneyProfileDoc> {
    const now = new Date();
    const zone =
      tz && safeTimeZone(tz) === tz ? tz : await this.streaks.tzFor(o.tenantId, o.userId);
    try {
      return await this.t(o).journey_profiles.insertOne({
        userId: o.userId,
        tz: zone,
        prefs: {},
        frame: null,
        xp: 0,
        counts: {},
        badges: [],
        streak: { current: 0, longest: 0, asOf: calendyDate(now, zone) },
        future: {},
        garden: [],
        moments: [],
        nextNudgeAt: null,
        activeAt: now,
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      return (await this.t(o).journey_profiles.findOne({ userId: o.userId }))!;
    }
  }

  /** The accounts were linked after the journey began: it moves to the shared identity, once. */
  private async adopt(from: Owner, to: Owner): Promise<void> {
    const src = this.t(from);
    const had = await src.journey_profiles.findOne({ userId: from.userId });
    if (!had) return;
    const raw = this.db.raw;
    const own = { tenantId: from.tenantId, userId: from.userId };
    const next = { tenantId: to.tenantId, userId: to.userId };
    for (const name of OWN) {
      const col = raw.collection<Record<string, unknown>>(name);
      const unique = name === 'journey_events' || name === 'journey_notes';
      if (!unique) {
        await col.updateMany(own, { $set: next });
        continue;
      }
      // A day both accounts wrote about keeps the shared identity's entry.
      for await (const d of col.find(own))
        await col.updateOne({ _id: d._id } as never, { $set: next }).catch((e: unknown) => {
          if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        });
    }
    await raw.collection('journey_files').updateMany(own, { $set: next });
    const a = ownerKey(from);
    const b = ownerKey(to);
    const shared = this.db.journeyShared;
    await shared.challenges.updateMany({ ownerKey: a }, { $set: { ownerKey: b } });
    await shared.challenges.updateMany({ 'people.key': a }, { $set: { 'people.$.key': b } });
    await shared.circles.updateMany({ ownerKey: a }, { $set: { ownerKey: b } });
    await shared.circles.updateMany({ 'people.key': a }, { $set: { 'people.$.key': b } });
    await shared.shares.updateMany({ fromKey: a }, { $set: { fromKey: b } });
    await shared.shares.updateMany({ people: a }, { $set: { 'people.$': b } });
    const now = await this.t(to).journey_profiles.findOne({ userId: to.userId });
    if (!now) {
      await raw.collection('journey_profiles').updateOne(own, { $set: next });
    } else {
      const counts = { ...now.counts };
      for (const [k, n] of Object.entries(had.counts) as [keyof JourneyCounts, number][])
        counts[k] = (counts[k] ?? 0) + n;
      await this.t(to).journey_profiles.updateOne(
        { _id: now._id },
        {
          $set: {
            counts,
            xp: now.xp + had.xp,
            badges: [
              ...now.badges,
              ...had.badges.filter((x) => !now.badges.some((y) => y.id === x.id)),
            ],
            garden: [...now.garden, ...had.garden],
            future: { ...had.future, ...now.future },
          },
        },
      );
      await src.journey_profiles.deleteMany({ userId: from.userId });
    }
    await this.restreak(await this.of(to));
  }

  /** Every device of every account of this person. */
  async ping(o: Owner, scope: JourneyChangedEvent['scope'] = 'me'): Promise<void> {
    for (const a of await this.streaks.accountsOf(o))
      this.realtime.toUser(a.tenantId, a.userId, 'journey:changed', { scope });
  }

  // ── Reading ──

  async habits(o: Owner): Promise<JourneyHabitDoc[]> {
    return this.t(o).journey_habits.find({ userId: o.userId }).sort({ order: 1, _id: 1 }).toArray();
  }
  async days(o: Owner, from: string, to?: string, extra: object = {}): Promise<HabitDay[]> {
    const rows = await this.t(o)
      .journey_habit_days.find({
        userId: o.userId,
        date: { $gte: from, ...(to ? { $lte: to } : {}) },
        ...extra,
      })
      .toArray();
    return rows.map(dayOut);
  }
  goals(o: Owner): Promise<JourneyGoalDoc[]> {
    return this.t(o).journey_goals.find({ userId: o.userId }).sort({ order: 1, _id: 1 }).toArray();
  }

  /** A saved streak moved on to today: missed days since it was saved end it. */
  liveHabit(d: JourneyHabitDoc, days: ReadonlyMap<string, HabitDay>, me: Me): JourneyHabit {
    const h = habitOut(d);
    const { asOf, unit, current } = d.streak;
    if (!current || asOf >= me.today) return h;
    const lost = () => ({ ...h, streak: { ...h.streak, current: 0 } });
    if (unit !== 'day') {
      const start = (x: string) =>
        unit === 'week' ? weekStartOf(x, me.prefs.weekStart) : `${x.slice(0, 7)}-01`;
      const [then, now] = [start(asOf), start(me.today)];
      if (then === now) return h;
      let n = 0;
      for (const x of days.values()) if (x.done && start(x.date) === then) n++;
      const next = start(addDays(then, unit === 'week' ? 7 : 31));
      return n >= d.schedule.times && next === now ? h : lost();
    }
    for (let x = asOf; x < me.today; x = addDays(x, 1)) {
      const s = habitDayState(h, x, days.get(x), me.today, me.prefs.restDays);
      if (s === 'missed' || s === 'part') return lost();
    }
    return h;
  }
  liveStreak(me: Me, habits: readonly JourneyHabit[], days: readonly HabitDay[]) {
    const s = me.profile.streak;
    const by = daysByHabit(days);
    const rows = journeyDays(
      habits,
      by,
      s.asOf < addDays(me.today, -400) ? addDays(me.today, -400) : s.asOf,
      me.today,
      me.today,
      me.prefs.restDays,
    );
    const doneToday = (rows.at(-1)?.done ?? 0) > 0;
    const broken = rows.some((r) => r.date < me.today && r.planned > 0 && !r.done);
    return { current: broken && !doneToday ? 0 : s.current, longest: s.longest, doneToday };
  }

  // ── Counting ──

  /**
   * Counts something once. Doing it again changes nothing, taking it back takes the points back,
   * and a day never gives more than the limit. True when it was newly counted.
   */
  async count(me: Me, e: Counted): Promise<boolean> {
    const t = this.t(me.o);
    let id: string;
    let created = false;
    try {
      id = (
        await t.journey_events.insertOne({
          userId: me.o.userId,
          key: e.key,
          title: e.title,
          icon: e.icon,
          xp: 0,
          counts: e.counts,
          day: e.day,
          off: false,
          at: me.now,
        })
      )._id;
      created = true;
    } catch (err) {
      if (!(err instanceof MongoServerError && err.code === 11000)) throw err;
      const back = await t.journey_events.findOneAndUpdate(
        { userId: me.o.userId, key: e.key, off: true },
        { $set: { off: false, xp: 0, counts: e.counts, title: e.title, icon: e.icon } },
      );
      if (!back) return false;
      id = back._id;
    }
    const xp = e.xp > 0 ? Math.min(e.xp, JOURNEY_XP.dailyCap - (await this.xpOn(me.o, e.day))) : 0;
    if (xp > 0) await t.journey_events.updateOne({ _id: id }, { $set: { xp } });
    await this.add(me, Math.max(0, xp), e.counts, 1);
    return created;
  }
  async uncount(me: Me, key: string): Promise<void> {
    const d = await this.t(me.o).journey_events.findOneAndUpdate(
      { userId: me.o.userId, key, off: false },
      { $set: { off: true } },
    );
    if (d) await this.add(me, -d.xp, d.counts, -1);
  }
  private async xpOn(o: Owner, day: string): Promise<number> {
    const [r] = await this.t(o)
      .journey_events.aggregate<{ n: number }>([
        { $match: { userId: o.userId, day, off: false } },
        { $group: { _id: null, n: { $sum: '$xp' } } },
      ])
      .toArray();
    return r?.n ?? 0;
  }
  private async add(me: Me, xp: number, counts: JourneyCounts, sign: 1 | -1) {
    const inc: Record<string, number> = { xp };
    for (const [k, n] of Object.entries(counts)) inc[`counts.${k}`] = n * sign;
    const p = await this.t(me.o).journey_profiles.findOneAndUpdate(
      { userId: me.o.userId },
      { $inc: inc, $set: { updatedAt: me.now } } as never,
      { returnDocument: 'after' },
    );
    if (!p) return;
    const before = journeyLevel(p.xp - xp);
    const level = journeyLevel(p.xp);
    me.profile = p;
    if (xp > 0 && level > before)
      await this.celebrate(me, {
        id: `level:${level}`,
        kind: 'level',
        title: `Level ${level}`,
        text: `You are now ${journeyTitle(level)} in My Journey.`,
        icon: '⭐',
      });
  }

  /** Badges reached by the totals and the streak. Once earned, a badge stays. */
  async badges(me: Me): Promise<void> {
    const p = me.profile;
    const have = new Set(p.badges.map((b) => b.id));
    for (const b of JOURNEY_BADGES) {
      const n = b.of === 'streak' ? p.streak.longest : (p.counts[b.of] ?? 0);
      if (have.has(b.id) || n < b.need) continue;
      const won = await this.t(me.o).journey_profiles.updateOne(
        { userId: me.o.userId, 'badges.id': { $ne: b.id } },
        { $push: { badges: { id: b.id, at: me.now } } } as never,
      );
      if (won.modifiedCount)
        await this.celebrate(
          me,
          { id: `badge:${b.id}`, kind: 'badge', title: b.name, text: b.how, icon: b.icon },
          true,
        );
    }
  }

  /** Shown once, in whichever app opens next. */
  async celebrate(me: Me, m: JourneyMoment, notify = false): Promise<void> {
    await this.t(me.o).journey_profiles.updateOne(
      { userId: me.o.userId, 'moments.id': { $ne: m.id } },
      { $push: { moments: { $each: [m], $slice: -10 } } } as never,
    );
    if (notify && me.prefs.notify.achievements)
      await this.notify(me.o, 'journey_reward', `journey:${m.id}`, `${m.icon} ${m.title}`, m.text);
  }

  // ── Streaks ──

  /** One habit's streak, worked out again from all its days. */
  async restreakHabit(me: Me, d: JourneyHabitDoc): Promise<JourneyHabitDoc> {
    const rows = await this.t(me.o)
      .journey_habit_days.find({ habitId: d._id }, { projection: { note: 0 } })
      .toArray();
    const days = new Map(rows.map((x) => [x.date, dayOut(x)]));
    const h = habitOut(d);
    const s = habitStreak(h, days, me.today, me.prefs.restDays, me.prefs.weekStart);
    const done = new Set(rows.filter((x) => x.done).map((x) => x.date));
    const set = {
      streak: { ...s, asOf: me.today },
      nextRemindAt: this.remindAt(me, h, done),
    };
    await this.t(me.o).journey_habits.updateOne({ _id: d._id }, { $set: set });
    return { ...d, ...set };
  }
  remindAt(me: Me, h: JourneyHabit, done: ReadonlySet<string>): Date | null {
    return nextHabitReminder(h, done, me.now, me.today, me.zone, me.prefs.restDays);
  }

  /** The My Journey streak, from every finished day. Milestones are given once, ever. */
  async restreak(me: Me, habitDocs?: JourneyHabitDoc[]): Promise<void> {
    const t = this.t(me.o);
    const [habits, rows] = await Promise.all([
      habitDocs ?? this.habits(me.o),
      t.journey_habit_days
        .find(
          { userId: me.o.userId, $or: [{ done: true }, { mark: { $ne: null } }] },
          { projection: { habitId: 1, date: 1, done: 1, mark: 1 } },
        )
        .toArray(),
    ]);
    const done = new Set(rows.filter((r) => r.done).map((r) => r.date));
    const marks = new Map(rows.filter((r) => r.mark).map((r) => [`${r.habitId}|${r.date}`, r]));
    const first = [...done].reduce((a, b) => (a < b ? a : b), me.today);
    const live = habits.map(habitOut);
    const stats: { date: string; planned: number; done: number }[] = [];
    for (let d = first; d <= me.today; d = addDays(d, 1)) {
      if (done.has(d)) {
        stats.push({ date: d, planned: 1, done: 1 });
        continue;
      }
      // Only days with nothing done need a closer look: did anything ask for one?
      const asked = live.some((h) => {
        if (h.status === 'archived' && d > h.updatedAt.slice(0, 10)) return false;
        const m = marks.get(`${h.habitId}|${d}`);
        const day = m ? ({ done: false, mark: m.mark, value: 0, checks: [] } as never) : undefined;
        return (
          !isFlexible(h, d) &&
          habitDayState(h, d, day, addDays(me.today, 1), me.prefs.restDays) === 'missed'
        );
      });
      stats.push({ date: d, planned: asked ? 1 : 0, done: 0 });
    }
    const s = journeyStreak(stats, me.today);
    const longest = Math.max(s.longest, me.profile.streak.longest);
    const streak = { current: s.current, longest, asOf: me.today };
    me.profile = { ...me.profile, streak };
    await t.journey_profiles.updateOne(
      { userId: me.o.userId },
      { $set: { streak, nextNudgeAt: this.nudgeAt(me, s.doneToday, habits.length > 0) } },
    );
    for (const n of STREAK_MARKS)
      if (s.current >= n) {
        const fresh = await this.count(me, {
          key: `streak:${n}`,
          title: `${n}-day streak`,
          icon: '🔥',
          xp: JOURNEY_XP.streak,
          counts: {},
          day: me.today,
        });
        if (fresh)
          await this.celebrate(me, {
            id: `streak:${n}`,
            kind: 'streak',
            title: `${n} days in a row`,
            text: 'Your My Journey streak is growing.',
            icon: '🔥',
          });
      }
  }

  // ── When to say something ──

  /** The next evening with a reason: a streak still open, or the end of a week or month. */
  nudgeAt(me: Me, doneToday: boolean, inUse: boolean): Date | null {
    if (!inUse) return null;
    const { notify, eveningHour, weekStart } = me.prefs;
    const hm = `${String(eveningHour).padStart(2, '0')}:00`;
    const streak = notify.streaks && me.profile.streak.current >= 3;
    for (let i = 0; i <= 31; i++) {
      const d = addDays(me.today, i);
      const at = calendyInstant(d, hm, me.zone);
      if (at <= me.now) continue;
      const tomorrow = addDays(d, 1);
      if (
        (streak && !(i === 0 && doneToday)) ||
        (notify.weekly && weekStartOf(tomorrow, weekStart) === tomorrow) ||
        (notify.monthly && tomorrow.endsWith('-01'))
      )
        return at;
    }
    return null;
  }
  goalRemindAt(me: Me, g: JourneyGoalDoc, after = me.now) {
    const goal = goalOut(g);
    const wanted = {
      ...goal,
      ...(me.prefs.notify.milestones ? {} : { milestones: [], steps: [] }),
      ...(me.prefs.notify.goals ? {} : { targetDate: null }),
    };
    return goalDates(wanted).length
      ? nextGoalReminder(wanted, after, me.zone, me.prefs.morningHour)
      : null;
  }

  /** In the app, live, and as a push. One per subject: a newer one replaces it. */
  async notify(
    o: Owner,
    kind: Extract<NotificationKind, `journey_${string}`>,
    subject: string,
    title: string,
    body: string,
    from: { userId: string; name: string; avatarUrl: string | null } | null = null,
  ): Promise<void> {
    try {
      const t = this.t(o);
      const messageId = subject.slice(0, 80);
      await t.notifications.deleteMany({ userId: o.userId, messageId, kind });
      const d = await t.notifications.insertOne({
        userId: o.userId,
        kind,
        conversationId: null,
        messageId,
        actorId: from?.userId ?? o.userId,
        actorName: from?.name ?? null,
        ...(from ? { actorAvatarUrl: from.avatarUrl } : {}),
        preview: `${title}: ${body}`.slice(0, NOTIFICATION_PREVIEW_LENGTH),
        createdAt: new Date(),
        readAt: null,
      });
      this.realtime.toUser(o.tenantId, o.userId, 'notification:new', toNotification(d));
      void this.notifications
        .pushToUsers(
          o.tenantId,
          [o.userId],
          title,
          body,
          { type: 'journey', kind, notificationId: d._id, messageId },
          {
            category:
              kind === 'journey_streak'
                ? 'streaks'
                : kind === 'journey_reward' || kind === 'journey_social'
                  ? 'achievements'
                  : 'reminders',
          },
        )
        .catch((e) => this.log.warn(`push failed: ${String(e)}`));
    } catch (e) {
      this.log.warn(`notification failed: ${String(e)}`);
    }
  }

  /** The same by email, for whoever switched that on. Never throws. */
  async mail(o: Owner, title: string, text: string, button: string): Promise<void> {
    try {
      if (!(await this.mailer.enabled(o.tenantId, 'other'))) return;
      const [t, u] = await Promise.all([
        this.db.tenants.findOne({ _id: o.tenantId }),
        this.t(o).users.findOne({ _id: o.userId, status: 'active' }),
      ]);
      if (!u?.email) return;
      await this.mailer.deliver(
        o.tenantId,
        renderMail({ name: u.displayName, email: u.email }, title, await this.accounts.brand(t), {
          art: 'reminder',
          tone: 'good',
          eyebrow: 'My Journey',
          preview: text,
          title,
          paragraphs: [`Hello ${u.displayName},`, text],
          button: { label: button, url: `${this.accounts.webBase}/app?s=journey` },
          note: 'You get these because emails are on in My Journey → Settings.',
        }),
        { category: 'other', userId: o.userId },
      );
    } catch (e) {
      this.log.warn(`email failed: ${(e as Error).message}`);
    }
  }
  newId = newId;
  recentFrom = (today: string) => addDays(today, -(RECENT_DAYS - 1));
}
