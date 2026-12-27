import { Injectable } from '@nestjs/common';
import {
  BalanceSchema,
  CreateGoalSchema,
  CreateHabitSchema,
  FUTURE_HORIZONS,
  FutureSchema,
  GoalNoteSchema,
  GoalTickSchema,
  JOURNEY_FRAMES,
  JOURNEY_THEMES,
  JOURNEY_XP,
  JournalSchema,
  JourneyReviewSchema,
  LogHabitSchema,
  MarkHabitSchema,
  MoveHabitDaySchema,
  PlanSchema,
  RestDaySchema,
  ReviewKeySchema,
  SnoozeSchema,
  StartFocusSchema,
  UpdateGoalSchema,
  UpdateHabitSchema,
  UpdateJourneyPrefsSchema,
  VisionBoardSchema,
  addDays,
  canLogDay,
  daysByHabit,
  goalProblem,
  goalTerm,
  growthScore,
  habitDayState,
  habitProblem,
  habitTarget,
  isPlanned,
  journalIsEmpty,
  journeyDays,
  journeyLevel,
  logHabitDay,
  mergeJourneyPrefs,
  newGoalFields,
  newHabitFields,
  readJourneyPrefs,
  refreshJourney,
  tickGoal,
  type BalanceCheck,
  type BalanceFields,
  type CreateHabit,
  type DayPlan,
  type FocusSession,
  type GoalLogEntry,
  type HabitDay,
  type JournalEntry,
  type JournalFields,
  type JourneyGoal,
  type JourneyHabit,
  type JourneyPrefs,
  type JourneyReview,
  type JourneyState,
  type LogHabit,
  type VisionBoard,
} from '@sampledge/contracts';
import { z } from 'zod';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  JourneyBoardDoc,
  JourneyFocusDoc,
  JourneyGoalDoc,
  JourneyHabitDoc,
} from '../database/documents.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { StreakPeople } from '../streaks/people.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { JourneyFiles, isPicture } from './journey-files.service.js';
import { JourneyPolicyService } from './journey-policy.service.js';
import { JourneySocial } from './journey-social.service.js';
import { JourneyStore, goalOut, habitOut, type Me } from './journey-store.js';

const Ymd = z.iso.date('Pick a real date');
const invalid = (message: string) => new AppError('VALIDATION_FAILED', message);
const isDuplicate = (e: unknown) => (e as { code?: number }).code === 11000;
const LEARNING = 'learning';

/**
 * My Journey (docs/my-journey.md): one person's habits, goals, plans, journal, focus and boards.
 * Every query is held to the caller's own records. There is no path for an admin or the Console
 * to read them; what others can see goes through JourneySocial, one shared thing at a time.
 */
@Injectable()
export class JourneyService {
  constructor(
    private readonly store: JourneyStore,
    private readonly files: JourneyFiles,
    private readonly policy: JourneyPolicyService,
    private readonly social: JourneySocial,
    private readonly streaks: StreaksService,
    private readonly people: StreakPeople,
    private readonly entitlements: EntitlementsService,
  ) {}

  // ── The whole picture ──

  async state(ctx: TenantContext, tz?: string): Promise<JourneyState> {
    const me = await this.store.me(ctx, tz);
    const t = this.store.t(me.o);
    const own = { userId: me.o.userId };
    const from = this.store.recentFrom(me.today);
    const monthStart = `${me.today.slice(0, 7)}-01`;
    const [
      habitDocs,
      days,
      goalDocs,
      plan,
      journal,
      focus,
      focusDone,
      recent,
      used,
      limits,
      policy,
      social,
      cards,
      protectedNow,
    ] = await Promise.all([
      this.store.habits(me.o),
      this.store.days(me.o, from),
      this.store.goals(me.o),
      t.journey_notes.findOne({ ...own, kind: 'plan', key: me.today }),
      t.journey_notes.findOne(
        { ...own, kind: 'journal', key: me.today },
        { projection: { _id: 1 } },
      ),
      this.currentFocus(me),
      t.journey_focus
        .find({ ...own, day: me.today, status: { $in: ['done', 'stopped'] } })
        .toArray(),
      t.journey_events
        .find({ ...own, off: false })
        .sort({ day: -1, at: -1 })
        .limit(12)
        .toArray(),
      this.files.used(me.o),
      this.policy.limits(ctx),
      this.policy.current(),
      this.social.brief(me),
      this.people.cards([me.key]),
      t.journey_habit_days.countDocuments({
        ...own,
        mark: 'protected',
        date: { $gte: monthStart },
      }),
    ]);
    const by = daysByHabit(days);
    const habits = habitDocs.map((d) => this.store.liveHabit(d, by.get(d._id) ?? new Map(), me));
    const card = cards.get(me.key);
    const state = refreshJourney({
      today: me.today,
      timeZone: me.zone,
      me: { key: me.key, name: card?.name ?? '', avatarUrl: card?.avatarUrl ?? null },
      prefs: me.prefs,
      frame: me.profile.frame,
      xp: me.profile.xp,
      counts: me.profile.counts,
      badges: me.profile.badges.map((b) => ({ id: b.id, at: b.at.toISOString() })),
      streak: this.store.liveStreak(me, habits, days),
      protection: {
        left: me.prefs.protection ? Math.max(0, policy.protection - protectedNow) : 0,
        perMonth: policy.protection,
      },
      habits,
      days,
      goals: goalDocs.map(goalOut),
      plan: parse(PlanSchema, plan?.data ?? {}),
      journalToday: !!journal,
      focus,
      focusToday: focusDone.reduce((n, f) => n + f.seconds, 0),
      future: me.profile.future,
      garden: me.profile.garden,
      score: { total: null, parts: [] },
      recent: recent.map((e) => ({
        id: e._id,
        title: e.title,
        icon: e.icon,
        xp: e.xp,
        at: e.at.toISOString(),
      })),
      invites: social.invites,
      moments: me.profile.moments,
      limits,
      storageUsed: used,
    });
    return {
      ...state,
      score: growthScore({
        today: me.today,
        days: journeyDays(habits, by, from, me.today, me.today, me.prefs.restDays),
        goals: state.goals,
        challenges: social.challenges,
        weights: me.prefs.score,
      }),
    };
  }

  // ── Habits ──

  private async habit(me: Me, id: string): Promise<JourneyHabitDoc> {
    const h = await this.store.t(me.o).journey_habits.findOne({ _id: id, userId: me.o.userId });
    if (!h) throw notFound('Habit');
    return h;
  }
  private async assertGoal(me: Me, id: string | null | undefined) {
    if (!id) return;
    const g = await this.store
      .t(me.o)
      .journey_goals.findOne({ _id: id, userId: me.o.userId }, { projection: { _id: 1 } });
    if (!g) throw invalid('That goal is no longer there');
  }

