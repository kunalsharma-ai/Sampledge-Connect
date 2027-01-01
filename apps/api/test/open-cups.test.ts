import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  SAM_TERMS_VERSION,
  cupWeekStart,
  uuidv7,
  weeklyCups,
  type NotificationPage,
  type PanelLaunchTicket,
  type PanelPersonInput,
  type SeasonView,
  type Session,
  type TournamentView,
} from '@sampledge/contracts';
import { OpenCupsService } from '../src/games-hub/open-cups.service.js';
import { TournamentsService } from '../src/games-hub/tournaments.service.js';
import { TenantDb } from '../src/database/tenant-db.js';
import { api, device, registerTenant, startHarness, type Harness } from './harness.js';

/** Weekly cups and cups of members, among people who don't know each other. */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
const DAY = 86_400_000;
let h: Harness;
let db: TenantDb;
let key = '';
let net = '';
let ana: Session, ben: Session, cai: Session, dia: Session, eli: Session, kid: Session;

type Err = { error?: { message: string } };
type List = {
  everyone: boolean;
  canCreate: boolean;
  open: TournamentView[];
  running: TournamentView[];
  finished: TournamentView[];
};
const as = <T = Err>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const list = async (s: Session) => (await as<List>(s, 'GET', '/v1/games/tournaments')).body;
const view = async (s: Session, id: string) =>
  (await as<TournamentView>(s, 'GET', `/v1/games/tournaments/${id}`)).body;
const act = (s: Session, id: string, a: string) =>
  as<TournamentView & Err>(s, 'POST', `/v1/games/tournaments/${id}/${a}`);
const cups = () => h.app.get(OpenCupsService);
const sweep = () => h.app.get(TournamentsService).sweep();
const ledger = (id: string) =>
  db.for(net).reward_ledger.countDocuments({ key: { $regex: `^tournament:${id}` } });
const score = (s: Session, game: string, points: number, at = new Date(Date.now() - 1000)) =>
  db.for(net).game_scores.insertOne({
    _id: uuidv7(),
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
  } as never);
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
  await admin('PATCH', 'settings', { enabled: true });
  await admin('PUT', 'panels/t2o', {
    name: 'T2O',
    origins: ['https://t2o.example.invalid'],
    enabled: true,
    listing: 'notice',
  });
  key = (await admin<{ key: string }>('POST', 'panels/t2o/key')).body.key;
  const ids = ['ana', 'ben', 'cai', 'dia', 'eli'];
  const r = await admin('POST', 'people', {
    people: [
      ...ids.map((x) => person(x)),
      person('kid', {
        audience: 'teen',
        teenAccess: true,
        guardianConsentAt: new Date(Date.now() - 20 * DAY).toISOString(),
      }),
    ],
  });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  const s: Session[] = [];
  for (const x of [...ids, 'kid']) s.push(await open(x));
  [ana, ben, cai, dia, eli, kid] = s as [Session, Session, Session, Session, Session, Session];
  net = ana.tenant.tenantId;
}, 90_000);
afterAll(() => h?.close());

