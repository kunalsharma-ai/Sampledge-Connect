import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoClient, type Db } from 'mongodb';
import {
  uuidv7,
  type BattleView,
  type CompetitiveConfig,
  type Session,
  type TeamBoardRow,
  type TeamView,
} from '@sampledge/contracts';
import { StreaksService } from '../src/streaks/streaks.service.js';
import { TeamsService } from '../src/games-hub/teams.service.js';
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
const team = (s: Session, name: string, extra: Record<string, unknown> = {}) =>
  call<TeamView>(s, 'POST', '/v1/games/teams', { clientId: uuidv7(), name, ...extra });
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

let lions: TeamView;
let wolves: TeamView;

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

describe('teams', () => {
  it('creates teams with unique, clean names and one team per person by default', async () => {
    const r = await team(ravi, 'Lions', { emoji: '🦁' });
    expect(r.status).toBe(200);
    lions = r.body;
    expect(lions).toMatchObject({ name: 'Lions', mine: 'captain', memberCount: 1 });
    expect((await team(mia, 'lions')).status).toBe(409);
    expect((await team(ravi, 'Second team')).status).toBe(400);
    const w = await team(arjun, 'Wolves', { emoji: '🐺', visibility: 'private' });
    expect(w.status).toBe(200);
    wolves = w.body;
  });

  it('public teams anyone can join; private ones need the captain’s invite', async () => {
    expect((await call(mia, 'POST', `/v1/games/teams/${lions.id}/join`)).body).toMatchObject({
      mine: 'member',
      memberCount: 2,
    });
    expect((await call(sara, 'POST', `/v1/games/teams/${wolves.id}/join`)).status).toBe(403);
    expect((await call(sara, 'GET', `/v1/games/teams/${wolves.id}`)).status).toBe(404);
    expect(
      (
        await call(mia, 'POST', `/v1/games/teams/${wolves.id}/invite`, {
          userIds: [sara.user.userId],
        })
      ).status,
    ).toBe(403);
    await call(arjun, 'POST', `/v1/games/teams/${wolves.id}/invite`, {
      userIds: [sara.user.userId],
    });
    const list = (await call<{ invites: TeamView[] }>(sara, 'GET', '/v1/games/teams')).body;
    expect(list.invites.map((x) => x.id)).toContain(wolves.id);
    expect(
      (await call<TeamView>(sara, 'POST', `/v1/games/teams/${wolves.id}/join`)).body.mine,
    ).toBe('member');
  });

  it('counts only points earned while in the team, and ranks teams', async () => {
    await score(ravi, 30);
    await score(mia, 20);
    await score(mia, 50, new Date(Date.now() - 3 * 3_600_000)); // before Mia joined
    await score(arjun, 10);
    const v = (await call<TeamView>(ravi, 'GET', `/v1/games/teams/${lions.id}`)).body;
    expect(v.stats!.points.week).toBe(50);
    expect(v.stats!.participation).toBe(100);
    expect(v.members![0]).toMatchObject({ userId: ravi.user.userId, role: 'captain' });
    await h.app
      .get(TeamsService)
      .board({ tenantId } as never, 'week')
      .catch(() => null);
    await new Promise((r) => setTimeout(r, 50));
    // The cache is cleared on team changes; read through the API.
    await db
      .collection('game_teams')
      .updateOne({ _id: lions.id as never }, { $set: { updatedAt: new Date() } });
    const board = (
      await call<{ rows: TeamBoardRow[] }>(ravi, 'GET', '/v1/games/teams/board?period=all')
    ).body.rows;
    expect(board[0]).toMatchObject({ teamId: lions.id, rank: 1, mine: true });
    expect(board.find((r) => r.teamId === wolves.id)?.points).toBe(10);
  });

  it('opens a team chat for members only', async () => {
    const c = await call<{ conversationId: string }>(
      mia,
      'POST',
      `/v1/games/teams/${lions.id}/chat`,
    );
    expect(c.body.conversationId).toBeTruthy();
    expect((await call(sara, 'POST', `/v1/games/teams/${lions.id}/chat`)).status).toBe(403);
    const members = await db
      .collection('conversation_members')
      .find({ conversationId: c.body.conversationId })
      .toArray();
    expect(members.map((m) => m.userId).sort()).toEqual([ravi.user.userId, mia.user.userId].sort());
  });
});