  /** Saved once however often the device retries: the id comes from the device. */
  async createHabit(ctx: TenantContext, body: unknown): Promise<JourneyHabit> {
    const { habitId, ...r } = parse(CreateHabitSchema, body);
    const me = await this.store.me(ctx);
    const t = this.store.t(me.o);
    const again = await t.journey_habits.findOne({ _id: habitId, userId: me.o.userId });
    if (again) return habitOut(again);
    const fields = newHabitFields(r);
    const problem = habitProblem(fields);
    if (problem) throw invalid(problem);
    const { habits: max } = await this.policy.limits(ctx);
    const have = await t.journey_habits.countDocuments({
      userId: me.o.userId,
      status: { $ne: 'archived' },
    });
    if (have >= max)
      throw invalid(`You can keep up to ${max} habits. Archive or delete one you no longer need.`);
    await this.assertGoal(me, fields.goalId);
    await this.files.attach(me.o, `habit:${habitId}`, [fields.imageId]);
    let doc: JourneyHabitDoc;
    try {
      doc = await t.journey_habits.insertOne({
        ...fields,
        _id: habitId,
        userId: me.o.userId,
        status: 'active',
        order: have,
        past: [],
        pauses: [],
        moves: [],
        challengeIds: [],
        archivedOn: null,
        streak: {
          current: 0,
          longest: 0,
          total: 0,
          unit:
            fields.schedule.type === 'weekly'
              ? 'week'
              : fields.schedule.type === 'monthly'
                ? 'month'
                : 'day',
          asOf: me.today,
        },
        nextRemindAt: null,
        createdAt: me.now,
        updatedAt: me.now,
      });
    } catch (e) {
      if (isDuplicate(e))
        throw new AppError('CONFLICT', 'That habit could not be saved. Try again.');
      throw e;
    }
    doc = await this.store.restreakHabit(me, doc);
    await this.store.restreak(me);
    await this.store.ping(me.o);
    return habitOut(doc);
  }

  async updateHabit(ctx: TenantContext, id: string, body: unknown): Promise<JourneyHabit> {
    const r = parse(UpdateHabitSchema, body);
    const me = await this.store.me(ctx);
    const had = await this.habit(me, id);
    const next: JourneyHabitDoc = { ...had, ...r, updatedAt: me.now };
    const problem = habitProblem(next);
    if (problem) throw invalid(problem);
    if (r.goalId) await this.assertGoal(me, r.goalId);
    if (r.imageId !== undefined) await this.files.attach(me.o, `habit:${id}`, [r.imageId]);
    if (r.status && r.status !== had.status) {
      if (r.status === 'active') {
        const { habits: max } = await this.policy.limits(ctx);
        const have = await this.store
          .t(me.o)
          .journey_habits.countDocuments({ userId: me.o.userId, status: { $ne: 'archived' } });
        if (had.status === 'archived' && have >= max)
          throw invalid(`You can keep up to ${max} habits. Archive another one first.`);
      }
      // The time it was paused or put away never counts as missed.
      const open = next.pauses.findIndex((p) => p.to === null);
      if (r.status === 'active' && open >= 0)
        next.pauses = next.pauses
          .map((p, i) => (i === open ? { ...p, to: me.today } : p))
          .filter((p) => p.to === null || p.to > p.from);
      if (r.status !== 'active' && open < 0)
        next.pauses = [...next.pauses, { from: me.today, to: null }].slice(-100);
      next.archivedOn = r.status === 'archived' ? me.today : null;
    }
    const planned = (h: JourneyHabitDoc) => JSON.stringify([h.schedule, h.restDays, h.startDate]);
    // What was expected on days gone by stays as it was.
    if (planned(next) !== planned(had) && had.startDate < me.today)
      next.past = [
        ...had.past.filter((p) => p.until < addDays(me.today, -1)),
        {
          until: addDays(me.today, -1),
          schedule: had.schedule,
          restDays: had.restDays,
          startDate: had.startDate,
        },
      ].slice(-60);
    const { _id, tenantId, userId, streak, ...set } = next;
    void _id;
    void tenantId;
    void userId;
    void streak;
    await this.store.t(me.o).journey_habits.updateOne({ _id: id }, { $set: set });
    const saved = await this.store.restreakHabit(me, next);
    await this.store.restreak(me);
    await this.store.ping(me.o);
    return habitOut(saved);
  }

  /** Its records go with it. What it grew in the garden stays. */
  async removeHabit(ctx: TenantContext, id: string): Promise<void> {
    const me = await this.store.me(ctx);
    const t = this.store.t(me.o);
    const h = await t.journey_habits.findOneAndUpdate(
      { _id: id, userId: me.o.userId },
      { $set: { status: 'archived', nextRemindAt: null } },
    );
    if (!h) return;
    const gone = await t.journey_habits.deleteMany({ _id: id, userId: me.o.userId });
    if (gone.deletedCount && h.streak.total > 0)
      await t.journey_profiles.updateOne({ userId: me.o.userId }, {
        $push: {
          garden: {
            $each: [{ name: h.name, icon: h.icon, color: h.color, total: h.streak.total }],
            $slice: -200,
          },
        },
      } as never);
    await t.journey_habit_days.deleteMany({ habitId: id, userId: me.o.userId });
    await this.files.attach(me.o, `habit:${id}`, []);
    await this.store.restreak(me);
    await this.store.ping(me.o);
  }

  async orderHabits(ctx: TenantContext, body: unknown): Promise<void> {
    const { ids } = parse(z.object({ ids: z.array(z.string().max(64)).max(500) }).strict(), body);
    const me = await this.store.me(ctx);
    await Promise.all(
      ids.map((id, order) =>
        this.store
          .t(me.o)
          .journey_habits.updateOne({ _id: id, userId: me.o.userId }, { $set: { order } }),
      ),
    );
    await this.store.ping(me.o);
  }

  /** Sets one day of a habit. Sending it twice, or from two devices, changes nothing more. */
  async log(ctx: TenantContext, id: string, date: string, body: unknown): Promise<HabitDay> {
    const change = parse(LogHabitSchema, body);
    const day = parse(Ymd, date);
    const me = await this.store.me(ctx);
    const out = await this.write(me, await this.habit(me, id), day, () => change);
    await this.store.ping(me.o);
    return out;
  }

  private async write(
    me: Me,
    d: JourneyHabitDoc,
    date: string,
    change: (had: HabitDay | undefined) => LogHabit,
  ): Promise<HabitDay> {
    if (!canLogDay(date, me.today))
      throw invalid('Only today and the last 7 days can be filled in');
    const h = habitOut(d);
    if (date < h.startDate && !isPlanned(h, date)) throw invalid('The habit had not started yet');
    const t = this.store.t(me.o);
    const [row] = await this.store.days(me.o, date, date, { habitId: d._id });
    const next = logHabitDay(h, row, date, change(row), me.now.toISOString());
    const { habitId, date: key, at, ...set } = next;
    await t.journey_habit_days.updateOne(
      { habitId, date: key },
      { $set: { ...set, at: new Date(at) }, $setOnInsert: { userId: me.o.userId } },
      { upsert: true },
    );
    if (next.done !== !!row?.done) await this.doneChanged(me, d, next);
    return next;
  }

