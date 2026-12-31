import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  uuidv7,
  type MyGames,
  type MyRanks,
  type RankSettingsView,
  type RewardTxnPage,
  type Session,
  type SoloSession,
  type StreakMoments,
} from '@sampledge/contracts';
import { TenantDb } from '../src/database/tenant-db.js';
import { CompetitionService } from '../src/games-hub/competition.service.js';
import { PlayerRanksService } from '../src/games-hub/player-ranks.service.js';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Games and Brain Arena ranks and the achievements (docs/player-ranks.md). */
const MADP = 'demo-madp-key-for-tests-only-0123456789';
let h: Harness;
let owner: Session;
let slug = '';
let tenantId = '';
const people: Session[] = [];
const get = <T>(s: Session, path: string) =>
  api<T>(h, 'GET', path, { token: s.accessToken }).then((r) => r.body);
const ranks = (s: Session) => get<MyRanks>(s, '/v1/games/my-ranks');
const id = (s: Session) => s.user.userId;
const db = () => h.app.get(TenantDb).for(tenantId);
const settings = <T = RankSettingsView>(method = 'GET', body?: unknown) =>
  api<T>(h, method, '/v1/panel-network/admin/benefits/ranks', { token: MADP, body });

let n = 0;
/** Rated matches, as the Gaming Arena settles them. */
async function rated(winner: Session, loser: Session, times: number, game = 'chess') {
  for (let i = 0; i < times; i++) {
    const room = `demo-room-${++n}`;
    const users = [id(winner), id(loser)] as [string, string];
    await db().game_meets.insertOne({
      roomId: room,
      users,
      pair: [...users].sort().join(':'),
      game,
      rated: true,
      at: new Date(),
      endedAt: new Date(),
      winner: users[0],
      draw: false,
      change: {},
      cards: {},
    } as never);
    await h.app.get(CompetitionService).rateMatch(tenantId, game, room, users, 1);
    await h.app.get(PlayerRanksService).matchRated(tenantId, users);
  }
}
let at = Date.now() - 3_600_000;
/** Checked Brain Arena runs, as the games hub writes them. */
async function runs(s: Session, count: number, over: Record<string, unknown> = {}) {
  const games = ['brain-quickcalc', 'brain-digits', 'brain-sequences', 'brain-differences'];
  for (let i = 0; i < count; i++)
    await db().game_scores.insertOne({
      userId: id(s),
      game: games[i % games.length]!,
      mode: 'solo',
      difficulty: 'expert',
      score: 100,
      won: true,
      draw: false,
      points: 0,
      team: null,
      daily: null,
      with: [],
      sourceId: `demo-run-${++n}`,
      summary: '',
      perfect: false,
      hidden: false,
      at: new Date((at += 1000)),
      right: 60,
      wrong: 0,
      elapsedMs: 60_000,
      ...over,
    } as never);
  await h.app.get(PlayerRanksService).brainPlayed(tenantId, id(s));
}

beforeAll(async () => {
  h = await startHarness({ PANEL_NETWORK: 'true', PANEL_NETWORK_KEY: MADP });
  const t = await registerTenant(h);
  owner = t.session;
  slug = t.slug;
  tenantId = owner.tenant.tenantId;
  for (const name of ['Asha Demo', 'Bilal Demo', 'Chitra Demo', 'Dev Demo'])
    people.push(await inviteAndLogin(h, owner, slug, name));
});
afterAll(async () => {
  await h.close();
});

describe('Games rank', () => {
  it('starts at the bottom and waits for enough rated matches', async () => {
    const r = await ranks(people[0]!);
    expect(r.games).toMatchObject({ rank: 1, game: null, matches: 0 });
    expect(r.games.need).toContain('3 rated matches');
    await rated(people[0]!, people[1]!, 2);
    expect((await ranks(people[0]!)).games).toMatchObject({
      rank: 1,
      game: null,
      matches: 2,
      towards: { game: 'chess', done: 2 },
    });
  });

  it('goes up with wins, down with losses, and one rival alone can’t carry it high', async () => {
    await rated(people[0]!, people[1]!, 20);
    const up = (await ranks(people[0]!)).games;
    expect(up).toMatchObject({ game: 'chess', rivals: 1, rank: 3, best: 3 });
    expect(up.rating).toBeGreaterThan(1160);
    expect(up.need).toContain('somebody new');
    expect((await ranks(people[1]!)).games.rank).toBe(1);

    await rated(people[0]!, people[2]!, 3);
    expect((await ranks(people[0]!)).games.rank).toBeGreaterThan(3);
    const best = (await ranks(people[0]!)).games.best;
    await rated(people[3]!, people[0]!, 12);
    const down = (await ranks(people[0]!)).games;
    expect(down.rating).toBeLessThan(up.rating);
    expect(down.best).toBeGreaterThanOrEqual(best);
  });

  it('celebrates each new rank once and pays nothing for it', async () => {
    const m = await get<StreakMoments>(people[0]!, '/v1/streaks/moments');
    const mine = m.celebrations.filter((c) => c.kind === 'rank_games');
    expect(mine.length).toBeGreaterThan(0);
    expect(new Set(mine.map((c) => c.value)).size).toBe(mine.length);
    expect(mine[0]).toMatchObject({ art: mine[0]!.value });
    const txns = await get<RewardTxnPage>(people[0]!, '/v1/rewards/transactions');
    expect(txns.items.some((x) => /rank/i.test(x.title))).toBe(false);
  });
});