describe('team battles', () => {
  it('only captains challenge and answer; settles once into the wallet with the team rules', async () => {
    // Closed for everyone today; the settling stays covered.
    h.app.get(CompetitionService).deductionsAllowed = true;
    await call(owner, 'PUT', '/v1/games/admin/competition', {
      deductions: true,
    } satisfies Partial<CompetitiveConfig>);
    expect(
      (
        await call(mia, 'POST', '/v1/games/teams/battles', {
          clientId: uuidv7(),
          fromTeamId: lions.id,
          toTeamId: wolves.id,
        })
      ).status,
    ).toBe(403);
    const c = await call<BattleView>(ravi, 'POST', '/v1/games/teams/battles', {
      clientId: uuidv7(),
      fromTeamId: lions.id,
      toTeamId: wolves.id,
      stakes: 'hard',
      hours: 24,
    });
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ status: 'pending', preview: { win: 50, loss: 10 } });
    expect((await call(sara, 'POST', `/v1/games/teams/battles/${c.body.id}/accept`)).status).toBe(
      403,
    );
    const a = await call<BattleView>(arjun, 'POST', `/v1/games/teams/battles/${c.body.id}/accept`);
    expect(a.body.status).toBe('active');

    // Scores inside the window count; Sara never plays, so she loses nothing.
    await score(ravi, 40);
    await score(arjun, 15);
    const live = (await call<BattleView>(mia, 'GET', `/v1/games/teams/battles/${c.body.id}`)).body;
    expect(live.from.score).toBe(40);
    expect(live.to.score).toBe(15);

    await db
      .collection('game_battles')
      .updateOne({ _id: c.body.id as never }, { $set: { endsAt: new Date(Date.now() + 5) } });
    // Arjun has points to lose (the floor rule never takes a balance below 0).
    const streaks = h.app.get(StreaksService);
    const ao = await streaks.ownerOf(tenantId, arjun.user.userId);
    await streaks.profile(ao);
    await db
      .collection('reward_profiles')
      .updateOne({ userId: arjun.user.userId }, { $inc: { xp: 100 } });
    const before = {
      ravi: await balance(ravi),
      arjun: await balance(arjun),
      sara: await balance(sara),
    };
    await new Promise((r) => setTimeout(r, 20));
    const svc = h.app.get(TeamsService);
    await svc.sweep();
    await svc.sweep(); // twice: nothing changes the second time
    const done = (await call<BattleView>(ravi, 'GET', `/v1/games/teams/battles/${c.body.id}`)).body;
    expect(done).toMatchObject({ status: 'finished', winner: lions.id });
    expect(done.mine).toMatchObject({ earned: 50 });
    expect((await balance(ravi)).earned - before.ravi.earned).toBe(50);
    expect((await balance(arjun)).deducted - before.arjun.deducted).toBe(10);
    expect((await balance(sara)).deducted).toBe(before.sara.deducted);
    const ledger = await db
      .collection('reward_ledger')
      .find({ key: { $regex: `^battle:${c.body.id}:` } })
      .toArray();
    expect(ledger).toHaveLength(2);
    const v = (await call<TeamView>(ravi, 'GET', `/v1/games/teams/${lions.id}`)).body;
    expect(v.stats!.battles).toMatchObject({ wins: 1, run: 1 });
    expect(v.badges!.map((b) => b.id)).toContain('first-blood');
  });

  it('a battle nobody plays settles with no points; unanswered ones expire', async () => {
    const c = (
      await call<BattleView>(ravi, 'POST', '/v1/games/teams/battles', {
        clientId: uuidv7(),
        fromTeamId: lions.id,
        toTeamId: wolves.id,
        game: 'chess',
      })
    ).body;
    await call(arjun, 'POST', `/v1/games/teams/battles/${c.id}/accept`);
    await db
      .collection('game_battles')
      .updateOne({ _id: c.id as never }, { $set: { endsAt: new Date(Date.now() + 5) } });
    const d = (
      await call<BattleView>(ravi, 'POST', '/v1/games/teams/battles', {
        clientId: uuidv7(),
        fromTeamId: lions.id,
        toTeamId: wolves.id,
      })
    ).body;
    await db
      .collection('game_battles')
      .updateOne({ _id: d.id as never }, { $set: { deadlineAt: new Date(Date.now() - 1000) } });
    await h.app.get(TeamsService).sweep();
    const c2 = (await call<BattleView>(ravi, 'GET', `/v1/games/teams/battles/${c.id}`)).body;
    expect(c2).toMatchObject({ status: 'finished', draw: true, mine: null });
    expect(
      (await call<BattleView>(ravi, 'GET', `/v1/games/teams/battles/${d.id}`)).body.status,
    ).toBe('expired');
  });
});

describe('owner rules', () => {
  it('only the owner changes team rules; versioned and audited', async () => {
    expect((await call(ravi, 'PUT', '/v1/games/admin/teams', { battles: false })).status).toBe(403);
    const r = await call<{ version: number }>(owner, 'PUT', '/v1/games/admin/teams', {
      battles: false,
      maxSize: 3,
    });
    expect(r.body.version).toBe(1);
    expect(
      await db.collection('audit_logs').findOne({ tenantId, action: 'games.teams_rules_changed' }),
    ).toBeTruthy();
    expect(
      (
        await call(ravi, 'POST', '/v1/games/teams/battles', {
          clientId: uuidv7(),
          fromTeamId: lions.id,
          toTeamId: wolves.id,
        })
      ).status,
    ).toBe(403);
    // Wolves has 2 members and a limit of 3: owner can join, a fourth can't.
    await call(arjun, 'POST', `/v1/games/teams/${wolves.id}/invite`, {
      userIds: [owner.user.userId],
    });
    expect((await call(owner, 'POST', `/v1/games/teams/${wolves.id}/join`)).status).toBe(200);
  });

  it('the captain leaving hands over to the longest-serving member', async () => {
    await call(ravi, 'POST', `/v1/games/teams/${lions.id}/leave`);
    const v = (await call<TeamView>(mia, 'GET', `/v1/games/teams/${lions.id}`)).body;
    expect(v).toMatchObject({ captainId: mia.user.userId, mine: 'captain', memberCount: 1 });
  });
});