  /** A day became finished, or unfinished again: streaks, points, badges and challenges follow. */
  private async doneChanged(me: Me, d: JourneyHabitDoc, day: HabitDay): Promise<void> {
    const saved = await this.store.restreakHabit(me, d);
    const recent = day.date >= addDays(me.today, -1);
    const key = `habit:${d._id}:${day.date}`;
    if (day.done) {
      const hour = Number(
        new Intl.DateTimeFormat('en-GB', {
          timeZone: me.zone,
          hour: '2-digit',
          hourCycle: 'h23',
        }).format(me.now),
      );
      await this.store.count(me, {
        key,
        title: d.name,
        icon: d.icon,
        xp: recent ? JOURNEY_XP.habit : 0,
        counts: {
          habit: 1,
          ...(d.categoryId === LEARNING ? { learning: 1 } : {}),
          ...(day.date === me.today && hour < 8 ? { early: 1 } : {}),
        },
        day: day.date,
      });
    } else await this.store.uncount(me, key);
    const docs = (await this.store.habits(me.o)).map((x) => (x._id === d._id ? saved : x));
    await this.perfect(me, docs, day.date, recent);
    await this.store.restreak(me, docs);
    if (d.challengeIds.length) await this.social.progress(me, saved);
    await this.store.badges(me);
  }

  /** Everything planned on a day is finished. */
  private async perfect(me: Me, docs: JourneyHabitDoc[], date: string, recent: boolean) {
    const days = await this.store.days(me.o, date, date);
    const [stat] = journeyDays(
      docs.map(habitOut),
      daysByHabit(days),
      date,
      date,
      me.today,
      me.prefs.restDays,
    );
    const key = `perfect:${date}`;
    if (!stat || !stat.planned || stat.done < stat.planned) return this.store.uncount(me, key);
    const fresh = await this.store.count(me, {
      key,
      title: 'Everything planned is done',
      icon: '🌟',
      xp: recent ? JOURNEY_XP.perfect : 0,
      counts: { perfect: 1 },
      day: date,
    });
    if (!fresh || date !== me.today) return;
    await this.store.celebrate(me, {
      id: key,
      kind: 'perfect',
      title: 'A perfect day',
      text: 'Everything you planned for today is done.',
      icon: '🌟',
    });
    const { dayPoints } = await this.policy.current();
    // SampConnect points, once a day at most; the wallet never says what was done.
    await this.streaks.giveXp(me.o, dayPoints, date, {
      key: `journey:day:${date}`,
      category: 'daily',
      title: 'My Journey',
      detail: 'Finished everything planned for the day',
      ref: null,
    });
  }

  /** A rest day planned in time, or a missed day covered with a protection credit. */
  async mark(ctx: TenantContext, id: string, date: string, body: unknown): Promise<void> {
    const { mark } = parse(MarkHabitSchema, body);
    const day = parse(Ymd, date);
    const me = await this.store.me(ctx);
    const d = await this.habit(me, id);
    await this.setMark(me, d, day, mark);
    await this.store.restreakHabit(me, d);
    await this.store.restreak(me);
    await this.store.ping(me.o);
  }
  /** Rest (or not) for everything planned on a day. */
  async rest(ctx: TenantContext, date: string, body: unknown): Promise<void> {
    const { rest } = parse(RestDaySchema, body);
    const day = parse(Ymd, date);
    const me = await this.store.me(ctx);
    if (day < me.today) throw invalid('Plan a rest day for today or later');
    for (const d of await this.store.habits(me.o)) {
      if (d.status !== 'active' || !isPlanned(habitOut(d), day)) continue;
      await this.setMark(me, d, day, rest ? 'rest' : null);
      await this.store.restreakHabit(me, d);
    }
    await this.store.restreak(me);
    await this.store.ping(me.o);
  }
  private async setMark(me: Me, d: JourneyHabitDoc, date: string, mark: HabitDay['mark']) {
    const h = habitOut(d);
    const t = this.store.t(me.o);
    const [row] = await this.store.days(me.o, date, date, { habitId: d._id });
    if ((row?.mark ?? null) === mark) return;
    if (row?.done && mark) throw invalid('That day is already done');
    if (mark === 'rest' || (mark === null && row?.mark === 'rest')) {
      if (date < me.today) throw invalid('Plan a rest day for today or later');
      if (date > addDays(me.today, 366)) throw invalid('That is too far ahead');
    } else {
      if (mark === 'protected') {
        if (!me.prefs.protection) throw invalid('Streak protection is switched off in Settings');
        const s = habitDayState(h, date, row, me.today, me.prefs.restDays);
        if (!canLogDay(date, me.today) || date >= me.today || (s !== 'missed' && s !== 'part'))
          throw invalid('Only a day you missed in the last 7 days can be protected');
        const { protection } = await this.policy.current();
        const used = await t.journey_habit_days.countDocuments({
          userId: me.o.userId,
          mark: 'protected',
          date: { $gte: `${me.today.slice(0, 7)}-01` },
        });
        if (used >= protection)
          throw invalid('You have used all protection credits for this month');
      } else throw invalid('A protected day stays protected');
    }
    await t.journey_habit_days.updateOne(
      { habitId: d._id, date },
      {
        $set: { mark, at: me.now },
        $setOnInsert: {
          userId: me.o.userId,
          value: 0,
          checks: [],
          answeredNo: false,
          note: '',
          done: false,
          target: habitTarget(h, date),
        },
      },
      { upsert: true },
    );
  }

  /** Does one planned day on another day instead. */
  async move(ctx: TenantContext, id: string, body: unknown): Promise<void> {
    const { from, to } = parse(MoveHabitDaySchema, body);
    const me = await this.store.me(ctx);
    const d = await this.habit(me, id);
    const h = habitOut(d);
    if (from < me.today || to < me.today) throw invalid('Only days from today on can be moved');
    if (!isPlanned(h, from)) throw invalid('Nothing is planned on that day');
    if (isPlanned(h, to)) throw invalid('It is already planned on that day');
    // Moving a moved day back or on again never leaves a chain behind.
    const origin = d.moves.find((m) => m.to === from);
    const rest = d.moves.filter((m) => m !== origin && m.to >= addDays(me.today, -60));
    const start = origin?.from ?? from;
    const moves = start === to ? rest : [...rest, { from: start, to }];
    await this.store
      .t(me.o)
      .journey_habits.updateOne(
        { _id: id },
        { $set: { moves: moves.slice(-100), updatedAt: me.now } },
      );
    await this.store.restreakHabit(me, { ...d, moves });
    await this.store.ping(me.o);
  }

  async snooze(ctx: TenantContext, id: string, body: unknown): Promise<void> {
    const { minutes } = parse(SnoozeSchema, body);
    const me = await this.store.me(ctx);
    await this.habit(me, id);
    await this.store
      .t(me.o)
      .journey_habits.updateOne(
        { _id: id },
        { $set: { nextRemindAt: new Date(me.now.getTime() + minutes * 60_000) } },
      );
  }

  /** One habit's whole history, a page at a time. */
  async history(ctx: TenantContext, id: string, q: Record<string, unknown>): Promise<HabitDay[]> {
    const me = await this.store.me(ctx);
    await this.habit(me, id);
    const before = q.before ? parse(Ymd, q.before) : addDays(me.today, 1);
    return (
      await this.store
        .t(me.o)
        .journey_habit_days.find({ habitId: id, date: { $lt: before } })
        .sort({ date: -1 })
        .limit(100)
        .toArray()
    ).map((x) => ({
      habitId: id,
      date: x.date,
      value: x.value,
      checks: x.checks,
      answeredNo: x.answeredNo,
      note: x.note,
      done: x.done,
      target: x.target,
      mark: x.mark,
      at: x.at.toISOString(),
    }));
  }
  /** Days of every habit, for calendars and heat maps. */
  async days(ctx: TenantContext, q: Record<string, unknown>): Promise<HabitDay[]> {
    const from = parse(Ymd, q.from);
    const to = parse(Ymd, q.to);
    if (to < from || addDays(from, 400) < to) throw invalid('Choose a year at most');
    return this.store.days((await this.store.me(ctx)).o, from, to);
  }

