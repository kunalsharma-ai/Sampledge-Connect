import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  uuidv7,
  previousSeason,
  seasonKeyOf,
  seasonWindow,
  type SeasonView,
  type Session,
  type TournamentView,
} from '@sampledge/contracts';
import { StreaksService } from '../src/streaks/streaks.service.js';
import { TournamentsService } from '../src/games-hub/tournaments.service.js';
import { CompetitionService } from '../src/games-hub/competition.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let arjun: Session;
let sara: Session;
let mongo: MongoClient;
let db: Db;
let tenantId: string;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const create = (s: Session, extra: Record<string, unknown> = {}) =>
  call<TournamentView>(s, 'POST', '/v1/games/tournaments', {
    clientId: uuidv7(),
    name: 'Sudoku Cup',
    game: 'sudoku',
    startsAt: new Date(Date.now() + 3_600_000).toISOString(),
    ...extra,
  });
const act = (s: Session, id: string, a: string) =>
  call<TournamentView>(s, 'POST', `/v1/games/tournaments/${id}/${a}`);
const view = async (s: Session, id: string) =>
  (await call<TournamentView>(s, 'GET', `/v1/games/tournaments/${id}`)).body;
const tick = () => new Promise((r) => setTimeout(r, 25));
/** End the current round (or the window) now. */
const endNow = async (id: string, field: string) => {
  await db
    .collection('game_tournaments')
    .updateOne({ _id: id as never }, { $set: { [field]: new Date(Date.now() + 5) } });
  await tick();
};
const ledger = (key: string) =>
  db.collection('reward_ledger').countDocuments({ key: { $regex: `^${key}` } });
const score = (s: Session, points: number, at = new Date(), game = 'sudoku') =>
  db.collection('game_scores').insertOne({
    _id: uuidv7() as never,
    tenantId,
    userId: s.user.userId,
    game,
    mode: 'solo',
    difficulty: 'easy',
    score: points,
    won: true,
    draw: false,
    points,
    team: null,
    daily: null,
    with: [],
    sourceId: uuidv7(),
    summary: 'test',
    perfect: false,
    hidden: false,
    at,
  });
const balance = async (s: Session) =>
  (await db.collection('reward_profiles').findOne({ userId: s.user.userId }))?.comp ?? {
    earned: 0,
    deducted: 0,
  };

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  arjun = await inviteAndLogin(h, owner, t.slug, 'Arjun Mehta');
  sara = await inviteAndLogin(h, owner, t.slug, 'Sara Khan');
  mongo = await MongoClient.connect(h.mongoUrl);
  db = mongo.db(h.dbName);
  tenantId = (await db.collection('users').findOne({ _id: ravi.user.userId as never }))!
    .tenantId as string;
});
afterAll(async () => {
  await mongo.close();
  await h.close();
});

