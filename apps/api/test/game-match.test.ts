import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  SAM_TERMS_VERSION,
  uuidv7,
  type GamerNames,
  type GamingArena,
  type GamingProfile,
  type LeaderboardRow,
  type MatchFinder,
  type MyChallenges,
  type MyGames,
  type MyMatches,
  type MyParty,
  type NotificationPage,
  type OnlinePlayers,
  type PanelLaunchTicket,
  type PanelPersonInput,
  type RoomReward,
  type RoomView,
  type Session,
  type SoloSession,
  type WatchRow,
  type WatchView,
} from '@sampledge/contracts';
import { GameChallengeService } from '../src/games-hub/game-challenge.service.js';
import { GameMatchService } from '../src/games-hub/game-match.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import {
  api,
  connect,
  device,
  inviteAndLogin,
  nextEvent,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

/**
 * Find an Opponent (docs/multiplayer.md) with accounts that have nothing to do with each other:
 * members of MADP's panels and people of two companies.
 */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
let h: Harness;
let db: TenantDb;
let key = '';
/** ana, ben, cai: panel members. gus: somebody else's company. kid: a teen MADP let in. */
let ana: Session, ben: Session, cai: Session, gus: Session, kid: Session;
let acme: Session, ravi: Session;
let net = '';

type Err = { error?: { message: string } };
const as = <T = Err>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const post = <T = Err>(s: Session, path: string, body: unknown = {}) =>
  as<T>(s, 'POST', `/v1/games/match/${path}`, body);
const get = <T>(s: Session, path = '') => as<T>(s, 'GET', `/v1/games/match${path && `/${path}`}`);
const find = async (s: Session, body: Record<string, unknown> = {}) => {
  const r = await post<MatchFinder>(s, 'find', body);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body;
};
const accept = (s: Session, f: MatchFinder, yes = true) =>
  post<MatchFinder>(s, 'offer', { offerId: f.offer!.offerId, accept: yes });
const room = async (s: Session, id: string) =>
  (await as<RoomView>(s, 'GET', `/v1/games/rooms/${id}`)).body;
const act = (s: Session, id: string, body: Record<string, unknown>) =>
  as<RoomView & Err>(s, 'POST', `/v1/games/rooms/${id}/actions`, body);
