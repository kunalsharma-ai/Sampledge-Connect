import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addDays,
  calendyDate,
  uuidv7,
  type HabitDay,
  type JourneyAnalytics,
  type JourneyChallenge,
  type JourneyCircle,
  type JourneyFile,
  type JourneyGoal,
  type JourneyHabit,
  type JourneyPerson,
  type JourneyPolicyView,
  type JourneyPrefs,
  type JourneyShare,
  type JourneyState,
  type JourneyWrapped,
  type JournalEntry,
  type Notification,
  type FocusSession,
  type Session,
  type VisionBoard,
} from '@sampledge/contracts';
import {
  api,
  connect,
  device,
  grantPlatformRole,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { JourneyJobs } from '../src/journey/journey-jobs.service.js';

/** My Journey (docs/my-journey.md) through the real API, database and Redis. */
let h: Harness;
let owner: Session;
let asha: Session;
let ravi: Session;
let stranger: Session;
let superAdmin: Session;
let jobs: JourneyJobs;
let db: TenantDb;

type Err = { error?: { code: string; message: string } };
const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T & Err>(h, method as never, path, { token: s.accessToken, body });
const TZ = 'Asia/Kolkata';
const today = calendyDate(new Date(), TZ);
const ago = (n: number) => addDays(today, -n);
const state = async (s: Session) =>
  (await as<JourneyState>(s, 'GET', `/v1/journey?tz=${encodeURIComponent(TZ)}`)).body;
async function habit(s: Session, extra: Record<string, unknown> = {}): Promise<JourneyHabit> {
  const r = await as<JourneyHabit>(s, 'POST', '/v1/journey/habits', {
    habitId: uuidv7(),
    name: 'Drink water',
    startDate: today,
    ...extra,
  });
  expect(r.body.error).toBeUndefined();
  expect(r.status).toBe(201);
  return r.body;
}
const log = (s: Session, id: string, date: string, body: unknown = { value: 1 }) =>
  as<HabitDay>(s, 'PUT', `/v1/journey/habits/${id}/days/${date}`, body);
const notes = async (s: Session, kind: string) =>
  (await as<{ items: Notification[] }>(s, 'GET', '/v1/notifications?limit=50')).body.items.filter(
    (n) => n.kind === kind,
  );
const raw = (s: Session, path: string, init: RequestInit = {}) =>
  fetch(`${h.url}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${s.accessToken}`, ...(init.headers as object) },
  });

beforeAll(async () => {
  h = await startHarness();
  jobs = h.app.get(JourneyJobs);
  db = h.app.get(TenantDb);
  superAdmin = (await registerTenant(h, 'SampConnect HQ')).session;
  await grantPlatformRole(h, superAdmin, 'owner');
  const t = await registerTenant(h);
  owner = t.session;
  asha = await inviteAndLogin(h, owner, t.slug, 'Asha Verma');
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  stranger = (await registerTenant(h, 'Elsewhere Ltd')).session;
  for (const s of [asha, ravi, owner, stranger]) await state(s);
});
afterAll(async () => {
  await h.close();
});

