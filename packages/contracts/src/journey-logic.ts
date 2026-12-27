import { addDays, addMonths, dayDiff, dayRange } from './insights.js';
import { calendyInstant } from './calendy.js';
import {
  BALANCE_AREAS,
  FUTURE_HORIZONS,
  JOURNEY_BACKFILL_DAYS,
  SCORE_PARTS,
  type BalanceCheck,
  type FutureHorizon,
  type GardenPast,
  type GoalFields,
  type GoalTick,
  type HabitDay,
  type HabitFields,
  type HabitSchedule,
  type HabitStreak,
  type JourneyCalendarItem,
  type JourneyChallenge,
  type JourneyDayStat,
  type JourneyGoal,
  type JourneyHabit,
  type JourneyPrefs,
  type JourneyScore,
  type JourneyState,
  type LogHabit,
} from './journey.js';

/**
 * My Journey's rules (docs/my-journey.md → What counts). Pure functions over saved records: the
 * server runs them for everything that is kept or shown, and the apps run the same ones to draw a
 * change while it is on its way.
 */

type PlanOf = Pick<
  JourneyHabit,
  'schedule' | 'restDays' | 'startDate' | 'endDate' | 'past' | 'pauses' | 'moves'
>;
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const lastOfMonth = (d: string) => addDays(addMonths(`${d.slice(0, 7)}-01`, 1), -1);

/** The first day of the week a date is in. */
export const weekStartOf = (d: string, start: number) =>
  addDays(d, -((weekday(d) - start + 7) % 7));

/** The plan that applied on a day: a change never rewrites what was expected before it. */
function planOn(
  h: PlanOf,
  d: string,
): { schedule: HabitSchedule; restDays: number[]; startDate: string } {
  return h.past.find((p) => d <= p.until) ?? h;
}
/** "Times a week" or "times a month": any day will do, only the total matters. */
export const isFlexible = (h: PlanOf, d: string) => {
  const t = planOn(h, d).schedule.type;
  return t === 'weekly' || t === 'monthly';
};
export const isPaused = (h: Pick<PlanOf, 'pauses'>, d: string) =>
  h.pauses.some((p) => d >= p.from && (p.to === null || d < p.to));

/** Whether the habit is planned on a day, before rest days are looked at. */
export function isPlanned(h: PlanOf, d: string): boolean {
  const first = h.past[0]?.startDate ?? h.startDate;
  if (d < first || (h.endDate && d > h.endDate) || isPaused(h, d)) return false;
  if (h.moves.some((m) => m.to === d)) return true;
  if (h.moves.some((m) => m.from === d)) return false;
  const { schedule: s, startDate } = planOn(h, d);
  if (d < startDate) return false;
  const w = weekday(d);
  switch (s.type) {
    case 'daily':
    case 'weekly':
    case 'monthly':
      return true;
    case 'weekdays':
      return w > 0 && w < 6;
    case 'weekends':
      return w === 0 || w === 6;
    case 'days':
      return s.days.includes(w);
    case 'dates':
      return s.dates.includes(d);
    case 'alternate':
      return dayDiff(startDate, d) % 2 === 0;
    case 'interval':
      return dayDiff(startDate, d) % (s.every * (s.unit === 'week' ? 7 : 1)) === 0;
    case 'monthdays': {
      const day = Number(d.slice(8));
      const end = Number(lastOfMonth(d).slice(8));
      return s.monthDays.includes(day) || (day === end && s.monthDays.some((x) => x > end));
    }
  }
}
export const isRestDay = (h: PlanOf, d: string, restDays: readonly number[]) =>
  planOn(h, d).restDays.includes(weekday(d)) || restDays.includes(weekday(d));

/** What a day needs. Step-by-step habits move towards their end value. */
export function habitTarget(
  h: Pick<HabitFields, 'kind' | 'target' | 'progressive' | 'startDate' | 'checklist'>,
  d: string,
): number {
  if (h.kind === 'checklist') return h.checklist.length || 1;
  if (h.kind === 'yesno') return 1;
  if (h.kind !== 'progressive' || !h.progressive) return h.target;
  const steps = Math.max(0, Math.floor(dayDiff(h.startDate, d) / h.progressive.everyDays));
  const up = h.progressive.to >= h.target;
  const v = h.target + (up ? 1 : -1) * steps * h.progressive.step;
  const at = up ? Math.min(v, h.progressive.to) : Math.max(v, h.progressive.to);
  return Math.round(at * 100) / 100;
}

