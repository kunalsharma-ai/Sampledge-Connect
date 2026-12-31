import { generateKeyPairSync } from 'node:crypto';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DUEL_IDS,
  liveBot,
  uuidv7,
  type Difficulty,
  type GridState,
  type LiveGameId,
  type LiveInput,
  type LiveSnap,
  type RoomView,
  type Session,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../src/config/config.js';
import { REDIS } from '../src/redis/redis.module.js';
import { LIVE_GAMES_KEY } from '../src/games-hub/games-hub.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  connect,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type ClientSocket,
  type Harness,
} from './harness.js';

/**
 * Live games (docs/games-live.md) with two accounts over real sockets, on two API processes that
 * share one database, as in production.
 */
let one: Harness, two: Harness;
let ana: Session, ben: Session, cai: Session;
let tenant = '';
type Err = { error?: { message: string } };

const act = (h: Harness, s: Session, id: string, body: object) =>
  api<RoomView & Err>(h, 'POST', `/v1/games/rooms/${id}/actions`, { token: s.accessToken, body });
const see = async (s: Session, id: string) =>
  (await api<RoomView>(one, 'GET', `/v1/games/rooms/${id}`, { token: s.accessToken })).body;
const until = async <T>(fn: () => Promise<T | false>, ms = 15_000): Promise<T> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('It never happened');
};
const start = async (game: string, state: object = {}) => {
  const made = await api<RoomView & Err>(one, 'POST', '/v1/games/rooms', {
    token: ana.accessToken,
    body: {
      game,
      mode: 'two',
      clientId: uuidv7(),
      visibility: 'private',
      invite: [ben.user.userId],
    },
  });
  expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
  const id = made.body.roomId;
  const r = await act(one, ben, id, { action: 'join' });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.status).toBe('active');
  const set = Object.fromEntries(Object.entries(state).map(([k, v]) => [`state.${k}`, v]));
  if (Object.keys(set).length)
    await one.app.get(TenantDb).for(tenant).game_rooms.updateOne({ _id: id }, { $set: set });
  return { id, seat: r.body.seats.indexOf(ana.user.userId) as 0 | 1 };
};
/** A device that plays: it sends what the computer would do with what it sees. */
const player = (
  s: ClientSocket,
  roomId: string,
  seat: number,
  /** null: the hands stay still. */
  level: Difficulty | null,
  game: LiveGameId = 'roboring',
) => {
  const got: LiveSnap[] = [];
  let n = 0;
  let was: LiveInput = { x: 0, y: 0, b: 0 };
  const on = (snap: LiveSnap) => {
    if (snap.roomId === roomId) got.push(snap);
  };
  s.on('game-live:state', on);
  const t = setInterval(() => {
    const last = got.at(-1);
    // The computer thinks at every few steps; a picture may never fall on one of them.
    was =
      last && level
        ? liveBot(game, { ...last.s, t: last.s.t - (last.s.t % 12) }, seat, level, was)
        : { x: 0, y: 0, b: 0 };
    s.emit('game-live:input', { roomId, n: ++n, ...was });
  }, 33);
  return {
    got,
    stop: () => {
      clearInterval(t);
      s.off('game-live:state', on);
    },
  };
};

let keys: Record<string, string>;
beforeAll(async () => {
  // The same signing keys on both, as in production.
  const kp = generateKeyPairSync('ed25519');
  keys = {
    JWT_PRIVATE_KEY: kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    JWT_PUBLIC_KEY: kp.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  };
  one = await startHarness(keys);
  two = await startHarness(keys, { dbName: one.dbName });
  const o = await registerTenant(one);
  ana = o.session;
  tenant = ana.tenant.tenantId;
  ben = await inviteAndLogin(one, ana, o.slug, 'Ben Two');
  cai = await inviteAndLogin(one, ana, o.slug, 'Cai Three');
}, 60_000);
afterAll(async () => {
  await two?.close(false);
  await one?.close();
});

