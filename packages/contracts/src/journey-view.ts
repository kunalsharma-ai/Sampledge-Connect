import { addDays } from './insights.js';
import {
  newGoalFields,
  newHabitFields,
  mergeJourneyPrefs,
  UpdateJourneyPrefsSchema,
  type CreateGoal,
  type CreateHabit,
  type DayPlan,
  type FutureHorizon,
  type GoalTick,
  type HabitDay,
  type HabitFields,
  type HabitMark,
  type JourneyCalendarItem,
  type JourneyGoal,
  type JourneyHabit,
  type JourneySection,
  type JourneyState,
  type LogHabit,
} from './journey.js';
import {
  journeyCalendar,
  applyHabitLog,
  daysByHabit,
  goalDates,
  habitsOn,
  habitTarget,
  journeyDays,
  rate,
  refreshJourney,
  sumDays,
  tickGoal,
} from './journey-logic.js';

/**
 * What the web and phone apps both need to draw My Journey (docs/my-journey.md → Offline): the
 * server's state with changes that are still on their way, and the numbers of the overview.
 */
export interface JourneyAction {
  method: string;
  path: string;
  body?: unknown;
}
const BASE = '/v1/journey/';

const newHabit = (b: CreateHabit, s: JourneyState): JourneyHabit => ({
  ...newHabitFields(b as HabitFields),
  habitId: b.habitId,
  status: 'active',
  order: s.habits.length,
  past: [],
  pauses: [],
  moves: [],
  challengeIds: [],
  streak: {
    current: 0,
    longest: 0,
    total: 0,
    unit: b.schedule?.type === 'weekly' ? 'week' : b.schedule?.type === 'monthly' ? 'month' : 'day',
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

function one(s: JourneyState, a: JourneyAction): JourneyState {
  if (!a.path.startsWith(BASE)) return s;
  const [kind, id = '', part, date = ''] = a.path.slice(BASE.length).split('/');
  const put = a.method === 'PUT';
  if (kind === 'habits') {
    if (a.method === 'POST' && !id) {
      const b = a.body as CreateHabit;
      if (s.habits.some((h) => h.habitId === b.habitId)) return s;
      return { ...s, habits: [...s.habits, newHabit(b, s)] };
    }
    if (put && id === 'order') {
      const { ids } = a.body as { ids: string[] };
      const at = (h: JourneyHabit) => (ids.includes(h.habitId) ? ids.indexOf(h.habitId) : h.order);
      return { ...s, habits: s.habits.map((h) => ({ ...h, order: at(h) })) };
    }
    const h = s.habits.find((x) => x.habitId === id);
    if (!h) return s;
    const swap = (next: JourneyHabit) => ({
      ...s,
      habits: s.habits.map((x) => (x === h ? next : x)),
    });
    if (a.method === 'DELETE')
      return {
        ...s,
        habits: s.habits.filter((x) => x !== h),
        days: s.days.filter((d) => d.habitId !== id),
        garden: h.streak.total
          ? [...s.garden, { name: h.name, icon: h.icon, color: h.color, total: h.streak.total }]
          : s.garden,
      };
    if (a.method === 'PATCH') return swap({ ...h, ...(a.body as Partial<JourneyHabit>) });
    if (part === 'days') return applyHabitLog(s, id, date, a.body as LogHabit);
    if (part === 'marks') return marked(s, h, date, (a.body as { mark: HabitMark | null }).mark);
    if (part === 'move') {
      const { from, to } = a.body as { from: string; to: string };
      return swap({ ...h, moves: [...h.moves, { from, to }] });
    }
    return s;
  }
  if (kind === 'rest') {
    const { rest } = a.body as { rest: boolean };
    return habitsOn(s.habits, id, () => undefined, s.today, s.prefs.restDays, s.prefs.weekStart)
      .filter((h) => !s.days.some((d) => d.habitId === h.habitId && d.date === id && d.done))
      .reduce((x, h) => marked(x, h, id, rest ? 'rest' : null), s);
  }
  if (kind === 'goals') {
    if (a.method === 'POST' && !id) {
      const b = a.body as CreateGoal;
      if (s.goals.some((g) => g.goalId === b.goalId)) return s;
      const now = new Date().toISOString();
      return {
        ...s,
        goals: [
          ...s.goals,
          {
            ...newGoalFields(b as Parameters<typeof newGoalFields>[0]),
            goalId: b.goalId,
            status: 'active',
            order: s.goals.length,
            progress: 0,
            completedAt: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
      };
    }
    const g = s.goals.find((x) => x.goalId === id);
    if (!g) return s;
    if (a.method === 'DELETE') return { ...s, goals: s.goals.filter((x) => x !== g) };
    const next =
      a.method === 'PATCH'
        ? withStatus(g, a.body as Partial<JourneyGoal>)
        : part === 'tick'
          ? tickGoal(g, a.body as GoalTick, new Date().toISOString())
          : g;
    return { ...s, goals: s.goals.map((x) => (x === g ? next : x)) };
  }
  if (kind === 'plans' && put && id === s.today) return { ...s, plan: a.body as DayPlan };
  if (kind === 'journal' && put && id === s.today) return { ...s, journalToday: true };
  if (kind === 'prefs') {
    const { frame, ...patch } = a.body as { frame?: string | null };
    const p = UpdateJourneyPrefsSchema.safeParse(patch);
    return {
      ...s,
      ...(frame === undefined ? {} : { frame }),
      prefs: p.success ? mergeJourneyPrefs(s.prefs, p.data) : s.prefs,
    };
  }
  if (kind === 'seen') {
    const { ids } = a.body as { ids: string[] };
    return { ...s, moments: s.moments.filter((m) => !ids.includes(m.id)) };
  }
  if (kind === 'future' && put) {
    const b = a.body as { text: string; goalIds: string[] };
    const had = s.future[id as FutureHorizon];
    return { ...s, future: { ...s.future, [id]: { ...b, setOn: had?.setOn ?? s.today } } };
  }
  return s;
}
const withStatus = (g: JourneyGoal, patch: Partial<JourneyGoal>): JourneyGoal => {
  const next = { ...g, ...patch };
  return {
    ...next,
    completedAt: next.status === 'done' ? (g.completedAt ?? new Date().toISOString()) : null,
  };
};
function marked(s: JourneyState, h: JourneyHabit, date: string, mark: HabitMark | null) {
  const had = s.days.find((d) => d.habitId === h.habitId && d.date === date);
  if (!had && !mark) return s;
  const day: HabitDay = had
    ? { ...had, mark }
    : {
        habitId: h.habitId,
        date,
        value: 0,
        checks: [],
        answeredNo: false,
        note: '',
        done: false,
        target: habitTarget(h, date),
        mark,
        at: new Date().toISOString(),
      };
  return {
    ...s,
    days: [...s.days.filter((d) => d !== had), day],
    protection:
      mark === 'protected' && had?.mark !== 'protected'
        ? { ...s.protection, left: Math.max(0, s.protection.left - 1) }
        : s.protection,
  };
}
/** The saved state with every change that hasn't reached it yet. */
export const overlayJourney = (s: JourneyState, actions: readonly JourneyAction[]): JourneyState =>
  actions.length ? refreshJourney(actions.reduce(one, s)) : s;

/** The numbers of the overview and of the MySpace card. */
export function journeyOverview(s: JourneyState) {
  const by = daysByHabit(s.days);
  const { restDays, weekStart } = s.prefs;
  const day = (habitId: string) => by.get(habitId)?.get(s.today);
  const today = habitsOn(s.habits, s.today, day, s.today, restDays, weekStart, by).filter(
    // A planned rest day asks for nothing.
    (h) =>
      day(h.habitId)?.done ||
      (!day(h.habitId)?.mark &&
        !restDays.includes(weekday(s.today)) &&
        !h.restDays.includes(weekday(s.today))),
  );
  const done = today.filter((h) => day(h.habitId)?.done).length;
  const rows = journeyDays(s.habits, by, addDays(s.today, -34), s.today, s.today, restDays);
  const last = (n: number) => rows.slice(-n);
  const week = last(7);
  const before = rows.slice(-14, -7);
  const month = last(30);
  const goals = s.goals.filter((g) => g.status === 'active');
  const reached = s.goals.filter((g) => g.status === 'done');
  const upcoming = s.goals
    .flatMap((g) =>
      goalDates(g).map((d) => ({ ...d, goalId: g.goalId, icon: g.icon, color: g.color })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const pct = (list: typeof rows) => {
    const x = sumDays(list);
    return rate(x.done, x.planned);
  };
  const counted = s.goals.filter((g) => g.status === 'active' || g.status === 'done');
  return {
    today,
    done,
    left: today.length - done,
    percent: rate(done, today.length),
    activeHabits: s.habits.filter((h) => h.status === 'active').length,
    goals,
    reached,
    week,
    weekPercent: pct(week),
    weekBefore: pct(before),
    month,
    monthPercent: pct(month),
    upcoming: upcoming.filter((d) => d.date >= s.today),
    overdue: upcoming.filter((d) => d.date < s.today),
    /** Goals reached out of all that were started. */
    completion: rate(reached.length, counted.length),
    monthBadges: s.badges.filter((b) => b.at.slice(0, 7) === s.today.slice(0, 7)),
    by,
  };
}
export type JourneyOverview = ReturnType<typeof journeyOverview>;
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();

/** "every weekday", "3 times a week": how a habit repeats, in a few words. */
export function scheduleText(h: Pick<HabitFields, 'schedule'>): string {
  const s = h.schedule;
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  switch (s.type) {
    case 'daily':
      return 'Every day';
    case 'weekdays':
      return 'Weekdays';
    case 'weekends':
      return 'Weekends';
    case 'days':
      return [...s.days]
        .sort((a, b) => a - b)
        .map((d) => names[d])
        .join(', ');
    case 'alternate':
      return 'Every other day';
    case 'interval':
      return s.every === 1 ? `Every ${s.unit}` : `Every ${s.every} ${s.unit}s`;
    case 'dates':
      return s.dates.length === 1 ? s.dates[0]! : `${s.dates.length} chosen dates`;
    case 'monthdays':
      return `Day ${[...s.monthDays].sort((a, b) => a - b).join(', ')} of the month`;
    case 'weekly':
      return s.times === 1 ? 'Once a week' : `${s.times} times a week`;
    case 'monthly':
      return s.times === 1 ? 'Once a month' : `${s.times} times a month`;
  }
}
/** What one tap does to a habit on a day; null when it needs its own answer (a checklist). */
export function tapHabit(
  h: JourneyHabit,
  day: HabitDay | undefined,
  date: string,
): LogHabit | null {
  const target = habitTarget(h, date);
  if (day?.done) return h.kind === 'checklist' ? { checks: [] } : { value: 0, answeredNo: false };
  switch (h.kind) {
    case 'checklist':
      return null;
    case 'check':
      return { value: Math.min(target, (day?.value ?? 0) + 1) };
    case 'yesno':
      return { value: 1, answeredNo: false };
    default:
      return { value: target };
  }
}

/** Where a My Journey notification leads; `messageId` is `journey:<what>:<id>`. */
export function journeyTarget(messageId: string | null | undefined): {
  section: JourneySection;
  id?: string;
} {
  const [, what, ...rest] = (messageId ?? '').split(':');
  const id = rest.join(':');
  const at = (section: JourneySection) => (id ? { section, id } : { section });
  switch (what) {
    case 'habit':
      return at('habits');
    case 'goal':
    case 'milestone':
      return at('goals');
    case 'streak':
      return { section: 'streaks' };
    case 'review':
      return { section: 'planner' };
    case 'challenge':
      return { section: 'challenges' };
    case 'circle':
      return { section: 'circle', id: 'groups' };
    case 'share':
    case 'cheer':
      return at('circle');
    case 'badge':
    case 'level':
    case 'perfect':
      return { section: 'achievements' };
    default:
      return { section: 'overview' };
  }
}
/** What My Calendar shows of My Journey: things with a date, not the habits of every day. */
export const journeyForCalendar = (
  s: JourneyState,
  from: string,
  to: string,
): JourneyCalendarItem[] =>
  journeyCalendar({
    from,
    to,
    today: s.today,
    habits: [],
    days: [],
    goals: s.goals,
    challenges: [],
    prefs: s.prefs,
  });
