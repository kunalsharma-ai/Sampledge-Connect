import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import { uuidv7, type GamesInsights, type GamesOverview, type Session } from '@sampledge/contracts';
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

describe('games control centre', () => {
  it('owner overview: module status and the combined change history', async () => {
    expect((await call(ravi, 'GET', '/v1/games/admin/overview')).status).toBe(403);
    await call(owner, 'PUT', '/v1/games/admin/teams', { battles: false });
    await call(owner, 'PUT', '/v1/games/admin/fame', {
      mystery: { enabled: true, days: 4, percent: 100 },
    });
    const o = (await call<GamesOverview>(owner, 'GET', '/v1/games/admin/overview')).body;
    const mod = (id: string) => o.modules.find((m) => m.id === id)!;
    expect(mod('teams').on).toBe(true);
    expect(mod('battles').on).toBe(false);
    expect(mod('mystery').detail).toContain('4 days');
    expect(o.history.slice(0, 2).map((h) => h.label)).toEqual([
      'Trophies and Hall of Fame',
      'Teams',
    ]);
  });

  it('analytics from verified results', async () => {
    await score(ravi, 30);
    await score(ravi, 10, new Date(), 'mines');
    await score(mia, 20);
    const i = (await call<GamesInsights>(owner, 'GET', '/v1/games/admin/insights')).body;
    expect(i).toMatchObject({
      members: 5,
      players7: 2,
      players30: 2,
      participation: 40,
      games30: 3,
    });
    expect(i.points.play).toBe(60);
    expect(i.topGames[0]).toMatchObject({ game: 'sudoku', plays: 2, players: 2 });
    expect(i.weeks.at(-1)).toMatchObject({ games: 3, players: 2 });
    expect((await call(mia, 'GET', '/v1/games/admin/insights')).status).toBe(403);
  });

  it('people can switch off competition alerts', async () => {
    await call(arjun, 'PUT', '/v1/games/me/prefs', { competitionAlerts: false });
    await call(owner, 'PUT', '/v1/games/admin/teams', { battles: true });
    const team = await call<{ id: string }>(ravi, 'POST', '/v1/games/teams', {
      clientId: uuidv7(),
      name: 'Owls',
      visibility: 'private',
    });
    await call(ravi, 'POST', `/v1/games/teams/${team.body.id}/invite`, {
      userIds: [arjun.user.userId, sara.user.userId],
    });
    const n = (u: Session) =>
      db
        .collection('notifications')
        .countDocuments({ userId: u.user.userId, messageId: `team-invite:${team.body.id}` });
    expect(await n(arjun)).toBe(0);
    expect(await n(sara)).toBe(1);
  });
});