type Logged = Pick<HabitDay, 'value' | 'checks' | 'answeredNo'>;
/** 0 to 1. A shrinking step-by-step habit (fewer cigarettes) is done at or under its target. */
export function habitShare(
  h: Pick<HabitFields, 'kind' | 'target' | 'progressive' | 'checklist'>,
  day: Logged | undefined,
  target: number,
): number {
  if (!day) return 0;
  if (h.kind === 'yesno') return !day.answeredNo && day.value > 0 ? 1 : 0;
  if (h.kind === 'checklist')
    return h.checklist.length
      ? h.checklist.filter((c) => day.checks.includes(c.id)).length / h.checklist.length
      : 0;
  if (h.kind === 'progressive' && h.progressive && h.progressive.to < h.target)
    return day.value <= 0 ? 0 : day.value <= target ? 1 : Math.max(0, target / day.value);
  return Math.min(1, target > 0 ? day.value / target : 0);
}

/** What a day looks like after a change; the same for the server's record and the app's drawing. */
export function logHabitDay(
  h: Pick<JourneyHabit, 'habitId' | 'kind' | 'target' | 'progressive' | 'startDate' | 'checklist'>,
  had: HabitDay | undefined,
  date: string,
  change: LogHabit,
  at: string,
): HabitDay {
  const target = habitTarget(h, date);
  const day: HabitDay = {
    habitId: h.habitId,
    date,
    value: change.value ?? had?.value ?? 0,
    checks: change.checks
      ? h.checklist.filter((c) => change.checks!.includes(c.id)).map((c) => c.id)
      : (had?.checks ?? []),
    answeredNo: change.answeredNo ?? (change.value ? false : (had?.answeredNo ?? false)),
    note: change.note ?? had?.note ?? '',
    done: false,
    target,
    mark: had?.mark ?? null,
    at,
  };
  if (h.kind === 'checklist') day.value = day.checks.length;
  if (day.answeredNo) day.value = 0;
  day.done = habitShare(h, day, target) >= 1;
  return day;
}
export const canLogDay = (date: string, today: string) =>
  date <= today && dayDiff(date, today) <= JOURNEY_BACKFILL_DAYS;

export type DayState =
  'done' | 'part' | 'missed' | 'rest' | 'protected' | 'open' | 'upcoming' | 'free';
/** `open`: today, still to do. `free`: nothing planned, or any day of the week will do. */
export function habitDayState(
  h: PlanOf & Pick<HabitFields, 'kind' | 'target' | 'progressive' | 'checklist'>,
  d: string,
  day: HabitDay | undefined,
  today: string,
  restDays: readonly number[],
): DayState {
  if (day?.done) return 'done';
  if (!isPlanned(h, d)) return 'free';
  if (day?.mark) return day.mark;
  if (isRestDay(h, d, restDays)) return 'rest';
  if (d > today) return 'upcoming';
  const some = !!day && (day.value > 0 || day.checks.length > 0);
  if (d === today) return some ? 'part' : 'open';
  if (isFlexible(h, d)) return some ? 'part' : 'free';
  return some ? 'part' : 'missed';
}
/** The states that ask something of a day. */
const asks = (s: DayState) => s === 'done' || s === 'part' || s === 'missed' || s === 'open';

/**
 * A habit's streak. Rest, protected, paused and unplanned days are stepped over; today only counts
 * once it is done. "Times a week/month" habits count whole weeks or months that reached the total.
 */
