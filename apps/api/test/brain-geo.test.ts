import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  GEO_BY_CODE,
  geoRules,
  uuidv7,
  type BrainHistoryPoint,
  type GeoQuestion,
  type GeoState,
  type Session,
  type SoloSession,
} from '@sampledge/contracts';
import { api, registerTenant, startHarness, type Harness } from './harness.js';

let h: Harness;
let me: Session;
const call = <T>(method: string, path: string, body?: unknown) =>
  api<T>(h, method, path, { token: me.accessToken, body });

/** Answers every question right, a second apart (Next in between). */
function perfectLog(seed: number): Record<string, unknown>[] {
  const r = geoRules('brain-flag-guess', 'eu');
  let s: GeoState = r.create(seed, 'beginner');
  const log: Record<string, unknown>[] = [];
  let t = 0;
  const right = (q: GeoQuestion) => ({ pick: q.answer });
  while (!s.over) {
    t += 300;
    const a = s.review ? { next: true, t } : { ...right(s.qs[s.i]!), t };
    log.push(a);
    s = r.apply(s, a);
  }
  return log;
}

beforeAll(async () => {
  h = await startHarness();
  me = (await registerTenant(h)).session;
});
afterAll(() => h.close());

describe('geography & flags arena', () => {
  it('scores a flag game by replaying it and keeps its numbers', async () => {
    const st = (
      await call<SoloSession>('POST', '/v1/games/solo', {
        clientId: uuidv7(),
        mode: 'solo',
        game: 'brain-flag-guess',
        difficulty: 'beginner',
        variant: 'eu',
      })
    ).body;
    expect(st.rules).toBe('brain-flag-guess/eu');
    const log = perfectLog(st.seed);
    const playMs = (log.at(-1)!.t as number) + 100;
    await new Promise((r) => setTimeout(r, Math.max(0, playMs - 9_000)));
    const res = await call<SoloSession>('POST', `/v1/games/solo/${st.sessionId}/finish`, {
      log,
      elapsedMs: playMs,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.result?.won).toBe(true);
    expect(res.body.result?.points).toBeGreaterThan(0);
    const hist = (
      await call<BrainHistoryPoint[]>('GET', '/v1/brain/history?game=brain-flag-guess&variant=eu')
    ).body;
    expect(hist).toHaveLength(1);
    expect(hist[0]!.stats.accuracy).toBe(1);
  }, 30_000);

  it('refuses answers given faster than anyone can read', async () => {
    const st = (
      await call<SoloSession>('POST', '/v1/games/solo', {
        clientId: uuidv7(),
        mode: 'solo',
        game: 'brain-geo-capital',
        difficulty: 'easy',
        variant: 'to-capital',
      })
    ).body;
    const s = geoRules('brain-geo-capital', 'to-capital').create(st.seed, 'easy');
    expect(GEO_BY_CODE[s.qs[0]!.subject]).toBeTruthy();
    const bad = await call('POST', `/v1/games/solo/${st.sessionId}/finish`, {
      log: [{ pick: s.qs[0]!.answer, t: 20 }],
      elapsedMs: 100,
    });
    expect(bad.status).toBe(400);
  });
});
