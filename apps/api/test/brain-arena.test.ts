import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  applyTyping,
  mathRules,
  typingRules,
  uuidv7,
  type BrainBoard,
  type BrainHistoryPoint,
  type BrainOverview,
  type GamesSettings,
  type Session,
  type SoloSession,
  type TypingState,
} from '@sampledge/contracts';
import {
  api,
  device,
  inviteAndLogin,
  registerTenant,
  startHarness,
  type Harness,
} from './harness.js';

let h: Harness;
let owner: Session;
let ravi: Session;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const start = (s: Session, body: Record<string, unknown>) =>
  call<SoloSession>(s, 'POST', '/v1/games/solo', { clientId: uuidv7(), mode: 'solo', ...body });

/** A steady typist: right key every `ms` milliseconds until the clock ends the test. */
function typeTest(seed: number, variant: string, ms: number) {
  const r = typingRules(variant);
  let s: TypingState = r.create(seed, 'easy');
  const log: Record<string, unknown>[] = [];
  let t = 0;
  while (!s.done) {
    const a =
      s.startT !== null && t >= s.secs * 1000 ? { t, end: 1 } : { t, k: s.text[s.typed.length] };
    log.push(a);
    s = applyTyping(s, a);
    t += ms;
  }
  return { log, state: s };
}

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
});
afterAll(() => h.close());

