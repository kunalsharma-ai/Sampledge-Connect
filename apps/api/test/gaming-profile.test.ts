import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  PLAYER_ID,
  gamerNameKey,
  type GameShare,
  type GamingNameCheck,
  type GamingProfile,
  type MatchLog,
  type GamingProgress,
  type MyGamingProfile,
  type PlayerBoard,
  type RankSettingsView,
  type Session,
} from '@sampledge/contracts';
import { gamingIdentitiesMigration } from '../src/database/migrations/217-gaming-identities.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { CompetitionService } from '../src/games-hub/competition.service.js';
import { PlayerRanksService } from '../src/games-hub/player-ranks.service.js';
import { REDIS } from '../src/redis/redis.module.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** My Gaming Profile (docs/gaming-profile.md): the name, the Player ID, the card, the boards. */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
let h: Harness;
let tenantId = '';
const people: Session[] = [];
/** Somebody in another workspace. */
let far: Session;
const call = <T = unknown>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const get = async <T>(s: Session, path: string) => (await call<T>(s, 'GET', path)).body;
const profile = (s: Session) => get<MyGamingProfile>(s, '/v1/games/match/me');
const name = (s: Session, n: string | null) => call(s, 'PUT', '/v1/games/me/name', { name: n });
const check = (s: Session, n: string) =>
  get<GamingNameCheck>(s, `/v1/games/match/me/name?name=${encodeURIComponent(n)}`);
const board = (s: Session, q: string) => get<PlayerBoard>(s, `/v1/games/match/boards?board=${q}`);
const id = (s: Session) => s.user.userId;
const db = () => h.app.get(TenantDb).for(tenantId);
const raw = () => h.app.get(TenantDb).raw;
const names = async (x: Partial<RankSettingsView['settings']['names']>) => {
  const path = '/v1/panel-network/admin/benefits/ranks';
  const { settings } = (await api<RankSettingsView>(h, 'GET', path, { token: MADP })).body;
  const r = await api(h, 'PUT', path, {
    token: MADP,
    body: {
      settings: { ...settings, names: { ...settings.names, ...x } },
      note: 'Demo: name rules',
    },
  });
  expect(r.status).toBe(200);
};

let n = 0;
async function score(s: Session, over: Record<string, unknown> = {}) {
  await db().game_scores.insertOne({
    userId: id(s),
    game: 'chess',
    mode: 'computer',
    difficulty: 'hard',
    score: 100,
    won: true,
    draw: false,
    points: 20,
    team: null,
    daily: null,
    with: [],
    sourceId: `demo-run-${++n}`,
    summary: '',
    perfect: false,
    hidden: false,
    at: new Date(Date.now() - 60_000 + n * 100),
    right: 60,
    wrong: 0,
    elapsedMs: 60_000,
    ...over,
  } as never);
}
async function rated(winner: Session, loser: Session, times: number) {
  for (let i = 0; i < times; i++) {
    const room = `demo-room-${++n}`;
    await h.app
      .get(CompetitionService)
      .rateMatch(tenantId, 'chess', room, [id(winner), id(loser)], 1);
    await h.app.get(PlayerRanksService).matchRated(tenantId, [id(winner), id(loser)]);
  }
}

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  const t = await registerTenant(h);
  tenantId = t.session.tenant.tenantId;
  for (const who of ['Asha Demo', 'Bilal Demo', 'Chitra Demo'])
    people.push(await inviteAndLogin(h, t.session, t.slug, who));
  far = (await registerTenant(h)).session;
});
beforeEach(async () => {
  // Boards are kept for a minute, and names may be set ten times an hour.
  const redis = h.app.get(REDIS);
  const keys = [...(await redis.keys('*gboard:*')), ...(await redis.keys('*game_name*'))];
  if (keys.length) await redis.del(...keys);
});
afterAll(async () => {
  await h.close();
});

