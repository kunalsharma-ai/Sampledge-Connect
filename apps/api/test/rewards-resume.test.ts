import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient } from 'mongodb';
import {
  soloRules,
  uuidv7,
  type DayDetail,
  type MyGames,
  type RedeemResult,
  type RewardTxnPage,
  type RewardsSummary,
  type Session,
  type SoloSession,
  type StreakDetails,
  type UnfinishedGame,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mongo: MongoClient;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const start = (s: Session, game: string, difficulty = 'easy') =>
  call<SoloSession>(s, 'POST', '/v1/games/solo', { clientId: uuidv7(), game, difficulty });

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mongo = await MongoClient.connect(h.mongoUrl);
});
afterAll(async () => {
  await mongo.close();
  await h.close();
});

describe('game resume', () => {
  it('saves progress (appends, never shortens), lists unfinished games, resumes on another device', async () => {
    const s = (await start(ravi, 'numberguess')).body;
    const rules = soloRules('numberguess')!;
    const st = rules.create(s.seed, 'easy') as { secret: number; max: number };
    const wrong = st.secret === 1 ? 2 : 1;
    const progress = {
      pct: 12,
      level: '1 to 50',
      score: 0,
      stage: '1 of 8 tries',
      done: null,
      total: null,
      timeLeft: null,
    };
    const save1 = await call<{ logLength: number }>(ravi, 'PUT', `/v1/games/solo/${s.sessionId}`, {
      log: [{ guess: wrong, t: 500 }],
      elapsedMs: 500,
      from: 0,
      progress,
    });
    expect(save1.status).toBe(200);
    expect(save1.body.logLength).toBe(1);
    // Out of step (another device already saved more): 409 with the stored length.
    const stale = await call(ravi, 'PUT', `/v1/games/solo/${s.sessionId}`, {
      log: [{ guess: wrong, t: 600 }],
      elapsedMs: 600,
      from: 0,
    });
    expect(stale.status).toBe(409);
    // A whole-log save that is shorter than what is stored is refused too.
    const shorter = await call(ravi, 'PUT', `/v1/games/solo/${s.sessionId}`, {
      log: [],
      elapsedMs: 0,
    });
    expect(shorter.status).toBe(409);

    const list = (await call<UnfinishedGame[]>(ravi, 'GET', '/v1/games/solo')).body;
    expect(list[0]).toMatchObject({ sessionId: s.sessionId, game: 'numberguess', moves: 1 });
    expect(list[0]!.progress).toMatchObject({ pct: 12, stage: '1 of 8 tries' });
    const me = (await call<MyGames>(ravi, 'GET', '/v1/games/me')).body;
    expect(me.saved.map((x) => x.sessionId)).toContain(s.sessionId);

    // "Another device" loads the session with its log and finishes it.
    const again = (await call<SoloSession>(ravi, 'GET', `/v1/games/solo/${s.sessionId}`)).body;
    expect(again.log).toHaveLength(1);
    expect(again.progress?.pct).toBe(12);
    const done = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${s.sessionId}/finish`, {
      log: [...again.log, { guess: st.secret, t: 1500 }],
      elapsedMs: 1500,
    });
    expect(done.body.status).toBe('finished');
    // Finished games leave the Resume list and show in history.
    const after = (await call<UnfinishedGame[]>(ravi, 'GET', '/v1/games/solo')).body;
    expect(after.map((x) => x.sessionId)).not.toContain(s.sessionId);
    expect((await call<MyGames>(ravi, 'GET', '/v1/games/me')).body.history[0]).toMatchObject({
      game: 'numberguess',
    });
    // A finished game can't be saved over.
    expect(
      (await call(ravi, 'PUT', `/v1/games/solo/${s.sessionId}`, { log: [], elapsedMs: 0 })).status,
    ).toBe(409);
  });

  it('keeps several unfinished games; restart ends the old one and starts the same game again', async () => {
    const a = (await start(ravi, 'sudoku')).body;
    const b = (await start(ravi, 'mines', 'medium')).body;
    // A game opened but never played is not listed (nothing to resume).
    const before = (await call<UnfinishedGame[]>(ravi, 'GET', '/v1/games/solo')).body;
    expect(before.map((x) => x.sessionId)).not.toContain(a.sessionId);
    const move = (id: string) =>
      call(ravi, 'PUT', `/v1/games/solo/${id}`, { log: [{ t: 100 }], elapsedMs: 100, from: 0 });
    await move(a.sessionId);
    await move(b.sessionId);
    const list = (await call<UnfinishedGame[]>(ravi, 'GET', '/v1/games/solo')).body;
    expect(list.map((x) => x.sessionId)).toEqual(
      expect.arrayContaining([a.sessionId, b.sessionId]),
    );
    const clientId = uuidv7();
    const r = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${b.sessionId}/restart`, {
      clientId,
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ game: 'mines', difficulty: 'medium', status: 'playing' });
    expect(r.body.sessionId).not.toBe(b.sessionId);
    // Idempotent.
    const r2 = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${b.sessionId}/restart`, {
      clientId,
    });
    expect(r2.body.sessionId).toBe(r.body.sessionId);
    const old = (await call<SoloSession>(ravi, 'GET', `/v1/games/solo/${b.sessionId}`)).body;
    expect(old.status).toBe('abandoned');
    const ids = (await call<UnfinishedGame[]>(ravi, 'GET', '/v1/games/solo')).body.map(
      (x) => x.sessionId,
    );
    expect(ids).toContain(a.sessionId);
    expect(ids).not.toContain(b.sessionId);
    // The new game shows once it has a move.
    await move(r.body.sessionId);
    const after = (await call<UnfinishedGame[]>(ravi, 'GET', '/v1/games/solo')).body;
    expect(after.map((x) => x.sessionId)).toContain(r.body.sessionId);
  });
});

describe('rewards wallet', () => {
  it('records each credit once with how it was earned; balances add up', async () => {
    const sum = (await call<RewardsSummary>(ravi, 'GET', '/v1/rewards/summary')).body;
    expect(sum.lifetime).toBeGreaterThan(0);
    expect(sum.available).toBe(sum.lifetime - sum.redeemed);
    const game = sum.byCategory.find((c) => c.id === 'game')!;
    expect(game.points).toBeGreaterThan(0);
    const page = (await call<RewardTxnPage>(ravi, 'GET', '/v1/rewards/transactions?type=earned'))
      .body;
    const won = page.items.find((t) => t.title.startsWith('Won Number guess'));
    expect(won).toMatchObject({ type: 'earned', status: 'completed', category: 'game' });
    expect(won!.detail).toContain('server checked');
    const one = (await call(ravi, 'GET', `/v1/rewards/transactions/${won!.id}`)).body;
    expect(one).toMatchObject({ id: won!.id });
    // Pending: the unfinished sudoku is waiting to be finished.
    expect(sum.pendingItems.some((p) => p.id.startsWith('game:'))).toBe(true);
    expect(sum.pendingItems.find((p) => p.id.startsWith('game:'))!.reason).toContain('win');
    expect(sum.expiryNote).toContain('never expire');
  });

  it('redeem: refuses without enough points (nothing charged), then buys an item once', async () => {
    const fail = await call<RedeemResult>(ravi, 'POST', '/v1/rewards/unlock', {
      clientId: uuidv7(),
      item: 'frame-galaxy',
    });
    expect(fail.status).toBe(200);
    expect(fail.body.status).toBe('failed');
    expect(fail.body.txn.reason).toContain('Not enough SampCoins');
    // Give Ravi points (as if earned) to test spending.
    const db = mongo.db(h.dbName);
    await db
      .collection('reward_profiles')
      .updateOne({ userId: ravi.user.userId }, { $inc: { xp: 2000 } });
    const before = (await call<RewardsSummary>(ravi, 'GET', '/v1/rewards/summary')).body;
    const clientId = uuidv7();
    const ok = await call<RedeemResult>(ravi, 'POST', '/v1/rewards/unlock', {
      clientId,
      item: 'flair-star',
    });
    expect(ok.body.status).toBe('completed');
    expect(ok.body.available).toBe(before.available - 250);
    // Same clientId: no second charge.
    const dup = await call<RedeemResult>(ravi, 'POST', '/v1/rewards/unlock', {
      clientId,
      item: 'flair-star',
    });
    expect(dup.body.available).toBe(ok.body.available);
    // Owned now: a second purchase fails without charging; level unchanged by spending.
    const again = await call<RedeemResult>(ravi, 'POST', '/v1/rewards/unlock', {
      clientId: uuidv7(),
      item: 'flair-star',
    });
    expect(again.body.status).toBe('failed');
    expect(again.body.available).toBe(ok.body.available);
    const locker = (
      await call<{ items: { id: string; unlocked: boolean }[] }>(ravi, 'GET', '/v1/streaks/locker')
    ).body;
    expect(locker.items.find((i) => i.id === 'flair-star')?.unlocked).toBe(true);
    const after = (await call<RewardsSummary>(ravi, 'GET', '/v1/rewards/summary')).body;
    expect(after.lifetime).toBe(before.lifetime);
    expect(after.redeemed).toBe(before.redeemed + 250);
    const red = (await call<RewardTxnPage>(ravi, 'GET', '/v1/rewards/transactions?type=redeemed'))
      .body;
    expect(red.items.map((t) => t.status)).toEqual(expect.arrayContaining(['completed', 'failed']));
  });

  it('history: filters by what for and since when, and pages without losing a row', async () => {
    const list = async (q: string) =>
      (await call<RewardTxnPage>(ravi, 'GET', `/v1/rewards/transactions?${q}`)).body;
    const all = (await list('limit=100')).items;
    expect(all.length).toBeGreaterThan(2);
    const games = (await list('category=game&limit=100')).items;
    expect(games.length).toBeGreaterThan(0);
    expect(games.every((t) => t.category === 'game')).toBe(true);
    const day = all[0]!.day;
    expect((await list(`from=${day}&limit=100`)).items.every((t) => t.day >= day)).toBe(true);
    expect((await list('from=2999-01-01')).items).toEqual([]);
    // Everything at one moment: each row still comes exactly once.
    const db = mongo.db(h.dbName).collection('reward_ledger');
    const rows = await db.find({ userId: ravi.user.userId }).toArray();
    await db.updateMany({ userId: ravi.user.userId }, { $set: { at: new Date() } });
    const seen: string[] = [];
    for (let before = '', i = 0; i < 60; i++) {
      const page = await list(`limit=1${before ? `&before=${before}` : ''}`);
      seen.push(...page.items.map((t) => t.id));
      if (!page.next) break;
      before = page.next;
    }
    expect([...seen].sort()).toEqual(all.map((t) => t.id).sort());
    for (const r of rows) await db.updateOne({ _id: r._id }, { $set: { at: r.at } });
  });

  it('a freeze needs a running streak with room; it is added and charged once', async () => {
    const noStreak = await call<RedeemResult>(ravi, 'POST', '/v1/rewards/unlock', {
      clientId: uuidv7(),
      item: 'freeze',
      kind: 'status',
    });
    expect(noStreak.body.status).toBe('failed');
    // The games streak is running (a game was finished today).
    const ok = await call<RedeemResult>(ravi, 'POST', '/v1/rewards/unlock', {
      clientId: uuidv7(),
      item: 'freeze',
      kind: 'games',
    });
    expect(ok.body.status).toBe('completed');
    const db = mongo.db(h.dbName);
    const s = await db.collection('streaks').findOne({ userId: ravi.user.userId, kind: 'games' });
    expect(s?.freezes).toBe(1);
  });
});

describe('streak details', () => {
  it('check-in counts once a day; details and calendar days explain themselves', async () => {
    const c1 = (await call<{ counted: boolean }>(ravi, 'POST', '/v1/streaks/checkin')).body;
    const c2 = (await call<{ counted: boolean }>(ravi, 'POST', '/v1/streaks/checkin')).body;
    expect(c1.counted).toBe(true);
    expect(c2.counted).toBe(false);
    const d = (await call<StreakDetails>(ravi, 'GET', '/v1/streaks/details')).body;
    expect(d.login.current).toBe(1);
    expect(d.games.current).toBe(1);
    expect(d.weekly.current).toBe(1);
    expect(d.monthly.current).toBe(1);
    expect(d.longest.days).toBeGreaterThanOrEqual(1);
    expect(d.longest.day).toBe(d.today);
    // The restarted game ended the run of games finished in a row.
    expect(d.completion).toMatchObject({ current: 0, longest: 1 });
    expect(d.activeDays).toContain(d.today);
    const games = d.milestones.filter((m) => m.kind === 'games');
    expect(games[0]).toMatchObject({ days: 3, state: 'active', remaining: 2 });
    expect(games[1]!.state).toBe('upcoming');
    expect(games[games.length - 1]!.state).toBe('locked');
    const day = (await call<DayDetail>(ravi, 'GET', `/v1/streaks/days/${d.today}`)).body;
    expect(day.kinds.find((k) => k.kind === 'games')?.state).toBe('done');
    expect(day.kinds.find((k) => k.kind === 'login')?.state).toBe('done');
    expect(day.transactions.length).toBeGreaterThan(0);
    expect((await call(ravi, 'GET', '/v1/streaks/days/nope')).status).toBe(400);
  });
});