describe('weekly cups', () => {
  it('are made once, for Games and for Brain Arena, on any number of servers', async () => {
    const now = new Date(cupWeekStart(new Date()).getTime() + DAY); // a Tuesday
    const made = await Promise.all([cups().tick(now), cups().tick(now), cups().tick(now)]);
    expect(made.reduce((a, b) => a + b, 0)).toBe(4);
    expect(await cups().tick(now)).toBe(0);
    const l = await list(ana);
    expect(l).toMatchObject({ everyone: true, canCreate: true });
    expect(l.running.map((x) => x.section).sort()).toEqual(['brain', 'games']);
    expect(l.open.map((x) => x.section).sort()).toEqual(['brain', 'games']);
    for (const x of [...l.running, ...l.open])
      expect(x).toMatchObject({ official: true, createdByName: 'SampConnect', canJoin: true });
    // Nobody but SampConnect ends them.
    expect((await act(ana, l.open[0]!.id, 'cancel')).status).toBe(403);
    expect((await act(ana, l.open[0]!.id, 'start')).status).toBe(403);
    // Run after Friday noon, the knockouts of this week would start before their own test.
    await db
      .for(net)
      .game_tournaments.updateMany(
        { _id: { $in: l.open.map((x) => x.id) } },
        { $set: { startsAt: new Date(Date.now() + DAY) } },
      );
  });

  it('teens stay out', async () => {
    const id = (await list(ana)).running[0]!.id;
    expect((await as(kid, 'GET', '/v1/games/tournaments')).status).toBe(403);
    expect((await as(kid, 'GET', `/v1/games/tournaments/${id}`)).status).toBe(403);
    expect((await act(kid, id, 'join')).status).toBe(403);
    await score(kid, 'sudoku', 900);
    const s = (await as<SeasonView>(ana, 'GET', '/v1/games/seasons/current')).body;
    expect(s.rows.some((r) => r.points === 900)).toBe(false);
  });

  it('strangers come in while it runs, by player name only; prizes from four who played', async () => {
    const cup = (await list(ana)).running.find((x) => x.section === 'games')!;
    for (const s of [ana, ben, cai, dia, eli])
      expect((await act(s, cup.id, 'join')).body.joined).toBe(true);
    await act(ana, cup.id, 'join'); // twice is once
    // Before anybody signed up counts as well: the whole week does.
    await score(ana, cup.game, 50);
    await score(ben, cup.game, 70);
    await score(cai, cup.game, 60);
    await score(dia, cup.game, 10);
    const v = await view(ana, cup.id);
    expect(v.playerCount).toBe(5);
    expect(v.standings!.map((r) => r.best)).toEqual([70, 60, 50, 10]);
    expect(v.standings![0]!.name).toMatch(/^\w+ \w+ \d{4}$/);
    const text = JSON.stringify(v).replaceAll('Demo Secretana', 'me');
    for (const s of [ben, cai, dia]) expect(text).not.toContain(s.user.userId);
    for (const secret of ['Secret', 'Demo', 'T2O', 't2o']) expect(text).not.toContain(secret);

    // Cai's account is closed before the end: no place.
    await db
      .for(net)
      .network_profiles.updateOne(
        { userId: cai.user.userId },
        { $set: { suspendedAt: new Date() } as never },
      );
    await db.for(net).game_tournaments.updateOne({ _id: cup.id }, { $set: { endsAt: new Date() } });
    await sweep();
    await sweep();
    const done = await view(ana, cup.id);
    expect(done.status).toBe('finished');
    expect(done.podium.map((p) => p.prize)).toEqual([300, 150, 75]);
    expect(done.podium[1]!.userId).toBe(ana.user.userId);
    expect(await ledger(cup.id)).toBe(3);
    // The feed says who won in a sentence: the player name there as well.
    const feed = JSON.stringify((await as(dia, 'GET', '/v1/games/feed')).body);
    expect(feed).toContain(`won ${cup.name}`);
    for (const secret of ['Secret', 'Demo']) expect(feed).not.toContain(secret);
    const bell = (await as<NotificationPage>(ana, 'GET', '/v1/notifications')).body;
    const told = JSON.stringify(bell);
    expect(told).toContain(`tournament:${cup.id}`);
    for (const secret of ['Secret', 'Demo']) expect(told).not.toContain(secret);
    await db
      .for(net)
      .network_profiles.updateOne(
        { userId: cai.user.userId },
        { $unset: { suspendedAt: '' } as never },
      );
  });

  it('fewer than four who played: a winner, but no points', async () => {
    const cup = (await list(ana)).running.find((x) => x.section === 'brain')!;
    for (const s of [ana, ben]) await act(s, cup.id, 'join');
    await score(ben, cup.game, 20);
    await db.for(net).game_tournaments.updateOne({ _id: cup.id }, { $set: { endsAt: new Date() } });
    await sweep();
    const done = await view(ben, cup.id);
    expect(done.podium).toHaveLength(1);
    expect(done.podium[0]).toMatchObject({ userId: ben.user.userId, prize: 0 });
    expect(await ledger(cup.id)).toBe(0);
  });

  it('the knockout starts by itself on Friday without somebody who left', async () => {
    const cup = (await list(ana)).open.find((x) => x.section === 'games')!;
    for (const s of [ana, ben, dia]) await act(s, cup.id, 'join');
    await act(dia, cup.id, 'leave');
    await db
      .for(net)
      .game_tournaments.updateOne({ _id: cup.id }, { $set: { startsAt: new Date() } });
    await sweep();
    const v = await view(ana, cup.id);
    expect(v.status).toBe('running');
    expect(v.rounds![0]!.matches).toHaveLength(1);
    expect(v.mine!.match).toBeTruthy();
    expect(JSON.stringify(v)).not.toContain(ben.user.userId);
    // A knockout takes nobody late.
    expect((await act(dia, cup.id, 'join')).status).toBe(409);
  });

  it('switched-off games are left out', () => {
    const first = weeklyCups(new Date())[0]!.game;
    expect(weeklyCups(new Date(), [first])[0]!.game).not.toBe(first);
  });
});

