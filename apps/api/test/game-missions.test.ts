import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  MISSION_TEMPLATES,
  uuidv7,
  type GameOfTheDayView,
  type GamingDashboard,
  type MissionView,
  type MissionsView,
  type Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mongo: MongoClient;
let db: Db;
let tenantId: string;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const missions = async (s: Session) =>
  (await call<MissionsView>(s, 'GET', '/v1/games/missions')).body;
const daily = (v: MissionsView) => v.missions.filter((m) => m.period === 'daily');
const keep = ['d-gotd', 'd-play3', 'd-win3'];
const BASE = {
  disabled: MISSION_TEMPLATES.filter((m) => m.period === 'daily' && !keep.includes(m.id)).map(
    (m) => m.id,
  ),
};
const setMissions = (s: Session, body: Record<string, unknown>) =>
  call<{ version: number; settings: { featured: Record<string, string> } }>(
    s,
    'PUT',
    '/v1/games/admin/missions',
    { ...BASE, ...body },
  );
/** A verified finished game, as the server writes it after checking the result. */
const score = (s: Session, game: string, extra: Record<string, unknown> = {}) =>
  db.collection('game_scores').insertOne({
    _id: uuidv7() as never,
    tenantId,
    userId: s.user.userId,
    game,
    mode: 'solo',
    difficulty: 'easy',
    score: 10,
    won: true,
    draw: false,
    points: 10,
    team: null,
    daily: null,
    with: [],
    sourceId: uuidv7(),
    summary: 'test',
    perfect: false,
    hidden: false,
    at: new Date(),
    ...extra,
  });
const claim = (s: Session, m: MissionView | { key: string }) =>
  call<{ credited: number; mission: MissionView; budget: { used: number; limit: number } }>(
    s,
    'POST',
    '/v1/games/missions/claim',
    { key: m.key },
  );

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  tenantId = (await db.collection('users').findOne({ _id: ravi.user.userId as never }))!
    .tenantId as string;
});
afterAll(async () => {
  await mongo.close();
  await h.close();
});

