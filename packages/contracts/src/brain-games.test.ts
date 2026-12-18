import { describe, expect, it } from 'vitest';
import { BRAIN_ASML_RULES, BRAIN_ASML_GAMES } from './brain-asml.js';
import { puzzleStats, frameAt, type PuzzleState } from './brain-kit.js';
import { DIFFICULTIES } from './games-solo.js';
import { GameMoveError } from './games-rules.js';

/** Plays one run: `good` answers everything right, otherwise everything wrong. Returns the log. */
function play(id: string, seed: number, d: (typeof DIFFICULTIES)[number], good: boolean) {
  const rules = BRAIN_ASML_RULES[id as keyof typeof BRAIN_ASML_RULES];
  let s = rules.create(seed, d) as PuzzleState;
  let t = 0;
  const log: unknown[] = [];
  const act = (a: Record<string, unknown>) => {
    const x = { ...a, t };
    s = rules.apply(s, x) as PuzzleState;
    log.push(x);
  };
  for (let guard = 0; guard < 2000 && s.phase !== 'over'; guard++) {
    rules.scene(s, t); // must not throw
    const it = s.items[s.i]!;
    t += 300;
    if (s.phase === 'review') act({ next: true });
    else if (s.phase === 'study') {
      if (it.study!.flash) {
        const f = it.study!.flash;
        t += f.frames.length * (f.frameMs + (f.gapMs ?? 0));
      }
      act({ ready: true });
    } else if (it.kind === 'choice') {
      const right = it.answer as number;
      act({ answer: good ? right : (right + 1) % it.options!.length });
    } else if (it.kind === 'text') act({ text: good ? (it.answer as string[])[0] : 'zzzz' });
    else if (it.kind === 'tap' || it.kind === 'set') {
      const want = it.answer as number[];
      if (good) for (const c of want) act({ cell: c });
      else {
        const cells = it.view.boards![it.tapBoard ?? 0]!.cells.length;
        const bad =
          it.kind === 'tap'
            ? [...Array(cells).keys()].filter((c) => c !== want[0])
            : [...Array(cells).keys()].filter((c) => !want.includes(c));
        for (const c of bad.slice(0, (it.maxMisses ?? 0) + 1)) act({ cell: c });
      }
    } else if (it.kind === 'stream') {
      const st = it.stream!;
      const start = s.qStart;
      const step = st.frameMs + (st.gapMs ?? 0);
      st.targets.forEach((isT, k) => {
        if (isT === good) {
          t = start + k * step + 50;
          expect(frameAt(st, t - start)).toBe(k);
          act({ tap: true });
        }
      });
      t = start + st.frames.length * step + 10;
      act({ done: true });
    }
  }
  return { s, log, status: rules.status(s) };
}

describe('Brain Arena: attention, memory, logic and language games', () => {
  const ids = Object.keys(BRAIN_ASML_RULES);

  it('every rule set has a catalogue entry and vice versa', () => {
    expect(
      BRAIN_ASML_GAMES.filter((g) => g.solo?.startsWith('brain-'))
        .map((g) => g.solo)
        .sort(),
    ).toEqual([...ids].sort());
    expect(new Set(BRAIN_ASML_GAMES.map((g) => g.id)).size).toBe(BRAIN_ASML_GAMES.length);
  });

  for (const id of ids)
    it(`${id}: perfect runs win and replay the same on every level`, () => {
      for (const d of DIFFICULTIES)
        for (const seed of [1, 77, 4242]) {
          const a = play(id, seed, d, true);
          expect(a.status.done, `${id} ${d} done`).toBe(true);
          expect(a.status.won, `${id} ${d} ${seed} won`).toBe(true);
          expect(a.s.wrong).toBe(0);
          // Replay gives the same score (what the server does at the end).
          const rules = BRAIN_ASML_RULES[id as keyof typeof BRAIN_ASML_RULES];
          let r = rules.create(seed, d);
          for (const x of a.log) r = rules.apply(r, x);
          expect(rules.status(r).score).toBe(a.status.score);
          // Same seed deals the same questions.
          expect(JSON.stringify((rules.create(seed, d) as PuzzleState).items)).toBe(
            JSON.stringify((rules.create(seed, d) as PuzzleState).items),
          );
          for (const it of a.s.items) {
            expect(it.explain.length, `${id} explanation`).toBeGreaterThan(5);
            if (it.kind === 'choice') {
              const labels = it.options!.map((o) => o.label);
              expect(new Set(labels).size, `${id} distinct options ${labels}`).toBe(labels.length);
              expect(labels.length).toBeGreaterThanOrEqual(2);
            }
          }
        }
    });

  for (const id of ids)
    it(`${id}: wrong answers lose, and Impossible ends at the first mistake`, () => {
      const bad = play(id, 9, 'medium', false);
      expect(bad.status.done).toBe(true);
      expect(bad.status.won).toBe(false);
      expect(puzzleStats(bad.s).accuracy).toBeLessThan(50);
      const imp = play(id, 9, 'impossible', false);
      // Beat the clock is one run against the clock instead.
      if (!imp.s.cfg.totalMs) expect(imp.s.right + imp.s.wrong).toBeLessThanOrEqual(1);
    });

  it('refuses made-up timing and answers', () => {
    const rules = BRAIN_ASML_RULES['brain-stroop'];
    const s = rules.create(5, 'hard') as PuzzleState;
    expect(() => rules.apply(s, { timeout: true, t: 100 })).toThrow(GameMoveError);
    expect(() => rules.apply(s, { answer: 9, t: 100 })).toThrow(GameMoveError);
    expect(() => rules.apply(s, { answer: 0, t: 60_000 })).toThrow(GameMoveError);
    const study = BRAIN_ASML_RULES['brain-focus'].create(5, 'easy') as PuzzleState;
    expect(() => BRAIN_ASML_RULES['brain-focus'].apply(study, { ready: true, t: 10 })).toThrow(
      GameMoveError,
    );
  });
});

