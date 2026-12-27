import { describe, expect, it } from 'vitest';
import {
  addDays,
  applyHabitLog,
  gardenOf,
  journeyGoalProgress,
  goalProblem,
  growthScore,
  habitDayState,
  habitStreak,
  habitTarget,
  isPlanned,
  journeyLevel,
  journeyXpFor,
  logHabitDay,
  newGoalFields,
  newHabitFields,
  nextHabitReminder,
  readJourneyPrefs,
  tickGoal,
  type HabitDay,
  type HabitFields,
  type JourneyHabit,
} from './index.js';

// 2026-12-21 is a Monday.
const MON = '2026-12-21';
const habit = (o: Partial<HabitFields> & Partial<JourneyHabit> = {}): JourneyHabit => ({
  ...newHabitFields({ name: 'Read', startDate: MON }),
  habitId: 'habit-0001',
  status: 'active',
  order: 0,
  past: [],
  pauses: [],
  moves: [],
  challengeIds: [],
  streak: { current: 0, longest: 0, total: 0, unit: 'day' },
  createdAt: '',
  updatedAt: '',
  ...o,
});
const sched = (o: object) => ({
  type: 'daily' as const,
  days: [],
  dates: [],
  monthDays: [],
  every: 1,
  unit: 'day' as const,
  times: 1,
  ...o,
});
const done = (h: JourneyHabit, ...dates: string[]) =>
  new Map(dates.map((d) => [d, logHabitDay(h, undefined, d, { value: h.target }, '')]));
const planned = (h: JourneyHabit, n = 14) =>
  Array.from({ length: n }, (_, i) => addDays(MON, i))
    .filter((d) => isPlanned(h, d))
    .map((d) => d.slice(8));

describe('schedules', () => {
  it('plans each kind of day', () => {
    const p = (o: object, n?: number) => planned(habit({ schedule: sched(o) }), n);
    expect(p({ type: 'weekdays' }, 7)).toEqual(['21', '22', '23', '24', '25']);
    expect(p({ type: 'weekends' }, 7)).toEqual(['26', '27']);
    expect(p({ type: 'days', days: [1, 4] })).toEqual(['21', '24', '28', '31']);
    expect(p({ type: 'alternate' }, 5)).toEqual(['21', '23', '25']);
    expect(p({ type: 'interval', every: 2, unit: 'week' }, 30)).toEqual(['21', '04', '18']);
    expect(p({ type: 'dates', dates: ['2026-12-24'] })).toEqual(['24']);
    // The 31st in a 30-day month falls on its last day.
    const m = habit({ schedule: sched({ type: 'monthdays', monthDays: [31] }) });
    expect(isPlanned(m, '2027-04-30')).toBe(true);
    expect(isPlanned(m, '2027-04-29')).toBe(false);
  });
  it('respects the start, the end, pauses and moved days', () => {
    const h = habit({
      endDate: addDays(MON, 6),
      pauses: [{ from: addDays(MON, 2), to: addDays(MON, 4) }],
      moves: [{ from: addDays(MON, 1), to: addDays(MON, 3) }],
    });
    expect(isPlanned(h, addDays(MON, -1))).toBe(false);
    expect(planned(h, 10)).toEqual(['21', '25', '26', '27']);
  });
  it('keeps what was expected before a change of plan', () => {
    const h = habit({
      startDate: MON,
      schedule: sched({ type: 'weekends' }),
      past: [
        {
          until: addDays(MON, 2),
          schedule: sched({ type: 'daily' }),
          restDays: [],
          startDate: MON,
        },
      ],
    });
    expect(planned(h, 7)).toEqual(['21', '22', '23', '26', '27']);
  });
  it('moves a step-by-step target up or down, and stops at its end', () => {
    const up = habit({
      kind: 'progressive',
      target: 10,
      progressive: { to: 20, step: 5, everyDays: 7 },
    });
    expect([0, 6, 7, 14, 60].map((n) => habitTarget(up, addDays(MON, n)))).toEqual([
      10, 10, 15, 20, 20,
    ]);
    const down = habit({
      kind: 'progressive',
      target: 10,
      progressive: { to: 0.5, step: 5, everyDays: 1 },
    });
    expect(habitTarget(down, addDays(MON, 9))).toBe(0.5);
    expect(logHabitDay(down, undefined, MON, { value: 8 }, '').done).toBe(true);
    expect(logHabitDay(down, undefined, MON, { value: 12 }, '').done).toBe(false);
  });
});

describe('streaks', () => {
  const at = (n: number) => addDays(MON, n);
  it('counts days in a row, waits for today and breaks on a miss', () => {
    const h = habit();
    expect(habitStreak(h, done(h, at(0), at(1), at(2)), at(3), [], 1)).toMatchObject({
      current: 3,
      longest: 3,
      total: 3,
    });
    expect(habitStreak(h, done(h, at(0), at(1), at(3)), at(4), [], 1)).toMatchObject({
      current: 1,
      longest: 2,
    });
  });
  it('steps over rest, protected and paused days', () => {
    // Tuesday is protected, Wednesday is a rest day, Thursday to Saturday it is paused.
    const h = habit({ restDays: [3], pauses: [{ from: at(3), to: at(6) }] });
    const days = done(h, at(0), at(6));
    expect(habitStreak(h, days, at(6), [], 1).current).toBe(1);
    days.set(at(1), { ...logHabitDay(h, undefined, at(1), {}, ''), mark: 'protected' });
    expect(habitStreak(h, days, at(6), [], 1).current).toBe(2);
  });
  it('judges "times a week" by the week', () => {
    const h = habit({ schedule: sched({ type: 'weekly', times: 2 }) });
    const days = done(h, at(0), at(3), at(8), at(9), at(14));
    expect(habitStreak(h, days, at(15), [], 1)).toEqual({
      current: 2,
      longest: 2,
      total: 5,
      unit: 'week',
    });
    expect(habitDayState(h, at(1), undefined, at(5), [])).toBe('free');
  });
});