describe('the name', () => {
  it('belongs to one person in all of SampConnect, however it is written', async () => {
    expect((await name(people[0]!, 'ShadowKnight')).status).toBe(200);
    for (const [who, like] of [
      [people[1]!, 'shadow knight'],
      [far, 'SHADOW_KN1GHT'],
    ] as const) {
      const c = await check(who, like);
      expect(c).toMatchObject({ free: false, problem: expect.stringMatching(/already plays/) });
      expect(c.ideas.length).toBeGreaterThan(0);
      for (const i of c.ideas) expect((await check(who, i)).free).toBe(true);
      expect((await name(who, like)).status).toBe(409);
    }
    // Their own, only written differently: free, and no change used up.
    expect((await check(people[0]!, 'Shadow Knight')).free).toBe(true);
    expect((await name(people[0]!, 'Shadow Knight')).status).toBe(200);
    expect((await profile(people[0]!)).name).toMatchObject({ own: 'Shadow Knight', left: 2 });
  });

  it('two people asking at once: one gets it', async () => {
    const r = await Promise.all([name(people[1]!, 'NovaFox'), name(far, 'nova fox')]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
  });

  it('refuses names that pretend or insult, and words MADP blocked', async () => {
    await names({ blocked: ['DemoBrand'] });
    for (const bad of ['Admin', 'SampConnect Team', 'demo brand fan', 'Shаdow'])
      expect(await check(people[2]!, bad)).toMatchObject({ free: false, ideas: expect.anything() });
    expect((await name(people[2]!, 'demo brand fan')).status).toBe(400);
  });

  it('can be changed so often, and an old name is kept a while', async () => {
    const [me] = people as [Session];
    expect((await name(me, 'Iron Comet')).status).toBe(200);
    expect((await check(people[2]!, 'ShadowKnight')).free).toBe(false); // held
    expect((await name(me, 'Steel Comet')).status).toBe(200);
    const no = await name(me, 'Gold Comet');
    expect(no.status).toBe(409);
    expect(JSON.stringify(no.body)).toContain('2 times in 30 days');
    const s = (await profile(me)).name;
    expect(s).toMatchObject({ own: 'Steel Comet', left: 0 });
    expect(new Date(s.nextAt!).getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    // MADP allows more: at once.
    await names({ changes: 3 });
    expect((await name(me, 'ShadowKnight')).status).toBe(200); // back to the one held for them
    await db().gaming_identities.updateOne(
      { userId: id(me) },
      { $set: { held: [{ key: 'ironcomet', until: new Date(Date.now() - 1000) }] } },
    );
    expect((await check(people[2]!, 'Iron Comet')).free).toBe(true);
  });

  it('leaves everything as it was when it can’t be saved', async () => {
    const who = people[2]!;
    // A row that shows the name without owning it, as before the migration.
    await db().game_prefs.updateOne(
      { userId: 'demo-old' },
      { $set: { gamerName: 'Old Star', gamerKey: gamerNameKey('Old Star') } },
      { upsert: true },
    );
    expect((await name(who, 'Old Star')).status).toBe(409);
    expect((await profile(who)).name).toMatchObject({ own: null });
    const d = await db().gaming_identities.findOne({ userId: id(who) });
    expect(d?.key).toBeUndefined();
    expect(d?.namedAt).toBeUndefined();
  });

  it('the migration gives a name twice taken to the first, and tells the other', async () => {
    const all = raw().collection('gaming_identities');
    for (const [i, t] of ['demo-t1', 'demo-t2'].entries())
      await raw()
        .collection('game_prefs')
        .insertOne({
          _id: `0000-demo-${i}`,
          tenantId: t,
          userId: `demo-u${i}`,
          gamerName: 'Twin Star',
          gamerKey: 'twinstar',
        } as never);
    for (let i = 0; i < 2; i++) await gamingIdentitiesMigration.up(raw());
    const rows = await all
      .find({ userId: /^demo-u/ })
      .sort({ userId: 1 })
      .toArray();
    expect(rows.map((r) => r.key ?? null)).toEqual(['twinstar', null]);
    for (const r of rows) expect(r.playerId).toMatch(PLAYER_ID);
  });
});

describe('the profile', () => {
  it('keeps one Player ID for good and counts Games and Brain Arena apart', async () => {
    const me = people[0]!;
    const before = await profile(me);
    expect(before.card.playerId).toMatch(PLAYER_ID);
    await score(me);
    await score(me);
    await score(me, { won: false, lost: true, points: 0 });
    await score(me);
    await score(me, { game: 'brain-digits', score: 900, points: 45 });
    const p = await profile(me);
    expect(p.card.playerId).toBe(before.card.playerId);
    expect(p.games).toMatchObject({
      played: 4,
      wins: 3,
      losses: 1,
      winRate: 75,
      run: 1,
      bestRun: 2,
    });
    expect(p.brain).toMatchObject({ played: 1, wins: 1, run: 1, best: { game: 'brain-digits' } });
    expect(p.games.games.map((g) => g.game)).toEqual(['chess']);
    expect(p.sections).toEqual(['games', 'brain']);
    expect(p.card.coins).toEqual(expect.any(Number));
  });

  it('lists every finished game, by section and page', async () => {
    const me = people[1]!;
    for (let i = 0; i < 35; i++) await score(me);
    await score(me, { game: 'brain-digits' });
    const first = await get<MatchLog>(me, '/v1/games/match/me/log?section=games');
    expect(first.rows).toHaveLength(30);
    const rest = await get<MatchLog>(
      me,
      `/v1/games/match/me/log?section=games&before=${encodeURIComponent(first.next!)}`,
    );
    expect(rest).toMatchObject({ next: null });
    expect(new Set([...first.rows, ...rest.rows].map((r) => r.id)).size).toBe(35);
    expect((await get<MatchLog>(me, '/v1/games/match/me/log?section=brain')).rows).toHaveLength(1);
  });
});

describe('boards and other people', () => {
  it('rank by results, show my place, and never by SampCoins held', async () => {
    const [a, b, c] = people as [Session, Session, Session];
    await rated(a, b, 4);
    await db().reward_profiles.updateOne({ userId: id(c) }, { $set: { xp: 1_000_000 } });
    for (const q of ['games', 'game&game=chess', 'overall']) {
      const r = await board(b, q);
      expect(r.rows[0]).toMatchObject({ place: 1, name: 'ShadowKnight', me: false });
      expect(r.rows[0]!.key).toMatch(/^p[a-f0-9]{31}$/);
      expect(JSON.stringify(r)).not.toContain(id(a));
      expect(JSON.stringify(r)).not.toContain('Asha');
    }
    const week = await board(b, 'week');
    expect(week.rows.map((r) => r.me)).toEqual([true, false]);
    expect(week.rows).toHaveLength(2); // not the one who only holds many
    expect((await call(b, 'GET', '/v1/games/match/boards?board=richest')).status).toBe(400);
  });

  it('count one half, one arena, one game or everything, by week and for all time', async () => {
    const [a, b] = people as [Session, Session];
    const old = new Date(Date.now() - 100 * 86_400_000);
    await score(a, { game: 'brain-quickcalc', points: 500, at: old });
    await score(a, { game: 'sudoku', points: 70 });
    const mine = async (q: string) => (await board(a, q)).rows.find((r) => r.me)?.value ?? 0;
    const [all, games, brain] = await Promise.all(
      ['all', 'games', 'brain'].map((s) => mine(`ever&scope=${s}`)),
    );
    expect(all).toBe(games! + brain!);
    expect(await mine('ever&scope=math')).toBe(500);
    expect(await mine('week&scope=math')).toBe(0);
    expect(await mine('week&scope=game&game=sudoku')).toBe(70);
    expect((await board(b, 'ever&scope=math')).rows[0]!.badge).toMatchObject({ system: 'brain' });
    expect((await call(b, 'GET', '/v1/games/match/boards?board=week&scope=x')).status).toBe(400);
  });

  it('shows my weeks in one half, matches against people apart from the rest', async () => {
    const c = people[2]!;
    await score(c);
    await score(c, { mode: 'two' });
    await score(c, { mode: 'two', won: false, lost: true });
    await score(c, { mode: 'two', won: false, outcome: 'left' });
    await score(c, { game: 'brain-quickcalc' });
    const get12 = (s: string) => get<GamingProgress>(c, `/v1/games/match/me/progress?section=${s}`);
    const g = await get12('games');
    expect(g.weeks).toHaveLength(12);
    expect(g.weeks.at(-1)).toMatchObject({ finished: 3, won: 1, lost: 1, drawn: 0 });
    expect(g.kinds).toEqual([expect.objectContaining({ finished: 3, won: 2 })]);
    expect((await get12('brain')).kinds.map((k) => k.id)).toEqual(['math']);
    expect((await call(c, 'GET', '/v1/games/match/me/progress?section=all')).status).toBe(400);
  });

  it('show SampCoins and badges of others only when they want it', async () => {
    const [a, b] = people as [Session, Session];
    const open = async () => {
      const key = (await board(b, 'games')).rows[0]!.key!;
      return get<GamingProfile>(b, `/v1/games/match/profile/${key}`);
    };
    expect((await open()).card).toMatchObject({ playerId: expect.any(String), coins: null });
    const card = { look: 'royal', coins: true, achievements: false };
    expect((await call(a, 'POST', '/v1/games/match/me/card', card)).status).toBe(200);
    expect((await open()).card).toMatchObject({
      look: 'royal',
      coins: expect.any(Number),
      achievements: null,
    });
    expect((await call(a, 'POST', '/v1/games/match/me/card', { look: 'x' })).status).toBe(400);

    const share = (await call<GameShare>(a, 'POST', '/v1/games/shares', { kind: 'player' })).body;
    expect(share.card.facts.map((f) => f.label)).toContain('SampCoins');
    expect(share.card.facts.map((f) => f.label)).not.toContain('Achievements');
    expect(share.card.name).toBe('ShadowKnight');
  });

  it('leave out who took themselves off the boards', async () => {
    const [a, b] = people as [Session, Session];
    const { body } = await call<{ prefs: object }>(a, 'GET', '/v1/games/me');
    const off = await call(a, 'PUT', '/v1/games/me/prefs', { ...body.prefs, leaderboards: false });
    expect(off.status).toBe(200);
    expect((await board(b, 'games')).rows.some((r) => r.name === 'ShadowKnight')).toBe(false);
    expect(await board(a, 'games')).toMatchObject({ hidden: true, me: null });
    expect((await profile(a)).offBoards).toBe(true);
  });
});
