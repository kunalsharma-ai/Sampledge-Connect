import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Redis } from 'ioredis';
import {
  SAM_TERMS_VERSION,
  type NotificationPage,
  type PanelLaunchTicket,
  type PanelPersonInput,
  type RankingBoard,
  type RankingCard,
  type RankingDaily,
  type RankingFollowed,
  type RankingGrowth,
  type RankingHome,
  type RankingLeague,
  type Session,
  type SpherePage,
  type StreakLeaderboard,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { REDIS } from '../src/redis/redis.module.js';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/** Rankings (docs/rankings.md) among members of MADP's panels and inside a company. */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
let h: Harness;
let db: TenantDb;
let redis: Redis;
let key = '';
let net = '';
/** ana and ben are connected. cai is a stranger to both; kid a teen MADP let in. */
let ana: Session, ben: Session, cai: Session, dev: Session, kid: Session;
let acme: Session, ravi: Session, mia: Session;

type Err = { error?: { message: string } };
const as = <T = Err>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/${path}`, { token: s.accessToken, body });
const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const board = async (s: Session, q = '') => {
  const r = await as<RankingBoard>(s, 'GET', `rankings/board?${q}`);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
/** Boards are kept for half a minute. */
const fresh = async () => {
  const keys = await redis.keys('*rank:*');
  if (keys.length) await redis.del(...keys);
};
const today = () => new Date().toISOString().slice(0, 10);
const weekAgo = () => new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
const points = (t: string, userId: string, xp: number, day = today()) =>
  db
    .for(t)
    .activity_days.updateOne(
      { userId, day },
      { $set: { xp }, $setOnInsert: { counts: {} } },
      { upsert: true },
    );
let n = 0;
const score = (t: string, userId: string, game: string, pts: number, over = {}) =>
  db.for(t).game_scores.insertOne({
    userId,
    game,
    mode: 'solo',
    difficulty: 'medium',
    score: pts,
    won: true,
    draw: false,
    points: pts,
    team: null,
    daily: null,
    with: [],
    sourceId: `demo-${++n}`,
    summary: '',
    perfect: false,
    hidden: false,
    at: new Date(),
    ...over,
  } as never);

const person = (id: string, over: Partial<PanelPersonInput> = {}): PanelPersonInput => ({
  personId: `demo-${id}`,
  displayName: `Demo Secret${id}`,
  audience: 'adult',
  accounts: [{ panel: 'mho', externalUserId: `demo-mho-${id}` }],
  noticeAt: new Date(Date.now() - 20 * DAY).toISOString(),
  ...over,
});
const open = async (id: string): Promise<Session> => {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: {
      externalUserId: `demo-mho-${id}`,
      terms: { version: SAM_TERMS_VERSION, acceptedAt: '2026-12-29T00:00:00.000Z' },
    },
  });
  expect(t.status, JSON.stringify(t.body)).toBe(200);
  const s = await api<Session>(h, 'POST', '/v1/auth/launch/exchange', {
    body: { code: t.body.code, device: device('Browser') },
  });
  expect(s.status, JSON.stringify(s.body)).toBe(200);
  return s.body;
};

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  db = h.app.get(TenantDb);
  redis = h.app.get(REDIS);
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/mho', {
    name: 'MHO',
    origins: ['https://mho.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/mho/key')).body.key;
  const kidPerson = person('kid', {
    audience: 'teen',
    teenAccess: true,
    guardianConsentAt: new Date(Date.now() - 20 * DAY).toISOString(),
  });
  const made = await admin('POST', 'people', {
    people: [person('ana'), person('ben'), person('cai'), person('dev'), kidPerson],
  });
  expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
  [ana, ben, cai, dev, kid] = [
    await open('ana'),
    await open('ben'),
    await open('cai'),
    await open('dev'),
    await open('kid'),
  ] as [Session, Session, Session, Session, Session];
  net = ana.tenant.tenantId;
  for (const [a, b] of [
    [ana, ben],
    [ben, ana],
  ] as const)
    await db.for(net).network_connections.insertOne({
      userId: a.user.userId,
      otherUserId: b.user.userId,
      circle: 'friends',
      connectedAt: new Date(),
    });
  const a = await registerTenant(h, 'Ranks Research');
  acme = a.session;
  ravi = await inviteAndLogin(h, acme, a.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, acme, a.slug, 'Mia Demo');
  await points(net, ana.user.userId, 50);
  await points(net, ben.user.userId, 80);
  await points(net, cai.user.userId, 120);
  await points(net, dev.user.userId, 50);
  await points(net, kid.user.userId, 900);
}, 120_000);
afterAll(async () => h?.close());
beforeEach(fresh);

describe('a board', () => {
  it('ranks everybody, with the same place for equal scores, and never a teen', async () => {
    const b = await board(ana);
    expect(b.rows.map((r) => [r.rank, r.score])).toEqual([
      [1, 120],
      [2, 80],
      [3, 50],
      [3, 50],
    ]);
    expect(b.me).toMatchObject({ rank: 3, score: 50, me: true });
    expect(b.next).toEqual({ rank: 2, gap: 30 });
    expect((await board(cai)).next).toBeNull();
    expect((await as(kid, 'GET', 'rankings/board')).status).toBeGreaterThanOrEqual(400);
  });

  it('shows strangers as players and connections by name', async () => {
    const r = await as<RankingBoard>(ana, 'GET', 'rankings/board');
    const text = JSON.stringify(r.body);
    expect(text).not.toContain('Secretcai');
    expect(text).not.toContain(cai.user.userId);
    expect(text).not.toMatch(/mho|panel/i);
    const [first, second] = r.body.rows;
    expect(first).toMatchObject({ known: false, avatarUrl: null });
    expect(first!.avatar?.emoji).toBeTruthy();
    expect(second).toMatchObject({ known: true, id: ben.user.userId, name: 'Demo Secretben' });
    // Two viewers can't find out that they see the same person.
    const other = (await board(dev)).rows[0]!;
    expect(other.id).not.toBe(first!.id);
    expect(other.name).toBe(first!.name);
  });

  it('shows the real name to everybody only when its owner switched that on', async () => {
    expect((await as(cai, 'PUT', 'rankings/prefs', { realName: true })).status).toBe(200);
    await fresh();
    expect((await board(ana)).rows[0]).toMatchObject({ known: true, name: 'Demo Secretcai' });
    await as(cai, 'PUT', 'rankings/prefs', { realName: false });
    await fresh();
    expect((await board(ana)).rows[0]!.known).toBe(false);
  });

  it('one switch takes somebody off every board, and back', async () => {
    const off = await as<{ show: boolean }>(cai, 'PUT', 'rankings/prefs', { show: false });
    expect(off.body.show).toBe(false);
    await fresh();
    expect((await board(ana)).rows[0]!.score).toBe(80);
    const mine = await board(cai);
    expect(mine).toMatchObject({ hidden: true, me: null });
    const on = await as<{ show: boolean }>(cai, 'PUT', 'rankings/prefs', { show: true });
    expect(on.body.show).toBe(true);
    await fresh();
    expect((await board(ana)).rows[0]!.score).toBe(120);
  });

  it('only connections, in the connections circle', async () => {
    const b = await board(ana, 'circle=connections');
    expect(b.rows.map((r) => r.name)).toEqual(['Demo Secretben', 'Demo Secretana']);
    expect(b.next).toEqual({ rank: 1, gap: 30 });
  });

  it('the country board has only those who said yes', async () => {
    for (const s of [ana, ben, cai])
      await db
        .for(net)
        .network_profiles.updateOne(
          { userId: s.user.userId },
          { $set: { 'discovery.country': 'IN' } as never },
        );
    expect((await board(ana, 'circle=country')).rows).toEqual([]);
    await as(cai, 'PUT', 'rankings/prefs', { country: true });
    await fresh();
    const b = await board(ana, 'circle=country');
    expect(b.country).toBe('IN');
    expect(b.rows).toHaveLength(1);
  });

  it('blocked people never see each other', async () => {
    await db.for(net).network_blocks.insertOne({
      userId: cai.user.userId,
      blockedUserId: ana.user.userId,
      createdAt: new Date(),
    } as never);
    const rows = (await board(ana)).rows;
    expect(rows.some((r) => r.score === 120)).toBe(false);
    expect((await board(cai)).rows.some((r) => r.name === 'Demo Secretana')).toBe(false);
    await db.for(net).network_blocks.deleteMany({});
  });

  it('Games and Brain Arena each have their own, also per game', async () => {
    await score(net, ana.user.userId, 'snake', 30);
    await score(net, ana.user.userId, 'brain-typing', 10);
    await score(net, ben.user.userId, 'brain-typing', 40);
    await score(net, ben.user.userId, 'brain-typing', 25);
    // The puzzles are Brain Arena's (docs/gaming-center.md).
    await score(net, ana.user.userId, 'sudoku', 5);
    await fresh();
    expect((await board(ana, 'board=games')).rows.map((r) => r.score)).toEqual([30]);
    expect((await board(ana, 'board=brain')).rows.map((r) => r.score)).toEqual([65, 15]);
    // One arena game: the best score.
    const one = await board(ana, 'board=brain&game=brain-typing');
    expect(one.rows.map((r) => r.score)).toEqual([40, 10]);
    expect((await as(ana, 'GET', 'rankings/board?board=games&game=brain-typing')).status).toBe(404);
  });

  it('most improved compares with the week before', async () => {
    await points(net, ana.user.userId, 20, weekAgo());
    await points(net, cai.user.userId, 115, weekAgo());
    await fresh();
    const b = await board(ana, 'improved=true');
    expect(b.rows.map((r) => r.score)).toEqual([30, 5]);
  });

  it('gives the card on top of a section', async () => {
    const r = await as<RankingCard>(ana, 'GET', 'rankings/card?board=overall');
    expect(r.body).toMatchObject({ board: 'overall', period: 'week', me: { rank: 3, score: 50 } });
    expect(r.body.top).toHaveLength(3);
  });
});

describe('streak boards and the feed', () => {
  it('follow the same rule for names', async () => {
    for (const s of [ana, ben, cai]) await redis.zadd('slb:xp:all', 100, `${net}:${s.user.userId}`);
    const r = await as<StreakLeaderboard>(
      ana,
      'GET',
      'streaks/leaderboard?board=xp&period=all&circle=everyone',
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const text = JSON.stringify(r.body);
    expect(text).toContain('Demo Secretben');
    expect(text).not.toContain('Secretcai');
    expect(text).not.toContain(cai.user.userId);
    const stranger = r.body.rows.find((x) => /^p[a-f0-9]{31}$/.test(x.userId))!;
    // The id opens their achievements, still as a player.
    const p = await as<{ person: { name: string } }>(
      ana,
      'GET',
      `streaks/sphere/people/${stranger.userId}`,
    );
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body.person.name).toBe(stranger.name);
    // A real name does not find a player.
    const q = await as<StreakLeaderboard>(
      ana,
      'GET',
      'streaks/leaderboard?board=xp&period=all&circle=everyone&q=Secretcai',
    );
    expect(q.body.rows).toEqual([]);
    const feed = await as<SpherePage>(ana, 'GET', 'streaks/sphere');
    expect(JSON.stringify(feed.body)).not.toContain('Secretcai');
  });
});

describe('growth', () => {
  it('opens from a board and shows places and weeks, without who it is', async () => {
    const id = (await board(ana)).rows[0]!.id;
    const g = await as<RankingGrowth>(ana, 'GET', `rankings/people/${id}`);
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    expect(JSON.stringify(g.body)).not.toContain('Secretcai');
    expect(g.body.weeks).toHaveLength(8);
    expect(g.body.weeks.at(-1)).toMatchObject({ points: 120, mine: 50 });
    expect(g.body.places.find((p) => p.board === 'overall')).toMatchObject({ rank: 1 });
    expect(g.body.mayChallenge).toBe(false);
    // Somebody else's id for them, or the account id, opens nothing.
    expect((await as(dev, 'GET', `rankings/people/${id}`)).status).toBe(404);
    expect((await as(ana, 'GET', `rankings/people/${cai.user.userId}`)).status).toBe(404);
    const friend = await as<RankingGrowth>(ana, 'GET', `rankings/people/${ben.user.userId}`);
    expect(friend.body.mayChallenge).toBe(true);
  });

  it('can be followed', async () => {
    const id = (await board(ana)).rows[0]!.id;
    expect((await as(ana, 'PUT', `rankings/people/${id}/follow`, { on: true })).status).toBe(200);
    const f = await as<RankingFollowed>(ana, 'GET', 'rankings/following');
    expect(f.body).toMatchObject({ mine: 50, people: [{ id, points: 120, change: 5 }] });
    await as(ana, 'PUT', `rankings/people/${id}/follow`, { on: false });
    expect((await as<RankingFollowed>(ana, 'GET', 'rankings/following')).body.people).toEqual([]);
    expect(
      (await as(ana, 'PUT', `rankings/people/${ana.user.userId}/follow`, { on: true })).status,
    ).toBe(409);
  });

  it('a cheer counts once a week and does not say who a stranger is', async () => {
    const id = (await board(ana)).rows[0]!.id;
    for (let i = 0; i < 2; i++) {
      const r = await as<{ cheers: number }>(ana, 'POST', `rankings/people/${id}/cheer`, {});
      expect(r.body.cheers).toBe(1);
    }
    const seen = await as<NotificationPage>(cai, 'GET', 'notifications');
    const text = JSON.stringify(seen.body);
    expect(text).toContain('cheered for your week');
    expect(text).not.toContain('Secretana');
    expect(text).not.toContain(ana.user.userId);
  });
});

describe('the page', () => {
  it('says what is on, who played today and the name others see', async () => {
    const r = await as<RankingHome>(ana, 'GET', 'rankings');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.boards).toEqual(['overall', 'games', 'brain', 'streaks', 'learning']);
    expect(r.body).toMatchObject({ leagues: true, daily: true, countries: true, masked: true });
    expect(r.body.playedToday).toMatchObject({ count: 1, people: [{ name: 'Demo Secretben' }] });
    expect(r.body.playsAs.chosen).toBe(false);
  });

  it('the challenge of the day is one game for everybody', async () => {
    const d = (await as<RankingDaily>(ana, 'GET', 'rankings/daily')).body;
    expect((await as<RankingDaily>(cai, 'GET', 'rankings/daily')).body.game).toBe(d.game);
    expect(d.done).toBe(false);
    await score(net, ana.user.userId, d.game, 10, { mode: 'daily', daily: today() });
    await score(net, ben.user.userId, d.game, 20, { mode: 'daily', daily: today() });
    const e = (await as<RankingDaily>(ana, 'GET', 'rankings/daily')).body;
    expect(e).toMatchObject({ done: true, friendCount: 1, me: { rank: 2 } });
  });

  it('puts people into a league and moves the best up on Monday', async () => {
    const l = (await as<RankingLeague>(ana, 'GET', 'rankings/league')).body;
    expect(l).toMatchObject({ tier: 0, last: null });
    const both = (await as<RankingLeague>(cai, 'GET', 'rankings/league')).body;
    expect(both.rows.map((r) => r.score)).toEqual([120, 50]);
    // Opened twice at once: one seat.
    await Promise.all([1, 2, 3].map(() => as(ben, 'GET', 'rankings/league')));
    expect((await as<RankingLeague>(ben, 'GET', 'rankings/league')).body.rows).toHaveLength(3);
    expect((await db.for(net).rank_groups.findOne({ week: l.week }))!.size).toBe(3);
    // The same league, one week later.
    const t = db.for(net);
    const last = new Date(Date.parse(l.week) - 7 * DAY).toISOString().slice(0, 10);
    await t.rank_leagues.updateMany({}, { $set: { week: last } });
    await t.rank_groups.updateMany({}, { $set: { week: last } });
    const up = (await as<RankingLeague>(ana, 'GET', 'rankings/league')).body;
    expect(up.last).toMatchObject({ rank: 2 });
    expect(up.tier).toBe(up.last!.up ? 1 : 0);
  });
});

describe('switches', () => {
  it('MADP switches single rankings and the whole section off for its members', async () => {
    await admin('PATCH', 'settings', { rankingsOff: ['games', 'leagues', 'country'] });
    const home = (await as<RankingHome>(ana, 'GET', 'rankings')).body;
    expect(home.boards).not.toContain('games');
    expect(home).toMatchObject({ leagues: false, countries: false });
    expect((await as(ana, 'GET', 'rankings/board?board=games')).status).toBe(403);
    expect((await as(ana, 'GET', 'rankings/league')).status).toBe(403);
    await admin('PATCH', 'settings', { rankingsOff: [], sectionsOff: ['rankings'] });
    expect((await as(ana, 'GET', 'rankings/board')).status).toBeGreaterThanOrEqual(400);
    await admin('PATCH', 'settings', { sectionsOff: ['brain-arena'] });
    expect((await as<RankingHome>(ana, 'GET', 'rankings')).body.boards).not.toContain('brain');
    await admin('PATCH', 'settings', { sectionsOff: [] });
  });
});

describe('a personal SampConnect account outside the panels', () => {
  it('has the rankings too, on the same boards', async () => {
    const own = await api<Session>(h, 'POST', '/v1/network/link', {
      token: mia.accessToken,
      body: { device: device('Mia') },
    });
    expect(own.status, JSON.stringify(own.body)).toBeLessThan(300);
    const b = await board(own.body);
    expect(b.rows[0]).toMatchObject({ score: 120, known: false });
    expect((await as(own.body, 'PUT', 'rankings/prefs', { country: false })).status).toBe(200);
  });
});

describe('inside a company', () => {
  it('colleagues have their own names and there is nobody from outside', async () => {
    const t = acme.tenant.tenantId;
    await points(t, acme.user.userId, 10);
    await points(t, ravi.user.userId, 30);
    const b = await board(acme);
    expect(b.rows.map((r) => r.score)).toEqual([30, 10]);
    expect(b.rows.every((r) => r.known)).toBe(true);
    expect(b.rows[0]!.id).toBe(ravi.user.userId);
    expect((await as<RankingHome>(acme, 'GET', 'rankings')).body).toMatchObject({
      masked: false,
      countries: false,
    });
  });
});
