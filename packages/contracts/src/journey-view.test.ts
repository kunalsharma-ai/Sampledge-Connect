import { describe, expect, it } from 'vitest';
import {
  DEFAULT_JOURNEY_POLICY,
  addDays,
  journeyForCalendar,
  journeyTarget,
  newGoalFields,
  overlayJourney,
  readJourneyPrefs,
  tapHabit,
  type JourneyAction,
  type JourneyState,
} from './index.js';

const TODAY = '2026-12-23';
const empty = (): JourneyState => ({
  today: TODAY,
  timeZone: 'UTC',
  me: { key: 'me', name: 'Asha', avatarUrl: null } as unknown as JourneyState['me'],
  prefs: readJourneyPrefs({}),
  frame: null,
  xp: 0,
  counts: {} as JourneyState['counts'],
  badges: [],
  streak: { current: 0, longest: 0, doneToday: false },
  protection: { left: 2, perMonth: 2 },
  habits: [],
  days: [],
  goals: [],
  plan: { priorities: [], blocks: [], notes: '' },
  journalToday: false,
  focus: null,
  focusToday: 0,
  future: {},
  garden: [],
  score: { total: null, parts: [] },
  recent: [],
  invites: 0,
  moments: [],
  limits: DEFAULT_JOURNEY_POLICY.plus,
  storageUsed: 0,
});
const HABIT: JourneyAction = {
  method: 'POST',
  path: '/v1/journey/habits',
  body: { habitId: 'habit-0001', name: 'Read', startDate: addDays(TODAY, -3) },
};
const day = (date: string, value = 1): JourneyAction => ({
  method: 'PUT',
  path: `/v1/journey/habits/habit-0001/days/${date}`,
  body: { value },
});

describe('changes that are still on their way', () => {
  it('are drawn once, however often they are queued', () => {
    const s = overlayJourney(empty(), [HABIT, HABIT, day(TODAY), day(TODAY)]);
    expect(s.habits).toHaveLength(1);
    expect(s.days).toHaveLength(1);
    expect(s.days[0]).toMatchObject({ date: TODAY, done: true, value: 1 });
    expect(s.habits[0]!.streak.current).toBe(1);
  });

  it('follow each other: done, undone, rest, protected, deleted', () => {
    const undone = overlayJourney(empty(), [HABIT, day(TODAY), day(TODAY, 0)]);
    expect(undone.days[0]!.done).toBe(false);

    const rest = (r: boolean) => ({
      method: 'PUT',
      path: `/v1/journey/rest/${TODAY}`,
      body: { rest: r },
    });
    expect(overlayJourney(empty(), [HABIT, rest(true)]).days[0]!.mark).toBe('rest');
    expect(overlayJourney(empty(), [HABIT, rest(true), rest(false)]).days[0]!.mark).toBeNull();

    const y = addDays(TODAY, -1);
    const kept = overlayJourney(empty(), [
      HABIT,
      day(addDays(TODAY, -2)),
      {
        method: 'PUT',
        path: `/v1/journey/habits/habit-0001/marks/${y}`,
        body: { mark: 'protected' },
      },
      day(TODAY),
    ]);
    // Only today moves the streak here: the server works out what a past day changes.
    expect(kept.habits[0]!.streak).toMatchObject({ current: 1, total: 2 });
    expect(kept.protection.left).toBe(1);

    const gone = overlayJourney(kept, [
      { method: 'DELETE', path: '/v1/journey/habits/habit-0001' },
    ]);
    expect(gone.habits).toEqual([]);
    expect(gone.days).toEqual([]);
    expect(gone.garden[0]).toMatchObject({ name: 'Read' });
  });

  it('move a goal, and leave everything else alone', () => {
    const s = overlayJourney(empty(), [
      {
        method: 'POST',
        path: '/v1/journey/goals',
        body: { goalId: 'goal-0001', title: 'Learn Spanish', startDate: TODAY, milestones: [] },
      },
      { method: 'PATCH', path: '/v1/journey/goals/goal-0001', body: { status: 'done' } },
      { method: 'POST', path: '/v1/other/goals', body: {} },
    ]);
    expect(s.goals).toHaveLength(1);
    expect(s.goals[0]!.status).toBe('done');
    expect(s.goals[0]!.completedAt).not.toBeNull();
    const before = empty();
    expect(overlayJourney(before, [])).toBe(before);
  });
});

it('one tap finishes a habit, a second takes it back, a checklist asks', () => {
  const s = overlayJourney(empty(), [HABIT, day(TODAY)]);
  const h = s.habits[0]!;
  expect(tapHabit(h, undefined, TODAY)).toEqual({ value: 1 });
  expect(tapHabit(h, s.days[0], TODAY)).toMatchObject({ value: 0 });
  expect(tapHabit({ ...h, kind: 'checklist' }, undefined, TODAY)).toBeNull();
});

it('a notification opens what it is about', () => {
  expect(journeyTarget('journey:goal:g1')).toEqual({ section: 'goals', id: 'g1' });
  expect(journeyTarget('journey:habit:h1')).toEqual({ section: 'habits', id: 'h1' });
  expect(journeyTarget('journey:streak')).toEqual({ section: 'streaks' });
  expect(journeyTarget('journey:something-new')).toEqual({ section: 'overview' });
  expect(journeyTarget(null)).toEqual({ section: 'overview' });
});

it('My Calendar gets the dates of goals, not every habit', () => {
  const s = overlayJourney(empty(), [HABIT]);
  s.goals = [
    {
      ...newGoalFields({ title: 'Run 10 km', startDate: TODAY, targetDate: addDays(TODAY, 5) }),
      goalId: 'goal-0002',
      status: 'active',
      order: 0,
      progress: 0,
      completedAt: null,
      createdAt: '',
      updatedAt: '',
    },
  ];
  const items = journeyForCalendar(s, TODAY, addDays(TODAY, 10));
  expect(items.length).toBeGreaterThan(0);
  expect(items.every((i) => JSON.stringify(i).includes('goal-0002'))).toBe(true);
  expect(journeyForCalendar(s, addDays(TODAY, 20), addDays(TODAY, 30))).toEqual([]);
});