export function habitStreak(
  h: PlanOf & Pick<HabitFields, 'kind' | 'target' | 'progressive' | 'checklist'>,
  days: ReadonlyMap<string, HabitDay>,
  today: string,
  restDays: readonly number[],
  weekStart: number,
): HabitStreak {
  const done = [...days.values()].filter((x) => x.done).map((x) => x.date);
  const total = done.length;
  const type = h.schedule.type;
  if (type === 'weekly' || type === 'monthly') {
    const unit = type === 'weekly' ? 'week' : 'month';
    const keyOf = (d: string) =>
      type === 'weekly' ? weekStartOf(d, weekStart) : `${d.slice(0, 7)}-01`;
    const next = (k: string) => (type === 'weekly' ? addDays(k, 7) : addMonths(k, 1));
    const per = new Map<string, number>();
    for (const d of done) per.set(keyOf(d), (per.get(keyOf(d)) ?? 0) + 1);
    const now = keyOf(today);
    let run = 0;
    let longest = 0;
    let first = keyOf(h.past[0]?.startDate ?? h.startDate);
    for (const d of per.keys()) if (d < first) first = d;
    for (let k = first; k <= now; k = next(k)) {
      if ((per.get(k) ?? 0) >= h.schedule.times) longest = Math.max(longest, ++run);
      else if (k !== now && !isPaused(h, k)) run = 0;
    }
    return { current: run, longest, total, unit };
  }
  let run = 0;
  let longest = 0;
  let from = h.past[0]?.startDate ?? h.startDate;
  for (const d of done) if (d < from) from = d;
  if (from <= today)
    for (let d = from; d <= today; d = addDays(d, 1)) {
      const s = habitDayState(h, d, days.get(d), today, restDays);
      if (s === 'done') longest = Math.max(longest, ++run);
      else if (s === 'missed' || (s === 'part' && d !== today)) run = 0;
    }
  return { current: run, longest, total, unit: 'day' };
}

/**
 * The My Journey streak: days in a row with at least one habit finished. A day on which nothing
 * was asked (rest, protected, paused, nothing planned) is stepped over.
 */
export function journeyStreak(
  stats: readonly { date: string; planned: number; done: number }[],
  today: string,
): { current: number; longest: number; doneToday: boolean } {
  let run = 0;
  let longest = 0;
  let doneToday = false;
  for (const s of stats) {
    if (s.date > today) break;
    if (s.done > 0) {
      longest = Math.max(longest, ++run);
      if (s.date === today) doneToday = true;
    } else if (s.planned > 0 && s.date !== today) run = 0;
  }
  return { current: run, longest, doneToday };
}

/** Days of each habit by date, for the functions below. */
export function daysByHabit(days: readonly HabitDay[]): Map<string, Map<string, HabitDay>> {
  const out = new Map<string, Map<string, HabitDay>>();
  for (const d of days) {
    let m = out.get(d.habitId);
    if (!m) out.set(d.habitId, (m = new Map()));
    m.set(d.date, d);
  }
  return out;
}
/** An archived habit asks nothing after the day it was put away. */
const until = (h: JourneyHabit) => (h.status === 'archived' ? h.updatedAt.slice(0, 10) : null);

/**
 * What one habit asked and got on a day. A flexible habit asks its share only when its week or
 * month is judged, so a free Tuesday is never a miss: it counts on the days it was done.
 */
function habitOn(
  h: JourneyHabit,
  d: string,
  day: HabitDay | undefined,
  today: string,
  rest: readonly number[],
) {
  const end = until(h);
  if (end && d > end && !day?.done) return null;
  const s = habitDayState(h, d, day, today, rest);
  if (!asks(s)) return null;
  if (isFlexible(h, d) && s !== 'done') return null;
  return s;
}
/** Planned and finished habit days, one row a day. */
export function journeyDays(
  habits: readonly JourneyHabit[],
  by: ReadonlyMap<string, ReadonlyMap<string, HabitDay>>,
  from: string,
  to: string,
  today: string,
  restDays: readonly number[],
): JourneyDayStat[] {
  return dayRange(from, to < today ? to : today).map((date) => {
    let planned = 0;
    let done = 0;
    for (const h of habits) {
      const s = habitOn(h, date, by.get(h.habitId)?.get(date), today, restDays);
      if (!s) continue;
      planned++;
      if (s === 'done') done++;
    }
    return { date, planned, done };
  });
}
export const sumDays = (rows: readonly JourneyDayStat[]) =>
  rows.reduce((a, r) => ({ planned: a.planned + r.planned, done: a.done + r.done }), {
    planned: 0,
    done: 0,
  });
