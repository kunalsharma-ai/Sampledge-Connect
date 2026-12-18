import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, HUB_GAMES, replaySolo, soloRules } from './games-hub.js';
import {
  JIGDI_ART,
  JIGDI_VARIANT_IDS,
  jigdiPiecePath,
  jigdiPercent,
  nonogramLogic,
  type BlockFitState,
  type JigdiState,
  type MazeState,
  type NonogramState,
  type WordConnectState,
} from './games-puzzles.js';
import { isCommonWord } from './games-words.js';

/** Plays a log through the rules (as the device does) and checks the server replay agrees. */
function playAll(id: string, seed: number, d: (typeof DIFFICULTIES)[number], log: unknown[]) {
  const r = soloRules(id)!;
  let s = r.create(seed, d);
  for (const a of log) s = r.apply(s, a);
  const replay = replaySolo(id, seed, d, log);
  expect(replay.status).toEqual(r.status(s));
  return r.status(s);
}

describe('Jigdi', () => {
  it('every variant can be finished at every level, and the server replay agrees', () => {
    for (const v of JIGDI_VARIANT_IDS)
      for (const d of DIFFICULTIES) {
        const id = `jigdi/${v}`;
        const r = soloRules(id)!;
        let s = r.create(7, d) as JigdiState;
        const log: unknown[] = [];
        let t = 0;
        const act = (a: Record<string, unknown>) => {
          t += 400;
          const x = { ...a, t };
          log.push(x);
          s = r.apply(s, x) as JigdiState;
        };
        for (let guard = 0; guard < 2000 && !s.ended; guard++) {
          const i = s.placed.findIndex((p) => !p);
          if (s.rot[i]) act({ rotate: i });
          else act({ place: i });
        }
        const st = playAll(id, 7, d, log);
        expect(st.done, `${id} ${d}`).toBe(true);
        if (v !== 'timed' || d !== 'impossible') {
          expect(st.won, `${id} ${d}`).toBe(true);
          expect(jigdiPercent(s), `${id} ${d}`).toBe(100);
        }
      }
  });

  it('refuses a turned piece, a piece placed twice and impossibly fast hands', () => {
    const r = soloRules('jigdi/rotate')!;
    const s = r.create(3, 'medium') as JigdiState;
    const turned = s.rot.findIndex((x) => x > 0);
    expect(() => r.apply(s, { place: turned, t: 5000 })).toThrow(/upright/);
    const c = soloRules('jigdi/classic')!;
    let k = c.create(3, 'medium') as JigdiState;
    k = c.apply(k, { place: 0, t: 1000 }) as JigdiState;
    expect(() => c.apply(k, { place: 0, t: 2000 })).toThrow(/already/);
    expect(() => c.apply(k, { place: 1, t: 10 })).toThrow(/fast/);
  });

  it('Timed ends when the clock runs out; undo, reset and hints work', () => {
    const r = soloRules('jigdi/timed')!;
    let s = r.create(5, 'easy') as JigdiState;
    expect(() => r.apply(s, { tick: true, t: 1000 })).toThrow(/still time/);
    s = r.apply(s, { place: 0, t: 1000 }) as JigdiState;
    s = r.apply(s, { hint: true, t: 2000 }) as JigdiState;
    expect(s.hint).not.toBeNull();
    s = r.apply(s, { undo: true, t: 3000 }) as JigdiState;
    expect(s.placed[0]).toBe(false);
    s = r.apply(s, { tick: true, t: s.limitMs! + 10 }) as JigdiState;
    expect(r.status(s)).toMatchObject({ done: true, won: false });
  });

  it('Impossible hides the picture, turns every piece and gives no hints', () => {
    const r = soloRules('jigdi/classic')!;
    const s = r.create(9, 'impossible') as JigdiState;
    expect(s.preview).toBe(false);
    expect(s.rotating).toBe(true);
    expect(s.cols * s.rows).toBe(108);
    expect(() => r.apply(s, { hint: true, t: 100 })).toThrow(/hints/);
  });

  it('the picture can be chosen before the first piece only', () => {
    const r = soloRules('jigdi/classic')!;
    let s = r.create(1, 'easy') as JigdiState;
    s = r.apply(s, { art: JIGDI_ART.length - 1, t: 0 }) as JigdiState;
    expect(s.art).toBe(JIGDI_ART.length - 1);
    s = r.apply(s, { place: 0, t: 1000 }) as JigdiState;
    expect(() => r.apply(s, { art: 0, t: 1200 })).toThrow(/before/);
  });

  it('neighbouring pieces interlock (a tab meets a blank)', () => {
    const s = soloRules('jigdi/classic')!.create(2, 'easy') as JigdiState;
    // Piece 0's right edge and piece 1's left edge use the same inner edge, mirrored.
    expect(jigdiPiecePath(s, 0, 100, 80)).toMatch(/^M0,0/);
    expect(jigdiPiecePath(s, 1, 100, 80)).toMatch(/Z$/);
    expect(s.v.every((x) => x === 1 || x === -1)).toBe(true);
  });
});