describe('a cup of your own', () => {
  const make = (s: Session, over: Record<string, unknown> = {}) =>
    as<TournamentView & Err>(s, 'POST', '/v1/games/tournaments', {
      clientId: uuidv7(),
      name: 'Evening Sudoku',
      game: 'sudoku',
      startsAt: new Date(Date.now() + 3_600_000).toISOString(),
      ...over,
    });

  it('is for fun: whatever is asked for, no points and no text of one’s own', async () => {
    const r = await make(ana, {
      prizes: [500, 500, 500],
      stakes: 'hard',
      description: 'write to me at x@example.invalid',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ prizes: [0, 0, 0], description: '', preview: null });
    const id = r.body.id;
    const seen = await view(ben, id);
    expect(seen.canManage).toBe(false);
    expect(JSON.stringify(seen)).not.toContain(ana.user.userId);
    expect(seen.createdByName).toMatch(/^\w+ \w+ \d{4}$/);
    for (const s of [ana, ben]) await act(s, id, 'join');
    expect((await act(ben, id, 'start')).status).toBe(403);
    expect((await act(ana, id, 'start')).body.status).toBe('running');
    await score(ana, 'sudoku', 30, new Date());
    await score(ben, 'sudoku', 20, new Date());
    await new Promise((x) => setTimeout(x, 25));
    await db
      .for(net)
      .game_tournaments.updateOne({ _id: id }, { $set: { 'rounds.0.endsAt': new Date() } });
    await sweep();
    expect((await view(ben, id)).podium.map((p) => p.prize)).toEqual([0, 0]);
    expect(await ledger(id)).toBe(0);
  });

  it('no phone number in the name, no game for people who know each other, two at a time', async () => {
    expect((await make(ben, { name: 'Call 98765 43210' })).status).toBe(400);
    expect((await make(ben, { game: 'sketch' })).status).toBeGreaterThanOrEqual(400);
    expect((await make(kid)).status).toBe(403);
    expect((await make(ben)).status).toBe(200);
    expect((await make(ben, { game: 'brain-typing' })).status).toBe(200);
    expect((await make(ben)).status).toBe(409);
  });

  it('a section MADP switched off is gone, also here', async () => {
    expect((await admin('PATCH', 'settings', { sectionsOff: ['brain-arena'] })).status).toBe(200);
    const l = await list(ana);
    expect([...l.open, ...l.running, ...l.finished].some((x) => x.section === 'brain')).toBe(false);
    expect(l.open.concat(l.running, l.finished).length).toBeGreaterThan(0);
    await admin('PATCH', 'settings', { sectionsOff: [] });
  });
});

describe('inside a company', () => {
  it('stays as its owner set it up: no weekly cups from outside', async () => {
    const t = await registerTenant(h, 'Acme Research');
    await cups().tick();
    const l = await list(t.session);
    expect(l).toMatchObject({ everyone: false, open: [], running: [] });
  });
});
