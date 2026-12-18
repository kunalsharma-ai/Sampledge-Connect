import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BRAIN_ASML_RULES,
  uuidv7,
  type BrainHistoryPoint,
  type PuzzleState,
  type Session,
  type SoloSession,
} from '@sampledge/contracts';
import { api, inviteAndLogin, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let ravi: Session;
const call = <T>(s: Session, method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: s.accessToken, body });
const start = (s: Session, body: Record<string, unknown>) =>
  call<SoloSession>(s, 'POST', '/v1/games/solo', { clientId: uuidv7(), mode: 'solo', ...body });

/** Answers every question (right or wrong) the way the web or phone would log it. */
function run(
  game: keyof typeof BRAIN_ASML_RULES,
  seed: number,
  d: 'easy' | 'medium',
  right: boolean,
) {
  const r = BRAIN_ASML_RULES[game];
  let s = r.create(seed, d) as PuzzleState;
  const log: Record<string, unknown>[] = [];
  let t = 0;
  const act = (a: Record<string, unknown>) => {
    t += 400;
    const x = { ...a, t };
    log.push(x);
    s = r.apply(s, x) as PuzzleState;
  };
  while (s.phase !== 'over') {
    const it = s.items[s.i]!;
    if (s.phase === 'review') act({ next: true });
    else if (s.phase === 'study') act({ ready: true });
    else if (it.kind === 'choice')
      act({ answer: right ? it.answer : ((it.answer as number) + 1) % it.options!.length });
    else throw new Error('use a multiple-choice game');
  }
  return { log, t, state: s };
}

beforeAll(async () => {
  h = await startHarness();
  const t = await registerTenant(h);
  ravi = await inviteAndLogin(h, t.session, t.slug, 'Ravi Kumar');
});
afterAll(() => h.close());

describe('brain arena: attention, memory, logic and language games', () => {
  it('replays a riddles run on the server and records right/wrong and accuracy', async () => {
    const st = (await start(ravi, { game: 'brain-riddles', difficulty: 'easy' })).body;
    expect(st.rules).toBe('brain-riddles');
    const { log, t } = run('brain-riddles', st.seed, 'easy', true);
    const res = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${st.sessionId}/finish`, {
      log,
      elapsedMs: t,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.result?.won).toBe(true);
    expect(res.body.result?.points).toBeGreaterThan(0);
    const hist = (
      await call<BrainHistoryPoint[]>(ravi, 'GET', '/v1/brain/history?game=brain-riddles')
    ).body;
    expect(hist[0]!.stats).toMatchObject({ right: 10, wrong: 0, accuracy: 100 });
  });

  it('a wrong-answer run is scored as a loss, and a made-up answer is refused', async () => {
    const st = (await start(ravi, { game: 'brain-oddword', difficulty: 'medium' })).body;
    const { log, t } = run('brain-oddword', st.seed, 'medium', false);
    const res = await call<SoloSession>(ravi, 'POST', `/v1/games/solo/${st.sessionId}/finish`, {
      log,
      elapsedMs: t,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.result?.won).toBe(false);
    expect(res.body.result?.score).toBe(0);

    const st2 = (await start(ravi, { game: 'brain-oddword', difficulty: 'medium' })).body;
    const bad = await call(ravi, 'POST', `/v1/games/solo/${st2.sessionId}/finish`, {
      log: [{ t: 500, answer: 7 }],
      elapsedMs: 500,
    });
    expect(bad.status).toBe(400);
  });
});