describe('habits', () => {
  it('is created once, finished once, and counted once however often it is sent', async () => {
    const id = uuidv7();
    const body = { habitId: id, name: 'Read', startDate: ago(3), categoryId: 'learning' };
    await as(asha, 'POST', '/v1/journey/habits', body);
    await as(asha, 'POST', '/v1/journey/habits', body);
    expect((await state(asha)).habits).toHaveLength(1);

    await Promise.all([log(asha, id, today), log(asha, id, today), log(asha, id, today)]);
    let s = await state(asha);
    expect(s.days.filter((d) => d.habitId === id)).toHaveLength(1);
    expect(s.counts).toMatchObject({ habit: 1, learning: 1, perfect: 1 });
    expect(s.xp).toBe(15);
    expect(s.streak).toMatchObject({ current: 1, doneToday: true });
    expect(s.badges.map((b) => b.id)).toContain('first-step');
    expect(s.moments.map((m) => m.id)).toContain('badge:first-step');

    // Undone and done again: the points come back once, never twice.
    await log(asha, id, today, { value: 0 });
    s = await state(asha);
    expect([s.xp, s.counts.habit, s.streak.current]).toEqual([0, 0, 0]);
    await log(asha, id, today);
    expect((await state(asha)).xp).toBe(15);
  });

  it('fills in a week at most, gives points only for today and yesterday, and builds the streak', async () => {
    const x = await habit(ravi, { name: 'Walk', startDate: ago(20) });
    for (const n of [0, 1, 2, 3]) expect((await log(ravi, x.habitId, ago(n))).status).toBe(200);
    expect((await log(ravi, x.habitId, ago(8))).status).toBe(400);
    expect((await log(ravi, x.habitId, addDays(today, 1))).status).toBe(400);
    const s = await state(ravi);
    expect(s.habits[0]!.streak).toMatchObject({ current: 4, longest: 4, total: 4 });
    expect(s.streak.current).toBe(4);
    expect(s.xp).toBe(30);
  });

  it('measures every kind of habit', async () => {
    const p = await registerTenant(h);
    const me = p.session;
    await state(me);
    const count = await habit(me, { kind: 'count', unit: 'glasses', target: 8 });
    expect((await log(me, count.habitId, today, { value: 5 })).body.done).toBe(false);
    expect((await log(me, count.habitId, today, { value: 8 })).body.done).toBe(true);
    const list = await habit(me, {
      kind: 'checklist',
      checklist: [
        { id: 'c1', text: 'Stretch' },
        { id: 'c2', text: 'Plan' },
      ],
    });
    expect((await log(me, list.habitId, today, { checks: ['c1'] })).body.done).toBe(false);
    expect((await log(me, list.habitId, today, { checks: ['c1', 'c2'] })).body.done).toBe(true);
    const yes = await habit(me, { kind: 'yesno' });
    expect((await log(me, yes.habitId, today, { answeredNo: true })).body.done).toBe(false);
    // The checklist needs something on it.
    const bad = await as(me, 'POST', '/v1/journey/habits', {
      habitId: uuidv7(),
      name: 'Empty',
      startDate: today,
      kind: 'checklist',
    });
    expect(bad.status).toBe(400);
  });

  it('keeps the streak over a protected day, only when asked and only while credits last', async () => {
    const me = (await registerTenant(h)).session;
    await state(me);
    const x = await habit(me, { startDate: ago(6) });
    for (const n of [0, 1, 3, 4, 6]) await log(me, x.habitId, ago(n));
    expect((await state(me)).habits[0]!.streak.current).toBe(2);
    const mark = (n: number, m: string | null) =>
      as(me, 'PUT', `/v1/journey/habits/${x.habitId}/marks/${ago(n)}`, { mark: m });
    expect((await mark(1, 'protected')).status).toBe(400);
    expect((await mark(2, 'protected')).status).toBe(204);
    let s = await state(me);
    expect(s.habits[0]!.streak.current).toBe(4);
    // Credits are per calendar month, so a protected day last month leaves this month's alone.
    if (ago(5).slice(0, 7) === today.slice(0, 7)) {
      expect(s.protection.left).toBe(1);
      expect((await mark(5, 'protected')).status).toBe(204);
      s = await state(me);
      expect(s.habits[0]!.streak.current).toBe(5);
      expect(s.protection.left).toBe(0);
    }
    // Rest is planned ahead, never written over the past.
    expect((await mark(1, 'rest')).status).toBe(400);
    expect((await mark(-2, 'rest')).status).toBe(204);
  });

  it('never counts paused days as missed, and history keeps the plan of its time', async () => {
    const me = (await registerTenant(h)).session;
    await state(me);
    const x = await habit(me, { startDate: ago(5) });
    for (const n of [3, 4, 5]) await log(me, x.habitId, ago(n));
    await db.raw
      .collection('journey_habits')
      .updateOne({ _id: x.habitId } as never, {
        $set: { pauses: [{ from: ago(2), to: null }], status: 'paused' },
      });
    await as(me, 'PATCH', `/v1/journey/habits/${x.habitId}`, { status: 'active' });
    await log(me, x.habitId, today);
    expect((await state(me)).habits[0]!.streak.current).toBe(4);
    const r = await as<JourneyHabit>(me, 'PATCH', `/v1/journey/habits/${x.habitId}`, {
      schedule: { ...x.schedule, type: 'weekdays' },
    });
    expect(r.body.past).toHaveLength(1);
    expect(r.body.past[0]!.schedule.type).toBe('daily');
  });

  it('goes to the garden when it is deleted, and its records go', async () => {
    const me = (await registerTenant(h)).session;
    await state(me);
    const x = await habit(me, { name: 'Piano' });
    await log(me, x.habitId, today);
    await as(me, 'DELETE', `/v1/journey/habits/${x.habitId}`);
    await as(me, 'DELETE', `/v1/journey/habits/${x.habitId}`);
    const s = await state(me);
    expect(s.habits).toHaveLength(0);
    expect(s.garden).toEqual([expect.objectContaining({ name: 'Piano', total: 1 })]);
    expect(
      await db.raw.collection('journey_habit_days').countDocuments({ habitId: x.habitId }),
    ).toBe(0);
  });
});