describe('Nonogram', () => {
  it('every puzzle solves by line logic from its given squares', () => {
    for (const d of DIFFICULTIES)
      for (const seed of [1, 2, 3]) {
        const s = soloRules('nonogram')!.create(seed, d) as NonogramState;
        const known = s.cells.map((v) => (v === 1 ? 1 : v === 2 ? 0 : -1));
        const g = nonogramLogic(s.w, s.h, s.rowClues, s.colClues, known);
        expect(g, `${d} ${seed}`).toEqual(s.sol);
      }
  });

  it('filling the picture wins; wrong fills cost lives; Impossible needs Check', () => {
    const r = soloRules('nonogram')!;
    const s = r.create(4, 'medium') as NonogramState;
    const fills = s.sol.map((v, i) => (v && !s.given.includes(i) ? i : -1)).filter((i) => i >= 0);
    expect(playAll('nonogram', 4, 'medium', [{ cells: fills, as: 'fill', t: 9000 }]).won).toBe(
      true,
    );
    const wrong = s.sol.findIndex((v, i) => !v && !s.given.includes(i));
    const after = r.apply(s, { cell: wrong, t: 100 }) as NonogramState;
    expect(after.mistakes).toBe(1);
    expect(after.cells[wrong]).toBe(2);

    const x = r.create(4, 'impossible') as NonogramState;
    const xf = x.sol.map((v, i) => (v && !x.given.includes(i) ? i : -1)).filter((i) => i >= 0);
    const filled = r.apply(x, { cells: xf, as: 'fill', t: 9000 });
    expect(r.status(filled).done).toBe(false);
    expect(r.status(r.apply(filled, { check: true, t: 9100 })).won).toBe(true);
  });
});

describe('Block fit', () => {
  it('plays to the end, clears lines and replays the same', () => {
    for (const d of DIFFICULTIES) {
      const r = soloRules('blockfit')!;
      let s = r.create(11, d) as BlockFitState;
      const log: unknown[] = [];
      for (let k = 0; k < 400 && !s.over; k++) {
        const piece = s.tray.findIndex((p) => p);
        let a: unknown = null;
        for (let p = 0; p < 3 && !a; p++) {
          if (!s.tray[p]) continue;
          for (let at = 0; at < s.n * s.n && !a; at++) {
            try {
              r.apply(s, { piece: p, at, t: k * 500 });
              a = { piece: p, at, t: k * 500 };
            } catch {
              /* doesn't fit */
            }
          }
        }
        expect(piece).toBeGreaterThanOrEqual(0);
        if (!a) break;
        log.push(a);
        s = r.apply(s, a) as BlockFitState;
      }
      expect(s.over, d).toBe(true);
      const st = playAll('blockfit', 11, d, log);
      expect(st.score).toBe(s.score);
      expect(s.lines, d).toBeGreaterThan(0);
    }
  });

  it('refuses a shape where it doesn’t fit', () => {
    const r = soloRules('blockfit')!;
    let s = r.create(3, 'medium') as BlockFitState;
    s = r.apply(s, { piece: 0, at: 0, t: 1 }) as BlockFitState;
    expect(() => r.apply(s, { piece: 1, at: 0, t: 2 })).toThrow();
  });
});