describe('live games', () => {
  it('a server that stops takes only its own connections with it', async () => {
    const three = await startHarness(keys, { dbName: one.dbName });
    const stays = await connect(one, ana.accessToken);
    const goes = await connect(three, ben.accessToken);
    let cut = false;
    stays.on('disconnect', () => (cut = true));
    await three.close(false);
    await until(async () => !goes.connected);
    await new Promise((r) => setTimeout(r, 500));
    expect([cut, stays.connected]).toEqual([false, true]);
    stays.close();
  }, 60_000);

  it('two accounts on two servers play, both see the same, and the better one wins', async () => {
    const { id, seat } = await start('roboring', { scores: [1, 1] });
    const [a, b] = await Promise.all([
      connect(one, ana.accessToken),
      connect(two, ben.accessToken),
    ]);
    const other = (1 - seat) as 0 | 1;
    const pa = player(a, id, seat, 'impossible');
    const pb = player(b, id, other, 'beginner');
    const end = await until(async () => {
      const r = await see(ana, id);
      return r.status === 'finished' && r;
    }, 60_000);
    expect(end.result!.winners).toEqual([ana.user.userId]);
    expect(pa.got.length).toBeGreaterThan(40);
    expect(pb.got.length).toBeGreaterThan(40);
    // One server ran it: at one moment there is one picture.
    const seen = new Map(pa.got.map((x) => [x.s.t, JSON.stringify(x.s)]));
    const same = pb.got.filter((x) => seen.get(x.s.t) === JSON.stringify(x.s)).length;
    expect(same / pb.got.length).toBeGreaterThan(0.9);
    // The other's hands are used too.
    expect(pa.got.at(-1)!.n[other]).toBeGreaterThan(20);
    expect((await see(ben, id)).result!.winners).toEqual([ana.user.userId]);
    pa.stop();
    pb.stop();
    a.close();
    b.close();
  }, 80_000);

  it('goes on from the score the room has, and one goal ends it', async () => {
    const { id, seat } = await start('puckclash', { scores: [6, 6], left: 60 * 90 });
    const [a, b] = await Promise.all([
      connect(two, ana.accessToken),
      connect(two, ben.accessToken),
    ]);
    const pa = player(a, id, seat, 'impossible', 'puckclash');
    const pb = player(b, id, (1 - seat) as 0 | 1, 'beginner', 'puckclash');
    const end = await until(async () => {
      const r = await see(ana, id);
      return r.status === 'finished' && r;
    }, 100_000);
    expect(pa.got[0]!.s.score).toEqual([6, 6]);
    expect(Math.max(...Object.values(end.result!.scores!))).toBe(7);
    pa.stop();
    pb.stop();
    a.close();
    b.close();
  }, 110_000);

  it('somebody else can’t play in it, and nobody can say who won', async () => {
    const { id, seat } = await start('puckclash');
    const c = await connect(one, cai.accessToken);
    const p = player(c, id, seat, 'impossible', 'puckclash');
    await new Promise((r) => setTimeout(r, 1_000));
    expect(p.got).toHaveLength(0);
    p.stop();
    c.close();
    const lie = { scores: [7, 0], left: 0, over: true, winners: [seat], reason: '' };
    expect((await act(one, ana, id, { action: 'move', move: lie })).status).toBe(409);
    await act(one, ana, id, { action: 'tick', live: lie });
    expect((await see(ana, id)).status).toBe('active');
    // Leaving a game that has begun is losing it.
    const a = await connect(one, ana.accessToken);
    const b = await connect(one, ben.accessToken);
    const [pa, pb] = [
      player(a, id, seat, 'easy', 'puckclash'),
      player(b, id, (1 - seat) as 0 | 1, 'easy', 'puckclash'),
    ];
    await until(async () => pa.got.length > 5);
    await until(async () => (await see(ana, id)).moves >= 2);
    expect((await act(one, ana, id, { action: 'leave' })).status).toBe(200);
    expect((await see(ben, id)).result!.winners).toEqual([ben.user.userId]);
    for (const x of [pa, pb]) x.stop();
    a.close();
    b.close();
  }, 40_000);

  it('nothing moves before the 3, 2, 1 of a match is over', async () => {
    const { id, seat } = await start('puckclash');
    const at = Date.now() + 4_000;
    await one.app
      .get(TenantDb)
      .for(tenant)
      .game_rooms.updateOne({ _id: id }, { $set: { startedAt: new Date(at).toISOString() } });
    const a = await connect(one, ana.accessToken);
    const b = await connect(one, ben.accessToken);
    const [pa, pb] = [
      player(a, id, seat, 'easy', 'puckclash'),
      player(b, id, (1 - seat) as 0 | 1, 'easy', 'puckclash'),
    ];
    await until(async () => pa.got.length > 3);
    expect(pa.got.at(-1)!.s).toMatchObject({ t: 0, phase: 'ready' });
    expect(pa.got.at(-1)!.wait).toBeNull();
    await until(async () => pa.got.at(-1)!.s.phase === 'play');
    expect(Date.now()).toBeGreaterThan(at);
    for (const x of [pa, pb]) x.stop();
    a.close();
    b.close();
  }, 30_000);

  it('waits for a lost connection; who doesn’t come back loses', async () => {
    const { id, seat } = await start('roboring');
    const other = (1 - seat) as 0 | 1;
    const a = await connect(one, ana.accessToken);
    let b = await connect(two, ben.accessToken);
    const pa = player(a, id, seat, 'easy');
    let pb = player(b, id, other, 'easy');
    await until(async () => pa.got.some((x) => !x.wait));
    pb.stop();
    b.close();
    const w = await until(async () => pa.got.findLast((x) => x.wait) ?? false);
    expect(w.wait!.seat).toBe(other);
    // Back in time: it goes on.
    b = await connect(two, ben.accessToken);
    pb = player(b, id, other, 'easy');
    await until(async () => pb.got.length > 0 && !pb.got.at(-1)!.wait);
    pb.stop();
    b.close();
    const end = await until(async () => {
      const r = await see(ana, id);
      return r.status === 'finished' && r;
    }, 40_000);
    expect(end.result!.winners).toEqual([ana.user.userId]);
    expect(end.result!.reason).toBe('lost the connection');
    pa.stop();
    a.close();
  }, 70_000);

  it('three race on two servers; one leaves and one loses the connection, the last one wins', async () => {
    const made = await api<RoomView & Err>(one, 'POST', '/v1/games/rooms', {
      token: ana.accessToken,
      body: { game: 'gridrivals', mode: 'group', clientId: uuidv7(), visibility: 'private', invite: [ben.user.userId, cai.user.userId] }, // prettier-ignore
    });
    expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
    const id = made.body.roomId;
    for (const s of [ben, cai]) await act(one, s, id, { action: 'join' });
    const began = await act(one, ana, id, { action: 'start' });
    expect(began.body.status, JSON.stringify(began.body)).toBe('active');
    const seatOf = (s: Session) => began.body.seats.indexOf(s.user.userId);
    const [a, b, c] = await Promise.all([
      connect(one, ana.accessToken),
      connect(two, ben.accessToken),
      connect(two, cai.accessToken),
    ]);
    const pa = player(a, id, seatOf(ana), 'hard', 'gridrivals');
    const pb = player(b, id, seatOf(ben), 'hard', 'gridrivals');
    const pc = player(c, id, seatOf(cai), 'hard', 'gridrivals');
    const car = (s: Session) => (pa.got.at(-1)?.s as GridState | undefined)?.c[seatOf(s)];
    await until(async () => [ana, ben, cai].every((s) => (car(s)?.v ?? 0) > 60));
    // Ben presses Leave: the race goes on.
    pb.stop();
    expect((await act(two, ben, id, { action: 'leave' })).status).toBe(200);
    await until(async () => !!car(ben)?.out);
    expect((await see(ana, id)).status).toBe('active');
    expect(car(cai)!.out).toBe(false);
    // Cai's connection is gone for good: only Ana is left.
    pc.stop();
    const end = await until(async () => {
      const r = await see(ana, id);
      return r.status === 'finished' && r;
    }, 40_000);
    expect(end.result!.winners).toEqual([ana.user.userId]);
    pa.stop();
    for (const s of [a, b, c]) s.close();
  }, 80_000);

  it.each(DUEL_IDS)(
    '%s: two play it to the end, and who only stands there loses',
    async (game) => {
      // One round is left, so that nearly all of them are quick.
      // Head Football needs two goals: one alone may be an own goal, as in the real game.
      const each = { bladeduel: 2, skyjoust: 4, headfootball: 3 }[game as string] ?? 1;
      const { id, seat } = await start(game, {
        scores: [each, each],
        // These two always run to the end of their clock.
        ...(game === 'kitchenrush' || game === 'shadowheist' ? { left: 60 * 55 } : {}),
      });
      const on = await Promise.all([connect(one, ana.accessToken), connect(two, ben.accessToken)]);
      const pa = player(on[0], id, seat, 'impossible', game);
      const pb = player(on[1], id, 1 - seat, null, game);
      const end = await until(async () => {
        const r = await see(ana, id);
        return r.status === 'finished' && r;
      }, 100_000);
      expect(end.result!.winners).toEqual([ana.user.userId]);
      expect(pb.got.length).toBeGreaterThan(20);
      for (const p of [pa, pb]) p.stop();
      for (const s of on) s.close();
    },
    120_000,
  );

  it('no new live game starts when very many run, and one that is over makes room', async () => {
    const cfg = one.app.get<AppConfig>(APP_CONFIG);
    const max = cfg.LIVE_GAMES_MAX;
    const redis = one.app.get<Redis>(REDIS);
    const fakes = Array.from({ length: 50 }, (_, i) => `gl:own:test:${i}`);
    const make = () =>
      api<RoomView & Err>(one, 'POST', '/v1/games/rooms', {
        token: ana.accessToken,
        body: { game: 'bladeduel', mode: 'two', clientId: uuidv7(), visibility: 'private', invite: [ben.user.userId] }, // prettier-ignore
      });
    try {
      // Other suites may play at the same moment on the same Redis: they are far from this many.
      cfg.LIVE_GAMES_MAX = 50;
      const fill = (at: number) =>
        redis.zadd(LIVE_GAMES_KEY, ...fakes.flatMap((k) => [String(at), k]));
      await fill(Date.now());
      const no = await make();
      expect(no.status).toBe(409);
      expect(no.body.error!.message).toContain('play with the computer');
      // Nothing heard of them for a while: they do not count any more.
      await fill(Date.now() - 10_000);
      expect((await make()).status).toBeLessThan(300);
    } finally {
      cfg.LIVE_GAMES_MAX = max;
      await redis.zrem(LIVE_GAMES_KEY, ...fakes);
    }
  });

  it('last bot standing: three play to the end', async () => {
    const made = await api<RoomView & Err>(one, 'POST', '/v1/games/rooms', {
      token: ana.accessToken,
      body: { game: 'lastbot', mode: 'group', clientId: uuidv7(), visibility: 'private', invite: [ben.user.userId, cai.user.userId] }, // prettier-ignore
    });
    const id = made.body.roomId;
    for (const s of [ben, cai]) await act(one, s, id, { action: 'join' });
    const began = await act(one, ana, id, { action: 'start' });
    const seats = began.body.seats;
    const on = await Promise.all(
      [ana, ben, cai].map(async (s, i) => {
        const socket = await connect(i ? two : one, s.accessToken);
        const seat = seats.indexOf(s.user.userId);
        return { socket, p: player(socket, id, seat, i ? 'beginner' : 'hard', 'lastbot') };
      }),
    );
    const end = await until(async () => {
      const r = await see(ben, id);
      return r.status === 'finished' && r;
    }, 90_000);
    expect(end.result!.winners).toEqual([ana.user.userId]);
    expect(on[1]!.p.got.length).toBeGreaterThan(100);
    for (const x of on) {
      x.p.stop();
      x.socket.close();
    }
  }, 110_000);
});