describe('goals', () => {
  it('moves with its milestones and steps; the person says when it is reached', async () => {
    const me = (await registerTenant(h)).session;
    await state(me);
    const goalId = uuidv7();
    const r = await as<JourneyGoal>(me, 'POST', '/v1/journey/goals', {
      goalId,
      title: 'Learn Spanish',
      term: 'monthly',
      startDate: today,
      targetDate: addDays(today, 30),
      measure: 'milestones',
      milestones: [
        { id: 'm1', title: 'Basics', date: addDays(today, 7) },
        { id: 'm2', title: 'First talk', date: addDays(today, 20) },
      ],
      steps: [
        { id: 's1', title: 'Find a teacher' },
        { id: 's2', title: 'Book lessons', dependsOn: ['s1'] },
      ],
    });
    expect(r.body.error).toBeUndefined();
    const tick = (b: object) => as<JourneyGoal>(me, 'POST', `/v1/journey/goals/${goalId}/tick`, b);
    await tick({ milestoneId: 'm1', done: true });
    await tick({ milestoneId: 'm1', done: true });
    await tick({ stepId: 's1', done: true });
    let s = await state(me);
    expect(s.goals[0]).toMatchObject({ progress: 50, status: 'active' });
    expect(s.counts.milestone).toBe(1);
    expect(s.xp).toBe(20);
    await as(me, 'PATCH', `/v1/journey/goals/${goalId}`, { status: 'done' });
    s = await state(me);
    expect(s.goals[0]).toMatchObject({ progress: 100, status: 'done' });
    expect(s.counts).toMatchObject({ goal: 1, goal_monthly: 1 });
    const history = await as<{ kind: string; text: string }[]>(
      me,
      'GET',
      `/v1/journey/goals/${goalId}/log`,
    );
    expect(history.body.map((x) => x.kind)).toEqual(
      expect.arrayContaining(['created', 'milestone', 'step', 'status']),
    );
    expect(history.body.filter((x) => x.kind === 'milestone')).toHaveLength(1);
  });

  it('refuses a goal inside itself and somebody else’s goal', async () => {
    const make = async (extra: object = {}) => {
      const goalId = uuidv7();
      await as(asha, 'POST', '/v1/journey/goals', {
        goalId,
        title: 'Goal',
        startDate: today,
        ...extra,
      });
      return goalId;
    };
    const a = await make();
    const b = await make({ parentId: a });
    expect((await as(asha, 'PATCH', `/v1/journey/goals/${a}`, { parentId: b })).status).toBe(400);
    expect((await as(ravi, 'PATCH', `/v1/journey/goals/${a}`, { title: 'Mine' })).status).toBe(404);
    expect((await as(ravi, 'GET', `/v1/journey/goals/${a}/log`)).status).toBe(404);
    expect((await log(ravi, (await state(asha)).habits[0]!.habitId, today)).status).toBe(404);
  });
});

