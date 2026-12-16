import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  soloRules,
  uuidv7,
  type GamesActivity,
  type GamesHub,
  type GamesSettings,
  type LeaderboardRow,
  type MyGames,
  type NotificationPage,
  type RoomView,
  type Session,
  type SoloSession,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;
let mia: Session;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const room = (s: Session, body: Record<string, unknown>) =>
  call<RoomView>(s, 'POST', '/v1/games/rooms', { clientId: uuidv7(), ...body });
const act = (s: Session, r: RoomView, body: Record<string, unknown>) =>
  call<RoomView>(s, 'POST', `/v1/games/rooms/${r.roomId}/actions`, body);
const gameNotes = async (s: Session) =>
  (await call<NotificationPage>(s, 'GET', '/v1/notifications')).body.items.filter((n) =>
    n.kind.startsWith('game_'),
  );

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  mia = await inviteAndLogin(h, owner, t.slug, 'Mia Chen');
});
afterAll(() => h.close());

describe('games hub', () => {
  it('shows the catalogue and today’s daily challenges', async () => {
    const hub = (await call<GamesHub>(ravi, 'GET', '/v1/games/hub')).body;
    expect(hub.games.length).toBeGreaterThan(35);
    expect(hub.games.map((g) => g.id)).toContain('sudoku');
    expect(hub.daily.games.map((g) => g.game)).toContain('crossword');
    expect(hub.daily.games.every((g) => !g.done)).toBe(true);
  });

  it('two-player room: invite, accept closes the invite, moves are checked, result scores points', async () => {
    const created = await room(owner, {
      game: 'tictactoe',
      mode: 'two',
      invite: [ravi.user.userId],
    });
    expect(created.status).toBe(200);
    let r = created.body;
    expect(r.status).toBe('lobby');

    const invites = await gameNotes(ravi);
    expect(invites[0]).toMatchObject({ kind: 'game_invite' });
    expect(invites[0]!.doneAt ?? null).toBeNull();

    expect((await act(mia, r, { action: 'join' })).status).toBe(404);
    r = (await act(ravi, r, { action: 'join' })).body;
    expect(r.status).toBe('active');
    // The accepted invite is no longer active.
    const after = (await gameNotes(ravi)).find((n) => n.kind === 'game_invite');
    expect(after?.doneLabel).toBe('Accepted');
    expect(after?.doneAt).toBeTruthy();

    const first = r.toMove[0]!;
    const [a, b] = first === owner.user.userId ? [owner, ravi] : [ravi, owner];
    const wrong = await act(b, r, { action: 'move', move: { cell: 4 }, version: r.version });
    expect(wrong.status).toBe(409);
    for (const [s, cell] of [
      [a, 0],
      [b, 3],
      [a, 1],
      [b, 4],
      [a, 2],
    ] as const) {
      const res = await act(s, r, { action: 'move', move: { cell }, version: r.version });
      expect(res.status).toBe(200);
      r = res.body;
    }
    expect(r.status).toBe('finished');
    expect(r.result?.winners).toEqual([a.user.userId]);
    // Replaying the same move again is refused (stale version).
    expect(
      (await act(b, r, { action: 'move', move: { cell: 5 }, version: r.version - 1 })).status,
    ).toBe(409);

    const mine = (await call<MyGames>(a, 'GET', '/v1/games/me')).body;
    expect(mine.stats.wins).toBeGreaterThanOrEqual(1);
    expect(mine.history[0]).toMatchObject({ game: 'tictactoe', won: true });
    const board = (
      await call<{ rows: LeaderboardRow[] }>(owner, 'GET', '/v1/games/leaderboard?period=week')
    ).body;
    expect(board.rows.find((x) => x.id === a.user.userId)?.points).toBeGreaterThan(0);
  });

  it('declining a two-player invite cancels the room and both notifications show it closed', async () => {
    let r = (await room(owner, { game: 'fourinrow', mode: 'two', invite: [mia.user.userId] })).body;
    r = (await act(mia, r, { action: 'decline' })).body;
    expect(r.status).toBe('cancelled');
    const n = (await gameNotes(mia)).find((x) => x.kind === 'game_invite');
    expect(n?.doneLabel).toBe('Declined');
  });

  it('solo puzzle: the server replays the moves before it records the score; daily is once a day', async () => {
    const start = await call<SoloSession>(ravi, 'POST', '/v1/games/solo', {
      clientId: uuidv7(),
      game: 'numberguess',
      difficulty: 'easy',
    });
    expect(start.status).toBe(200);
    const s = start.body;
    const rules = soloRules('numberguess')!;
    const state = rules.create(s.seed, 'easy') as { secret: number };
    // A made-up result is refused.
    const bad = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${s.sessionId}/finish`, {
      log: [{ guess: 999, t: 100 }],
      elapsedMs: 100,
    });
    expect(bad.status).toBe(400);
    const done = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${s.sessionId}/finish`, {
      log: [{ guess: state.secret, t: 2000 }],
      elapsedMs: 2000,
    });
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('finished');
    expect(done.body.result).toMatchObject({ won: true });

    const daily = { game: 'scramble', daily: true };
    const d1 = await call<SoloSession>(mia, 'POST', '/v1/games/solo', {
      clientId: uuidv7(),
      ...daily,
    });
    expect(d1.status).toBe(200);
    expect(d1.body.daily).toBeTruthy();
    const quit = await call<SoloSession>(
      mia,
      'POST',
      `/v1/games/solo/${d1.body.sessionId}/finish`,
      { log: [], elapsedMs: 0, abandon: true },
    );
    expect(quit.status).toBe(200);
    const d2 = await call<SoloSession>(mia, 'POST', '/v1/games/solo', {
      clientId: uuidv7(),
      ...daily,
    });
    expect(d2.body).toMatchObject({ sessionId: d1.body.sessionId, status: 'abandoned' });
  });

  it('only the owner changes game settings; switched-off games cannot be started', async () => {
    const no = await call(ravi, 'PUT', '/v1/games/admin/settings', { enabled: false });
    expect(no.status).toBe(403);
    const set = await call<GamesSettings>(owner, 'PUT', '/v1/games/admin/settings', {
      disabledGames: ['chess'],
    });
    expect(set.status).toBe(200);
    expect(set.body.disabledGames).toEqual(['chess']);
    const blocked = await room(ravi, { game: 'chess', mode: 'two', invite: [mia.user.userId] });
    expect(blocked.status).toBe(403);
    const hub = (await call<GamesHub>(ravi, 'GET', '/v1/games/hub')).body;
    expect(hub.games.map((g) => g.id)).not.toContain('chess');
    const activity = (await call<GamesActivity>(owner, 'GET', '/v1/games/admin/activity')).body;
    expect(activity.perGame.length).toBeGreaterThan(0);
    await call(owner, 'PUT', '/v1/games/admin/settings', { disabledGames: [] });
  });

  it('people who turned invites off cannot be invited', async () => {
    await call(mia, 'PUT', '/v1/games/me/prefs', { invites: 'nobody' });
    const r = await room(ravi, { game: 'tictactoe', mode: 'two', invite: [mia.user.userId] });
    expect(r.status).toBe(403);
    await call(mia, 'PUT', '/v1/games/me/prefs', { invites: 'everyone' });
  });
});