export const rate = (done: number, planned: number) =>
  planned > 0 ? Math.round((done / planned) * 100) : null;

/** One habit's planned and finished days in a period. */
export function habitPeriod(
  h: JourneyHabit,
  days: ReadonlyMap<string, HabitDay> | undefined,
  from: string,
  to: string,
  today: string,
  restDays: readonly number[],
) {
  let planned = 0;
  let done = 0;
  let run = 0;
  let longest = 0;
  for (const d of dayRange(from, to < today ? to : today)) {
    const s = habitOn(h, d, days?.get(d), today, restDays);
    if (!s) continue;
    planned++;
    if (s === 'done') {
      done++;
      longest = Math.max(longest, ++run);
    } else if (d !== today) run = 0;
  }
  return { planned, done, longest };
}

/** Today's list: what is planned, the unfinished first, by priority and the person's own order. */
export function habitsOn(
  habits: readonly JourneyHabit[],
  date: string,
  day: (habitId: string) => HabitDay | undefined,
  today: string,
  restDays: readonly number[],
  weekStart: number,
  allDays?: ReadonlyMap<string, ReadonlyMap<string, HabitDay>>,
): JourneyHabit[] {
  return habits
    .filter((h) => {
      if (h.status !== 'active') return false;
      const x = day(h.habitId);
      const s = habitDayState(h, date, x, today, restDays);
      if (s === 'free')
        return !!x?.done || (date < today && isFlexible(h, date) && isPlanned(h, date));
      if (x?.done || !isFlexible(h, date) || !allDays) return true;
      // This week's (month's) total is reached: nothing more is asked.
      const from =
        h.schedule.type === 'weekly' ? weekStartOf(date, weekStart) : `${date.slice(0, 7)}-01`;
      let n = 0;
      for (const v of allDays.get(h.habitId)?.values() ?? [])
        if (v.done && v.date >= from && v.date < date) n++;
      return n < h.schedule.times;
    })
    .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
}

/** Sum of a habit over its week or month, for the weekly and monthly targets. */
export function habitSum(
  h: JourneyHabit,
  days: Iterable<HabitDay>,
  from: string,
  to: string,
): number {
  let n = 0;
  const counts =
    h.kind === 'check' || h.kind === 'yesno' || h.kind === 'checklist' || h.kind === 'rating';
  for (const d of days)
    if (d.date >= from && d.date <= to) n += counts ? (d.done ? 1 : 0) : d.value;
  return Math.round(n * 100) / 100;
}

/** The next moment a habit should remind, after `after`; null when there is none in a year. */
export function nextHabitReminder(
  h: JourneyHabit,
  doneDates: ReadonlySet<string>,
  after: Date,
  today: string,
  zone: string,
  restDays: readonly number[],
): Date | null {
  if (h.status !== 'active' || !h.reminders.length) return null;
  const times = [...h.reminders].sort();
  for (let i = 0; i <= 366; i++) {
    const d = addDays(today, i);
    if (h.endDate && d > h.endDate) return null;
    if (!isPlanned(h, d) || isRestDay(h, d, restDays) || doneDates.has(d)) continue;
    for (const t of times) {
      const at = calendyInstant(d, t, zone);
      if (at > after) return at;
    }
  }
  return null;
}

// ─── goals ───────────────────────────────────────────────────────────────────

const pct = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
/**
 * A goal's progress from its own parts, by the rule the person chose. Finishing one step never
 * finishes the goal: it moves the plan by that step's share, and the person marks the goal reached.
 */