describe('missions', () => {
  it('only the owner changes missions; every change is versioned and audited', async () => {
    expect((await setMissions(ravi, {})).status).toBe(403);
    const r = await setMissions(owner, {});
    expect(r.status).toBe(200);
    expect(r.body.version).toBe(1);
    const audit = await db
      .collection('audit_logs')
      .findOne({ tenantId, action: 'games.missions_changed' });
    expect(audit).toBeTruthy();
  });

  it('gives each person daily, weekly and monthly missions, Game of the Day first', async () => {
    const v = await missions(ravi);
    expect(v.enabled).toBe(true);
    expect(daily(v).map((m) => m.id)).toEqual([
      'd-gotd',
      ...daily(v)
        .slice(1)
        .map((m) => m.id),
    ]);
    expect(daily(v)).toHaveLength(3);
    expect(v.missions.filter((m) => m.period === 'weekly')).toHaveLength(3);
    expect(v.missions.filter((m) => m.period === 'monthly')).toHaveLength(2);
    expect(v.missions.every((m) => m.status === 'active' && m.progress === 0)).toBe(true);
  });

  it('counts progress from verified results and pays a claim exactly once', async () => {
    const gotd = (await call<GameOfTheDayView>(ravi, 'GET', '/v1/games/game-of-the-day')).body;
    expect(gotd.game).toBeTruthy();
    expect(gotd.bonus).toBe(15);
    await score(ravi, gotd.game, { score: 42, points: 12 });
    await score(ravi, 'sudoku');
    await score(ravi, 'sudoku', { won: false, lost: true });
    const v = await missions(ravi);
    const g = daily(v).find((m) => m.id === 'd-gotd')!;
    expect(g.status).toBe('complete');
    const three = daily(v).find((m) => m.id === 'd-play3')!;
    expect(three).toMatchObject({ progress: 3, status: 'complete', percent: 100 });
    const wins = daily(v).find((m) => m.id === 'd-win3')!;
    expect(wins).toMatchObject({ progress: 2, status: 'active' });

    const before = await db.collection('reward_profiles').findOne({ userId: ravi.user.userId });
    const r = await claim(ravi, g);
    expect(r.status).toBe(200);
    expect(r.body.credited).toBe(15);
    expect(r.body.mission.status).toBe('claimed');
    const again = await claim(ravi, g);
    expect(again.body.credited).toBe(0);
    const rows = await db
      .collection('reward_ledger')
      .find({ userId: ravi.user.userId, key: `mission:${g.key}` })
      .toArray();
    expect(rows).toHaveLength(1);
    const after = await db.collection('reward_profiles').findOne({ userId: ravi.user.userId });
    expect((after!.xp as number) - ((before?.xp as number) ?? 0)).toBeGreaterThanOrEqual(15);

    // Not finished yet, or not yours: refused.
    expect((await claim(ravi, wins)).status).toBe(400);
    expect((await claim(ravi, { key: 'd-win3:1999-01-01' })).status).toBe(404);
    expect((await claim(owner, three)).status).not.toBe(200);
  });

  it('stops paying once the monthly budget is used', async () => {
    await setMissions(owner, { monthlyBudget: 20 });
    const v = await missions(ravi);
    expect(v.budget).toEqual({ used: 15, limit: 20 });
    const three = daily(v).find((m) => m.id === 'd-play3')!;
    const r = await claim(ravi, three);
    expect(r.body.credited).toBe(5);
    expect(r.body.budget.used).toBe(20);
    await score(ravi, 'sudoku');
    await score(ravi, 'sudoku');
    const wins = daily(await missions(ravi)).find((m) => m.id === 'd-win3')!;
    expect(wins.status).toBe('complete');
    expect((await claim(ravi, wins)).status).toBe(400);
  });

  it('owners can switch missions off and pin the Game of the Day', async () => {
    await setMissions(owner, { enabled: false });
    expect((await missions(ravi)).missions).toEqual([]);
    const day = new Date().toISOString().slice(0, 10);
    await setMissions(owner, {});
    const pin = await call<{ settings: { featured: Record<string, string> } }>(
      owner,
      'POST',
      '/v1/games/admin/game-of-the-day',
      { day, game: 'sudoku' },
    );
    expect(pin.status).toBe(200);
    expect(pin.body.settings.featured[day]).toBe('sudoku');
    const gotd = (await call<GameOfTheDayView>(ravi, 'GET', '/v1/games/game-of-the-day')).body;
    expect(gotd).toMatchObject({ game: 'sudoku', pinned: true });
    expect(gotd.players).toBe(1);
    expect(gotd.board[0]).toMatchObject({ userId: ravi.user.userId, rank: 1 });
    expect(gotd.mine.played).toBe(true);
    expect(
      (await call(ravi, 'POST', '/v1/games/admin/game-of-the-day', { day, game: null })).status,
    ).toBe(403);
  });
});

describe('dashboard', () => {
  it('shows your own numbers, missions and a comparison with last week', async () => {
    await db.collection('game_scores').insertOne({
      _id: uuidv7() as never,
      tenantId,
      userId: ravi.user.userId,
      game: 'sudoku',
      mode: 'solo',
      difficulty: 'easy',
      score: 1,
      won: true,
      draw: false,
      points: 5,
      team: null,
      daily: null,
      with: [],
      sourceId: uuidv7(),
      summary: 'old',
      perfect: false,
      hidden: false,
      at: new Date(Date.now() - 8 * 86_400_000),
    });
    const r = await call<GamingDashboard>(ravi, 'GET', '/v1/games/dashboard');
    expect(r.status).toBe(200);
    const d = r.body;
    expect(d.name).toBe('Ravi');
    expect(d.points.available).toBeGreaterThanOrEqual(20);
    expect(d.week.now.played).toBeGreaterThanOrEqual(5);
    expect(d.streak.current).toBeGreaterThanOrEqual(1);
    expect(d.gameOfTheDay?.game).toBe('sudoku');
    expect(d.victories.length).toBeGreaterThan(0);
    expect(d.insights.length).toBeGreaterThan(0);
    expect(d.missions.every((m) => m.status !== 'claimed')).toBe(true);
  });
});