describe('plan, journal, focus, balance, boards', () => {
  it('keeps the journal private and finds words in it', async () => {
    const put = (d: string, b: object) => as(asha, 'PUT', `/v1/journey/journal/${d}`, b);
    await put(today, { wentWell: 'Quiet morning (really)', mood: 'good', energy: 4 });
    await put(ago(1), { notes: 'Rain all day' });
    const list = (s: Session, q = '') =>
      as<{ items: JournalEntry[] }>(s, 'GET', `/v1/journey/journal${q}`);
    expect((await list(asha)).body.items.map((x) => x.date)).toEqual([today, ago(1)]);
    expect((await list(asha, '?q=(really')).body.items).toHaveLength(1);
    expect((await list(ravi)).body.items).toHaveLength(0);
    expect((await state(asha)).counts.journal).toBe(2);
    await put(ago(1), {});
    expect((await list(asha)).body.items).toHaveLength(1);
    expect((await state(asha)).counts.journal).toBe(1);
    expect((await put(addDays(today, 1), { notes: 'x' })).status).toBe(400);
  });

  it('measures focus on the server and gives it to the linked habit', async () => {
    const me = (await registerTenant(h)).session;
    await state(me);
    const x = await habit(me, { kind: 'duration', unit: 'min', target: 25 });
    const sessionId = uuidv7();
    const start = (id: string) =>
      as<FocusSession>(me, 'POST', '/v1/journey/focus', {
        sessionId: id,
        minutes: 25,
        habitId: x.habitId,
      });
    expect((await start(sessionId)).body.status).toBe('running');
    expect((await start(uuidv7())).status).toBe(409);
    // Finishing at once gives nothing, whatever an app claims.
    await db.raw.collection('journey_focus').updateOne({ _id: sessionId } as never, {
      $set: { runningSince: new Date(Date.now() - 26 * 60_000) },
    });
    const s = await state(me);
    expect(s.focus).toBeNull();
    const after = await state(me);
    expect(after.focusToday).toBe(1500);
    expect(after.counts).toMatchObject({ focus: 1, focus_minutes: 25, habit: 1 });
    const quick = uuidv7();
    await start(quick);
    await as(me, 'POST', `/v1/journey/focus/${quick}/finish`);
    expect((await state(me)).counts.focus).toBe(1);
  });

  it('saves plans, reviews, balance and the future', async () => {
    const plan = { priorities: [{ id: 'p1', text: 'Call home', done: false }] };
    expect((await as(asha, 'PUT', `/v1/journey/plans/${today}`, plan)).body).toMatchObject(plan);
    expect((await state(asha)).plan.priorities).toHaveLength(1);
    expect(
      (await as(asha, 'PUT', `/v1/journey/reviews/${today.slice(0, 7)}`, { wins: 'A lot' })).status,
    ).toBe(200);
    const f = await as(asha, 'PUT', '/v1/journey/future/y1', { text: 'Fluent', goalIds: [] });
    expect(f.status).toBe(204);
    expect((await state(asha)).future.y1).toMatchObject({ text: 'Fluent', setOn: today });
  });
});