export function journeyGoalProgress(
  g: GoalFields & { status?: string },
  subs: readonly { progress: number }[],
  /** Finished days of the habits linked to it. */
  habitDaysDone: number | null,
): number {
  if (g.status === 'done') return 100;
  const milestones = () => {
    const all = g.milestones.reduce((n, m) => n + m.weight, 0);
    return all ? (g.milestones.reduce((n, m) => n + (m.done ? m.weight : 0), 0) / all) * 100 : null;
  };
  const steps = () =>
    g.steps.length
      ? (g.steps.reduce(
          (n, s) =>
            n +
            (s.status === 'done'
              ? 1
              : s.subtasks.length
                ? // Everything ticked still isn't the step itself.
                  (s.subtasks.filter((x) => x.done).length / s.subtasks.length) * 0.9
                : 0),
          0,
        ) /
          g.steps.length) *
        100
      : null;
  const number = () =>
    g.targetValue === null
      ? null
      : ((g.currentValue - g.startValue) / (g.targetValue - g.startValue)) * 100;
  const children = () =>
    subs.length ? subs.reduce((n, s) => n + s.progress, 0) / subs.length : null;
  const habits = () => (habitDaysDone === null ? null : (habitDaysDone / g.habitDays) * 100);
  switch (g.measure) {
    case 'milestones':
      return pct(milestones() ?? 0);
    case 'steps':
      return pct(steps() ?? 0);
    case 'number':
      return pct(number() ?? 0);
    case 'habits':
      return pct(habits() ?? 0);
    case 'subgoals':
      return pct(children() ?? 0);
    case 'manual':
      return pct(g.manual);
    case 'mixed': {
      const parts = [milestones(), steps(), number(), children(), habits()]
        .filter((x) => x !== null)
        .map((x) => Math.max(0, Math.min(100, x)));
      return pct(parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : g.manual);
    }
  }
}
/** One tick inside a goal: a milestone, a step or a subtask, or a new date for it. */
export function tickGoal<T extends GoalFields>(g: T, t: GoalTick, at: string): T {
  if (t.milestoneId)
    return {
      ...g,
      milestones: g.milestones.map((m) =>
        m.id !== t.milestoneId
          ? m
          : {
              ...m,
              ...(t.done === undefined
                ? {}
                : { done: t.done, doneAt: t.done ? (m.doneAt ?? at) : null }),
              ...(t.date === undefined ? {} : { date: t.date }),
            },
      ),
    };
  return {
    ...g,
    steps: g.steps.map((s) => {
      if (s.id !== t.stepId) return s;
      if (t.subtaskId)
        return {
          ...s,
          subtasks: s.subtasks.map((x) =>
            x.id === t.subtaskId ? { ...x, done: t.done ?? !x.done } : x,
          ),
        };
      const status = t.status ?? (t.done === undefined ? s.status : t.done ? 'done' : 'todo');
      return {
        ...s,
        status,
        doneAt: status === 'done' ? (s.doneAt ?? at) : null,
        ...(t.date === undefined ? {} : { due: t.date }),
        ...(t.taskId === undefined ? {} : { taskId: t.taskId }),
      };
    }),
  };
}
/** Steps that must be finished before this one. */
export const blockedBy = (g: Pick<GoalFields, 'steps'>, stepId: string) => {
  const s = g.steps.find((x) => x.id === stepId);
  return g.steps.filter((x) => s?.dependsOn.includes(x.id) && x.status !== 'done');
};
/** Every dated part of a goal that is still open. */
export function goalDates(g: JourneyGoal) {
  return [
    ...(g.targetDate && g.status === 'active'
      ? [{ kind: 'goal' as const, id: g.goalId, title: g.title, date: g.targetDate }]
      : []),
    ...(g.status === 'active'
      ? [
          ...g.milestones
            .filter((m) => m.date && !m.done)
            .map((m) => ({ kind: 'milestone' as const, id: m.id, title: m.title, date: m.date! })),
          ...g.steps
            .filter((s) => s.due && s.status !== 'done')
            .map((s) => ({ kind: 'step' as const, id: s.id, title: s.title, date: s.due! })),
        ]
      : []),
  ];
}
/** The next reminder of a goal: each date, the chosen days before, at the morning hour. */
export function nextGoalReminder(
  g: JourneyGoal,
  after: Date,
  zone: string,
  hour: number,
): { at: Date; about: ReturnType<typeof goalDates> } | null {
  if (g.status !== 'active' || !g.remindDays.length) return null;
  const hm = `${String(hour).padStart(2, '0')}:00`;
  let best: { at: Date; about: ReturnType<typeof goalDates> } | null = null;
  for (const d of goalDates(g))
    for (const n of g.remindDays) {
      const at = calendyInstant(addDays(d.date, -n), hm, zone);
      if (at <= after) continue;
      if (!best || at < best.at) best = { at, about: [d] };
      else if (at.getTime() === best.at.getTime()) best.about.push(d);
    }
  return best;
}

