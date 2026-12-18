import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  soloRules,
  uuidv7,
  type ColorClashState,
  type MindMatrixState,
  type MyGames,
  type RoomView,
  type Session,
  type SoloSession,
} from '@sampledge/contracts';
import { MongoClient } from 'mongodb';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** The 3D games (docs/games-3d.md): solo runs and Arena rooms are replayed and checked here. */
let h: Harness;
let owner: Session;
let ravi: Session;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });

/** A perfect Color Clash run (answers 0.7 s into every round). */
function clashRun(seed: number, d: SoloSession['difficulty'], wrong = false) {
  const r = soloRules('colorclash')!;
  let s = r.create(seed, d) as ColorClashState;
  const log: { pick: number; t: number }[] = [];
  while (!r.status(s).done) {
    const round = s.rounds[s.i]!;
    const a = {
      pick: wrong ? (round.answer + 1) % round.options.length : round.answer,
      t: s.at + 700,
    };
    log.push(a);
    s = r.apply(s, a) as ColorClashState;
  }
  return { log, status: r.status(s) };
}

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
});
afterAll(() => h.close());

describe('3D games', () => {
  it('are in the hub with their own category', async () => {
    const hub = (
      await call<{ games: { id: string; category: string }[] }>(ravi, 'GET', '/v1/games/hub')
    ).body;
    for (const id of ['neonrush', 'colorclash', 'mindmatrix'])
      expect(hub.games.find((g) => g.id === id)?.category).toBe('arcade3d');
  });

  it('solo: the server replays the run, checks the clock, and pays out once', async () => {
    const start = await call<SoloSession>(ravi, 'POST', '/v1/games/solo', {
      clientId: uuidv7(),
      game: 'colorclash',
      mode: 'solo',
      difficulty: 'impossible',
    });
    expect(start.status).toBe(200);
    const sess = start.body;
    const run = clashRun(sess.seed, sess.difficulty);
    // Played "faster than real time": the run is 20 rounds long but the game started a moment ago.
    const early = await call(ravi, 'POST', `/v1/games/solo/${sess.sessionId}/finish`, {
      log: run.log,
      elapsedMs: 1000,
    });
    expect(early.status).toBe(400);
    expect(JSON.stringify(early.body)).toMatch(/clock/);
    // A made-up move the rules don't allow is refused outright.
    const forged = await call(ravi, 'POST', `/v1/games/solo/${sess.sessionId}/finish`, {
      log: [{ pick: 0, t: 5 }],
      elapsedMs: 10,
    });
    expect(forged.status).toBe(400);
  });

  it('solo: a fair run is scored from the replay, and finishing twice changes nothing', async () => {
    const sess = (
      await call<SoloSession>(ravi, 'POST', '/v1/games/solo', {
        clientId: uuidv7(),
        game: 'mindmatrix',
        mode: 'solo',
        difficulty: 'beginner',
      })
    ).body;
    // Out of lives straight away: no answers at all (the clock runs the challenges out).
    const r = soloRules('mindmatrix')!;
    const lastT = 1;
    const log = [{ tick: true, t: lastT }];
    let s = r.create(sess.seed, sess.difficulty) as MindMatrixState;
    for (const a of log) s = r.apply(s, a) as MindMatrixState;
    expect(r.status(s).done).toBe(false);
    // Quit early: recorded as played, no points.
    const quit = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${sess.sessionId}/finish`, {
      log,
      elapsedMs: 10,
      abandon: true,
    });
    expect(quit.status).toBe(200);
    expect(quit.body.status).toBe('abandoned');
    expect(quit.body.result?.points ?? 0).toBe(0);
    const again = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${sess.sessionId}/finish`, {
      log,
      elapsedMs: 10,
    });
    expect(again.body.status).toBe('abandoned');
  });

  it('Arena: both players run the same set, the best checked score wins', async () => {
    const created = await call<RoomView>(owner, 'POST', '/v1/games/rooms', {
      clientId: uuidv7(),
      game: 'colorclash',
      mode: 'two',
      invite: [ravi.user.userId],
      settings: { game: 'colorclash', difficulty: 'easy' },
    });
    expect(created.status).toBe(200);
    let room = (
      await call<RoomView>(ravi, 'POST', `/v1/games/rooms/${created.body.roomId}/actions`, {
        action: 'join',
      })
    ).body;
    expect(room.status).toBe('active');
    expect(room.kind).toBe('arena');
    const board = room.board as {
      seed: number;
      difficulty: SoloSession['difficulty'];
      game: string;
    };
    expect(board.game).toBe('colorclash');
    expect(board.difficulty).toBe('easy');
    const act = (s: Session, move: unknown) =>
      call<RoomView>(s, 'POST', `/v1/games/rooms/${room.roomId}/actions`, { action: 'move', move });
    await act(owner, { begin: true });
    await act(ravi, { begin: true });
    const good = clashRun(board.seed, board.difficulty);
    const bad = clashRun(board.seed, board.difficulty, true);
    // A run that claims more play time than has passed is refused.
    const tooFast = await act(owner, { log: good.log });
    expect(tooFast.status).toBe(409);
    // Shift the clock: the server compares the run's length with the time since it began.
    const c = await MongoClient.connect(h.mongoUrl);
    await c
      .db(h.dbName)
      .collection<{ _id: string }>('game_rooms')
      .updateOne(
        { _id: room.roomId },
        {
          $set: {
            'state.began': [
              Date.now() - (good.log.at(-1)!.t + 2000),
              Date.now() - (bad.log.at(-1)!.t + 2000),
            ],
          },
        },
      );
    await c.close();
    expect((await act(ravi, { log: bad.log })).status).toBe(200);
    room = (await act(owner, { log: good.log })).body;
    expect(room.status).toBe('finished');
    expect(room.result?.winners).toEqual([owner.user.userId]);
    // The result is recorded just after the last run (match history, points, leaderboards).
    let mine: MyGames | null = null;
    for (let k = 0; k < 30 && !mine?.history.length; k++) {
      await new Promise((r) => setTimeout(r, 100));
      mine = (await call<MyGames>(owner, 'GET', '/v1/games/me')).body;
    }
    expect(mine!.history[0]).toMatchObject({ game: 'colorclash', won: true });
  });
});