  // ── Goals ──

  private async goal(me: Me, id: string): Promise<JourneyGoalDoc> {
    const g = await this.store.t(me.o).journey_goals.findOne({ _id: id, userId: me.o.userId });
    if (!g) throw notFound('Goal');
    return g;
  }
  private async checkGoal(me: Me, g: JourneyGoalDoc) {
    const problem = goalProblem(g);
    if (problem) throw invalid(problem);
    if (!g.parentId) return;
    // A goal can't sit inside itself, however deep.
    let at: string | null = g.parentId;
    for (let i = 0; at; i++) {
      if (at === g._id || i > 5) throw invalid('A goal can’t be inside itself');
      const parent: JourneyGoalDoc | null = await this.store
        .t(me.o)
        .journey_goals.findOne({ _id: at, userId: me.o.userId });
      if (!parent) throw invalid('That goal is no longer there');
      at = parent.parentId;
    }
  }
  private fileIds = (g: JourneyGoalDoc) => [
    g.imageId,
    ...g.fileIds,
    ...g.milestones.flatMap((m) => m.fileIds),
    ...g.steps.flatMap((s) => s.fileIds),
  ];

  async createGoal(ctx: TenantContext, body: unknown): Promise<JourneyGoal> {
    const { goalId, ...r } = parse(CreateGoalSchema, body);
    const me = await this.store.me(ctx);
    const t = this.store.t(me.o);
    const again = await t.journey_goals.findOne({ _id: goalId, userId: me.o.userId });
    if (again) return goalOut(again);
    const { goals: max } = await this.policy.limits(ctx);
    const have = await t.journey_goals.countDocuments({
      userId: me.o.userId,
      status: { $in: ['active', 'paused'] },
    });
    if (have >= max)
      throw invalid(`You can work on up to ${max} goals at once. Finish or archive one first.`);
    const doc = {
      ...newGoalFields(r),
      _id: goalId,
      tenantId: me.o.tenantId,
      userId: me.o.userId,
      status: 'active',
      order: have,
      completedAt: null,
      nextRemindAt: null,
      createdAt: me.now,
      updatedAt: me.now,
    } as JourneyGoalDoc;
    await this.checkGoal(me, doc);
    await this.files.attach(me.o, `goal:${goalId}`, this.fileIds(doc));
    doc.nextRemindAt = this.store.goalRemindAt(me, doc)?.at ?? null;
    try {
      await t.journey_goals.insertOne(doc);
    } catch (e) {
      if (isDuplicate(e))
        throw new AppError('CONFLICT', 'That goal could not be saved. Try again.');
      throw e;
    }
    await this.writeLog(me, goalId, 'created', 'Goal created', 0);
    // Milestones and steps ticked while it was being made count like any other.
    const blank = {
      ...doc,
      milestones: doc.milestones.map((m) => ({ ...m, done: false, doneAt: null })),
    };
    await this.goalMoved(me, blank, doc);
    await this.store.ping(me.o);
    return goalOut(doc);
  }

  async updateGoal(ctx: TenantContext, id: string, body: unknown): Promise<JourneyGoal> {
    const r = parse(UpdateGoalSchema, body);
    const me = await this.store.me(ctx);
    const had = await this.goal(me, id);
    const next: JourneyGoalDoc = { ...had, ...r };
    const at = me.now.toISOString();
    if (r.milestones)
      next.milestones = r.milestones.map((m) => {
        const was = had.milestones.find((x) => x.id === m.id);
        return { ...m, doneAt: m.done ? (was?.doneAt ?? at) : null };
      });
    if (r.steps)
      next.steps = r.steps.map((s) => {
        const was = had.steps.find((x) => x.id === s.id);
        return { ...s, doneAt: s.status === 'done' ? (was?.doneAt ?? at) : null };
      });
    if (r.status === 'active' && had.status !== 'active' && had.status !== 'paused') {
      const { goals: max } = await this.policy.limits(ctx);
      const have = await this.store.t(me.o).journey_goals.countDocuments({
        userId: me.o.userId,
        status: { $in: ['active', 'paused'] },
      });
      if (have >= max) throw invalid(`You can work on up to ${max} goals at once.`);
    }
    return this.saveGoal(me, had, next);
  }
  async tick(ctx: TenantContext, id: string, body: unknown): Promise<JourneyGoal> {
    const r = parse(GoalTickSchema, body);
    const me = await this.store.me(ctx);
    const had = await this.goal(me, id);
    const here = r.milestoneId
      ? had.milestones.some((m) => m.id === r.milestoneId)
      : had.steps.some((s) => s.id === r.stepId);
    if (!here) throw notFound(r.milestoneId ? 'Milestone' : 'Step');
    return this.saveGoal(me, had, tickGoal(had, r, me.now.toISOString()));
  }

  private async saveGoal(me: Me, had: JourneyGoalDoc, next: JourneyGoalDoc): Promise<JourneyGoal> {
    await this.checkGoal(me, next);
    if (JSON.stringify(this.fileIds(had)) !== JSON.stringify(this.fileIds(next)))
      await this.files.attach(me.o, `goal:${had._id}`, this.fileIds(next));
    next.updatedAt = me.now;
    next.completedAt = next.status === 'done' ? (had.completedAt ?? me.now) : null;
    next.nextRemindAt = this.store.goalRemindAt(me, next)?.at ?? null;
    const { _id, tenantId, userId, createdAt, ...set } = next;
    void tenantId;
    void userId;
    void createdAt;
    await this.store.t(me.o).journey_goals.updateOne({ _id }, { $set: set });
    await this.goalMoved(me, had, next);
    await this.store.ping(me.o);
    return goalOut(next);
  }