// ─── growth score ────────────────────────────────────────────────────────────

/**
 * The Personal Growth Score. Parts with nothing to measure are left out and the others share their
 * weight, so somebody without challenges isn't marked down. Rest days are never counted.
 */
export function growthScore(o: {
  today: string;
  /** The last 30 days or more. */
  days: readonly JourneyDayStat[];
  goals: readonly JourneyGoal[];
  challenges: readonly Pick<
    JourneyChallenge,
    'startDate' | 'endDate' | 'myDays' | 'needDays' | 'days'
  >[];
  weights: JourneyPrefs['score'];
}): JourneyScore {
  const { today } = o;
  // Today isn't over: it only counts when something is done.
  const past = o.days.filter((d) => d.date < today || d.done > 0);
  const month = past.filter((d) => d.date > addDays(today, -30));
  const week = month.filter((d) => d.date > addDays(today, -7));
  const m = sumDays(month);
  const w = sumDays(week);
  const paced = o.goals
    .filter((g) => g.status === 'active' && g.targetDate && g.startDate < today)
    .map((g) => {
      const span = Math.max(1, dayDiff(g.startDate, g.targetDate!));
      const gone = Math.min(1, dayDiff(g.startDate, today) / span);
      return Math.min(100, g.progress / Math.max(0.05, gone));
    });
  const reached = o.goals.filter(
    (g) => g.status === 'done' && g.completedAt && g.completedAt.slice(0, 10) > addDays(today, -90),
  ).length;
  const goalScores = [...paced, ...Array<number>(reached).fill(100)];
  const due = o.goals.flatMap((g) =>
    g.status === 'archived' || g.status === 'paused'
      ? []
      : g.milestones.filter((x) =>
          x.done
            ? !!x.doneAt && x.doneAt.slice(0, 10) > addDays(today, -90)
            : !!x.date && x.date < today && x.date > addDays(today, -90),
        ),
  );
  const running = o.challenges.filter(
    (c) => c.startDate <= today && c.endDate >= addDays(today, -30),
  );
  const values: Record<(typeof SCORE_PARTS)[number]['id'], number | null> = {
    habits: rate(m.done, m.planned),
    goals: goalScores.length
      ? Math.round(goalScores.reduce((a, b) => a + b, 0) / goalScores.length)
      : null,
    milestones: rate(due.filter((x) => x.done).length, due.length),
    weekly: rate(w.done, w.planned),
    monthly: month.some((d) => d.planned > 0)
      ? Math.min(
          100,
          Math.round(
            (month.filter((d) => d.done > 0).length /
              Math.max(1, Math.min(20, month.filter((d) => d.planned > 0).length))) *
              100,
          ),
        )
      : null,
    challenges: running.length
      ? Math.round(
          (running.reduce((n, c) => {
            const gone = Math.max(1, Math.min(c.days, dayDiff(c.startDate, today) + 1));
            return n + Math.min(1, c.myDays / Math.max(1, Math.min(c.needDays, gone)));
          }, 0) /
            running.length) *
            100,
        )
      : null,
  };
  const parts = SCORE_PARTS.map((p) => ({
    id: p.id,
    value: values[p.id],
    weight: o.weights[p.id],
  }));
  const on = parts.filter((p) => p.value !== null && p.weight > 0);
  const all = on.reduce((n, p) => n + p.weight, 0);
  return {
    total: all ? Math.round(on.reduce((n, p) => n + p.value! * p.weight, 0) / all) : null,
    parts,
  };
}

// ─── growth garden ───────────────────────────────────────────────────────────