const until = async <T>(fn: () => Promise<T | null | undefined | false>): Promise<T> => {
  for (let i = 0; i < 60; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('It never happened');
};
/** Both screens have the room open: 3-2-1. */
const come = async (id: string, ...who: Session[]) => {
  for (const s of who) await post(s, `rooms/${id}/here`);
};
/** Both press Find: that is their yes. The room, seen by each. */
const meet = async (a: Session, b: Session, game: string | null, extra = {}) => {
  await Promise.all([a, b].map((s) => post(s, 'cancel')));
  // They may have met before: that only takes longer.
  await db.for(net).game_meets.updateMany({}, { $set: { at: new Date(Date.now() - DAY) } });
  // Results of earlier tests must not keep them apart.
  await db.for(net).game_ratings.deleteMany({});
  await find(a, { game, ...extra });
  const f = await find(b, { game, ...extra });
  expect(f.status, JSON.stringify(f)).toBe('matched');
  const id = f.roomId!;
  expect((await get<MatchFinder>(a)).body).toMatchObject({ status: 'matched', roomId: id });
  await come(id, a, b);
  return { id, a: await room(a, id), b: await room(b, id) };
};
/** Plays until the game is over; the first to move wins at tic-tac-toe. */
const playOut = async (id: string, a: Session, b: Session) => {
  const v = await room(a, id);
  const [x, y] = v.toMove[0] === v.seats[v.mySeat!] ? [a, b] : [b, a];
  for (const [s, cell] of [
    [x, 0],
    [y, 3],
    [x, 1],
    [y, 4],
    [x, 2],
  ] as const) {
    const r = await act(s, id, { action: 'move', move: { cell } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  }
  return { winner: x, loser: y };
};

/** Nobody was told about a waiting player yet. */
const clearAsks = async () => {
  const { Redis } = await import('ioredis');
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
  const keys = await redis.keys(`gm:ask:${net}:*`);
  if (keys.length) await redis.del(...keys);
  redis.disconnect();
};

const person = (id: string, over: Partial<PanelPersonInput> = {}): PanelPersonInput => ({
  personId: `demo-${id}`,
  displayName: `Demo Secret${id}`,
  audience: 'adult',
  accounts: [{ panel: 't2o', externalUserId: `demo-t2o-${id}` }],
  noticeAt: new Date(Date.now() - 20 * DAY).toISOString(),
  ...over,
});
const admin = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, `/v1/panel-network/admin/${path}`, { token: MADP, body });
const open = async (id: string): Promise<Session> => {
  const t = await api<PanelLaunchTicket>(h, 'POST', '/v1/panel-network/launch', {
    token: key,
    body: {
      externalUserId: `demo-t2o-${id}`,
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
  expect((await admin('PATCH', 'settings', { enabled: true })).status).toBe(200);
  const p = await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  expect(p.status, JSON.stringify(p.body)).toBe(200);
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  const r = await admin('POST', 'people', {
    people: [
      person('ana'),
      person('ben'),
      person('cai'),
      person('kid', {
        audience: 'teen',
        teenAccess: true,
        guardianConsentAt: new Date(Date.now() - 20 * DAY).toISOString(),
      }),
    ],
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  [ana, ben, cai, kid] = [
    await open('ana'),
    await open('ben'),
    await open('cai'),
    await open('kid'),
  ];
  net = ana.tenant.tenantId;
  const globex = await registerTenant(h, 'Globex Panels');
  const l = await api<Session>(h, 'POST', '/v1/network/link', {
    token: globex.session.accessToken,
    body: { device: device('Gus') },
  });
  gus = l.body;
  const a = await registerTenant(h, 'Acme Research');
  acme = a.session;
  ravi = await inviteAndLogin(h, acme, a.slug, 'Ravi Kumar');
}, 90_000);
afterAll(() => h?.close());

describe('finding an opponent', () => {
  it('Games: two people who don’t know each other, from the search to the result', async () => {
    const waiting = await find(ana, { game: 'tictactoe' });
    expect(waiting).toMatchObject({ status: 'searching', game: 'tictactoe', waiting: 0 });

    const f = await find(gus, { game: 'tictactoe' });
    // Looking for it was the yes of both: nobody is asked again.
    expect(f).toMatchObject({ status: 'matched', game: 'tictactoe', offer: null });
    const done = f;
    expect((await get<MatchFinder>(ana)).body).toMatchObject({
      status: 'matched',
      game: 'tictactoe',
      roomId: done.roomId,
    });

    // It begins when both screens are there, however often each says so.
    const early = await room(ana, done.roomId!);
    expect(early).toMatchObject({ status: 'lobby', connect: { me: false, them: false } });
    for (const secret of ['Secret', 'Demo', 'T2O', 't2o', gus.user.userId])
      expect(JSON.stringify(early)).not.toContain(secret);
    await come(done.roomId!, ana, ana);
    expect(await room(gus, done.roomId!)).toMatchObject({
      status: 'lobby',
      connect: { me: false, them: true },
    });
    await Promise.all([come(done.roomId!, gus, gus), come(done.roomId!, ana)]);

    const v = await room(ana, done.roomId!);
    expect(v.status).toBe('active');
    expect(Date.parse(v.startedAt!)).toBeGreaterThan(v.serverNow); // 3-2-1
    expect(v.match).toMatchObject({ source: 'random', rated: true, connect: 'none', code: null });
    expect(v.connect).toBeUndefined();
    const them = v.members.find((m) => m.userId !== ana.user.userId)!;
    expect(them).toMatchObject({ kind: 'player', name: expect.stringMatching(/^\w+ \w+ \d{4}$/) });
    expect(JSON.stringify(v)).not.toContain(gus.user.userId);
    expect(JSON.stringify(await room(gus, done.roomId!))).not.toContain(ana.user.userId);
    // The id they got opens nothing.
    expect((await as(ana, 'GET', `/v1/network/people/${them.userId}`)).status).toBe(404);

    const { winner } = await playOut(done.roomId!, ana, gus);
    const end = await room(winner, done.roomId!);
    expect(end.status).toBe('finished');
    expect(end.result!.winners).toEqual([winner.user.userId]);

    // Both hear what it gave: the winner their SampCoins, the other nothing, and nobody else asks.
    const gave = (s: Session) =>
      until(
        async () =>
          (
            await as<{ reward: RoomReward | null }>(
              s,
              'GET',
              `/v1/games/rooms/${done.roomId}/reward`,
            )
          ).body.reward,
      );
    expect((await gave(winner)).points).toBeGreaterThan(0);
    expect((await gave(winner === ana ? gus : ana)).points).toBe(0);
    expect((await as(cai, 'GET', `/v1/games/rooms/${done.roomId}/reward`)).status).toBe(404);

    // Statistics, history and rating of the match; nothing in the bell.
    const h1 = await until(async () => {
      const x = (await get<MyMatches>(winner, 'history')).body;
      return x.history[0]?.ratingChange ? x : null;
    });
    expect(h1.history[0]).toMatchObject({ game: 'tictactoe', result: 'win' });
    expect(h1.history[0]!.ratingChange).toBeGreaterThan(0);
    expect(h1.games[0]).toMatchObject({ game: 'tictactoe', wins: 1, played: 1 });
    const other = winner === ana ? gus : ana;
    expect(JSON.stringify(h1)).not.toContain(other.user.userId);
    const mineNow = await until(async () => {
      const x = (await as<MyGames>(winner, 'GET', '/v1/games/me')).body;
      return x.history?.length ? x : null;
    });
    expect(mineNow.history[0]!.won).toBe(true);
    expect(JSON.stringify(mineNow)).not.toContain(other.user.userId);
    expect(Object.values(mineNow.history[0]!.withNames ?? {})).toHaveLength(1);
    const bell = (await as<NotificationPage>(other, 'GET', '/v1/notifications')).body.items;
    expect(bell.filter((n) => /^game_(result|start|joined)/.test(n.kind))).toEqual([]);
  });

  it('Brain Arena: the same engine, and the same questions for both', async () => {
    const m = await meet(ana, ben, 'brain-quickcalc', { difficulty: 'easy' });
    expect(m.a).toMatchObject({ kind: 'brainbattle', status: 'active', game: 'brain-quickcalc' });
    expect(m.a.settings.difficulty).toBe('easy');
    // Both give up their run: the race is over at once, with a result for both.
    for (const s of [ana, ben]) await act(s, m.id, { action: 'move', move: { forfeit: true } });
    const end = await room(ana, m.id);
    expect(end.status).toBe('finished');
  });

  it('a solo game is a race on the same puzzle', async () => {
    const m = await meet(ana, ben, 'sudoku');
    expect(m.a.kind).toBe('race');
    expect((m.a.board as { seed: number }).seed).toBe((m.b.board as { seed: number }).seed);
    await act(ana, m.id, { action: 'leave' });
  });

  /** As if these had been waiting for this long. */
  const waited = (ms: number) =>
    db.for(net).game_seekers.updateMany({}, { $set: { since: new Date(Date.now() - ms) } });
  const calm = async () => {
    await Promise.all([ana, ben, cai, gus].map((s) => post(s, 'cancel')));
    await db.for(net).game_meets.updateMany({}, { $set: { at: new Date(Date.now() - DAY) } });
    await db.for(net).game_ratings.deleteMany({});
  };

  it('the fourth match of the same two in a day says at once that it is not rated', async () => {
    await calm();
    for (const [i, want] of [true, true, true, false].entries()) {
      // Earlier today, long enough ago to be put together again at once.
      await db
        .for(net)
        .game_meets.updateMany(
          { at: { $gt: new Date(Date.now() - DAY / 2) } },
          { $set: { at: new Date(Date.now() - DAY / 2) } },
        );
      await find(ana, { game: 'tictactoe' });
      const f = await find(ben, { game: 'tictactoe' });
      expect(f.status, `match ${i + 1}: ${JSON.stringify(f)}`).toBe('matched');
      const id = f.roomId!;
      await come(id, ana, ben);
      for (const p of [ana, ben])
        expect((await room(p, id)).match!.rated, `match ${i + 1}`).toBe(want);
      await playOut(id, ana, ben);
      // The rating is written after the match; then it is taken out of the way.
      if (want)
        await until(async () => {
          const m = await db.for(net).game_meets.findOne({ roomId: id });
          return Object.keys(m?.change ?? {}).length === 2;
        });
      await db.for(net).game_ratings.deleteMany({});
      await Promise.all([ana, ben].map((p) => post(p, 'cancel')));
    }
  });

  /** These two want different games: `ana` is asked for the one `other` looks for. */
  const differ = async (other: Session): Promise<MatchFinder> => {
    await find(ana, { game: 'chess' });
    expect((await find(other, { game: 'dots' })).status).toBe('searching');
    await waited(6_000);
    expect((await post<MatchFinder>(other, 'beat')).body).toMatchObject({
      status: 'offered',
      offer: { accepted: true, theyAccepted: false },
    });
    const f = (await get<MatchFinder>(ana)).body;
    expect(f).toMatchObject({
      status: 'offered',
      offer: { game: 'dots', yourGame: 'chess', accepted: false, theyAccepted: true },
    });
    return f;
  };

  it('only who asked for another game is asked, and one yes is enough', async () => {
    await calm();
    const f = await differ(gus);
    // Pressed twice, on two devices: one match.
    const [x, y] = await Promise.all([accept(ana, f), accept(ana, f)]);
    const id = (await get<MatchFinder>(ana)).body.roomId!;
    expect(id).toBeTruthy();
    expect([x.status, y.status]).toEqual([200, 200]);
    expect((await get<MatchFinder>(gus)).body.roomId).toBe(id);
    expect(
      await db.for(net).game_rooms.countDocuments({ memberIds: ana.user.userId, status: 'lobby' }),
    ).toBe(1);
    await calm();
  });

  it('one who never comes: no game, nothing lost, and nothing old opens again', async () => {
    await calm();
    await find(ana, { game: 'dots' });
    const id = (await find(gus, { game: 'dots' })).roomId!;
    await come(id, ana);
    await db.for(net).game_rooms.updateOne({ _id: id }, {
      $set: { deadlineAt: Date.now() - 1, 'connect.until': Date.now() - 1 },
    } as never);
    const v = (await post<RoomView>(ana, `rooms/${id}/here`)).body;
    expect(v).toMatchObject({ status: 'expired', connect: { me: true, them: false } });
    // Too late: it does not begin after all.
    expect((await post<RoomView>(gus, `rooms/${id}/here`)).body.status).toBe('expired');
    for (const s of [ana, gus])
      expect((await get<MatchFinder>(s)).body).toMatchObject({ status: 'idle', resume: null });
    expect(await db.for(net).game_meets.countDocuments({ roomId: id })).toBe(0);
    await calm();
  });

  it('who cancels in the moment of the match calls it off for both', async () => {
    await calm();
    await find(ana, { game: 'dots' });
    const id = (await find(gus, { game: 'dots' })).roomId!;
    expect((await post<MatchFinder>(gus, 'cancel')).body.status).toBe('idle');
    expect((await room(ana, id)).status).toBe('cancelled');
    expect((await get<MatchFinder>(ana)).body.status).toBe('idle');
    await calm();
  });

  it('“any game” takes a game somebody asked for, from their own section first', async () => {
    await calm();
    await find(ana, { game: null, section: 'brain' });
    expect((await find(ben, { game: 'fourinrow' })).status).toBe('searching');
    const f = await find(gus, { game: null, section: 'games' });
    expect(f).toMatchObject({ status: 'matched', game: 'fourinrow' });
    await calm();
    // Games and Brain Arena are one list: nobody better came, so these two will do.
    await find(ana, { game: null, section: 'brain' });
    expect(await find(ben, { game: null, section: 'games' })).toMatchObject({
      status: 'searching',
      waiting: 0,
      others: 1,
    });
    await waited(6_000);
    expect((await post<MatchFinder>(ben, 'beat')).body.status).toBe('matched');
    await calm();
  });

  it('different games: they meet after a moment, and one can ask for theirs', async () => {
    await calm();
    await find(ana, { game: 'chess' });
    expect(await find(gus, { game: 'ludo' })).toMatchObject({
      status: 'searching',
      waiting: 0,
      others: 1,
    });
    await waited(6_000);
    const f = (await post<MatchFinder>(gus, 'beat')).body;
    expect(f.status).toBe('offered');
    const mine = (await get<MatchFinder>(ana)).body;
    const [other, own] = f.offer!.yourGame ? [gus, f] : [ana, mine];
    const them = other === gus ? ana : gus;
    expect(own.offer!.yourGame).not.toBe(own.offer!.game);
    // "Play mine": a new question for the one who had said yes to the other game.
    const s1 = (
      await post<MatchFinder>(other, 'offer', {
        offerId: f.offer!.offerId,
        accept: true,
        swap: true,
      })
    ).body;
    expect(s1.offer).toMatchObject({
      game: own.offer!.yourGame,
      accepted: true,
      theyAccepted: false,
    });
    // A yes to the game that was on the screen before doesn't count for the new one.
    const old = await post<MatchFinder>(them, 'offer', {
      offerId: f.offer!.offerId,
      accept: true,
      game: own.offer!.game,
    });
    expect(old.body.status).toBe('offered');
    const done = (await accept(them, f)).body;
    expect(done.status).toBe('matched');
    expect((await room(them, done.roomId!)).game).toBe(own.offer!.yourGame);
    await act(them, done.roomId!, { action: 'leave' });
  });

  it('a quiet search stays while the app is open, and goes when it is closed', async () => {
    await calm();
    const quiet = () =>
      db
        .for(net)
        .game_seekers.updateOne(
          { userId: ana.user.userId },
          { $set: { beatAt: new Date(Date.now() - 40_000) } },
        );
    await find(ana, { game: 'dots' });
    await quiet();
    expect((await find(gus, { game: 'dots' })).status).toBe('searching');
    await calm();
    const sock = await connect(h, ana.accessToken);
    try {
      await find(ana, { game: 'dots' });
      await quiet();
      expect((await find(gus, { game: 'dots' })).status).toBe('matched');
    } finally {
      sock.close();
    }
    await calm();
  });

  it('declining keeps the other one searching; those two have a pause, not a ban', async () => {
    await calm();
    const f = await differ(gus);
    expect((await accept(ana, f, false)).body.status).toBe('searching');
    const g = (await get<MatchFinder>(gus)).body;
    expect(g).toMatchObject({ status: 'searching', note: 'declined', game: 'dots' });
    expect((await post<MatchFinder>(gus, 'beat')).body.status).toBe('searching');
    await db
      .for(net)
      .game_seekers.updateMany({}, { $set: { 'passed.$[].until': new Date(0) } } as never);
    expect((await post<MatchFinder>(gus, 'beat')).body.status).toBe('offered');
    await accept(ana, (await get<MatchFinder>(ana)).body, false);
    // The next one is found at once.
    expect((await find(cai, { game: 'dots' })).status).toBe('matched');
    await calm();
  });

  it('who missed the offer is found again as soon as they look again', async () => {
    await calm();
    const f = await differ(cai);
    await db
      .for(net)
      .game_offers.updateOne({ _id: f.offer!.offerId }, { $set: { expiresAt: new Date(0) } });
    await h.app.get(GameMatchService).sweep();
    expect((await get<MatchFinder>(cai)).body.status).toBe('searching');
    expect((await find(ana, { game: 'dots' })).status).toBe('matched');
    await calm();
  });

  it('an offer nobody answers runs out: who accepted keeps looking', async () => {
    const f = await differ(cai);
    await db
      .for(net)
      .game_offers.updateOne({ _id: f.offer!.offerId }, { $set: { expiresAt: new Date(0) } });
    await h.app.get(GameMatchService).sweep();
    expect((await get<MatchFinder>(cai)).body).toMatchObject({
      status: 'searching',
      note: 'expired',
    });
    expect((await get<MatchFinder>(ana)).body.status).toBe('idle');
    // Too late to say yes.
    expect((await accept(ana, f)).body.status).toBe('idle');
    await post(cai, 'cancel');
  });

  it('cancelling while the other one is asked lets them search on', async () => {
    await calm();
    await differ(gus);
    expect((await post<MatchFinder>(gus, 'cancel')).body.status).toBe('idle');
    expect((await get<MatchFinder>(ana)).body.status).toBe('searching');
    expect((await post<MatchFinder>(ana, 'cancel')).body.status).toBe('idle');
  });

  it('nobody is ever in two matches, however many press at once', async () => {
    const all = [ana, ben, cai, gus];
    await db.for(net).game_meets.updateMany({}, { $set: { at: new Date(Date.now() - DAY) } });
    for (let round = 0; round < 4; round++) {
      await Promise.all(all.map((s) => post(s, 'cancel')));
      await Promise.all(all.map((s) => find(s, { game: 'fourinrow' })));
      const got = await until(async () => {
        const st = await Promise.all(
          all.map(async (s) => (await post<MatchFinder>(s, 'beat')).body),
        );
        return st.every((x) => x.status === 'matched') ? st : null;
      });
      const offers = got.map((x) => x.roomId!);
      expect(new Set(offers).size).toBe(2);
      for (const o of new Set(offers)) expect(offers.filter((x) => x === o)).toHaveLength(2);
    }
    await Promise.all(all.map((s) => post(s, 'cancel')));
  });

  it('close ratings first; somebody far apart only after a while', async () => {
    const t = db.for(net);
    await t.game_ratings.updateOne(
      { userId: cai.user.userId, game: 'chess' },
      {
        $set: {
          rating: 2000,
          games: 30,
          wins: 30,
          losses: 0,
          draws: 0,
          recent: [],
          updatedAt: new Date(),
        },
      } as never,
      { upsert: true },
    );
    await find(cai, { game: 'chess' });
    expect((await find(ana, { game: 'chess' })).status).toBe('searching');
    expect((await find(ben, { game: 'chess' })).status).toBe('matched');
    expect((await get<MatchFinder>(cai)).body.status).toBe('searching');
    await post(ben, 'cancel');
    await find(ana, { game: 'chess' });
    await t.game_seekers.updateMany({}, { $set: { since: new Date(Date.now() - 60_000) } });
    expect((await post<MatchFinder>(ana, 'beat')).body.status).toBe('matched');
    await Promise.all([ana, ben, cai].map((s) => post(s, 'cancel')));
  });

  it('games for people who know each other are not for strangers', async () => {
    for (const game of ['sketch', 'guesswho', 'brain-orgquiz'])
      expect((await post(ana, 'find', { game })).status, game).toBeGreaterThanOrEqual(400);
  });
});

describe('who may meet whom', () => {
  it('a teen never, whatever MADP switched on', async () => {
    expect((await as(kid, 'GET', '/v1/games/solo')).status).toBe(200); // the teen side is open
    for (const [m, p] of [
      ['POST', 'find'],
      ['GET', 'arena'],
      ['POST', 'rooms'],
      ['POST', 'join'],
    ])
      expect(
        (await as(kid, m!, `/v1/games/match/${p}`, m === 'POST' ? {} : undefined)).status,
      ).toBe(403);
  });

  it('MADP’s switches hold here too, also for somebody who is already looking', async () => {
    await find(ana, { game: 'dots' });
    expect((await admin('PATCH', 'settings', { sectionsOff: ['games'] })).status).toBe(200);
    try {
      await until(async () => (await post(ben, 'find', { game: 'dots' })).status === 403);
      expect((await post<MatchFinder>(ana, 'beat')).body.status).toBe('idle');
      expect((await post(ben, 'find', { game: 'brain-quickcalc' })).status).toBe(200);
      await post(ben, 'cancel');
    } finally {
      await admin('PATCH', 'settings', { sectionsOff: [] });
    }
    await until(async () => (await post(ben, 'find', { game: 'dots' })).status === 200);
    await post(ben, 'cancel');
  });

  it('blocked people never meet, and one press blocks a player in a match', async () => {
    const m = await meet(ben, cai, 'tictactoe');
    const them = m.a.members.find((x) => x.userId !== ben.user.userId)!.userId;
    expect((await post(ben, `rooms/${m.id}/block`, { userId: them })).status).toBe(200);
    expect((await room(ben, m.id)).status).toBe('finished');
    await find(ben, { game: 'dots' });
    expect((await find(cai, { game: 'dots' })).status).toBe('searching');
    const a = (await get<GamingArena>(cai, 'arena')).body;
    expect(a.seekers).toEqual([]);
    await Promise.all([ben, cai].map((s) => post(s, 'cancel')));
    await db.for(net).network_blocks.deleteMany({});
  });

  it('a company without the Network plays among its own people', async () => {
    await find(ana, { game: 'dots' });
    expect((await find(acme, { game: 'dots' })).status).toBe('searching');
    const f = await find(ravi, { game: 'dots' });
    expect(f.status).toBe('matched');
    expect((await get<MatchFinder>(ana)).body.status).toBe('searching');
    const done = f;
    // Colleagues know each other.
    expect((await room(ravi, done.roomId!)).members.map((m) => m.userId)).toContain(
      acme.user.userId,
    );
    await post(ana, 'cancel');
  });
});

describe('inside a match', () => {
  it('chat both ways, without contact details, links or rude words', async () => {
    const m = await meet(ana, gus, 'fourinrow');
    const say = (s: Session, text: string) =>
      post<RoomView & Err>(s, `rooms/${m.id}/chat`, { text });
    expect((await say(ana, 'Good luck!')).status).toBe(200);
    expect((await say(gus, '🔥')).status).toBe(200);
    for (const bad of ['call me 98765 43210', 'www.example.com', 'insta pe aao', 'f u c k'])
      expect([400, 422], bad).toContain((await say(ana, bad)).status);
    const v = await room(gus, m.id);
    expect(v.match!.chat.map((c) => c.text)).toEqual(['Good luck!', '🔥']);
    expect(v.match!.chat[1]!.big).toBe(true);
    // A move doesn't lose a message that was sent at the same time.
    const first = v.toMove[0] === gus.user.userId ? gus : ana;
    await Promise.all([
      act(first, m.id, { action: 'move', move: { col: 3 } }),
      say(ana, 'Nice move!'),
    ]);
    const after = await room(gus, m.id);
    expect(after.moves).toBe(1);
    expect(after.match!.chat).toHaveLength(3);
    // Nobody else reads or writes there.
    expect((await say(cai, 'hello')).status).toBe(404);
    expect((await as(cai, 'GET', `/v1/games/rooms/${m.id}`)).status).toBe(404);

    // Reported with what they wrote.
    const them = after.members.find((x) => x.userId !== gus.user.userId)!.userId;
    expect(
      (await post(gus, `rooms/${m.id}/report`, { reason: 'offensive', userId: them })).status,
    ).toBe(200);
    const rep = await db.for(net).network_reports.findOne({ reporterId: gus.user.userId });
    expect(rep).toMatchObject({ targetId: ana.user.userId, reason: 'inappropriate' });
    expect(rep!.details).toContain('Nice move!');
  });

  it('leaving ends it for the other one at once', async () => {
    const m = await meet(ana, gus, 'tictactoe');
    const first = m.a.toMove[0] === ana.user.userId ? ana : gus;
    const second = first === ana ? gus : ana;
    await act(first, m.id, { action: 'move', move: { cell: 0 } });
    await act(second, m.id, { action: 'move', move: { cell: 1 } });
    await act(second, m.id, { action: 'leave' });
    const v = await room(first, m.id);
    expect(v.status).toBe('finished');
    expect(v.result!.winners).toEqual([first.user.userId]);
    expect((await post(first, `rooms/${m.id}/vote`, { what: 'again' })).status).toBe(409);
  });

  it('a lost connection is noticed, and a turn has a time', async () => {
    const m = await meet(ana, gus, 'tictactoe');
    const first = m.a.toMove[0] === ana.user.userId ? ana : gus;
    const second = first === ana ? gus : ana;
    await act(first, m.id, { action: 'move', move: { cell: 0 } });
    await act(second, m.id, { action: 'move', move: { cell: 1 } });
    expect((await post<RoomView>(first, `rooms/${m.id}/here`)).body.status).toBe('active');
    const seen = (u: Session, ms: number) =>
      db
        .for(net)
        .game_rooms.updateOne(
          { _id: m.id },
          { $set: { 'members.$[m].seenAt': new Date(Date.now() - ms).toISOString() } } as never,
          { arrayFilters: [{ 'm.userId': u.user.userId }] },
        );
    await seen(second, 30_000);
    const away = (await post<RoomView>(first, `rooms/${m.id}/here`)).body;
    expect(away.status).toBe('active');
    expect(away.members.find((x) => x.userId !== first.user.userId)!.away).toBe(true);
    // They come back: everything is as it was.
    expect((await post<RoomView>(second, `rooms/${m.id}/here`)).body.moves).toBe(2);
    await seen(second, 120_000);
    const v = (await post<RoomView>(first, `rooms/${m.id}/here`)).body;
    expect(v.status).toBe('finished');
    expect(v.result).toMatchObject({ winners: [first.user.userId], reason: 'lost the connection' });

    const n = await meet(ana, gus, 'tictactoe');
    await db
      .for(net)
      .game_rooms.updateOne(
        { _id: n.id },
        { $set: { turnAt: Date.now() - 1, deadlineAt: Date.now() - 1, moves: 4 } },
      );
    const w = await room(ana, n.id);
    expect(w.status).toBe('finished');
    expect(w.result!.reason).toBe('ran out of time');
  });

  it('play again and connect happen when both want it', async () => {
    const m = await meet(ana, gus, 'tictactoe');
    await playOut(m.id, ana, gus);
    const vote = (s: Session, what: string) => post<RoomView>(s, `rooms/${m.id}/vote`, { what });
    // One wish to connect stays with who has it.
    expect((await vote(ana, 'connect')).body.match!.connect).toBe('mine');
    expect((await room(gus, m.id)).match!.connect).toBe('none');
    const links = () => db.for(net).network_connections.countDocuments({ userId: ana.user.userId });
    expect(await links()).toBe(0);

    expect((await vote(ana, 'again')).body.match!.nextRoomId).toBeNull();
    expect((await room(gus, m.id)).match!.again).toHaveLength(1);
    const next = (await vote(gus, 'again')).body.match!.nextRoomId!;
    expect((await room(ana, m.id)).match!.nextRoomId).toBe(next);
    await come(next, ana, gus);
    expect((await room(ana, next)).status).toBe('active');

    const both = (await vote(gus, 'connect')).body;
    expect(both.match!.connect).toBe('both');
    expect(await links()).toBe(1);
    // Now they know each other.
    expect(both.members.map((x) => x.userId)).toContain(ana.user.userId);
    await db.for(net).network_connections.deleteMany({});
    await act(ana, next, { action: 'leave' });
  });
});

describe('the Gaming Arena', () => {
  it('shows real numbers, who is looking and open rooms, by player name', async () => {
    const before = (await get<GamingArena>(ana, 'arena?section=games')).body;
    expect(before.searching).toBe(0);
    const socks = [await connect(h, gus.accessToken), await connect(h, ben.accessToken)];
    await until(async () => (await get<OnlinePlayers>(ana, 'players')).body.online === 2);
    await find(gus, { game: 'chess' });
    const r = await post<RoomView>(ben, 'rooms', {
      clientId: uuidv7(),
      game: 'ludo',
      mode: 'group',
      open: true,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const a = (await get<GamingArena>(ana, 'arena?section=games')).body;
    expect(a.searching).toBe(1);
    expect(a.online).toBe(2);
    socks.forEach((x) => x.close());
    expect(a.seekers).toHaveLength(1);
    expect(a.seekers[0]).toMatchObject({ game: 'chess' });
    expect(a.rooms).toHaveLength(1);
    expect(a.rooms[0]).toMatchObject({ game: 'ludo', players: 1, status: 'lobby' });
    expect(a.rooms[0]!.host.name).toBe(r.body.match!.players[ben.user.userId]!.name);
    const text = JSON.stringify(a);
    for (const s of [gus, ben]) expect(text).not.toContain(s.user.userId);
    expect((await get<GamingArena>(ana, 'arena?section=brain')).body.seekers).toEqual([]);

    // Play next to somebody's name.
    const f = await find(ana, { game: null, wants: a.seekers[0]!.key });
    expect(f).toMatchObject({ status: 'matched', game: 'chess' });
    await Promise.all([ana, gus].map((s) => post(s, 'cancel')));

    // Join, start, leave.
    const j = await post<RoomView>(ana, 'join', { roomId: r.body.roomId });
    expect(j.status, JSON.stringify(j.body)).toBe(200);
    expect(j.body.members.map((x) => x.kind)).toEqual(['player', undefined]);
    expect((await act(ben, r.body.roomId, { action: 'start' })).body.status).toBe('active');
    await act(ben, r.body.roomId, { action: 'leave' });
    expect((await room(ana, r.body.roomId)).status).toBe('finished');
  });

  it('a private room opens with its code only', async () => {
    const r = await post<RoomView>(ana, 'rooms', { clientId: uuidv7(), game: 'fourinrow' });
    const code = r.body.match!.code!;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect((await get<GamingArena>(gus, 'arena')).body.rooms).toEqual([]);
    expect((await post(gus, 'join', { roomId: r.body.roomId })).status).toBe(404);
    expect((await post(gus, 'join', { code: 'ZZZZZZ' })).status).toBe(404);
    const j = await post<RoomView>(gus, 'join', {
      code: ` ${code.toLowerCase().slice(0, 3)}-${code.slice(3)} `,
    });
    expect(j.status, JSON.stringify(j.body)).toBe(200);
    expect(j.body.status).toBe('active');
    expect(j.body.match!.code).toBeNull();
    // Friends count games in a room, not ratings.
    expect(j.body.match!.rated).toBe(false);
    await act(gus, r.body.roomId, { action: 'leave' });
  });

  it('a gaming name is what strangers see, and it never leads to the person', async () => {
    expect((await as(ben, 'PUT', '/v1/games/me/name', { name: 'Night Rider' })).status).toBe(200);
    await find(ben, { game: 'dots' });
    const a = (await get<GamingArena>(ana, 'arena')).body;
    expect(a.seekers.map((s) => s.name)).toEqual(['Night Rider']);
    await post(ben, 'cancel');
    const names = (await as<GamerNames>(ana, 'GET', '/v1/games/names')).body;
    expect(JSON.stringify(names)).not.toContain('Night Rider');
    const board = (
      await as<{ rows: LeaderboardRow[] }>(ana, 'GET', '/v1/games/leaderboard?period=all')
    ).body;
    expect(board.rows.map((x) => x.name)).toContain('Night Rider');
    expect(JSON.stringify(board)).not.toContain(ben.user.userId);
    const ranks = (await as(ana, 'GET', '/v1/games/ranks?period=all')).body;
    expect(JSON.stringify(ranks)).not.toContain(ben.user.userId);
    const top = (await get<{ rows: { name: string }[] }>(ana, 'top/tictactoe')).body;
    expect(top.rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(top)).not.toContain(gus.user.userId);
  });

  it('asks somebody playing the computer when a player waits, unless they switched it off', async () => {
    const [sa, sb] = [await connect(h, ana.accessToken), await connect(h, ben.accessToken)];
    try {
      await db.for(net).game_meets.deleteMany({});
      await db.for(net).game_ratings.deleteMany({});
      await as(ben, 'PUT', '/v1/games/me/prefs', { available: false });
      for (const s of [ana, ben]) await post(s, 'ping', { game: 'chess' });
      await clearAsks();
      // In a match they would not be asked.
      await db
        .for(net)
        .game_rooms.updateMany({ status: 'active' }, { $set: { status: 'finished' } });
      let wrong = 0;
      sb.on('game-match:waiting', () => wrong++);
      const heard = nextEvent(sa, 'game-match:waiting');
      await find(gus, { game: 'chess' });
      await post(gus, 'beat');
      expect(await heard).toMatchObject({ game: 'chess', key: expect.stringMatching(/^p/) });
      expect(wrong).toBe(0);
      expect((await find(ana, { game: 'chess' })).status).toBe('matched');
    } finally {
      sa.close();
      sb.close();
      await as(ben, 'PUT', '/v1/games/me/prefs', {});
      await Promise.all([ana, gus].map((s) => post(s, 'cancel')));
    }
  });

  it('tells people who like the game once a day that somebody waits', async () => {
    // ben played chess last week and isn't here now.
    const t = db.for(net);
    const one = (await t.game_scores.findOne({ userId: ana.user.userId }))!;
    const { _id, tenantId: _t, ...rest } = one;
    await t.game_scores.insertOne({
      ...rest,
      userId: ben.user.userId,
      game: 'checkers',
      sourceId: uuidv7(),
      at: new Date(Date.now() - 5 * DAY),
    });
    const { Redis } = await import('ioredis');
    const redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
    await redis.zrem(`gm:here:${net}`, ben.user.userId);
    redis.disconnect();
    for (let i = 0; i < 2; i++) {
      await find(gus, { game: 'checkers' });
      await t.game_seekers.updateMany({}, { $set: { since: new Date(Date.now() - 30_000) } });
      await post(gus, 'beat');
      await post(gus, 'cancel');
    }
    const bell = (await as<NotificationPage>(ben, 'GET', '/v1/notifications')).body.items.filter(
      (n) => n.kind === 'game_waiting',
    );
    expect(bell).toHaveLength(1);
    expect(bell[0]).toMatchObject({ messageId: 'find:checkers' });
    expect(JSON.stringify(bell)).not.toContain(gus.user.userId);
  });
});

describe('online players and challenges', () => {
  const list = async (s: Session, q = '') => (await get<OnlinePlayers>(s, `players${q}`)).body;
  const seen = (s: Session, n: number) =>
    until(async () => {
      const l = await list(s);
      return l.online === n ? l : null;
    });
  const ask = (s: Session, key: string, game: string) =>
    post<MyChallenges & Err>(s, 'challenges', { key, game });
  const reply = (s: Session, id: string, action: string) =>
    post<MyChallenges & Err>(s, 'challenges/answer', { id, action });
  const mine = async (s: Session) => (await get<MyChallenges>(s, 'challenges')).body.challenges;
  const prefs = (s: Session, p: object) => as(s, 'PUT', '/v1/games/me/prefs', p);
  let socks: Awaited<ReturnType<typeof connect>>[] = [];
  beforeEach(async () => {
    await db.for(net).game_challenges.deleteMany({});
    await db
      .for(net)
      .game_rooms.updateMany(
        { status: { $in: ['active', 'lobby'] } },
        { $set: { status: 'finished' } },
      );
    await Promise.all([ana, ben, cai, gus].map((s) => post(s, 'cancel')));
  });
  afterEach(async () => {
    socks.forEach((x) => x.close());
    socks = [];
    await Promise.all([ana, ben, cai, gus].map((s) => prefs(s, {})));
    await seen(cai, 0);
  });
  const on = async (...who: Session[]) => {
    for (const s of who) socks.push(await connect(h, s.accessToken));
  };

  it('lists who is really online, by player name, and says what they are doing', async () => {
    expect((await list(ana)).online).toBe(0);
    await on(ana, ben, gus);
    const l = await seen(ana, 2);
    expect(l).toMatchObject({ online: 2, available: 2, searching: 0, playing: 0, busy: 0 });
    expect(l.players.every((p) => p.open && p.state === 'available')).toBe(true);
    const text = JSON.stringify(l);
    for (const s of [ben, gus, kid]) expect(text).not.toContain(s.user.userId);
    expect(text).not.toContain('Secret');
    // A teen sees nobody and is seen by nobody.
    expect((await get(kid, 'players')).status).toBe(403);

    await find(gus, { game: 'chess' });
    expect((await list(ana)).players[0]).toMatchObject({ state: 'searching', game: 'chess' });
    await prefs(ben, { available: false });
    expect(await list(ana)).toMatchObject({ searching: 1, busy: 1, available: 0 });
    await prefs(ben, { hidden: true });
    expect((await list(ana)).online).toBe(1);
    await prefs(ben, {});
    await as(ben, 'PUT', '/v1/me/status', { availability: 'offline' });
    expect((await list(ana)).online).toBe(1);
    await as(ben, 'PUT', '/v1/me/status', { availability: 'auto' });
    expect((await list(ana)).online).toBe(2);
  });

  it('shows rank and results against people, per half, never of who keeps off the boards', async () => {
    await on(ana, ben);
    await seen(ana, 1);
    const scores = db.for(net).game_scores;
    const row = (game: string, mode: string, outcome: string) => ({
      _id: `standing-${game}-${mode}-${outcome}`,
      sourceId: `standing-${game}-${mode}-${outcome}`,
      userId: ben.user.userId,
      game,
      mode,
      outcome,
      won: outcome === 'win',
      points: 0,
      at: new Date().toISOString(),
    });
    const who = async (section: string) => (await list(ana, `?section=${section}`)).players[0]!;
    const before = (await who('games')).standing!;
    const brain = (await who('brain')).standing!;
    await scores.insertMany([
      row('chess', 'online', 'win'),
      row('snake', 'online', 'loss'),
      row('snake', 'online', 'left'),
      row('snake', 'computer', 'win'),
      row('sudoku', 'online', 'win'),
    ] as never);
    try {
      const games = (await who('games')).standing!;
      expect(games.rank.title).toBeTruthy();
      // Neither the unfinished match nor the one against the computer counts.
      expect(games.played - before.played).toBe(2);
      expect(games.wins - before.wins).toBe(1);
      expect((await who('brain')).standing!.wins - brain.wins).toBe(1);
      await prefs(ben, { leaderboards: false });
      expect((await who('games')).standing).toBeNull();
    } finally {
      await scores.deleteMany({ _id: { $regex: '^standing-' } } as never);
    }
  });

  it('finds a player by name, also when they are away, unless they hide', async () => {
    const r = await as(gus, 'PUT', '/v1/games/me/name', { name: 'Comet Rider' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const l = await list(ana, '?q=comet');
    expect(l.players).toHaveLength(1);
    expect(l.players[0]).toMatchObject({ name: 'Comet Rider', state: 'offline', open: true });
    expect((await list(ana, '?q=nobodyhere')).players).toEqual([]);
    await prefs(gus, { hidden: true });
    expect((await list(ana, '?q=comet')).players).toEqual([]);
    expect((await ask(ana, l.players[0]!.key, 'chess')).status).toBe(404);
  });

  for (const game of ['tictactoe', 'brain-quickcalc'])
    it(`${game}: a challenge between strangers starts the game on both sides`, async () => {
      await on(ana, gus);
      const l = await seen(ana, 1);
      const heard = nextEvent(socks[1]!, 'game-match:challenges');
      const sent = await ask(ana, l.players[0]!.key, game);
      expect(sent.status, JSON.stringify(sent.body)).toBe(200);
      expect(sent.body.challenges[0]).toMatchObject({ mine: true, status: 'open', game });
      const c = (await heard).challenges[0]!;
      expect(c).toMatchObject({ mine: false, status: 'open', game });
      expect(c.expiresAt - c.createdAt).toBe(45_000);
      expect(JSON.stringify(c)).not.toContain(ana.user.userId);
      expect((await reply(ana, c.id, 'accept')).status).toBe(403);
      const back = nextEvent(
        socks[0]!,
        'game-match:challenges',
        (e) => e.challenges[0]?.status === 'accepted',
      );
      const yes = await reply(gus, c.id, 'accept');
      expect(yes.status, JSON.stringify(yes.body)).toBe(200);
      const id = yes.body.challenges[0]!.roomId!;
      expect((await back).challenges[0]!.roomId).toBe(id);
      // Said yes twice: the same match.
      const twice = await reply(gus, c.id, 'accept');
      expect(twice.body.challenges[0]).toMatchObject({ roomId: id, live: true });
      await come(id, gus, ana);
      const [x, y] = [await room(ana, id), await room(gus, id)];
      for (const v of [x, y]) expect(v).toMatchObject({ status: 'active', game });
      await until(async () => (await list(cai)).playing === 2);
      expect((await list(cai)).players.every((p) => !p.open)).toBe(true);
      await act(ana, id, { action: 'leave' });
    });

  it('declined, cancelled and not answered in time', async () => {
    await on(ana, gus);
    const key = (await seen(ana, 1)).players[0]!.key;
    const send = async () => (await ask(ana, key, 'chess')).body.challenges[0]!.id;
    let id = await send();
    expect((await reply(gus, id, 'decline')).status).toBe(200);
    expect((await mine(ana))[0]).toMatchObject({ id, status: 'declined' });
    id = await send();
    expect((await reply(gus, id, 'cancel')).status).toBe(403);
    expect((await reply(ana, id, 'cancel')).status).toBe(200);
    expect((await mine(gus))[0]).toMatchObject({ id, status: 'cancelled' });
    expect((await reply(gus, id, 'accept')).status).toBe(409);
    id = await send();
    await db.for(net).game_challenges.updateOne({ _id: id }, { $set: { expiresAt: new Date(0) } });
    expect(await h.app.get(GameChallengeService).sweep()).toBe(1);
    expect((await mine(ana))[0]).toMatchObject({ id, status: 'expired' });
    // Asked three times without a yes: enough for this hour.
    await reply(gus, await send(), 'decline');
    expect((await ask(ana, key, 'chess')).status).toBe(409);
    // The other way round is still open.
    const other = (await list(gus)).players[0]!.key;
    expect((await ask(gus, other, 'chess')).status).toBe(200);
  });

  it('respects who may challenge, blocks, and a player who left', async () => {
    await on(ana, gus);
    const key = (await seen(ana, 1)).players[0]!.key;
    for (const p of [{ available: false }, { invites: 'nobody' }, { invites: 'connections' }]) {
      await prefs(gus, p);
      expect((await list(ana)).players[0]!.open).toBe(false);
      expect((await ask(ana, key, 'chess')).status).toBe(409);
    }
    await prefs(gus, {});
    // The one who asked closed the app: no game against nobody.
    const id = (await ask(ana, key, 'chess')).body.challenges[0]!.id;
    socks[0]!.close();
    await until(async () => (await list(gus)).online === 0);
    expect((await reply(gus, id, 'accept')).status).toBe(409);
    expect((await ask(cai, key, 'chess')).status).toBe(404); // ana's key means nothing to cai
  });

  it('two yes in the same moment, and one who asked and comes back late: one match', async () => {
    await on(ana, gus);
    const key = (await seen(ana, 1)).players[0]!.key;
    const id = (await ask(ana, key, 'dots')).body.challenges[0]!.id;
    const both = await Promise.all([reply(gus, id, 'accept'), reply(gus, id, 'accept')]);
    for (const r of both) expect(r.status, JSON.stringify(r.body)).toBe(200);
    const roomId = both[0].body.challenges[0]!.roomId!;
    expect(both[1].body.challenges[0]!.roomId).toBe(roomId);
    await come(roomId, gus, ana);
    // The answer came while they had no connection, a minute ago: they still hear of it.
    await db
      .for(net)
      .game_challenges.updateOne(
        { _id: id },
        { $set: { answeredAt: new Date(Date.now() - 60_000) } },
      );
    expect((await mine(ana))[0]).toMatchObject({ id, status: 'accepted', roomId, live: true });
    await act(ana, roomId, { action: 'leave' });
    // The one who asked still learns that there is nothing to go into any more.
    expect(await mine(ana)).toMatchObject([{ id, status: 'accepted', live: false }]);
    expect(await mine(gus)).toEqual([]);
  });

  it('both ask each other at once: one game', async () => {
    await on(ana, gus);
    const [k1, k2] = [(await seen(ana, 1)).players[0]!.key, (await seen(gus, 1)).players[0]!.key];
    await ask(ana, k1, 'dots');
    const r = await ask(gus, k2, 'dots');
    expect(r.body.challenges[0]).toMatchObject({ status: 'accepted' });
    expect((await mine(ana))[0]!.roomId).toBe(r.body.challenges[0]!.roomId);
  });

  it('somebody who is away gets a notification and more time', async () => {
    await on(ana);
    const key = (await list(ana, '?q=comet')).players[0]!.key;
    const c = (await ask(ana, key, 'chess')).body.challenges[0]!;
    expect(c.expiresAt - c.createdAt).toBe(600_000);
    const bell = async () =>
      (await as<NotificationPage>(gus, 'GET', '/v1/notifications')).body.items.filter(
        (n) => n.messageId === `challenge:${c.id}`,
      );
    expect(await bell()).toHaveLength(1);
    expect(JSON.stringify(await bell())).not.toContain(ana.user.userId);
    const r = await reply(gus, c.id, 'accept');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await bell()).filter((n) => !n.doneAt)).toEqual([]);
  });

  // ---- Send the room (docs/multiplayer.md)
  const openRoom = async (s: Session, body: Record<string, unknown> = {}) => {
    const r = await post<RoomView & Err>(s, 'rooms', {
      clientId: uuidv7(),
      game: 'fourinrow',
      ...body,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body.roomId;
  };
  const send = (s: Session, id: string, key: string) =>
    post<MyChallenges & Err>(s, `rooms/${id}/invite`, { key });
  const keyOf = async (s: Session, q: string) =>
    (await list(s, `?q=${encodeURIComponent(q)}`)).players[0]!.key;

  it('a room is sent with one press and opened with one press', async () => {
    await as(ben, 'PUT', '/v1/games/me/name', { name: 'Ben Bolt' });
    await on(ana, ben, gus);
    await seen(ana, 2);
    const id = await openRoom(ana);
    const key = await keyOf(ana, 'ben bolt');
    const heard = nextEvent(socks[1]!, 'game-match:challenges');
    const r = await send(ana, id, key);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.challenges[0]).toMatchObject({ mine: true, invite: true, key, roomId: id });
    const c = (await heard).challenges[0]!;
    expect(c).toMatchObject({ mine: false, invite: true, roomId: id, game: 'fourinrow' });
    // Pressed again: asked once. A second player can be asked too.
    expect((await send(ana, id, key)).body.challenges).toHaveLength(1);
    expect((await send(ana, id, await keyOf(ana, 'comet'))).body.challenges).toHaveLength(2);
    // Only from inside, and only into a room that waits.
    expect((await send(cai, id, key)).status).toBe(404);

    const yes = await reply(ben, c.id, 'accept');
    expect(yes.status, JSON.stringify(yes.body)).toBe(200);
    expect(yes.body.challenges[0]).toMatchObject({ status: 'accepted', roomId: id, live: true });
    // Two are there: the game runs, and nobody else is asked into it any more.
    expect(await room(ana, id)).toMatchObject({ status: 'active' });
    expect((await mine(gus)).filter((x) => x.status === 'open')).toEqual([]);
    expect((await send(ana, id, await keyOf(ana, 'comet'))).status).toBe(409);
  });

  it('a room for more waits on, and a closed one says so', async () => {
    await on(ana, ben, gus);
    await seen(ana, 2);
    const id = await openRoom(ana, { game: 'ludo', mode: 'group', maxPlayers: 3 });
    for (const q of ['ben bolt', 'comet']) {
      const r = await send(ana, id, await keyOf(ana, q));
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
    expect((await reply(ben, (await mine(ben))[0]!.id, 'accept')).status).toBe(200);
    expect((await room(ana, id)).members.filter((m) => m.status === 'joined')).toHaveLength(2);
    const late = (await mine(gus))[0]!;
    await db.for(net).game_rooms.updateOne({ _id: id }, { $set: { status: 'cancelled' } } as never);
    expect(await mine(gus)).toEqual([]);
    expect((await reply(gus, late.id, 'accept')).status).toBe(409);
    expect(await h.app.get(GameChallengeService).sweep()).toBe(0);
  });

  it('finds friends by their real name and anybody by Player ID, never strangers by real name', async () => {
    await on(ana);
    const names = async (q: string) =>
      (await list(ana, `?q=${encodeURIComponent(q)}`)).players.map((p) => [p.name, p.friend]);
    expect(await names('secretcai')).toEqual([]);
    const link = (a: Session, b: Session) => ({
      userId: a.user.userId,
      otherUserId: b.user.userId,
      circle: 'friends' as const,
      connectedAt: new Date(),
    });
    const t = db.for(net);
    await t.network_connections.insertOne(link(ana, cai));
    await t.network_connections.insertOne(link(cai, ana));
    // Away, and with the name the app gave them.
    const hit = await names('secretcai');
    expect(hit).toEqual([[expect.any(String), 'Demo Secretcai']]);
    expect(await names(hit[0]![0]!)).toContainEqual(hit[0]);
    expect((await list(ana, '?friends=1')).players[0]).toMatchObject({
      friend: 'Demo Secretcai',
      state: 'offline',
    });
    const { playerId } = (await db
      .for(net)
      .gaming_identities.findOne({ userId: gus.user.userId }))!;
    for (const q of [playerId, playerId.toLowerCase().replaceAll('-', '')])
      expect(await names(q)).toEqual([['Comet Rider', undefined]]);
    await prefs(cai, { hidden: true });
    expect(await names('secretcai')).toEqual([]);
    await t.network_connections.deleteMany({});
  });
});

describe('Battle Rooms', () => {
  const battle = (s: Session, body: Record<string, unknown> = {}) =>
    post<RoomView & Err>(s, 'battle', { clientId: uuidv7(), ...body });
  const inside = (v: RoomView) => v.members.filter((m) => m.status === 'joined').length;
  const here = async (s: Session, id: string) => (await post<RoomView>(s, `rooms/${id}/here`)).body;
  const clear = async () => {
    await db.for(net).game_rooms.deleteMany({ status: { $in: ['lobby', 'active'] } });
    await Promise.all([ana, ben, cai, gus].map((s) => post(s, 'cancel')));
  };
  /** The time it waits is over. */
  const due = (id: string) =>
    db.for(net).game_rooms.updateOne({ _id: id }, {
      $set: { 'battle.startAt': Date.now() - 1, deadlineAt: Date.now() - 1 },
    } as never);

  it('Games: four press one button and play the same game', async () => {
    await clear();
    const a = await battle(ana, { game: 'ludo', size: 4 });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    const id = a.body.roomId;
    expect(inside(a.body)).toBe(1);
    // Pressed again: the same place.
    expect((await battle(ana, { game: 'ludo', size: 4 })).body.roomId).toBe(id);
    // Another number of players is another room.
    const three = (await battle(cai, { game: 'ludo', size: 3 })).body.roomId;
    expect(three).not.toBe(id);
    expect((await battle(ben, { game: 'ludo', size: 4 })).body.roomId).toBe(id);
    // Cai changes their mind: out of the other room, in this one.
    expect((await battle(cai, { game: null, size: 4, section: 'games' })).body.roomId).toBe(id);
    expect((await db.for(net).game_rooms.findOne({ _id: three }))!.status).toBe('cancelled');
    const list = (await get<GamingArena>(gus, 'arena?section=games')).body.rooms;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ players: 3, max: 4, fill: true, mode: 'group' });
    expect(list[0]!.faces).toHaveLength(3);
    const full = await battle(gus, { size: 4 });
    expect(full.body.roomId).toBe(id);
    expect(inside(full.body)).toBe(4);
    const text = JSON.stringify(full.body);
    for (const s of [ana, ben, cai]) expect(text).not.toContain(s.user.userId);
    await due(id);
    const v = await here(ben, id);
    expect(v.status).toBe('active');
    expect(v.seats).toHaveLength(4);
    for (const s of [ana, ben, cai, gus]) {
      const mine = await room(s, id);
      expect(mine.version).toBe(v.version);
      expect(mine.seats[mine.mySeat!]).toBe(s.user.userId);
    }
    // One leaves, three play on. A reload finds the way back.
    await act(gus, id, { action: 'leave' });
    expect((await room(ana, id)).status).toBe('active');
    expect((await get<MatchFinder>(ana)).body.resume).toMatchObject({
      roomId: id,
      status: 'active',
    });
    expect((await get<MatchFinder>(gus)).body.resume).toBeNull();
    await clear();
  });

  it('Brain Arena: two against two, team scores, and the same four again', async () => {
    await clear();
    let id = '';
    for (const s of [ana, ben, cai, gus]) {
      const r = await battle(s, { game: 'brain-quickcalc', size: 4, teams: true });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      id ||= r.body.roomId;
      expect(r.body.roomId).toBe(id);
    }
    const teams = (await room(ana, id)).members.map((m) => m.team);
    expect(teams).toEqual([0, 1, 0, 1]);
    await due(id);
    const v = await here(ana, id);
    expect(v.status).toBe('active');
    await db.for(net).game_rooms.updateOne({ _id: id }, {
      $set: { 'state.runs.0': { score: 40, won: true, summary: 'Demo' } },
    } as never);
    for (const s of [cai, ben, gus]) {
      const r = await act(s, id, { action: 'move', move: { forfeit: true } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    }
    const end = await room(ben, id);
    expect(end.status).toBe('finished');
    expect(end.result).toMatchObject({ teamScores: [40, 0], winningTeams: [0] });
    const won = async (s: Session) =>
      until(async () => {
        const top = (await get<MyMatches>(s, 'history')).body.history[0];
        return top?.game === 'brain-quickcalc' && top.against.name === '3 players' && top.result;
      });
    expect([await won(ana), await won(cai), await won(ben)]).toEqual(['win', 'win', 'loss']);

    const again = (s: Session) => post<RoomView>(s, `rooms/${id}/vote`, { what: 'again' });
    const all = await Promise.all([ana, ben, cai, gus].map(again));
    const next = new Set(all.map((r) => r.body.match?.nextRoomId));
    expect(next.size, JSON.stringify(all.map((r) => r.body))).toBe(1);
    const n = await room(cai, [...next][0]!);
    expect(n.status).toBe('active');
    expect(n.seats).toHaveLength(4);
    await clear();
  });

  it('pressed at the same moment: nobody is left alone, nobody is in two', async () => {
    for (let round = 0; round < 4; round++) {
      await clear();
      const people = [ana, ben, cai, gus];
      await Promise.all(people.map((s) => battle(s, { game: 'quickmath', size: 4 })));
      const mine = async (s: Session) => (await get<MatchFinder>(s)).body.resume?.roomId;
      for (let i = 0; i < 4; i++)
        for (const s of people) {
          const id = await mine(s);
          if (id) await here(s, id);
        }
      const ids = await Promise.all(people.map(mine));
      expect(new Set(ids).size, JSON.stringify(ids)).toBeLessThan(people.length);
      const rows = await db.for(net).game_rooms.find({ status: 'lobby' }).toArray();
      expect(rows.flatMap((r) => r.members.filter((m) => m.status === 'joined'))).toHaveLength(4);
      for (const r of rows)
        expect(r.members.filter((m) => m.status === 'joined').length).not.toBe(1);
    }
    await clear();
  });

  it('alone in the earliest room while the others met in a later one: moves over to them', async () => {
    await clear();
    const press = async (s: Session) =>
      (await battle(s, { game: 'quickmath', size: 4 })).body.roomId as string;
    const first = await press(ana);
    // Ben did not see Ana's room yet, as when both press at once.
    const rooms = db.for(net).game_rooms;
    await rooms.updateOne({ _id: first } as never, { $set: { status: 'active' } } as never);
    const later = await press(ben);
    expect(await press(cai)).toBe(later);
    await rooms.updateOne({ _id: first } as never, { $set: { status: 'lobby' } } as never);
    await here(ana, first);
    expect((await get<MatchFinder>(ana)).body.resume?.roomId).toBe(later);
    await clear();
  });

  it('blocked people are not put into one room; teens and closed sections stay out', async () => {
    await clear();
    const id = (await battle(ana, { game: 'ludo', size: 4 })).body.roomId;
    await db.for(net).network_blocks.insertOne({
      userId: ana.user.userId,
      blockedUserId: ben.user.userId,
      createdAt: new Date(),
    } as never);
    const other = (await battle(ben, { game: 'ludo', size: 4 })).body;
    expect(other.roomId).not.toBe(id);
    expect(JSON.stringify(await here(ben, other.roomId))).not.toContain(ana.user.userId);
    await db.for(net).network_blocks.deleteMany({});
    expect((await battle(kid, { game: 'ludo', size: 4 })).status).toBe(403);
    expect((await battle(ana, { game: 'chess', size: 4 })).status).toBe(400);
    expect((await battle(ana, { game: 'ludo', size: 4, teams: true })).status).toBe(400);
    await clear();
  });

  it('who closes the app gives the place back, and online players hear about a room', async () => {
    await clear();
    await clearAsks();
    const sock = await connect(h, gus.accessToken);
    await until(async () => (await get<OnlinePlayers>(ana, 'players')).body.online === 1);
    const told = nextEvent(sock, 'game-match:waiting');
    const id = (await battle(ana, { game: 'ludo', size: 4 })).body.roomId;
    expect(await told).toMatchObject({ game: 'ludo', roomId: id });
    sock.close();
    await battle(ben, { game: 'ludo', size: 4 });
    await db
      .for(net)
      .game_rooms.updateOne(
        { _id: id },
        { $set: { 'members.$[m].seenAt': new Date(Date.now() - 60_000).toISOString() } } as never,
        { arrayFilters: [{ 'm.userId': ana.user.userId }] },
      );
    const v = await here(ben, id);
    expect(v).toMatchObject({ status: 'lobby', hostId: ben.user.userId });
    expect(inside(v)).toBe(1);
    // Looking for one opponent instead: out of the room.
    await find(ben, { game: 'chess' });
    expect((await db.for(net).game_rooms.findOne({ _id: id }))!.status).toBe('cancelled');
    await clear();
  });

  it('a private 2v2 with a code: ready together, or not at all', async () => {
    await clear();
    const r = await post<RoomView & Err>(ana, 'rooms', {
      clientId: uuidv7(),
      game: 'quickmath',
      mode: 'teams',
      maxPlayers: 4,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const id = r.body.roomId;
    expect((await get<GamingArena>(gus, 'arena')).body.rooms).toEqual([]);
    await post(ben, 'join', { code: r.body.match!.code });
    await act(ana, id, { action: 'ready' });
    expect((await room(ben, id)).battle!.ready).toHaveLength(1);
    expect((await act(ben, id, { action: 'ready' })).body.status).toBe('active');
    await clear();
  });

  it('roulette: a game nobody named, for two', async () => {
    await clear();
    await db.for(net).game_meets.deleteMany({});
    const first = await find(ana, { game: null, roulette: true, section: 'games' });
    expect(first).toMatchObject({ status: 'searching', roulette: true });
    const f = await find(gus, { game: null, roulette: true, section: 'games' });
    expect(f.status).toBe('matched');
    expect(f.game).toBeTruthy();
    await clear();
  });
});

describe('Gaming Party', () => {
  type P = MyParty & Err;
  const mine = async (s: Session) => (await get<P>(s, 'party')).body;
  const find1 = async (s: Session, name: string) =>
    (await get<OnlinePlayers>(s, `players?q=${name}`)).body.players[0]!;
  const names = new Map<Session, string>();
  const ask = async (s: Session, whom: Session) =>
    post<P>(s, 'party/invite', { key: (await find1(s, names.get(whom)!)).key });
  const yes = async (s: Session) =>
    post<P>(s, 'party/answer', { id: (await mine(s)).invites[0]!.id, action: 'accept' });
  let socks: Awaited<ReturnType<typeof connect>>[] = [];
  beforeAll(async () => {
    names.set(ana, 'Partyana').set(ben, 'Partyben').set(cai, 'Partycai').set(gus, 'Partygus');
    for (const [s, name] of names)
      expect((await as(s, 'PUT', '/v1/games/me/name', { name })).status).toBe(200);
  });
  beforeEach(async () => {
    await db.for(net).game_parties.deleteMany({});
    await db.for(net).game_rooms.deleteMany({ status: { $in: ['lobby', 'active'] } });
    for (const s of [ana, ben, gus]) socks.push(await connect(h, s.accessToken));
    await until(async () => (await get<OnlinePlayers>(cai, 'players')).body.online === 3);
  });
  afterEach(async () => {
    socks.forEach((x) => x.close());
    socks = [];
    await until(async () => (await get<OnlinePlayers>(cai, 'players')).body.online === 0);
  });

  it('strangers get together, play one game after another, and stay together', async () => {
    const heard = nextEvent(socks[1]!, 'game-match:party');
    const r = await ask(ana, ben);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.party!.members).toMatchObject([{ me: true, leader: true, name: 'Partyana' }]);
    expect(r.body.party!.invited).toMatchObject([{ name: 'Partyben' }]);
    expect((await heard).invites[0]).toMatchObject({ from: { name: 'Partyana' }, size: 1 });
    // One who is alone has nobody to play with yet.
    const play = (s: Session, body: object) =>
      post<RoomView & Err>(s, 'party/play', { clientId: uuidv7(), ...body });
    expect((await play(ana, { game: 'chess', size: 2 })).status).toBe(409);
    expect((await yes(ben)).body.party!.members).toHaveLength(2);

    // Two: a game for two starts as soon as the other one comes.
    expect((await play(ben, { game: 'chess', size: 2 })).status).toBe(403);
    const one = await play(ana, { game: 'tictactoe', size: 2 });
    expect(one.status, JSON.stringify(one.body)).toBe(200);
    expect((await mine(ben)).party!.room).toMatchObject({ game: 'tictactoe', joined: false });
    const came = await post<RoomView & Err>(ben, 'party/enter');
    expect(came.status, JSON.stringify(came.body)).toBe(200);
    expect(came.body).toMatchObject({ roomId: one.body.roomId, status: 'active' });
    expect(JSON.stringify(came.body)).not.toContain(ana.user.userId);
    expect((await play(ana, { game: 'dots', size: 2 })).status).toBe(409);
    await playOut(one.body.roomId, ana, ben);
    expect((await mine(ben)).party).toMatchObject({ room: null });

    // A third one with the code; then a game from Brain Arena for all three.
    const code = (await mine(ana)).party!.code;
    expect((await post(gus, 'party/join', { code: 'ZZZZZZZ' })).status).toBe(404);
    expect((await post<P>(gus, 'party/join', { code })).body.party!.members).toHaveLength(3);
    expect((await play(ana, { game: 'chess', size: 2 })).status).toBe(400);
    const two = await play(ana, { game: 'brain-quickcalc', size: 3 });
    expect(two.status, JSON.stringify(two.body)).toBe(200);
    for (const s of [ben, gus]) await post(s, 'party/enter');
    for (const s of [ana, ben, gus]) await act(s, two.body.roomId, { action: 'ready' });
    expect(await room(gus, two.body.roomId)).toMatchObject({ status: 'active', max: 3 });
    const all = await mine(gus);
    expect(all.party!.members).toHaveLength(3);
    for (const s of [ana, ben]) expect(JSON.stringify(all)).not.toContain(s.user.userId);
    expect(JSON.stringify(all)).not.toContain('Secret');
  });

  it('others are only let into the free places when the host says so', async () => {
    await ask(ana, ben);
    await yes(ben);
    const r = await post<RoomView & Err>(ana, 'party/play', {
      clientId: uuidv7(),
      game: 'ludo',
      size: 4,
    });
    const id = r.body.roomId;
    const quick = () =>
      post<RoomView>(gus, 'battle', { clientId: uuidv7(), game: 'ludo', size: 4 });
    const own = (await quick()).body.roomId;
    expect(own).not.toBe(id);
    await act(gus, own, { action: 'leave' });
    await post(ben, 'party/enter');
    expect((await post(ben, `rooms/${id}/fill`)).status).toBe(409);
    // Not past the service, which knows what strangers may play.
    expect((await act(ana, id, { action: 'fill' })).status).toBe(409);
    expect((await post<RoomView>(ana, `rooms/${id}/fill`)).body.battle!.fill).toBe(true);
    expect((await quick()).body.roomId).toBe(id);
  });

  it('leaving, leading and taking out', async () => {
    await ask(ana, ben);
    await ask(ana, gus);
    for (const s of [ben, gus]) await yes(s);
    const key = async (s: Session, whom: Session) =>
      (await mine(s)).party!.members.find((m) => m.name === names.get(whom))!.key;
    expect(
      (await post(ben, 'party/member', { key: await key(ben, gus), action: 'remove' })).status,
    ).toBe(403);
    await post(ana, 'party/member', { key: await key(ana, ben), action: 'lead' });
    expect((await mine(gus)).party!.members[0]).toMatchObject({ name: 'Partyben', leader: true });
    await post(ben, 'party/member', { key: await key(ben, gus), action: 'remove' });
    expect((await mine(gus)).party).toBeNull();
    // The leader goes: the next one leads. The last one closes it.
    await post(ben, 'party/leave');
    expect((await mine(ana)).party!.members).toMatchObject([{ me: true, leader: true }]);
    await post(ana, 'party/leave');
    expect(await db.for(net).game_parties.countDocuments({})).toBe(0);
  });

  it('never two parties, never a teen, never blocked people', async () => {
    await ask(ana, gus);
    await ask(ben, gus);
    const { invites } = await mine(gus);
    expect(invites).toHaveLength(2);
    await Promise.all(
      invites.map((i) => post(gus, 'party/answer', { id: i.id, action: 'accept' })),
    );
    expect(
      await db.for(net).game_parties.countDocuments({ members: gus.user.userId } as never),
    ).toBe(1);
    expect((await get(kid, 'party')).status).toBe(403);
    expect((await post(kid, 'party')).status).toBe(403);
    expect((await post(ana, 'party/invite', { userId: ben.user.userId })).status).toBe(404);

    // A no is a no for a while; blocking keeps them apart from then on.
    await db.for(net).game_parties.deleteMany({});
    await ask(ana, ben);
    const id = (await mine(ben)).invites[0]!.id;
    await post(ben, 'party/answer', { id, action: 'decline' });
    expect((await ask(ana, ben)).status).toBe(409);
    await db.for(net).game_parties.deleteMany({});
    await ask(ana, ben);
    await yes(ben);
    await db.for(net).network_blocks.insertOne({
      userId: ana.user.userId,
      blockedUserId: ben.user.userId,
      createdAt: new Date(),
    } as never);
    expect((await mine(ben)).party).toBeNull();
    expect((await mine(ana)).party!.members).toHaveLength(1);
    const code = (await mine(ana)).party!.code;
    expect((await post(ben, 'party/join', { code })).status).toBe(404);
    await db.for(net).network_blocks.deleteMany({ userId: ana.user.userId });
  });

  it('a gaming profile shows results, never who somebody is or who they played', async () => {
    const m = await meet(ana, gus, 'tictactoe');
    const { winner, loser } = await playOut(m.id, ana, gus);
    const own = await until(async () => {
      const p = (await get<GamingProfile>(winner, 'profile')).body;
      return p.games.some((g) => g.game === 'tictactoe') ? p : null;
    });
    expect(own).toMatchObject({ me: true, key: null, hidden: false });
    expect(own.recent[0]).toMatchObject({ game: 'tictactoe', result: 'win', players: 2 });
    expect(own.games[0]).toMatchObject({ game: 'tictactoe', rank: 1, wins: 1 });
    expect(own.record.winRate).toBeGreaterThan(0);

    const k = (await find1(loser, names.get(winner)!)).key;
    const seen = (await get<GamingProfile>(loser, `profile/${k}`)).body;
    expect(seen).toMatchObject({ me: false, key: k, name: names.get(winner), open: true });
    expect(seen.record).toEqual(own.record);
    const text = JSON.stringify(seen);
    for (const x of [winner.user.userId, loser.user.userId, names.get(loser)!, 'Secret'])
      expect(text).not.toContain(x);
    // Somebody else's key opens nothing, and who keeps off the boards shows no results.
    expect((await get(cai, `profile/${k}`)).status).toBe(404);
    await as(winner, 'PUT', '/v1/games/me/prefs', { leaderboards: false });
    expect((await get<GamingProfile>(loser, `profile/${k}`)).body).toMatchObject({
      hidden: true,
      games: [],
      recent: [],
      record: { played: 0 },
    });
    await as(winner, 'PUT', '/v1/games/me/prefs', {});
  });

  it('a match is watched only when both allow it, without anything that is hidden', async () => {
    const m = await meet(ana, gus, 'tictactoe');
    const list = async (s: Session) =>
      (await get<{ matches: WatchRow[] }>(s, 'watch?section=games')).body.matches;
    const prefs = (s: Session, p: object) => as(s, 'PUT', '/v1/games/me/prefs', p);
    expect(await list(ben)).toEqual([]);
    expect((await get(ben, `watch/${m.id}`)).status).toBe(404);
    await prefs(ana, { watchable: true });
    expect(await list(ben)).toEqual([]);
    await prefs(gus, { watchable: true });
    expect(await list(ben)).toMatchObject([{ roomId: m.id, game: 'tictactoe', watching: 0 }]);
    expect(await list(ana)).toEqual([]); // plays in it
    expect((await get(kid, 'watch')).status).toBe(403);

    const heard = nextEvent(socks[0]!, 'game-match:watch');
    const v = (await get<WatchView>(ben, `watch/${m.id}`)).body;
    expect(v).toMatchObject({ status: 'active', watching: 1, winners: null });
    expect(v.board).toBeTruthy();
    expect(v.seats.map((s) => s.name).sort()).toEqual(['Partyana', 'Partygus']);
    for (const s of [ana, gus]) expect(JSON.stringify(v)).not.toContain(s.user.userId);
    expect(await heard).toMatchObject({ roomId: m.id, watching: 1, cheer: null });
    const cheer = nextEvent(socks[0]!, 'game-match:watch', (e) => e.cheer !== null);
    const c = await post<WatchView>(ben, `watch/${m.id}/cheer`, { emoji: '👏' });
    expect(c.body.cheers).toEqual({ '👏': 1 });
    expect((await cheer).cheer).toBe('👏');
    expect((await post(ben, `watch/${m.id}/cheer`, { emoji: 'x' })).status).toBe(400);
    // Watching is not playing.
    expect((await act(ben, m.id, { action: 'move', move: { cell: 8 } })).status).toBe(404);

    const { winner } = await playOut(m.id, ana, gus);
    const end = (await get<WatchView>(ben, `watch/${m.id}`)).body;
    expect(end.status).toBe('finished');
    expect(end.seats[end.winners![0]!]!.name).toBe(names.get(winner));

    // A race: only the scores, as its board would give the questions away.
    const race = await meet(ana, gus, 'brain-quickcalc');
    expect((await get<WatchView>(ben, `watch/${race.id}`)).body).toMatchObject({ board: null });
    // Hidden ships are never shown; a match is over for viewers when one player says stop.
    const fleet = await meet(ana, gus, 'fleet').catch(() => null);
    if (fleet) expect((await get(ben, `watch/${fleet.id}`)).status).toBe(404);
    const again = await meet(ana, gus, 'dots');
    expect((await get(ben, `watch/${again.id}`)).status).toBe(200);
    await prefs(gus, {});
    expect((await get(ben, `watch/${again.id}`)).status).toBe(404);
    await prefs(ana, {});
  });
});

describe('against the computer', () => {
  it('a solo game has a mark to beat', async () => {
    const s = await as<SoloSession & Err>(ana, 'POST', '/v1/games/solo', {
      clientId: uuidv7(),
      game: 'merge',
      mode: 'computer',
      difficulty: 'easy',
    });
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    expect(s.body.rules.startsWith('vs:')).toBe(false);
    const done = await as<SoloSession>(ana, 'POST', `/v1/games/solo/${s.body.sessionId}/finish`, {
      log: [],
      elapsedMs: 1000,
      abandon: true,
    });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
  });
});