describe('brain & skills arena', () => {
  it('scores a typing test from the keys and records WPM on the score row', async () => {
    const st = (
      await start(ravi, { game: 'brain-typing', difficulty: 'easy', variant: 'en-words-15' })
    ).body;
    expect(st.rules).toBe('brain-typing/en-words-15');
    // 240 ms a key = 50 WPM. The play clock can't run ahead of the server's: wait it out.
    const { log } = typeTest(st.seed, 'en-words-15', 240);
    await new Promise((r) => setTimeout(r, 6000));
    const res = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${st.sessionId}/finish`, {
      log,
      elapsedMs: 15_000,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.result?.won).toBe(true);
    expect(res.body.result?.summary).toMatch(/WPM/);
    expect(res.body.result?.points).toBeGreaterThan(0);
    const hist = (
      await call<BrainHistoryPoint[]>(
        ravi,
        'GET',
        '/v1/brain/history?game=brain-typing&variant=en-words-15',
      )
    ).body;
    expect(hist).toHaveLength(1);
    expect(hist[0]!.stats.wpm).toBeGreaterThan(45);
    expect(hist[0]!.stats.accuracy).toBe(100);
    const ov = (await call<BrainOverview>(ravi, 'GET', '/v1/brain/overview')).body;
    expect(ov.games['brain-typing']?.played).toBe(1);
    expect(ov.games['brain-typing']?.bestByVariant['en-words-15']?.stats.wpm).toBeGreaterThan(45);
    expect(ov.categories.typing?.played).toBe(1);
    expect(ov.totals.streak).toBe(1);
    const board = (
      await call<BrainBoard>(owner, 'GET', '/v1/brain/board?game=brain-typing&period=week')
    ).body;
    expect(board.rows[0]?.name).toContain('Ravi');
  }, 30_000);

  it('refuses a made-up log (pasted text) and a log that runs ahead of the clock', async () => {
    const st = (
      await start(ravi, { game: 'brain-typing', difficulty: 'easy', variant: 'en-words-15' })
    ).body;
    const r = typingRules('en-words-15');
    const s = r.create(st.seed, 'easy');
    const pasted = [...s.text.slice(0, 40)].map((k, i) => ({ t: 100 + i, k }));
    const bad = await call(ravi, 'POST', `/v1/games/solo/${st.sessionId}/finish`, {
      log: pasted,
      elapsedMs: 15_000,
    });
    expect(bad.status).toBe(400);
    const st2 = (
      await start(ravi, { game: 'brain-typing', difficulty: 'easy', variant: 'en-words-15' })
    ).body;
    const { log } = typeTest(st2.seed, 'en-words-15', 240);
    const early = await call(ravi, 'POST', `/v1/games/solo/${st2.sessionId}/finish`, {
      log,
      elapsedMs: 15_000,
    });
    expect(early.status).toBe(400);
  });

  it('plays a maths round and keeps right/wrong and average time', async () => {
    const st = (
      await start(ravi, { game: 'brain-quickcalc', difficulty: 'beginner', variant: 'add' })
    ).body;
    const r = mathRules('brain-quickcalc', 'add')!;
    let s = r.create(st.seed, 'beginner');
    const log: Record<string, unknown>[] = [];
    let t = 0;
    while (!s.done) {
      t += 400;
      const a = { t, a: s.i === 0 ? -1 : s.qs[s.i]!.answer };
      log.push(a);
      s = r.apply(s, a);
    }
    const res = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${st.sessionId}/finish`, {
      log,
      elapsedMs: t,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.result?.summary).toBe('9 of 10 right · 90%');
    const hist = (
      await call<BrainHistoryPoint[]>(ravi, 'GET', '/v1/brain/history?game=brain-quickcalc')
    ).body;
    expect(hist[0]!.stats).toMatchObject({ right: 9, wrong: 1, avgMs: 400 });
    expect(hist[0]!.variant).toBe('add');
  });

  it('checks variants and lets the owner switch an arena game off even with Games off', async () => {
    expect((await start(ravi, { game: 'brain-typing', variant: 'xx-words-60' })).status).toBe(400);
    expect((await start(ravi, { game: 'brain-quickcalc', variant: 'pow' })).status).toBe(400);
    const settings = (await call<GamesSettings>(owner, 'GET', '/v1/games/admin/settings')).body;
    await call(owner, 'PUT', '/v1/games/admin/settings', {
      ...settings,
      enabled: false,
      disabledGames: ['brain-percent'],
    });
    expect((await start(ravi, { game: 'brain-quickcalc', variant: 'mul' })).status).toBe(200);
    expect((await start(ravi, { game: 'brain-percent' })).status).toBe(403);
    const ov = (await call<BrainOverview>(ravi, 'GET', '/v1/brain/overview')).body;
    expect(ov.disabledGames).toEqual(['brain-percent']);
    expect((await call(ravi, 'GET', '/v1/brain/board?game=nope')).status).toBe(404);
  });

  it('works for personal (network) accounts; boards show only you and your connections', async () => {
    const link = async (x: Session) =>
      (await call<Session>(x, 'POST', '/v1/network/link', { device: device() })).body;
    const priya = await link(owner);
    const gloria = await link((await registerTenant(h, 'Globex Brain')).session);
    const zoe = await link((await registerTenant(h, 'Umbrella Brain')).session);
    const req = await call<{ requestId: string }>(gloria, 'POST', '/v1/network/requests', {
      clientActionId: uuidv7(),
      toUserId: priya.user.userId,
      circle: 'friends',
    });
    await call(priya, 'POST', `/v1/network/requests/${req.body.requestId}/respond`, {
      clientActionId: uuidv7(),
      accept: true,
      circle: 'friends',
    });
    const play = async (x: Session) => {
      const st = (
        await start(x, { game: 'brain-quickcalc', difficulty: 'beginner', variant: 'add' })
      ).body;
      const r = mathRules('brain-quickcalc', 'add')!;
      let s = r.create(st.seed, 'beginner');
      const log: Record<string, unknown>[] = [];
      let t = 0;
      while (!s.done) {
        t += 300;
        const a = { t, a: s.qs[s.i]!.answer };
        log.push(a);
        s = r.apply(s, a);
      }
      const res = await call<SoloSession>(x, 'POST', `/v1/games/solo/${st.sessionId}/finish`, {
        log,
        elapsedMs: t,
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    };
    for (const x of [priya, gloria, zoe]) await play(x);
    const ov = await call<BrainOverview>(priya, 'GET', '/v1/brain/overview');
    expect(ov.status).toBe(200);
    expect(ov.body.games['brain-quickcalc']?.played).toBe(1);
    const board = (
      await call<BrainBoard>(priya, 'GET', '/v1/brain/board?game=brain-quickcalc&period=week')
    ).body;
    const who = board.rows.map((r) => r.userId).sort();
    expect(who).toEqual([priya.user.userId, gloria.user.userId].sort());
    // A stranger sees only themselves.
    const zb = (await call<BrainBoard>(zoe, 'GET', '/v1/brain/board?game=brain-quickcalc')).body;
    expect(zb.rows.map((r) => r.userId)).toEqual([zoe.user.userId]);
  }, 60_000);
});