describe('sharing', () => {
  const key = async (s: Session) => (await state(s)).me.key;
  const share = (s: Session, b: object) =>
    as<JourneyShare>(s, 'POST', '/v1/journey/shares', { shareId: uuidv7(), ...b });
  const feed = async (s: Session) =>
    (await as<{ items: JourneyShare[] }>(s, 'GET', '/v1/journey/shares')).body.items;

  it('is private until shared, follows the real thing, and ends when made private', async () => {
    const people = await as<JourneyPerson[]>(asha, 'GET', '/v1/journey/people');
    expect(people.body.map((p) => p.name)).toContain('Ravi Kumar');
    const x = (await state(asha)).habits[0]!;
    expect(await feed(ravi)).toHaveLength(0);
    const refused = await share(asha, {
      kind: 'habit',
      ref: x.habitId,
      people: [await key(stranger)],
    });
    expect(refused.status).toBe(400);
    expect((await state(asha)).habits[0]!.visibility).toBe('private');

    const sock = await connect(h, ravi.accessToken);
    const told = nextEvent(sock, 'journey:changed');
    const ok = await share(asha, { kind: 'habit', ref: x.habitId, people: [await key(ravi)] });
    expect(ok.status).toBe(201);
    expect(await told).toMatchObject({ scope: 'social' });
    sock.close();
    const [seen] = await feed(ravi);
    expect(seen).toMatchObject({ title: 'Read', mine: false, sentTo: 0 });
    expect(await feed(owner)).toHaveLength(0);
    expect((await as(owner, 'GET', `/v1/journey/shares/${seen!.shareId}`)).status).toBe(404);
    expect(await notes(ravi, 'journey_social')).toHaveLength(1);

    const cheer = await as<JourneyShare>(ravi, 'PUT', `/v1/journey/shares/${seen!.shareId}/cheer`, {
      emoji: '🔥',
      text: 'Keep going',
    });
    expect(cheer.body.cheers).toHaveLength(1);
    expect((await feed(asha))[0]!.cheers[0]).toMatchObject({ emoji: '🔥', text: 'Keep going' });

    await as(asha, 'PATCH', `/v1/journey/habits/${x.habitId}`, { visibility: 'private' });
    expect(await feed(ravi)).toHaveLength(0);
  });

  it('shows a board’s pictures only while the board is shared', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const up = await raw(asha, '/v1/journey/files', {
      method: 'POST',
      body: png,
      headers: { 'content-type': 'image/png', 'x-file-name': 'beach.png' },
    });
    const file = (await up.json()) as JourneyFile;
    expect(up.status).toBe(201);
    // The web app makes photos smaller as WebP before it sends them.
    const webp = await raw(asha, '/v1/journey/files', {
      method: 'POST',
      body: Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64'),
      headers: { 'content-type': 'image/webp', 'x-file-name': 'beach.webp' },
    });
    expect(webp.status).toBe(201);
    const boardId = uuidv7();
    const board = {
      title: 'Someday',
      items: [{ id: 'i1', kind: 'image', imageId: file.fileId }],
    };
    const made = await as<VisionBoard>(asha, 'PUT', `/v1/journey/boards/${boardId}`, board);
    expect(made.status).toBe(200);
    const get = async (s: Session) => (await raw(s, `/v1/journey/files/${file.fileId}`)).status;
    expect([await get(asha), await get(ravi), await get(owner)]).toEqual([200, 404, 404]);
    const s = await share(asha, { kind: 'board', ref: boardId, people: [await key(ravi)] });
    expect([await get(ravi), await get(owner)]).toEqual([200, 404]);
    const open = await as<{ board: VisionBoard }>(
      ravi,
      'GET',
      `/v1/journey/shares/${s.body.shareId}`,
    );
    expect(open.body.board.items).toHaveLength(1);
    await as(asha, 'DELETE', `/v1/journey/shares/${s.body.shareId}`);
    expect(await get(ravi)).toBe(404);
    // Taken off the board: the file goes too.
    await as(asha, 'PUT', `/v1/journey/boards/${boardId}`, { title: 'Someday', items: [] });
    expect(await get(asha)).toBe(404);
  });

  it('counts a challenge from real habit days, and hides whoever asks to be', async () => {
    const challengeId = uuidv7();
    const made = await as<JourneyChallenge>(asha, 'POST', '/v1/journey/challenges', {
      challengeId,
      title: '3-Day Reading',
      days: 3,
      needDays: 1,
      startDate: today,
      habit: { name: 'Read 20 pages', kind: 'count', unit: 'pages', target: 20 },
      invite: [await key(ravi)],
    });
    expect(made.body.error).toBeUndefined();
    expect((await state(ravi)).invites).toBe(1);
    expect(
      (await as(owner, 'PUT', `/v1/journey/challenges/${challengeId}/me`, { answer: 'join' }))
        .status,
    ).toBe(404);
    await as(ravi, 'PUT', `/v1/journey/challenges/${challengeId}/me`, {
      answer: 'join',
      anonymous: true,
    });
    const mine = (await as<JourneyChallenge[]>(ravi, 'GET', '/v1/journey/challenges')).body[0]!;
    await log(ravi, mine.habitId!, today, { value: 20 });
    await log(ravi, mine.habitId!, today, { value: 25 });
    const seen = (await as<JourneyChallenge[]>(asha, 'GET', '/v1/journey/challenges')).body[0]!;
    expect(seen.people.map((p) => [p.name, p.days, p.key])).toEqual([
      ['Somebody', 1, null],
      ['Asha Verma', 0, await key(asha)],
    ]);
    expect((await state(ravi)).counts.challenge).toBe(1);
    await as(asha, 'DELETE', `/v1/journey/challenges/${challengeId}`);
    expect((await as<JourneyChallenge[]>(ravi, 'GET', '/v1/journey/challenges')).body).toEqual([]);
  });

  it('shares to a group only its members joined', async () => {
    const made = await as<JourneyCircle[]>(asha, 'POST', '/v1/journey/circles', {
      name: 'Morning crew',
      people: [await key(ravi)],
    });
    const id = made.body[0]!.circleId;
    await share(asha, { kind: 'streak', circles: [id] });
    expect(await feed(ravi)).toHaveLength(0);
    await as(ravi, 'POST', `/v1/journey/circles/${id}/join`);
    expect((await feed(ravi)).map((x) => x.kind)).toEqual(['streak']);
    await as(ravi, 'DELETE', `/v1/journey/circles/${id}`);
    expect(await feed(ravi)).toHaveLength(0);
    expect((await share(stranger, { kind: 'streak', circles: [id] })).status).toBe(400);
  });
});