describe('goals', () => {
  it('never finishes a goal because one step is done', () => {
    let g = {
      ...newGoalFields({ title: 'Certificate', startDate: MON }),
      measure: 'steps' as const,
      steps: ['a', 'b', 'c', 'd'].map((id) => ({
        id,
        title: id,
        notes: '',
        start: null,
        due: null,
        priority: 'normal' as const,
        status: 'todo' as const,
        subtasks: [],
        dependsOn: [],
        fileIds: [],
        taskId: null,
        doneAt: null,
      })),
    };
    g = tickGoal(g, { stepId: 'a', done: true }, 'now');
    expect(journeyGoalProgress(g, [], null)).toBe(25);
  });
  it('weighs milestones and averages the parts a goal has', () => {
    const g = newGoalFields({
      title: 'x',
      startDate: MON,
      startValue: 80,
      targetValue: 70,
      currentValue: 75,
      milestones: [
        {
          id: 'a',
          title: 'a',
          date: null,
          notes: '',
          fileIds: [],
          weight: 3,
          done: true,
          doneAt: null,
        },
        {
          id: 'b',
          title: 'b',
          date: null,
          notes: '',
          fileIds: [],
          weight: 1,
          done: false,
          doneAt: null,
        },
      ],
    });
    expect(journeyGoalProgress({ ...g, measure: 'milestones' }, [], null)).toBe(75);
    expect(journeyGoalProgress({ ...g, measure: 'number' }, [], null)).toBe(50);
    expect(journeyGoalProgress(g, [], null)).toBe(63);
  });
  it('refuses steps that wait for each other', () => {
    const step = (id: string, dependsOn: string[]) => ({
      id,
      title: id,
      notes: '',
      start: null,
      due: null,
      priority: 'normal' as const,
      status: 'todo' as const,
      subtasks: [],
      dependsOn,
      fileIds: [],
      taskId: null,
      doneAt: null,
    });
    const g = newGoalFields({ title: 'x', startDate: MON });
    expect(goalProblem({ ...g, steps: [step('a', ['b']), step('b', ['a'])] })).toMatch(/circle/);
    expect(goalProblem({ ...g, steps: [step('a', ['b']), step('b', [])] })).toBeNull();
  });
});

describe('score, garden and reminders', () => {
  const weights = {
    habits: 35,
    goals: 20,
    milestones: 15,
    weekly: 10,
    monthly: 10,
    challenges: 10,
  };
  it('leaves out what can’t be measured, and rest days', () => {
    const none = growthScore({ today: MON, days: [], goals: [], challenges: [], weights });
    expect(none.total).toBeNull();
    const days = Array.from({ length: 30 }, (_, i) => ({
      date: addDays(MON, i - 29),
      planned: i % 7 === 0 ? 0 : 2,
      done: i % 7 === 0 ? 0 : 2,
    }));
    const s = growthScore({ today: MON, days, goals: [], challenges: [], weights });
    expect(s.total).toBe(100);
    expect(s.parts.find((p) => p.id === 'goals')!.value).toBeNull();
  });
  it('only pauses the garden when days are missed', () => {
    const h = habit({ streak: { current: 0, longest: 5, total: 25, unit: 'day' } });
    const [a] = gardenOf([h], [], () => addDays(MON, -30), MON);
    const [b] = gardenOf([h], [], () => MON, MON);
    expect(a).toMatchObject({ total: 25, stage: 4, growing: false });
    expect(b).toMatchObject({ total: 25, stage: 4, growing: true });
  });
  it('finds the next reminder in the person’s time zone, not on a finished day', () => {
    const h = habit({ reminders: ['07:30', '21:00'] });
    const now = new Date('2026-12-21T03:00:00Z'); // 08:30 in Kolkata
    const next = (d: Set<string>) =>
      nextHabitReminder(h, d, now, MON, 'Asia/Kolkata', [])?.toISOString();
    expect(next(new Set())).toBe('2026-12-21T15:30:00.000Z');
    expect(next(new Set([MON]))).toBe('2026-12-22T02:00:00.000Z');
  });
  it('levels up at the documented points', () => {
    for (const l of [1, 2, 5, 12]) {
      expect(journeyLevel(journeyXpFor(l))).toBe(l);
      if (l > 1) expect(journeyLevel(journeyXpFor(l) - 1)).toBe(l - 1);
    }
  });
  it('fills in settings saved by an older version', () => {
    expect(readJourneyPrefs({ weekStart: 0, look: { theme: 'ocean' } })).toMatchObject({
      weekStart: 0,
      look: { theme: 'ocean', cards: 'glass' },
      pomodoro: { focus: 25 },
    });
  });
});

it('draws a tick before it is saved, and takes it back', () => {
  const h = habit();
  const s = {
    today: MON,
    habits: [h],
    days: [] as HabitDay[],
    goals: [],
    prefs: readJourneyPrefs({}),
    streak: { current: 0, longest: 0, doneToday: false },
  } as unknown as Parameters<typeof applyHabitLog>[0];
  const a = applyHabitLog(s, h.habitId, MON, { value: 1 });
  expect(a.streak).toEqual({ current: 1, longest: 1, doneToday: true });
  expect(a.habits[0]!.streak).toMatchObject({ current: 1, total: 1 });
  const b = applyHabitLog(a, h.habitId, MON, { value: 0 });
  expect(b.streak).toMatchObject({ current: 0, doneToday: false });
  expect(b.habits[0]!.streak).toMatchObject({ current: 0, total: 0 });
});
