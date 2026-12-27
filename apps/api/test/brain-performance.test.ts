import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type PerfBoardResponse,
  type PerformanceOverview,
  type Session,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let client: MongoClient;
let db: Db;
let owner: Session;
let ravi: Session;
let meera: Session;
let tenantId: string;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });

/** Verified arena score rows, as the games hub writes them after replaying a brain- game. */
async function seed(s: Session, n: number, p: Record<string, unknown>) {
  const now = Date.now();
  await db.collection('game_scores').insertMany(
    Array.from({ length: n }, (_, i) => ({
      _id: uuidv7(),
      tenantId,
      userId: s.user.userId,
      sourceId: uuidv7(),
      game: 'brain-quickcalc',
      mode: 'solo',
      difficulty: 'hard',
      score: 100,
      won: true,
      draw: false,
      lost: false,
      points: 50,
      team: null,
      daily: null,
      with: [],
      summary: '',
      perfect: false,
      hidden: false,
      right: 10,
      wrong: 1,
      stats: {},
      elapsedMs: 60_000,
      at: new Date(now - i * 3_600_000),
      ...p,
    })) as never[],
  );
}

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  tenantId = owner.tenant.tenantId;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  meera = await inviteAndLogin(h, owner, t.slug, 'Meera Iyer');
  client = await MongoClient.connect(h.mongoUrl);
  db = client.db(h.dbName);
  await db.collection('users').updateMany(
    { tenantId, _id: { $in: [ravi.user.userId, meera.user.userId] } as never },
    {
      $set: { department: 'Research' },
    },
  );
});
afterAll(async () => {
  await client?.close();
  await h.close();
});