  /** What changed goes into the goal's history, and what was reached is counted, once. */
  private async goalMoved(me: Me, had: JourneyGoalDoc, next: JourneyGoalDoc): Promise<void> {
    const id = next._id;
    const day = me.today;
    for (const m of next.milestones) {
      const was = !!had.milestones.find((x) => x.id === m.id)?.done;
      if (m.done === was) continue;
      const key = `milestone:${id}:${m.id}`;
      await this.writeLog(
        me,
        id,
        'milestone',
        m.done ? `Reached: ${m.title}` : `Reopened: ${m.title}`,
        null,
        m.id,
      );
      if (!m.done) {
        await this.store.uncount(me, key);
        continue;
      }
      const fresh = await this.store.count(me, {
        key,
        title: m.title,
        icon: '🚩',
        xp: JOURNEY_XP.milestone,
        counts: { milestone: 1 },
        day,
      });
      if (fresh)
        await this.store.celebrate(me, {
          id: key,
          kind: 'milestone',
          title: 'Milestone reached',
          text: m.title,
          icon: '🚩',
        });
    }
    for (const s of next.steps) {
      const was = had.steps.find((x) => x.id === s.id)?.status === 'done';
      if ((s.status === 'done') !== was)
        await this.writeLog(
          me,
          id,
          'step',
          was ? `Reopened: ${s.title}` : `Finished: ${s.title}`,
          null,
        );
    }
    if (had.currentValue !== next.currentValue)
      await this.writeLog(
        me,
        id,
        'progress',
        `${had.currentValue} → ${next.currentValue} ${next.unit}`.trim(),
        null,
      );
    if (had.manual !== next.manual)
      await this.writeLog(me, id, 'progress', `${had.manual}% → ${next.manual}%`, next.manual);
    if (had.targetDate !== next.targetDate)
      await this.writeLog(
        me,
        id,
        'dates',
        `Target date: ${next.targetDate ?? 'none'} (was ${had.targetDate ?? 'none'})`,
        null,
      );
    if (had.status !== next.status) {
      const key = `goal:${id}`;
      const words = {
        active: 'Goal is active again',
        paused: 'Goal paused',
        done: 'Goal reached',
        archived: 'Goal archived',
      };
      await this.writeLog(
        me,
        id,
        'status',
        words[next.status],
        next.status === 'done' ? 100 : null,
      );
      if (next.status === 'done') {
        const term = goalTerm(next.term);
        const extra = { weekly: 'goal_weekly', monthly: 'goal_monthly', yearly: 'goal_yearly' }[
          term.id as string
        ];
        const fresh = await this.store.count(me, {
          key,
          title: next.title,
          icon: next.icon,
          xp: term.xp,
          counts: { goal: 1, ...(extra ? { [extra]: 1 } : {}) },
          day,
        });
        if (fresh)
          await this.store.celebrate(me, {
            id: key,
            kind: 'goal',
            title: 'Goal reached',
            text: next.title,
            icon: next.icon,
          });
      } else if (had.status === 'done' && next.status !== 'archived')
        await this.store.uncount(me, key);
    }
    await this.store.badges(me);
  }
  private writeLog(
    me: Me,
    goalId: string,
    kind: GoalLogEntry['kind'],
    text: string,
    progress: number | null,
    milestoneId: string | null = null,
    _id?: string,
  ) {
    return this.store.t(me.o).journey_goal_log.insertOne({
      ...(_id ? { _id } : {}),
      userId: me.o.userId,
      goalId,
      kind,
      text: text.slice(0, 1000),
      progress,
      milestoneId,
      at: new Date(),
    });
  }

  async goalLog(
    ctx: TenantContext,
    id: string,
    q: Record<string, unknown>,
  ): Promise<GoalLogEntry[]> {
    const me = await this.store.me(ctx);
    await this.goal(me, id);
    const before = typeof q.before === 'string' ? new Date(q.before) : null;
    const rows = await this.store
      .t(me.o)
      .journey_goal_log.find({
        userId: me.o.userId,
        goalId: id,
        ...(before && !Number.isNaN(before.getTime()) ? { at: { $lt: before } } : {}),
      })
      .sort({ at: -1 })
      .limit(50)
      .toArray();
    return rows.map((r) => ({
      id: r._id,
      kind: r.kind,
      text: r.text,
      progress: r.progress,
      milestoneId: r.milestoneId,
      at: r.at.toISOString(),
    }));
  }
  async addNote(ctx: TenantContext, id: string, body: unknown): Promise<void> {
    const { noteId, text, milestoneId } = parse(GoalNoteSchema, body);
    const me = await this.store.me(ctx);
    await this.goal(me, id);
    await this.writeLog(me, id, 'note', text, null, milestoneId ?? null, noteId).catch((e) => {
      if (!isDuplicate(e)) throw e;
    });
    await this.store.ping(me.o);
  }
  async goalFiles(ctx: TenantContext, id: string) {
    const me = await this.store.me(ctx);
    await this.goal(me, id);
    return this.files.list(me.o, `goal:${id}`);
  }

  async removeGoal(ctx: TenantContext, id: string): Promise<void> {
    const me = await this.store.me(ctx);
    const t = this.store.t(me.o);
    const own = { userId: me.o.userId };
    const gone = await t.journey_goals.deleteMany({ _id: id, ...own });
    if (!gone.deletedCount) return;
    await Promise.all([
      t.journey_goal_log.deleteMany({ goalId: id, ...own }),
      t.journey_goals.updateMany({ parentId: id, ...own }, { $set: { parentId: null } }),
      t.journey_habits.updateMany({ goalId: id, ...own }, { $set: { goalId: null } }),
      this.files.attach(me.o, `goal:${id}`, []),
    ]);
    await this.store.ping(me.o);
  }

  // ── Plans, reviews, journal, balance ──

  private async note(me: Me, kind: 'plan' | 'review' | 'journal' | 'balance', key: string) {
    return this.store.t(me.o).journey_notes.findOne({ userId: me.o.userId, kind, key });
  }
  private async putNote(
    me: Me,
    kind: 'plan' | 'review' | 'journal' | 'balance',
    key: string,
    data: object,
  ) {
    await this.store.t(me.o).journey_notes.updateOne(
      { userId: me.o.userId, kind, key },
      {
        $set: { data: data as Record<string, unknown>, updatedAt: me.now },
        $setOnInsert: { createdAt: me.now },
      },
      { upsert: true },
    );
  }

  async plan(ctx: TenantContext, date: string): Promise<DayPlan> {
    const me = await this.store.me(ctx);
    return parse(PlanSchema, (await this.note(me, 'plan', parse(Ymd, date)))?.data ?? {});
  }
  async setPlan(ctx: TenantContext, date: string, body: unknown): Promise<DayPlan> {
    const plan = parse(PlanSchema, body);
    const me = await this.store.me(ctx);
    await this.putNote(me, 'plan', parse(Ymd, date), plan);
    await this.store.ping(me.o);
    return plan;
  }
  async review(ctx: TenantContext, key: string): Promise<JourneyReview> {
    const me = await this.store.me(ctx);
    return parse(
      JourneyReviewSchema,
      (await this.note(me, 'review', parse(ReviewKeySchema, key)))?.data ?? {},
    );
  }
  async setReview(ctx: TenantContext, key: string, body: unknown): Promise<JourneyReview> {
    const review = parse(JourneyReviewSchema, body);
    const me = await this.store.me(ctx);
    await this.putNote(me, 'review', parse(ReviewKeySchema, key), review);
    await this.store.ping(me.o);
    return review;
  }

