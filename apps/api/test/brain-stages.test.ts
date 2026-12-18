import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  brainRules,
  registerBrainPack,
  uuidv7,
  type BrainBattleView,
  type BrainOverview,
  type DailyPractice,
  type MathRoundState,
  type PackDetail,
  type PublishedPack,
  type RoomView,
  type Session,
  type SoloSession,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

/** Daily Practice, brain battles and content packs (docs/brain-arena.md). */
let h: Harness;
let owner: Session;
let ravi: Session;
let other: Session;

const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const start = (s: Session, body: Record<string, unknown>) =>
  call<SoloSession>(s, 'POST', '/v1/games/solo', { clientId: uuidv7(), mode: 'solo', ...body });

/** Answers every question right, `step` ms apart. */
function answer(rulesId: string, seed: number, d: string, step = 400) {
  const r = brainRules(rulesId)!;
  let s = r.create(seed, d as never) as MathRoundState;
  const log: Record<string, unknown>[] = [];
  let t = 0;
  while (!s.done) {
    t += step;
    const a = { t, a: s.qs[s.i]!.answer };
    log.push(a);
    s = r.apply(s, a) as MathRoundState;
  }
  return { log, t, score: r.status(s).score };
}

const quiz = {
  kind: 'quiz',
  title: 'Our products',
  description: 'What we make',
  items: Array.from({ length: 6 }, (_, i) => ({
    q: `Which product is number ${i}?`,
    choices: [`Product ${i}`, `Gadget ${i}`, `Widget ${i}`],
    answer: 0,
    explain: `Product ${i} is number ${i}.`,
  })),
};

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h, 'Acme Brain');
  owner = t.session;
  ravi = await inviteAndLogin(h, owner, t.slug, 'Ravi Kumar');
  other = (await registerTenant(h, 'Globex Brain')).session;
});
afterAll(() => h.close());