describe('reminders', () => {
  it('reminds once, never for what is done, and moves on', async () => {
    const me = (await registerTenant(h)).session;
    await state(me);
    const a = await habit(me, { name: 'Stretch', reminders: ['23:59'] });
    const b = await habit(me, { name: 'Tea', reminders: ['23:59'] });
    const due = async (id: string) => {
      const at = new Date(Date.now() - 1000);
      await db.raw
        .collection('journey_habits')
        .updateOne({ _id: id } as never, { $set: { nextRemindAt: at } });
    };
    await log(me, b.habitId, today);
    await due(a.habitId);
    await due(b.habitId);
    await jobs.sweep();
    await jobs.sweep();
    const got = await notes(me, 'journey_habit');
    expect(got.map((n) => n.preview)).toEqual([expect.stringContaining('Stretch')]);
    const next = await db.raw.collection('journey_habits').findOne({ _id: a.habitId } as never);
    expect(next!.nextRemindAt.getTime()).toBeGreaterThan(Date.now());
    await as(me, 'POST', `/v1/journey/habits/${a.habitId}/snooze`, { minutes: 10 });
    const later = await db.raw.collection('journey_habits').findOne({ _id: a.habitId } as never);
    expect(later!.nextRemindAt.getTime()).toBeLessThan(Date.now() + 11 * 60_000);
    // Switched off: silent, but still moved on.
    await as(me, 'PATCH', '/v1/journey/prefs', { notify: { habits: false } });
    await due(a.habitId);
    await jobs.sweep();
    expect(await notes(me, 'journey_habit')).toHaveLength(1);
  });

  it('tells about a goal’s dates and an open streak', async () => {
    const me = (await registerTenant(h)).session;
    await state(me);
    const goalId = uuidv7();
    await as(me, 'POST', '/v1/journey/goals', {
      goalId,
      title: 'Marathon',
      startDate: today,
      targetDate: addDays(today, 5),
      remindDays: [1, 0],
    });
    const g = await db.raw.collection('journey_goals').findOne({ _id: goalId } as never);
    expect(g!.nextRemindAt).toBeInstanceOf(Date);
    await jobs.sweep(new Date(g!.nextRemindAt.getTime() + 1000));
    expect((await notes(me, 'journey_goal'))[0]!.preview).toContain('tomorrow');

    const x = await habit(me, { startDate: ago(4) });
    for (const n of [1, 2, 3, 4]) await log(me, x.habitId, ago(n));
    await db.raw
      .collection('journey_profiles')
      .updateOne({ userId: g!.userId }, { $set: { nextNudgeAt: new Date(Date.now() - 1000) } });
    await jobs.sweep();
    expect((await notes(me, 'journey_streak'))[0]!.preview).toContain('4-day streak');
  });
});

