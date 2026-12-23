import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  soloRules,
  uuidv7,
  type MyGames,
  type RankBoard,
  type RoomView,
  type Session,
  type SoloSession,
} from '@sampledge/contracts';
import { gameStatisticsMigration } from '../src/database/migrations/134-game-statistics.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;
let zoe: Session;
const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const me = async (s: Session) => (await call<MyGames>(s, 'GET', '/v1/games/me')).body;

async function guess(s: Session, how: 'win' | 'quit') {
  const g = (
    await call<SoloSession>(s, 'POST', '/v1/games/solo', {
      clientId: uuidv7(),
      game: 'numberguess',
      difficulty: 'easy',
    })
  ).body;
  const { secret } = soloRules('numberguess')!.create(g.seed, 'easy') as { secret: number };
  const body =
    how === 'win'
      ? { log: [{ guess: secret, t: 4000 }], elapsedMs: 4000 }
      : { log: [{ guess: secret === 1 ? 2 : 1, t: 400 }], elapsedMs: 500, abandon: true };
  const path = `/v1/games/solo/${g.sessionId}/finish`;
  const first = await call<SoloSession>(s, 'POST', path, body);
  // Sending the same result again never adds a second game.
  await call(s, 'POST', path, body);
  return first.body;
}
/** Plays tic-tac-toe cells in turn from the player to move. */
async function ticTacToe(a: Session, b: Session, cells: number[] | 'leave') {
  let r = (
    await call<RoomView>(a, 'POST', '/v1/games/rooms', {
      clientId: uuidv7(),
      game: 'tictactoe',
      mode: 'two',
      invite: [b.user.userId],
    })
  ).body;
  const act = async (s: Session, body: object) => {
    const res = await call<RoomView>(s, 'POST', `/v1/games/rooms/${r.roomId}/actions`, body);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    r = res.body;
  };
  await act(b, { action: 'join' });
  if (r.status === 'lobby') await act(a, { action: 'start' });
  const by = new Map([a, b].map((s) => [s.user.userId, s]));
  if (cells === 'leave') {
    await act(b, { action: 'leave' });
    return;
  }
  const first = by.get(r.toMove[0]!)!;
  const second = first === a ? b : a;
  for (const [i, cell] of cells.entries())
    await act(i % 2 ? second : first, { action: 'move', move: { cell }, version: r.version });
  expect(r.status).toBe('finished');
}

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
  zoe = await inviteAndLogin(h, owner, t.slug, 'Zoe Hart');
});
afterAll(async () => {
  await h.close();
});

describe('game statistics (docs/games-hub.md → Statistics)', () => {
  it('starts at zero without dividing by zero', async () => {
    const { stats } = await me(zoe);
    expect(stats.record).toMatchObject({ played: 0, completed: 0, winRate: 0, avgScore: 0 });
    expect(stats.bestPerformance).toBeNull();
  });

  it('counts wins once, keeps games left early apart, and times games', async () => {
    await guess(ravi, 'win');
    await guess(ravi, 'win');
    await guess(ravi, 'quit');
    const { stats, history } = await me(ravi);
    expect(stats.record).toMatchObject({
      played: 3,
      completed: 2,
      wins: 2,
      losses: 0,
      leftEarly: 1,
      winRate: 100,
      winStreak: 2,
      bestWinStreak: 2,
      avgTimeMs: 4000,
    });
    expect(history.map((x) => x.outcome)).toEqual(['win', 'win']);
    expect(stats.byMode.solo.completed).toBe(2);
    expect(stats.byMode.people.completed).toBe(0);
  });

  it('a draw is a draw for both, and leaving a match is a loss', async () => {
    await ticTacToe(mia, zoe, [0, 1, 2, 4, 3, 5, 7, 6, 8]);
    // Match results are written just after the room answers.
    const record = (s: typeof mia) => expect.poll(async () => (await me(s)).stats.record);
    for (const s of [mia, zoe]) await record(s).toMatchObject({ completed: 1, draws: 1, wins: 0 });
    await ticTacToe(mia, zoe, 'leave');
    await record(mia).toMatchObject({ wins: 1, draws: 1, winRate: 50 });
    await record(zoe).toMatchObject({ losses: 1, draws: 1, lossRate: 50 });
    // The company board says exactly the same.
    const board = (await call<RankBoard>(mia, 'GET', '/v1/games/ranks?period=all')).body;
    const row = board.rows.find((r) => r.userId === mia.user.userId);
    expect(row).toMatchObject({ wins: 1, draws: 1, losses: 0, winRate: 50 });
  });

  it('puts older rows right without changing points, and can run twice', async () => {
    const t = h.app.get(TenantDb).for(owner.tenant.tenantId);
    const room = uuidv7();
    const at = (n: number) => new Date(Date.now() + n * 1000);
    const base = {
      game: 'dice100',
      mode: 'group' as const,
      difficulty: null,
      score: 5,
      points: 7,
      summary: 'x',
      with: [],
      daily: null,
      team: null,
      perfect: false,
    };
    const old = [
      // Three players, two tied: stored as win+draw, win+draw and draw.
      { ...base, userId: ravi.user.userId, sourceId: room, won: true, draw: true, at: at(1) },
      { ...base, userId: mia.user.userId, sourceId: room, won: true, draw: true, at: at(1) },
      { ...base, userId: zoe.user.userId, sourceId: room, won: false, draw: true, at: at(1) },
      // Left a match others won.
      {
        ...base,
        userId: zoe.user.userId,
        sourceId: uuidv7(),
        won: false,
        draw: false,
        lost: false,
        summary: 'a player left',
        at: at(2),
      },
    ];
    await t.game_scores.insertMany(old as never);
    const read = () =>
      t.game_scores.find({ game: 'dice100' }, { sort: { at: 1, points: 1 } }).toArray();
    const mongo = await MongoClient.connect(h.mongoUrl);
    await gameStatisticsMigration.up(mongo.db(h.dbName));
    const once = await read();
    await gameStatisticsMigration.up(mongo.db(h.dbName));
    await mongo.close();
    expect(await read()).toEqual(once);
    const of = (s: Session) =>
      once.filter((r) => r.userId === s.user.userId).map((r) => [r.outcome, r.won, r.points]);
    expect(of(ravi)).toEqual([['draw', false, 7]]);
    expect(of(mia)).toEqual([['draw', false, 7]]);
    expect(of(zoe)).toEqual([
      ['loss', false, 7],
      ['loss', false, 7],
    ]);
  });
});