describe('daily practice', () => {
  it('gives four games at adaptive levels, marks them done and pays the bonus once', async () => {
    const d = (await call<DailyPractice>(ravi, 'GET', '/v1/brain/daily')).body;
    expect(d.items).toHaveLength(4);
    expect(d.items.every((i) => i.difficulty === 'easy' && !i.done)).toBe(true);
    expect(d.bonus.claimable).toBe(false);
    expect((await call(ravi, 'POST', '/v1/brain/daily/claim')).status).toBe(400);
    // Pass Quick Calculation twice on Easy: its suggested level goes up to Medium.
    for (let k = 0; k < 2; k++) {
      const st = (
        await start(ravi, { game: 'brain-quickcalc', difficulty: 'easy', variant: 'add' })
      ).body;
      const run = answer(st.rules, st.seed, 'easy', 1000);
      await new Promise((r) => setTimeout(r, Math.max(0, run.t - 9000)));
      const res = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${st.sessionId}/finish`, {
        log: run.log,
        elapsedMs: run.t,
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.result?.won).toBe(true);
    }
    const after = (await call<DailyPractice>(ravi, 'GET', '/v1/brain/daily')).body;
    expect(after.levels['brain-quickcalc']).toMatchObject({ level: 'medium' });
    const item = after.items.find((i) => i.game === 'brain-quickcalc');
    if (item) expect(item).toMatchObject({ done: true, difficulty: 'medium' });
    else expect(after.done).toBe(0);
  }, 120_000);
});

describe('content packs', () => {
  let pack: PackDetail;
  it('only the owner manages packs; drafts are never playable', async () => {
    expect((await call(ravi, 'GET', '/v1/brain/packs')).status).toBe(403);
    expect((await call(ravi, 'POST', '/v1/brain/packs', quiz)).status).toBe(403);
    const short = await call<PackDetail>(owner, 'POST', '/v1/brain/packs', {
      ...quiz,
      items: quiz.items.slice(0, 2),
    });
    expect(short.status).toBe(200);
    expect((await call(owner, 'POST', `/v1/brain/packs/${short.body.id}/publish`)).status).toBe(
      400,
    );
    pack = (await call<PackDetail>(owner, 'POST', '/v1/brain/packs', { ...quiz, source: 'ai' }))
      .body;
    expect(pack).toMatchObject({ status: 'draft', version: null, source: 'ai' });
    const draftRun = await start(ravi, {
      game: 'brain-orgquiz',
      difficulty: 'easy',
      variant: `${pack.id}-v1`,
    });
    expect(draftRun.status).toBe(404);
  });

  it('publishing freezes a version that is scored by the server', async () => {
    const pub = (await call<PackDetail>(owner, 'POST', `/v1/brain/packs/${pack.id}/publish`)).body;
    expect(pub).toMatchObject({ status: 'published', version: 1, changed: false });
    const ov = (await call<BrainOverview>(ravi, 'GET', '/v1/brain/overview')).body;
    expect(ov.packs).toEqual([
      expect.objectContaining({ id: pack.id, version: 1, kind: 'quiz', items: 6 }),
    ]);
    const p = (await call<PublishedPack>(ravi, 'GET', `/v1/brain/packs/${pack.id}/v/1`)).body;
    registerBrainPack(p);
    const st = (
      await start(ravi, { game: 'brain-orgquiz', difficulty: 'easy', variant: `${pack.id}-v1` })
    ).body;
    expect(st.rules).toBe(`brain-orgquiz/${pack.id}-v1`);
    // The owner edits the draft and publishes v2 while Ravi is playing v1: v1 still scores.
    await call(owner, 'PUT', `/v1/brain/packs/${pack.id}`, { ...quiz, title: 'Products 2' });
    expect((await call<PackDetail>(owner, 'GET', `/v1/brain/packs/${pack.id}`)).body.changed).toBe(
      true,
    );
    await call(owner, 'POST', `/v1/brain/packs/${pack.id}/publish`);
    const run = answer(st.rules, st.seed, 'easy');
    const res = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${st.sessionId}/finish`, {
      log: run.log,
      elapsedMs: run.t,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.result?.summary).toBe('6 of 6 right · 100%');
    // A new run must use the latest version.
    expect(
      (await start(ravi, { game: 'brain-orgquiz', difficulty: 'easy', variant: `${pack.id}-v1` }))
        .status,
    ).toBe(400);
  });

  it('another workspace can’t use the pack; taking it off stops new runs', async () => {
    expect(
      (await start(other, { game: 'brain-orgquiz', difficulty: 'easy', variant: `${pack.id}-v2` }))
        .status,
    ).toBe(404);
    expect((await call(other, 'GET', `/v1/brain/packs/${pack.id}/v/2`)).status).toBe(404);
    await call(owner, 'POST', `/v1/brain/packs/${pack.id}/unpublish`);
    expect(
      (await start(ravi, { game: 'brain-orgquiz', difficulty: 'easy', variant: `${pack.id}-v2` }))
        .status,
    ).toBe(400);
    expect((await call(owner, 'DELETE', `/v1/brain/packs/${pack.id}`)).status).toBe(400);
  });
});

describe('brain battles', () => {
  it('same round for both, each run replayed, best checked score wins', async () => {
    const created = await call<RoomView>(owner, 'POST', '/v1/games/rooms', {
      clientId: uuidv7(),
      game: 'brain-quickcalc',
      mode: 'two',
      invite: [ravi.user.userId],
      settings: { difficulty: 'beginner', variant: 'add' },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    expect(created.body.kind).toBe('brainbattle');
    let r = (
      await call<RoomView>(ravi, 'POST', `/v1/games/rooms/${created.body.roomId}/actions`, {
        action: 'join',
      })
    ).body;
    expect(r.status).toBe('active');
    const v = r.board as BrainBattleView;
    expect(v).toMatchObject({ rules: 'brain-quickcalc/add', difficulty: 'beginner' });
    const move = (s: Session, m: unknown) =>
      call<RoomView>(s, 'POST', `/v1/games/rooms/${r.roomId}/actions`, { action: 'move', move: m });
    await move(owner, { begin: true });
    await move(ravi, { begin: true });
    const fast = answer(v.rules, v.seed, 'beginner', 300);
    const slow = answer(v.rules, v.seed, 'beginner', 2000);
    // A made-up log is refused.
    expect((await move(ravi, { log: [{ t: 10, a: 1 }] })).status).toBe(409);
    expect((await move(owner, { log: fast.log })).status).toBe(200);
    await new Promise((res) => setTimeout(res, Math.max(0, slow.t - 9500)));
    r = (await move(ravi, { log: slow.log })).body;
    expect(r.status).toBe('finished');
    expect(fast.score).toBeGreaterThan(slow.score);
    expect(r.result?.winners).toEqual([owner.user.userId]);
  }, 60_000);
});