  private entry = (d: { key: string; data: object; updatedAt: Date }): JournalEntry => ({
    ...(parse(JournalSchema, d.data) as JournalFields),
    date: d.key,
    updatedAt: d.updatedAt.toISOString(),
  });
  /** Newest first; `q` looks in everything written, `month` gives one month for the calendar. */
  async journal(
    ctx: TenantContext,
    q: Record<string, unknown>,
  ): Promise<{ items: JournalEntry[]; more: boolean }> {
    const me = await this.store.me(ctx);
    const words =
      typeof q.q === 'string'
        ? q.q
            .trim()
            .slice(0, 80)
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        : '';
    const month = typeof q.month === 'string' && /^\d{4}-\d{2}$/.test(q.month) ? q.month : null;
    const before = typeof q.before === 'string' ? parse(Ymd, q.before) : null;
    const limit = month ? 31 : 20;
    const fields = [
      'achieved',
      'wentWell',
      'improve',
      'learned',
      'challenged',
      'tomorrow',
      'reflection',
      'highlight',
      'notes',
      'gratitude',
    ];
    const rows = await this.store
      .t(me.o)
      .journey_notes.find(
        {
          userId: me.o.userId,
          kind: 'journal',
          ...(month
            ? { key: { $gte: `${month}-01`, $lte: `${month}-31` } }
            : before
              ? { key: { $lt: before } }
              : {}),
          ...(words
            ? { $or: fields.map((f) => ({ [`data.${f}`]: { $regex: words, $options: 'i' } })) }
            : {}),
        } as never,
        { maxTimeMS: 5000 },
      )
      .sort({ key: -1 })
      .limit(limit + 1)
      .toArray();
    return { items: rows.slice(0, limit).map(this.entry), more: rows.length > limit };
  }
  async setJournal(ctx: TenantContext, date: string, body: unknown): Promise<JournalEntry | null> {
    const entry = parse(JournalSchema, body);
    const day = parse(Ymd, date);
    const me = await this.store.me(ctx);
    if (day > me.today) throw invalid('That day has not come yet');
    await this.files.attach(me.o, `journal:${day}`, entry.photoIds);
    const key = `journal:${day}`;
    if (journalIsEmpty(entry)) {
      await this.store
        .t(me.o)
        .journey_notes.deleteMany({ userId: me.o.userId, kind: 'journal', key: day });
      await this.store.uncount(me, key);
      await this.store.ping(me.o);
      return null;
    }
    await this.putNote(me, 'journal', day, entry);
    await this.store.count(me, {
      key,
      title: 'Journal entry',
      icon: '📔',
      xp: day >= addDays(me.today, -1) ? JOURNEY_XP.journal : 0,
      counts: { journal: 1 },
      day,
    });
    await this.store.badges(me);
    await this.store.ping(me.o);
    return { ...entry, date: day, updatedAt: me.now.toISOString() };
  }

  async balance(ctx: TenantContext): Promise<BalanceCheck[]> {
    const me = await this.store.me(ctx);
    const rows = await this.store
      .t(me.o)
      .journey_notes.find({ userId: me.o.userId, kind: 'balance' })
      .sort({ key: -1 })
      .limit(60)
      .toArray();
    return rows.map((r) => ({ ...(r.data as unknown as BalanceFields), date: r.key }));
  }
  async setBalance(ctx: TenantContext, date: string, body: unknown): Promise<BalanceCheck[]> {
    const check = parse(BalanceSchema, body);
    const day = parse(Ymd, date);
    const me = await this.store.me(ctx);
    if (!canLogDay(day, me.today)) throw invalid('Choose today or one of the last 7 days');
    await this.putNote(me, 'balance', day, check);
    await this.store.count(me, {
      key: `balance:${day}`,
      title: 'Life balance check',
      icon: '☯️',
      xp: 0,
      counts: { balance: 1 },
      day,
    });
    await this.store.badges(me);
    await this.store.ping(me.o);
    return this.balance(ctx);
  }

  async setFuture(ctx: TenantContext, horizon: string, body: unknown): Promise<void> {
    if (!FUTURE_HORIZONS.some((h) => h.id === horizon)) throw notFound('Stop');
    const stop = parse(FutureSchema, body);
    const me = await this.store.me(ctx);
    if (stop.goalIds.length) {
      const n = await this.store
        .t(me.o)
        .journey_goals.countDocuments({ _id: { $in: stop.goalIds }, userId: me.o.userId });
      if (n !== new Set(stop.goalIds).size) throw invalid('One of the goals is no longer there');
    }
    const had = me.profile.future[horizon as 'm3'];
    await this.store.t(me.o).journey_profiles.updateOne(
      { userId: me.o.userId },
      stop.text || stop.goalIds.length
        ? ({
            $set: { [`future.${horizon}`]: { ...stop, setOn: had?.setOn ?? me.today } },
          } as never)
        : ({ $unset: { [`future.${horizon}`]: '' } } as never),
    );
    await this.store.ping(me.o);
  }

  // ── Focus ──

  private seconds(f: JourneyFocusDoc, now: Date): number {
    const run = f.runningSince ? (now.getTime() - f.runningSince.getTime()) / 1000 : 0;
    return Math.min(f.minutes * 60, Math.floor(f.seconds + Math.max(0, run)));
  }
  private focusOut(f: JourneyFocusDoc, now: Date): FocusSession {
    const seconds = this.seconds(f, now);
    return {
      sessionId: f._id,
      label: f.label,
      goalId: f.goalId,
      habitId: f.habitId,
      minutes: f.minutes,
      seconds,
      status: f.status,
      startedAt: f.startedAt.toISOString(),
      endsAt:
        f.status === 'running'
          ? new Date(now.getTime() + (f.minutes * 60 - seconds) * 1000).toISOString()
          : null,
      date: f.day,
    };
  }
  /** The one still going. One whose time ran out while no app was open is finished here. */
  private async currentFocus(me: Me): Promise<FocusSession | null> {
    const f = await this.store
      .t(me.o)
      .journey_focus.findOne(
        { userId: me.o.userId, status: { $in: ['running', 'paused'] } },
        { sort: { startedAt: -1 } },
      );
    if (!f) return null;
    if (this.seconds(f, me.now) >= f.minutes * 60) {
      await this.endFocus(me, f, 'done');
      return null;
    }
    return this.focusOut(f, me.now);
  }
  async startFocus(ctx: TenantContext, body: unknown): Promise<FocusSession> {
    const r = parse(StartFocusSchema, body);
    const me = await this.store.me(ctx);
    const t = this.store.t(me.o);
    const again = await t.journey_focus.findOne({ _id: r.sessionId, userId: me.o.userId });
    if (again) return this.focusOut(again, me.now);
    if (await this.currentFocus(me))
      throw new AppError('CONFLICT', 'A focus session is already running. Finish it first.');
    await this.assertGoal(me, r.goalId);
    if (r.habitId) await this.habit(me, r.habitId);
    const f = await t.journey_focus.insertOne({
      _id: r.sessionId,
      userId: me.o.userId,
      label: r.label,
      goalId: r.goalId,
      habitId: r.habitId,
      minutes: r.minutes,
      seconds: 0,
      status: 'running',
      runningSince: me.now,
      startedAt: me.now,
      endedAt: null,
      day: me.today,
    });
    await this.store.ping(me.o);
    return this.focusOut(f, me.now);
  }
  async changeFocus(ctx: TenantContext, id: string, action: string): Promise<FocusSession> {
    const me = await this.store.me(ctx);
    const t = this.store.t(me.o);
    const f = await t.journey_focus.findOne({ _id: id, userId: me.o.userId });
    if (!f) throw notFound('Focus session');
    if (f.status === 'done' || f.status === 'stopped') return this.focusOut(f, me.now);
    const seconds = this.seconds(f, me.now);
    if (seconds >= f.minutes * 60) return this.endFocus(me, f, 'done');
    if (action === 'finish') return this.endFocus(me, f, 'stopped');
    if (action !== 'pause' && action !== 'resume') throw notFound('Action');
    const set =
      action === 'pause'
        ? { status: 'paused' as const, seconds, runningSince: null }
        : { status: 'running' as const, runningSince: f.runningSince ?? me.now };
    const next = await t.journey_focus.findOneAndUpdate(
      { _id: id, status: f.status },
      { $set: set },
      { returnDocument: 'after' },
    );
    await this.store.ping(me.o);
    return this.focusOut(next ?? f, me.now);
  }
  /** Closed once: the minutes are the server's own measure, and go to the linked habit. */
  private async endFocus(
    me: Me,
    f: JourneyFocusDoc,
    status: 'done' | 'stopped',
  ): Promise<FocusSession> {
    const seconds = this.seconds(f, me.now);
    const next = await this.store
      .t(me.o)
      .journey_focus.findOneAndUpdate(
        { _id: f._id, status: f.status },
        { $set: { status, seconds, runningSince: null, endedAt: me.now } },
        { returnDocument: 'after' },
      );
    if (!next)
      return this.focusOut(
        (await this.store.t(me.o).journey_focus.findOne({ _id: f._id })) ?? f,
        me.now,
      );
    const minutes = Math.floor(seconds / 60);
    if (minutes >= 1) {
      await this.store.count(me, {
        key: `focus:${f._id}`,
        title: f.label || `${minutes} minutes of focus`,
        icon: '⏱️',
        xp: Math.floor(minutes / 25) * JOURNEY_XP.focus,
        counts: { focus: 1, focus_minutes: minutes },
        day: f.day,
      });
      if (f.habitId) {
        const h = await this.store
          .t(me.o)
          .journey_habits.findOne({ _id: f.habitId, userId: me.o.userId });
        if (h && h.status === 'active' && h.kind === 'duration' && canLogDay(f.day, me.today))
          await this.write(me, h, f.day, (had) => ({ value: (had?.value ?? 0) + minutes }));
      }
      await this.store.badges(me);
    }
    await this.store.ping(me.o);
    return this.focusOut(next, me.now);
  }
  async focusHistory(ctx: TenantContext, q: Record<string, unknown>) {
    const me = await this.store.me(ctx);
    const before = typeof q.before === 'string' ? new Date(q.before) : null;
    const own = { userId: me.o.userId, status: { $in: ['done', 'stopped'] } };
    const [rows, week] = await Promise.all([
      this.store
        .t(me.o)
        .journey_focus.find({
          ...own,
          ...(before && !Number.isNaN(before.getTime()) ? { startedAt: { $lt: before } } : {}),
        } as never)
        .sort({ startedAt: -1 })
        .limit(30)
        .toArray(),
      this.store
        .t(me.o)
        .journey_focus.find({
          ...own,
          startedAt: { $gt: new Date(me.now.getTime() - 15 * 86_400_000) },
        } as never)
        .toArray(),
    ]);
    const days = Array.from({ length: 14 }, (_, i) => addDays(me.today, i - 13)).map((date) => ({
      date,
      seconds: week.filter((f) => f.day === date).reduce((n, f) => n + f.seconds, 0),
    }));
    return { items: rows.map((f) => this.focusOut(f, me.now)), days };
  }