describe('tournaments', () => {
  it('owner rules: who can set them up, prize cap, versioned and audited', async () => {
    expect((await create(ravi)).status).toBe(403);
    expect((await create(owner, { prizes: [900, 10, 5] })).status).toBe(400);
    expect((await call(ravi, 'PUT', '/v1/games/admin/tournaments', {})).status).toBe(403);
    const r = await call<{ version: number }>(owner, 'PUT', '/v1/games/admin/tournaments', {
      whoCanCreate: 'everyone',
      maxPrize: 400,
    });
    expect(r.body.version).toBe(1);
    expect(
      await db
        .collection('audit_logs')
        .countDocuments({ action: 'games.tournament_rules_changed' }),
    ).toBe(1);
    const mine = await create(ravi, { name: 'Ravi Open' });
    expect(mine.status).toBe(200);
    expect((await act(ravi, mine.body.id, 'cancel')).body.status).toBe('cancelled');
  });

  it('knockout: seeds, byes, rounds from verified bests, match points and prizes once', async () => {
    for (const s of [ravi, mia, arjun]) {
      const streaks = h.app.get(StreaksService);
      await streaks.profile(await streaks.ownerOf(tenantId, s.user.userId));
      await db
        .collection('reward_profiles')
        .updateOne({ userId: s.user.userId }, { $inc: { xp: 100 } });
    }
    // Closed for everyone today; the settling stays covered.
    h.app.get(CompetitionService).deductionsAllowed = true;
    await call(owner, 'PUT', '/v1/games/admin/competition', { deductions: true });
    const c = await create(owner, { stakes: 'hard', prizes: [300, 150, 75], maxPlayers: 3 });
    expect(c.body).toMatchObject({ status: 'registering', preview: { win: 75, loss: 10 } });
    const id = c.body.id;
    for (const s of [ravi, mia, arjun]) expect((await act(s, id, 'join')).status).toBe(200);
    expect((await act(sara, id, 'join')).status).toBe(409);
    expect((await act(ravi, id, 'start')).status).toBe(403);
    const started = (await act(owner, id, 'start')).body;
    expect(started.status).toBe('running');
    // 3 players in a bracket of 4: seed 1 (Ravi, signed up first) has a bye.
    const r1 = started.rounds![0]!;
    expect(r1.label).toBe('Semi-finals');
    expect(r1.matches[0]).toMatchObject({
      a: { userId: ravi.user.userId },
      b: null,
      winner: ravi.user.userId,
    });
    expect(r1.matches[1]).toMatchObject({
      a: { userId: mia.user.userId },
      b: { userId: arjun.user.userId },
    });

    await score(mia, 10);
    await score(mia, 30);
    await score(arjun, 12);
    await score(arjun, 40, new Date(), 'mines'); // another game doesn't count
    expect((await view(mia, id)).mine?.match).toMatchObject({ a: { best: 30 }, b: { best: 12 } });
    await endNow(id, 'rounds.0.endsAt');
    const svc = h.app.get(TournamentsService);
    await svc.sweep();
    const after1 = await view(owner, id);
    expect(after1.rounds).toHaveLength(2);
    expect(after1.rounds![0]!.matches[1]).toMatchObject({ winner: mia.user.userId, why: 'score' });
    expect(after1.rounds![1]).toMatchObject({ label: 'Final' });
    expect(await ledger(`tournament:${id}:r1:`)).toBe(2);
    expect((await balance(arjun)).deducted).toBe(10);

    await tick();
    await score(ravi, 40);
    await score(mia, 20);
    await endNow(id, 'rounds.1.endsAt');
    await svc.sweep();
    await svc.sweep(); // nothing changes the second time
    const done = await view(ravi, id);
    expect(done.status).toBe('finished');
    expect(done.podium.map((p) => [p.place, p.userId, p.prize])).toEqual([
      [1, ravi.user.userId, 300],
      [2, mia.user.userId, 150],
      [3, arjun.user.userId, 75],
    ]);
    expect(await ledger(`tournament:${id}:prize:`)).toBe(3);
    expect(await ledger(`tournament:${id}:r2:`)).toBe(2);
    expect(await balance(ravi)).toMatchObject({ earned: 375 });
    expect(await balance(mia)).toMatchObject({ earned: 225, deducted: 10 });
    expect(await balance(arjun)).toMatchObject({ earned: 75, deducted: 10 });
    await call(owner, 'PUT', '/v1/games/admin/competition', { deductions: false });
  });

  it('best score: window standings, podium of those who played; too few players cancels', async () => {
    const c = await create(owner, {
      name: 'Mines Sprint',
      game: 'mines',
      format: 'score',
      hours: 48,
      prizes: [100, 50, 0],
    });
    const id = c.body.id;
    for (const s of [ravi, sara, mia]) await act(s, id, 'join');
    await act(owner, id, 'start');
    await tick();
    await score(sara, 20, new Date(), 'mines');
    await score(sara, 60, new Date(), 'mines');
    await score(ravi, 45, new Date(), 'mines');
    const live = await view(sara, id);
    expect(live.standings!.map((r) => [r.userId, r.best, r.played])).toEqual([
      [sara.user.userId, 60, 2],
      [ravi.user.userId, 45, 1],
    ]);
    await endNow(id, 'endsAt');
    await h.app.get(TournamentsService).sweep();
    const done = await view(owner, id);
    expect(done.podium.map((p) => p.userId)).toEqual([sara.user.userId, ravi.user.userId]);
    expect(await ledger(`tournament:${id}:prize:`)).toBe(2);

    const lonely = await create(owner, { name: 'Lonely Cup' });
    await act(ravi, lonely.body.id, 'join');
    await act(owner, lonely.body.id, 'start');
    expect((await view(owner, lonely.body.id)).status).toBe('cancelled');
  });
});

describe('seasons', () => {
  it('shows the current season and pays last season’s prizes once', async () => {
    const cur = (await call<SeasonView>(ravi, 'GET', '/v1/games/seasons/current')).body;
    expect(cur.key).toBe(seasonKeyOf(new Date(), 'quarter'));
    expect(cur.rows.length).toBeGreaterThan(0);
    expect(cur.rows[0]!.points).toBeGreaterThanOrEqual(cur.rows[cur.rows.length - 1]!.points);
    expect(cur.me?.userId).toBe(ravi.user.userId);

    const prev = previousSeason(cur.key);
    const mid = new Date(seasonWindow(prev).start.getTime() + 86_400_000);
    await score(sara, 90, mid);
    await score(mia, 70, mid);
    await score(arjun, 50, mid);
    await score(ravi, 10, mid);
    const svc = h.app.get(TournamentsService);
    const r = await svc.settleSeason(tenantId, prev);
    expect(r!.map((x) => [x.place, x.userId, x.prize])).toEqual([
      [1, sara.user.userId, 500],
      [2, mia.user.userId, 300],
      [3, arjun.user.userId, 150],
    ]);
    expect(await svc.settleSeason(tenantId, prev)).toBeNull();
    expect(await ledger(`season:${prev}:`)).toBe(3);
    const again = (await call<SeasonView>(ravi, 'GET', '/v1/games/seasons/current')).body;
    expect(again.past[0]).toMatchObject({
      key: prev,
      champions: [{ userId: sara.user.userId }, {}, {}],
    });
  });
});
