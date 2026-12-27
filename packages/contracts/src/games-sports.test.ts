import { describe, expect, it } from 'vitest';
import { HUB_GAME_BY_ID, replaySolo, soloRules } from './games-hub.js';
import { gameArt } from './games-art.js';
import {
  dragrace,
  meterAt,
  penalty,
  revsAt,
  rightShot,
  superover,
  type CricketState,
  type DragState,
  type PenaltyState,
} from './games-sports.js';

/** Play time when the penalty meter is in the middle of the sweet band. */
function sweetT(s: PenaltyState): number {
  const mid = (s.sweet[0] + s.sweet[1]) / 2;
  return s.phaseT + Math.round((mid / 2) * s.period);
}

describe('Sports & racing', () => {
  it('are listed with rules and art', () => {
    for (const id of ['penalty', 'superover', 'dragrace']) {
      expect(HUB_GAME_BY_ID[id]?.category).toBe(id === 'dragrace' ? 'racing' : 'sports');
      expect(soloRules(id)).not.toBeNull();
      expect(gameArt(id).length).toBeGreaterThan(4);
    }
  });

  it('Penalty: the meter comes from the clock, a shootout always finishes', () => {
    let s = penalty.create(42, 'medium');
    expect(meterAt({ phaseT: 0, period: 1000 }, 250)).toBeCloseTo(0.5);
    let t = 0;
    for (let guard = 0; guard < 40 && s.phase !== 'done'; guard++) {
      if (s.phase === 'aim') s = penalty.apply(s, { aim: 0, t: (t += 300) });
      else if (s.phase === 'power') {
        t = Math.max(t + 1, sweetT(s));
        s = penalty.apply(s, { shoot: true, t });
      } else s = penalty.apply(s, { dive: s.hint ?? 1, t: (t += 200) });
    }
    expect(s.phase).toBe('done');
    const st = penalty.status(s);
    expect(st.done).toBe(true);
    expect(s.you.length).toBeGreaterThanOrEqual(3);
  });

  it('Penalty: a too-soft shot straight at the keeper is saved; diving late counts as no dive', () => {
    const s = penalty.create(1, 'beginner');
    const aimed = penalty.apply(s, { aim: 4, t: 10 });
    expect(() => penalty.apply(aimed, { dive: 0, t: 20 })).toThrow();
    const keep = { ...aimed, phase: 'keep' as const, phaseT: 0, kick: 0 };
    const late = penalty.apply(keep, { dive: 0, t: keep.kickMs + 1000 });
    expect(late.them.length).toBe(1);
    expect(() => penalty.apply(keep, { tick: true, t: 10 })).toThrow();
  });

  it('Super over: right shots on time score, the innings ends after six balls', () => {
    expect(rightShot('off', 'short')).toBe('cut');
    expect(rightShot('leg', 'short')).toBe('pull');
    expect(rightShot('middle', 'full')).toBe('drive');
    let s: CricketState = superover.create(7, 'easy');
    let t = 0;
    for (let k = 0; k < 6 && !s.over; k++) {
      s = superover.apply(s, { face: true, t: (t += 100) });
      const b = s.balls[s.i]!;
      t = s.release! + b.travel;
      s = superover.apply(s, { shot: rightShot(b.line, b.length), t });
    }
    expect(s.over).toBe(true);
    expect(s.wickets).toBe(0);
    expect(s.runs).toBeGreaterThanOrEqual(Math.min(s.target, 4));
    expect(() => superover.apply(superover.create(1, 'easy'), { shot: 'drive', t: 5 })).toThrow();
  });

  it('Super over: missing a straight ball is bowled', () => {
    let s: CricketState = superover.create(3, 'medium');
    s = {
      ...s,
      balls: s.balls.map((b) => ({ ...b, line: 'middle' as const, length: 'good' as const })),
    };
    s = superover.apply(s, { face: true, t: 0 });
    const b = s.balls[0]!;
    s = superover.apply(s, { tick: true, t: s.release! + b.travel + s.window + 50 });
    expect(s.wickets).toBe(1);
  });

  it('Drag race: perfect shifts beat the rival; a jump start on Impossible disqualifies', () => {
    let s: DragState = dragrace.create(5, 'hard');
    s = dragrace.apply(s, { go: true, t: s.green + 150 });
    for (let g = 0; g < 5; g++) {
      const [lo, hi] = s.band[s.gear]!;
      const mid = (lo + hi) / 2;
      const t = s.gearT + Math.round((mid / 0.85) * s.ideal[s.gear]!);
      expect(revsAt(s, t)).toBeGreaterThanOrEqual(lo);
      s = dragrace.apply(s, { shift: true, t });
    }
    expect(s.over).toBe(true);
    expect(dragrace.status(s).won).toBe(true);
    const x = dragrace.create(5, 'impossible');
    const jumped = dragrace.apply(x, { go: true, t: x.green - 100 });
    expect(jumped.falseStart).toBe(true);
    expect(dragrace.status(jumped).score).toBe(0);
  });

  it('replays agree with the device', () => {
    let s: DragState = dragrace.create(9, 'medium');
    const log: unknown[] = [
      { go: true, t: s.green + 200 },
      { shift: true, t: s.green + 1300 },
    ];
    for (const a of log) s = dragrace.apply(s, a);
    const out = replaySolo('dragrace', 9, 'medium', log).state as DragState;
    expect(out.lost).toBeCloseTo(s.lost);
  });
});