  // ── Vision boards ──

  private boardOut = (d: JourneyBoardDoc): VisionBoard => ({
    boardId: d._id,
    title: d.title,
    layout: d.layout,
    items: d.items,
    visibility: d.visibility,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  });
  async boards(ctx: TenantContext): Promise<VisionBoard[]> {
    const me = await this.store.me(ctx);
    return (
      await this.store
        .t(me.o)
        .journey_boards.find({ userId: me.o.userId })
        .sort({ createdAt: 1 })
        .toArray()
    ).map(this.boardOut);
  }
  async setBoard(ctx: TenantContext, id: string, body: unknown): Promise<VisionBoard> {
    const r = parse(VisionBoardSchema, body);
    if (!/^[\w-]{8,64}$/.test(id)) throw notFound('Board');
    const me = await this.store.me(ctx);
    const t = this.store.t(me.o);
    const had = await t.journey_boards.findOne({ _id: id, userId: me.o.userId });
    if (!had) {
      const { boards: max } = await this.policy.limits(ctx);
      if ((await t.journey_boards.countDocuments({ userId: me.o.userId })) >= max)
        throw invalid(`You can keep up to ${max} vision boards.`);
    }
    await this.files.attach(
      me.o,
      `board:${id}`,
      r.items.map((i) => (i.kind === 'image' ? i.imageId : null)),
    );
    let doc: JourneyBoardDoc;
    if (had) {
      await t.journey_boards.updateOne({ _id: id }, { $set: { ...r, updatedAt: me.now } });
      doc = { ...had, ...r, updatedAt: me.now };
    } else
      doc = await t.journey_boards
        .insertOne({ ...r, _id: id, userId: me.o.userId, createdAt: me.now, updatedAt: me.now })
        .catch((e) => {
          if (isDuplicate(e)) throw new AppError('CONFLICT', 'That board could not be saved.');
          throw e;
        });
    await this.store.ping(me.o);
    return this.boardOut(doc);
  }
  async removeBoard(ctx: TenantContext, id: string): Promise<void> {
    const me = await this.store.me(ctx);
    const gone = await this.store
      .t(me.o)
      .journey_boards.deleteMany({ _id: id, userId: me.o.userId });
    if (!gone.deletedCount) return;
    await this.files.attach(me.o, `board:${id}`, []);
    await this.store.ping(me.o);
  }

  // ── Challenges that need a habit ──

  async createChallenge(ctx: TenantContext, body: unknown) {
    const me = await this.store.me(ctx);
    const c = this.social.readChallenge(body, me);
    const { challenges: max, people } = await this.policy.limits(ctx);
    await this.social.assertRoom(me, max, c.invite.length, people);
    if (c.invite.length) await this.entitlements.check(ctx, 'journey.sharing');
    if (await this.social.exists(c.challengeId, me))
      return this.social.challenge(ctx, c.challengeId);
    await this.social.assertInvitable(ctx, me, c.invite);
    const habitId = await this.challengeHabit(ctx, me, c.habitId, c);
    await this.social.createChallenge(me, c, habitId);
    await this.joined(me, habitId, c.challengeId);
    return this.social.challenge(ctx, c.challengeId);
  }
  async answerChallenge(ctx: TenantContext, id: string, body: unknown) {
    const me = await this.store.me(ctx);
    const { answer, habitId, anonymous } = this.social.readAnswer(body);
    const c = await this.social.mineOne(me, id);
    if (answer !== 'join') {
      await this.social.leave(me, c, answer);
      return this.social.challenge(ctx, id).catch(() => null);
    }
    const mine = c.people.find((p) => p.key === me.key)!;
    if (mine.status !== 'joined') {
      if (c.endDate < me.today) throw invalid('This challenge is over');
      const { challenges: max } = await this.policy.limits(ctx);
      await this.social.assertRoom(me, max, 0, 1);
      const hid = await this.challengeHabit(ctx, me, habitId ?? mine.habitId, {
        ...c,
        challengeId: c._id,
      });
      await this.social.join(me, c, hid, anonymous);
      await this.joined(me, hid, id);
    } else await this.social.setAnonymous(me, id, anonymous);
    return this.social.challenge(ctx, id);
  }
  private async challengeHabit(
    ctx: TenantContext,
    me: Me,
    habitId: string | null,
    c: {
      challengeId: string;
      icon: string;
      color: string;
      startDate: string;
      days: number;
      habit: { name: string; kind: string; unit: string; target: number };
    },
  ): Promise<string> {
    if (habitId) {
      const h = await this.store
        .t(me.o)
        .journey_habits.findOne({ _id: habitId, userId: me.o.userId });
      if (h && h.status === 'active') return h._id;
    }
    const made = await this.createHabit(ctx, {
      ...c.habit,
      habitId: this.store.newId(),
      icon: c.icon,
      color: c.color,
      startDate: c.startDate < me.today ? me.today : c.startDate,
      endDate: addDays(c.startDate, c.days - 1),
    } as CreateHabit);
    return made.habitId;
  }
  private async joined(me: Me, habitId: string, challengeId: string) {
    const h = await this.store
      .t(me.o)
      .journey_habits.findOneAndUpdate(
        { _id: habitId, userId: me.o.userId },
        { $addToSet: { challengeIds: challengeId } },
        { returnDocument: 'after' },
      );
    if (h) await this.social.progress(me, h);
    await this.store.badges(me);
    await this.store.ping(me.o);
  }

