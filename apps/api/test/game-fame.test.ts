import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  uuidv7,
  mysteryPick,
  type GamesFeedItem,
  type HallOfFameView,
  type MysteryView,
  type Session,
  type TrophyRoomView,
} from '@sampledge/contracts';
import { startOfWeek } from '../src/games-hub/periods.js';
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

let tid = '';
beforeAll(async () => {
  tid = uuidv7();
  await db.collection('game_tournaments').insertOne({
    _id: tid as never,
    tenantId,
    clientId: uuidv7(),
    name: 'Sudoku Cup',
    description: '',
    game: 'sudoku',
    format: 'score',
    stakes: 'medium',
    prizes: [300, 150, 75],
    maxPlayers: 8,
    hours: 24,
    status: 'finished',
    startsAt: new Date(Date.now() - 2 * 86_400_000),
    endsAt: new Date(Date.now() - 3_600_000),
    createdBy: owner.user.userId,
    createdAt: new Date(),
    players: [],
    rounds: [],
    podium: [
      { place: 1, userId: ravi.user.userId, prize: 300 },
      { place: 2, userId: mia.user.userId, prize: 150 },
    ],
    rev: 1,
    finishedAt: new Date(Date.now() - 3_600_000),
    reason: null,
  });
  await db.collection('game_seasons').insertOne({
    _id: uuidv7() as never,
    tenantId,
    key: '2026-Q3',
    status: 'settled',
    results: [{ place: 3, userId: ravi.user.userId, points: 400, prize: 150 }],
    startedAt: new Date(),
    settledAt: new Date(Date.now() - 86_400_000),
  });
  await db.collection('game_achievements').insertMany([
    {
      _id: uuidv7() as never,
      tenantId,
      userId: ravi.user.userId,
      achievementId: 'first-win',
      at: new Date(),
    },
    {
      _id: uuidv7() as never,
      tenantId,
      userId: sara.user.userId,
      achievementId: 'first-win',
      at: new Date(),
    },
  ]);
  await score(ravi, 40);
  await score(ravi, 25, new Date(), 'mines');
  // Sara hides from leaderboards.
  await call(sara, 'PUT', '/v1/games/me/prefs', { leaderboards: false });
});

describe('trophy room', () => {
  it('collects podiums, seasons and badges; showcase pins; respects hiding', async () => {
    const r = (await call<TrophyRoomView>(ravi, 'GET', '/v1/games/trophies/me')).body;
    expect(r.counts).toMatchObject({ gold: 1, bronze: 1, achievements: 1 });
    expect(r.trophies.map((x) => x.id)).toEqual(
      expect.arrayContaining([`tournament:${tid}`, 'season:2026-Q3', 'achievement:first-win']),
    );
    expect(r.records[0]).toMatchObject({ game: 'sudoku', best: 40 });
    const pinned = (
      await call<TrophyRoomView>(ravi, 'PUT', '/v1/games/trophies/showcase', {
        ids: [`tournament:${tid}`, 'nope'],
      })
    ).body;
    expect(pinned.showcase.map((x) => x.id)).toEqual([`tournament:${tid}`]);
    const seen = (await call<TrophyRoomView>(mia, 'GET', `/v1/games/trophies/${ravi.user.userId}`))
      .body;
    expect(seen).toMatchObject({
      mine: false,
      hidden: false,
      showcase: [{ id: `tournament:${tid}` }],
    });
    expect(
      (await call<TrophyRoomView>(mia, 'GET', `/v1/games/trophies/${sara.user.userId}`)).body,
    ).toMatchObject({ hidden: true, trophies: [] });
    expect(
      (await call<TrophyRoomView>(sara, 'GET', '/v1/games/trophies/me')).body.trophies.length,
    ).toBe(1);
  });
});