describe('brain performance center', () => {
  it('builds my dashboard from verified runs only, with the disclaimer', async () => {
    await seed(ravi, 6, {});
    await seed(ravi, 4, { game: 'brain-typing', stats: { wpm: 58 }, right: 50 });
    const me = (await call<any>(ravi, 'GET', '/v1/brain/performance/me')).body;
    expect(me.snapshot.categories).toHaveLength(7);
    expect(me.snapshot.index).toBeGreaterThan(0);
    expect(me.snapshot.iqStyle).toBeGreaterThanOrEqual(70);
    expect(me.snapshot.totals.runs).toBe(10);
    expect(me.disclaimer).toContain('not a clinical');
    expect(me.progress.skills).toHaveLength(8);
    expect(me.progress.xp).toBeGreaterThan(0);
    expect(me.progress.strongest).toBeTruthy();
    expect(me.prefs.leaderboard).toBe('off');
    expect(me.history.length).toBe(1);
  });

  it('counts each verified run once in Brain XP, also when two reads overlap', async () => {
    const xp = async () =>
      (await call<any>(ravi, 'GET', '/v1/brain/performance/me')).body.progress.xp as number;
    const first = await xp();
    expect(await xp()).toBe(first);
    await seed(ravi, 1, { at: new Date(Date.now() + 500) });
    const [a, b] = await Promise.all([xp(), xp()]);
    expect(a).toBe(b);
    expect(await xp()).toBe(a);
  });

  it('shows one dashboard for all games and the arena, with my own numbers', async () => {
    await seed(meera, 3, { game: 'merge', points: 5, score: 900, elapsedMs: 600_000 });
    await seed(meera, 2, {});
    const o = (await call<PerformanceOverview>(meera, 'GET', '/v1/brain/performance/overview'))
      .body;
    expect(o.totals).toMatchObject({ games: 5, brainGames: 2, wins: 5, points: 115 });
    expect(o.totals.hours).toBeCloseTo(0.5, 0);
    expect(o.weekly).toHaveLength(8);
    expect(o.weekly.reduce((n, w) => n + w.games, 0)).toBe(5);
    expect(o.records[0]).toMatchObject({ game: 'merge', bestScore: 900, played: 3 });
    expect(o.people.kind).toBe('colleagues');
    expect(o.people.rows.find((r) => r.me)?.points).toBe(115);
    const none = (await call<PerformanceOverview>(owner, 'GET', '/v1/brain/performance/overview'))
      .body;
    expect(none.totals).toMatchObject({ games: 0, hours: 0 });
    expect(none.progress).toMatchObject({ xp: 0, strongest: null, level: { level: 1 } });
    await db.collection('game_scores').deleteMany({ userId: meera.user.userId as never });
  });

  it('there is no way to post a score', async () => {
    const r = await call(ravi, 'POST', '/v1/brain/performance/me', { index: 100 });
    expect([404, 405]).toContain(r.status);
  });

  it('leaderboards are opt-in: nobody shows until they choose to', async () => {
    await seed(meera, 8, { right: 14, wrong: 0, difficulty: 'impossible' });
    await call(meera, 'GET', '/v1/brain/performance/me');
    let b = (await call<PerfBoardResponse>(ravi, 'GET', '/v1/brain/performance/leaderboard')).body;
    expect(b.entries).toHaveLength(0);
    expect(b.mine.optedIn).toBe(false);
    expect(b.mine.rank).toBe(1); // only Ravi sees his own place

    await call(meera, 'PUT', '/v1/brain/performance/prefs', { leaderboard: 'org' });
    await call(ravi, 'PUT', '/v1/brain/performance/prefs', { leaderboard: 'department' });
    b = (await call<PerfBoardResponse>(ravi, 'GET', '/v1/brain/performance/leaderboard')).body;
    // Org board: only Meera opted in that wide.
    expect(b.entries.map((e) => e.name)).toEqual(['Meera Iyer']);
    b = (
      await call<PerfBoardResponse>(
        ravi,
        'GET',
        '/v1/brain/performance/leaderboard?scope=department',
      )
    ).body;
    // Ravi plays two categories, so his index isn't capped by coverage as much as Meera's.
    expect(b.entries.map((e) => e.name)).toEqual(['Ravi Kumar', 'Meera Iyer']);
    expect(b.entries[0]!.me).toBe(true);
    expect(b.entries[0]!.department).toBe('Research');
    expect(b.departments).toContain('Research');
    b = (
      await call<PerfBoardResponse>(ravi, 'GET', '/v1/brain/performance/leaderboard?board=typing')
    ).body;
    expect(b.entries).toHaveLength(0); // Meera has no typing score
  });

  it('only the owner changes rules; levels must climb; changes are versioned', async () => {
    expect((await call(ravi, 'GET', '/v1/brain/performance/settings')).status).toBe(403);
    expect((await call(ravi, 'PUT', '/v1/brain/performance/settings', {})).status).toBe(403);
    const cur = (await call<any>(owner, 'GET', '/v1/brain/performance/settings')).body;
    expect(cur.version).toBe(0);
    const bad = structuredClone(cur.settings);
    bad.levels.expert.minIndex = 10;
    expect((await call(owner, 'PUT', '/v1/brain/performance/settings', bad)).status).toBe(400);
    const next = {
      ...cur.settings,
      leaderboard: 'department',
      timers: { ...cur.settings.timers, hard: 45 },
    };
    const saved = (await call<any>(owner, 'PUT', '/v1/brain/performance/settings', next)).body;
    expect(saved.version).toBe(1);
    // Meera's org opt-in is capped to the department board now.
    const b = (
      await call<PerfBoardResponse>(meera, 'GET', '/v1/brain/performance/leaderboard?scope=org')
    ).body;
    expect(b.scope).toBe('department');
    const me = (await call<any>(ravi, 'GET', '/v1/brain/performance/me')).body;
    expect(me.rules.timers.hard).toBe(45);
  });

  it('reports are aggregate, hide small groups, and members cannot read them', async () => {
    expect((await call(ravi, 'GET', '/v1/brain/performance/report')).status).toBe(403);
    const r = (await call<any>(owner, 'GET', '/v1/brain/performance/report')).body;
    expect(r.participation.playing).toBe(2);
    expect(r.departments).toHaveLength(0); // 2 people < minimum group of 5
    expect(r.hiddenSmallGroups).toBe(2);
    expect(r.individuals).toHaveLength(0);
    const res = await fetch(`${h.url}/v1/brain/performance/report/export`, {
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('not a clinical');
  });

  it('leaderboard picks up games played since a snapshot', async () => {
    const before = (
      await call<PerfBoardResponse>(
        ravi,
        'GET',
        '/v1/brain/performance/leaderboard?scope=department',
      )
    ).body.entries.find((e) => e.name === 'Meera Iyer')!;
    await seed(meera, 3, { game: 'brain-flag-quiz', right: 12, wrong: 0 });
    const after = (
      await call<PerfBoardResponse>(
        ravi,
        'GET',
        '/v1/brain/performance/leaderboard?scope=department',
      )
    ).body.entries.find((e) => e.name === 'Meera Iyer')!;
    expect(after.games).toBe(before.games + 3);
  });

  it('tracking off: games played during the pause never count', async () => {
    // The Brain XP test adds a run half a second ahead: let it pass, or it may land in the pause.
    await new Promise((r) => setTimeout(r, 600));
    const runs = (await call<any>(ravi, 'GET', '/v1/brain/performance/me')).body.snapshot.totals
      .runs as number;
    const cur = (await call<any>(owner, 'GET', '/v1/brain/performance/settings')).body;
    await call(owner, 'PUT', '/v1/brain/performance/settings', { ...cur.settings, enabled: false });
    await seed(ravi, 5, { at: new Date(Date.now() + 100) });
    await new Promise((r) => setTimeout(r, 300));
    let me = (await call<any>(ravi, 'GET', '/v1/brain/performance/me')).body;
    expect(me.rules.enabled).toBe(false);
    expect(me.snapshot.totals.runs).toBe(runs);
    await call(owner, 'PUT', '/v1/brain/performance/settings', { ...cur.settings, enabled: true });
    me = (await call<any>(ravi, 'GET', '/v1/brain/performance/me')).body;
    expect(me.snapshot.totals.runs).toBe(runs);
  });
});