  // ── Settings, files, the person's own data ──

  async setPrefs(ctx: TenantContext, body: unknown): Promise<JourneyPrefs> {
    const { frame, ...rest } = parse(
      UpdateJourneyPrefsSchema.extend({ frame: z.string().max(20).nullable().optional() }).strict(),
      body,
    );
    const me = await this.store.me(ctx);
    if (frame) {
      const f = JOURNEY_FRAMES.find((x) => x.id === frame);
      if (!f) throw invalid('That frame doesn’t exist');
      if (journeyLevel(me.profile.xp) < f.level)
        throw invalid(`${f.name} opens at level ${f.level}`);
    }
    if (rest.look?.theme && !JOURNEY_THEMES.some((t) => t.id === rest.look!.theme))
      throw invalid('That theme doesn’t exist');
    const premium =
      JOURNEY_THEMES.find((t) => t.id === rest.look?.theme)?.premium ||
      !!(rest.look?.primary ?? rest.look?.secondary ?? rest.look?.accent);
    if (premium) await this.entitlements.check(ctx, 'journey.themes');
    if (
      rest.categories &&
      new Set(rest.categories.map((c) => c.id)).size !== rest.categories.length
    )
      throw invalid('Two categories have the same id');
    const prefs = mergeJourneyPrefs(me.prefs, rest);
    await this.store
      .t(me.o)
      .journey_profiles.updateOne(
        { userId: me.o.userId },
        { $set: { prefs, updatedAt: me.now, ...(frame === undefined ? {} : { frame }) } },
      );
    const timing = (p: JourneyPrefs) =>
      JSON.stringify([p.timeZone, p.restDays, p.weekStart, p.notify, p.morningHour, p.eveningHour]);
    if (timing(prefs) !== timing(me.prefs)) {
      // Rest days, zone and hours decide what is due and when.
      const next = await this.store.of(me.o);
      for (const h of await this.store.habits(me.o)) await this.store.restreakHabit(next, h);
      for (const g of await this.store.goals(me.o))
        await this.store
          .t(me.o)
          .journey_goals.updateOne(
            { _id: g._id },
            { $set: { nextRemindAt: this.store.goalRemindAt(next, g)?.at ?? null } },
          );
      await this.store.restreak(next);
    }
    await this.store.ping(me.o);
    return readJourneyPrefs(prefs);
  }

  async seen(ctx: TenantContext, body: unknown): Promise<void> {
    const { ids } = parse(z.object({ ids: z.array(z.string().max(120)).max(20) }).strict(), body);
    const me = await this.store.me(ctx);
    await this.store
      .t(me.o)
      .journey_profiles.updateOne({ userId: me.o.userId }, {
        $pull: { moments: { id: { $in: ids } } },
      } as never);
    await this.store.ping(me.o);
  }

  async upload(ctx: TenantContext, body: Buffer, name: string, type: string) {
    const me = await this.store.me(ctx);
    const { storageMb } = await this.policy.limits(ctx);
    return this.files.upload(ctx, me.o, body, name, type, storageMb);
  }
  /** Yours, or on something shared with you. */
  async file(ctx: TenantContext, id: string) {
    const f = await this.files.find(id);
    const me = await this.store.me(ctx);
    const mine = f.tenantId === me.o.tenantId && f.userId === me.o.userId;
    if (!mine && !(isPicture(f.mimeType) && (await this.social.maySeeFile(ctx, me, f))))
      throw notFound('File');
    return { file: f, stream: this.files.stream(f) };
  }

  /** Everything, as one JSON document the person can keep. */
  async takeOut(ctx: TenantContext): Promise<Record<string, unknown>> {
    const me = await this.store.me(ctx);
    const t = this.store.t(me.o);
    const own = { userId: me.o.userId };
    const strip = <T extends object>(rows: T[]) =>
      rows.map((r) => {
        const { tenantId, userId, nextRemindAt, storageKey, ...x } = r as Record<string, unknown>;
        void tenantId;
        void userId;
        void nextRemindAt;
        void storageKey;
        return x;
      });
    const [habits, habitDays, goals, goalHistory, counted, notes, focus, boards, files] =
      await Promise.all([
        t.journey_habits.find(own).toArray(),
        t.journey_habit_days.find(own).toArray(),
        t.journey_goals.find(own).toArray(),
        t.journey_goal_log.find(own).toArray(),
        t.journey_events.find(own).toArray(),
        t.journey_notes.find(own).toArray(),
        t.journey_focus.find(own).toArray(),
        t.journey_boards.find(own).toArray(),
        t.journey_files.find(own).toArray(),
      ]);
    const { xp, counts, badges, future, garden, frame } = me.profile;
    return {
      app: 'SampConnect My Journey',
      exportedAt: me.now.toISOString(),
      settings: me.prefs,
      profile: { xp, counts, badges, future, garden, frame, streak: me.profile.streak },
      habits: strip(habits),
      habitDays: strip(habitDays),
      goals: strip(goals),
      goalHistory: strip(goalHistory),
      counted: strip(counted),
      notes: strip(notes),
      focus: strip(focus),
      boards: strip(boards),
      files: strip(files),
    };
  }

  /** Deletes the whole journey for good. The person types the words, so it is never a slip. */
  async erase(ctx: TenantContext, body: unknown): Promise<void> {
    parse(z.object({ confirm: z.literal('DELETE') }).strict(), body);
    const me = await this.store.me(ctx);
    await this.social.forget(me.key);
    await this.files.forget(me.o.tenantId, me.o.userId);
    const t = this.store.t(me.o);
    const own = { userId: me.o.userId };
    await Promise.all([
      t.journey_habits.deleteMany(own),
      t.journey_habit_days.deleteMany(own),
      t.journey_goals.deleteMany(own),
      t.journey_goal_log.deleteMany(own),
      t.journey_events.deleteMany(own),
      t.journey_notes.deleteMany(own),
      t.journey_focus.deleteMany(own),
      t.journey_boards.deleteMany(own),
    ]);
    await t.journey_profiles.deleteMany(own);
    await this.store.ping(me.o);
  }
}