describe('Brain Arena rank', () => {
  it('counts earlier runs once, quietly, and apart from Games', async () => {
    const s = people[1]!;
    await runs(s, 30);
    const a = (await ranks(s)).brain;
    expect(a).toMatchObject({ runs: 30, different: 4 });
    expect(a.rank).toBeGreaterThan(3);
    expect((await ranks(s)).brain).toEqual(a);
    expect((await ranks(s)).games.rank).toBe(1);
    const m = await get<StreakMoments>(s, '/v1/streaks/moments');
    expect(m.celebrations.some((c) => c.kind === 'rank_brain')).toBe(false);
  });

  it('a miss lowers it a little, and so does leaving a run in the middle', async () => {
    const s = people[1]!;
    const a = (await ranks(s)).brain.rating;
    await runs(s, 2, { won: false, lost: true, right: 0, wrong: 20 });
    const b = (await ranks(s)).brain.rating;
    expect(b).toBeLessThan(a);
    expect(a - b).toBeLessThanOrEqual(25);
    await h.app.get(PlayerRanksService).brainLeft(tenantId, id(s), 'brain-digits', 'expert');
    expect((await ranks(s)).brain.rating).toBeLessThan(b);
  });

  it('two results at the same moment are both counted', async () => {
    const s = people[2]!;
    await runs(s, 1);
    const before = (await ranks(s)).brain.runs;
    const left = () =>
      h.app.get(PlayerRanksService).brainLeft(tenantId, id(s), 'brain-digits', 'hard');
    await Promise.all([left(), left()]);
    expect((await ranks(s)).brain.runs).toBe(before + 2);
  });
});

describe('Achievements', () => {
  it('are earned by a real win, pay their SampCoins once and show the way to the next', async () => {
    const s = people[3]!;
    const g = (
      await api<SoloSession>(h, 'POST', '/v1/games/solo', {
        token: s.accessToken,
        body: { clientId: uuidv7(), game: 'numberguess', difficulty: 'easy' },
      })
    ).body;
    const { soloRules } = await import('@sampledge/contracts');
    const { secret } = soloRules('numberguess')!.create(g.seed, 'easy') as { secret: number };
    const end = () =>
      api(h, 'POST', `/v1/games/solo/${g.sessionId}/finish`, {
        token: s.accessToken,
        body: { log: [{ guess: secret, t: 300 }], elapsedMs: 300 },
      });
    await end();
    await end();
    const me = await get<MyGames>(s, '/v1/games/me');
    const of = (x: string) => me.achievements.find((a) => a.id === x)!;
    expect(of('first-win')).toMatchObject({ title: 'First Victory', coins: 10, have: 1 });
    expect(of('first-win').earnedAt).toBeTruthy();
    expect(of('ten-wins')).toMatchObject({ earnedAt: null, have: 1, target: 10 });
    const txns = await get<RewardTxnPage>(s, '/v1/rewards/transactions');
    expect(
      txns.items.filter((x) => x.title === 'Achievement: First Victory').map((x) => x.amount),
    ).toEqual([10]);
  });
});

describe('Settings in MADP', () => {
  it('needs the key and a reason, and refuses ranks out of order', async () => {
    const { settings: s } = (await settings()).body;
    expect((await settings('PUT', { settings: s })).status).toBe(400);
    const bad = structuredClone(s);
    bad.ranks.games[2]!.from = 1;
    expect((await settings('PUT', { settings: bad, note: 'demo' })).status).toBe(400);
    expect(
      (await api(h, 'GET', '/v1/panel-network/admin/benefits/ranks', { token: 'x' })).status,
    ).toBe(401);
  });

  it('new names, thresholds, titles and achievements are used at once', async () => {
    const v = (await settings()).body;
    const s = structuredClone(v.settings);
    s.ranks.brain[0]!.title = 'Demo Starter';
    s.streak[0]!.title = 'Demo Spark';
    s.achievements['ten-wins'] = { on: false, title: 'On a roll', target: 10, coins: 0 };
    s.achievements['fifty-wins']!.target = 40;
    const saved = await settings('PUT', { settings: s, note: 'Demo names' });
    expect(saved.status).toBe(200);
    expect(saved.body.settings).toEqual(s);
    expect(saved.body.builtIn).toEqual(v.builtIn);
    expect((await ranks(people[3]!)).rules.brain[0]!.title).toBe('Demo Starter');
    const me = await get<MyGames>(people[3]!, '/v1/games/me');
    expect(me.achievements.some((a) => a.id === 'ten-wins')).toBe(false);
    expect(me.achievements.find((a) => a.id === 'fifty-wins')!.description).toBe('Win 40 games.');
    const o = await get<{ ranks: { title: string }[] }>(people[3]!, '/v1/streaks/me');
    expect(o.ranks[0]!.title).toBe('Demo Spark');
  });
});