describe('mystery box', () => {
  it('unlocks after enough days, pays the seeded prize once', async () => {
    const locked = (await call<MysteryView>(arjun, 'GET', '/v1/games/mystery')).body;
    expect(locked).toMatchObject({ status: 'locked', daysPlayed: 0, daysNeeded: 3 });
    expect((await call(arjun, 'POST', '/v1/games/mystery/open')).status).toBe(400);
    const start = startOfWeek(new Date());
    for (const d of [0, 1, 2])
      await score(arjun, 5, new Date(start.getTime() + d * 86_400_000 + 3_600_000));
    expect((await call<MysteryView>(arjun, 'GET', '/v1/games/mystery')).body.status).toBe('ready');
    const opened = (await call<MysteryView>(arjun, 'POST', '/v1/games/mystery/open')).body;
    const pick = mysteryPick(
      `${tenantId}:${arjun.user.userId}:${start.toISOString().slice(0, 10)}`,
    );
    expect(opened).toMatchObject({ status: 'opened', reward: { points: pick.points } });
    await call(arjun, 'POST', '/v1/games/mystery/open');
    expect(
      await db
        .collection('reward_ledger')
        .countDocuments({ userId: arjun.user.userId, key: /^mystery:/ }),
    ).toBe(1);
    expect(opened.odds.reduce((a, x) => a + x.chance, 0)).toBeCloseTo(100, 0);
  });
});

describe('feed, cheers and Hall of Fame', () => {
  it('shows moments, hides people who hide, cheers once and notifies', async () => {
    const feed = (await call<{ items: GamesFeedItem[] }>(mia, 'GET', '/v1/games/feed')).body.items;
    const win = feed.find((i) => i.id === `tournament:${tid}`)!;
    expect(win).toMatchObject({ text: 'Ravi Kumar won Sudoku Cup (Sudoku)', canCheer: true });
    expect(feed.some((i) => i.userId === sara.user.userId)).toBe(false);
    const own = (await call<{ items: GamesFeedItem[] }>(ravi, 'GET', '/v1/games/feed')).body.items;
    expect(own.find((i) => i.id === win.id)).toMatchObject({
      canCheer: false,
      text: 'You won Sudoku Cup (Sudoku)',
    });
    expect(
      (await call(ravi, 'POST', `/v1/games/feed/${encodeURIComponent(win.id)}/cheer`)).status,
    ).toBe(400);
    const c = await call<{ cheered: boolean; cheers: number }>(
      mia,
      'POST',
      `/v1/games/feed/${encodeURIComponent(win.id)}/cheer`,
    );
    expect(c.body).toEqual({ cheered: true, cheers: 1 });
    expect(
      await db
        .collection('notifications')
        .countDocuments({ userId: ravi.user.userId, messageId: new RegExp(`^cheer:`) }),
    ).toBe(1);
    await call(arjun, 'POST', `/v1/games/feed/${encodeURIComponent(win.id)}/cheer`);

    const hof = (await call<HallOfFameView>(mia, 'GET', '/v1/games/hall-of-fame')).body;
    expect(hof.tournaments[0]).toMatchObject({ userId: ravi.user.userId, value: 1 });
    expect(hof.cheered[0]).toMatchObject({ userId: ravi.user.userId, value: 2 });
    expect(hof.seasons[0]).toMatchObject({ key: '2026-Q3' });
    expect(hof.points.some((r) => r.userId === sara.user.userId)).toBe(false);
    const off = await call<{ cheered: boolean; cheers: number }>(
      mia,
      'POST',
      `/v1/games/feed/${encodeURIComponent(win.id)}/cheer`,
    );
    expect(off.body).toEqual({ cheered: false, cheers: 1 });
  });

  it('owner rules: versioned, audited, switch things off', async () => {
    expect((await call(ravi, 'PUT', '/v1/games/admin/fame', {})).status).toBe(403);
    const r = await call<{ version: number }>(owner, 'PUT', '/v1/games/admin/fame', {
      hallOfFame: false,
      mystery: { enabled: true, days: 2, percent: 200 },
    });
    expect(r.body.version).toBe(1);
    expect((await call(mia, 'GET', '/v1/games/hall-of-fame')).status).toBe(403);
    expect((await call<MysteryView>(mia, 'GET', '/v1/games/mystery')).body).toMatchObject({
      daysNeeded: 2,
    });
    expect(
      await db.collection('audit_logs').countDocuments({ action: 'games.fame_rules_changed' }),
    ).toBe(1);
  });
});