export const GARDEN_STAGES = [
  { from: 0, name: 'Seed' },
  { from: 1, name: 'Sprout' },
  { from: 4, name: 'Young plant' },
  { from: 10, name: 'Growing plant' },
  { from: 21, name: 'In bud' },
  { from: 45, name: 'Flowering' },
  { from: 90, name: 'Tree' },
  { from: 180, name: 'Great tree' },
] as const;
export const GARDEN_SPECIES = ['daisy', 'tulip', 'sunflower', 'lavender', 'rose', 'fern'] as const;
export type GardenSpecies = (typeof GARDEN_SPECIES)[number];
export interface GardenPlant {
  id: string;
  name: string;
  icon: string;
  color: string;
  species: GardenSpecies;
  /** Completed days: only ever goes up with what is done. */
  total: number;
  /** Index into GARDEN_STAGES. */
  stage: number;
  /** 0 to 1 towards the next stage. */
  toNext: number;
  /** Growing: something was done in the last few days. Otherwise it waits, exactly as it is. */
  growing: boolean;
}
const speciesOf = (id: string): GardenSpecies => {
  let n = 0;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return GARDEN_SPECIES[n % GARDEN_SPECIES.length]!;
};
export function gardenOf(
  habits: readonly JourneyHabit[],
  past: readonly GardenPast[],
  last: (habitId: string) => string | null,
  today: string,
): GardenPlant[] {
  const plant = (id: string, p: GardenPast, growing: boolean): GardenPlant => {
    let stage = 0;
    GARDEN_STAGES.forEach((s, i) => {
      if (p.total >= s.from) stage = i;
    });
    const next = GARDEN_STAGES[stage + 1];
    const from = GARDEN_STAGES[stage]!.from;
    return {
      id,
      name: p.name,
      icon: p.icon,
      color: p.color,
      species: speciesOf(id),
      total: p.total,
      stage,
      toNext: next ? (p.total - from) / (next.from - from) : 1,
      growing,
    };
  };
  return [
    ...habits.map((h) => {
      const d = last(h.habitId);
      return plant(
        h.habitId,
        { name: h.name, icon: h.icon, color: h.color, total: h.streak.total },
        h.status === 'active' && !!d && dayDiff(d, today) <= 3,
      );
    }),
    ...past.map((p, i) => plant(`past-${i}-${p.name}`, p, false)),
  ];
}

// ─── calendar, future me, balance ────────────────────────────────────────────