describe('reports, settings and data', () => {
  it('adds up to the real records, in every format', async () => {
    const q = `from=${ago(6)}&to=${today}`;
    const a = (await as<JourneyAnalytics>(asha, 'GET', `/v1/journey/analytics?${q}`)).body;
    expect(a.done).toBeGreaterThan(0);
    expect(a.days.reduce((n, d) => n + d.done, 0)).toBe(a.done);
    expect(a.moods).toEqual([{ date: today, mood: 4, energy: 4 }]);
    const w = (await as<JourneyWrapped>(asha, 'GET', `/v1/journey/wrapped/${today.slice(0, 4)}`))
      .body;
    expect(w.habitsDone).toBeGreaterThanOrEqual(1);
    for (const [f, magic] of [
      ['pdf', '%PDF'],
      ['xlsx', 'PK'],
      ['csv', '# Summary'],
    ]) {
      const r = await raw(asha, `/v1/journey/report?${q}&format=${f}`);
      expect(r.status).toBe(200);
      expect(Buffer.from(await r.arrayBuffer()).toString('latin1')).toContain(magic);
    }
  });

  it('holds the Console’s limits, and only totals reach the Console', async () => {
    const view = await as<JourneyPolicyView>(superAdmin, 'GET', '/v1/platform/journey');
    expect(view.body.use.habits).toBeGreaterThan(0);
    expect(JSON.stringify(view.body)).not.toContain('Asha');
    expect((await as(owner, 'GET', '/v1/platform/journey')).status).toBe(403);
    const { policy } = view.body;
    const small = { ...policy.plus, goals: 1 };
    await as(superAdmin, 'PUT', '/v1/platform/journey', {
      ...policy,
      plus: small,
      standard: small,
    });
    const me = (await registerTenant(h)).session;
    const goal = () =>
      as(me, 'POST', '/v1/journey/goals', { goalId: uuidv7(), title: 'G', startDate: today });
    expect((await goal()).status).toBe(201);
    expect((await goal()).status).toBe(400);
    await as(superAdmin, 'PUT', '/v1/platform/journey', policy);
  });

  it('saves settings, checks frames, takes everything out and deletes it all', async () => {
    const p = await as<JourneyPrefs>(ravi, 'PATCH', '/v1/journey/prefs', {
      weekStart: 0,
      hiddenCards: ['score'],
      restDays: [0],
    });
    expect(p.body).toMatchObject({ weekStart: 0, restDays: [0] });
    const out = await raw(ravi, '/v1/journey/data');
    expect(await out.text()).toContain('"Walk"');
    expect((await as(ravi, 'POST', '/v1/journey/data/delete', {})).status).toBe(400);
    expect((await as(ravi, 'POST', '/v1/journey/data/delete', { confirm: 'DELETE' })).status).toBe(
      204,
    );
    const s = await state(ravi);
    expect([s.habits.length, s.xp, s.badges.length]).toEqual([0, 0, 0]);
  });

  it('belongs to one person on both of their accounts', async () => {
    const t = await registerTenant(h);
    const work = t.session;
    await state(work);
    await habit(work, { name: 'Before linking' });
    const net = (await as<Session>(work, 'POST', '/v1/network/link', { device: device() })).body;
    expect((await state(work)).habits.map((x) => x.name)).toEqual(['Before linking']);
    expect((await state(net)).habits.map((x) => x.name)).toEqual(['Before linking']);
    const id = (await state(net)).habits[0]!.habitId;
    await log(net, id, today);
    expect((await state(work)).streak.doneToday).toBe(true);
  });
});