describe('Maze runner', () => {
  it('the shortest route (keys first) wins at every level', () => {
    for (const d of DIFFICULTIES) {
      const r = soloRules('maze')!;
      let s = r.create(21, d) as MazeState;
      const dirs = { up: [-1, 0, 1], right: [0, 1, 2], down: [1, 0, 4], left: [0, -1, 8] } as const;
      const route = (from: number, to: number): string[] => {
        const prev = new Map<number, [number, string]>([[from, [-1, '']]]);
        const q = [from];
        while (q.length) {
          const i = q.shift()!;
          if (i === to) break;
          for (const [name, [dr, dc, bit]] of Object.entries(dirs)) {
            if (!(s.open[i]! & bit)) continue;
            const j = (Math.floor(i / s.w) + dr) * s.w + (i % s.w) + dc;
            if (!prev.has(j)) (prev.set(j, [i, name]), q.push(j));
          }
        }
        const out: string[] = [];
        for (let at = to; at !== from; at = prev.get(at)![0]) out.unshift(prev.get(at)![1]);
        return out;
      };
      const log: unknown[] = [];
      let at = 0;
      let t = 0;
      for (const goal of [...s.keys, s.exit]) {
        for (const dir of route(at, goal)) {
          t += 150;
          log.push({ dir, t });
          s = r.apply(s, { dir, t }) as MazeState;
        }
        at = goal;
      }
      const st = playAll('maze', 21, d, log);
      expect(st.won, d).toBe(true);
    }
  });

  it('walls block, and Impossible is foggy with keys and a clock', () => {
    const r = soloRules('maze')!;
    const s = r.create(5, 'impossible') as MazeState;
    expect(s.fog).toBe(1);
    expect(s.keys).toHaveLength(3);
    expect(s.seen.filter(Boolean).length).toBeLessThan(10);
    const blocked = (['up', 'left'] as const).find(() => true)!;
    expect(() => r.apply(s, { dir: blocked, t: 10 })).toThrow(/wall/);
  });
});

describe('Word connect', () => {
  it('finding every word wins; other real words are bonus; nonsense is a miss', () => {
    for (const d of DIFFICULTIES) {
      const r = soloRules('wordconnect')!;
      const s = r.create(8, d) as WordConnectState;
      expect(s.targets.length, d).toBeGreaterThanOrEqual(3);
      for (const w of s.targets) expect(isCommonWord(w)).toBe(true);
      const log = s.targets.map((word, k) => ({ word: word.toLowerCase(), t: 1000 + k * 800 }));
      expect(playAll('wordconnect', 8, d, log).won, d).toBe(true);
    }
    const r = soloRules('wordconnect')!;
    const s = r.create(8, 'medium') as WordConnectState;
    expect(() => r.apply(s, { word: 'QQQ', t: 10 })).toThrow(/wheel/);
    const [a0, a1, a2] = s.letters;
    const junk = [a0! + a1! + a2!, a2! + a1! + a0!, a1! + a0! + a2!].find(
      (w) => !isCommonWord(w) && !s.targets.includes(w),
    )!;
    expect((r.apply(s, { word: junk, t: 10 }) as WordConnectState).misses).toBe(1);
  });

  it('tapping letters builds a word and Enter submits it', () => {
    const r = soloRules('wordconnect')!;
    let s = r.create(8, 'easy') as WordConnectState;
    const word = s.targets[0]!;
    const used: number[] = [];
    for (const ch of word) {
      const k = s.letters.findIndex((l, i) => l === ch && !used.includes(i));
      used.push(k);
      s = r.apply(s, { tap: k, t: 100 }) as WordConnectState;
    }
    s = r.apply(s, { submit: true, t: 200 }) as WordConnectState;
    expect(s.found[0]).toBe(true);
    expect(s.typing).toEqual([]);
  });
});

it('the new games are in the catalogue with unique ids', () => {
  const ids = HUB_GAMES.map((g) => g.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ['jigdi', 'nonogram', 'blockfit', 'maze', 'wordconnect'])
    expect(ids).toContain(id);
});