/** Everything of My Journey on a calendar. */
export function journeyCalendar(o: {
  from: string;
  to: string;
  today: string;
  habits: readonly JourneyHabit[];
  days: readonly HabitDay[];
  goals: readonly JourneyGoal[];
  challenges: readonly JourneyChallenge[];
  prefs: Pick<JourneyPrefs, 'restDays' | 'weekStart'>;
}): JourneyCalendarItem[] {
  const by = daysByHabit(o.days);
  const out: JourneyCalendarItem[] = [];
  const inside = (d: string | null): d is string => !!d && d >= o.from && d <= o.to;
  for (const h of o.habits) {
    if (h.status === 'archived') continue;
    for (const date of dayRange(o.from, o.to)) {
      const s = habitDayState(h, date, by.get(h.habitId)?.get(date), o.today, o.prefs.restDays);
      if (s === 'free' || (isFlexible(h, date) && s !== 'done')) continue;
      out.push({
        id: `${h.habitId}:${date}`,
        kind: 'habit',
        date,
        title: h.name,
        icon: h.icon,
        color: h.color,
        habitId: h.habitId,
        ...(h.reminders[0] ? { time: h.reminders[0] } : {}),
        state:
          s === 'part' || s === 'open'
            ? date === o.today
              ? 'open'
              : 'missed'
            : s === 'protected'
              ? 'rest'
              : s,
      });
    }
  }
  const open = (date: string, done: boolean) =>
    done ? 'done' : date < o.today ? 'missed' : date === o.today ? 'open' : 'upcoming';
  for (const g of o.goals) {
    if (g.status === 'archived') continue;
    const base = { icon: g.icon, color: g.color, goalId: g.goalId };
    if (inside(g.targetDate))
      out.push({
        ...base,
        id: g.goalId,
        kind: 'goal',
        date: g.targetDate,
        title: g.title,
        state: open(g.targetDate, g.status === 'done'),
      });
    for (const m of g.milestones)
      if (inside(m.date))
        out.push({
          ...base,
          id: m.id,
          kind: 'milestone',
          date: m.date,
          title: m.title,
          state: open(m.date, m.done),
        });
    for (const s of g.steps)
      if (inside(s.due))
        out.push({
          ...base,
          id: s.id,
          kind: 'step',
          date: s.due,
          title: s.title,
          state: open(s.due, s.status === 'done'),
        });
  }
  for (const c of o.challenges) {
    if (c.status !== 'joined') continue;
    for (const [date, what] of [
      [c.startDate, 'starts'],
      [c.endDate, 'ends'],
    ] as const)
      if (inside(date))
        out.push({
          id: `${c.challengeId}:${what}`,
          kind: 'challenge',
          date,
          title: `${c.title} ${what}`,
          icon: c.icon,
          color: c.color,
          state: what === 'ends' && c.finished ? 'done' : date < o.today ? 'done' : 'upcoming',
        });
  }
  return out.sort(
    (a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99'),
  );
}
export const futureDate = (h: FutureHorizon, setOn: string) =>
  addMonths(setOn, FUTURE_HORIZONS.find((x) => x.id === h)!.months);
/** The areas that need the most care: the lowest scores, when they stand out. */
export function neglectedAreas(b: Pick<BalanceCheck, 'scores'>) {
  const all = BALANCE_AREAS.map((a) => ({ area: a, score: b.scores[a.id] }));
  const mean = all.reduce((n, x) => n + x.score, 0) / all.length;
  return all
    .filter((x) => x.score <= 6 && x.score < mean)
    .sort((a, b2) => a.score - b2.score)
    .slice(0, 2);
}

// ─── drawing a change before it is saved ─────────────────────────────────────

/** Redoes everything in the state that follows from habits, days and goals. */
export function refreshJourney(s: JourneyState): JourneyState {
  const by = daysByHabit(s.days);
  const rest = s.prefs.restDays;
  const goals = s.goals.map((g) => ({ ...g }));
  // Children first, so a parent sees their new progress.
  const depth = (g: JourneyGoal, seen = 0): number =>
    seen > 5
      ? seen
      : Math.max(
          0,
          ...goals.filter((x) => x.parentId === g.goalId).map((x) => 1 + depth(x, seen + 1)),
        );
  for (const g of [...goals].sort((a, b) => depth(a) - depth(b))) {
    const linked = s.habits.filter((h) => h.goalId === g.goalId);
    g.progress = journeyGoalProgress(
      g,
      goals.filter((x) => x.parentId === g.goalId && x.status !== 'archived'),
      linked.length ? linked.reduce((n, h) => n + h.streak.total, 0) : null,
    );
  }
  const days = journeyDays(s.habits, by, addDays(s.today, -34), s.today, s.today, rest);
  return {
    ...s,
    goals,
    streak: { ...s.streak, doneToday: (days.at(-1)?.done ?? 0) > 0 },
  };
}
/** One habit day set by the person, drawn at once: its record, its streak and the totals. */
export function applyHabitLog(
  s: JourneyState,
  habitId: string,
  date: string,
  change: LogHabit,
): JourneyState {
  const h = s.habits.find((x) => x.habitId === habitId);
  if (!h) return s;
  const had = s.days.find((d) => d.habitId === habitId && d.date === date);
  const day = logHabitDay(h, had, date, change, new Date().toISOString());
  const diff = Number(day.done) - Number(had?.done ?? false);
  const streakDay = h.streak.unit === 'day' && date === s.today ? diff : 0;
  const wasDone = s.streak.doneToday;
  const next = refreshJourney({
    ...s,
    days: [...s.days.filter((d) => d !== had), day],
    habits: s.habits.map((x) =>
      x !== h
        ? x
        : {
            ...x,
            streak: {
              ...x.streak,
              total: Math.max(0, x.streak.total + diff),
              current: Math.max(0, x.streak.current + streakDay),
              longest: Math.max(x.streak.longest, x.streak.current + streakDay),
            },
          },
    ),
  });
  const moved = Number(next.streak.doneToday) - Number(wasDone);
  return {
    ...next,
    streak: {
      ...next.streak,
      current: Math.max(0, s.streak.current + moved),
      longest: Math.max(s.streak.longest, s.streak.current + moved),
    },
  };
}
