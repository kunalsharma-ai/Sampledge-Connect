import { describe, expect, it } from 'vitest';
import { QualityGovernor } from './quality';

/** Feeds frames of `ms` for `seconds`, 30 a second. */
function run(g: QualityGovernor, from: number, seconds: number, ms: number) {
  let t = from;
  for (; t < from + seconds * 1000; t += 33) g.frame(ms, t);
  return t;
}

describe('filter quality', () => {
  it('does less on a slow device, step by step, and more again when there is room', () => {
    const g = new QualityGovernor();
    let t = run(g, 0, 1, 60);
    expect(g.level.id).toBe('full');
    t = run(g, t, 1.5, 60);
    expect(g.level.id).toBe('balanced');
    t = run(g, t, 10, 60);
    expect(g.level.id).toBe('light');
    t = run(g, t, 10, 5);
    expect(g.level.id).toBe('light');
    run(g, t, 60, 5);
    expect(g.level.id).toBe('balanced');
  });

  it('stays as it is in between, and one slow frame changes nothing', () => {
    const g = new QualityGovernor();
    let t = run(g, 0, 30, 20);
    g.frame(500, t);
    t = run(g, t + 33, 30, 20);
    expect(g.level.id).toBe('full');
  });

  it('battery saver sets the most it does', () => {
    const g = new QualityGovernor(2);
    run(g, 0, 60, 5);
    expect(g.level.id).toBe('light');
    g.setFloor(0);
    expect(g.level.id).toBe('full');
  });
});