describe('Brain Arena content checks', () => {
  it('hidden words really are hidden, and the wrong answers are not', async () => {
    const { HIDDEN_WORDS } = await import('./brain-logic-content.js');
    for (const h of HIDDEN_WORDS) {
      const flat = h.sentence.toLowerCase().replace(/[^a-z]/g, '');
      expect(flat, h.sentence).toContain(h.hide);
      expect(h.a.toLowerCase()).toBe(h.hide);
      for (const w of h.w)
        expect(flat, `${h.sentence} also hides ${w}`).not.toContain(w.toLowerCase());
    }
  });

  it('written questions have four different options and an explanation', async () => {
    const L = await import('./brain-logic-content.js');
    const G = await import('./brain-language-content.js');
    const all = [
      L.RIDDLES,
      L.LATERAL,
      L.MATH_TRICKS,
      L.TEASERS,
      L.ODD_ONE_OUT,
      L.DETECTIVE,
      L.DECISIONS,
      G.SENTENCES,
      G.GRAMMAR,
      G.ASSOCIATIONS,
    ].flat();
    for (const q of all) {
      expect(new Set([q.a, ...q.w]).size, q.q).toBe(4);
      expect(q.why.length).toBeGreaterThan(5);
    }
    const qs = all.map((q) => q.q);
    // The same question is never in two places.
    expect(new Set(qs.filter((q) => !q.startsWith('Pick') && !q.startsWith('Fill'))).size).toBe(
      qs.filter((q) => !q.startsWith('Pick') && !q.startsWith('Fill')).length,
    );
    // Odd one out: the options are exactly the four listed items.
    for (const o of L.ODD_ONE_OUT) expect([o.a, ...o.w].sort()).toEqual(o.q.split(', ').sort());
  });

  it('wrong spellings are not real words', async () => {
    const { SPELLINGS } = await import('./brain-language-content.js');
    const { isCommonWord } = await import('./games-words.js');
    for (const s of SPELLINGS) {
      expect(new Set([s.ok, ...s.bad]).size).toBe(4);
      for (const b of s.bad) expect(isCommonWord(b.toUpperCase()), b).toBe(false);
    }
  });

  it('matchstick answers are one move away (two on Impossible) and true', async () => {
    const { matchstickItem, oneMove, eqTrue } = await import('./brain-logic.js');
    const { seededRandom } = await import('./games-rules.js');
    for (let seed = 1; seed < 40; seed++) {
      const it = matchstickItem(seededRandom(seed), 'medium');
      const start = it.view.hero!.text.replace(/[ =]/g, '').split('') as [
        string,
        string,
        string,
        string,
      ];
      const right = it.options![it.answer as number]!.label.replace(/[ =]/g, '').split('') as [
        string,
        string,
        string,
        string,
      ];
      expect(eqTrue(start)).toBe(false);
      expect(eqTrue(right)).toBe(true);
      const reach = oneMove(start).map((x) => x.join(''));
      expect(reach).toContain(right.join(''));
      // Exactly one true equation is reachable.
      expect(oneMove(start).filter(eqTrue)).toHaveLength(1);
    }
    // 6 + 4 = 4 → 0 + 4 = 4 (the 6 gives its middle stick to... nothing else valid) sanity: moving within a symbol.
    expect(oneMove(['6', '+', '4', '4']).some((x) => x.join('') === '0+44')).toBe(true);
  });
});
